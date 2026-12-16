import SpriteKit
import HayalCore

/// Yayın tarzı 2D maç sahnesi. Motorun kaydettiği GERÇEK konumları (saniyede bir kare) oynatır;
/// kareler arası doğrusal ara değerleme yapılır, sonuç uydurulmaz.
/// Dikey telefon için saha dikey çizilir: ev sahibi yukarı hücum eder.
final class MatchScene: SKScene {
    static let S: CGFloat = 10 // metre başına nokta

    private var result: MatchResult?
    private var colors: [(CGColor, CGColor)] = []
    private var players: [[SKSpriteNode]] = [[], []]
    private var shadows: [[SKShapeNode]] = [[], []]
    private var textures: [[[SKTexture]]] = [[], []]
    private let ball = SKShapeNode(circleOfRadius: 3.2)
    private let ballShadow = SKShapeNode(ellipseOf: CGSize(width: 7, height: 3.5))
    private let cam = SKCameraNode()
    private var lastTime: TimeInterval = 0
    private var stepPhase: [CGFloat] = Array(repeating: 0, count: 22)

    /// Oynatma konumu (simülasyon saniyesi, kesirli).
    private(set) var playhead: Double = 0
    var speed_: Double = 12   // simülasyon saniyesi / gerçek saniye
    var paused_ = false
    var stopTick: Int = .max
    var onTick: ((Int) -> Void)?
    private var lastReported = -1

    override init(size: CGSize) {
        super.init(size: size)
        buildPitch()
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) kullanılmıyor") }

    func world(_ x: Double, _ y: Double) -> CGPoint {
        CGPoint(x: (y - 34) * Double(Self.S), y: (x - 52.5) * Double(Self.S))
    }

    override func didMove(to view: SKView) {
        backgroundColor = SKColor(red: 0.07, green: 0.20, blue: 0.11, alpha: 1)
        scaleMode = .resizeFill
        anchorPoint = CGPoint(x: 0.5, y: 0.5)
        camera = cam
        if cam.parent == nil { addChild(cam) }
        cam.setScale(0.62)
    }

    private func buildPitch() {
        let S = Self.S
        let w = 68 * S, h = 105 * S
        // Biçilmiş çim şeritleri
        for i in 0..<14 {
            let stripe = SKSpriteNode(color: i % 2 == 0 ? SKColor(red: 0.16, green: 0.50, blue: 0.25, alpha: 1) : SKColor(red: 0.18, green: 0.55, blue: 0.28, alpha: 1),
                                      size: CGSize(width: w + 80, height: h / 14))
            stripe.position = CGPoint(x: 0, y: -h / 2 + h / 14 * (CGFloat(i) + 0.5))
            stripe.zPosition = -10
            addChild(stripe)
        }
        let line = SKColor(white: 1, alpha: 0.75)
        func rect(_ r: CGRect) { let n = SKShapeNode(rect: r); n.strokeColor = line; n.lineWidth = 2; n.zPosition = -5; addChild(n) }
        rect(CGRect(x: -w / 2, y: -h / 2, width: w, height: h))
        rect(CGRect(x: -20.15 * S, y: h / 2 - 16.5 * S, width: 40.3 * S, height: 16.5 * S))
        rect(CGRect(x: -20.15 * S, y: -h / 2, width: 40.3 * S, height: 16.5 * S))
        rect(CGRect(x: -9.16 * S, y: h / 2 - 5.5 * S, width: 18.32 * S, height: 5.5 * S))
        rect(CGRect(x: -9.16 * S, y: -h / 2, width: 18.32 * S, height: 5.5 * S))
        let mid = SKShapeNode(rect: CGRect(x: -w / 2, y: -1, width: w, height: 2)); mid.fillColor = line; mid.strokeColor = .clear; mid.zPosition = -5; addChild(mid)
        let circle = SKShapeNode(circleOfRadius: 9.15 * S); circle.strokeColor = line; circle.lineWidth = 2; circle.zPosition = -5; addChild(circle)
        for sgn in [-1.0, 1.0] {
            let goal = SKShapeNode(rect: CGRect(x: -3.66 * S, y: sgn > 0 ? h / 2 : -h / 2 - 2 * S, width: 7.32 * S, height: 2 * S))
            goal.strokeColor = .white; goal.fillColor = SKColor(white: 1, alpha: 0.15); goal.lineWidth = 2; goal.zPosition = -4
            addChild(goal)
        }
        // Stadyum ışığı: kenarlarda hafif karartma (vinyet)
        let vignette = SKShapeNode(rect: CGRect(x: -w, y: -h, width: 2 * w, height: 2 * h))
        vignette.strokeColor = SKColor(white: 0, alpha: 0.35); vignette.lineWidth = w * 0.9; vignette.zPosition = 50
        addChild(vignette)

        ballShadow.fillColor = SKColor(white: 0, alpha: 0.35); ballShadow.strokeColor = .clear; ballShadow.zPosition = 1
        ball.fillColor = .white; ball.strokeColor = SKColor(white: 0.1, alpha: 1); ball.lineWidth = 1; ball.zPosition = 30
        addChild(ballShadow); addChild(ball)
    }

