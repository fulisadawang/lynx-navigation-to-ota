import AVFoundation
import Foundation
import ImageIO
import Lynx
import Photos
import PhotosUI
import UIKit
import UniformTypeIdentifiers

/**
 * AngularLynx 媒体与文件选择器模块（`LynxCapacitorKit/Media` Subspec）：
 * - AngularLynxImagePicker
 * - AngularLynxPhotoLibrary
 * - AngularLynxFilePicker
 */

// MARK: - Image Picker

@objc(LynxAngularImagePickerModule)
public final class LynxAngularImagePickerModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    PHPickerViewControllerDelegate, UIImagePickerControllerDelegate, UINavigationControllerDelegate,
    UIAdaptivePresentationControllerDelegate
{
    public static var name: String { "AngularLynxImagePicker" }

    public static var methodLookup: [String: String] {
        [
            "pick": NSStringFromSelector(#selector(pick(_:callback:))),
            "takePhoto": NSStringFromSelector(#selector(takePhoto(_:callback:))),
            "recover": NSStringFromSelector(#selector(recover(_:))),
        ]
    }

    private struct Request {
        let maxDimension: Int?
        let quality: Double
        let callback: LynxCallbackBlock
    }

    private weak var lynxContext: LynxContext?
    private var activeRequest: Request?
    private weak var presentedController: UIViewController?

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    public required init(lynxContext: LynxContext) {
        self.lynxContext = lynxContext
        super.init()
        AngularLynxContextRegistry.shared.register(self, for: lynxContext)
    }

    public required init(lynxContext: LynxContext, withParam param: Any) {
        self.lynxContext = lynxContext
        super.init()
        AngularLynxContextRegistry.shared.register(self, for: lynxContext)
        _ = param
    }

    public func destroy() {
        AngularLynxContextRegistry.shared.unregister(self, for: lynxContext)
        angularLynxDestroy()
    }

    func angularLynxDestroy() {
        DispatchQueue.main.async {
            self.presentedController?.dismiss(animated: false)
            self.presentedController = nil
            self.activeRequest = nil
            self.lynxContext = nil
        }
    }

    @objc public func pick(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard self.activeRequest == nil else {
                callback(["error": "busy", "message": "An image picker is already open."])
                return
            }
            guard let presenter = AngularLynxUIKitSupport.topViewController() else {
                callback(["error": "failed", "message": "No view controller available to present picker."])
                return
            }
            var config = PHPickerConfiguration()
            config.filter = .images
            config.selectionLimit = 1
            config.preferredAssetRepresentationMode = .current
            let picker = PHPickerViewController(configuration: config)
            picker.delegate = self
            picker.presentationController?.delegate = self
            self.activeRequest = Request(
                maxDimension: (options["maxDimension"] as? NSNumber)?.intValue,
                quality: (options["quality"] as? NSNumber)?.doubleValue ?? 0.88,
                callback: callback
            )
            self.presentedController = picker
            presenter.present(picker, animated: true)
        }
    }

    @objc public func takePhoto(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard AngularLynxUsageGuard.hasUsageDescription("NSCameraUsageDescription") else {
                callback(AngularLynxUsageGuard.missingKeyError("NSCameraUsageDescription", feature: "Camera"))
                return
            }
            guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
                callback(["error": "unavailable", "message": "Camera is unavailable on this device."])
                return
            }
            guard self.activeRequest == nil else {
                callback(["error": "busy", "message": "An image picker is already open."])
                return
            }
            let status = AVCaptureDevice.authorizationStatus(for: .video)
            let launchCamera = {
                guard let presenter = AngularLynxUIKitSupport.topViewController() else {
                    callback(["error": "failed", "message": "No view controller available to present camera."])
                    return
                }
                let picker = UIImagePickerController()
                picker.sourceType = .camera
                picker.delegate = self
                picker.presentationController?.delegate = self
                self.activeRequest = Request(
                    maxDimension: (options["maxDimension"] as? NSNumber)?.intValue,
                    quality: (options["quality"] as? NSNumber)?.doubleValue ?? 0.88,
                    callback: callback
                )
                self.presentedController = picker
                presenter.present(picker, animated: true)
            }
            switch status {
            case .authorized:
                launchCamera()
            case .notDetermined:
                AVCaptureDevice.requestAccess(for: .video) { granted in
                    DispatchQueue.main.async {
                        if granted { launchCamera() }
                        else { callback(["error": "denied", "message": "Camera access was denied."]) }
                    }
                }
            default:
                callback(["error": "denied", "message": "Camera access is denied."])
            }
        }
    }

    @objc public func recover(_ callback: @escaping LynxCallbackBlock) {
        callback(["canceled": true])
    }

    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        complete(["canceled": true])
    }

    public func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let request = takeRequest() else { return }
        guard let provider = results.first?.itemProvider,
              let typeID = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .image) == true }) else {
            request.callback(["canceled": true])
            return
        }
        let suggested = provider.suggestedName ?? "image"
        provider.loadDataRepresentation(forTypeIdentifier: typeID) { data, error in
            guard let data else {
                request.callback(["error": "failed", "message": error?.localizedDescription ?? "Unable to load selected image."])
                return
            }
            let encoded = Self.encodeUprightJPEG(data: data, maxDimension: request.maxDimension, quality: request.quality)
            if let encoded {
                request.callback([
                    "base64": encoded.base64EncodedString(),
                    "name": "\(suggested).jpg",
                    "type": "image/jpeg",
                ])
            } else {
                request.callback([
                    "base64": data.base64EncodedString(),
                    "name": suggested,
                    "type": UTType(typeID)?.preferredMIMEType ?? "image/jpeg",
                ])
            }
        }
    }

    public func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true)
        complete(["canceled": true])
    }

    public func imagePickerController(
        _ picker: UIImagePickerController,
        didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
    ) {
        picker.dismiss(animated: true)
        guard let request = takeRequest() else { return }
        guard let image = info[.originalImage] as? UIImage,
              let rawData = image.jpegData(compressionQuality: 1.0) else {
            request.callback(["error": "failed", "message": "Failed to read captured photo."])
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let finalData = Self.encodeUprightJPEG(data: rawData, maxDimension: request.maxDimension, quality: request.quality) ?? rawData
            request.callback([
                "base64": finalData.base64EncodedString(),
                "name": "photo-\(Int(Date().timeIntervalSince1970)).jpg",
                "type": "image/jpeg",
            ])
        }
    }

    private func takeRequest() -> Request? {
        presentedController = nil
        let req = activeRequest
        activeRequest = nil
        return req
    }

    private func complete(_ payload: [String: Any]) {
        takeRequest()?.callback(payload)
    }

    /** 使用 ImageIO 将图片按 EXIF 方向扶正并按 maxDimension 缩放为 JPEG。 */
    private static func encodeUprightJPEG(data: Data, maxDimension: Int?, quality: Double) -> Data? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
        let width = (properties?[kCGImagePropertyPixelWidth] as? Int) ?? 0
        let height = (properties?[kCGImagePropertyPixelHeight] as? Int) ?? 0
        let longest = max(width, height)
        let targetMax = (maxDimension != nil && maxDimension! > 0) ? min(maxDimension!, max(longest, 1)) : max(longest, 1)
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: targetMax,
        ]
        guard let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
            return nil
        }
        let destinationData = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(destinationData, UTType.jpeg.identifier as CFString, 1, nil) else {
            return nil
        }
        let clampedQuality = min(max(quality, 0.1), 1.0)
        CGImageDestinationAddImage(destination, cgImage, [kCGImageDestinationLossyCompressionQuality: clampedQuality] as CFDictionary)
        guard CGImageDestinationFinalize(destination) else { return nil }
        return destinationData as Data
    }
}

