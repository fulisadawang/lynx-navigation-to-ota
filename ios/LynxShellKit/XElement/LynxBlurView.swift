import Foundation
import Lynx
import UIKit
import XElement

/// Enhanced `<blur-view>` extending XElement's `LynxUIBlurView` with:
///
/// - Adaptive UIKit blur materials (`blur-material`: `ultra-thin`, `thin`,
///   `regular`, `thick`, `chrome`) on iOS 14+.
/// - Liquid Glass transitions (`glass-effect-id` and container morph/materialize/
///   dissolve animations via `LynxGlassTransitions`) on iOS 26+.
@objc(LynxBlurView)
public final class LynxBlurView: LynxUIBlurView {
    private static let materials: [String: UIBlurEffect.Style] = [
        "ultra-thin": .systemUltraThinMaterial,
        "thin": .systemThinMaterial,
        "regular": .systemMaterial,
        "thick": .systemThickMaterial,
        "chrome": .systemChromeMaterial,
    ]

    @objc public static func propSetterLookUp() -> [[String]] {
        return [
            ["blur-material", NSStringFromSelector(#selector(setBlurMaterial(_:requestReset:)))],
            ["glass-effect-id", NSStringFromSelector(#selector(setGlassEffectId(_:requestReset:)))],
        ]
    }

    public override func createView() -> UIVisualEffectView? {
        _ = super.createView()
        return LynxBlurEffectView()
    }

    private var effectView: LynxBlurEffectView? {
        return view() as? LynxBlurEffectView
    }

    @objc public func setBlurMaterial(_ value: Any?, requestReset: Bool) {
        let material = requestReset ? nil : (value as? String).flatMap { Self.materials[$0] }
        effectView?.material = material
    }

    @objc public func setGlassEffectId(_ value: Any?, requestReset: Bool) {
        effectView?.glassEffectId = requestReset ? nil : value as? String
    }

    private var effectBeforeUpdate: UIVisualEffect??

    public override func propsDidUpdate() {
        if effectBeforeUpdate == nil {
            effectBeforeUpdate = .some(effectView?.lynxEffect)
        }
        super.propsDidUpdate()
    }

    public override func onNodeReady() {
        super.onNodeReady()
        guard let drawn = effectBeforeUpdate else { return }
        effectBeforeUpdate = nil
        if #available(iOS 26.0, *), let effectView = effectView, effectView.lynxEffect !== drawn {
            LynxGlassTransitions.shared.effectChanged(effectView, from: drawn)
        }
    }
}

/// Custom `UIVisualEffectView` backing `LynxBlurView` that preserves Lynx's
/// requested effect while applying adaptive materials or Liquid Glass transitions.
final class LynxBlurEffectView: UIVisualEffectView {
    var material: UIBlurEffect.Style? {
        didSet {
            guard material != oldValue else { return }
            super.effect = nil
            super.effect = material.map { UIBlurEffect(style: $0) } ?? lynxEffect
        }
    }

    var glassEffectId: String?

    private(set) var lynxEffect: UIVisualEffect?

    override var effect: UIVisualEffect? {
        get { return super.effect }
        set {
            lynxEffect = newValue
            if material == nil {
                super.effect = newValue
            }
        }
    }

    func draw(_ effect: UIVisualEffect?) {
        super.effect = effect
    }

    override func willMove(toWindow newWindow: UIWindow?) {
        super.willMove(toWindow: newWindow)
        if #available(iOS 26.0, *) {
            LynxGlassTransitions.shared.view(self, willMoveFrom: window, to: newWindow)
        }
    }

    override var isHidden: Bool {
        willSet {
            if #available(iOS 26.0, *), newValue, !isHidden {
                LynxGlassTransitions.shared.viewWillHide(self)
            }
        }
        didSet {
            if #available(iOS 26.0, *), !isHidden, oldValue {
                LynxGlassTransitions.shared.viewDidShow(self)
            }
        }
    }
}
