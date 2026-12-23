import AVFoundation
import AVKit
import Foundation
import ImageIO
import Photos
import PhotosUI
import UIKit
import UniformTypeIdentifiers

/** 相机、相册选取与原生视频播放能力（`LynxCapacitorKit/Media` Subspec）。 */
extension LynxNativeMediaCapabilities {
    private static var activePicker: PickerRequest?
    private static var pickerDelegate: PickerDelegate?
    private static var players: [String: PlayerSession] = [:]

    static func installMediaPlayerTracker() {
        if activePlayerChecker == nil {
            activePlayerChecker = { key in players[key] != nil }
        }
    }

    static func dispatchCameraSubspec(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        completion: @escaping Completion
    ) -> Bool {
        guard call.pluginId == "Camera" else { return false }
        installMediaPlayerTracker()
        dispatchCamera(call, presenter: presenter, completion: completion)
        return true
    }

    static func releaseCameraSubspec(ownerID: String) {
        let picker = fileLock.withMediaLock { () -> PickerRequest? in
            guard activePicker?.call.ownerID == ownerID else { return nil }
            let current = activePicker
            activePicker = nil
            pickerDelegate = nil
            return current
        }
        picker?.controller?.dismiss(animated: false)
        picker?.finish(.failure("HOST_DESTROYED", "页面已销毁，媒体请求已取消"))
        players[ownerID]?.close()
    }

    private static func authorizationState(_ status: AVAuthorizationStatus) -> String {
        switch status {
        case .authorized: return "granted"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "prompt"
        @unknown default: return "unknown"
        }
    }

    private static func photoAuthorizationState(_ status: PHAuthorizationStatus) -> String {
        switch status {
        case .authorized: return "granted"
        case .limited: return "limited"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "prompt"
        @unknown default: return "unknown"
        }
    }

    // MARK: - Camera / Photos

    private static func dispatchCamera(_ call: LynxNativeCapabilityCall, presenter: UIViewController?, completion: @escaping Completion) {
        switch call.methodName {
        case "checkPermissions": completion(.success(cameraPermissionData()))
        case "requestPermissions": requestCameraPermissions(call: call, presenter: presenter, completion: completion)
        case "playVideo": playVideo(call, presenter: presenter, completion: completion)
        case "getPhoto", "pickImages", "chooseFromGallery", "takePhoto", "recordVideo":
            startPicker(call, presenter: presenter, completion: completion)
        default: completion(.failure("UNSUPPORTED", "Camera.\(call.methodName) 尚未接入当前 iOS Module"))
        }
    }

    private static func cameraPermissionData() -> [String: Any] {
        let camera = AVCaptureDevice.authorizationStatus(for: .video)
        let microphone = AVCaptureDevice.authorizationStatus(for: .audio)
        let photos = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        let photosAdd = PHPhotoLibrary.authorizationStatus(for: .addOnly)
        return [
            "camera": authorizationState(camera),
            "photos": photoAuthorizationState(photos),
            "photosAdd": photoAuthorizationState(photosAdd),
            "video": authorizationState(camera),
            "microphone": authorizationState(microphone),
        ]
    }