// MARK: - Photo Library

@objc(LynxAngularPhotoLibraryModule)
public final class LynxAngularPhotoLibraryModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxPhotoLibrary" }

    public static var methodLookup: [String: String] {
        [
            "permission": NSStringFromSelector(#selector(permission(_:))),
            "save": NSStringFromSelector(#selector(save(_:callback:))),
        ]
    }

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    private static var hasUsageKey: Bool {
        AngularLynxUsageGuard.hasUsageDescription("NSPhotoLibraryAddUsageDescription")
    }

    @objc public func permission(_ callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(["permission": "unavailable"])
            return
        }
        callback(["permission": Self.permissionName(PHPhotoLibrary.authorizationStatus(for: .addOnly))])
    }

    @objc public func save(_ request: [String: Any], callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSPhotoLibraryAddUsageDescription", feature: "Photo Library"))
            return
        }
        guard let base64 = request["base64"] as? String, let data = Data(base64Encoded: base64) else {
            callback(["error": "failed", "message": "Invalid base64 media payload."])
            return
        }
        let mimeType = (request["type"] as? String) ?? "image/jpeg"
        let isVideo = mimeType.hasPrefix("video/")
        let fallbackName = isVideo ? "video.mp4" : "photo.jpg"
        let fileName = AngularLynxUIKitSupport.safeFileName(request["name"] as? String, fallback: fallbackName)

        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            let permission = Self.permissionName(status)
            guard status == .authorized || status == .limited else {
                callback([
                    "error": "permission-denied",
                    "message": "Photo library add-only permission was denied.",
                    "permission": permission,
                ])
                return
            }
            var tempDir: URL?
            if isVideo {
                let dir = FileManager.default.temporaryDirectory
                    .appendingPathComponent("AngularLynxPhotoLibrary", isDirectory: true)
                    .appendingPathComponent(UUID().uuidString, isDirectory: true)
                do {
                    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                    try data.write(to: dir.appendingPathComponent(fileName))
                    tempDir = dir
                } catch {
                    try? FileManager.default.removeItem(at: dir)
                    callback(["error": "failed", "message": error.localizedDescription, "permission": permission])
                    return
                }
            }
            var assetID: String?
            PHPhotoLibrary.shared().performChanges({
                let creation = PHAssetCreationRequest.forAsset()
                let opts = PHAssetResourceCreationOptions()
                opts.originalFilename = fileName
                if let dir = tempDir {
                    creation.addResource(with: .video, fileURL: dir.appendingPathComponent(fileName), options: opts)
                } else {
                    creation.addResource(with: .photo, data: data, options: opts)
                }
                assetID = creation.placeholderForCreatedAsset?.localIdentifier
            }) { success, error in
                if let dir = tempDir { try? FileManager.default.removeItem(at: dir) }
                if success, let assetID {
                    callback(["id": assetID, "permission": permission])
                } else {
                    callback(["error": "failed", "message": error?.localizedDescription ?? "Failed to save media.", "permission": permission])
                }
            }
        }
    }

    private static func permissionName(_ status: PHAuthorizationStatus) -> String {
        switch status {
        case .authorized, .limited: return "granted"
        case .notDetermined: return "undetermined"
        case .denied, .restricted: return "denied"
        @unknown default: return "denied"
        }
    }
}

