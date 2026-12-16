import Foundation

/// Merkezi, seed edilebilir rastgele sayı üreteci (TS `src/sim/rng.ts` ile bit düzeyinde aynı).
///
/// Simülasyondaki TÜM rastgelelik buradan gelir; çekirdekte sistem rastgeleliği yasaktır.
/// Algoritma: sfc32. Seed bir dizgeden cyrb128 ile (UTF-16 kod birimleri üzerinden) türetilir.
/// `fork(label)` aynı ana seed'den bağımsız alt akışlar üretir.
public struct Rng: Sendable {
    private var a: UInt32, b: UInt32, c: UInt32, d: UInt32
    public let seed: String

    public init(_ seed: String) {
        self.seed = seed
        (a, b, c, d) = Rng.cyrb128(seed)
        for _ in 0..<12 { _ = next() } // ısınma
    }

    static func cyrb128(_ str: String) -> (UInt32, UInt32, UInt32, UInt32) {
        var h1: UInt32 = 1779033703, h2: UInt32 = 3144134277, h3: UInt32 = 1013904242, h4: UInt32 = 2773480762
        for unit in str.utf16 {
            let k = UInt32(unit)
            h1 = h2 ^ ((h1 ^ k) &* 597399067)
            h2 = h3 ^ ((h2 ^ k) &* 2869860233)
            h3 = h4 ^ ((h3 ^ k) &* 951274213)
            h4 = h1 ^ ((h4 ^ k) &* 2716044179)
        }
        h1 = (h3 ^ (h1 >> 18)) &* 597399067
        h2 = (h4 ^ (h2 >> 22)) &* 2869860233
        h3 = (h1 ^ (h3 >> 17)) &* 951274213
        h4 = (h2 ^ (h4 >> 19)) &* 2716044179
        h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1
        return (h1, h2, h3, h4)
    }

    /// [0,1) aralığında sayı.
    public mutating func next() -> Double {
        var t = a &+ b
        a = b ^ (b >> 9)
        b = c &+ (c << 3)
        c = (c << 21) | (c >> 11)
        d = d &+ 1
        t = t &+ d
        c = c &+ t
        return Double(t) / 4294967296
    }

    /// Bağımsız alt akış. Aynı etiket her zaman aynı akışı verir.
    public func fork(_ label: String) -> Rng { Rng("\(seed)::\(label)") }

    public mutating func chance(_ p: Double) -> Bool { next() < p }
    public mutating func range(_ min: Double, _ max: Double) -> Double { min + (max - min) * next() }
    public mutating func int(_ min: Int, _ maxInclusive: Int) -> Int {
        Int(Foundation.floor(range(Double(min), Double(maxInclusive + 1))))
    }
    public mutating func pick<T>(_ arr: [T]) -> T { arr[Int(Foundation.floor(next() * Double(arr.count)))] }
    /// Yaklaşık normal dağılım (Box–Muller).
    public mutating func normal(_ mean: Double = 0, _ sd: Double = 1) -> Double {
        let u = Swift.max(1e-12, next()), v = next()
        return mean + sd * (-2 * Foundation.log(u)).squareRoot() * Foundation.cos(2 * Double.pi * v)
    }
    /// Ağırlıklara göre indeks seçer.
    public mutating func weighted(_ weights: [Double]) -> Int {
        var total = 0.0
        for w in weights { total += w }
        if !(total > 0) { return 0 }
        var r = next() * total
        for (i, w) in weights.enumerated() { r -= w; if r < 0 { return i } }
        return weights.count - 1
    }
}

/// JS `Math.round` ile aynı (yarımlar +∞ yönüne).
@inline(__always) func jsRound(_ x: Double) -> Double { Foundation.floor(x + 0.5) }
@inline(__always) func clamp(_ v: Double, _ a: Double, _ b: Double) -> Double { v < a ? a : (v > b ? b : v) }
@inline(__always) func dist(_ ax: Double, _ ay: Double, _ bx: Double, _ by: Double) -> Double { ddist(ax, ay, bx, by) }
func fmt(_ v: Double, _ digits: Int) -> String { String(format: "%.\(digits)f", v) }