    private static func requestCameraPermissions(call: LynxNativeCapabilityCall, presenter: UIViewController?, completion: @escaping Completion) {
        guard sceneAvailable(presenter) else { completion(.failure("SCENE_UNAVAILABLE", "没有前台 scene，无法请求媒体权限")); return }
        let options = call.options
        let source = string(options["source"], default: "PROMPT").uppercased()
        let needCamera = source == "CAMERA" || source == "PROMPT" || bool(options["includeCamera"], default: false)
        let needPhotos = source != "CAMERA" || bool(options["includePhotos"], default: true)
        let needPhotoAdd = bool(options["saveToGallery"], default: false)
        let needMicrophone = bool(options["includeMicrophone"], default: false)
            || (needCamera && (string(options["mediaType"]).lowercased() == "video" || int(options["mediaType"], default: 0) == 1))
        guard !needCamera || infoString("NSCameraUsageDescription") != nil else { completion(.failure("PERMISSION_NOT_DECLARED", "宿主未声明 NSCameraUsageDescription")); return }
        guard !needPhotos || infoString("NSPhotoLibraryUsageDescription") != nil else { completion(.failure("PERMISSION_NOT_DECLARED", "宿主未声明 NSPhotoLibraryUsageDescription")); return }
        guard !needPhotoAdd || infoString("NSPhotoLibraryAddUsageDescription") != nil else { completion(.failure("PERMISSION_NOT_DECLARED", "宿主未声明 NSPhotoLibraryAddUsageDescription")); return }
        guard !needMicrophone || infoString("NSMicrophoneUsageDescription") != nil else { completion(.failure("PERMISSION_NOT_DECLARED", "宿主未声明 NSMicrophoneUsageDescription")); return }
        let requestPhotos: (@escaping () -> Void) -> Void = { next in
            guard LynxNativeOwnerScope.isActive(call.ownerID) else { return }
            guard needPhotos else { next(); return }
            let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
            if status == .notDetermined {
                PHPhotoLibrary.requestAuthorization(for: .readWrite) { _ in DispatchQueue.main.async(execute: next) }
            } else { next() }
        }
        let requestPhotoAdd: (@escaping () -> Void) -> Void = { next in
            guard LynxNativeOwnerScope.isActive(call.ownerID) else { return }
            guard needPhotoAdd else { next(); return }
            let status = PHPhotoLibrary.authorizationStatus(for: .addOnly)
            if status == .notDetermined {
                PHPhotoLibrary.requestAuthorization(for: .addOnly) { _ in DispatchQueue.main.async(execute: next) }
            } else { next() }
        }
        let finish = { completion(.success(cameraPermissionData())) }
        let requestMicrophone = {
            guard LynxNativeOwnerScope.isActive(call.ownerID) else { return }
            if needMicrophone && AVCaptureDevice.authorizationStatus(for: .audio) == .notDetermined {
                AVCaptureDevice.requestAccess(for: .audio) { _ in DispatchQueue.main.async(execute: finish) }
            } else { finish() }
        }
        let requestAll = { requestPhotos { requestPhotoAdd(requestMicrophone) } }
        if needCamera && AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined {
            AVCaptureDevice.requestAccess(for: .video) { _ in DispatchQueue.main.async(execute: requestAll) }
        } else { requestAll() }
    }

    private static func startPicker(_ call: LynxNativeCapabilityCall, presenter: UIViewController?, completion: @escaping Completion) {
        guard let presenter, sceneAvailable(presenter) else { completion(.failure("SCENE_UNAVAILABLE", "没有前台 scene，无法显示媒体选择器")); return }
        guard presenter.presentedViewController == nil else { completion(.failure("BUSY", "宿主正在显示其他原生界面")); return }
        let method = call.methodName
        let source = method == "takePhoto" || method == "recordVideo" ? "CAMERA" : string(call.options["source"], default: "PHOTOS").uppercased()
        guard ["PHOTOS", "CAMERA", "PROMPT"].contains(source) else { completion(.failure("INVALID_ARGUMENT", "source 必须是 PHOTOS、CAMERA 或 PROMPT")); return }
        if let raw = call.options["cameraDirection"] {
            guard let direction = raw as? String, ["FRONT", "BACK"].contains(direction.uppercased()) else {
                completion(.failure("INVALID_ARGUMENT", "cameraDirection 必须是 FRONT 或 BACK")); return
            }
        }
        var limit = maximumSelectionCount
        if let raw = call.options["limit"] {
            guard let parsed = validSelectionCount(raw, minimum: 0) else {
                completion(.failure("INVALID_ARGUMENT", "limit 必须是 0...16 的整数")); return
            }
            limit = parsed == 0 ? maximumSelectionCount : parsed
        }
        if method == "getPhoto" || call.options["allowMultipleSelection"] as? Bool == false { limit = 1 }
        let mediaType: Int
        if method == "recordVideo" { mediaType = 1 }
        else if method == "takePhoto" { mediaType = bool(call.options["legacyCameraMixed"], default: false) ? 2 : 0 }
        else if let raw = call.options["mediaType"] {
            if let number = raw as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
               number.doubleValue.isFinite, number.doubleValue.rounded(.towardZero) == number.doubleValue,
               (0...2).contains(number.intValue) { mediaType = number.intValue }
            else if let value = raw as? String, ["image", "video"].contains(value.lowercased()) {
                mediaType = value.lowercased() == "video" ? 1 : 0
            } else { completion(.failure("INVALID_ARGUMENT", "mediaType 必须是 0、1 或 2")); return }
        } else { mediaType = 0 }
        let direction = string(call.options["cameraDirection"], default: "BACK").uppercased()
        guard ["FRONT", "BACK"].contains(direction) else { completion(.failure("INVALID_ARGUMENT", "cameraDirection 必须是 FRONT 或 BACK")); return }
        let request = PickerRequest(call: call, presenter: presenter, selectionLimit: limit, mediaType: mediaType, completion: completion)
        guard fileLock.withMediaLock({ () -> Bool in
            guard activePicker == nil else { return false }
            activePicker = request
            pickerDelegate = PickerDelegate()
            return true
        }) else { completion(.failure("BUSY", "已有媒体请求正在进行")); return }
        request.resource.attach { [weak request] in
            guard let request else { return }
            finishPicker(with: .failure("HOST_DESTROYED", "页面已销毁，媒体请求已取消"), request: request)
        }
        // 只有 PROMPT 或混合拍摄需要来源菜单；业务可指定 PHOTOS/CAMERA 直接进入原生能力。
        if source == "PROMPT" || (source == "CAMERA" && mediaType == 2) {
            showMediaSourceMenu(request, includePhotos: source == "PROMPT")
        } else {
            preparePicker(request, camera: source == "CAMERA", mediaType: mediaType)
        }
    }