// MARK: - File Picker

@objc(LynxAngularFilePickerModule)
public final class LynxAngularFilePickerModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate
{
    public static var name: String { "AngularLynxFilePicker" }

    public static var methodLookup: [String: String] {
        [
            "pick": NSStringFromSelector(#selector(pick(_:callback:))),
            "save": NSStringFromSelector(#selector(save(_:callback:))),
            "recover": NSStringFromSelector(#selector(recover(_:))),
        ]
    }

    private enum Request {
        case pick(maxBytes: Int, callback: LynxCallbackBlock)
        case save(folder: URL, callback: LynxCallbackBlock)
    }

    private weak var lynxContext: LynxContext?
    private var activeRequest: Request?
    private weak var presentedPicker: UIDocumentPickerViewController?

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    public required init(lynxContext: LynxContext) {
        self.lynxContext = lynxContext
        super.init()
        AngularLynxContextRegistry.shared.register(self, for: lynxContext)
    }

    public required init(lynxContext: LynxContext, withParam param: Any) {
        self.lynxContext = lynxContext
        super.init()
        AngularLynxContextRegistry.shared.register(self, for: lynxContext)
        _ = param
    }

    public func destroy() {
        AngularLynxContextRegistry.shared.unregister(self, for: lynxContext)
        angularLynxDestroy()
    }

    func angularLynxDestroy() {
        DispatchQueue.main.async {
            self.presentedPicker?.dismiss(animated: false)
            self.presentedPicker = nil
            if case .save(let folder, _) = self.activeRequest {
                try? FileManager.default.removeItem(at: folder)
            }
            self.activeRequest = nil
            self.lynxContext = nil
        }
    }

    @objc public func pick(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        let rawTypes = (options["types"] as? [String]) ?? []
        let types = Self.resolveTypes(rawTypes)
        let multiple = (options["multiple"] as? Bool) ?? false
        let maxBytes = (options["maxBytes"] as? NSNumber)?.intValue ?? Int.max
        DispatchQueue.main.async {
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: true)
            picker.allowsMultipleSelection = multiple
            self.present(picker, request: .pick(maxBytes: maxBytes, callback: callback))
        }
    }

    @objc public func recover(_ callback: @escaping LynxCallbackBlock) {
        callback(["canceled": true])
    }

    @objc public func save(_ file: [String: Any], callback: @escaping LynxCallbackBlock) {
        guard let base64 = file["base64"] as? String, let data = Data(base64Encoded: base64) else {
            callback(["error": "failed", "message": "Invalid base64 file content."])
            return
        }
        let folder = FileManager.default.temporaryDirectory
            .appendingPathComponent("AngularLynxFilePicker", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        let fileName = AngularLynxUIKitSupport.safeFileName(file["name"] as? String, fallback: "export.bin")
        let targetURL = folder.appendingPathComponent(fileName)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try data.write(to: targetURL)
        } catch {
            try? FileManager.default.removeItem(at: folder)
            callback(["error": "failed", "message": error.localizedDescription])
            return
        }
        DispatchQueue.main.async {
            let picker = UIDocumentPickerViewController(forExporting: [targetURL], asCopy: true)
            self.present(picker, request: .save(folder: folder, callback: callback))
        }
    }

    private func present(_ picker: UIDocumentPickerViewController, request: Request) {
        guard activeRequest == nil else {
            finish(request, payload: ["error": "busy", "message": "A document picker is already open."])
            return
        }
        guard let presenter = AngularLynxUIKitSupport.topViewController() else {
            finish(request, payload: ["error": "failed", "message": "No view controller available to present document picker."])
            return
        }
        picker.delegate = self
        picker.presentationController?.delegate = self
        activeRequest = request
        presentedPicker = picker
        presenter.present(picker, animated: true)
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let request = takeRequest() else { return }
        switch request {
        case .save:
            finish(request, payload: ["saved": true])
        case .pick(let maxBytes, _):
            DispatchQueue.global(qos: .userInitiated).async {
                var files: [[String: Any]] = []
                for url in urls {
                    do {
                        let data = try Data(contentsOf: url)
                        if data.count > maxBytes {
                            self.finish(request, payload: ["error": "too-large", "message": "Selected file exceeds maxBytes limit."])
                            return
                        }
                        let mime = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
                        files.append([
                            "base64": data.base64EncodedString(),
                            "name": url.lastPathComponent,
                            "type": mime,
                            "size": data.count,
                        ])
                    } catch {
                        self.finish(request, payload: ["error": "failed", "message": error.localizedDescription])
                        return
                    }
                }
                self.finish(request, payload: ["files": files])
            }
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        cancelActive()
    }

    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        cancelActive()
    }

    private func cancelActive() {
        guard let request = takeRequest() else { return }
        switch request {
        case .pick: finish(request, payload: ["canceled": true])
        case .save: finish(request, payload: ["saved": false])
        }
    }

    private func takeRequest() -> Request? {
        presentedPicker = nil
        let req = activeRequest
        activeRequest = nil
        return req
    }

    private func finish(_ request: Request, payload: [String: Any]) {
        switch request {
        case .pick(_, let cb):
            cb(payload)
        case .save(let folder, let cb):
            try? FileManager.default.removeItem(at: folder)
            cb(payload)
        }
    }

    private static func resolveTypes(_ raw: [String]) -> [UTType] {
        let resolved = raw.compactMap { item -> UTType? in
            if let mime = UTType(mimeType: item) { return mime }
            if let ext = UTType(filenameExtension: item.trimmingCharacters(in: CharacterSet(charactersIn: "."))) { return ext }
            return UTType(item)
        }
        return resolved.isEmpty ? [.item] : resolved
    }
}
