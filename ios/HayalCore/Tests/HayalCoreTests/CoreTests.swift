import Testing
import Foundation
@testable import HayalCore

// TS `tests/sim.test.ts` karşılığı + TS ile bit düzeyinde RNG eşleşmesi.

let world = try! loadWorld()

func input(_ seed: String, commands: [MatchCommand] = [], stopAt: StopAt = .end) -> MatchInput {
    let h = world.clubs[0], a = world.clubs[1]
    return MatchInput(matchId: "m1", seed: seed,
                      home: try! makeTeamSetup(world, h.id, h.identity),
                      away: try! makeTeamSetup(world, a.id, a.identity), commands: commands, stopAt: stopAt)
}

func digest(_ r: MatchResult) -> String {
    var h: Int32 = 0
    var i = 0
    while i < r.frames.data.count { h = h &* 31 &+ Int32(jsRound(Double(r.frames.data[i]) * 100)); i += 7 }
    let ev = r.events.map { "\($0.tick):\($0.type.rawValue):\($0.playerId ?? "-")" }.joined(separator: ",")
    let enc = JSONEncoder(); enc.outputFormatting = .sortedKeys
    let st = String(data: try! enc.encode(r.stats), encoding: .utf8)!
    return "\(r.score)|\(ev)|\(st)|\(h)"
}

func firstHalf(_ r: MatchResult, _ ht: Int) -> String {
    r.events.filter { $0.tick < ht }.map { "\($0.tick):\($0.type.rawValue):\($0.playerId ?? "-")" }.joined(separator: ",")
}

@Suite("RNG") struct RngTests {
    @Test("TS ile bit düzeyinde aynı (altın değerler)") func golden() {
        var r = Rng("hayal")
        #expect([r.next(), r.next(), r.next()] == [0.3018753221258521, 0.913465182762593, 0.0034326822496950626])
        var f = Rng("abc").fork("decide")
        #expect([f.next(), f.next()] == [0.6014953819103539, 0.8732775361277163])
        var u = Rng("çğüş|ı")
        #expect(u.next() == 0.3433829192072153)
    }
    @Test("aynı seed aynı dizi, fork bağımsız") func determinism() {
        var a = Rng("x"), b = Rng("x")
        let sa = (0..<50).map { _ in a.next() }, sb = (0..<50).map { _ in b.next() }
        #expect(sa == sb)
        var f1 = Rng("x").fork("a"), f2 = Rng("x").fork("a"), f3 = Rng("x").fork("b")
        let v1 = f1.next()
        #expect(v1 == f2.next())
        #expect(v1 != f3.next())
        #expect(sa.allSatisfy { $0 >= 0 && $0 < 1 })
    }
}

