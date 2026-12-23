import AVFoundation
import Foundation
import Lynx
import UIKit

/** AngularLynx 相机扫码模块（`LynxCapacitorKit/Media` Subspec）。 */

// MARK: - Barcode Scanner

@objc(LynxAngularBarcodeScannerModule)
public final class LynxAngularBarcodeScannerModule: NSObject, LynxContextModule, AngularLynxContextDestroyable {
    public static var name: String { "AngularLynxBarcodeScanner" }

    public static var methodLookup: [String: String] {
        ["scan": NSStringFromSelector(#selector(scan(_:callback:)))]
    }

    private weak var lynxContext: LynxContext?
    private weak var activeController: AngularLynxBarcodeScannerViewController?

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
            self.activeController?.dismiss(animated: false)
            self.activeController = nil
            self.lynxContext = nil
        }
    }

    @objc public func scan(_ request: [String: Any], callback: @escaping LynxCallbackBlock) {
        let formats = (request["formats"] as? [String]) ?? []
        DispatchQueue.main.async {
            guard AngularLynxUsageGuard.hasUsageDescription("NSCameraUsageDescription") else {
                callback(AngularLynxUsageGuard.missingKeyError("NSCameraUsageDescription", feature: "Barcode Scanner"))
                return
            }
            guard AVCaptureDevice.default(for: .video) != nil else {
                callback(["error": "unavailable", "message": "No camera device is available."])
                return
            }
            guard self.activeController == nil else {
                callback(["error": "busy", "message": "A barcode scan is already open."])
                return
            }
            let status = AVCaptureDevice.authorizationStatus(for: .video)
            switch status {
            case .authorized:
                self.presentScanner(formats: formats, callback: callback)
            case .notDetermined:
                AVCaptureDevice.requestAccess(for: .video) { granted in
                    DispatchQueue.main.async {
                        if granted {
                            self.presentScanner(formats: formats, callback: callback)
                        } else {
                            callback(["error": "denied", "message": "Camera access was denied."])
                        }
                    }
                }
            default:
                callback(["error": "denied", "message": "Camera access is denied."])
            }
        }
    }

    private func presentScanner(formats: [String], callback: @escaping LynxCallbackBlock) {
        guard let presenter = AngularLynxUIKitSupport.topViewController() else {
            callback(["error": "failed", "message": "No active view controller to present scanner."])
            return
        }
        let vc = AngularLynxBarcodeScannerViewController(formats: formats) { [weak self] result in
            self?.activeController = nil
            callback(result)
        }
        let nav = UINavigationController(rootViewController: vc)
        nav.modalPresentationStyle = .fullScreen
        activeController = vc
        presenter.present(nav, animated: true)
    }
}

private final class AngularLynxBarcodeScannerViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let requestedFormats: [String]
    private var completion: (([String: Any]) -> Void)?
    private let session = AVCaptureSession()
    private let sessionQueue = DispatchQueue(label: "com.lynxshell.angularlynx.barcode")
    private var previewLayer: AVCaptureVideoPreviewLayer?

    init(formats: [String], completion: @escaping ([String: Any]) -> Void) {
        self.requestedFormats = formats
        self.completion = completion
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        title = "Scan Barcode"
        navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .cancel, target: self, action: #selector(cancelTapped))
        setupSession()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer?.frame = view.bounds
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        sessionQueue.async {
            if self.session.isRunning { self.session.stopRunning() }
        }
    }

    private func setupSession() {
        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input) else {
            finish(["error": "unavailable", "message": "Unable to initialize camera input."])
            return
        }
        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else {
            finish(["error": "unavailable", "message": "Unable to attach metadata output."])
            return
        }
        session.addInput(input)
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        let desired = Self.metadataTypes(for: requestedFormats)
        let supported = desired.filter { output.availableMetadataObjectTypes.contains($0) }
        output.metadataObjectTypes = supported.isEmpty ? output.availableMetadataObjectTypes : supported

        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        layer.frame = view.bounds
        view.layer.addSublayer(layer)
        previewLayer = layer

        sessionQueue.async { self.session.startRunning() }
    }

    @objc private func cancelTapped() {
        finish(["error": "canceled", "message": "Barcode scan was canceled."])
    }

    func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput metadataObjects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard let readable = metadataObjects.first as? AVMetadataMachineReadableCodeObject,
              let value = readable.stringValue else { return }
        sessionQueue.async {
            if self.session.isRunning { self.session.stopRunning() }
        }
        finish([
            "format": Self.formatName(readable.type),
            "value": value,
        ])
    }

    private func finish(_ result: [String: Any]) {
        guard let done = completion else { return }
        completion = nil
        dismiss(animated: true) { done(result) }
    }

    private static func metadataTypes(for formats: [String]) -> [AVMetadataObject.ObjectType] {
        let map: [String: [AVMetadataObject.ObjectType]] = [
            "qr": [.qr],
            "aztec": [.aztec],
            "dataMatrix": [.dataMatrix],
            "pdf417": [.pdf417],
            "ean13": [.ean13],
            "ean8": [.ean8],
            "upcA": [.ean13],
            "upcE": [.upce],
            "code39": [.code39, .code39Mod43],
            "code93": [.code93],
            "code128": [.code128],
            "itf": [.itf14, .interleaved2of5],
        ]
        if formats.isEmpty {
            return Array(Set(map.values.flatMap { $0 }))
        }
        return Array(Set(formats.flatMap { map[$0] ?? [] }))
    }

    private static func formatName(_ type: AVMetadataObject.ObjectType) -> String {
        switch type {
        case .qr: return "qr"
        case .aztec: return "aztec"
        case .dataMatrix: return "dataMatrix"
        case .pdf417: return "pdf417"
        case .ean13: return "ean13"
        case .ean8: return "ean8"
        case .upce: return "upcE"
        case .code39, .code39Mod43: return "code39"
        case .code93: return "code93"
        case .code128: return "code128"
        case .itf14, .interleaved2of5: return "itf"
        default: return type.rawValue
        }
    }
}
