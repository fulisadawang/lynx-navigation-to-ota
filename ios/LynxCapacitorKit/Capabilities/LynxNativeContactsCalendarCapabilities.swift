import Contacts
import EventKit
import Foundation
import UIKit

/** 通讯录与日历能力（`LynxCapacitorKit/ContactsCalendar` Subspec）。 */
extension LynxNativeProviderCapabilities {
    static func dispatchContactsCalendarSubspec(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        completion: @escaping Completion
    ) -> Bool {
        switch call.pluginId {
        case "Contacts":
            dispatchContacts(call, presenter: presenter, completion: completion)
            return true
        case "Calendar":
            dispatchCalendar(call, presenter: presenter, completion: completion)
            return true
        default:
            return false
        }
    }

    private static func androidPhoneType(_ label: String?) -> String {
        switch (label ?? "").lowercased() {
        case CNLabelHome.lowercased(): return "home"
        case CNLabelWork.lowercased(): return "work"
        case CNLabelPhoneNumberiPhone.lowercased(): return "mobile"
        default: return "mobile"
        }
    }

    private static func androidEmailType(_ label: String?) -> String {
        switch (label ?? "").lowercased() {
        case CNLabelWork.lowercased(): return "work"
        case CNLabelHome.lowercased(): return "home"
        default: return "other"
        }
    }

    // MARK: - Contacts

    private static func dispatchContacts(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        completion: @escaping Completion
    ) {
        switch call.methodName {
        case "checkPermissions":
            completion(.success(contactPermissionData()))
        case "requestPermissions":
            requestContactPermission(ownerID: call.ownerID, presenter: presenter, completion: completion)
        case "save":
            LynxNativeIOExecutor.shared.submit(ownerID: call.ownerID, completion: completion) { cancellation in saveContact(call.options, cancellation: cancellation) }
        case "find":
            LynxNativeIOExecutor.shared.submit(ownerID: call.ownerID, completion: completion) { _ in findContacts(call.options) }
        case "remove":
            LynxNativeIOExecutor.shared.submit(ownerID: call.ownerID, completion: completion) { cancellation in removeContact(call.options, cancellation: cancellation) }
        default:
            completion(.failure("UNSUPPORTED", "Contacts.\(call.methodName) 尚未接入当前 iOS Module"))
        }
    }

    private static func contactPermissionData() -> [String: Any] {
        let status = CNContactStore.authorizationStatus(for: .contacts)
        let value = contactPermissionState(status)
        return [
            "readContacts": value,
            "writeContacts": value,
        ]
    }

