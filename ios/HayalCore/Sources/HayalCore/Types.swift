import Foundation

// Simülasyon çekirdeği veri modelleri. Arayüzden bağımsızdır. TS `src/sim/types.ts` karşılığı.

public enum Role: String, Codable, CaseIterable, Sendable { case GK, CB, FB, DM, CM, AM, W, ST }

public enum AttrKey: String, CaseIterable, Sendable {
    case pace, stamina, passing, vision, dribbling, finishing, tackling, positioning, heading, composure, workRate, aggression, goalkeeping
}

/// 1–100 ölçeğinde nitelikler.
public struct Attributes: Codable, Hashable, Sendable {
    public var pace, stamina, passing, vision, dribbling, finishing, tackling, positioning, heading, composure, workRate, aggression, goalkeeping: Double

    public subscript(_ k: AttrKey) -> Double {
        get {
            switch k {
            case .pace: pace
            case .stamina: stamina
            case .passing: passing
            case .vision: vision
            case .dribbling: dribbling
            case .finishing: finishing
            case .tackling: tackling
            case .positioning: positioning
            case .heading: heading
            case .composure: composure
            case .workRate: workRate
            case .aggression: aggression
            case .goalkeeping: goalkeeping
            }
        }
        set {
            switch k {
            case .pace: pace = newValue
            case .stamina: stamina = newValue
            case .passing: passing = newValue
            case .vision: vision = newValue
            case .dribbling: dribbling = newValue
            case .finishing: finishing = newValue
            case .tackling: tackling = newValue
            case .positioning: positioning = newValue
            case .heading: heading = newValue
            case .composure: composure = newValue
            case .workRate: workRate = newValue
            case .aggression: aggression = newValue
            case .goalkeeping: goalkeeping = newValue
            }
        }
    }
}

public struct Personality: Codable, Hashable, Sendable {
    public var ambition, temperament, professionalism, loyalty: Double
}

public enum Foot: String, Codable, Sendable { case L, R, B }

public struct Player: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var age: Int
    public var nationality: String
    public var role: Role
    public var altRoles: [Role]
    public var foot: Foot
    public var attrs: Attributes
    public var personality: Personality
    public var fitness: Double
    public var morale: Double
    public var shirt: Int
}

public struct ClubColors: Codable, Hashable, Sendable { public var primary, secondary, text: String }

public struct Club: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var short: String
    public var city: String
    public var colors: ClubColors
    public var reputation: Double
    public var identity: TacticPreset
    public var playerIds: [String]
}

public struct World: Codable, Sendable {
    public var version: Int
    public var clubs: [Club]
    public var players: [String: Player]
    public init(version: Int, clubs: [Club], players: [String: Player]) { self.version = version; self.clubs = clubs; self.players = players }
}

// ---------------- Taktik ----------------

public enum FormationId: String, Codable, CaseIterable, Sendable {
    case f442 = "4-4-2", f433 = "4-3-3", f4231 = "4-2-3-1", f352 = "3-5-2", f532 = "5-3-2"
}
public enum Mentality: String, Codable, CaseIterable, Sendable { case defensive, balanced, attacking }
public enum Pressing: String, Codable, CaseIterable, Sendable { case low, mid, high }
public enum LineHeight: String, Codable, CaseIterable, Sendable { case deep, normal, high }
public enum PassStyle: String, Codable, CaseIterable, Sendable { case short, mixed, direct }
public enum Width: String, Codable, CaseIterable, Sendable { case narrow, normal, wide }

public struct TacticPreset: Codable, Hashable, Sendable {
    public var formation: FormationId
    public var mentality: Mentality
    public var pressing: Pressing
    public var line: LineHeight
    public var passing: PassStyle
    public var width: Width
    public init(formation: FormationId, mentality: Mentality, pressing: Pressing, line: LineHeight, passing: PassStyle, width: Width) {
        self.formation = formation; self.mentality = mentality; self.pressing = pressing
        self.line = line; self.passing = passing; self.width = width
    }
}

/// Kadro: formasyon slotlarına yerleştirilmiş 11 oyuncu + yedekler.
public struct Lineup: Codable, Hashable, Sendable {
    public var slots: [String]
    public var bench: [String]
    public init(slots: [String], bench: [String]) { self.slots = slots; self.bench = bench }
}

public struct TeamSetup: Codable, Sendable {
    public var club: Club
    public var players: [Player]
    public var lineup: Lineup
    public var tactic: TacticPreset
    public var autoSubs: Bool
    public var aiManager: Bool
}

