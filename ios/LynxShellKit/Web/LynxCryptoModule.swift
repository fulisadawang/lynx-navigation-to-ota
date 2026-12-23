import Foundation
import Lynx
import Security

/// Native CSPRNG module behind `crypto.getRandomValues()` and `crypto.randomUUID()`.
///
/// Generates up to 65,536 cryptographically secure random bytes via
/// `SecRandomCopyBytes` and packs them as 32-bit little-endian unsigned words
/// with the trailing byte length appended, matching the AngularLynx protocol.
@objc(LynxCryptoModule)
public final class LynxCryptoModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxCrypto" }

    public static var methodLookup: [String: String] {
        [
            "getRandomValues": NSStringFromSelector(#selector(getRandomValues(_:)))
        ]
    }

    /// Maximum single-call byte quota permitted by the Web Crypto specification.
    private static let maxBytes = 65536

    public override init() {
        super.init()
    }

    public init(param: Any) {
        super.init()
    }

    /// Returns `byteLength` secure random bytes packed as 32-bit little-endian words
    /// followed by `byteLength`, or an empty array on invalid input or RNG failure.
    @objc public func getRandomValues(_ byteLength: Int) -> [Int] {
        guard byteLength >= 0, byteLength <= Self.maxBytes else {
            return []
        }
        if byteLength == 0 {
            return [0]
        }
        var bytes = [UInt8](repeating: 0, count: byteLength)
        let status = SecRandomCopyBytes(kSecRandomDefault, byteLength, &bytes)
        guard status == errSecSuccess else {
            return []
        }
        var words: [Int] = []
        words.reserveCapacity((byteLength + 3) / 4 + 1)
        var index = 0
        while index < byteLength {
            var word: UInt32 = 0
            let chunk = min(4, byteLength - index)
            for offset in 0..<chunk {
                word |= UInt32(bytes[index + offset]) << (8 * UInt32(offset))
            }
            words.append(Int(word))
            index += 4
        }
        words.append(byteLength)
        return words
    }
}
