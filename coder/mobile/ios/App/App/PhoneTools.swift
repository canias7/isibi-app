import Capacitor
import Contacts
import CoreLocation
import CryptoKit
import EventKit
import MessageUI
import UIKit
#if canImport(AlarmKit)
import AlarmKit
import SwiftUI
#endif

/// The page's window, with this app's own plugin in it.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(PhoneTools())
    }
}

/// Why something was not done: the word the page passes on.
struct Why: Error {
    let code: String
    init(_ code: String) { self.code = code }
}

/// What a Mate does on this iPhone (coder/public/phone-tools.js asks; coder/container/gloopy-phonetools.mjs says what may be asked).
/// One method does one thing at a time: act({ act: "calendar.add", args }) → its result, or an error whose code says why.
/// The iPhone's own permission question comes only from allow({ thing }), the first time that thing is wanted.
/// Times go both ways as this phone's local time: "2026-12-26T09:00", or "2026-12-26" for a whole day.
@objc(PhoneTools)
class PhoneTools: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PhoneTools"
    let jsName = "PhoneTools"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "allow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "act", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "intake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mates", returnType: CAPPluginReturnPromise)
    ]
    private let events = EKEventStore()
    private let contacts = CNContactStore()
    private lazy var place = Place()
    private let sheet = MessageSheet()

    override func load() {
        Intake.shared.changed = { [weak self] in self?.notifyListeners("intake", data: [:]) }
    }

    // MARK: What the phone allows

    /// "on", "ask" (the phone has not asked yet), "denied" or "no" (this phone can't).
    private func state(of thing: String) -> String {
        switch thing {
        case "calendar", "reminders":
            // (3 is full access, by its old name and its new one; 4 may only add, so the phone can still be asked for the rest.)
            switch EKEventStore.authorizationStatus(for: thing == "calendar" ? .event : .reminder).rawValue {
            case 3: return "on"
            case 0, 4: return "ask"
            default: return "denied"
            }
        case "contacts":
            // (4: only the people the owner chose, from iOS 18 on.)
            switch CNContactStore.authorizationStatus(for: .contacts).rawValue {
            case 3, 4: return "on"
            case 0: return "ask"
            default: return "denied"
            }
        case "location":
            switch CLLocationManager().authorizationStatus {
            case .authorizedAlways, .authorizedWhenInUse: return "on"
            case .notDetermined: return "ask"
            default: return "denied"
            }
        case "alarm":
            #if canImport(AlarmKit)
            if #available(iOS 26.0, *) {
                switch AlarmManager.shared.authorizationState {
                case .authorized: return "on"
                case .notDetermined: return "ask"
                default: return "denied"
                }
            }
            #endif
            return "no"
        case "photo", "open":
            return "on"
        default:
            return "no"
        }
    }

    @objc func state(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var things: [String: String] = [:]
            for t in ["calendar", "contacts", "reminders", "alarm", "location", "photo", "open"] { things[t] = self.state(of: t) }
            let app = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
            // (The iPhone asks once for looking and writing.)
            let acts = Dictionary(uniqueKeysWithValues: Self.newer.map { ($0, things["contacts"] ?? "no") })
            call.resolve(["name": UIDevice.current.model, "app": app, "things": things, "acts": acts])
        }
    }

    @objc func allow(_ call: CAPPluginCall) {
        let thing = call.getString("thing") ?? ""
        let done = {
            DispatchQueue.main.async {
                let s = self.state(of: thing)
                call.resolve(["state": s == "ask" ? "denied" : s])
            }
        }
        DispatchQueue.main.async {
            guard self.state(of: thing) == "ask" else { return done() }
            switch thing {
            case "calendar":
                if #available(iOS 17.0, *) { self.events.requestFullAccessToEvents { _, _ in done() } } else { self.events.requestAccess(to: .event) { _, _ in done() } }
            case "reminders":
                if #available(iOS 17.0, *) { self.events.requestFullAccessToReminders { _, _ in done() } } else { self.events.requestAccess(to: .reminder) { _, _ in done() } }
            case "contacts":
                self.contacts.requestAccess(for: .contacts) { _, _ in done() }
            case "location":
                self.place.ask(done)
            case "alarm":
                #if canImport(AlarmKit)
                if #available(iOS 26.0, *) {
                    Task {
                        _ = try? await AlarmManager.shared.requestAuthorization()
                        done()
                    }
                    return
                }
                #endif
                done()
            default:
                done()
            }
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
            call.resolve()
        }
    }

    // MARK: One thing, done

    @objc func act(_ call: CAPPluginCall) {
        let act = call.getString("act") ?? ""
        let a = Args(call.getObject("args") ?? [:])
        DispatchQueue.main.async {
            let thing = String(act.split(separator: ".").first ?? "")
            let s = self.state(of: thing)
            guard s == "on" else { return self.refuse(call, Why(s == "no" ? (thing == "alarm" ? "ios26" : "no") : "denied")) }
            // (The calendar and the contacts may take a while, so not on the screen's own thread.)
            DispatchQueue.global(qos: .userInitiated).async { self.go(act, a, call) }
        }
    }

    private func refuse(_ call: CAPPluginCall, _ error: Error) {
        let code = (error as? Why)?.code ?? "failed"
        call.reject(code, code)
    }

    private func go(_ act: String, _ a: Args, _ call: CAPPluginCall) {
        do {
            switch act {
            case "calendar.see": call.resolve(try seeEvents(a))
            case "calendar.add": call.resolve(try addEvent(a))
            case "calendar.change": call.resolve(try changeEvent(a))
            case "calendar.delete": call.resolve(try deleteEvent(a))
            case "reminders.see": seeReminders(a, call)
            case "reminders.add": call.resolve(try addReminder(a))
            case "reminders.change": call.resolve(try changeReminder(a))
            case "reminders.delete": call.resolve(try deleteReminder(a))
            case "contacts.find": call.resolve(try people(a))
            case "contacts.add": call.resolve(try addPerson(a))
            case "contacts.change": call.resolve(try changePerson(a))
            case "contacts.delete": call.resolve(try deletePerson(a))
            case "location.now":
                DispatchQueue.main.async {
                    self.place.now { r in
                        switch r {
                        case .success(let l): call.resolve(["lat": l.coordinate.latitude, "lon": l.coordinate.longitude, "accuracy": l.horizontalAccuracy])
                        case .failure(let e): self.refuse(call, e)
                        }
                    }
                }
            case "open.map", "open.call", "open.message": try open(act, a, call)
            case "alarm.alarm", "alarm.timer", "alarm.list", "alarm.cancel": alarm(act, a, call)
            default: throw Why("no")
            }
        } catch {
            refuse(call, error)
        }
    }

    // MARK: Calendar

    private func seeEvents(_ a: Args) throws -> [String: Any] {
        let day: TimeInterval = 86400
        let now = Date()
        let from = try a.time("from")?.date ?? now.addingTimeInterval(-31 * day)
        var to = (a.has("from") ? from : now).addingTimeInterval(366 * day)
        if let t = try a.time("to") { to = t.day ? Self.nextDay(t.date) : t.date }
        let find = a.text("query") ?? ""
        let all = events.events(matching: events.predicateForEvents(withStart: from, end: to, calendars: nil))
            .filter { e in find.isEmpty || [e.title, e.location, e.notes].contains { ($0 ?? "").localizedCaseInsensitiveContains(find) } }
            .sorted { $0.startDate < $1.startDate }
        return [
            "events": all.prefix(200).map { e -> [String: Any] in
                [
                    "id": e.eventIdentifier ?? "", "title": e.title ?? "", "start": Self.words(e.startDate, day: e.isAllDay), "end": Self.words(e.endDate, day: e.isAllDay),
                    "place": e.location ?? "", "notes": e.notes ?? "", "calendar": e.calendar?.title ?? "", "repeats": e.hasRecurrenceRules || e.isDetached,
                    "fixed": !(e.calendar?.allowsContentModifications ?? false)
                ]
            },
            "more": all.count > 200
        ]
    }

    /// The calendar or list to write in: the one named, else the person's own usual one.
    private func calendar(_ name: String?, _ kind: EKEntityType) throws -> EKCalendar {
        let own = kind == .event ? events.defaultCalendarForNewEvents : events.defaultCalendarForNewReminders()
        let can = events.calendars(for: kind).filter { $0.allowsContentModifications }
        guard let name = name, !name.isEmpty else {
            if let c = own ?? can.first { return c }
            throw Why("calendar")
        }
        guard let c = can.first(where: { $0.title.caseInsensitiveCompare(name) == .orderedSame }) else { throw Why("calendar") }
        return c
    }

    private func addEvent(_ a: Args) throws -> [String: Any] {
        let e = EKEvent(eventStore: events)
        e.calendar = try calendar(a.text("calendar"), .event)
        guard let start = try a.time("start") else { throw Why("failed") }
        try fill(e, a, start: start, lasts: 3600)
        try events.save(e, span: .thisEvent, commit: true)
        return ["id": e.eventIdentifier ?? "", "calendar": e.calendar.title]
    }

    private func fill(_ e: EKEvent, _ a: Args, start: Moment?, lasts: TimeInterval) throws {
        if let t = a.text("title") { e.title = t }
        if let t = a.text("place") { e.location = t }
        if let t = a.text("notes") { e.notes = t }
        let end = try a.time("end")
        if let s = start {
            e.isAllDay = s.day
            e.startDate = s.date
            e.endDate = end?.date ?? (s.day ? s.date : s.date.addingTimeInterval(lasts))
        } else if let d = end {
            guard d.date >= e.startDate else { throw Why("past") }
            e.isAllDay = false
            e.endDate = d.date
        }
        if let n = a.number("alert") { e.alarms = [EKAlarm(relativeOffset: -60 * n)] }
    }

    /// An event that may be changed here: there, not repeating, with no guests, in a calendar this phone writes in.
    private func mine(_ a: Args) throws -> EKEvent {
        guard let id = a.text("id"), !id.isEmpty, let e = events.event(withIdentifier: id) else { throw Why("gone") }
        if e.hasRecurrenceRules || e.isDetached { throw Why("repeats") }
        if !e.calendar.allowsContentModifications { throw Why("fixed") }
        if e.hasAttendees { throw Why("guests") }
        return e
    }

    private func changeEvent(_ a: Args) throws -> [String: Any] {
        let e = try mine(a)
        // (Only a new start: it lasts as long as before. Only a new end: it starts when it did.)
        try fill(e, a, start: try a.time("start"), lasts: e.isAllDay ? 3600 : e.endDate.timeIntervalSince(e.startDate))
        try events.save(e, span: .thisEvent, commit: true)
        return ["id": e.eventIdentifier ?? ""]
    }

    private func deleteEvent(_ a: Args) throws -> [String: Any] {
        try events.remove(try mine(a), span: .thisEvent, commit: true)
        return [:]
    }

    // MARK: Reminders

    private func seeReminders(_ a: Args, _ call: CAPPluginCall) {
        let find = a.text("query") ?? ""
        let which = a.yes("done") ? events.predicateForReminders(in: nil) : events.predicateForIncompleteReminders(withDueDateStarting: nil, ending: nil, calendars: nil)
        events.fetchReminders(matching: which) { list in
            let far = Date.distantFuture
            let due = { (r: EKReminder) -> Date in r.dueDateComponents.flatMap { Calendar.current.date(from: $0) } ?? far }
            let all = (list ?? [])
                .filter { r in find.isEmpty || [r.title, r.notes].contains { ($0 ?? "").localizedCaseInsensitiveContains(find) } }
                .sorted { due($0) < due($1) }
            call.resolve([
                "items": all.prefix(200).map { r -> [String: Any] in
                    var x: [String: Any] = [
                        "id": r.calendarItemIdentifier, "title": r.title ?? "", "notes": r.notes ?? "", "list": r.calendar?.title ?? "",
                        "done": r.isCompleted, "repeats": r.hasRecurrenceRules
                    ]
                    if let c = r.dueDateComponents, let d = Calendar.current.date(from: c) { x["at"] = Self.words(d, day: c.hour == nil) }
                    return x
                },
                "more": all.count > 200
            ])
        }
    }

    private func fill(_ r: EKReminder, _ a: Args) throws {
        if let t = a.text("title") { r.title = t }
        if let t = a.text("notes") { r.notes = t }
        if a.has("done") { r.isCompleted = a.yes("done") }
        if let at = try a.time("at") {
            r.dueDateComponents = Calendar.current.dateComponents(at.day ? [.year, .month, .day] : [.year, .month, .day, .hour, .minute], from: at.date)
            r.alarms = at.day ? nil : [EKAlarm(absoluteDate: at.date)]
        }
    }

    private func addReminder(_ a: Args) throws -> [String: Any] {
        let r = EKReminder(eventStore: events)
        r.calendar = try calendar(a.text("list"), .reminder)
        try fill(r, a)
        try events.save(r, commit: true)
        return ["id": r.calendarItemIdentifier, "list": r.calendar.title]
    }

    private func reminder(_ a: Args) throws -> EKReminder {
        guard let id = a.text("id"), let r = events.calendarItem(withIdentifier: id) as? EKReminder else { throw Why("gone") }
        if !r.calendar.allowsContentModifications { throw Why("fixed") }
        return r
    }

    private func changeReminder(_ a: Args) throws -> [String: Any] {
        let r = try reminder(a)
        // (One that repeats can be ticked off; moving it would move them all.)
        if r.hasRecurrenceRules && a.has("at") { throw Why("repeats") }
        try fill(r, a)
        try events.save(r, commit: true)
        return ["id": r.calendarItemIdentifier]
    }

    private func deleteReminder(_ a: Args) throws -> [String: Any] {
        let r = try reminder(a)
        if r.hasRecurrenceRules { throw Why("repeats") }
        try events.remove(r, commit: true)
        return [:]
    }

    // MARK: Contacts

    /// What came after the first phone apps with these tools: the page asks for these only when the app says it knows them (state).
    static let newer = ["contacts.add", "contacts.change", "contacts.delete"]

    /// Everything a Mate sees or changes of a person. (Only what was fetched may be changed.)
    private var parts: [CNKeyDescriptor] {
        let keys = [
            CNContactTypeKey, CNContactNamePrefixKey, CNContactGivenNameKey, CNContactMiddleNameKey, CNContactFamilyNameKey, CNContactNameSuffixKey,
            CNContactOrganizationNameKey, CNContactPhoneNumbersKey, CNContactEmailAddressesKey
        ]
        return [CNContactFormatter.descriptorForRequiredKeys(for: .fullName)] + keys.map { $0 as CNKeyDescriptor }
    }

    /// Only the people the owner chose (iOS 18 and newer): the others can't be seen, found or checked against.
    private var limited: Bool { CNContactStore.authorizationStatus(for: .contacts).rawValue == 4 }

    /// A person's name; without one, the company, a number or an address, so that they can be told apart.
    private static func called(_ c: CNContact) -> String {
        let name = (CNContactFormatter.string(from: c, style: .fullName) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !name.isEmpty { return name }
        if !c.organizationName.isEmpty { return c.organizationName }
        guard c.isKeyAvailable(CNContactPhoneNumbersKey), c.isKeyAvailable(CNContactEmailAddressesKey) else { return "" }
        return c.phoneNumbers.first?.value.stringValue ?? c.emailAddresses.first.map { $0.value as String } ?? ""
    }

    /// An id with a mark of how the person was when they were looked at: a later change of anything a Mate saw gives another mark.
    private static func idOf(_ c: CNContact) -> String {
        let all = [called(c), c.organizationName, "phones"] + c.phoneNumbers.map { $0.value.stringValue } + ["emails"] + c.emailAddresses.map { $0.value as String }
        let mark = SHA256.hash(data: Data(all.joined(separator: "\n").utf8)).prefix(6).map { String(format: "%02x", $0) }.joined()
        return mark + "~" + c.identifier
    }

    private static func shown(_ c: CNContact) -> [String: Any] {
        [
            "id": idOf(c), "name": called(c), "company": c.organizationName,
            "phones": c.phoneNumbers.map { $0.value.stringValue }, "emails": c.emailAddresses.map { $0.value as String }
        ]
    }

    /// The same words, whatever their spaces, signs and capitals (the page cleans what it passes on).
    private static func same(_ x: String, _ y: String) -> Bool {
        let l = { (s: String) -> String in String(s.lowercased().filter { $0.isLetter || $0.isNumber }) }
        return l(x).isEmpty && l(y).isEmpty ? x.trimmingCharacters(in: .whitespacesAndNewlines) == y.trimmingCharacters(in: .whitespacesAndNewlines) : l(x) == l(y)
    }

    private static func sameNumber(_ x: String, _ y: String) -> Bool {
        let l = { (s: String) -> String in String(s.filter { $0.isNumber || "+*#,;".contains($0) }) }
        return l(x).isEmpty ? same(x, y) : l(x) == l(y)
    }

    private func people(_ a: Args) throws -> [String: Any] {
        let all = a.yes("all")
        var found: [CNContact] = []
        let most = all ? 300 : 25
        if all {
            // (The whole list is names only.)
            let ask = CNContactFetchRequest(keysToFetch: [CNContactFormatter.descriptorForRequiredKeys(for: .fullName), CNContactOrganizationNameKey as CNKeyDescriptor])
            ask.sortOrder = .userDefault
            try contacts.enumerateContacts(with: ask) { c, stop in
                found.append(c)
                if found.count > most { stop.pointee = true }
            }
        } else {
            found = try contacts.unifiedContacts(matching: CNContact.predicateForContacts(matchingName: a.text("name") ?? ""), keysToFetch: parts)
        }
        return [
            "people": found.prefix(most).map { c -> [String: Any] in all ? ["name": Self.called(c)] : Self.shown(c) },
            "more": found.count > most,
            "some": limited
        ]
    }

    /// One save, with the iPhone's reason when it refuses.
    private func save(_ fill: (CNSaveRequest) -> Void) throws {
        let r = CNSaveRequest()
        fill(r)
        do {
            try contacts.execute(r)
        } catch let e as CNError {
            switch e.code {
            case .recordDoesNotExist: throw Why("gone")
            case .authorizationDenied: throw Why("denied")
            case .recordNotWritable, .policyViolation, .noAccessableWritableContainers: throw Why("fixed")
            default: throw Why("failed")
            }
        }
    }

    private func name(_ m: CNMutableContact, _ name: String) {
        let p = PersonNameComponentsFormatter().personNameComponents(from: name)
        m.contactType = .person
        m.namePrefix = p?.namePrefix ?? ""
        m.givenName = p?.givenName ?? ""
        m.middleName = p?.middleName ?? ""
        m.familyName = p?.familyName ?? ""
        m.nameSuffix = p?.nameSuffix ?? ""
        // (The iPhone's own reading leaves out what it doesn't know, such as words in brackets: then the name is kept whole.)
        if !Self.same(CNContactFormatter.string(from: m, style: .fullName) ?? "", name) {
            m.namePrefix = ""
            m.givenName = name
            m.middleName = ""
            m.familyName = ""
            m.nameSuffix = ""
        }
    }

    private func addPerson(_ a: Args) throws -> [String: Any] {
        guard let called = a.text("name"), !called.isEmpty else { throw Why("failed") }
        let phones = a.texts("phones")
        if !a.yes("anyway") {
            var there = try contacts.unifiedContacts(matching: CNContact.predicateForContacts(matchingName: called), keysToFetch: parts).filter { Self.same(Self.called($0), called) }
            for p in phones {
                let more = try contacts.unifiedContacts(matching: CNContact.predicateForContacts(matching: CNPhoneNumber(stringValue: p)), keysToFetch: parts)
                let known = Set(there.map { $0.identifier })
                there.append(contentsOf: more.filter { !known.contains($0.identifier) })
            }
            if !there.isEmpty { return ["double": true, "people": there.prefix(10).map { Self.shown($0) }] }
        }
        let m = CNMutableContact()
        name(m, called)
        m.organizationName = a.text("company") ?? ""
        // (What kind of number it is was not said, so nothing is claimed.)
        m.phoneNumbers = phones.map { CNLabeledValue(label: CNLabelOther, value: CNPhoneNumber(stringValue: $0)) }
        m.emailAddresses = a.texts("emails").map { CNLabeledValue(label: CNLabelOther, value: $0 as NSString) }
        try save { $0.add(m, toContainerWithIdentifier: nil) }
        // (An app that sees only some people always sees the ones it added.)
        let now = try? contacts.unifiedContact(withIdentifier: m.identifier, keysToFetch: parts)
        return ["id": now.map { Self.idOf($0) } ?? "", "some": limited]
    }

    /// The person an earlier look gave, still as they were then: else nothing is written.
    private func person(_ a: Args) throws -> CNMutableContact {
        let id = (a.text("id") ?? "").split(separator: "~", maxSplits: 1).map(String.init)
        guard id.count == 2 else { throw Why("gone") }
        let c: CNContact
        do {
            c = try contacts.unifiedContact(withIdentifier: id[1], keysToFetch: parts)
        } catch let e as CNError where e.code == .recordDoesNotExist {
            throw Why("gone")
        }
        guard Self.idOf(c) == id[0] + "~" + c.identifier, Self.same(Self.called(c), a.text("who") ?? ""), let m = c.mutableCopy() as? CNMutableContact else { throw Why("changed") }
        return m
    }

    private func changePerson(_ a: Args) throws -> [String: Any] {
        let m = try person(a)
        if let n = a.text("name"), !n.isEmpty { name(m, n) }
        if let c = a.text("company") {
            guard Self.same(m.organizationName, a.text("company_was") ?? "") else { throw Why("changed") }
            m.organizationName = c
        }
        m.phoneNumbers = try swap(m.phoneNumbers, a.text("phone"), a.text("phone_was"), { Self.sameNumber($0.stringValue, $1) }, { CNPhoneNumber(stringValue: $0) })
        m.emailAddresses = try swap(m.emailAddresses, a.text("email"), a.text("email_was"), { ($0 as String).caseInsensitiveCompare($1) == .orderedSame }, { $0 as NSString })
        try save { $0.update(m) }
        let now = try? contacts.unifiedContact(withIdentifier: m.identifier, keysToFetch: parts)
        return ["id": now.map { Self.idOf($0) } ?? ""]
    }

    /// A list of numbers or addresses with one of them changed, taken off (`was` alone) or added (`now` alone). The others stay as they are.
    private func swap<T: NSCopying & NSSecureCoding>(_ list: [CNLabeledValue<T>], _ now: String?, _ was: String?, _ same: (T, String) -> Bool, _ make: (String) -> T) throws -> [CNLabeledValue<T>] {
        guard now != nil || was != nil else { return list }
        var l = list
        guard let w = was else {
            if let n = now {
                if l.contains(where: { same($0.value, n) }) { throw Why("same") }
                l.append(CNLabeledValue(label: CNLabelOther, value: make(n)))
            }
            return l
        }
        guard let i = l.firstIndex(where: { same($0.value, w) }) else { throw Why("changed") }
        if let n = now { l[i] = l[i].settingValue(make(n)) } else { l.remove(at: i) }
        return l
    }

    private func deletePerson(_ a: Args) throws -> [String: Any] {
        let m = try person(a)
        try save { $0.delete(m) }
        return [:]
    }

    // MARK: A map, a call or a message, ready — the person presses the last button

    private func open(_ act: String, _ a: Args, _ call: CAPPluginCall) throws {
        if act == "open.map" {
            var u = URLComponents(string: "https://maps.apple.com/")
            u?.queryItems = [URLQueryItem(name: a.yes("directions") ? "daddr" : "q", value: a.text("place") ?? "")]
            return show(u?.url, call)
        }
        let to = a.text("to") ?? ""
        guard to.range(of: "^\\+?[0-9]{2,16}$", options: .regularExpression) != nil else { throw Why("failed") }
        // (The iPhone itself asks "Call …?" before it rings.)
        if act == "open.call" { return show(URL(string: "tel:" + to), call) }
        DispatchQueue.main.async {
            guard MFMessageComposeViewController.canSendText(), let over = self.bridge?.viewController, over.presentedViewController == nil else { return self.refuse(call, Why("app")) }
            let m = MFMessageComposeViewController()
            m.recipients = [to]
            m.body = a.text("text") ?? ""
            m.messageComposeDelegate = self.sheet
            over.present(m, animated: true) { call.resolve() }
        }
    }

    private func show(_ url: URL?, _ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let u = url else { return self.refuse(call, Why("failed")) }
            UIApplication.shared.open(u, options: [:]) { ok in
                if ok { call.resolve() } else { self.refuse(call, Why("app")) }
            }
        }
    }

    // MARK: Alarms and timers — iOS 26 and newer; only the ones set from here can be seen

    private func alarm(_ act: String, _ a: Args, _ call: CAPPluginCall) {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            Task {
                do { call.resolve(try await Alarms.go(act, a)) } catch { self.refuse(call, error) }
            }
            return
        }
        #endif
        refuse(call, Why("ios26"))
    }

    // MARK: From other apps

    @objc func intake(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            let l = Shared.take()
            DispatchQueue.main.async { call.resolve(["items": Intake.shared.take() + l]) }
        }
    }

    /// The Mates by name, for Siri and Shortcuts to choose from.
    @objc func mates(_ call: CAPPluginCall) {
        let l = (call.getArray("list") ?? []).compactMap { $0 as? [String: Any] }.compactMap { m -> [String: String]? in
            guard let id = m["id"] as? String, let name = m["name"] as? String else { return nil }
            return ["id": id, "name": name]
        }
        UserDefaults.standard.set(l, forKey: "gf.mates")
        call.resolve()
    }

    // MARK: Times

    static func form(_ day: Bool) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.calendar = Calendar(identifier: .gregorian)
        f.dateFormat = day ? "yyyy-MM-dd" : "yyyy-MM-dd'T'HH:mm"
        return f
    }

    static func words(_ d: Date?, day: Bool) -> String { d.map { form(day).string(from: $0) } ?? "" }
    static func nextDay(_ d: Date) -> Date { Calendar.current.date(byAdding: .day, value: 1, to: d) ?? d.addingTimeInterval(86400) }
}

