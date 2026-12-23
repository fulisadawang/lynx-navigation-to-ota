import AVFoundation
import Foundation
import Lynx
import MediaPlayer
import UIKit

/**
 * AngularLynx 音频类原生能力模块：
 * - AngularLynxAudioPlayer（AVPlayer + AVAudioSession + MPNowPlayingInfoCenter + MPRemoteCommandCenter）
 * - AngularLynxAudioRecorder（AVAudioRecorder AAC .m4a + 暂停/恢复 + dB 电平计量，守卫 NSMicrophoneUsageDescription）
 */

// MARK: - Audio Player

@objc(LynxAngularAudioPlayerModule)
public final class LynxAngularAudioPlayerModule: NSObject, LynxContextModule, AngularLynxContextDestroyable {
    public static var name: String { "AngularLynxAudioPlayer" }
    private static let eventName = "angularLynxAudioPlayer"

    public static var methodLookup: [String: String] {
        [
            "load": NSStringFromSelector(#selector(load(_:callback:))),
            "play": NSStringFromSelector(#selector(play(_:))),
            "pause": NSStringFromSelector(#selector(pause(_:))),
            "stop": NSStringFromSelector(#selector(stop(_:))),
            "seek": NSStringFromSelector(#selector(seek(_:callback:))),
            "setRate": NSStringFromSelector(#selector(setRate(_:callback:))),
            "setVolume": NSStringFromSelector(#selector(setVolume(_:callback:))),
            "setMetadata": NSStringFromSelector(#selector(setMetadata(_:callback:))),
            "setRemoteCommands": NSStringFromSelector(#selector(setRemoteCommands(_:callback:))),
            "state": NSStringFromSelector(#selector(state(_:))),
        ]
    }

    private weak var lynxContext: LynxContext?
    private var player: AVPlayer?
    private var timeObserver: Any?
    private var itemStatusObserver: NSKeyValueObservation?
    private var notificationObservers: [NSObjectProtocol] = []
    private var remoteTargets: [(MPRemoteCommand, Any)] = []
    private var takenCommands: Set<String> = []
    private var trackID = 0
    private var seq = 0
    private var playbackRate: Float = 1.0
    private var currentVolume: Float = 1.0
    private var metadata: [String: Any] = [:]
    private var currentState = "idle"
    private var pendingLoad: LynxCallbackBlock?
    private var destroyed = false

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
            guard !self.destroyed else { return }
            self.destroyed = true
            self.releasePlayer()
            self.lynxContext = nil
        }
    }

    @objc public func load(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard !self.destroyed else { return }
            guard let urlString = options["url"] as? String, let url = URL(string: urlString) else {
                callback(["error": "failed", "message": "A valid audio url is required."])
                return
            }
            self.releasePlayer()
            self.trackID = (options["track"] as? NSNumber)?.intValue ?? (self.trackID + 1)
            self.metadata = [
                "title": (options["title"] as? String) ?? "",
                "artist": (options["artist"] as? String) ?? "",
                "album": (options["album"] as? String) ?? "",
            ]
            self.currentState = "loading"
            self.pendingLoad = callback

            do {
                let session = AVAudioSession.sharedInstance()
                try session.setCategory(.playback, mode: .default)
                try session.setActive(true)
            } catch {
                self.pendingLoad = nil
                callback(["error": "failed", "message": error.localizedDescription])
                return
            }

            let item = AVPlayerItem(url: url)
            let avPlayer = AVPlayer(playerItem: item)
            avPlayer.volume = self.currentVolume
            self.player = avPlayer

            self.itemStatusObserver = item.observe(\.status, options: [.new]) { [weak self] observed, _ in
                DispatchQueue.main.async {
                    guard let self, self.player?.currentItem === observed else { return }
                    switch observed.status {
                    case .readyToPlay:
                        self.currentState = "paused"
                        self.updateNowPlaying()
                        let status = self.buildStatus()
                        self.emitStatus(status)
                        let cb = self.pendingLoad
                        self.pendingLoad = nil
                        cb?(["status": status])
                    case .failed:
                        self.currentState = "error"
                        let message = observed.error?.localizedDescription ?? "Failed to load audio."
                        let cb = self.pendingLoad
                        self.pendingLoad = nil
                        cb?(["error": "failed", "message": message])
                        self.emit(["type": "error", "track": self.trackID, "error": "failed", "message": message])
                    default:
                        break
                    }
                }
            }

            let endObserver = NotificationCenter.default.addObserver(
                forName: .AVPlayerItemDidPlayToEndTime,
                object: item,
                queue: .main
            ) { [weak self] _ in
                guard let self else { return }
                self.currentState = "ended"
                self.updateNowPlaying()
                self.emitStatus(self.buildStatus())
            }
            self.notificationObservers.append(endObserver)

            let interval = CMTime(seconds: 0.25, preferredTimescale: 600)
            self.timeObserver = avPlayer.addPeriodicTimeObserver(forInterval: interval, queue: .main) { [weak self] _ in
                guard let self, self.currentState == "playing" else { return }
                self.updateNowPlaying()
                self.emitStatus(self.buildStatus())
            }
            self.installRemoteCommands()
        }
    }

    @objc public func play(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard let player = self.player else {
                callback(["error": "failed", "message": "No audio track is loaded."])
                return
            }
            if self.currentState == "ended" {
                player.seek(to: .zero)
            }
            player.playImmediately(atRate: self.playbackRate)
            self.currentState = "playing"
            self.updateNowPlaying()
            let status = self.buildStatus()
            self.emitStatus(status)
            callback(["status": status])
        }
    }

    @objc public func pause(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            self.player?.pause()
            if self.player != nil { self.currentState = "paused" }
            self.updateNowPlaying()
            let status = self.buildStatus()
            self.emitStatus(status)
            callback(["status": status])
        }
    }

    @objc public func stop(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            self.releasePlayer()
            self.currentState = "idle"
            callback([:])
        }
    }

    @objc public func seek(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard let player = self.player else {
                callback(["error": "failed", "message": "No audio track is loaded."])
                return
            }
            let position = (options["position"] as? NSNumber)?.doubleValue ?? 0
            let target = CMTime(seconds: max(0, position), preferredTimescale: 600)
            player.seek(to: target) { [weak self] _ in
                guard let self else { return }
                if self.currentState == "ended" { self.currentState = "paused" }
                self.updateNowPlaying()
                let status = self.buildStatus()
                self.emitStatus(status)
                callback(["status": status])
            }
        }
    }

    @objc public func setRate(_ rate: Double, callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            let clamped = Float(min(max(rate, 0.25), 4.0))
            self.playbackRate = clamped
            if self.currentState == "playing" {
                self.player?.rate = clamped
            }
            self.updateNowPlaying()
            callback(["rate": Double(clamped)])
        }
    }

    @objc public func setVolume(_ volume: Double, callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            let clamped = Float(min(max(volume, 0.0), 1.0))
            self.currentVolume = clamped
            self.player?.volume = clamped
            callback(["volume": Double(clamped)])
        }
    }

    @objc public func setMetadata(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            for (k, v) in options { self.metadata[k] = v }
            self.updateNowPlaying()
            callback([:])
        }
    }

