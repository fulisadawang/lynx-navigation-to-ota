import Foundation
import Lynx

/// Native chunk-by-chunk HTTP streaming module (`AngularLynxHttpStream`) backed
/// by a dedicated `URLSession` (`HTTPCookieStorage.shared`, `URLSessionDataDelegate`).
///
/// Emits `angularLynxHttpStream` global events on the owning `LynxContext`:
/// - `{ id, type: "head", status, statusText, url, redirected, headers }`
/// - `{ id, type: "chunk", base64 }` (sliced to <= 16 KiB per event)
/// - `{ id, type: "end" }`
/// - `{ id, type: "error", message }`
///
/// Tracks live instances per `LynxContext` so `LynxNativeRuntime.destroyView:`
/// cancels all in-flight streams and invalidates the session cleanly.
@objc(LynxHttpStreamModule)
public final class LynxHttpStreamModule: NSObject, LynxContextModule {
    public static var name: String { "AngularLynxHttpStream" }

    public static var methodLookup: [String: String] {
        [
            "start": NSStringFromSelector(#selector(start(_:url:method:headers:bodyText:bodyBase64:))),
            "cancel": NSStringFromSelector(#selector(cancel(_:))),
        ]
    }

    private static let eventName = "angularLynxHttpStream"
    private static let maxChunkBytes = 16 * 1024

    private final class WeakBox {
        weak var value: LynxHttpStreamModule?
        init(_ value: LynxHttpStreamModule) {
            self.value = value
        }
    }

    private static let instancesLock = NSLock()
    private static var instancesByContext: [ObjectIdentifier: [WeakBox]] = [:]

    private static func registerInstance(_ module: LynxHttpStreamModule, for context: LynxContext) {
        let key = ObjectIdentifier(context)
        instancesLock.lock()
        var list = (instancesByContext[key] ?? []).filter { $0.value != nil }
        list.append(WeakBox(module))
        instancesByContext[key] = list
        instancesLock.unlock()
    }

    private static func unregisterInstance(_ module: LynxHttpStreamModule, key: ObjectIdentifier?) {
        guard let key = key else { return }
        instancesLock.lock()
        if var list = instancesByContext[key] {
            list.removeAll { $0.value == nil || $0.value === module }
            if list.isEmpty {
                instancesByContext.removeValue(forKey: key)
            } else {
                instancesByContext[key] = list
            }
        }
        instancesLock.unlock()
    }

    /// Cancels all active HTTP streams associated with `context` before its LynxView tears down.
    @objc(destroyForContext:)
    public static func destroy(for context: LynxContext?) {
        guard let context = context else { return }
        let key = ObjectIdentifier(context)
        instancesLock.lock()
        let boxes = instancesByContext.removeValue(forKey: key) ?? []
        instancesLock.unlock()
        for box in boxes {
            box.value?.destroy()
        }
    }

    private final class StreamEntry {
        let id: Int
        let requestURL: String
        let task: URLSessionDataTask
        var redirected = false
        var canceled = false

        init(id: Int, requestURL: String, task: URLSessionDataTask) {
            self.id = id
            self.requestURL = requestURL
            self.task = task
        }
    }

    /// Separate weak-referencing delegate so `URLSession` never retains `LynxHttpStreamModule`.
    private final class SessionDelegate: NSObject, URLSessionDataDelegate {
        weak var owner: LynxHttpStreamModule?

        init(owner: LynxHttpStreamModule) {
            self.owner = owner
        }

        func urlSession(
            _ session: URLSession,
            task: URLSessionTask,
            willPerformHTTPRedirection response: HTTPURLResponse,
            newRequest request: URLRequest,
            completionHandler: @escaping (URLRequest?) -> Void
        ) {
            owner?.handleRedirect(task: task)
            completionHandler(request)
        }

        func urlSession(
            _ session: URLSession,
            dataTask: URLSessionDataTask,
            didReceive response: URLResponse,
            completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
        ) {
            let allow = owner?.handleResponse(dataTask: dataTask, response: response) ?? false
            completionHandler(allow ? .allow : .cancel)
        }

        func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
            owner?.handleData(dataTask: dataTask, data: data)
        }

        func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
            owner?.handleCompletion(task: task, error: error)
        }
    }

