import Foundation

/// Maç sonu açıklaması: yalnızca motorun ürettiği istatistik ve olaylardan çıkarım. Kesin nedensellik iddia etmez;
/// her gözlem kanıtını (sayılar) ve güven düzeyini taşır.
public struct MatchObservation: Hashable, Sendable {
    public enum Confidence: String, Sendable { case zayif = "zayıf", orta, guclu = "güçlü" }
    public enum Tone: String, Sendable { case good, bad, neutral }
    public let title: String
    public let evidence: String
    public let confidence: Confidence
    public let tone: Tone
}

private func pct(_ a: Double, _ b: Double) -> Int { b > 0 ? Int(jsRound(a / b * 100)) : 0 }

public func explainMatch(_ r: MatchResult, side: Side, startTactic: TacticPreset) -> [MatchObservation] {
    let me = r.stats[side], op = r.stats[other(side)]
    var obs: [MatchObservation] = []
    let gf = r.score[side], ga = r.score[other(side)]

    let xgDiff = me.xg - op.xg
    let resDiff = gf - ga
    let xgs = "\(fmt(me.xg, 2)) – \(fmt(op.xg, 2))"
    if abs(xgDiff) < 0.4 {
        obs.append(.init(title: "Fırsat kalitesi dengeliydi", evidence: "Gol beklentisi \(xgs). Skoru belirleyen büyük ölçüde bitiricilik ve kaleci performansı oldu.", confidence: .orta, tone: .neutral))
    } else if xgDiff > 0 && resDiff <= 0 {
        obs.append(.init(title: "Daha iyi pozisyonlara girdiniz ama skora yansımadı", evidence: "xG \(xgs), skor \(gf)-\(ga). Bu farkın büyük kısmı şans payı olabilir; aynı oyunla tekrar oynanırsa sonuç sıklıkla lehinize döner.", confidence: .orta, tone: .neutral))
    } else if xgDiff < 0 && resDiff >= 0 {
        obs.append(.init(title: "Sonuç, üretilen fırsatlardan daha iyi", evidence: "xG \(xgs), skor \(gf)-\(ga). Rakip daha net pozisyon buldu; bu taktik tekrarlandığında aynı sonucu beklemek iyimser olur.", confidence: .orta, tone: .bad))
    } else {
        obs.append(.init(title: xgDiff > 0 ? "Fırsat üstünlüğü sonuca yansıdı" : "Rakip daha kaliteli fırsatlar yarattı", evidence: "xG \(xgs); şut \(me.shots)-\(op.shots), ceza sahası içi şut \(me.shotsByZone.box)-\(op.shotsByZone.box).", confidence: abs(xgDiff) > 1 ? .guclu : .orta, tone: xgDiff > 0 ? .good : .bad))
    }

    if me.shots >= 6 {
        let outside = pct(Double(me.shotsByZone.outside), Double(me.shots))
        if outside >= 50 {
            obs.append(.init(title: "Şutların çoğu ceza sahası dışından", evidence: "\(me.shots) şutun %\(outside)'ı ceza sahası dışından; şut başına xG \(fmt(me.xg / Double(me.shots), 2)). Rakip bloğu kapalıydı ya da oyuncular erken şut seçti.", confidence: .orta, tone: .bad))
        }
    }

    let regainDiff = me.regainsOppHalf - op.regainsOppHalf
    let fitDiff = me.endFitness - op.endFitness
    let myFit = Int(jsRound(me.endFitness * 100)), opFit = Int(jsRound(op.endFitness * 100))
    if startTactic.pressing == .high {
        obs.append(.init(title: "Yüksek pres: \(regainDiff >= 0 ? "top kazandırdı" : "beklenen kazanımı getirmedi")", evidence: "Rakip yarıda top kazanımı \(me.regainsOppHalf) (rakip \(op.regainsOppHalf)). Bedeli: maç sonu ortalama kondisyon %\(myFit) (rakip %\(opFit)). \(Pressing.high.params.desc)", confidence: abs(regainDiff) > 8 ? .orta : .zayif, tone: regainDiff >= 0 ? .good : .bad))
    } else if startTactic.pressing == .low && Double(op.possessionTicks) > Double(me.possessionTicks) * 1.3 {
        obs.append(.init(title: "Düşük pres rakibe topu bıraktı", evidence: "Topa sahip olma %\(pct(Double(me.possessionTicks), Double(me.possessionTicks + op.possessionTicks))). Rakip \(op.passes) pas denedi (%\(pct(Double(op.passesCompleted), Double(op.passes))) isabet).", confidence: .orta, tone: .neutral))
    }
    if fitDiff < -0.07 {
        obs.append(.init(title: "Takım maçın sonunda belirgin şekilde yoruldu", evidence: "Sahadaki oyuncuların maç sonu ortalama kondisyonu %\(myFit) (rakip %\(opFit)). Yorgunluk hız ve ikili mücadeleleri, daha az ölçüde karar kalitesini düşürür.", confidence: .orta, tone: .bad))
    }

    if startTactic.line == .high {
        obs.append(.init(title: "Yüksek savunma hattı", evidence: "Rakip \(op.offsides) kez ofsayta düştü. Rakibin net fırsatları (xG ≥ 0.3): \(op.bigChances). \(LineHeight.high.params.desc)", confidence: .zayif, tone: op.bigChances >= 2 ? .bad : .good))
    } else if startTactic.line == .deep && op.shotsByZone.outside > op.shotsByZone.box {
        obs.append(.init(title: "Derin blok rakibi uzaktan şuta zorladı", evidence: "Rakibin \(op.shots) şutundan \(op.shotsByZone.outside)'i ceza sahası dışından.", confidence: .orta, tone: .good))
    }

    let comp = pct(Double(me.passesCompleted), Double(me.passes))
    obs.append(.init(title: "Pas oyunu (\(startTactic.passing.params.label))", evidence: "\(me.passes) pas, %\(comp) isabet, \(me.progressivePasses) ileri taşıyan pas. Kendi yarınızda \(op.regainsOppHalf) top kaybı.", confidence: .zayif, tone: comp >= 80 ? .good : comp < 70 ? .bad : .neutral))

    if me.red > 0 { obs.append(.init(title: "Kırmızı kart dengeyi değiştirdi", evidence: "\(me.red) oyuncu atıldı; eksik oynanan sürede rakip daha çok alan buldu.", confidence: .orta, tone: .bad)) }
    if op.red > 0 { obs.append(.init(title: "Rakip eksik kaldı", evidence: "Rakipten \(op.red) kırmızı kart.", confidence: .orta, tone: .good)) }

    let oppDecisions = r.decisions.filter { $0.side != side }
    if !oppDecisions.isEmpty {
        obs.append(.init(title: "Rakip teknik direktör müdahale etti", evidence: oppDecisions.map(\.text).joined(separator: " "), confidence: .guclu, tone: .neutral))
    }
    return obs
}

public let ANALYSIS_CAVEAT = "Tek bir maç kesin kanıt değildir. Bu gözlemler bu maçta olanları özetler; bir taktiğin gerçekten işe yarayıp yaramadığını görmek için \"Taktik laboratuvarı\" ile aynı koşullarda çok sayıda maç karşılaştırın."

public func tacticLabel(_ t: TacticPreset) -> [String] {
    [t.formation.rawValue, t.mentality.params.label, "Pres: \(t.pressing.params.label)", "Hat: \(t.line.params.label)", "Pas: \(t.passing.params.label)", "Genişlik: \(t.width.params.label)"]
}