    @objc public func setRemoteCommands(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            self.takenCommands = Set(options["commands"] as? [String] ?? [])
            self.installRemoteCommands()
            callback([:])
        }
    }

    @objc public func state(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            callback(["status": self.buildStatus()])
        }
    }

    private func buildStatus() -> [String: Any] {
        seq += 1
        let position = player?.currentTime().seconds.isFinite == true ? max(0, player?.currentTime().seconds ?? 0) : 0
        let duration = player?.currentItem?.duration.seconds.isFinite == true ? max(0, player?.currentItem?.duration.seconds ?? 0) : 0
        return [
            "track": trackID,
            "seq": seq,
            "state": currentState,
            "position": position,
            "duration": duration,
            "rate": Double(playbackRate),
            "volume": Double(currentVolume),
        ]
    }

    private func updateNowPlaying() {
        guard player != nil else {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            return
        }
        var info: [String: Any] = [
            MPNowPlayingInfoPropertyPlaybackRate: currentState == "playing" ? playbackRate : 0.0,
        ]
        if let title = metadata["title"] as? String, !title.isEmpty {
            info[MPMediaItemPropertyTitle] = title
        }
        if let artist = metadata["artist"] as? String, !artist.isEmpty {
            info[MPMediaItemPropertyArtist] = artist
        }
        if let album = metadata["album"] as? String, !album.isEmpty {
            info[MPMediaItemPropertyAlbumTitle] = album
        }
        if let pos = player?.currentTime().seconds, pos.isFinite {
            info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = max(0, pos)
        }
        if let dur = player?.currentItem?.duration.seconds, dur.isFinite {
            info[MPMediaItemPropertyPlaybackDuration] = max(0, dur)
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func installRemoteCommands() {
        removeRemoteCommands()
        let center = MPRemoteCommandCenter.shared()
        let playTarget = center.playCommand.addTarget { [weak self] _ in
            guard let self else { return .commandFailed }
            if self.takenCommands.contains("play") {
                self.emit(["type": "remote", "command": "play"])
            } else {
                self.player?.playImmediately(atRate: self.playbackRate)
                self.currentState = "playing"
                self.updateNowPlaying()
                self.emitStatus(self.buildStatus())
            }
            return .success
        }
        let pauseTarget = center.pauseCommand.addTarget { [weak self] _ in
            guard let self else { return .commandFailed }
            if self.takenCommands.contains("pause") {
                self.emit(["type": "remote", "command": "pause"])
            } else {
                self.player?.pause()
                self.currentState = "paused"
                self.updateNowPlaying()
                self.emitStatus(self.buildStatus())
            }
            return .success
        }
        center.playCommand.isEnabled = true
        center.pauseCommand.isEnabled = true
        remoteTargets.append((center.playCommand, playTarget))
        remoteTargets.append((center.pauseCommand, pauseTarget))

        center.nextTrackCommand.isEnabled = takenCommands.contains("next")
        if takenCommands.contains("next") {
            let nextTarget = center.nextTrackCommand.addTarget { [weak self] _ in
                self?.emit(["type": "remote", "command": "next"])
                return .success
            }
            remoteTargets.append((center.nextTrackCommand, nextTarget))
        }
        center.previousTrackCommand.isEnabled = takenCommands.contains("previous")
        if takenCommands.contains("previous") {
            let prevTarget = center.previousTrackCommand.addTarget { [weak self] _ in
                self?.emit(["type": "remote", "command": "previous"])
                return .success
            }
            remoteTargets.append((center.previousTrackCommand, prevTarget))
        }
    }

    private func removeRemoteCommands() {
        for (command, target) in remoteTargets {
            command.removeTarget(target)
        }
        remoteTargets.removeAll()
    }

    private func releasePlayer() {
        if let cb = pendingLoad {
            pendingLoad = nil
            cb(["error": "aborted", "message": "Audio load aborted."])
        }
        itemStatusObserver?.invalidate()
        itemStatusObserver = nil
        if let obs = timeObserver {
            player?.removeTimeObserver(obs)
            timeObserver = nil
        }
        for obs in notificationObservers {
            NotificationCenter.default.removeObserver(obs)
        }
        notificationObservers.removeAll()
        removeRemoteCommands()
        player?.pause()
        player = nil
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    }

    private func emitStatus(_ status: [String: Any]) {
        var payload = status
        payload["type"] = "status"
        emit(payload)
    }

    private func emit(_ payload: [String: Any]) {
        AngularLynxUIKitSupport.sendEvent(Self.eventName, payload: payload, context: lynxContext)
    }
}

// MARK: - Audio Recorder

@objc(LynxAngularAudioRecorderModule)
public final class LynxAngularAudioRecorderModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    AVAudioRecorderDelegate
{
    public static var name: String { "AngularLynxAudioRecorder" }
    private static let eventName = "angularLynxAudioRecorder"

    public static var methodLookup: [String: String] {
        [
            "permission": NSStringFromSelector(#selector(permission(_:))),
            "requestPermission": NSStringFromSelector(#selector(requestPermission(_:))),
            "start": NSStringFromSelector(#selector(start(_:callback:))),
            "pause": NSStringFromSelector(#selector(pause(_:))),
            "resume": NSStringFromSelector(#selector(resume(_:))),
            "stop": NSStringFromSelector(#selector(stop(_:))),
            "cancel": NSStringFromSelector(#selector(cancel(_:))),
            "read": NSStringFromSelector(#selector(read(_:callback:))),
            "delete": NSStringFromSelector(#selector(delete(_:callback:))),
        ]
    }

    private weak var lynxContext: LynxContext?
    private let queue = DispatchQueue(label: "com.lynxshell.angularlynx.audio-recorder")
    private var recorder: AVAudioRecorder?
    private var recordingURL: URL?
    private var recordingID = 0
    private var meterTimer: DispatchSourceTimer?
    private var recordedFiles = Set<URL>()
    private var destroyed = false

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
        queue.async {
            self.destroyed = true
            self.meterTimer?.cancel()
            self.meterTimer = nil
            self.recorder?.stop()
            self.recorder = nil
            self.lynxContext = nil
        }
    }

    private static var hasUsageKey: Bool {
        AngularLynxUsageGuard.hasUsageDescription("NSMicrophoneUsageDescription")
    }

    private static func currentPermissionName() -> String {
        guard hasUsageKey else { return "unavailable" }
        if #available(iOS 17.0, *) {
            switch AVAudioApplication.shared.recordPermission {
            case .granted: return "granted"
            case .denied: return "denied"
            default: return "undetermined"
            }
        } else {
            switch AVAudioSession.sharedInstance().recordPermission {
            case .granted: return "granted"
            case .denied: return "denied"
            default: return "undetermined"
            }
        }
    }

    @objc public func permission(_ callback: @escaping LynxCallbackBlock) {
        callback(["permission": Self.currentPermissionName()])
    }

    @objc public func requestPermission(_ callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSMicrophoneUsageDescription", feature: "Audio Recorder"))
            return
        }
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission { _ in
                callback(["permission": Self.currentPermissionName()])
            }
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission { _ in
                callback(["permission": Self.currentPermissionName()])
            }
        }
    }

    @objc public func start(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSMicrophoneUsageDescription", feature: "Audio Recorder"))
            return
        }
        let beginRecording: () -> Void = {
            self.queue.async {
                guard !self.destroyed else { return }
                guard self.recorder == nil else {
                    callback(["error": "busy", "message": "A recording is already active."])
                    return
                }
                let dir = FileManager.default.temporaryDirectory
                    .appendingPathComponent("AngularLynxAudioRecorder", isDirectory: true)
                do {
                    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                    let session = AVAudioSession.sharedInstance()
                    try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
                    try session.setActive(true)
                    let fileURL = dir.appendingPathComponent("recording-\(UUID().uuidString).m4a")
                    let settings: [String: Any] = [
                        AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
                        AVSampleRateKey: 44100.0,
                        AVNumberOfChannelsKey: 1,
                        AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue,
                    ]
                    let audioRecorder = try AVAudioRecorder(url: fileURL, settings: settings)
                    audioRecorder.delegate = self
                    audioRecorder.isMeteringEnabled = true
                    guard audioRecorder.record() else {
                        callback(["error": "failed", "message": "Unable to start audio recording."])
                        return
                    }
                    self.recordingID = (options["recording"] as? NSNumber)?.intValue ?? (self.recordingID + 1)
                    self.recorder = audioRecorder
                    self.recordingURL = fileURL
                    self.recordedFiles.insert(fileURL)
                    self.startMeterTimer()
                    callback(["recording": self.recordingID])
                } catch {
                    callback(["error": "failed", "message": error.localizedDescription])
                }
            }
        }

        let current = Self.currentPermissionName()
        if current == "granted" {
            beginRecording()
        } else if current == "undetermined" {
            requestPermission { result in
                if (result as? [String: Any])?["permission"] as? String == "granted" {
                    beginRecording()
                } else {
                    callback(["error": "denied", "message": "Microphone permission was denied."])
                }
            }
        } else {
            callback(["error": "denied", "message": "Microphone permission is denied."])
        }
    }

    @objc public func pause(_ callback: @escaping LynxCallbackBlock) {
        queue.async {
            self.recorder?.pause()
            callback([:])
        }
    }

    @objc public func resume(_ callback: @escaping LynxCallbackBlock) {
        queue.async {
            self.recorder?.record()
            callback([:])
        }
    }

    @objc public func stop(_ callback: @escaping LynxCallbackBlock) {
        queue.async {
            guard let active = self.recorder, let url = self.recordingURL else {
                callback(["error": "failed", "message": "No active recording."])
                return
            }
            let durationMs = Int(active.currentTime * 1000)
            self.meterTimer?.cancel()
            self.meterTimer = nil
            active.stop()
            self.recorder = nil
            self.recordingURL = nil
            let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int) ?? 0
            callback([
                "clip": [
                    "uri": url.absoluteString,
                    "name": url.lastPathComponent,
                    "durationMs": durationMs,
                    "mimeType": "audio/mp4",
                    "size": size,
                ],
            ])
        }
    }

    @objc public func cancel(_ callback: @escaping LynxCallbackBlock) {
        queue.async {
            self.meterTimer?.cancel()
            self.meterTimer = nil
            self.recorder?.stop()
            self.recorder?.deleteRecording()
            if let url = self.recordingURL {
                self.recordedFiles.remove(url)
            }
            self.recorder = nil
            self.recordingURL = nil
            callback([:])
        }
    }

    @objc public func read(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        queue.async {
            guard let uri = options["uri"] as? String,
                  let url = URL(string: uri),
                  self.recordedFiles.contains(url),
                  let data = try? Data(contentsOf: url) else {
                callback(["error": "notFound", "message": "Recording file not found."])
                return
            }
            callback(["base64": data.base64EncodedString()])
        }
    }

    @objc public func delete(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        queue.async {
            if let uri = options["uri"] as? String,
               let url = URL(string: uri),
               self.recordedFiles.remove(url) != nil {
                try? FileManager.default.removeItem(at: url)
            }
            callback([:])
        }
    }

    private func startMeterTimer() {
        meterTimer?.cancel()
        let timer = DispatchSource.makeTimerSource(queue: queue)
        timer.schedule(deadline: .now() + 0.1, repeating: 0.1)
        timer.setEventHandler { [weak self] in
            guard let self, let active = self.recorder, active.isRecording else { return }
            active.updateMeters()
            let decibels = active.averagePower(forChannel: 0)
            let normalized = max(0.0, min(1.0, (decibels + 60.0) / 60.0))
            AngularLynxUIKitSupport.sendEvent(
                Self.eventName,
                payload: [
                    "type": "level",
                    "recording": self.recordingID,
                    "level": Double(normalized),
                    "decibels": Double(decibels),
                    "durationMs": Int(active.currentTime * 1000),
                ],
                context: self.lynxContext
            )
        }
        meterTimer = timer
        timer.resume()
    }
}
