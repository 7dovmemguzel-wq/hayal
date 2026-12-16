import Foundation

// Kadro ve takım kurulumu: dünya verisi, otomatik ilk 11, kadro doğrulama. TS `src/sim/setup.ts` karşılığı.

private let bundledWorld: Result<World, Error> = {
    guard let url = Bundle.module.url(forResource: "world", withExtension: "json") else {
        return .failure(HayalError.missingResource("world.json"))
    }
    return Result { try JSONDecoder().decode(World.self, from: Data(contentsOf: url)) }
}()

/// Paketle gelen kurgusal dünya. Değer tipi olduğu için her çağıran kendi kopyasını alır.
public func loadWorld() throws -> World { try bundledWorld.get() }

public func clubPlayers(_ world: World, _ club: Club) -> [Player] { club.playerIds.compactMap { world.players[$0] } }

/// Bir oyuncunun belirli slottaki beklenen değeri: genel güç × rol uyumu × kondisyon.
public func slotValue(_ p: Player, _ slotRole: Role) -> Double {
    overall(p) * roleFit(p.role, p.altRoles, slotRole) * (0.7 + 0.3 * p.fitness)
}

private func scarcity(_ r: Role) -> Int {
    switch r { case .GK: 0; case .ST: 1; case .CB: 2; case .FB: 3; case .DM: 4; case .W: 5; case .AM: 6; case .CM: 7 }
}

/// Açgözlü, sıralı en iyi 11: önce en kıt roller doldurulur. Deterministik (eşitlikte id sırası).
public func autoLineup(_ players: [Player], _ f: FormationId, benchSize: Int = 9) -> Lineup {
    let slots = formation(f)
    let order = Array(0..<slots.count).sorted { scarcity(slots[$0].role) < scarcity(slots[$1].role) || (scarcity(slots[$0].role) == scarcity(slots[$1].role) && $0 < $1) }
    var used = Set<String>()
    var result = [String](repeating: "", count: 11)
    let sortedPlayers = players.sorted { $0.id < $1.id }
    for i in order {
        var best: Player? = nil; var bv = -1.0
        for p in sortedPlayers where !used.contains(p.id) {
            let v = slotValue(p, slots[i].role)
            if v > bv { bv = v; best = p }
        }
        if let best { used.insert(best.id); result[i] = best.id }
    }
    let bench = sortedPlayers.filter { !used.contains($0.id) }
        .sorted { overall($0) != overall($1) ? overall($0) > overall($1) : $0.id < $1.id }
    let gk = bench.first { $0.role == .GK }
    let rest = bench.filter { $0.id != gk?.id }
    let benchIds = Array(((gk.map { [$0.id] } ?? []) + rest.map(\.id)).prefix(benchSize))
    return Lineup(slots: result, bench: benchIds)
}

public struct LineupIssue: Hashable, Sendable {
    public enum Level: String, Sendable { case error, warn }
    public let level: Level
    public let text: String
}

public func validateLineup(_ players: [Player], _ lineup: Lineup, _ f: FormationId) -> [LineupIssue] {
    var issues: [LineupIssue] = []
    let ids = Set(players.map(\.id))
    var byId: [String: Player] = [:]; for p in players { byId[p.id] = p }
    if lineup.slots.count != 11 || lineup.slots.contains(where: { $0.isEmpty }) { issues.append(.init(level: .error, text: "İlk 11 tam değil.")) }
    let all = (lineup.slots + lineup.bench).filter { !$0.isEmpty }
    if Set(all).count != all.count { issues.append(.init(level: .error, text: "Aynı oyuncu birden fazla yerde.")) }
    for id in all where !ids.contains(id) { issues.append(.init(level: .error, text: "Kulüpte olmayan oyuncu: \(id)")) }
    if lineup.bench.count > 9 { issues.append(.init(level: .error, text: "En fazla 9 yedek.")) }
    let slots = formation(f)
    for (i, id) in lineup.slots.enumerated() where i < slots.count {
        guard let p = byId[id] else { continue }
        let fit = roleFit(p.role, p.altRoles, slots[i].role)
        if slots[i].role == .GK && p.role != .GK { issues.append(.init(level: .error, text: "\(p.name) kaleci değil.")) }
        else if fit < 0.8 { issues.append(.init(level: .warn, text: "\(p.name) \(slots[i].label) rolünde verimsiz (%\(Int(jsRound(fit * 100))))." )) }
        if p.fitness < 0.7 { issues.append(.init(level: .warn, text: "\(p.name) yorgun (%\(Int(jsRound(p.fitness * 100))))." )) }
    }
    return issues
}

public func makeTeamSetup(_ world: World, _ clubId: String, _ tactic: TacticPreset, lineup: Lineup? = nil, autoSubs: Bool = true, aiManager: Bool = true) throws -> TeamSetup {
    guard let club = world.clubs.first(where: { $0.id == clubId }) else { throw HayalError.unknownClub(clubId) }
    let players = clubPlayers(world, club)
    return TeamSetup(club: club, players: players, lineup: lineup ?? autoLineup(players, tactic.formation), tactic: tactic, autoSubs: autoSubs, aiManager: aiManager)
}

public func teamStrength(_ players: [Player], _ lineup: Lineup, _ f: FormationId) -> Double {
    var byId: [String: Player] = [:]; for p in players { byId[p.id] = p }
    let slots = formation(f)
    var s = 0.0
    for (i, id) in lineup.slots.enumerated() { if let p = byId[id] { s += slotValue(p, slots[i].role) } }
    return s / 11
}
