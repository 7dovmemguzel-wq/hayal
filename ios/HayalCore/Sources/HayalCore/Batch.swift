import Foundation

/// Toplu simülasyon ve özet istatistik (testler ve kalibrasyon için).
public struct BatchRow: Sendable { public let home, away: String; public let homeStr, awayStr: Double; public let r: MatchResult }

/// Kulüp çiftleri arasında dönerek n maç oynatır (yapay zekâ taktikleri).
public func runLeagueSample(_ n: Int, seedBase: String) throws -> [BatchRow] {
    let world = try loadWorld()
    var rows: [BatchRow] = []
    let clubs = world.clubs
    var k = 0, i = 0
    while rows.count < n {
        outer: for a in clubs.indices { for b in clubs.indices {
            if rows.count >= n { break outer }
            if a == b { continue }
            let hc = clubs[a], ac = clubs[b]
            let hp = planMatch(clubPlayers(world, hc), hc.identity, clubPlayers(world, ac), nil, ac.identity.formation, isHome: true)
            let ap = planMatch(clubPlayers(world, ac), ac.identity, clubPlayers(world, hc), hp.lineup, hp.tactic.formation, isHome: false)
            let r = try simulateMatch(MatchInput(
                matchId: "b\(k)", seed: "\(seedBase)-\(i)-\(k)",
                home: try makeTeamSetup(world, hc.id, hp.tactic, lineup: hp.lineup),
                away: try makeTeamSetup(world, ac.id, ap.tactic, lineup: ap.lineup)))
            k += 1
            rows.append(BatchRow(home: hc.id, away: ac.id, homeStr: hc.reputation, awayStr: ac.reputation, r: r))
        } }
        i += 1
    }
    return rows
}

/// Aynı iki takım, aynı seed listesi; yalnızca ev sahibinin taktiği farklı.
public func pairedTacticRun(home: String, away: String, _ tacA: TacticPreset, _ tacB: TacticPreset, seeds: [String]) throws -> (a: [MatchResult], b: [MatchResult]) {
    let world = try loadWorld()
    guard let ac = world.clubs.first(where: { $0.id == away }) else { throw HayalError.unknownClub(away) }
    func run(_ tac: TacticPreset) throws -> [MatchResult] {
        try seeds.enumerated().map { i, s in
            try simulateMatch(MatchInput(matchId: "p\(i)", seed: s,
                home: try makeTeamSetup(world, home, tac, autoSubs: true, aiManager: false),
                away: try makeTeamSetup(world, away, ac.identity, autoSubs: true, aiManager: false)))
        }
    }
    return (try run(tacA), try run(tacB))
}

public struct LabSummary: Sendable {
    public var n = 0, points = 0, gf = 0, ga = 0
    public var xgF = 0.0, xgA = 0.0
    public var shotsF = 0, shotsA = 0, wins = 0, draws = 0, losses = 0
}

/// Taktik laboratuvarı: aynı kadrolar ve seed listesi; yalnızca `side` tarafın taktiği değişir.
public func tacticLab(home: TeamSetup, away: TeamSetup, side: Side, tactic: TacticPreset, n: Int, seedBase: String) throws -> LabSummary {
    var s = LabSummary(); s.n = n
    for i in 0..<n {
        var h = home, a = away
        if side == 0 { h.tactic = tactic } else { a.tactic = tactic }
        let r = try simulateMatch(MatchInput(matchId: "lab\(i)", seed: "\(seedBase)-\(i)", home: h, away: a))
        let o = other(side)
        s.gf += r.score[side]; s.ga += r.score[o]; s.xgF += r.stats[side].xg; s.xgA += r.stats[o].xg
        s.shotsF += r.stats[side].shots; s.shotsA += r.stats[o].shots
        if r.score[side] > r.score[o] { s.wins += 1; s.points += 3 } else if r.score[side] == r.score[o] { s.draws += 1; s.points += 1 } else { s.losses += 1 }
    }
    return s
}

private func mean(_ xs: [Double]) -> Double { xs.reduce(0, +) / Double(max(1, xs.count)) }

public func summarize(_ rows: [BatchRow]) -> String {
    let rs = rows.map(\.r)
    let goals = rs.map { Double($0.score[0] + $0.score[1]) }
    let hw = rs.filter { $0.score[0] > $0.score[1] }.count, d = rs.filter { $0.score[0] == $0.score[1] }.count
    func both(_ f: (TeamStats) -> Double) -> Double { mean(rs.flatMap { [f($0.stats[0]), f($0.stats[1])] }) }
    let strongerWins: [Double] = rows.filter { $0.homeStr != $0.awayStr }.map { row in
        let h = row.r.score[0], a = row.r.score[1]
        return row.homeStr > row.awayStr ? (h > a ? 1 : h == a ? 0.5 : 0) : (a > h ? 1 : a == h ? 0.5 : 0)
    }
    let n = Double(max(1, rs.count))
    let pens = mean(rs.map { Double($0.events.filter { $0.type == .penalty }.count) })
    let reds = mean(rs.map { Double($0.events.filter { $0.type == .red }.count) })
    return [
        "Maç: \(rs.count)",
        "Gol/maç: \(fmt(mean(goals), 2))",
        "Ev/beraberlik/deplasman: \(fmt(Double(hw) / n * 100, 0))% / \(fmt(Double(d) / n * 100, 0))% / \(fmt(Double(rs.count - hw - d) / n * 100, 0))%",
        "Güçlü takımın puan oranı: \(fmt(mean(strongerWins) * 100, 0))%",
        "Takım başına şut: \(fmt(both { Double($0.shots) }, 1))  isabet: \(fmt(both { Double($0.onTarget) }, 1))  xG: \(fmt(both { $0.xg }, 2))",
        "Pas: \(fmt(both { Double($0.passes) }, 0))  isabet %: \(fmt(both { Double($0.passesCompleted) / Double(max(1, $0.passes)) } * 100, 0))",
        "Top kapma: \(fmt(both { Double($0.tackles) }, 1))  rakip yarıda kazanım: \(fmt(both { Double($0.regainsOppHalf) }, 1))",
        "Faul: \(fmt(both { Double($0.fouls) }, 1))  sarı: \(fmt(both { Double($0.yellow) }, 2))  kırmızı/maç: \(fmt(reds, 2))  penaltı/maç: \(fmt(pens, 2))",
        "Korner: \(fmt(both { Double($0.corners) }, 1))  ofsayt: \(fmt(both { Double($0.offsides) }, 1))  koşu (km): \(fmt(both { $0.distance } / 1000, 1))  son kondisyon: \(fmt(both { $0.endFitness }, 2))",
    ].joined(separator: "\n")
}
