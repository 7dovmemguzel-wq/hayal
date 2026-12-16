import Foundation

/// Formasyon slotu. depth: 0 = kendi kale çizgisi, 1 = rakip kale çizgisi. lat: 0 = takımın solu, 1 = sağı.
public struct Slot: Sendable, Hashable {
    public let role: Role, depth: Double, lat: Double, label: String
    init(_ role: Role, _ depth: Double, _ lat: Double, _ label: String) { self.role = role; self.depth = depth; self.lat = lat; self.label = label }
}

public let FORMATIONS: [FormationId: [Slot]] = [
    .f442: [
        Slot(.GK, 0.03, 0.5, "KL"), Slot(.FB, 0.22, 0.1, "SLB"), Slot(.CB, 0.2, 0.37, "STP"), Slot(.CB, 0.2, 0.63, "STP"),
        Slot(.FB, 0.22, 0.9, "SĞB"), Slot(.W, 0.45, 0.1, "SLK"), Slot(.CM, 0.42, 0.38, "MO"), Slot(.CM, 0.42, 0.62, "MO"),
        Slot(.W, 0.45, 0.9, "SĞK"), Slot(.ST, 0.62, 0.4, "FV"), Slot(.ST, 0.62, 0.6, "FV"),
    ],
    .f433: [
        Slot(.GK, 0.03, 0.5, "KL"), Slot(.FB, 0.22, 0.1, "SLB"), Slot(.CB, 0.2, 0.37, "STP"), Slot(.CB, 0.2, 0.63, "STP"),
        Slot(.FB, 0.22, 0.9, "SĞB"), Slot(.DM, 0.34, 0.5, "DOS"), Slot(.CM, 0.45, 0.32, "MO"), Slot(.CM, 0.45, 0.68, "MO"),
        Slot(.W, 0.64, 0.12, "SLA"), Slot(.ST, 0.68, 0.5, "FV"), Slot(.W, 0.64, 0.88, "SĞA"),
    ],
    .f4231: [
        Slot(.GK, 0.03, 0.5, "KL"), Slot(.FB, 0.22, 0.1, "SLB"), Slot(.CB, 0.2, 0.37, "STP"), Slot(.CB, 0.2, 0.63, "STP"),
        Slot(.FB, 0.22, 0.9, "SĞB"), Slot(.DM, 0.35, 0.4, "DOS"), Slot(.DM, 0.35, 0.6, "DOS"), Slot(.W, 0.55, 0.13, "SLK"),
        Slot(.AM, 0.55, 0.5, "OOS"), Slot(.W, 0.55, 0.87, "SĞK"), Slot(.ST, 0.68, 0.5, "FV"),
    ],
    .f352: [
        Slot(.GK, 0.03, 0.5, "KL"), Slot(.CB, 0.2, 0.28, "STP"), Slot(.CB, 0.18, 0.5, "STP"), Slot(.CB, 0.2, 0.72, "STP"),
        Slot(.FB, 0.38, 0.06, "SLKB"), Slot(.DM, 0.36, 0.5, "DOS"), Slot(.CM, 0.45, 0.32, "MO"), Slot(.CM, 0.45, 0.68, "MO"),
        Slot(.FB, 0.38, 0.94, "SĞKB"), Slot(.ST, 0.64, 0.4, "FV"), Slot(.ST, 0.64, 0.6, "FV"),
    ],
    .f532: [
        Slot(.GK, 0.03, 0.5, "KL"), Slot(.FB, 0.24, 0.06, "SLKB"), Slot(.CB, 0.19, 0.3, "STP"), Slot(.CB, 0.17, 0.5, "STP"),
        Slot(.CB, 0.19, 0.7, "STP"), Slot(.FB, 0.24, 0.94, "SĞKB"), Slot(.CM, 0.4, 0.3, "MO"), Slot(.DM, 0.36, 0.5, "DOS"),
        Slot(.CM, 0.4, 0.7, "MO"), Slot(.ST, 0.6, 0.4, "FV"), Slot(.ST, 0.6, 0.6, "FV"),
    ],
]

@inline(__always) func formation(_ f: FormationId) -> [Slot] { FORMATIONS[f]! }

// Taktik talimatlarının motor parametrelerine AÇIK eşlemesi. Motorun ve arayüz açıklamalarının tek kaynağı.

public struct MentalityParams: Sendable { public let push, risk, shootRange: Double; public let label, desc: String }
public struct PressingParams: Sendable { public let triggerDepth, radius: Double; public let pressers: Int; public let fatigue, intensity: Double; public let label, desc: String }
public struct LineParams: Sendable { public let depth, offsideTrap: Double; public let label, desc: String }
public struct PassingParams: Sendable { public let prefLen, longPenalty: Double; public let cooldown: Int; public let label, desc: String }
public struct WidthParams: Sendable { public let scale, cross: Double; public let label, desc: String }