struct Moment {
    let date: Date
    let day: Bool
}

/// What the page gave with an act.
struct Args {
    private let of: [String: Any]
    init(_ o: [String: Any]) { of = o }
    func has(_ k: String) -> Bool { of[k] != nil && !(of[k] is NSNull) }
    func text(_ k: String) -> String? { of[k] as? String }
    func texts(_ k: String) -> [String] { (of[k] as? [Any] ?? []).compactMap { $0 as? String } }
    func yes(_ k: String) -> Bool { of[k] as? Bool ?? false }
    func number(_ k: String) -> Double? { (of[k] as? NSNumber)?.doubleValue }
    func time(_ k: String) throws -> Moment? {
        guard let s = text(k), !s.isEmpty else { return nil }
        let day = s.count == 10
        guard let d = PhoneTools.form(day).date(from: s) else { throw Why("failed") }
        return Moment(date: d, day: day)
    }
}

/// The message screen closes by itself once the person sends it or not.
private class MessageSheet: NSObject, MFMessageComposeViewControllerDelegate {
    nonisolated override init() { super.init() }

    func messageComposeViewController(_ controller: MFMessageComposeViewController, didFinishWith result: MessageComposeResult) {
        controller.dismiss(animated: true)
    }
}

/// Where the phone is, once: never followed. On the screen's own thread.
private class Place: NSObject, CLLocationManagerDelegate {
    private let m = CLLocationManager()
    private var asked: (() -> Void)?
    private var waiting: [(Result<CLLocation, Error>) -> Void] = []

