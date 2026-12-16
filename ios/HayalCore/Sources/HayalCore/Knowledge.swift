import Foundation

/// Oyuncunun bildikleri ≠ gerçek durum. Rakip nitelikleri bilgi düzeyine göre daralan aralık olarak gösterilir.
/// Aralık gerçek değeri her zaman içerir ama merkezi gerçek değer değildir (seed'li sapma).
public struct KnownRange: Hashable, Sendable { public let lo: Int; public let hi: Int }

public func attrRange(_ p: Player, _ key: AttrKey, knowledge: Double, seed: String) -> KnownRange {
    rangeAround(Int(p.attrs[key]), knowledge, "\(seed)|\(p.id)|\(key.rawValue)")
}

public func overallRange(_ p: Player, knowledge: Double, seed: String) -> KnownRange {
    rangeAround(Int(jsRound(overall(p))), knowledge, "\(seed)|\(p.id)|ovr")
}

private func rangeAround(_ truth: Int, _ knowledge: Double, _ seed: String) -> KnownRange {
    let width = Int(jsRound((1 - max(0, min(1, knowledge))) * 24))
    if width == 0 { return KnownRange(lo: truth, hi: truth) }
    var r = Rng(seed)
    let offset = Int(jsRound(r.range(0, Double(width))))
    let lo = max(1, truth - offset), hi = min(99, lo + width)
    return KnownRange(lo: lo, hi: max(hi, truth))
}
