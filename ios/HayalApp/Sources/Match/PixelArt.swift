import SwiftUI
import SpriteKit

/// Modern 8-bit oyuncu sprite'ları: elle tanımlanmış piksel ızgarası + kulüp renkleri.
/// Tüm görseller kodla üretilir (harici/lisanslı görsel yok). Çizim en-yakın-komşu filtresiyle
/// büyütülür (keskin pikseller); "modern" his yumuşak gölge, ışık ve akıcı hareketten gelir.
enum PixelArt {
    // O: kontur, H: saç, S: ten, P: forma ana renk, Q: forma ikinci renk, K: şort, L: tozluk, B: krampon, .: boş
    static let idle: [String] = [
        "....OOOO....",
        "...OHHHHO...",
        "...OHHHHO...",
        "...OSSSSO...",
        "....OSSO....",
        "..OPPPPPPO..",
        ".OPPPQQPPPO.",
        ".OSPPQQPPSO.",
        ".OSPPPPPPSO.",
        "..OPPPPPPO..",
        "...OKKKKO...",
        "...OKKKKO...",
        "...OLO.OLO..",
        "...OLO.OLO..",
        "..OBBO.OBBO.",
        "............",
    ]
    static let run: [String] = [
        "....OOOO....",
        "...OHHHHO...",
        "...OHHHHO...",
        "...OSSSSO...",
        "....OSSO....",
        "..OPPPPPPO..",
        ".OPPPQQPPPO.",
        "OSPPPQQPPPSO",
        ".O.OPPPPO.O.",
        "..OPPPPPPO..",
        "...OKKKKO...",
        "..OKKO.OKO..",
        "..OLO...OLO.",
        ".OLO.....OLO",
        ".OBBO...OBBO",
        "............",
    ]
    static let width = 12, height = 16

    struct Palette {
        var outline: CGColor, hair: CGColor, skin: CGColor, primary: CGColor, secondary: CGColor, shorts: CGColor, socks: CGColor, boots: CGColor
    }

    static func palette(primary: CGColor, secondary: CGColor, skinIndex: Int, hairIndex: Int, keeper: Bool) -> Palette {
        let skins: [CGColor] = [rgb(0.98, 0.80, 0.64), rgb(0.86, 0.64, 0.46), rgb(0.66, 0.46, 0.30), rgb(0.42, 0.28, 0.18)]
        let hairs: [CGColor] = [rgb(0.12, 0.08, 0.06), rgb(0.42, 0.26, 0.12), rgb(0.86, 0.70, 0.36), rgb(0.62, 0.22, 0.10), rgb(0.08, 0.08, 0.10)]
        let kp = rgb(0.98, 0.84, 0.20), ks = rgb(0.10, 0.10, 0.10)
        return Palette(outline: rgb(0.06, 0.07, 0.10), hair: hairs[hairIndex % hairs.count], skin: skins[skinIndex % skins.count],
                       primary: keeper ? kp : primary, secondary: keeper ? ks : secondary,
                       shorts: keeper ? ks : rgb(0.12, 0.13, 0.18), socks: keeper ? kp : primary, boots: rgb(0.05, 0.05, 0.06))
    }

    static func rgb(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat) -> CGColor { CGColor(red: r, green: g, blue: b, alpha: 1) }

    static func color(_ ch: Character, _ p: Palette) -> CGColor? {
        switch ch {
        case "O": p.outline
        case "H": p.hair
        case "S": p.skin
        case "P": p.primary
        case "Q": p.secondary
        case "K": p.shorts
        case "L": p.socks
        case "B": p.boots
        default: nil
        }
    }

    static func image(_ rows: [String], _ p: Palette) -> CGImage? {
        guard let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        for (y, row) in rows.enumerated() {
            for (x, ch) in row.enumerated() {
                guard let c = color(ch, p) else { continue }
                ctx.setFillColor(c)
                ctx.fill(CGRect(x: x, y: height - 1 - y, width: 1, height: 1))
            }
        }
        return ctx.makeImage()
    }

    static func textures(_ p: Palette) -> [SKTexture] {
        [idle, run].compactMap { image($0, p) }.map {
            let t = SKTexture(cgImage: $0); t.filteringMode = .nearest; return t
        }
    }
}

/// SwiftUI içinde aynı piksel oyuncu (kadro tahtası için).
struct PixelPlayerIcon: View {
    let primary: Color
    let secondary: Color
    var keeper = false
    var body: some View {
        Canvas { ctx, size in
            let pal = PixelArt.palette(primary: UIColor(primary).cgColor, secondary: UIColor(secondary).cgColor, skinIndex: 1, hairIndex: 0, keeper: keeper)
            let px = min(size.width / CGFloat(PixelArt.width), size.height / CGFloat(PixelArt.height))
            for (y, row) in PixelArt.idle.enumerated() {
                for (x, ch) in row.enumerated() {
                    guard let c = PixelArt.color(ch, pal) else { continue }
                    ctx.fill(Path(CGRect(x: CGFloat(x) * px, y: CGFloat(y) * px, width: px + 0.3, height: px + 0.3)), with: .color(Color(cgColor: c)))
                }
            }
        }
    }
}
