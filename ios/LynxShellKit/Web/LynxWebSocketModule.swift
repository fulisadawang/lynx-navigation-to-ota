import Foundation
import Lynx
import Network

/// Production WebSocket native module (`AngularLynxWebSocket`) backed by
/// Apple's `Network.framework` `NWConnection` and `NWProtocolWebSocket`.
///
/// Mirrors the AngularLynx WebSocket contract: 16 MiB send queue cap,
/// 240-second opening handshake timeout, 60-second close handshake timeout,
/// RFC 6455 ordered close handling, `HTTPCookieStorage.shared` cookie headers,
/// and `angularLynxWebSocket` global events. Tracks live instances per
/// `LynxContext` so `LynxNativeRuntime.destroyView:` closes open sockets cleanly.
@objc(LynxWebSocketModule)
public final class LynxWebSocketModule: NSObject, LynxContextModule {
    public static var name: String { "AngularLynxWebSocket" }

    public static var methodLookup: [String: String] {
        [
            "connect": NSStringFromSelector(#selector(connect(_:url:protocols:))),
            "sendText": NSStringFromSelector(#selector(sendText(_:text:))),
            "sendBinary": NSStringFromSelector(#selector(sendBinary(_:base64:))),
            "close": NSStringFromSelector(#selector(close(_:code:reason:))),
            "bufferedAmount": NSStringFromSelector(#selector(bufferedAmount(_:))),
        ]
    }

    private static let eventName = "angularLynxWebSocket"
    private static let maxQueue = 16 * 1024 * 1024
    private static let normalClosure = 1000
    private static let goingAway = 1001
    private static let noStatus = 1005
    private static let abnormalClosure = 1006
    private static let closeWait: TimeInterval = 60
    private static let openWait: TimeInterval = 240
    private static let endWait: TimeInterval = 1
    private static let goneWait: TimeInterval = 1

    private static let sendsCookies =
        Bundle.main.object(forInfoDictionaryKey: "AngularLynxWebSocketCookies") as? Bool ?? true

    private final class WeakBox {
        weak var value: LynxWebSocketModule?
        init(_ value: LynxWebSocketModule) {
            self.value = value
        }
    }

    private static let instancesLock = NSLock()
    private static var instancesByContext: [ObjectIdentifier: [WeakBox]] = [:]

    private static func registerInstance(_ module: LynxWebSocketModule, for context: LynxContext) {
        let key = ObjectIdentifier(context)
        instancesLock.lock()
        var list = (instancesByContext[key] ?? []).filter { $0.value != nil }
        list.append(WeakBox(module))
        instancesByContext[key] = list
        instancesLock.unlock()
    }

    private static func unregisterInstance(_ module: LynxWebSocketModule, key: ObjectIdentifier?) {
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

    /// Closes all active sockets associated with `context` before its LynxView tears down.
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

    private final class Socket {
        let connection: NWConnection
        var opened = false
        var deadline: DispatchSourceTimer?
        var queued = 0
        var closing = false
        var closeWritten = false
        var serverClose: ((LynxWebSocketModule) -> Void)?
        var ended = false

        init(connection: NWConnection) {
            self.connection = connection
        }
    }

    private weak var context: LynxContext?
    private var contextKey: ObjectIdentifier?
    private var sockets: [Int: Socket] = [:]
    private let lock = NSRecursiveLock()
    private let queue = DispatchQueue(label: "com.example.lynxshell.websocket")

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
    }

    /// Closes open sockets with code 1001 ("going away") and cancels unopened connections.
    @objc public func destroy() {
        Self.unregisterInstance(self, key: contextKey)
        contextKey = nil
        lock.lock()
        let open = sockets.values.map { (connection: $0.connection, opened: $0.opened) }
        for socket in sockets.values {
            socket.ended = true
            socket.deadline?.cancel()
            socket.deadline = nil
        }
        sockets.removeAll()
        lock.unlock()
        for (connection, opened) in open {
            connection.stateUpdateHandler = nil
            guard opened else {
                connection.cancel()
                continue
            }
            sendClose(connection, code: Self.goingAway, reason: nil) { _ in
                connection.cancel()
            }
            queue.asyncAfter(deadline: .now() + Self.goneWait) {
                connection.cancel()
            }
        }
    }

    @objc public func connect(_ socketID: Double, url: String, protocols: [String]?) {
        let id = Int(socketID)
        guard let target = URL(string: url),
              let scheme = target.scheme?.lowercased(),
              scheme == "ws" || scheme == "wss"
        else {
            fail(id, "\(url) is not a valid URL.")
            return
        }
        let options = NWProtocolWebSocket.Options()
        options.maximumMessageSize = Int.max
        options.autoReplyPing = true
        let names = protocols ?? []
        if !names.isEmpty {
            options.setSubprotocols(names)
        }
        let cookies = Self.sendsCookies ? Self.cookieHeaders(for: target) : []
        if !cookies.isEmpty {
            options.setAdditionalHeaders(cookies)
        }
        let parameters: NWParameters = scheme == "wss" ? .tls : .tcp
        parameters.defaultProtocolStack.applicationProtocols.insert(options, at: 0)
        let connection = NWConnection(to: .url(target), using: parameters)
        let socket = Socket(connection: connection)
        socket.deadline = after(Self.openWait) { [weak self, weak socket] in
            guard let self = self, let socket = socket else { return }
            self.lock.lock()
            let opened = socket.opened
            self.lock.unlock()
            guard !opened else { return }
            self.end(id, socket) {
                $0.fail(id, "The opening handshake didn't finish in \(Int(Self.openWait)) seconds.")
            }
        }
        lock.lock()
        sockets[id] = socket
        lock.unlock()
        connection.stateUpdateHandler = { [weak self] state in
            self?.changed(id, socket, state)
        }
        connection.start(queue: queue)
    }

    private func after(_ delay: TimeInterval, _ work: @escaping () -> Void) -> DispatchSourceTimer {
        let timer = DispatchSource.makeTimerSource(queue: queue)
        timer.schedule(deadline: .now() + delay, leeway: .seconds(1))
        timer.setEventHandler {
            timer.cancel()
            work()
        }
        timer.resume()
        return timer
    }

    private static func cookieHeaders(for target: URL) -> [(name: String, value: String)] {
        guard var components = URLComponents(url: target, resolvingAgainstBaseURL: false) else {
            return []
        }
        components.scheme = components.scheme?.lowercased() == "wss" ? "https" : "http"
        guard let httpURL = components.url,
              let cookies = HTTPCookieStorage.shared.cookies(for: httpURL),
              !cookies.isEmpty
        else {
            return []
        }
        return HTTPCookie.requestHeaderFields(with: cookies).map { (name: $0.key, value: $0.value) }
    }

    @objc public func sendText(_ socketID: Double, text: String) {
        send(Int(socketID), Data(text.utf8), opcode: .text)
    }

    @objc public func sendBinary(_ socketID: Double, base64: String) {
        send(Int(socketID), Data(base64Encoded: base64) ?? Data(), opcode: .binary)
    }

    private func send(_ id: Int, _ data: Data, opcode: NWProtocolWebSocket.Opcode) {
        lock.lock()
        guard let socket = sockets[id], socket.opened, !socket.closing else {
            lock.unlock()
            return
        }
        let size = data.count
        if socket.queued + size > Self.maxQueue {
            lock.unlock()
            end(id, socket) {
                $0.fail(id, "The socket's send queue is full: more than 16 MiB waits to be written.")
            }
            return
        }
        socket.queued += size
        defer { lock.unlock() }
        let metadata = NWProtocolWebSocket.Metadata(opcode: opcode)
        let contentContext = NWConnection.ContentContext(identifier: "message", metadata: [metadata])
        socket.connection.send(
            content: data,
            contentContext: contentContext,
            isComplete: true,
            completion: .contentProcessed { [weak self] error in
                guard let self = self else { return }
                self.lock.lock()
                socket.queued -= size
                self.lock.unlock()
                if let error = error {
                    self.end(id, socket) { $0.fail(id, error.localizedDescription) }
                }
            }
        )
    }

    @objc public func close(_ socketID: Double, code: Double, reason: String) {
        let id = Int(socketID)
        lock.lock()
        guard let socket = sockets[id], !socket.closing else {
            lock.unlock()
            return
        }
        guard socket.opened else {
            lock.unlock()
            end(id, socket) { $0.fail(id, "The connection was closed before it opened.") }
            return
        }
        socket.closing = true
        defer { lock.unlock() }
        sendClose(
            socket.connection,
            code: Int(code),
            reason: reason.isEmpty ? nil : Data(reason.utf8)
        ) { [weak self] error in
            guard let self = self else { return }
            if let error = error {
                self.end(id, socket) { $0.fail(id, error.localizedDescription) }
                return
            }
            self.lock.lock()
            socket.closeWritten = true
            let serverClose = socket.serverClose
            self.lock.unlock()
            if let serverClose = serverClose {
                self.end(id, socket, serverClose)
            }
        }
        socket.deadline = after(Self.closeWait) { [weak self, weak socket] in
            guard let self = self, let socket = socket else { return }
            self.end(id, socket) {
                $0.fail(id, "The server didn't answer the close in \(Int(Self.closeWait)) seconds.")
            }
        }
    }

    private func sendClose(
        _ connection: NWConnection,
        code: Int,
        reason: Data?,
        done: @escaping (NWError?) -> Void
    ) {
        let metadata = NWProtocolWebSocket.Metadata(opcode: .close)
        metadata.closeCode = Self.closeCode(code)
        let contentContext = NWConnection.ContentContext(identifier: "close", metadata: [metadata])
        connection.send(
            content: reason,
            contentContext: contentContext,
            isComplete: true,
            completion: .contentProcessed(done)
        )
    }

    private static func closeCode(_ code: Int) -> NWProtocolWebSocket.CloseCode {
        if let defined = NWProtocolWebSocket.CloseCode.Defined(rawValue: UInt16(clamping: code)) {
            return .protocolCode(defined)
        }
        if (3000..<4000).contains(code) {
            return .applicationCode(UInt16(code))
        }
        return .privateCode(UInt16(clamping: code))
    }

    private static func number(_ code: NWProtocolWebSocket.CloseCode) -> Int {
        switch code {
        case .protocolCode(let defined): return Int(defined.rawValue)
        case .applicationCode(let value): return Int(value)
        case .privateCode(let value): return Int(value)
        @unknown default: return abnormalClosure
        }
    }

    @objc public func bufferedAmount(_ socketID: Double) -> NSNumber {
        lock.lock()
        defer { lock.unlock() }
        return NSNumber(value: sockets[Int(socketID)]?.queued ?? 0)
    }

    private func changed(_ id: Int, _ socket: Socket, _ state: NWConnection.State) {
        switch state {
        case .ready:
            lock.lock()
            guard sockets[id] === socket, !socket.ended else {
                lock.unlock()
                return
            }
            socket.opened = true
            socket.deadline?.cancel()
            socket.deadline = nil
            lock.unlock()
            let metadata =
                socket.connection.metadata(definition: NWProtocolWebSocket.definition)
                as? NWProtocolWebSocket.Metadata
            emit([
                "type": "open",
                "id": id,
                "protocol": metadata?.selectedSubprotocol ?? "",
                "extensions": "",
            ])
            receive(id, socket)
        case .failed(let error), .waiting(let error):
            lock.lock()
            let opened = socket.opened
            lock.unlock()
            guard opened else {
                end(id, socket) { $0.fail(id, error.localizedDescription) }
                return
            }
            queue.asyncAfter(deadline: .now() + Self.endWait) { [weak self] in
                self?.end(id, socket) { $0.fail(id, error.localizedDescription) }
            }
        default:
            break
        }
    }

    private func receive(_ id: Int, _ socket: Socket) {
        socket.connection.receiveMessage { [weak self] content, contentContext, _, error in
            guard let self = self else { return }
            let metadata =
                contentContext?.protocolMetadata(definition: NWProtocolWebSocket.definition)
                as? NWProtocolWebSocket.Metadata
            if let error = error, metadata?.opcode != .close {
                self.end(id, socket) { $0.fail(id, error.localizedDescription) }
                return
            }
            switch metadata?.opcode {
            case .text?:
                self.emit([
                    "type": "message",
                    "id": id,
                    "data": String(decoding: content ?? Data(), as: UTF8.self),
                ])
            case .binary?:
                self.emit([
                    "type": "message",
                    "id": id,
                    "binary": true,
                    "data": (content ?? Data()).base64EncodedString(),
                ])
            case .close?:
                self.closed(id, socket, metadata!.closeCode, reason: content)
                return
            case nil:
                self.end(id, socket) { $0.fail(id, "The connection closed.") }
                return
            default:
                break
            }
            self.receive(id, socket)
        }
    }

    private func closed(
        _ id: Int,
        _ socket: Socket,
        _ code: NWProtocolWebSocket.CloseCode,
        reason: Data?
    ) {
        let number = Self.number(code)
        let report: (LynxWebSocketModule) -> Void = {
            $0.emit([
                "type": "close",
                "id": id,
                "code": number,
                "reason": reason.map { String(decoding: $0, as: UTF8.self) } ?? "",
                "wasClean": true,
            ])
        }
        lock.lock()
        let answered = socket.closing
        socket.closing = true
        let waiting = answered && !socket.closeWritten
        socket.serverClose = report
        if !answered {
            let reply = number == Self.noStatus ? Self.normalClosure : number
            sendClose(socket.connection, code: reply, reason: nil) { [weak self] _ in
                self?.end(id, socket, report)
            }
        }
        lock.unlock()
        if answered && !waiting {
            end(id, socket, report)
        }
    }

    private func end(
        _ id: Int,
        _ socket: Socket,
        _ report: @escaping (LynxWebSocketModule) -> Void
    ) {
        lock.lock()
        guard !socket.ended else {
            lock.unlock()
            return
        }
        socket.ended = true
        let finalReport = socket.serverClose ?? report
        if sockets[id] === socket {
            sockets.removeValue(forKey: id)
        }
        socket.deadline?.cancel()
        socket.deadline = nil
        lock.unlock()
        socket.connection.stateUpdateHandler = nil
        socket.connection.cancel()
        finalReport(self)
    }

    private func fail(_ id: Int, _ message: String) {
        emit(["type": "error", "id": id, "message": message])
        emit([
            "type": "close",
            "id": id,
            "code": Self.abnormalClosure,
            "reason": "",
            "wasClean": false,
        ])
    }

    private func emit(_ payload: [String: Any]) {
        context?.sendGlobalEvent(Self.eventName, withParams: [payload])
    }
}
