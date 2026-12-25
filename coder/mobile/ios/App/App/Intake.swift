import AppIntents
import UIKit

/// What comes in from Siri, Shortcuts and the icon's own menu, kept until the page asks for it (PhoneTools.intake).
class Intake {
    static let shared = Intake()
    var changed: (() -> Void)?
    private var waiting: [[String: Any]] = []

    /// `send` only from the person's own Siri or Shortcuts: then the question goes by itself. On the screen's own thread.
    func ask(_ text: String, mate: String?, send: Bool) {
        waiting.append(["kind": "ask", "text": text, "mate": mate ?? "", "send": send])
        if waiting.count > 5 { waiting.removeFirst() }
        changed?()
    }

    func take() -> [[String: Any]] {
        let l = waiting
        waiting = []
        return l
    }

    /// The icon's own menu (UIApplicationShortcutItems in Info.plist): Mate's box, open.
    @MainActor func press(_ item: UIApplicationShortcutItem) -> Bool {
        guard item.type == "dev.gofarther.app.ask" else { return false }
        ask("", mate: nil, send: false)
        return true
    }
}

@available(iOS 16.0, *)
struct MateEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Mate"
    static var defaultQuery = MateQuery()
    let id: String
    let name: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }

    /// The names the page gave last (PhoneTools.mates).
    static var all: [MateEntity] {
        (UserDefaults.standard.array(forKey: "gf.mates") as? [[String: String]] ?? []).compactMap { m in
            guard let id = m["id"], let name = m["name"] else { return nil }
            return MateEntity(id: id, name: name)
        }
    }
}

@available(iOS 16.0, *)
struct MateQuery: EntityQuery {
    func entities(for identifiers: [String]) async throws -> [MateEntity] { MateEntity.all.filter { identifiers.contains($0.id) } }
    func suggestedEntities() async throws -> [MateEntity] { MateEntity.all }
}

/// "Ask Mate", in Siri, the Shortcuts app, Spotlight and the Action button.
@available(iOS 16.0, *)
struct AskMateIntent: AppIntent {
    static var title: LocalizedStringResource = "Ask Mate"
    static var description = IntentDescription("Opens Go Farther and sends your question or job to a Mate.")
    static var openAppWhenRun = true

    @Parameter(title: "Question", requestValueDialog: "What should Mate do?")
    var question: String

    @Parameter(title: "Mate", description: "Which Mate. Without one, your first Mate.")
    var mate: MateEntity?

    static var parameterSummary: some ParameterSummary {
        Summary("Ask Mate \(\.$question)") { \.$mate }
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        Intake.shared.ask(question, mate: mate?.id, send: true)
        return .result()
    }
}

@available(iOS 16.0, *)
struct MateShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: AskMateIntent(),
            phrases: ["Ask Mate in \(.applicationName)", "Ask \(.applicationName)", "Talk to Mate in \(.applicationName)"],
            shortTitle: "Ask Mate",
            systemImageName: "bubble.left.fill"
        )
    }
}
