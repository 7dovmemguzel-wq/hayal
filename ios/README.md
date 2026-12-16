# Hayal — iOS

- `HayalCore/` — simülasyon çekirdeği (Swift paketi, arayüzden bağımsız, Linux'ta da derlenir ve test edilir).
- `HayalApp/` — SwiftUI + SpriteKit iPhone uygulaması (dikey ekran, modern 8-bit oyuncular, yayın tarzı kamera).

## Mac'te çalıştırma

Gerekenler: Xcode 16 veya üstü (App Store, ücretsiz), Homebrew.

```bash
brew install xcodegen
cd ios/HayalApp
xcodegen generate
open Hayal.xcodeproj      # Xcode'da bir iPhone simülatörü seçip ▶
```

Komut satırından derleme:

```bash
xcodebuild -project Hayal.xcodeproj -scheme Hayal -destination 'platform=iOS Simulator,name=iPhone 16' build
```

Çekirdek testleri: `cd ios/HayalCore && swift test`

## Durum (dürüst)

- HayalCore: 22 Swift testi geçiyor (Linux, Swift 6.1). TS referansıyla 8 maçta bit düzeyinde aynı sonuç.
- HayalApp: 2026-12-16 Mac (Xcode 26.6, iPhone 17 simülatörü, iOS 26.5) üzerinde ilk denemede derlendi ve açıldı; macOS üzerinde HayalCore 22/22 test geçti.
- Lig modlarından şu an yalnızca "Hazır ligde kulüp seç" → hazırlık → maç → sonuç akışı var; diğer iki mod ekranda "sıradaki adım" olarak işaretli.