    private weak var context: LynxContext?
    private var contextKey: ObjectIdentifier?
    private let lock = NSRecursiveLock()
    private var destroyed = false
    private var streamsById: [Int: StreamEntry] = [:]
    private var streamsByTaskId: [Int: StreamEntry] = [:]
    private var session: URLSession?

    public override init() {
        super.init()
    }

    public init(param: Any) {
        super.init()
    }

    public required init(lynxContext context: LynxContext) {
        self.context = context
        self.contextKey = ObjectIdentifier(context)
        super.init()
        Self.registerInstance(self, for: context)
    }

    public required init(lynxContext context: LynxContext, withParam param: Any) {
        self.context = context
        self.contextKey = ObjectIdentifier(context)
        super.init()
        Self.registerInstance(self, for: context)
    }

    deinit {
        Self.unregisterInstance(self, key: contextKey)
        session?.invalidateAndCancel()
    }

    private func ensureSession() -> URLSession {
        if let existing = session {
            return existing
        }
        let configuration = URLSessionConfiguration.default
        configuration.httpCookieStorage = HTTPCookieStorage.shared
        configuration.httpShouldSetCookies = true
        configuration.timeoutIntervalForRequest = 30
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        let delegateQueue = OperationQueue()
        delegateQueue.name = "com.example.lynxshell.httpstream"
        delegateQueue.maxConcurrentOperationCount = 1
        let created = URLSession(
            configuration: configuration,
            delegate: SessionDelegate(owner: self),
            delegateQueue: delegateQueue
        )
        session = created
        return created
    }

    /// Starts a streaming HTTP request identified by `streamID`.
    @objc public func start(
        _ streamID: Int,
        url: String,
        method: String,
        headers: Any?,
        bodyText: Any?,
        bodyBase64: Any?
    ) {
        lock.lock()
        if destroyed {
            lock.unlock()
            return
        }
        lock.unlock()

        cancel(streamID)

        guard let targetURL = URL(string: url),
              let scheme = targetURL.scheme?.lowercased(),
              scheme == "http" || scheme == "https"
        else {
            emitError(streamID, message: "\(url) is not a valid HTTP URL.")
            return
        }

        let upperMethod = method.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            ? "GET"
            : method.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()

        var request = URLRequest(url: targetURL)
        request.httpMethod = upperMethod
        if let headerDict = headers as? [String: Any] {
            for (key, rawValue) in headerDict {
                if rawValue is NSNull { continue }
                request.addValue(String(describing: rawValue), forHTTPHeaderField: key)
            }
        }

        if upperMethod != "GET" && upperMethod != "HEAD" {
            if let base64 = bodyBase64 as? String {
                request.httpBody = Data(base64Encoded: base64) ?? Data()
            } else if let text = bodyText as? String {
                request.httpBody = Data(text.utf8)
            }
        }

        lock.lock()
        guard !destroyed else {
            lock.unlock()
            return
        }
        let activeSession = ensureSession()
        let task = activeSession.dataTask(with: request)
        let entry = StreamEntry(id: streamID, requestURL: url, task: task)
        streamsById[streamID] = entry
        streamsByTaskId[task.taskIdentifier] = entry
        lock.unlock()

        task.resume()
    }

    /// Cancels an active streaming request without emitting an error event.
    @objc public func cancel(_ streamID: Int) {
        lock.lock()
        guard let entry = streamsById.removeValue(forKey: streamID) else {
            lock.unlock()
            return
        }
        entry.canceled = true
        streamsByTaskId.removeValue(forKey: entry.task.taskIdentifier)
        lock.unlock()
        entry.task.cancel()
    }

