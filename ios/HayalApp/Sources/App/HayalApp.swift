import SwiftUI
import HayalCore

@main
struct HayalApp: App {
    @StateObject private var game = GameModel()
    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(game)
                .preferredColorScheme(.dark)
                .tint(Theme.accent)
        }
    }
}

enum Theme {
    static let bg = Color(red: 0.05, green: 0.07, blue: 0.10)
    static let card = Color(red: 0.10, green: 0.13, blue: 0.18)
    static let accent = Color(red: 0.36, green: 0.92, blue: 0.62)
    static let warn = Color(red: 1.0, green: 0.72, blue: 0.30)
    static let bad = Color(red: 1.0, green: 0.42, blue: 0.42)
    static let pixelFont = Font.system(.headline, design: .monospaced).weight(.heavy)
}

extension Color {
    /// "#1f4e9c" → Color
    init(hex: String) {
        let s = hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        let v = UInt32(s, radix: 16) ?? 0
        self.init(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
    }
}
