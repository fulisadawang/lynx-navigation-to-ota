import AVFoundation
import Contacts
import ContactsUI
import EventKit
#if canImport(EventKitUI)
import EventKitUI
#endif
import Foundation
import ImageIO
import Lynx
import Photos
import PhotosUI
import UIKit
import UniformTypeIdentifiers

/**
 * AngularLynx 媒体、文件与个人信息类原生能力模块：
 * - AngularLynxImagePicker（PHPickerViewController + UIImagePickerController + ImageIO EXIF 扶正缩放）
 * - AngularLynxPhotoLibrary（PHPhotoLibrary .addOnly 图片/视频保存，守卫 NSPhotoLibraryAddUsageDescription）
 * - AngularLynxFilePicker（UIDocumentPickerViewController asCopy 导入与 forExporting 导出）
 * - AngularLynxContacts（CNContactStore 读写联系人，守卫 NSContactsUsageDescription）
 * - AngularLynxContactPicker（CNContactPickerViewController 零权限单选联系人）
 * - AngularLynxCalendar（EKEventStore + EKEventEditViewController 日历事件增删查，守卫日历权限声明）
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

// MARK: - Contacts & Contact Picker

@objc(LynxAngularContactsModule)
public final class LynxAngularContactsModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxContacts" }

    public static var methodLookup: [String: String] {
        [
            "permission": NSStringFromSelector(#selector(permission(_:))),
            "requestPermission": NSStringFromSelector(#selector(requestPermission(_:))),
            "getAll": NSStringFromSelector(#selector(getAll(_:callback:))),
            "save": NSStringFromSelector(#selector(save(_:callback:))),
        ]
    }

    private let queue = DispatchQueue(label: "com.lynxshell.angularlynx.contacts", qos: .userInitiated)

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    private static var hasUsageKey: Bool {
        AngularLynxUsageGuard.hasUsageDescription("NSContactsUsageDescription")
    }

    private static func currentPermissionName() -> String {
        guard hasUsageKey else { return "unavailable" }
        let status = CNContactStore.authorizationStatus(for: .contacts)
        if #available(iOS 18.0, *), status == .limited {
            return "limited"
        }
        switch status {
        case .authorized: return "granted"
        case .notDetermined: return "undetermined"
        case .denied, .restricted: return "denied"
        default: return "denied"
        }
    }

    @objc public func permission(_ callback: @escaping LynxCallbackBlock) {
        callback(["permission": Self.currentPermissionName()])
    }

    @objc public func requestPermission(_ callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSContactsUsageDescription", feature: "Contacts"))
            return
        }
        if CNContactStore.authorizationStatus(for: .contacts) == .notDetermined {
            CNContactStore().requestAccess(for: .contacts) { _, _ in
                callback(["permission": Self.currentPermissionName()])
            }
        } else {
            callback(["permission": Self.currentPermissionName()])
        }
    }

    @objc public func getAll(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSContactsUsageDescription", feature: "Contacts"))
            return
        }
        let fields = Set((options["fields"] as? [String]) ?? ["phones", "emails"])
        ensureAuthorized { permission in
            guard permission == "granted" || permission == "limited" else {
                callback(["error": "permission-denied", "message": "Contacts access was denied."])
                return
            }
            self.queue.async {
                do {
                    var keys: [CNKeyDescriptor] = [
                        CNContactFormatter.descriptorForRequiredKeys(for: .fullName),
                        CNContactOrganizationNameKey as CNKeyDescriptor,
                    ]
                    if fields.contains("phones") { keys.append(CNContactPhoneNumbersKey as CNKeyDescriptor) }
                    if fields.contains("emails") { keys.append(CNContactEmailAddressesKey as CNKeyDescriptor) }
                    if fields.contains("postalAddresses") { keys.append(CNContactPostalAddressesKey as CNKeyDescriptor) }
                    let request = CNContactFetchRequest(keysToFetch: keys)
                    var results: [[String: Any]] = []
                    try CNContactStore().enumerateContacts(with: request) { contact, _ in
                        results.append(Self.describe(contact, fields: fields))
                    }
                    callback(["permission": permission, "contacts": results])
                } catch {
                    callback(["error": "failed", "message": error.localizedDescription])
                }
            }
        }
    }

    @objc public func save(_ contactInput: [String: Any], callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSContactsUsageDescription", feature: "Contacts"))
            return
        }
        ensureAuthorized { permission in
            guard permission == "granted" || permission == "limited" else {
                callback(["error": "permission-denied", "message": "Contacts access was denied."])
                return
            }
            self.queue.async {
                let mutable = CNMutableContact()
                if let given = contactInput["givenName"] as? String { mutable.givenName = given }
                if let family = contactInput["familyName"] as? String { mutable.familyName = family }
                if mutable.givenName.isEmpty, let name = contactInput["name"] as? String {
                    mutable.givenName = name
                }
                if let org = contactInput["organization"] as? String { mutable.organizationName = org }
                if let phones = contactInput["phones"] as? [String] {
                    mutable.phoneNumbers = phones.map { CNLabeledValue(label: CNLabelPhoneNumberMobile, value: CNPhoneNumber(stringValue: $0)) }
                } else if let phone = contactInput["phone"] as? String, !phone.isEmpty {
                    mutable.phoneNumbers = [CNLabeledValue(label: CNLabelPhoneNumberMobile, value: CNPhoneNumber(stringValue: phone))]
                }
                if let emails = contactInput["emails"] as? [String] {
                    mutable.emailAddresses = emails.map { CNLabeledValue(label: CNLabelHome, value: $0 as NSString) }
                } else if let email = contactInput["email"] as? String, !email.isEmpty {
                    mutable.emailAddresses = [CNLabeledValue(label: CNLabelHome, value: email as NSString)]
                }
                let saveRequest = CNSaveRequest()
                saveRequest.add(mutable, toContainerWithIdentifier: nil)
                do {
                    try CNContactStore().execute(saveRequest)
                    callback(["id": mutable.identifier, "permission": permission])
                } catch {
                    callback(["error": "failed", "message": error.localizedDescription])
                }
            }
        }
    }

    private func ensureAuthorized(_ completion: @escaping (String) -> Void) {
        if CNContactStore.authorizationStatus(for: .contacts) == .notDetermined {
            CNContactStore().requestAccess(for: .contacts) { _, _ in
                completion(Self.currentPermissionName())
            }
        } else {
            completion(Self.currentPermissionName())
        }
    }

    static func describe(_ contact: CNContact, fields: Set<String> = ["phones", "emails", "postalAddresses"]) -> [String: Any] {
        let formattedName = CNContactFormatter.string(from: contact, style: .fullName) ?? contact.organizationName
        let phones = fields.contains("phones") ? contact.phoneNumbers.map(\.value.stringValue) : []
        let emails = fields.contains("emails") ? contact.emailAddresses.map { $0.value as String } : []
        let addresses: [[String: String]] = fields.contains("postalAddresses")
            ? contact.postalAddresses.map { addr in
                [
                    "street": addr.value.street,
                    "city": addr.value.city,
                    "state": addr.value.state,
                    "postalCode": addr.value.postalCode,
                    "country": addr.value.country,
                ]
            }
            : []
        return [
            "id": contact.identifier,
            "name": formattedName,
            "phones": phones,
            "emails": emails,
            "postalAddresses": addresses,
        ]
    }
}

@objc(LynxAngularContactPickerModule)
public final class LynxAngularContactPickerModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    CNContactPickerDelegate
{
    public static var name: String { "AngularLynxContactPicker" }

    public static var methodLookup: [String: String] {
        ["pick": NSStringFromSelector(#selector(pick(_:callback:)))]
    }

    private weak var lynxContext: LynxContext?
    private var openCallback: LynxCallbackBlock?
    private weak var presentedPicker: CNContactPickerViewController?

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
            self.openCallback = nil
            self.lynxContext = nil
        }
    }

    @objc public func pick(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        let select = (options["select"] as? String) ?? "contact"
        DispatchQueue.main.async {
            guard self.openCallback == nil else {
                callback(["error": "busy", "message": "Contact picker is already open."])
                return
            }
            guard let presenter = AngularLynxUIKitSupport.topViewController() else {
                callback(["error": "failed", "message": "No view controller available to present contact picker."])
                return
            }
            let picker = CNContactPickerViewController()
            picker.delegate = self
            if select == "phone" || select == "email" {
                let key = select == "phone" ? CNContactPhoneNumbersKey : CNContactEmailAddressesKey
                picker.displayedPropertyKeys = [key]
                picker.predicateForEnablingContact = NSPredicate(format: "%K.@count > 0", key)
                picker.predicateForSelectionOfContact = NSPredicate(value: false)
                picker.predicateForSelectionOfProperty = NSPredicate(format: "key == %@", key)
            } else {
                picker.predicateForSelectionOfContact = NSPredicate(value: true)
            }
            self.openCallback = callback
            self.presentedPicker = picker
            presenter.present(picker, animated: true)
        }
    }

    public func contactPicker(_ picker: CNContactPickerViewController, didSelect contact: CNContact) {
        finish(["contact": LynxAngularContactsModule.describe(contact)])
    }

    public func contactPicker(_ picker: CNContactPickerViewController, didSelect contactProperty: CNContactProperty) {
        var described = LynxAngularContactsModule.describe(contactProperty.contact, fields: [])
        if let phone = contactProperty.value as? CNPhoneNumber {
            described["phones"] = [phone.stringValue]
        } else if let email = contactProperty.value as? String {
            described["emails"] = [email]
        }
        finish(["contact": described])
    }

    public func contactPickerDidCancel(_ picker: CNContactPickerViewController) {
        finish(["canceled": true])
    }

    private func finish(_ payload: [String: Any]) {
        presentedPicker = nil
        let cb = openCallback
        openCallback = nil
        cb?(payload)
    }
}

// MARK: - Calendar

@objc(LynxAngularCalendarModule)
public final class LynxAngularCalendarModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    UIAdaptivePresentationControllerDelegate
{
    public static var name: String { "AngularLynxCalendar" }

    public static var methodLookup: [String: String] {
        [
            "permission": NSStringFromSelector(#selector(permission(_:))),
            "requestPermission": NSStringFromSelector(#selector(requestPermission(_:callback:))),
            "addEvent": NSStringFromSelector(#selector(addEvent(_:callback:))),
            "events": NSStringFromSelector(#selector(events(_:callback:))),
            "saveEvent": NSStringFromSelector(#selector(saveEvent(_:callback:))),
            "deleteEvent": NSStringFromSelector(#selector(deleteEvent(_:callback:))),
        ]
    }

    private weak var lynxContext: LynxContext?
    private let store = EKEventStore()
    private var editCallback: LynxCallbackBlock?
    private weak var presentedEditor: UIViewController?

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
            self.presentedEditor?.dismiss(animated: false)
            self.presentedEditor = nil
            self.editCallback = nil
            self.lynxContext = nil
        }
    }

    private static var hasFullUsageKey: Bool {
        AngularLynxUsageGuard.hasUsageDescription("NSCalendarsFullAccessUsageDescription")
            || AngularLynxUsageGuard.hasUsageDescription("NSCalendarsUsageDescription")
    }

    private static var hasWriteUsageKey: Bool {
        AngularLynxUsageGuard.hasUsageDescription("NSCalendarsWriteOnlyAccessUsageDescription")
            || hasFullUsageKey
    }

    private static func currentPermissionName() -> String {
        guard hasWriteUsageKey else { return "unavailable" }
        let status = EKEventStore.authorizationStatus(for: .event)
        if #available(iOS 17.0, *) {
            switch status {
            case .fullAccess: return "full"
            case .writeOnly: return "writeOnly"
            case .notDetermined: return "undetermined"
            case .denied, .restricted: return "denied"
            @unknown default: return "denied"
            }
        } else {
            switch status {
            case .authorized: return "full"
            case .notDetermined: return "undetermined"
            case .denied, .restricted: return "denied"
            default: return "denied"
            }
        }
    }

    @objc public func permission(_ callback: @escaping LynxCallbackBlock) {
        callback(["permission": Self.currentPermissionName()])
    }

    @objc public func requestPermission(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        let isWriteOnly = (options["access"] as? String) == "writeOnly" || ((options["writeOnly"] as? Bool) == true)
        requestAccess(writeOnly: isWriteOnly) { perm in
            callback(["permission": perm, "status": perm])
        }
    }

    @objc public func addEvent(_ eventData: [String: Any], callback: @escaping LynxCallbackBlock) {
#if canImport(EventKitUI)
        DispatchQueue.main.async {
            guard self.editCallback == nil else {
                callback(["error": "busy", "message": "Calendar editor is already open."])
                return
            }
            let openEditor = {
                guard let presenter = AngularLynxUIKitSupport.topViewController() else {
                    callback(["error": "failed", "message": "No view controller available to present calendar editor."])
                    return
                }
                let editor = EKEventEditViewController()
                editor.eventStore = self.store
                editor.event = self.buildEvent(from: eventData)
                editor.editViewDelegate = self
                editor.presentationController?.delegate = self
                self.editCallback = callback
                self.presentedEditor = editor
                presenter.present(editor, animated: true)
            }
            if #available(iOS 17.0, *) {
                openEditor()
            } else {
                self.requestAccess(writeOnly: false) { perm in
                    DispatchQueue.main.async {
                        if perm == "full" {
                            openEditor()
                        } else {
                            callback(["error": "permission-denied", "message": "Calendar permission is required on iOS < 17."])
                        }
                    }
                }
            }
        }
#else
        saveEvent(eventData, callback: callback)
#endif
    }

    @objc public func events(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        guard Self.hasFullUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSCalendarsFullAccessUsageDescription", feature: "Calendar"))
            return
        }
        guard let startMs = (options["start"] as? NSNumber)?.doubleValue ?? (options["startDate"] as? NSNumber)?.doubleValue,
              let endMs = (options["end"] as? NSNumber)?.doubleValue ?? (options["endDate"] as? NSNumber)?.doubleValue else {
            callback(["error": "failed", "message": "start and end timestamps (ms) are required."])
            return
        }
        requestAccess(writeOnly: false) { perm in
            guard perm == "full" else {
                callback(["error": "permission-denied", "message": "Full calendar permission was denied.", "permission": perm])
                return
            }
            let startDate = Date(timeIntervalSince1970: startMs / 1000.0)
            let endDate = Date(timeIntervalSince1970: endMs / 1000.0)
            let predicate = self.store.predicateForEvents(withStart: startDate, end: endDate, calendars: nil)
            let items: [[String: Any]] = self.store.events(matching: predicate).map { event in
                var encoded: [String: Any] = [
                    "id": event.eventIdentifier ?? "",
                    "title": event.title ?? "",
                    "start": event.startDate.timeIntervalSince1970 * 1000.0,
                    "end": event.endDate.timeIntervalSince1970 * 1000.0,
                    "allDay": event.isAllDay,
                ]
                if let loc = event.location { encoded["location"] = loc }
                if let notes = event.notes { encoded["notes"] = notes }
                return encoded
            }
            callback(["permission": perm, "events": items])
        }
    }

    @objc public func saveEvent(_ eventData: [String: Any], callback: @escaping LynxCallbackBlock) {
        guard Self.hasWriteUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSCalendarsWriteOnlyAccessUsageDescription", feature: "Calendar"))
            return
        }
        requestAccess(writeOnly: true) { perm in
            guard perm == "full" || perm == "writeOnly" else {
                callback(["error": "permission-denied", "message": "Calendar write permission was denied.", "permission": perm])
                return
            }
            let event = self.buildEvent(from: eventData)
            event.calendar = self.store.defaultCalendarForNewEvents
            do {
                try self.store.save(event, span: .thisEvent)
                callback(["permission": perm, "id": event.eventIdentifier ?? ""])
            } catch {
                callback(["error": "failed", "message": error.localizedDescription])
            }
        }
    }

    @objc public func deleteEvent(_ id: String, callback: @escaping LynxCallbackBlock) {
        guard Self.hasFullUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSCalendarsFullAccessUsageDescription", feature: "Calendar"))
            return
        }
        requestAccess(writeOnly: false) { perm in
            guard perm == "full" else {
                callback(["error": "permission-denied", "message": "Full calendar permission is required to delete events.", "permission": perm])
                return
            }
            guard let event = self.store.event(withIdentifier: id) else {
                callback(["error": "notFound", "message": "Calendar event not found."])
                return
            }
            do {
                try self.store.remove(event, span: .thisEvent)
                callback(["deleted": true])
            } catch {
                callback(["error": "failed", "message": error.localizedDescription])
            }
        }
    }

    private func buildEvent(from data: [String: Any]) -> EKEvent {
        let event = EKEvent(eventStore: store)
        event.title = (data["title"] as? String) ?? "Untitled Event"
        let now = Date()
        let startMs = (data["start"] as? NSNumber)?.doubleValue ?? (data["startDate"] as? NSNumber)?.doubleValue
        let endMs = (data["end"] as? NSNumber)?.doubleValue ?? (data["endDate"] as? NSNumber)?.doubleValue
        event.startDate = startMs.map { Date(timeIntervalSince1970: $0 / 1000.0) } ?? now
        event.endDate = endMs.map { Date(timeIntervalSince1970: $0 / 1000.0) } ?? event.startDate.addingTimeInterval(3600)
        event.isAllDay = (data["allDay"] as? Bool) ?? false
        if let location = data["location"] as? String { event.location = location }
        if let notes = data["notes"] as? String { event.notes = notes }
        return event
    }

    private func requestAccess(writeOnly: Bool, completion: @escaping (String) -> Void) {
        let hasKey = writeOnly ? Self.hasWriteUsageKey : Self.hasFullUsageKey
        guard hasKey else {
            completion("unavailable")
            return
        }
        if #available(iOS 17.0, *) {
            if writeOnly {
                store.requestWriteOnlyAccessToEvents { _, _ in
                    completion(Self.currentPermissionName())
                }
            } else {
                store.requestFullAccessToEvents { _, _ in
                    completion(Self.currentPermissionName())
                }
            }
        } else {
            store.requestAccess(to: .event) { _, _ in
                completion(Self.currentPermissionName())
            }
        }
    }

    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        finishEditor(["result": "canceled"])
    }

    fileprivate func finishEditor(_ payload: [String: Any]) {
        presentedEditor = nil
        let cb = editCallback
        editCallback = nil
        cb?(payload)
    }
}

#if canImport(EventKitUI)
extension LynxAngularCalendarModule: EKEventEditViewDelegate {
    public func eventEditViewController(
        _ controller: EKEventEditViewController,
        didCompleteWith action: EKEventEditViewAction
    ) {
        controller.dismiss(animated: true)
        switch action {
        case .saved: finishEditor(["result": "saved", "id": controller.event?.eventIdentifier ?? ""])
        case .deleted: finishEditor(["result": "deleted"])
        case .canceled: finishEditor(["result": "canceled"])
        @unknown default: finishEditor(["result": "canceled"])
        }
    }
}
#endif
