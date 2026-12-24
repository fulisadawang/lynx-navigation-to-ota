import UIKit

/// Animates Liquid Glass materialization, dissolution, effect changes, and
/// `glass-effect-id` morph/takeover transitions inside `glass-container` views
/// on iOS 26+.
@available(iOS 26.0, *)
final class LynxGlassTransitions {
    static let shared = LynxGlassTransitions()

    private static let fadeDuration: TimeInterval = 0.35
    private static let morphDuration: TimeInterval = 0.5
    private static let morphBounce: CGFloat = 0.15

    private static let glassEffectClass: AnyClass? = NSClassFromString("UIGlassEffect")
    private static let glassContainerEffectClass: AnyClass? = NSClassFromString("UIGlassContainerEffect")

    private static func isGlassEffect(_ effect: UIVisualEffect?) -> Bool {
        guard let effect = effect, let cls = glassEffectClass else { return false }
        return effect.isKind(of: cls)
    }

    private static func isGlassContainerEffect(_ effect: UIVisualEffect?) -> Bool {
        guard let effect = effect, let cls = glassContainerEffectClass else { return false }
        return effect.isKind(of: cls)
    }

    private struct Departure {
        weak var container: LynxBlurEffectView?
        let effect: UIVisualEffect
        let frame: CGRect
        let cornerRadius: CGFloat
        let cornerCurve: CALayerCornerCurve
        let content: UIView?
        let id: String?
    }

    private final class Change {
        weak var view: LynxBlurEffectView?
        let wasShown: Bool
        var leaving: Bool
        var departure: Departure?

        init(view: LynxBlurEffectView, wasShown: Bool, leaving: Bool) {
            self.view = view
            self.wasShown = wasShown
            self.leaving = leaving
        }
    }

    private var changes: [ObjectIdentifier: Change] = [:]
    private var observer: CFRunLoopObserver?

    // MARK: - Change tracking

    func view(_ view: LynxBlurEffectView, willMoveFrom from: UIWindow?, to: UIWindow?) {
        if to == nil {
            note(view, wasShown: !view.isHidden, leaving: true)
        } else {
            note(view, wasShown: from != nil && !view.isHidden, leaving: false)
        }
    }

    func viewWillHide(_ view: LynxBlurEffectView) {
        note(view, wasShown: view.window != nil, leaving: true)
    }

    func viewDidShow(_ view: LynxBlurEffectView) {
        note(view, wasShown: false, leaving: false)
    }

    func effectChanged(_ view: LynxBlurEffectView, from old: UIVisualEffect?) {
        guard changes[ObjectIdentifier(view)] == nil, !view.isHidden,
            view.window != nil, let container = container(of: view), isSettled(container)
        else { return }
        let new = view.lynxEffect
        UIView.performWithoutAnimation { view.draw(old) }
        UIView.animate(
            withDuration: Self.fadeDuration, delay: 0, options: [.allowUserInteraction, .curveEaseInOut]
        ) {
            view.draw(new)
        }
    }

    private func note(_ view: LynxBlurEffectView, wasShown: Bool, leaving: Bool) {
        let key = ObjectIdentifier(view)
        let change: Change
        if let noted = changes[key] {
            change = noted
            change.leaving = leaving
        } else {
            change = Change(view: view, wasShown: wasShown, leaving: leaving)
            changes[key] = change
        }
        if leaving, change.wasShown, change.departure == nil {
            change.departure = departure(of: view)
        }
        scheduleSettle()
    }

    private func departure(of view: LynxBlurEffectView) -> Departure? {
        guard Self.isGlassEffect(view.lynxEffect), let effect = view.effect,
            let screen = view.window?.screen
        else { return nil }
        let container = container(of: view).flatMap { container in
            isSettled(container) && changes[ObjectIdentifier(container)]?.leaving != true
                ? container : nil
        }
        guard container != nil || view.glassEffectId != nil else { return nil }
        return Departure(
            container: container,
            effect: effect,
            frame: view.convert(view.bounds, to: screen.coordinateSpace),
            cornerRadius: (view.layer.presentation() ?? view.layer).cornerRadius,
            cornerCurve: view.layer.cornerCurve,
            content: view.contentView.snapshotView(afterScreenUpdates: false),
            id: view.glassEffectId
        )
    }