    /// Cancels all active streams and invalidates the underlying `URLSession`.
    @objc public func destroy() {
        Self.unregisterInstance(self, key: contextKey)
        contextKey = nil
        lock.lock()
        destroyed = true
        let entries = Array(streamsById.values)
        streamsById.removeAll()
        streamsByTaskId.removeAll()
        let activeSession = session
        session = nil
        lock.unlock()

        for entry in entries {
            entry.canceled = true
            entry.task.cancel()
        }
        activeSession?.invalidateAndCancel()
        context = nil
    }

    // MARK: - URLSessionDataDelegate handlers

    private func handleRedirect(task: URLSessionTask) {
        lock.lock()
        streamsByTaskId[task.taskIdentifier]?.redirected = true
        lock.unlock()
    }

    private func handleResponse(dataTask: URLSessionDataTask, response: URLResponse) -> Bool {
        lock.lock()
        guard !destroyed,
              let entry = streamsByTaskId[dataTask.taskIdentifier],
              !entry.canceled
        else {
            lock.unlock()
            return false
        }
        let streamID = entry.id
        let redirected = entry.redirected
        let fallbackURL = entry.requestURL
        lock.unlock()

        let httpResponse = response as? HTTPURLResponse
        let status = httpResponse?.statusCode ?? 200
        let statusText = HTTPURLResponse.localizedString(forStatusCode: status)
        let finalURL = httpResponse?.url?.absoluteString ?? response.url?.absoluteString ?? fallbackURL
        var headers: [String: String] = [:]
        if let allFields = httpResponse?.allHeaderFields {
            for (rawKey, rawValue) in allFields {
                let key = String(describing: rawKey).lowercased()
                let value = String(describing: rawValue)
                if let existing = headers[key] {
                    headers[key] = "\(existing), \(value)"
                } else {
                    headers[key] = value
                }
            }
        }

        emit([
            "id": streamID,
            "type": "head",
            "status": status,
            "statusText": statusText,
            "url": finalURL,
            "redirected": redirected,
            "headers": headers,
        ])
        return true
    }

    private func handleData(dataTask: URLSessionDataTask, data: Data) {
        guard !data.isEmpty else { return }
        lock.lock()
        guard !destroyed,
              let entry = streamsByTaskId[dataTask.taskIdentifier],
              !entry.canceled
        else {
            lock.unlock()
            return
        }
        let streamID = entry.id
        lock.unlock()

        if data.count <= Self.maxChunkBytes {
            emit([
                "id": streamID,
                "type": "chunk",
                "base64": data.base64EncodedString(),
            ])
            return
        }

        var offset = data.startIndex
        while offset < data.endIndex {
            let end = data.index(offset, offsetBy: Self.maxChunkBytes, limitedBy: data.endIndex) ?? data.endIndex
            let slice = data[offset..<end]
            emit([
                "id": streamID,
                "type": "chunk",
                "base64": slice.base64EncodedString(),
            ])
            offset = end
        }
    }

    private func handleCompletion(task: URLSessionTask, error: Error?) {
        lock.lock()
        guard let entry = streamsByTaskId.removeValue(forKey: task.taskIdentifier) else {
            lock.unlock()
            return
        }
        if streamsById[entry.id] === entry {
            streamsById.removeValue(forKey: entry.id)
        }
        let shouldIgnore = destroyed || entry.canceled
        let streamID = entry.id
        lock.unlock()

        guard !shouldIgnore else { return }
        if let error = error {
            emitError(streamID, message: error.localizedDescription)
        } else {
            emit([
                "id": streamID,
                "type": "end",
            ])
        }
    }

    private func emitError(_ id: Int, message: String) {
        emit([
            "id": id,
            "type": "error",
            "message": message,
        ])
    }

    private func emit(_ payload: [String: Any]) {
        context?.sendGlobalEvent(Self.eventName, withParams: [payload])
    }
}