    private static func contactPermissionState(_ status: CNAuthorizationStatus) -> String {
        switch status {
        case .notDetermined:
            return "prompt"
        case .restricted:
            return "restricted"
        case .denied:
            return "denied"
        case .authorized:
            return "granted"
        default:
            if #available(iOS 18.0, *), status == .limited {
                return "limited"
            }
            return "unknown"
        }
    }

    private static func requestContactPermission(
        ownerID: String?,
        presenter: UIViewController?,
        completion: @escaping Completion
    ) {
        guard requireScene(presenter, completion: completion) else { return }
        guard infoString("NSContactsUsageDescription") != nil else {
            completion(.failure("PERMISSION_NOT_DECLARED", "宿主 Info.plist 未声明 NSContactsUsageDescription"))
            return
        }
        let current = CNContactStore.authorizationStatus(for: .contacts)
        guard current == .notDetermined else {
            completion(.success(contactPermissionData()))
            return
        }

        let store = CNContactStore()
        var requestID = ""
        requestID = makePending(
            ownerID: ownerID,
            timeout: 30,
            timeoutResult: { .failure("PERMISSION_REQUEST_TIMEOUT", "联系人权限请求超时") },
            cancelResource: {},
            completion: completion
        )
        // `requestAccess` 的系统 completion 是唯一完成源；这里的闭包再经过 CompletionOnce
        // 防止系统回调与超时/Module release 竞争。
        store.requestAccess(for: .contacts) { _, error in
            dispatchOnMain {
                if let error, CNContactStore.authorizationStatus(for: .contacts) == .notDetermined {
                    finishPending(
                        requestID,
                        result: .failure(
                            "PERMISSION_REQUEST_FAILED",
                            error.localizedDescription,
                            details: ["domain": (error as NSError).domain, "code": (error as NSError).code]
                        )
                    )
                } else {
                    finishPending(requestID, result: .success(contactPermissionData()))
                }
            }
        }
    }

    private static func contactReadKeys() -> [CNKeyDescriptor] {
        [
            CNContactIdentifierKey,
            CNContactGivenNameKey,
            CNContactFamilyNameKey,
            CNContactMiddleNameKey,
            CNContactNamePrefixKey,
            CNContactNameSuffixKey,
            CNContactNicknameKey,
            CNContactOrganizationNameKey,
            CNContactDepartmentNameKey,
            CNContactJobTitleKey,
            CNContactNoteKey,
            CNContactPhoneNumbersKey,
            CNContactEmailAddressesKey,
        ] as [CNKeyDescriptor]
    }

    private static func canReadContacts() -> Bool {
        let status = CNContactStore.authorizationStatus(for: .contacts)
        if status == .authorized { return true }
        if #available(iOS 18.0, *) { return status == .limited }
        return false
    }

    private static func ifAvailableContactsLimited(_ status: CNAuthorizationStatus) -> Bool {
        if #available(iOS 18.0, *) {
            return status == .limited
        }
        return false
    }

    private static func canWriteContacts() -> Bool {
        CNContactStore.authorizationStatus(for: .contacts) == .authorized
    }

    static func saveContact(_ options: [String: Any], cancellation: LynxNativeIOExecutor.Cancellation) -> LynxNativeCapabilityResult {
        guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "写操作已取消") }
        guard canWriteContacts() else {
            return permissionFailure(
                status: CNContactStore.authorizationStatus(for: .contacts),
                action: "写入联系人"
            )
        }
        guard let rawContact = options["contact"] as? [String: Any] else {
            return .failure("INVALID_ARGUMENT", "contact 不能为空")
        }

        let contact = CNMutableContact()
        if let name = rawContact["name"] as? [String: Any] {
            contact.givenName = stringValue(name["givenName"])
            contact.familyName = stringValue(name["familyName"])
            contact.middleName = stringValue(name["middleName"])
            contact.namePrefix = stringValue(name["prefix"] ?? name["namePrefix"])
            contact.nameSuffix = stringValue(name["suffix"] ?? name["nameSuffix"])
        }
        contact.nickname = stringValue(rawContact["nickname"])
        contact.organizationName = stringValue((rawContact["organization"] as? [String: Any])?["company"])
        contact.departmentName = stringValue((rawContact["organization"] as? [String: Any])?["department"])
        contact.jobTitle = stringValue(
            (rawContact["organization"] as? [String: Any])?["jobTitle"]
                ?? (rawContact["organization"] as? [String: Any])?["title"]
        )
        contact.note = stringValue(rawContact["note"])

        let rawPhones = (rawContact["phones"] ?? rawContact["phoneNumbers"]) as? [[String: Any]] ?? []
        contact.phoneNumbers = rawPhones.compactMap { phone in
            let number = stringValue(phone["number"])
            guard !number.isEmpty else { return nil }
            let label = stringValue(phone["label"]).isEmpty ? CNLabelPhoneNumberMobile : stringValue(phone["label"])
            return CNLabeledValue(label: label, value: CNPhoneNumber(stringValue: number))
        }

        let rawEmails = (rawContact["emails"] ?? rawContact["emailAddresses"]) as? [[String: Any]] ?? []
        contact.emailAddresses = rawEmails.compactMap { email in
            let address = stringValue(email["address"])
            guard !address.isEmpty else { return nil }
            let label = stringValue(email["label"]).isEmpty ? CNLabelHome : stringValue(email["label"])
            return CNLabeledValue(label: label, value: address as NSString)
        }

        let store = CNContactStore()
        let request = CNSaveRequest()
        request.add(contact, toContainerWithIdentifier: nil)
        do {
            guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "联系人写操作已取消") }
            try store.execute(request)
            return .success(["id": contact.identifier])
        } catch let error as NSError {
            return .failure(
                error.domain == CNErrorDomain ? "NO_PROVIDER" : "NATIVE_ERROR",
                error.localizedDescription,
                details: ["domain": error.domain, "code": error.code]
            )
        }
    }

    private static func findContacts(_ options: [String: Any]) -> LynxNativeCapabilityResult {
        guard canReadContacts() else {
            return permissionFailure(
                status: CNContactStore.authorizationStatus(for: .contacts),
                action: "读取联系人"
            )
        }
        let filter = stringValue(options["filter"]).trimmingCharacters(in: .whitespacesAndNewlines)
        let multiple = boolValue(options["multiple"], default: false)
        let requestedFields = stringArray(options["fields"]) + stringArray(options["desiredFields"])
        let includeAll = requestedFields.isEmpty
        let store = CNContactStore()
        let request = CNContactFetchRequest(keysToFetch: contactReadKeys())
        request.predicate = nil
        var contacts = [[String: Any]]()

        do {
            try store.enumerateContacts(with: request) { contact, stop in
                if !filter.isEmpty && !contactMatches(contact, filter: filter) { return }
                contacts.append(contactJSON(contact, includeAll: includeAll, requestedFields: requestedFields))
                if !multiple { stop.pointee = true }
            }
            return .success(["contacts": contacts])
        } catch let error as NSError {
            return .failure(
                error.domain == CNErrorDomain ? "NO_PROVIDER" : "NATIVE_ERROR",
                error.localizedDescription,
                details: ["domain": error.domain, "code": error.code]
            )
        }
    }

    private static func contactMatches(_ contact: CNContact, filter: String) -> Bool {
        if contact.identifier.caseInsensitiveCompare(filter) == .orderedSame { return true }
        let haystacks = [
            contact.givenName,
            contact.familyName,
            contact.middleName,
            contact.namePrefix,
            contact.nameSuffix,
            contact.nickname,
            contact.organizationName,
            contact.departmentName,
            contact.jobTitle,
        ] + contact.phoneNumbers.map { $0.value.stringValue }
            + contact.emailAddresses.map { $0.value as String }
        return haystacks.contains { $0.range(of: filter, options: [.caseInsensitive, .diacriticInsensitive]) != nil }
    }

    private static func contactJSON(
        _ contact: CNContact,
        includeAll: Bool,
        requestedFields: [String]
    ) -> [String: Any] {
        func wants(_ name: String, aliases: [String] = []) -> Bool {
            includeAll || requestedFields.contains { value in
                ([name] + aliases).contains { $0.caseInsensitiveCompare(value) == .orderedSame }
            }
        }

        var result: [String: Any] = ["id": contact.identifier]
        if wants("displayName") {
            result["displayName"] = CNContactFormatter.string(from: contact, style: .fullName) ?? ""
        }
        if wants("name") {
            result["name"] = compactDictionary([
                "givenName": contact.givenName,
                "familyName": contact.familyName,
                "middleName": contact.middleName,
                "prefix": contact.namePrefix,
                "suffix": contact.nameSuffix,
            ])
        }
        if wants("phones", aliases: ["phoneNumbers"]) {
            result["phones"] = contact.phoneNumbers.map { item in
                [
                    "number": item.value.stringValue,
                    "type": androidPhoneType(item.label),
                    "label": item.label ?? "",
                ] as [String: Any]
            }
        }
        if wants("emails", aliases: ["emailAddresses"]) {
            result["emails"] = contact.emailAddresses.map { item in
                [
                    "address": item.value as String,
                    "type": androidEmailType(item.label),
                    "label": item.label ?? "",
                ] as [String: Any]
            }
        }
        if wants("organization") {
            result["organization"] = compactDictionary([
                "company": contact.organizationName,
                "department": contact.departmentName,
                "jobTitle": contact.jobTitle,
            ])
        }
        return result
    }

    static func removeContact(_ options: [String: Any], cancellation: LynxNativeIOExecutor.Cancellation) -> LynxNativeCapabilityResult {
        guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "写操作已取消") }
        guard canWriteContacts() else {
            return permissionFailure(
                status: CNContactStore.authorizationStatus(for: .contacts),
                action: "删除联系人"
            )
        }
        let identifier = stringValue(options["id"]).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !identifier.isEmpty else { return .failure("INVALID_ARGUMENT", "id 不能为空") }

        do {
            let store = CNContactStore()
            let contact = try store.unifiedContact(
                withIdentifier: identifier,
                keysToFetch: contactReadKeys()
            ).mutableCopy() as? CNMutableContact
            guard let contact else { return .success(["removed": false]) }
            let request = CNSaveRequest()
            request.delete(contact)
            guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "联系人写操作已取消") }
            try store.execute(request)
            return .success(["removed": true])
        } catch let error as NSError {
            if error.domain == CNErrorDomain && error.code == CNError.Code.recordDoesNotExist.rawValue {
                return .success(["removed": false])
            }
            return .failure(
                error.domain == CNErrorDomain ? "NO_PROVIDER" : "NATIVE_ERROR",
                error.localizedDescription,
                details: ["domain": error.domain, "code": error.code]
            )
        }
    }

    private static func permissionFailure(
        status: CNAuthorizationStatus,
        action: String
    ) -> LynxNativeCapabilityResult {
        let state = contactPermissionState(status)
        let code: String
        switch state {
        case "restricted": code = "PERMISSION_RESTRICTED"
        case "prompt": code = "PERMISSION_NOT_REQUESTED"
        case "limited": code = "LIMITED_ACCESS"
        default: code = "PERMISSION_DENIED"
        }
        return .failure(code, "未授予\(action)权限", details: contactPermissionData())
    }

    // MARK: - Calendar / EventKit

    private static func dispatchCalendar(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        completion: @escaping Completion
    ) {
        switch call.methodName {
        case "checkPermissions":
            completion(.success(calendarPermissionData()))
        case "requestPermissions":
            requestCalendarPermission(ownerID: call.ownerID, options: call.options, presenter: presenter, completion: completion)
        case "listCalendars":
            LynxNativeIOExecutor.shared.submit(ownerID: call.ownerID, completion: completion) { _ in listCalendars() }
        case "createCalendar":
            LynxNativeIOExecutor.shared.submit(ownerID: call.ownerID, completion: completion) { cancellation in createCalendar(call.options, cancellation: cancellation) }
        case "createEvent":
            LynxNativeIOExecutor.shared.submit(ownerID: call.ownerID, completion: completion) { cancellation in createEvent(call.options, cancellation: cancellation) }
        case "findEvents":
            LynxNativeIOExecutor.shared.submit(ownerID: call.ownerID, completion: completion) { _ in findEvents(call.options) }
        case "deleteEvent":
            LynxNativeIOExecutor.shared.submit(ownerID: call.ownerID, completion: completion) { cancellation in deleteEvent(call.options, cancellation: cancellation) }
        case "deleteCalendar":
            LynxNativeIOExecutor.shared.submit(ownerID: call.ownerID, completion: completion) { cancellation in deleteCalendar(call.options, cancellation: cancellation) }
        default:
            completion(.failure("UNSUPPORTED", "Calendar.\(call.methodName) 尚未接入当前 iOS Module"))
        }
    }

    private static func calendarPermissionData() -> [String: Any] {
        let status = EKEventStore.authorizationStatus(for: .event)
        return [
            "readCalendar": calendarPermissionState(status, forWrite: false),
            "writeCalendar": calendarPermissionState(status, forWrite: true),
        ]
    }

    private static func calendarPermissionState(
        _ status: EKAuthorizationStatus,
        forWrite: Bool
    ) -> String {
        switch status {
        case .notDetermined:
            return "prompt"
        case .restricted:
            return "restricted"
        case .denied:
            return "denied"
        default:
            if #available(iOS 17.0, *), status == .writeOnly {
                return forWrite ? "writeOnly" : "denied"
            }
            if #available(iOS 17.0, *), status == .fullAccess {
                return "granted"
            }
            // iOS 15/16 的 authorized 与 iOS 17+ 的 fullAccess 语义相同。
            return "granted"
        }
    }

    private static func calendarCanRead() -> Bool {
        let status = EKEventStore.authorizationStatus(for: .event)
        if #available(iOS 17.0, *) {
            return status == .fullAccess
        }
        return status == .authorized
    }

    private static func calendarCanWrite() -> Bool {
        let status = EKEventStore.authorizationStatus(for: .event)
        if #available(iOS 17.0, *) {
            return status == .fullAccess || status == .writeOnly
        }
        return status == .authorized
    }

    private static func requestCalendarPermission(
        ownerID: String?,
        options: [String: Any],
        presenter: UIViewController?,
        completion: @escaping Completion
    ) {
        guard requireScene(presenter, completion: completion) else { return }
        let requested = requestedPermissionNames(options, defaults: ["read", "write"], accepted: ["read", "write", "calendar", "readcalendar", "writecalendar"])
        guard let requested else {
            completion(.failure("INVALID_ARGUMENT", "permissions 包含当前 Calendar 不支持的权限类型"))
            return
        }
        let wantsRead = requested.contains { ["read", "calendar", "readcalendar"].contains($0) }
        let wantsWrite = requested.contains { ["write", "calendar", "writecalendar"].contains($0) }
        guard wantsRead || wantsWrite else {
            completion(.failure("INVALID_ARGUMENT", "permissions 不能为空"))
            return
        }
        guard calendarUsageDescriptionPresent(read: wantsRead, write: wantsWrite) else {
            completion(.failure("PERMISSION_NOT_DECLARED", "宿主 Info.plist 未声明所需日历权限说明"))
            return
        }
        let status = EKEventStore.authorizationStatus(for: .event)
        guard status == .notDetermined else {
            completion(.success(calendarPermissionData()))
            return
        }
        let store = EKEventStore()
        var requestID = ""
        requestID = makePending(
            ownerID: ownerID,
            timeout: 30,
            timeoutResult: { .failure("PERMISSION_REQUEST_TIMEOUT", "日历权限请求超时") },
            cancelResource: {},
            completion: completion
        )

        if #available(iOS 17.0, *) {
            if wantsRead || wantsWrite {
                if wantsRead {
                    store.requestFullAccessToEvents { granted, error in
                        dispatchOnMain {
                            if let error, !granted {
                                finishPending(requestID, result: .failure("PERMISSION_REQUEST_FAILED", error.localizedDescription))
                            } else {
                                finishPending(requestID, result: .success(calendarPermissionData()))
                            }
                        }
                    }
                } else {
                    store.requestWriteOnlyAccessToEvents { granted, error in
                        dispatchOnMain {
                            if let error, !granted {
                                finishPending(requestID, result: .failure("PERMISSION_REQUEST_FAILED", error.localizedDescription))
                            } else {
                                finishPending(requestID, result: .success(calendarPermissionData()))
                            }
                        }
                    }
                }
            }
        } else {
            store.requestAccess(to: .event) { granted, error in
                dispatchOnMain {
                    if let error, !granted {
                        finishPending(requestID, result: .failure("PERMISSION_REQUEST_FAILED", error.localizedDescription))
                    } else {
                        finishPending(requestID, result: .success(calendarPermissionData()))
                    }
                }
            }
        }
    }

    private static func calendarPermissionFailure(action: String, write: Bool) -> LynxNativeCapabilityResult {
        let status = EKEventStore.authorizationStatus(for: .event)
        let state = calendarPermissionState(status, forWrite: write)
        let code: String
        switch state {
        case "restricted": code = "PERMISSION_RESTRICTED"
        case "prompt": code = "PERMISSION_NOT_REQUESTED"
        case "writeOnly": code = write ? "LIMITED_ACCESS" : "PERMISSION_DENIED"
        default: code = "PERMISSION_DENIED"
        }
        return .failure(code, "未授予\(action)权限", details: calendarPermissionData())
    }

    private static func listCalendars() -> LynxNativeCapabilityResult {
        guard calendarCanRead() else { return calendarPermissionFailure(action: "读取日历", write: false) }
        let store = EKEventStore()
        let calendars = store.calendars(for: .event).map { calendar in
            [
                "id": calendar.calendarIdentifier,
                "name": calendar.title,
                "accountName": calendar.source?.title as Any,
                "accountType": calendar.source?.sourceIdentifier as Any,
                "color": hexColor(calendar.cgColor),
                "accessLevel": calendar.allowsContentModifications ? "owner" : "readOnly",
                "visible": true,
            ] as [String: Any]
        }
        return .success(["calendars": calendars])
    }

    static func createCalendar(_ options: [String: Any], cancellation: LynxNativeIOExecutor.Cancellation) -> LynxNativeCapabilityResult {
        guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "写操作已取消") }
        guard calendarCanWrite() else { return calendarPermissionFailure(action: "创建日历", write: true) }
        let name = stringValue(options["name"]).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return .failure("INVALID_ARGUMENT", "name 不能为空") }
        let store = EKEventStore()
        guard let source = store.sources.first(where: { !$0.calendars(for: .event).isEmpty }) else {
            return .failure("NO_PROVIDER", "EventKit 没有可创建事件的 calendar source")
        }
        let calendar = EKCalendar(for: .event, eventStore: store)
        calendar.title = name
        calendar.source = source
        if let color = parseUIColor(stringValue(options["color"])) {
            calendar.cgColor = color.cgColor
        }
        do {
            guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "日历写操作已取消") }
            try store.saveCalendar(calendar, commit: true)
            return .success(["id": calendar.calendarIdentifier, "name": name])
        } catch let error as NSError {
            return .failure("NO_PROVIDER", error.localizedDescription, details: ["domain": error.domain, "code": error.code])
        }
    }

    static func createEvent(_ options: [String: Any], cancellation: LynxNativeIOExecutor.Cancellation) -> LynxNativeCapabilityResult {
        guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "写操作已取消") }
        guard calendarCanWrite() else { return calendarPermissionFailure(action: "创建日历事件", write: true) }
        let title = stringValue(options["title"]).trimmingCharacters(in: .whitespacesAndNewlines)
        let calendarID = stringValue(options["calendarId"]).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty, !calendarID.isEmpty,
              let startDate = dateValue(options["startDate"]),
              let endDate = dateValue(options["endDate"]) else {
            return .failure("INVALID_ARGUMENT", "title、calendarId、startDate 和 endDate 为必填项")
        }
        guard endDate >= startDate else { return .failure("INVALID_ARGUMENT", "endDate 不能早于 startDate") }

        let store = EKEventStore()
        guard let calendar = store.calendar(withIdentifier: calendarID) else {
            return .failure("CALENDAR_NOT_FOUND", "EventKit calendar 不存在", details: ["calendarId": calendarID])
        }
        let event = EKEvent(eventStore: store)
        event.calendar = calendar
        event.title = title
        event.notes = stringValue(options["notes"] ?? options["description"])
        event.location = stringValue(options["location"])
        event.startDate = startDate
        event.endDate = endDate
        event.isAllDay = boolValue(options["isAllDay"] ?? options["allDay"], default: false)

        if let reminders = options["reminders"] as? [[String: Any]] {
            for reminder in reminders {
                let minutes = intValue(reminder["minutes"])
                guard let minutes, minutes >= 0 else { continue }
                event.addAlarm(EKAlarm(relativeOffset: -Double(minutes) * 60.0))
            }
        }
        do {
            guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "日历写操作已取消") }
            try store.save(event, span: .thisEvent, commit: true)
            return .success(["id": event.eventIdentifier as Any])
        } catch let error as NSError {
            return .failure("NO_PROVIDER", error.localizedDescription, details: ["domain": error.domain, "code": error.code])
        }
    }

    private static func findEvents(_ options: [String: Any]) -> LynxNativeCapabilityResult {
        guard calendarCanRead() else { return calendarPermissionFailure(action: "读取日历事件", write: false) }
        let now = Date()
        let startDate = dateValue(options["startDate"]) ?? now.addingTimeInterval(-86_400)
        let endDate = dateValue(options["endDate"]) ?? now.addingTimeInterval(365 * 86_400)
        guard endDate > startDate else { return .failure("INVALID_ARGUMENT", "endDate 必须晚于 startDate") }
        let store = EKEventStore()
        let predicate = store.predicateForEvents(withStart: startDate, end: endDate, calendars: nil)
        let titleFilter = stringValue(options["title"]).trimmingCharacters(in: .whitespacesAndNewlines)
        let calendarID = stringValue(options["calendarId"]).trimmingCharacters(in: .whitespacesAndNewlines)
        let calendarName = stringValue(options["calendarName"]).trimmingCharacters(in: .whitespacesAndNewlines)
        let events = store.events(matching: predicate).filter { event in
            if !titleFilter.isEmpty && !(event.title ?? "").localizedCaseInsensitiveContains(titleFilter) { return false }
            if !calendarID.isEmpty && event.calendar.calendarIdentifier != calendarID { return false }
            if !calendarName.isEmpty && event.calendar.title != calendarName { return false }
            return true
        }.map(eventJSON)
        return .success(["events": events])
    }

    static func deleteEvent(_ options: [String: Any], cancellation: LynxNativeIOExecutor.Cancellation) -> LynxNativeCapabilityResult {
        guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "写操作已取消") }
        guard calendarCanWrite() else { return calendarPermissionFailure(action: "删除日历事件", write: true) }
        let identifier = stringValue(options["id"]).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !identifier.isEmpty else { return .failure("INVALID_ARGUMENT", "id 不能为空") }
        let store = EKEventStore()
        guard let event = store.event(withIdentifier: identifier) else { return .success(["deleted": false]) }
        do {
            guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "日历写操作已取消") }
            try store.remove(event, span: .thisEvent, commit: true)
            return .success(["deleted": true])
        } catch let error as NSError {
            return .failure("NO_PROVIDER", error.localizedDescription, details: ["domain": error.domain, "code": error.code])
        }
    }

    static func deleteCalendar(_ options: [String: Any], cancellation: LynxNativeIOExecutor.Cancellation) -> LynxNativeCapabilityResult {
        guard !cancellation.isCancelled else { return .failure("HOST_DESTROYED", "写操作已取消") }
        guard calendarCanWrite() else { return calendarPermissionFailure(action: "删除日历", write: true) }
        let identifier = stringValue(options["id"]).trimmingCharacters(in: .whitespacesAndNewlines)
        let name = stringValue(options["name"]).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !identifier.isEmpty || !name.isEmpty else { return .failure("INVALID_ARGUMENT", "id 或 name 至少需要一个") }
        let store = EKEventStore()
        let targets: [EKCalendar]
        if !identifier.isEmpty {
            targets = store.calendar(withIdentifier: identifier).map { [$0] } ?? []
        } else {
            targets = store.calendars(for: .event).filter { $0.title == name }
        }
        guard !targets.isEmpty else { return .success(["deleted": false]) }
        do {
            for target in targets {
                guard !cancellation.isCancelled else { store.reset(); return .failure("HOST_DESTROYED", "日历删除已取消") }
                try store.removeCalendar(target, commit: false)
            }
            guard !cancellation.isCancelled else { store.reset(); return .failure("HOST_DESTROYED", "日历删除已取消") }
            try store.commit()
            return .success(["deleted": true])
        } catch let error as NSError {
            return .failure("NO_PROVIDER", error.localizedDescription, details: ["domain": error.domain, "code": error.code])
        }
    }

    private static func eventJSON(_ event: EKEvent) -> [String: Any] {
        [
            "id": event.eventIdentifier ?? "",
            "title": event.title ?? "",
            "notes": event.notes ?? NSNull(),
            "location": event.location ?? NSNull(),
            "startDate": event.startDate.timeIntervalSince1970 * 1000,
            "endDate": event.endDate.timeIntervalSince1970 * 1000,
            "isAllDay": event.isAllDay,
            "calendarId": event.calendar.calendarIdentifier,
            "calendarName": event.calendar.title,
        ]
    }

}

@objc(AlokaLynxCapContactsCalendarSubspecAdapter)
final class LynxCapContactsCalendarSubspecAdapter: LynxCapabilitySubspecAdapter {
    override class func dispatch(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        eventSender: LynxNativeCapabilityDispatcher.EventSender?,
        completion: @escaping LynxNativeCapabilityDispatcher.Completion
    ) -> Bool {
        _ = eventSender
        return LynxNativeProviderCapabilities.dispatchContactsCalendarSubspec(
            call,
            presenter: presenter,
            completion: completion
        )
    }
}
