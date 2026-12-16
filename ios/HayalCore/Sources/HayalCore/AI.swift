import Foundation

/// Rakip teknik direktör: maç öncesi kadro + taktik. Kulüp kimliğinden başlar, açıklanabilir uyarlamalar yapar.
public struct AiPlan: Sendable { public let tactic: TacticPreset; public let lineup: Lineup; public let reasons: [String] }

private func avg(_ players: [Player], _ ids: ArraySlice<String>, _ k: AttrKey) -> Double {
    var m: [String: Player] = [:]; for p in players { m[p.id] = p }
    let v = ids.map { m[$0]?.attrs[k] ?? 50 }
    return v.reduce(0, +) / Double(max(1, v.count))
}

public func planMatch(_ ownPlayers: [Player], _ identity: TacticPreset, _ oppPlayers: [Player], _ oppLineup: Lineup?, _ oppFormation: FormationId, isHome: Bool) -> AiPlan {
    var tactic = identity
    var reasons = ["Kulübün oyun kimliği: \(identity.formation.rawValue)."]
    let lineup = autoLineup(ownPlayers, tactic.formation)
    let own = teamStrength(ownPlayers, lineup, tactic.formation)
    let oLineup = oppLineup ?? autoLineup(oppPlayers, oppFormation)
    let opp = teamStrength(oppPlayers, oLineup, oppFormation)
    let gap = own - opp + (isHome ? 1.5 : -1.5)

    if gap < -4 {
        if tactic.mentality != .defensive { tactic.mentality = tactic.mentality == .attacking ? .balanced : .defensive }
        if tactic.line == .high { tactic.line = .normal }
        reasons.append("Rakip belirgin şekilde güçlü (fark \(fmt(gap, 1))) → daha temkinli yaklaşım.")
    } else if gap > 4 {
        tactic.mentality = tactic.mentality == .defensive ? .balanced : .attacking
        reasons.append("Kağıt üstünde üstünüz (fark +\(fmt(gap, 1))) → oyunu rakip yarıda oynamaya çalış.")
    }
    let oppPace = avg(oppPlayers, oLineup.slots.suffix(3), .pace)
    let ownDefPace = avg(ownPlayers, lineup.slots[1..<5], .pace)
    if tactic.line == .high && oppPace - ownDefPace > 6 {
        tactic.line = .normal
        reasons.append("Rakip hücum hattı savunmamızdan hızlı (\(fmt(oppPace, 0)) / \(fmt(ownDefPace, 0))) → savunma hattı geri çekildi.")
    }
    let oppMidPass = avg(oppPlayers, oLineup.slots[5..<8], .passing)
    if oppMidPass < 52 && tactic.pressing != .high && gap > -4 {
        tactic.pressing = .high
        reasons.append("Rakip orta sahanın pas kalitesi düşük (\(fmt(oppMidPass, 0))) → yüksek pres.")
    }
    return AiPlan(tactic: tactic, lineup: autoLineup(ownPlayers, tactic.formation), reasons: reasons)
}