    func load(result r: MatchResult, home: Club, away: Club, keepPlayhead: Bool) {
        result = r
        if !keepPlayhead { playhead = 0 }
        if players[0].isEmpty {
            colors = [(cg(home.colors.primary), cg(home.colors.secondary)), (cg(away.colors.primary), cg(away.colors.secondary))]
            for side in 0..<2 {
                for i in 0..<11 {
                    let pal = PixelArt.palette(primary: colors[side].0, secondary: colors[side].1, skinIndex: (i * 7 + side * 3) % 4, hairIndex: (i * 5 + side) % 5, keeper: i == 0)
                    let tex = PixelArt.textures(pal)
                    textures[side].append(tex)
                    let node = SKSpriteNode(texture: tex.first)
                    node.size = CGSize(width: 12 * 1.9, height: 16 * 1.9)
                    node.anchorPoint = CGPoint(x: 0.5, y: 0.1)
                    node.zPosition = 10
                    let shadow = SKShapeNode(ellipseOf: CGSize(width: 18, height: 7))
                    shadow.fillColor = SKColor(white: 0, alpha: 0.32); shadow.strokeColor = .clear; shadow.zPosition = 2
                    addChild(shadow); addChild(node)
                    players[side].append(node); shadows[side].append(shadow)
                }
            }
        }
        apply(t: playhead)
    }

    private func cg(_ hex: String) -> CGColor {
        let v = UInt32(hex.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16) ?? 0
        return CGColor(red: CGFloat((v >> 16) & 0xff) / 255, green: CGFloat((v >> 8) & 0xff) / 255, blue: CGFloat(v & 0xff) / 255, alpha: 1)
    }

    func seek(to tick: Int) { playhead = Double(tick); apply(t: playhead) }

    override func update(_ currentTime: TimeInterval) {
        let dt = lastTime == 0 ? 0 : min(0.1, currentTime - lastTime)
        lastTime = currentTime
        guard let r = result else { return }
        if !paused_ {
            let maxT = Double(min(stopTick, r.frames.ticks - 1))
            playhead = min(maxT, playhead + dt * speed_)
        }
        apply(t: playhead)
        let ti = Int(playhead)
        if ti != lastReported { lastReported = ti; onTick?(ti) }
    }

    private func apply(t: Double) {
        guard let r = result, r.frames.ticks > 1 else { return }
        let f = r.frames
        let t0 = max(0, min(f.ticks - 2, Int(t)))
        let k = Float(min(1, max(0, t - Double(t0))))
        let a = t0 * f.stride, b = (t0 + 1) * f.stride
        func lerp(_ i: Int) -> Double { Double(f.data[a + i] + (f.data[b + i] - f.data[a + i]) * k) }
        let bp = world(lerp(0), lerp(1))
        ball.position = CGPoint(x: bp.x, y: bp.y + 4)
        ballShadow.position = CGPoint(x: bp.x + 2, y: bp.y - 1)
        for side in 0..<2 {
            for i in 0..<11 {
                let xi = 3 + (side * 11 + i) * 2
                let node = players[side][i], sh = shadows[side][i]
                if f.data[b + xi] < 0 || f.data[a + xi] < 0 { node.isHidden = true; sh.isHidden = true; continue }
                node.isHidden = false; sh.isHidden = false
                let p = world(lerp(xi), lerp(xi + 1))
                let prev = node.position
                node.position = p; sh.position = CGPoint(x: p.x + 3, y: p.y - 1)
                node.zPosition = 10 + (1000 - p.y) / 1000
                let dx = p.x - prev.x, moved = hypot(dx, p.y - prev.y)
                if abs(dx) > 0.15 { node.xScale = dx < 0 ? -1 : 1 }
                let idx = side * 11 + i
                stepPhase[idx] += moved
                let tex = textures[side][i]
                node.texture = moved > 0.25 && Int(stepPhase[idx] / 9) % 2 == 1 ? tex[1] : tex[0]
            }
        }
        // Yayın kamerası: topu yumuşak takip
        let target = CGPoint(x: bp.x * 0.55, y: bp.y)
        cam.position = CGPoint(x: cam.position.x + (target.x - cam.position.x) * 0.08, y: cam.position.y + (target.y - cam.position.y) * 0.08)
    }

    func zoom(_ s: CGFloat) { cam.run(.scale(to: s, duration: 0.25)) }
}
