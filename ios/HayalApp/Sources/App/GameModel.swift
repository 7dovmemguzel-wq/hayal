import SwiftUI
import HayalCore

/// Lig başlangıç modları (üçü de oyunda seçilebilir).
enum LeagueMode: String, CaseIterable, Identifiable {
    case build, existing, climb
    var id: String { rawValue }
    var title: String {
        switch self {
        case .build: "Ligini kendin kur"
        case .existing: "Hazır ligde kulüp seç"
        case .climb: "Kendi kulübünle alttan başla"
        }
    }
    var subtitle: String {
        switch self {
        case .build: "Kulüp sayısını, adları ve kuralları sen belirle."
        case .existing: "Kurgusal 8 kulüplü ligde bir takımı devral."
        case .climb: "Kulübünü kur, alt ligden zirveye tırman."
        }
    }
    var icon: String {
        switch self { case .build: "hammer.fill"; case .existing: "sportscourt.fill"; case .climb: "arrow.up.forward.circle.fill" }
    }
    /// Bu sürümde oynanabilir mi? (Dürüst etiket: diğerleri sonraki adım.)
    var available: Bool { self == .existing }
}

enum Route: Hashable { case clubPick(LeagueMode), prep, match, result }

@MainActor
final class GameModel: ObservableObject {
    let world: World
    @Published var path: [Route] = []
    @Published var clubId: String?
    @Published var opponentId: String?
    @Published var tactic: TacticPreset = DEFAULT_TACTIC
    @Published var lineup: Lineup?
    @Published var match: MatchSession?
    @Published var loadError: String?

    init() {
        do { world = try loadWorld() } catch {
            world = World(version: 0, clubs: [], players: [:])
            loadError = "Dünya verisi okunamadı: \(error)"
        }
    }

    var club: Club? { world.clubs.first { $0.id == clubId } }
    var opponent: Club? { world.clubs.first { $0.id == opponentId } }
    func players(_ c: Club) -> [Player] { clubPlayers(world, c) }

    func pick(club c: Club) {
        clubId = c.id
        tactic = c.identity
        lineup = autoLineup(players(c), c.identity.formation)
        // İlk rakip: listede bir sonraki kulüp (lig fikstürü gelene kadar).
        let idx = world.clubs.firstIndex { $0.id == c.id } ?? 0
        opponentId = world.clubs[(idx + 1) % world.clubs.count].id
        path.append(.prep)
    }

    func setFormation(_ f: FormationId) {
        guard let c = club else { return }
        tactic.formation = f
        lineup = autoLineup(players(c), f)
    }

    func startMatch() {
        guard let c = club, let o = opponent, let lu = lineup else { return }
        let oppPlan = planMatch(players(o), o.identity, players(c), lu, tactic.formation, isHome: false)
        do {
            let home = try makeTeamSetup(world, c.id, tactic, lineup: lu, autoSubs: true, aiManager: false)
            let away = try makeTeamSetup(world, o.id, oppPlan.tactic, lineup: oppPlan.lineup)
            let seed = "hayal-\(c.id)-\(o.id)-\(Int(Date().timeIntervalSince1970))"
            match = MatchSession(home: home, away: away, seed: seed, oppReasons: oppPlan.reasons)
            path.append(.match)
        } catch {
            loadError = "Maç kurulamadı: \(error)"
        }
    }
}

/// Bir maçın oynatma oturumu. Motor önce ilk yarıyı hesaplar; devre arasında verilen komutlarla
/// maç aynı seed'den yeniden hesaplanır (ilk yarı birebir aynı kalır — HayalCore testleri bunu doğrular).
@MainActor
final class MatchSession: ObservableObject {
    let home: TeamSetup, away: TeamSetup, seed: String
    let oppReasons: [String]
    @Published private(set) var result: MatchResult?
    @Published var commands: [MatchCommand] = []
    @Published var tick = 0
    @Published var computing = false
    @Published var phase: Phase = .firstHalf
    enum Phase { case firstHalf, halftime, secondHalf, finished }

    init(home: TeamSetup, away: TeamSetup, seed: String, oppReasons: [String]) {
        self.home = home; self.away = away; self.seed = seed; self.oppReasons = oppReasons
    }

    var input: MatchInput { MatchInput(matchId: "m-\(seed)", seed: seed, home: home, away: away, commands: commands, stopAt: phase == .firstHalf ? .halftime : .end) }

    func compute() async {
        computing = true
        let inp = input
        let r = await Task.detached(priority: .userInitiated) { try? simulateMatch(inp) }.value
        result = r
        computing = false
    }

    var score: (Int, Int) {
        guard let r = result else { return (0, 0) }
        var h = 0, a = 0
        for e in r.events where e.type == .goal && e.tick <= tick { if e.side == 0 { h += 1 } else { a += 1 } }
        return (h, a)
    }

    var minute: Int {
        if let ht = result?.halftimeTick, tick >= ht { return 46 + (tick - ht) / 60 }
        return tick / 60 + 1
    }

    var visibleEvents: [MatchEvent] {
        guard let r = result else { return [] }
        return r.events.filter { $0.tick <= tick && [.goal, .yellow, .red, .sub, .penalty, .save, .woodwork, .halftime, .fulltime, .tactic].contains($0.type) }
    }

    /// Devre arası taktik değişikliği.
    func changeTactic(_ t: TacticPreset) {
        guard let ht = result?.halftimeTick else { return }
        commands.removeAll { if case .tactic = $0.kind { return $0.tick == ht } else { return false } }
        commands.append(MatchCommand(tick: ht, side: 0, kind: .tactic(t)))
    }

    func continueSecondHalf() async {
        phase = .secondHalf
        await compute()
    }
}