    override init() {
        super.init()
        m.delegate = self
        m.desiredAccuracy = kCLLocationAccuracyHundredMeters
    }

    func ask(_ done: @escaping () -> Void) {
        asked = done
        m.requestWhenInUseAuthorization()
    }

    func now(_ done: @escaping (Result<CLLocation, Error>) -> Void) {
        waiting.append(done)
        if waiting.count == 1 { m.requestLocation() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in self?.end(.failure(Why("place"))) }
    }

    private func end(_ r: Result<CLLocation, Error>) {
        let l = waiting
        waiting = []
        l.forEach { $0(r) }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard manager.authorizationStatus != .notDetermined, let done = asked else { return }
        asked = nil
        done()
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        if let l = locations.last { end(.success(l)) }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { end(.failure(Why("place"))) }
}

#if canImport(AlarmKit)
@available(iOS 26.0, *)
private struct NoMore: AlarmMetadata {}

@available(iOS 26.0, *)
private enum Alarms {
    private static let kept = "gf.alarms"

    /// The iPhone keeps an alarm's id and time but not its name, so the name is kept here while the alarm is there.
    private static func names(_ change: ((inout [String: [String: String]]) -> Void)? = nil) throws -> [String: [String: String]] {
        let there = Set(try AlarmManager.shared.alarms.map { $0.id.uuidString })
        var l = (UserDefaults.standard.dictionary(forKey: kept) as? [String: [String: String]] ?? [:]).filter { there.contains($0.key) }
        change?(&l)
        UserDefaults.standard.set(l, forKey: kept)
        return l
    }

