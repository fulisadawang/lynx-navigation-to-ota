import Contacts
import ContactsUI
import EventKit
#if canImport(EventKitUI)
import EventKitUI
#endif
import Foundation
import Lynx
import UIKit

/**
 * AngularLynx 通讯录与日历模块（`LynxCapacitorKit/ContactsCalendar` Subspec）：
 * - AngularLynxContacts
 * - AngularLynxContactPicker
 * - AngularLynxCalendar
 */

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
