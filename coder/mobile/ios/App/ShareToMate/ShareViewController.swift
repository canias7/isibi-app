import UIKit
import UniformTypeIdentifiers

/// "Mate" in the iPhone's Share sheet: keeps what was shared for the app, and says to open Go Farther (a part like this may not open an app).
@objc(ShareViewController)
class ShareViewController: UIViewController {
    private let title1 = UILabel()
    private let words = UILabel()
    private let button = UIButton(type: .system)
    private var room = Shared.most

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        title1.text = "Mate"
        title1.font = .preferredFont(forTextStyle: .title2)
        words.text = "Getting it ready…"
        words.font = .preferredFont(forTextStyle: .body)
        words.textColor = .secondaryLabel
        for l in [title1, words] {
            l.numberOfLines = 0
            l.textAlignment = .center
            l.adjustsFontForContentSizeCategory = true
        }
        button.setTitle("Done", for: .normal)
        button.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        button.isHidden = true
        button.addTarget(self, action: #selector(close), for: .touchUpInside)
        let all = UIStackView(arrangedSubviews: [title1, words, button])
        all.axis = .vertical
        all.spacing = 14
        all.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(all)
        NSLayoutConstraint.activate([
            all.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
            all.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 28),
            all.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -28),
            button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
        ])
        Task { await keep() }
    }

    @objc private func close() { extensionContext?.completeRequest(returningItems: nil) }

    @MainActor
    private func keep() async {
        Shared.tidy()
        var text: [String] = []
        var files: [(name: String, type: String, data: Data)] = []
        var left = 0
        let given = (extensionContext?.inputItems ?? []).compactMap { $0 as? NSExtensionItem }.flatMap { $0.attachments ?? [] }
        for p in given {
            if p.hasItemConformingToTypeIdentifier(UTType.url.identifier), !p.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
                if let u = await object(p, URL.self) { text.append(u.absoluteString) }
            } else if p.canLoadObject(ofClass: String.self), !p.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
                if let s = await object(p, String.self) { text.append(s) }
            } else if files.count < 10, let f = await file(p) {
                room -= f.data.count
                files.append(f)
            } else {
                left += 1
            }
        }
        let group = Bundle.main.object(forInfoDictionaryKey: "GFKeychainGroup") as? String ?? ""
        let some = !text.isEmpty || !files.isEmpty
        let ok = some && Shared.keep(text: text.joined(separator: "\n"), files: files, left: left, group: group)
        title1.text = ok ? "Ready for Mate" : "That could not be added"
        words.text = ok
            ? "Open Go Farther to choose a Mate and send it." + (left > 0 ? (left == 1 ? " One file was too large." : " \(left) files were too large.") : "")
            : left > 0 ? "It is too large to share here. Attach it in Go Farther instead." : "Try again, or attach it in Go Farther."
        button.isHidden = false
        UIAccessibility.post(notification: .screenChanged, argument: title1)
    }

    private func object<T: _ObjectiveCBridgeable>(_ p: NSItemProvider, _ kind: T.Type) async -> T? where T._ObjectiveCType: NSItemProviderReading {
        await withCheckedContinuation { go in
            _ = p.loadObject(ofClass: kind) { x, _ in go.resume(returning: x) }
        }
    }

    /// One shared file, or nil when it is too large or can't be read.
    private func file(_ p: NSItemProvider) async -> (name: String, type: String, data: Data)? {
        guard let id = p.registeredTypeIdentifiers.first(where: { (UTType($0)?.conforms(to: .data) ?? false) && $0 != UTType.fileURL.identifier && $0 != UTType.url.identifier }) else { return nil }
        let most = room
        return await withCheckedContinuation { go in
            _ = p.loadFileRepresentation(forTypeIdentifier: id) { url, _ in
                guard let u = url, let size = try? u.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= most, let d = try? Data(contentsOf: u) else { return go.resume(returning: nil) }
                let kind = UTType(id)?.preferredMIMEType ?? "application/octet-stream"
                go.resume(returning: (name: u.lastPathComponent, type: kind, data: d))
            }
        }
    }
}