    static func go(_ act: String, _ a: Args) async throws -> [String: Any] {
        switch act {
        case "alarm.list":
            return ["alarms": try names().map { ["id": $0.key, "at": $0.value["at"] ?? "", "label": $0.value["label"] ?? ""] }.sorted { ($0["at"] ?? "") < ($1["at"] ?? "") }]
        case "alarm.cancel":
            guard let id = UUID(uuidString: a.text("id") ?? ""), try names()[id.uuidString] != nil else { throw Why("gone") }
            try AlarmManager.shared.cancel(id: id)
            _ = try? names { $0[id.uuidString] = nil }
            return [:]
        default:
            // (A timer is an alarm at the time it ends: a running countdown would need a second part of the app on the lock screen.)
            let at = act == "alarm.timer" ? Date().addingTimeInterval(a.number("seconds") ?? 60) : try a.time("at")?.date ?? .distantPast
            guard at > Date() else { throw Why("past") }
            let said = a.text("label") ?? ""
            let label = said.isEmpty ? (act == "alarm.timer" ? "Timer" : "Alarm") : said
            // (The form that iOS 26.0 has too.)
            let alert = AlarmPresentation.Alert(title: LocalizedStringResource(stringLiteral: label), stopButton: AlarmButton(text: "Stop", textColor: .white, systemImageName: "stop.circle"))
            let look = AlarmAttributes<NoMore>(presentation: AlarmPresentation(alert: alert), metadata: NoMore(), tintColor: .orange)
            let id = UUID()
            _ = try await AlarmManager.shared.schedule(id: id, configuration: .alarm(schedule: .fixed(at), attributes: look))
            _ = try? names { $0[id.uuidString] = ["at": PhoneTools.words(at, day: false), "label": label] }
            return ["id": id.uuidString]
        }
    }
}
#endif
