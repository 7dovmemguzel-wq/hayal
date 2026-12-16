import Foundation

// Platformdan bağımsız, belirlenimci matematik. TS `src/sim/detmath.ts` ile İŞLEM SIRASI BİREBİR AYNI.
// Yalnızca IEEE-754'te her platformda aynı yuvarlanan işlemler (+ − × ÷ √) kullanılır; böylece maç
// iPhone'da, sunucuda (Linux) ve TS referansında aynı sonucu verir. Swift kayan nokta işlemlerini
// kendiliğinden FMA'ya birleştirmez.

private let LN2_HI = 0.6931471803691238
private let LN2_LO = 1.9082149292705877e-10
private let LN2 = 0.6931471805599453
private let INV_LN2 = 1.4426950408889634
private let SQRT2 = 1.4142135623730951
private let SQRT3 = 1.7320508075688772
private let PI_2 = 1.5707963267948966
private let PI_6 = 0.5235987755982988
private let TAN_PI_12 = 0.2679491924311227

@inline(__always) func ddist(_ ax: Double, _ ay: Double, _ bx: Double, _ by: Double) -> Double {
    let dx = ax - bx, dy = ay - by
    return (dx * dx + dy * dy).squareRoot()
}

func dexp(_ x: Double) -> Double {
    if x < -700 { return 0 }
    if x > 700 { return .infinity }
    let k = (x * INV_LN2 + 0.5).rounded(.down)
    let r = (x - k * LN2_HI) - k * LN2_LO
    var p = 1.0 / 479001600
    p = p * r + 1.0 / 39916800
    p = p * r + 1.0 / 3628800
    p = p * r + 1.0 / 362880
    p = p * r + 1.0 / 40320
    p = p * r + 1.0 / 5040
    p = p * r + 1.0 / 720
    p = p * r + 1.0 / 120
    p = p * r + 1.0 / 24
    p = p * r + 1.0 / 6
    p = p * r + 0.5
    p = p * r + 1
    p = p * r + 1
    return scale2(p, Int(k))
}

private func scale2(_ v: Double, _ k: Int) -> Double {
    var out = v
    if k > 0 { for _ in 0..<k { out *= 2 } } else if k < 0 { for _ in 0..<(-k) { out *= 0.5 } }
    return out
}

func dlog(_ x: Double) -> Double {
    if !(x > 0) { return -.infinity }
    var m = x, e = 0.0
    while m < 1 { m *= 2; e -= 1 }
    while m >= 2 { m *= 0.5; e += 1 }
    if m > SQRT2 { m *= 0.5; e += 1 }
    let s = (m - 1) / (m + 1), s2 = s * s
    var p = 1.0 / 21
    p = p * s2 + 1.0 / 19
    p = p * s2 + 1.0 / 17
    p = p * s2 + 1.0 / 15
    p = p * s2 + 1.0 / 13
    p = p * s2 + 1.0 / 11
    p = p * s2 + 1.0 / 9
    p = p * s2 + 1.0 / 7
    p = p * s2 + 1.0 / 5
    p = p * s2 + 1.0 / 3
    p = p * s2 + 1
    return e * LN2 + 2 * s * p
}

func dpow(_ a: Double, _ b: Double) -> Double { a <= 0 ? 0 : dexp(b * dlog(a)) }

func dpowi(_ a: Double, _ n: Int) -> Double {
    var out = 1.0
    for _ in 0..<max(0, n) { out *= a }
    return out
}

private func atanSmall(_ z: Double) -> Double {
    let z2 = z * z
    var p = -1.0 / 23
    p = p * z2 + 1.0 / 21
    p = p * z2 - 1.0 / 19
    p = p * z2 + 1.0 / 17
    p = p * z2 - 1.0 / 15
    p = p * z2 + 1.0 / 13
    p = p * z2 - 1.0 / 11
    p = p * z2 + 1.0 / 9
    p = p * z2 - 1.0 / 7
    p = p * z2 + 1.0 / 5
    p = p * z2 - 1.0 / 3
    p = p * z2 + 1
    return z * p
}

func datan(_ z: Double) -> Double {
    if z < 0 { return -datan(-z) }
    if z > 1 { return PI_2 - datan(1 / z) }
    if z > TAN_PI_12 { return PI_6 + atanSmall((z * SQRT3 - 1) / (z + SQRT3)) }
    return atanSmall(z)
}

/// atan2 yalnızca x > 0 için.
func datan2pos(_ y: Double, _ x: Double) -> Double { datan(y / x) }