    // MARK: - Run loop commit settlement

    private func scheduleSettle() {
        guard observer == nil else { return }
        let observer = CFRunLoopObserverCreateWithHandler(
            kCFAllocatorDefault,
            CFRunLoopActivity.beforeWaiting.rawValue | CFRunLoopActivity.exit.rawValue,
            false, 1_000_000
        ) { [weak self] _, _ in
            self?.settle()
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), observer, .commonModes)
        self.observer = observer
    }

    private func settle() {
        if let observer = observer { CFRunLoopObserverInvalidate(observer) }
        observer = nil
        let changes = Array(self.changes.values)
        self.changes = [:]

        var departures: [Departure] = []
        var arrivals: [(view: LynxBlurEffectView, container: LynxBlurEffectView?)] = []
        for change in changes {
            let view = change.view
            let shown = view.map { $0.window != nil && !$0.isHidden } ?? false
            if change.wasShown, !shown, let departure = change.departure {
                departures.append(departure)
            } else if !change.wasShown, shown, let view = view, Self.isGlassEffect(view.lynxEffect) {
                let container = container(of: view).flatMap {
                    isSettled($0, in: changes) ? $0 : nil
                }
                if container != nil || view.glassEffectId != nil {
                    arrivals.append((view, container))
                }
            }
        }

        for (view, container) in arrivals {
            let index = view.glassEffectId.flatMap { id in
                departures.firstIndex { $0.id == id && $0.container === container && container != nil }
                    ?? departures.firstIndex { $0.id == id }
            }
            if let index = index {
                let departure = departures.remove(at: index)
                if let container = container, departure.container === container {
                    morph(departure, into: view, in: container)
                } else {
                    takeOver(from: departure, view)
                }
            } else if container != nil {
                materialize(view)
            }
        }
        for departure in departures where departure.container?.window != nil {
            dissolve(departure)
        }
    }

    // MARK: - Animations

    private func materialize(_ view: LynxBlurEffectView) {
        let effect = view.lynxEffect
        UIView.performWithoutAnimation {
            view.draw(nil)
            view.contentView.alpha = 0
        }
        UIView.animate(
            withDuration: Self.fadeDuration, delay: 0, options: [.allowUserInteraction, .curveEaseOut]
        ) {
            view.draw(effect)
            view.contentView.alpha = 1
        }
    }

    private func dissolve(_ departure: Departure) {
        guard let ghost = ghost(of: departure) else { return }
        UIView.animate(withDuration: Self.fadeDuration, delay: 0, options: [.curveEaseIn]) {
            ghost.effect = nil
            ghost.contentView.alpha = 0
        } completion: { _ in
            ghost.removeFromSuperview()
        }
    }

    private func morph(
        _ departure: Departure,
        into view: LynxBlurEffectView,
        in container: LynxBlurEffectView
    ) {
        guard !UIAccessibility.isReduceMotionEnabled, let superview = view.superview,
            let screen = view.window?.screen.coordinateSpace,
            CATransform3DIsIdentity(view.layer.transform), let ghost = ghost(of: departure)
        else {
            materialize(view)
            dissolve(departure)
            return
        }
        let frame = view.frame
        let cornerRadius = view.layer.cornerRadius
        let target = superview.convert(frame, to: container.contentView)
        UIView.performWithoutAnimation {
            view.frame = screen.convert(departure.frame, to: superview)
            view.layer.cornerRadius = departure.cornerRadius
            view.contentView.alpha = 0
        }
        UIView.animate(
            springDuration: Self.morphDuration, bounce: Self.morphBounce, initialSpringVelocity: 0,
            delay: 0, options: [.allowUserInteraction]
        ) {
            view.frame = frame
            view.layer.cornerRadius = cornerRadius
            ghost.frame = target
            ghost.layer.cornerRadius = cornerRadius
        }
        fadeContent(of: view)
        UIView.animate(withDuration: Self.fadeDuration / 2, delay: 0, options: [.curveEaseIn]) {
            ghost.contentView.alpha = 0
        }
        UIView.animate(withDuration: Self.morphDuration, delay: 0, options: [.curveEaseInOut]) {
            ghost.effect = nil
        } completion: { _ in
            ghost.removeFromSuperview()
        }
    }

    private func takeOver(from departure: Departure, _ view: LynxBlurEffectView) {
        guard !UIAccessibility.isReduceMotionEnabled, let superview = view.superview else {
            materialize(view)
            return
        }
        let cornerRadius = view.layer.cornerRadius
        let startRadius = min(departure.cornerRadius, min(view.bounds.width, view.bounds.height) / 2)
        let content = departure.content
        UIView.performWithoutAnimation {
            view.layer.cornerRadius = startRadius
            view.contentView.alpha = 0
            if let content = content {
                content.center = view.center
                content.isUserInteractionEnabled = false
                superview.insertSubview(content, aboveSubview: view)
            }
        }
        UIView.animate(
            springDuration: Self.morphDuration, bounce: Self.morphBounce, initialSpringVelocity: 0,
            delay: 0, options: [.allowUserInteraction]
        ) {
            view.layer.cornerRadius = cornerRadius
        }
        fadeContent(of: view, after: 0)
        if let content = content {
            UIView.animate(withDuration: Self.fadeDuration / 2, delay: 0, options: [.curveEaseIn]) {
                content.alpha = 0
            } completion: { _ in
                content.removeFromSuperview()
            }
        }
    }

    private func fadeContent(of view: LynxBlurEffectView, after delay: TimeInterval = fadeDuration / 2) {
        UIView.animate(
            withDuration: Self.fadeDuration, delay: delay,
            options: [.allowUserInteraction, .curveEaseOut]
        ) {
            view.contentView.alpha = 1
        }
    }

    private func ghost(of departure: Departure) -> UIVisualEffectView? {
        guard let container = departure.container,
            let screen = container.window?.screen.coordinateSpace
        else { return nil }
        let ghost = UIVisualEffectView(effect: departure.effect)
        ghost.frame = screen.convert(departure.frame, to: container.contentView)
        ghost.layer.cornerRadius = departure.cornerRadius
        ghost.layer.cornerCurve = departure.cornerCurve
        ghost.clipsToBounds = true
        ghost.isUserInteractionEnabled = false
        ghost.accessibilityElementsHidden = true
        if let content = departure.content {
            content.center = CGPoint(x: ghost.bounds.midX, y: ghost.bounds.midY)
            content.autoresizingMask = [
                .flexibleLeftMargin, .flexibleRightMargin, .flexibleTopMargin, .flexibleBottomMargin,
            ]
            ghost.contentView.addSubview(content)
        }
        container.contentView.addSubview(ghost)
        return ghost
    }

    // MARK: - Container discovery

    private func container(of view: UIView) -> LynxBlurEffectView? {
        var ancestor = view.superview
        while let current = ancestor, !(current is UIScrollView) {
            if let blur = current as? LynxBlurEffectView {
                return Self.isGlassContainerEffect(blur.lynxEffect) ? blur : nil
            }
            ancestor = current.superview
        }
        return nil
    }

    private func isSettled(_ container: LynxBlurEffectView) -> Bool {
        return container.window != nil && changes[ObjectIdentifier(container)].map { $0.wasShown } != false
    }

    private func isSettled(_ container: LynxBlurEffectView, in changes: [Change]) -> Bool {
        return container.window != nil && !container.isHidden
            && !changes.contains { $0.view === container && !$0.wasShown }
    }
}