    private static func showMediaSourceMenu(_ request: PickerRequest, includePhotos: Bool) {
        guard fileLock.withMediaLock({ activePicker === request }), let presenter = request.presenter, sceneAvailable(presenter) else {
            finishPicker(with: .failure("SCENE_UNAVAILABLE", "媒体选择器所属 scene 已销毁"), request: request); return
        }
        let options = request.call.options
        let header = string(options["promptLabelHeader"], default: "选择媒体来源")
        let sheet = UIAlertController(title: header, message: nil, preferredStyle: .actionSheet)
        let addSource: (String, Bool, Int) -> Void = { title, camera, mediaType in
            sheet.addAction(UIAlertAction(title: title, style: .default) { [weak sheet] _ in
                guard fileLock.withMediaLock({ activePicker === request }) else { return }
                request.changingSource = true
                let continueSelection = {
                    guard fileLock.withMediaLock({ activePicker === request }) else { return }
                    request.controller = nil
                    request.changingSource = false
                    preparePicker(request, camera: camera, mediaType: mediaType)
                }
                sheet?.dismiss(animated: true, completion: continueSelection)
            })
        }
        if includePhotos { addSource(string(options["promptLabelPhotos"], default: "从相册选择"), false, request.mediaType) }
        if request.mediaType != 1 { addSource(string(options["promptLabelTakePhoto"], default: "立即拍照"), true, 0) }
        if request.mediaType != 0 { addSource(string(options["promptLabelRecordVideo"], default: "立即录像"), true, 1) }
        sheet.addAction(UIAlertAction(title: string(options["promptLabelCancel"], default: "取消"), style: .cancel) { _ in
            finishPicker(with: .failure("CANCELLED", "用户取消了媒体来源选择"), request: request)
        })
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = presenter.view
            popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 1, height: 1)
            popover.permittedArrowDirections = []
            popover.delegate = pickerDelegate
        }
        request.controller = sheet
        presenter.present(sheet, animated: true) {
            sheet.presentationController?.delegate = pickerDelegate
        }
    }

    private static func preparePicker(_ request: PickerRequest, camera: Bool, mediaType: Int) {
        guard fileLock.withMediaLock({ activePicker === request }), LynxNativeOwnerScope.isActive(request.call.ownerID) else { return }
        guard let presenter = request.presenter, sceneAvailable(presenter) else {
            finishPicker(with: .failure("SCENE_UNAVAILABLE", "媒体选择器所属 scene 已销毁"), request: request); return
        }
        let options = request.call.options
        if camera {
            if mediaType == 1, options["includeMicrophone"] as? Bool == false {
                finishPicker(with: .failure("UNSUPPORTED", "iOS 系统录像不支持关闭音轨"), request: request); return
            }
            let device: UIImagePickerController.CameraDevice = string(options["cameraDirection"], default: "BACK").uppercased() == "FRONT" ? .front : .rear
            guard UIImagePickerController.isSourceTypeAvailable(.camera), UIImagePickerController.isCameraDeviceAvailable(device),
                  UIImagePickerController.availableMediaTypes(for: .camera)?.contains(mediaType == 1 ? UTType.movie.identifier : UTType.image.identifier) == true else {
                finishPicker(with: .failure("HARDWARE_UNAVAILABLE", "当前设备没有可用的拍摄能力"), request: request); return
            }
            guard infoString("NSCameraUsageDescription") != nil else {
                finishPicker(with: .failure("PERMISSION_NOT_DECLARED", "宿主未声明 NSCameraUsageDescription"), request: request); return
            }
            if mediaType == 1, infoString("NSMicrophoneUsageDescription") == nil {
                finishPicker(with: .failure("PERMISSION_NOT_DECLARED", "宿主未声明 NSMicrophoneUsageDescription"), request: request); return
            }
            let cameraStatus = AVCaptureDevice.authorizationStatus(for: .video)
            if cameraStatus == .notDetermined {
                AVCaptureDevice.requestAccess(for: .video) { _ in
                    DispatchQueue.main.async { preparePicker(request, camera: camera, mediaType: mediaType) }
                }
                return
            }
            guard cameraStatus == .authorized else {
                finishPicker(with: .failure("PERMISSION_DENIED", "未授予相机权限"), request: request); return
            }
            if mediaType == 1 {
                let microphoneStatus = AVCaptureDevice.authorizationStatus(for: .audio)
                if microphoneStatus == .notDetermined {
                    AVCaptureDevice.requestAccess(for: .audio) { _ in
                        DispatchQueue.main.async { preparePicker(request, camera: camera, mediaType: mediaType) }
                    }
                    return
                }
                guard microphoneStatus == .authorized else {
                    finishPicker(with: .failure("PERMISSION_DENIED", "未授予录像麦克风权限"), request: request); return
                }
            }
        }
        // 新媒体入口只保存拍摄结果；旧 Camera 显式保存选择结果的行为继续保留。
        if (camera || request.call.methodName != "chooseFromGallery") && bool(options["saveToGallery"], default: false) {
            guard infoString("NSPhotoLibraryAddUsageDescription") != nil else {
                finishPicker(with: .failure("PERMISSION_NOT_DECLARED", "宿主未声明 NSPhotoLibraryAddUsageDescription"), request: request); return
            }
            let status = PHPhotoLibrary.authorizationStatus(for: .addOnly)
            if status == .notDetermined {
                PHPhotoLibrary.requestAuthorization(for: .addOnly) { _ in
                    DispatchQueue.main.async { preparePicker(request, camera: camera, mediaType: mediaType) }
                }
                return
            }
            guard status == .authorized || status == .limited else {
                finishPicker(with: .failure("PERMISSION_DENIED", "未授予保存到系统相册的权限"), request: request); return
            }
        }
        guard presenter.presentedViewController == nil else {
            finishPicker(with: .failure("BUSY", "宿主正在显示其他原生界面"), request: request); return
        }
        let controller: UIViewController
        request.camera = camera
        if camera {
            request.selectionLimit = 1
            let picker = UIImagePickerController()
            picker.sourceType = .camera
            picker.cameraDevice = string(options["cameraDirection"], default: "BACK").uppercased() == "FRONT" ? .front : .rear
            picker.mediaTypes = [mediaType == 1 ? UTType.movie.identifier : UTType.image.identifier]
            picker.videoQuality = .typeHigh
            picker.delegate = pickerDelegate
            controller = picker
        } else {
            var configuration = PHPickerConfiguration(photoLibrary: .shared())
            configuration.selectionLimit = request.selectionLimit
            configuration.filter = mediaType == 1 ? .videos : mediaType == 2 ? .any(of: [.images, .videos]) : .images
            let picker = PHPickerViewController(configuration: configuration)
            picker.delegate = pickerDelegate
            controller = picker
        }
        request.controller = controller
        presenter.present(controller, animated: true) {
            controller.presentationController?.delegate = pickerDelegate
        }
    }

    private static func finishPicker(with result: LynxNativeCapabilityResult, request expected: PickerRequest) {
        let request = fileLock.withMediaLock { () -> PickerRequest? in
            guard activePicker === expected else { return nil }
            let current = activePicker
            activePicker = nil
            pickerDelegate = nil
            return current
        }
        guard let request else { return }
        if let controller = request.controller, controller.presentingViewController != nil {
            controller.dismiss(animated: true) { request.finish(result) }
        } else {
            request.finish(result)
        }
    }

    private static func processPHPickerResults(_ results: [PHPickerResult], request: PickerRequest) {
        guard !results.isEmpty else { finishPicker(with: .failure("CANCELLED", "用户取消了媒体选择"), request: request); return }
        guard results.count <= request.selectionLimit else {
            finishPicker(with: .failure("PAYLOAD_TOO_LARGE", "媒体选择结果超过本次数量预算"), request: request); return
        }
        let group = DispatchGroup()
        let resultLock = NSLock()
        var files: [Int: (URL, Bool)] = [:]
        var firstFailure: LynxNativeCapabilityResult?
        for (index, result) in results.enumerated() {
            let provider = result.itemProvider
            group.enter()
            LynxNativeIOExecutor.shared.submitAsync(ownerID: request.call.ownerID, completion: { result in
                if !result.success { resultLock.withMediaLock { if firstFailure == nil { firstFailure = result } } }
                group.leave()
            }) { cancellation, finish in
                let store: (URL, Bool) -> Void = { url, video in
                    guard !cancellation.isCancelled, LynxNativeOwnerScope.isActive(request.call.ownerID) else {
                        try? fileManager.removeItem(at: url)
                        finish(.failure("HOST_DESTROYED", "媒体读取已取消"))
                        return
                    }
                    resultLock.withMediaLock { files[index] = (url, video) }
                    finish(.success())
                }
                if provider.hasItemConformingToTypeIdentifier(UTType.movie.identifier) {
                    let resource = LynxNativeOwnedResource(ownerID: request.call.ownerID)
                    let progress = provider.loadFileRepresentation(forTypeIdentifier: UTType.movie.identifier) { source, error in
                        resource.finish()
                        guard !cancellation.isCancelled else { finish(.failure("HOST_DESTROYED", "媒体读取已取消")); return }
                        guard let source, error == nil else { finish(.failure("MEDIA_READ_FAILED", "视频复制失败")); return }
                        do { store(try copyMediaFile(source, ext: "mov", ownerID: request.call.ownerID, cancellation: cancellation), true) }
                        catch { finish(imageFailure(error)) }
                    }
                    resource.attach { progress.cancel() }
                } else if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
                    let resource = LynxNativeOwnedResource(ownerID: request.call.ownerID)
                    let progress = provider.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { source, error in
                        resource.finish()
                        guard !cancellation.isCancelled else { finish(.failure("HOST_DESTROYED", "媒体读取已取消")); return }
                        guard let source, error == nil else { finish(.failure("MEDIA_READ_FAILED", "无法读取图片文件表示")); return }
                        do { store(try writeImageFile(source), false) }
                        catch { finish(imageFailure(error)) }
                    }
                    resource.attach { progress.cancel() }
                } else if provider.canLoadObject(ofClass: UIImage.self) {
                    let resource = LynxNativeOwnedResource(ownerID: request.call.ownerID)
                    let progress = provider.loadObject(ofClass: UIImage.self) { object, error in
                        resource.finish()
                        guard !cancellation.isCancelled else { finish(.failure("HOST_DESTROYED", "媒体读取已取消")); return }
                        guard let image = object as? UIImage, error == nil else { finish(.failure("MEDIA_READ_FAILED", "无法读取图片对象")); return }
                        do { store(try writeImage(image), false) }
                        catch { finish(imageFailure(error)) }
                    }
                    resource.attach { progress.cancel() }
                } else { finish(.failure("MEDIA_READ_FAILED", "不支持所选媒体类型")) }
            }
        }
        group.notify(queue: .global(qos: .userInitiated)) {
            let outcome = resultLock.withMediaLock { (files.keys.sorted().compactMap { files[$0] }, firstFailure) }
            if let failure = outcome.1 {
                outcome.0.forEach { try? fileManager.removeItem(at: $0.0) }
                DispatchQueue.main.async { finishPicker(with: failure, request: request) }
            } else {
                DispatchQueue.main.async {
                    guard !outcome.0.isEmpty else { finishPicker(with: .failure("MEDIA_READ_FAILED", "无法读取所选媒体"), request: request); return }
                    deliverMediaFiles(outcome.0, request: request)
                }
            }
        }
    }

    private static func processUIImagePicker(info: [UIImagePickerController.InfoKey: Any], request: PickerRequest) {
        LynxNativeIOExecutor.shared.submit(ownerID: request.call.ownerID, completion: { result in
            if !result.success { DispatchQueue.main.async { finishPicker(with: result, request: request) } }
        }) { cancellation in
            guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "媒体转换已取消") }
            let file: (URL, Bool)?
            do {
                if let source = info[.mediaURL] as? URL { file = (try copyMediaFile(source, ext: "mov", ownerID: request.call.ownerID, cancellation: cancellation), true) }
                else if let source = info[.imageURL] as? URL { file = (try writeImageFile(source), false) }
                else if let image = info[.originalImage] as? UIImage { file = (try writeImage(image), false) }
                else { file = nil }
            } catch { return imageFailure(error) }
            guard let file else { return .failure("MEDIA_READ_FAILED", "无法读取相机输出") }
            guard !cancellation.isCancelled, LynxNativeOwnerScope.isActive(request.call.ownerID) else {
                try? fileManager.removeItem(at: file.0)
                return .failure("HOST_DESTROYED", "媒体转换已取消")
            }
            DispatchQueue.main.async { deliverMediaFiles([file], request: request) }
            return .success()
        }
    }

    private static func deliverMediaFiles(_ files: [(URL, Bool)], request: PickerRequest) {
        guard fileLock.withMediaLock({ activePicker === request }), LynxNativeOwnerScope.isActive(request.call.ownerID) else {
            files.forEach { try? fileManager.removeItem(at: $0.0) }
            return
        }
        guard files.count <= request.selectionLimit else {
            files.forEach { try? fileManager.removeItem(at: $0.0) }
            finishPicker(with: .failure("PAYLOAD_TOO_LARGE", "媒体选择结果超过本次数量预算"), request: request)
            return
        }
        let includeMetadata = bool(request.call.options["includeMetadata"], default: false)
        let resultType = string(request.call.options["resultType"], default: "URI").uppercased()
        let saveToGallery = (request.camera || request.call.methodName != "chooseFromGallery")
            && bool(request.call.options["saveToGallery"], default: false)
        LynxNativeIOExecutor.shared.submit(ownerID: request.call.ownerID, completion: { result in
            DispatchQueue.main.async {
                guard fileLock.withMediaLock({ activePicker === request }), LynxNativeOwnerScope.isActive(request.call.ownerID) else {
                    files.forEach { try? fileManager.removeItem(at: $0.0) }
                    return
                }
                let finish: (LynxNativeCapabilityResult) -> Void = { finishPicker(with: $0, request: request) }
                guard result.success else { files.forEach { try? fileManager.removeItem(at: $0.0) }; finish(result); return }
                let media = result.data?["photos"] as? [[String: Any]] ?? []
                if saveToGallery {
                    guard infoString("NSPhotoLibraryAddUsageDescription") != nil else { finish(.failure("PERMISSION_NOT_DECLARED", "宿主未声明 NSPhotoLibraryAddUsageDescription")); return }
                    let status = PHPhotoLibrary.authorizationStatus(for: .addOnly)
                    guard status == .authorized || status == .limited else { finish(.failure("PERMISSION_DENIED", "未授予保存到系统相册的权限")); return }
                    PHPhotoLibrary.shared().performChanges {
                        files.forEach { url, video in
                            if video { PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: url) }
                            else { PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: url) }
                        }
                    } completionHandler: { saved, error in
                        DispatchQueue.main.async {
                            if let error { finish(.failure("PHOTO_SAVE_FAILED", error.localizedDescription)) }
                            else if !saved { finish(.failure("PHOTO_SAVE_FAILED", "系统相册未完成保存")) }
                            else if request.call.methodName == "getPhoto", var photo = media.first {
                                photo["savedToGallery"] = true
                                finish(.success(photo))
                            } else { finish(.success(["photos": media, "savedToGallery": true])) }
                        }
                    }
                } else if request.call.methodName == "getPhoto", let photo = media.first {
                    finish(.success(photo))
                } else {
                    finish(.success(["photos": media, "savedToGallery": false]))
                }
            }
        }) { cancellation in
            do {
                var media: [[String: Any]] = []
                for file in files {
                    guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "媒体编码已取消") }
                    media.append(try mediaResult(url: file.0, video: file.1, resultType: resultType, includeMetadata: includeMetadata))
                }
                return .success(["photos": media])
            } catch let error as MediaError { return .failure(error.code, error.message) }
            catch { return .failure("MEDIA_READ_FAILED", error.localizedDescription) }
        }
    }

    private static func writeImage(_ image: UIImage) throws -> URL {
        let url = fileManager.temporaryDirectory.appendingPathComponent("lynx-photo-\(UUID().uuidString).jpg")
        try LynxNativeImageEncoding.writeImage(image, to: url)
        return url
    }

    private static func writeImageFile(_ source: URL) throws -> URL {
        let url = fileManager.temporaryDirectory.appendingPathComponent("lynx-photo-\(UUID().uuidString).jpg")
        try LynxNativeImageEncoding.writeFile(source, to: url)
        return url
    }


    private static func playVideo(_ call: LynxNativeCapabilityCall, presenter: UIViewController?, completion: @escaping Completion) {
        guard let presenter, sceneAvailable(presenter) else { completion(.failure("SCENE_UNAVAILABLE", "没有前台 scene，无法播放视频")); return }
        let options = call.options
        let key = call.ownerID ?? "-1"
        guard pendingPreviews[key] == nil, previews[key] == nil, players[key] == nil else { completion(.failure("BUSY", "本页面已有媒体预览正在显示")); return }
        guard let url = validatedLocalFile(path: string(options["uri"] ?? options["path"]), directory: string(options["directory"], default: "CACHE")) else { completion(.failure("NOT_FOUND", "视频必须是应用媒体目录中的现存本地文件")); return }
        let session = PlayerSession(url: url, ownerID: call.ownerID)
        let container = PlayerContainerController(session: session)
        let controller = UINavigationController(rootViewController: container)
        controller.modalPresentationStyle = .fullScreen
        session.controller = controller
        players[key] = session
        session.resource.attach { [weak session] in session?.close() }
        guard LynxNativeOwnerScope.isActive(call.ownerID) else { session.close(); return }
        presenter.present(controller, animated: true) {
            guard LynxNativeOwnerScope.isActive(call.ownerID) else { session.close(); return }
            controller.presentationController?.delegate = session
            session.playerController.player?.play()
            completion(.success(["played": true, "uri": url.absoluteString]))
        }
    }

    private final class PickerRequest {
        let call: LynxNativeCapabilityCall
        weak var presenter: UIViewController?
        weak var controller: UIViewController?
        let completion: Completion
        let resource: LynxNativeOwnedResource
        let mediaType: Int
        var selectionLimit: Int
        var changingSource = false
        var camera = false
        var processing = false
        private var finished = false
        init(call: LynxNativeCapabilityCall, presenter: UIViewController, selectionLimit: Int, mediaType: Int, completion: @escaping Completion) {
            self.call = call
            self.presenter = presenter
            self.completion = completion
            self.selectionLimit = selectionLimit
            self.mediaType = mediaType
            resource = LynxNativeOwnedResource(ownerID: call.ownerID)
        }
        func finish(_ result: LynxNativeCapabilityResult) {
            guard !finished else { return }
            finished = true
            resource.finish()
            completion(result)
        }
    }

    private final class PickerDelegate: NSObject, PHPickerViewControllerDelegate, UIImagePickerControllerDelegate, UINavigationControllerDelegate, UIPopoverPresentationControllerDelegate {
        func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
            guard let request = fileLock.withMediaLock({ activePicker }), !request.changingSource,
                  request.controller === presentationController.presentedViewController else { return }
            finishPicker(with: .failure("CANCELLED", "用户关闭了媒体选择界面"), request: request)
        }

        func popoverPresentationControllerDidDismissPopover(_ popoverPresentationController: UIPopoverPresentationController) {
            presentationControllerDidDismiss(popoverPresentationController)
        }

        func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
            guard let request = fileLock.withMediaLock({ activePicker }), request.controller === picker, !request.processing else { return }
            request.processing = true
            processPHPickerResults(results, request: request)
            _ = picker
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            guard let request = fileLock.withMediaLock({ activePicker }), request.controller === picker else { return }
            finishPicker(with: .failure("CANCELLED", "用户取消了媒体选择"), request: request)
            _ = picker
        }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            guard let request = fileLock.withMediaLock({ activePicker }), request.controller === picker, !request.processing else { return }
            request.processing = true
            processUIImagePicker(info: info, request: request)
            _ = picker
        }
    }


    /** AVPlayerViewController 不支持子类化；系统播放器作为普通 UIKit 容器的子控制器。 */
    private final class PlayerContainerController: UIViewController {
        let session: PlayerSession
        init(session: PlayerSession) { self.session = session; super.init(nibName: nil, bundle: nil) }
        required init?(coder: NSCoder) { fatalError("不支持 storyboard 初始化") }
        override func viewDidLoad() {
            super.viewDidLoad()
            view.backgroundColor = .black
            navigationItem.rightBarButtonItem = UIBarButtonItem(barButtonSystemItem: .done, target: self, action: #selector(closePlayer))
            let player = session.playerController
            addChild(player)
            player.view.frame = view.bounds
            player.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.addSubview(player.view)
            player.didMove(toParent: self)
        }
        override func viewWillDisappear(_ animated: Bool) {
            super.viewWillDisappear(animated)
            if isBeingDismissed || navigationController?.isBeingDismissed == true || isMovingFromParent { session.finish() }
        }
        override func viewDidDisappear(_ animated: Bool) {
            super.viewDidDisappear(animated)
            if isBeingDismissed || navigationController?.isBeingDismissed == true || isMovingFromParent { session.finish() }
        }
        @objc private func closePlayer() { session.close() }
    }

    private final class PlayerSession: NSObject, AVPlayerViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
        let playerController = AVPlayerViewController()
        let resource: LynxNativeOwnedResource
        weak var controller: UIViewController?
        let ownerID: String?
        private var finished = false
        init(url: URL, ownerID: String?) {
            self.ownerID = ownerID
            resource = LynxNativeOwnedResource(ownerID: ownerID)
            super.init()
            playerController.player = AVPlayer(url: url)
            playerController.delegate = self
        }
        func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { finish() }
        func close() { finish(); controller?.dismiss(animated: false) }
        func finish() {
            guard !finished else { return }
            finished = true
            playerController.player?.pause()
            playerController.player = nil
            playerController.delegate = nil
            resource.finish()
            let key = ownerID ?? "-1"
            if players[key] === self { players.removeValue(forKey: key) }
        }
    }

}

@objc(AlokaLynxCapMediaSubspecAdapter)
final class LynxCapMediaSubspecAdapter: LynxCapabilitySubspecAdapter {
    override class func dispatch(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        eventSender: LynxNativeCapabilityDispatcher.EventSender?,
        completion: @escaping LynxNativeCapabilityDispatcher.Completion
    ) -> Bool {
        _ = eventSender
        if LynxNativeMediaCapabilities.dispatchCameraSubspec(call, presenter: presenter, completion: completion) {
            return true
        }
        if LynxNativeBarcodeCapabilities.dispatch(call, presenter: presenter, completion: completion) {
            return true
        }
        if LynxNativeAudioCapabilities.dispatch(call, presenter: presenter, completion: completion) {
            return true
        }
        return false
    }

    override class func release(ownerID: String) {
        LynxNativeMediaCapabilities.releaseCameraSubspec(ownerID: ownerID)
        LynxNativeBarcodeCapabilities.release(ownerID: ownerID)
        LynxNativeAudioCapabilities.release(ownerID: ownerID)
    }
}