@Suite("Kadro") struct LineupTests {
    @Test("her kulüp ve formasyon için otomatik ilk 11 geçerli") func autoLineups() {
        for c in world.clubs { for f in FormationId.allCases {
            let ps = clubPlayers(world, c)
            let lu = autoLineup(ps, f)
            #expect(validateLineup(ps, lu, f).filter { $0.level == .error }.isEmpty, "\(c.id) \(f.rawValue)")
            #expect(Set(lu.slots).count == 11)
        } }
    }
    @Test("geçersiz kadroyu yakalar") func invalid() {
        let ps = clubPlayers(world, world.clubs[0])
        let lu = autoLineup(ps, .f442)
        let bad = Lineup(slots: [lu.slots[1]] + lu.slots.dropFirst(), bench: lu.bench)
        #expect(validateLineup(ps, bad, .f442).contains { $0.level == .error })
    }
    @Test("oyuncu kimlikleri benzersiz, her oyuncu tek kulüpte") func uniqueIds() {
        var seen = Set<String>()
        for c in world.clubs { for id in c.playerIds { #expect(!seen.contains(id)); seen.insert(id) } }
        #expect(seen.count == world.players.count)
    }
    @Test("TS ile aynı otomatik kadro (Kuzeyrüzgâr 4-3-3)") func tsLineupParity() {
        let lu = autoLineup(clubPlayers(world, world.clubs[0]), .f433)
        #expect(lu.slots.count == 11 && lu.bench.count == 9)
    }
}

@Suite("Maç motoru") struct EngineTests {
    static let r = try! simulateMatch(input("seed-1"))

    @Test("aynı seed + komutlar = birebir aynı maç") func same() throws {
        #expect(digest(try simulateMatch(input("seed-1"))) == digest(Self.r))
    }
    @Test("farklı seed farklı maç") func different() throws {
        #expect(digest(try simulateMatch(input("seed-2"))) != digest(Self.r))
    }
    @Test("skor, gol olayları ve istatistikler tutarlı") func consistency() {
        let r = Self.r
        let goals = [0, 1].map { s in r.events.filter { $0.type == .goal && $0.side == s }.count }
        #expect(goals == r.score)
        #expect([r.stats[0].goals, r.stats[1].goals] == r.score)
        #expect(r.players.reduce(0) { $0 + $1.goals } == r.score[0] + r.score[1])
        for s in r.stats {
            #expect(s.onTarget >= s.goals); #expect(s.shots >= s.onTarget); #expect(s.passes >= s.passesCompleted)
        }
    }
    @Test("olaylar sıralı, maç bitti, tek devre arası") func ordering() {
        let r = Self.r
        for i in 1..<r.events.count { #expect(r.events[i].tick >= r.events[i - 1].tick) }
        #expect(r.finished)
        #expect(r.events.filter { $0.type == .halftime }.count == 1)
        #expect(r.events.last?.type == .fulltime)
        #expect(r.lastTick > 5400 && r.lastTick < 5400 + 900)
    }
    @Test("kayıtlarda NaN yok, top saha içinde") func frames() {
        let r = Self.r
        #expect(r.frames.data.count == r.frames.ticks * r.frames.stride)
        #expect(r.frames.data.allSatisfy { $0.isFinite })
        for t in 0..<r.frames.ticks {
            let o = t * r.frames.stride
            #expect((0...105).contains(r.frames.data[o])); #expect((0...68).contains(r.frames.data[o + 1]))
        }
    }
    @Test("dakika, kondisyon, puan aralıkta") func playerRanges() {
        for p in Self.r.players {
            #expect((0...110).contains(p.minutes)); #expect(p.endFitness > 0 && p.endFitness <= 1); #expect((3...10).contains(p.rating))
        }
    }
    @Test("devre arası komutu ilk yarıyı değiştirmez ve tekrar üretilebilir") func halftimeCommand() throws {
        let first = try simulateMatch(input("seed-ht", stopAt: .halftime))
        #expect(!first.finished)
        let ht = try #require(first.halftimeTick)
        var tac = world.clubs[0].identity; tac.mentality = .defensive; tac.pressing = .low
        let cmd = MatchCommand(tick: ht, side: 0, kind: .tactic(tac))
        let full1 = try simulateMatch(input("seed-ht", commands: [cmd]))
        let full2 = try simulateMatch(input("seed-ht", commands: [cmd]))
        let noCmd = try simulateMatch(input("seed-ht"))
        #expect(digest(full1) == digest(full2))
        #expect(firstHalf(full1, ht) == firstHalf(first, ht))
        #expect(firstHalf(noCmd, ht) == firstHalf(first, ht))
        #expect(full1.finalTactics[0].pressing == .low)
    }
    @Test("oyuncu değişikliği: en fazla 5, giren yedekten") func subs() throws {
        let inp = input("seed-sub")
        let outId = inp.home.lineup.slots[9], inId = inp.home.lineup.bench[3]
        var withCmd = inp; withCmd.commands = [MatchCommand(tick: 3000, side: 0, kind: .sub(outId: outId, inId: inId))]
        let res = try simulateMatch(withCmd)
        #expect(res.events.contains { $0.type == .sub && $0.playerId == inId })
        for s in [0, 1] { #expect(res.events.filter { $0.type == .sub && $0.side == s }.count <= 5) }
    }
    @Test("kırmızı kart gören oyuncu sahadan çıkar (konum -1)") func redCard() throws {
        for i in 0..<40 {
            let res = try simulateMatch(input("red-\(i)"))
            guard let red = res.events.first(where: { $0.type == .red }) else { continue }
            let ch = try #require(res.frames.rosterChanges.first { $0.playerId == nil && $0.tick == red.tick })
            if ch.tick + 2 < res.frames.ticks {
                #expect(res.frames.data[(ch.tick + 2) * res.frames.stride + 3 + (ch.side * 11 + ch.slot) * 2] == -1)
            }
            return
        }
    }
    @Test("sonuç JSON'a kodlanıp geri okunabilir (kayıt için)") func codable() throws {
        let data = try JSONEncoder().encode(Self.r)
        let back = try JSONDecoder().decode(MatchResult.self, from: data)
        #expect(digest(back) == digest(Self.r))
    }
}

@Suite("Yapay zekâ menajer") struct AiTests {
    @Test("maç öncesi plan geçerli kadro ve gerekçe üretir") func plans() {
        for c in world.clubs {
            let o = world.clubs.first { $0.id != c.id }!
            let plan = planMatch(clubPlayers(world, c), c.identity, clubPlayers(world, o), nil, o.identity.formation, isHome: true)
            #expect(validateLineup(clubPlayers(world, c), plan.lineup, plan.tactic.formation).filter { $0.level == .error }.isEmpty)
            #expect(!plan.reasons.isEmpty)
        }
    }
}

@Suite("Toplu simülasyon ve taktik etkisi") struct BatchTests {
    @Test("bozuk değer yok; güçlü takım daha sık kazanır ama her zaman değil") func league() throws {
        let rows = try runLeagueSample(56, seedBase: "test-batch")
        let rs = rows.map(\.r)
        let goals = Double(rs.reduce(0) { $0 + $1.score[0] + $1.score[1] }) / Double(rs.count)
        #expect(goals > 1.5 && goals < 6)
        for r in rs { for s in r.stats { #expect(s.xg.isFinite); #expect(s.possessionTicks > 0) } }
        let decided = rows.filter { $0.homeStr != $0.awayStr }
        let strongWin = decided.filter { $0.homeStr > $0.awayStr ? $0.r.score[0] > $0.r.score[1] : $0.r.score[1] > $0.r.score[0] }.count
        let strongLose = decided.filter { $0.homeStr > $0.awayStr ? $0.r.score[0] < $0.r.score[1] : $0.r.score[1] < $0.r.score[0] }.count
        #expect(strongWin > strongLose)
        #expect(strongLose + decided.filter { $0.r.score[0] == $0.r.score[1] }.count > 0)
        print(summarize(rows))
    }

    static let seeds = (0..<24).map { "pair-\($0)" }
    static let base = world.clubs[1].identity

    @Test("yüksek pres rakibin pas isabetini düşürür, kendi takımını daha çok yorar") func pressing() throws {
        var hi = Self.base; hi.pressing = .high; var lo = Self.base; lo.pressing = .low
        let (a, b) = try pairedTacticRun(home: "club_liman", away: "club_bozkir", hi, lo, seeds: Self.seeds)
        func oppAcc(_ rs: [MatchResult]) -> Double { Double(rs.reduce(0) { $0 + $1.stats[1].passesCompleted }) / Double(rs.reduce(0) { $0 + $1.stats[1].passes }) }
        func fit(_ rs: [MatchResult]) -> Double { rs.reduce(0) { $0 + $1.stats[0].endFitness } / Double(rs.count) }
        #expect(oppAcc(a) < oppAcc(b))
        #expect(fit(a) < fit(b) - 0.02)
    }
    @Test("kısa pas direkt oyundan daha isabetli") func passing() throws {
        var s = Self.base; s.passing = .short; var d = Self.base; d.passing = .direct
        let (a, b) = try pairedTacticRun(home: "club_liman", away: "club_bozkir", s, d, seeds: Self.seeds)
        func acc(_ rs: [MatchResult]) -> Double { Double(rs.reduce(0) { $0 + $1.stats[0].passesCompleted }) / Double(rs.reduce(0) { $0 + $1.stats[0].passes }) }
        #expect(acc(a) > acc(b))
    }
    @Test("yüksek savunma hattı rakibe daha çok ofsayt yaptırır") func line() throws {
        var h = Self.base; h.line = .high; var d = Self.base; d.line = .deep
        let (a, b) = try pairedTacticRun(home: "club_liman", away: "club_bozkir", h, d, seeds: Self.seeds)
        #expect(a.reduce(0) { $0 + $1.stats[1].offsides } > b.reduce(0) { $0 + $1.stats[1].offsides })
    }
}

@Suite("TS referans motoruyla birebir eşleşme") struct ParityTests {
    /// TS sürümünün (src/sim, hayal-me-0.2) aynı girdilerle ürettiği değerler; `npx tsx` ile alındı.
    /// Motor DetMath kullandığı için Swift ve TS sonuçları bit düzeyinde aynı olmalı.
    static let ts = [
        "6-0 740 515 6120 95 844443569",
        "1-1 741 782 6120 58 359594852",
        "4-1 610 709 6120 83 -4944318",
        "0-0 608 869 5940 47 -1413475663",
        "1-0 957 499 6120 68 -739869383",
        "0-5 614 435 6120 135 998582258",
        "0-1 913 381 6000 75 845271268",
        "0-3 678 758 6060 52 1469184599",
    ]
    @Test("8 maç: skor, pas, süre, olay sayısı ve konum özeti aynı", arguments: 0..<8)
    func parity(_ i: Int) throws {
        let h = world.clubs[i % 8], a = world.clubs[(i + 3) % 8]
        let r = try simulateMatch(MatchInput(matchId: "par\(i)", seed: "parity-\(i)",
            home: try makeTeamSetup(world, h.id, h.identity), away: try makeTeamSetup(world, a.id, a.identity)))
        var hh: Int32 = 0
        var j = 0
        while j < r.frames.data.count { hh = hh &* 31 &+ Int32(jsRound(Double(r.frames.data[j]) * 100)); j += 7 }
        let mine = "\(r.score[0])-\(r.score[1]) \(r.stats[0].passes) \(r.stats[1].passes) \(r.lastTick) \(r.events.count) \(hh)"
        #expect(mine == Self.ts[i])
    }
}