extension Mentality {
    public var params: MentalityParams {
        switch self {
        case .defensive: MentalityParams(push: -0.05, risk: -0.15, shootRange: 22, label: "Temkinli", desc: "Takım daha geride durur, riskli ileri paslardan kaçınır, uzaktan şut azdır. Kontraya karşı daha güvenli, ama hücumda daha az oyuncu olur.")
        case .balanced: MentalityParams(push: 0, risk: 0, shootRange: 25, label: "Dengeli", desc: "Varsayılan yerleşim ve risk.")
        case .attacking: MentalityParams(push: 0.06, risk: 0.15, shootRange: 28, label: "Hücumcu", desc: "Bloklar ileri çıkar, ileri pas ve şut daha sık denenir. Top kayıplarında arkada daha fazla boşluk kalır.")
        }
    }
}
extension Pressing {
    public var params: PressingParams {
        switch self {
        case .low: PressingParams(triggerDepth: 0.38, radius: 7, pressers: 1, fatigue: 0.85, intensity: 0.8, label: "Düşük", desc: "Yalnızca kendi yarı alanında, topa en yakın oyuncu baskı yapar. Yorgunluk az, rakip rahat pas yapar.")
        case .mid: PressingParams(triggerDepth: 0.6, radius: 11, pressers: 2, fatigue: 1.0, intensity: 1.0, label: "Orta", desc: "Orta sahadan itibaren iki oyuncu baskı yapar.")
        case .high: PressingParams(triggerDepth: 1.0, radius: 15, pressers: 3, fatigue: 1.28, intensity: 1.25, label: "Yüksek", desc: "Sahanın her yerinde üç oyuncu baskıya çıkar. Rakip yarıda top kazanma şansı artar; oyuncular belirgin biçimde daha hızlı yorulur ve faul riski artar.")
        }
    }
}
extension LineHeight {
    public var params: LineParams {
        switch self {
        case .deep: LineParams(depth: 0.13, offsideTrap: 0.0, label: "Derin", desc: "Savunma kaleye yakın. Arkaya atılan toplara karşı güvenli, ama rakibe orta sahada alan kalır.")
        case .normal: LineParams(depth: 0.2, offsideTrap: 0.25, label: "Normal", desc: "Varsayılan savunma hattı.")
        case .high: LineParams(depth: 0.3, offsideTrap: 0.55, label: "Yüksek", desc: "Savunma önde, blok kısa. Ofsayt sık yakalanır ama hızlı forvetler arkaya koşarsa büyük fırsat doğar.")
        }
    }
}
extension PassStyle {
    public var params: PassingParams {
        switch self {
        case .short: PassingParams(prefLen: 16, longPenalty: 0.5, cooldown: 2, label: "Kısa", desc: "Kısa ve güvenli pas. Topa sahip olma artar, ilerleme yavaşlar.")
        case .mixed: PassingParams(prefLen: 24, longPenalty: 0.25, cooldown: 2, label: "Karışık", desc: "Varsayılan pas mesafesi.")
        case .direct: PassingParams(prefLen: 36, longPenalty: 0.0, cooldown: 1, label: "Direkt", desc: "Uzun ve hızlı ileri paslar. Ceza sahasına daha çabuk ulaşılır ama top daha sık kaybedilir.")
        }
    }
}
extension Width {
    public var params: WidthParams {
        switch self {
        case .narrow: WidthParams(scale: 0.72, cross: 0.6, label: "Dar", desc: "Oyuncular merkezde toplanır; merkez kalabalık, kanatlar boş kalır, orta az yapılır.")
        case .normal: WidthParams(scale: 0.9, cross: 1.0, label: "Normal", desc: "Varsayılan genişlik.")
        case .wide: WidthParams(scale: 1.05, cross: 1.5, label: "Geniş", desc: "Kanatlar kullanılır, rakip savunma açılır, orta daha sık yapılır.")
        }
    }
}

public let DEFAULT_TACTIC = TacticPreset(formation: .f442, mentality: .balanced, pressing: .mid, line: .normal, passing: .mixed, width: .normal)

private func roleNeighbours(_ r: Role) -> [Role] {
    switch r {
    case .GK: []
    case .CB: [.DM, .FB]
    case .FB: [.CB, .W]
    case .DM: [.CM, .CB]
    case .CM: [.DM, .AM]
    case .AM: [.CM, .W, .ST]
    case .W: [.AM, .FB, .ST]
    case .ST: [.AM, .W]
    }
}

/// Rol uygunluğu: oyuncu bu slotta ne kadar verimli.
public func roleFit(_ natural: Role, _ alt: [Role], _ slot: Role) -> Double {
    if natural == slot { return 1 }
    if alt.contains(slot) { return 0.94 }
    if natural == .GK || slot == .GK { return 0.3 }
    if roleNeighbours(natural).contains(slot) { return 0.85 }
    return 0.7
}

public func describeTactic(_ t: TacticPreset) -> String {
    "\(t.formation.rawValue) · \(t.mentality.params.label) · Pres \(t.pressing.params.label) · Hat \(t.line.params.label) · Pas \(t.passing.params.label) · Genişlik \(t.width.params.label)"
}
