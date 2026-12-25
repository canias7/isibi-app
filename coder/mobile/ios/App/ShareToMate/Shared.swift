import Foundation
import Security

/// What another app shared, on its way from the Share sheet's part (ShareViewController) to the app (PhoneTools.intake). In both.
/// It travels in the app's own keychain, which both may use without anything to switch on at Apple; it is read once, then removed.
enum Shared {
    static let most = 8 * 1024 * 1024
    private static let service = "dev.gofarther.app.share"
    private static let piece = 400 * 1024

    struct File: Codable {
        let name: String
        let type: String
        let pieces: Int
    }

    struct Item: Codable {
        let at: Date
        let text: String
        let files: [File]
        let left: Int
    }

    private static func find(_ account: String? = nil, group: String? = nil) -> [CFString: Any] {
        var q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service]
        if let a = account { q[kSecAttrAccount] = a }
        if let g = group { q[kSecAttrAccessGroup] = g }
        return q
    }

    private static func put(_ account: String, _ data: Data, _ group: String) -> Bool {
        var q = find(account, group: group)
        q[kSecValueData] = data
        q[kSecAttrAccessible] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }

    private static func read(_ account: String) -> Data? {
        var q = find(account)
        q[kSecReturnData] = true
        var out: CFTypeRef?
        return SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess ? out as? Data : nil
    }

    private static func accounts() -> [String] {
        var q = find()
        q[kSecMatchLimit] = kSecMatchLimitAll
        q[kSecReturnAttributes] = true
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let l = out as? [[CFString: Any]] else { return [] }
        return l.compactMap { $0[kSecAttrAccount] as? String }
    }

    /// From the Share sheet. The list of what is there goes last, so half a share is never read.
    static func keep(text: String, files: [(name: String, type: String, data: Data)], left: Int, group: String) -> Bool {
        let id = UUID().uuidString
        var l: [File] = []
        for (i, f) in files.enumerated() {
            var n = 0
            var from = 0
            while from < f.data.count {
                let to = min(f.data.count, from + piece)
                guard put("\(id).\(i).\(n)", f.data.subdata(in: from..<to), group) else { return false }
                from = to
                n += 1
            }
            l.append(File(name: f.name, type: f.type, pieces: n))
        }
        guard let j = try? JSONEncoder().encode(Item(at: Date(), text: String(text.prefix(20000)), files: l, left: left)) else { return false }
        return put("\(id).item", j, group)
    }

    /// In the app: everything shared since last time (at most a day old), and nothing of it stays.
    static func take() -> [[String: Any]] {
        let there = accounts()
        var out: [(Date, [String: Any])] = []
        var done: [String] = []
        for a in there where a.hasSuffix(".item") {
            let id = String(a.dropLast(5))
            done.append(id)
            guard let d = read(a), let x = try? JSONDecoder().decode(Item.self, from: d), x.at.timeIntervalSinceNow > -86400 else { continue }
            var files: [[String: Any]] = []
            for (i, f) in x.files.enumerated() {
                var data = Data()
                for n in 0..<f.pieces { data.append(read("\(id).\(i).\(n)") ?? Data()) }
                files.append(["name": f.name, "type": f.type, "data": data.base64EncodedString()])
            }
            out.append((x.at, ["kind": "share", "text": x.text, "files": files, "left": x.left]))
        }
        // (Pieces without their list belong to a share being made now, or one that stopped half way: those go once nothing else is there.)
        for a in there where done.contains(where: { a.hasPrefix($0 + ".") }) { SecItemDelete(find(a) as CFDictionary) }
        return out.sorted { $0.0 < $1.0 }.suffix(5).map { $0.1 }
    }

    /// The Share sheet's part clears what an earlier share left half made.
    static func tidy() {
        let there = accounts()
        let whole = there.filter { $0.hasSuffix(".item") }.map { String($0.dropLast(4)) }
        for a in there where !whole.contains(where: { a.hasPrefix($0) }) { SecItemDelete(find(a) as CFDictionary) }
    }
}