/// 0 = ev sahibi, 1 = deplasman
public typealias Side = Int
@inline(__always) func other(_ s: Side) -> Side { s == 0 ? 1 : 0 }

public enum MatchCommandKind: Codable, Hashable, Sendable {
    case tactic(TacticPreset)
    case sub(outId: String, inId: String)
}

public struct MatchCommand: Codable, Hashable, Sendable {
    public var tick: Int
    public var side: Side
    public var kind: MatchCommandKind
    public init(tick: Int, side: Side, kind: MatchCommandKind) { self.tick = tick; self.side = side; self.kind = kind }
}

public enum StopAt: String, Codable, Sendable { case halftime, end }

public struct MatchInput: Codable, Sendable {
    public var matchId: String
    public var seed: String
    public var home: TeamSetup
    public var away: TeamSetup
    public var commands: [MatchCommand]
    public var stopAt: StopAt
    public init(matchId: String, seed: String, home: TeamSetup, away: TeamSetup, commands: [MatchCommand] = [], stopAt: StopAt = .end) {
        self.matchId = matchId; self.seed = seed; self.home = home; self.away = away; self.commands = commands; self.stopAt = stopAt
    }
}

public enum MatchEventType: String, Codable, Sendable {
    case kickoff, goal, shot, save, miss, block, woodwork, foul, yellow, red, corner, offside, penalty
    case sub, tactic, halftime, fulltime, injury, chance
}

public struct MatchEvent: Codable, Hashable, Sendable {
    public var tick: Int
    public var half: Int
    public var minute: Int
    public var type: MatchEventType
    public var side: Side
    public var playerId: String?
    public var otherId: String?
    public var xg: Double?
    public var x: Double?
    public var y: Double?
    public var text: String
}

public struct ShotsByZone: Codable, Hashable, Sendable { public var box = 0, outside = 0 }

public struct TeamStats: Codable, Hashable, Sendable {
    public var goals = 0, shots = 0, onTarget = 0
    public var xg = 0.0
    public var possessionTicks = 0, possessions = 0, passes = 0, passesCompleted = 0, progressivePasses = 0
    public var tackles = 0, regainsOppHalf = 0, turnoversOwnHalf = 0, fouls = 0, yellow = 0, red = 0
    public var corners = 0, offsides = 0, bigChances = 0
    /// metre
    public var distance = 0.0
    /// maç sonu ortalama kondisyon (0–1), sahadaki oyuncular
    public var endFitness = 0.0
    /// dakika aralığına göre koşu: [0-30, 30-60, 60-90]
    public var distanceByThird: [Double] = [0, 0, 0]
    public var shotsByZone = ShotsByZone()
    /// topa sahipken topun saha üçte birlerinde geçirdiği süre
    public var territory: [Int] = [0, 0, 0]
}

public struct PlayerMatchStats: Codable, Hashable, Sendable {
    public var playerId: String
    public var side: Side
    public var minutes = 0, passes = 0, passesCompleted = 0, keyPasses = 0, shots = 0, goals = 0, assists = 0
    public var tackles = 0, interceptions = 0, fouls = 0, saves = 0
    public var xg = 0.0, distance = 0.0, endFitness = 1.0, rating = 6.0
    public var yellow = 0
    public var red = false
    public init(playerId: String, side: Side) { self.playerId = playerId; self.side = side }
}

public struct RosterChange: Codable, Hashable, Sendable {
    public var tick: Int
    public var side: Side
    public var slot: Int
    public var playerId: String?
}

/// 2D gösterim için kare kaydı: her saniye [topX, topY, sahip(0/1/-1), 22×(x,y), 22×kondisyon]. Sahadan çıkan: x=y=-1
public struct Frames: Codable, Sendable {
    public var ticks: Int
    public var stride: Int
    public var data: [Float]
    public var playerOrder: [[String]]
    public var rosterChanges: [RosterChange]
}

public struct Decision: Codable, Hashable, Sendable {
    public var tick: Int
    public var side: Side
    public var text: String
}

public struct MatchResult: Codable, Sendable {
    public var matchId: String
    public var seed: String
    public var engineVersion: String
    public var score: [Int]
    public var events: [MatchEvent]
    public var stats: [TeamStats]
    public var players: [PlayerMatchStats]
    public var frames: Frames
    public var finished: Bool
    public var lastTick: Int
    public var halftimeTick: Int?
    public var finalTactics: [TacticPreset]
    public var decisions: [Decision]
}
