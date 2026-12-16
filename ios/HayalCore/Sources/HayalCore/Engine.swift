import Foundation

// Hayal maç motoru — TS `src/sim/engine.ts` (hayal-me-0.2) satır satır karşılığı.
// Saniye adımlı, konum tabanlı, olay üreten basit motor. Skor sonradan uydurulmaz;
// 2D gösterim motorun kaydettiği gerçek konumlardan beslenir.
//
// BİLİNEN SINIRLAR (bilerek basit): taç/aut yalnızca dışarı çıkan paslarda; sakatlık yok;
// devre arasında taraf değiştirme yok; oyuncu zekâsı tek adımlı; hava topları soyut düello;
// ofsayt yalnızca ara paslarında.
//
// Belirlenimcilik: platform libm'i (exp/pow/atan2/hypot) yerine DetMath kullanılır; böylece aynı
// girdi iPhone'da, Linux sunucuda ve TS referansında birebir aynı maçı üretir (ParityTests).

public let ENGINE_VERSION = "hayal-me-0.2"
/// Kare düzeni: [topX, topY, sahip, 22×(x,y), 22×kondisyon]
public let FRAME_STRIDE = 3 + 44 + 22
public let PITCH_L = 105.0
public let PITCH_W = 68.0
let HALF = 2700
let GOAL_HALF_W = 3.66
let BOX_X = 16.5
let BOX_Y0 = 13.85, BOX_Y1 = 54.15

final class OnPitch {
    let p: Player
    let slot: Int
    var x: Double, y: Double
    var fitness: Double
    var fit: Double
    var yellow = 0
    var sentOff = false
    var st: PlayerMatchStats
    let enteredTick: Int
    var subbedOff = false
    init(p: Player, slot: Int, x: Double, y: Double, fit: Double, side: Side, enteredTick: Int) {
        self.p = p; self.slot = slot; self.x = x; self.y = y; self.fitness = p.fitness; self.fit = fit
        self.st = PlayerMatchStats(playerId: p.id, side: side); self.enteredTick = enteredTick
    }
}

final class TeamState {
    let side: Side
    let setup: TeamSetup
    var tactic: TacticPreset
    var slots: [OnPitch?] = []
    var bench: [Player]
    var subsUsed = 0
    var stats = TeamStats()
    var all: [OnPitch] = []
    init(side: Side, setup: TeamSetup, bench: [Player]) { self.side = side; self.setup = setup; self.tactic = setup.tactic; self.bench = bench }
    func role(_ o: OnPitch) -> Role { formation(tactic.formation)[o.slot].role }
}

enum Restart { case kickoff, goalkick, throwin, freekick, corner, penalty
    var pause: Int {
        switch self { case .kickoff: 50; case .goalkick: 22; case .throwin: 12; case .freekick: 24; case .corner: 30; case .penalty: 45 }
    }
}

struct RestartState { var type: Restart; var side: Side; var at: Int; var x: Double; var y: Double }

enum TransitOutcome { case complete, intercept, out, offside }
enum TransitKind { case pass, through, cross, clear }

struct Transit {
    var fromX, fromY, toX, toY: Double
    var start, end: Int
    var side: Side
    var passer: OnPitch
    var outcome: TransitOutcome
    var receiver: OnPitch?
    var kind: TransitKind
    var progressive: Bool
}

struct PassEval { var p: Double; var interceptor: OnPitch?; var laneMin: Double }

/// Takım açısından ilerleme: 0 = kendi kale çizgisi, 1 = rakip kale çizgisi.
public func progOf(_ side: Side, _ x: Double) -> Double { side == 0 ? x / PITCH_L : (PITCH_L - x) / PITCH_L }
func toWorld(_ side: Side, _ depth: Double, _ lat: Double) -> (Double, Double) {
    side == 0 ? (depth * PITCH_L, lat * PITCH_W) : ((1 - depth) * PITCH_L, (1 - lat) * PITCH_W)
}
func goalX(_ attacking: Side) -> Double { attacking == 0 ? PITCH_L : 0 }

public final class MatchSim {
    public let input: MatchInput
    private var rngDecide: Rng, rngDuel: Rng, rngShot: Rng, rngSet: Rng, rngMisc: Rng
    var teams: [TeamState] = []
    public private(set) var tick = 0
    public private(set) var half = 1
    var h1End = HALF + 120
    var h2End = 0
    private var stoppageEvents = 0.0
    var ballX = PITCH_L / 2, ballY = PITCH_W / 2
    var owner: OnPitch?
    var ownerSide: Side = 0
    var lastTouchSide: Side = 0
    var transit: Transit?
    var restart: RestartState?
    var cooldown = 0
    /// top alındıktan sonra kısa süre ikili mücadele başlatılmaz (ilk kontrol)
    var protect = 0
    var lastPasser: OnPitch?
    public private(set) var events: [MatchEvent] = []
    public private(set) var decisions: [Decision] = []
    private var commands: [MatchCommand]
    private var frameBuf: [Float] = []
    private var rosterChanges: [RosterChange] = []
    private var initialOrder: [[String]] = []
    public private(set) var finished = false
    public private(set) var halftimeTick: Int?
    public private(set) var justHalftime = false
    private var aiFlags = Set<String>()

    public init(_ input: MatchInput) throws {
        self.input = input
        let root = Rng("\(input.seed)|\(input.matchId)")
        rngDecide = root.fork("decide")
        rngDuel = root.fork("duel")
        rngShot = root.fork("shot")
        rngSet = root.fork("set")
        rngMisc = root.fork("misc")
        commands = input.commands.enumerated().sorted { $0.element.tick != $1.element.tick ? $0.element.tick < $1.element.tick : $0.offset < $1.offset }.map(\.element)
        teams = [try makeTeam(0, input.home), try makeTeam(1, input.away)]
        initialOrder = teams.map { $0.slots.map { $0!.p.id } }
        kickoffReset(0)
        event(.kickoff, 0, nil, "Maç başladı.")
    }

    private func makeTeam(_ side: Side, _ setup: TeamSetup) throws -> TeamState {
        var byId: [String: Player] = [:]
        for p in setup.players { byId[p.id] = p }
        let form = formation(setup.tactic.formation)
        let t = TeamState(side: side, setup: setup, bench: setup.lineup.bench.compactMap { byId[$0] })
        for (i, id) in setup.lineup.slots.enumerated() {
            guard let p = byId[id] else { throw HayalError.invalidLineup("Kadroda olmayan oyuncu: \(id)") }
            let slot = form[i]
            let (x, y) = toWorld(side, slot.depth, slot.lat)
            let op = OnPitch(p: p, slot: i, x: x, y: y, fit: roleFit(p.role, p.altRoles, slot.role), side: side, enteredTick: 0)
            t.slots.append(op); t.all.append(op)
        }
        return t
    }

    // ------------------------------------------------------------------ yardımcılar

    private func onPitch(_ side: Side) -> [OnPitch] {
        var r: [OnPitch] = []
        for s in teams[side].slots { if let s, !s.sentOff { r.append(s) } }
        return r
    }

    public func clockSeconds(_ t: Int? = nil) -> Int {
        let tk = t ?? tick
        return tk < h1End || half == 1 ? tk : HALF + (tk - h1End)
    }
    public func minute(_ t: Int? = nil) -> Int { clockSeconds(t) / 60 + 1 }

    private func event(_ type: MatchEventType, _ side: Side, _ pl: OnPitch?, _ text: String,
                       otherId: String? = nil, xg: Double? = nil, x: Double? = nil, y: Double? = nil) {
        events.append(MatchEvent(tick: tick, half: half, minute: minute(), type: type, side: side, playerId: pl?.p.id,
                                 otherId: otherId, xg: xg, x: x, y: y, text: text))
    }

    private func attr(_ o: OnPitch, _ k: AttrKey) -> Double {
        let base = o.p.attrs[k]
        let physical = k == .pace || k == .stamina || k == .tackling || k == .dribbling
        let fatigueF = physical ? 0.65 + 0.35 * o.fitness : 0.85 + 0.15 * o.fitness
        let fitF = k == .goalkeeping ? 1 : 0.75 + 0.25 * o.fit
        let moraleF = 0.95 + 0.1 * o.p.morale
        return base * fatigueF * fitF * moraleF
    }

    private func homeBoost(_ side: Side) -> Double { side == 0 ? 1.03 : 1 }

    private func offsideLineProg(_ attacking: Side) -> Double {
        let def = onPitch(other(attacking)).map { progOf(other(attacking), $0.x) }.sorted()
        let second = def.count > 1 ? def[1] : (def.first ?? 0)
        return 1 - second
    }

    private func pressureOn(_ side: Side, _ x: Double, _ y: Double) -> Double {
        var pr = 0.0
        for o in onPitch(other(side)) {
            let d = dist(o.x, o.y, x, y)
            if d < 6 { pr += ((6 - d) / 6) * (0.6 + 0.4 * attr(o, .tackling) / 100) }
        }
        return min(1.5, pr)
    }

    private func threat(_ side: Side, _ x: Double, _ y: Double) -> Double {
        let gx = goalX(side)
        let d = dist(x, y, gx, PITCH_W / 2)
        let central = 1 - min(1, abs(y - PITCH_W / 2) / 34) * 0.5
        return 0.33 * dexp(-d / 14) * central + 0.004 * progOf(side, x)
    }

    func shotXg(_ shooter: OnPitch, _ side: Side) -> Double {
        let gx = goalX(side)
        let d = dist(shooter.x, shooter.y, gx, PITCH_W / 2)
        let a1 = datan2pos(PITCH_W / 2 - GOAL_HALF_W - shooter.y, abs(gx - shooter.x) + 1e-6)
        let a2 = datan2pos(PITCH_W / 2 + GOAL_HALF_W - shooter.y, abs(gx - shooter.x) + 1e-6)
        let angle = abs(a2 - a1)
        let angleF = dpow(min(1, angle / 0.6), 0.85)
        let pressure = pressureOn(side, shooter.x, shooter.y)
        let cone = coneBlockers(side, shooter.x, shooter.y)
        let skill = (0.7 + 0.6 * attr(shooter, .finishing) / 100) * (0.9 + 0.2 * attr(shooter, .composure) / 100)
        return clamp(0.48 * dexp(-0.13 * d) * angleF * (1 - 0.35 * min(1, pressure)) * dpowi(0.72, cone) * skill, 0.005, 0.85)
    }

    func coneBlockers(_ side: Side, _ x: Double, _ y: Double) -> Int {
        let gx = goalX(side); var n = 0
        let dt = teams[other(side)]
        for d in onPitch(other(side)) {
            if dt.role(d) == .GK { continue }
            if pointInTri(d.x, d.y, x, y, gx, PITCH_W / 2 - GOAL_HALF_W - 1, gx, PITCH_W / 2 + GOAL_HALF_W + 1) { n += 1 }
        }
        return n
    }

    // ------------------------------------------------------------------ konumlanma

    private func targetFor(_ t: TeamState, _ o: OnPitch, _ inPossession: Bool, _ ballProg: Double, _ ballLat: Double) -> (Double, Double) {
        let slot = formation(t.tactic.formation)[o.slot]
        let m = t.tactic.mentality.params
        var depth: Double, lat: Double
        if slot.role == .GK {
            let ownGx = goalX(other(t.side))
            let bd = dist(ballX, ballY, ownGx, PITCH_W / 2)
            if !inPossession && bd < 26 {
                let k = min(6.5, bd * 0.32) / max(1, bd)
                return (ownGx + (ballX - ownGx) * k, PITCH_W / 2 + (ballY - PITCH_W / 2) * k)
            }
            depth = inPossession ? 0.05 : 0.03 + max(0, 0.5 - ballProg) * 0.06
            lat = 0.5 + (ballLat - 0.5) * 0.15
            return toWorld(t.side, depth, lat)
        }
        if inPossession {
            let shift = clamp(ballProg - 0.3, -0.1, 0.55) * 0.7 + m.push
            let fbBonus = slot.role == .FB && t.tactic.mentality != .defensive ? 0.06 : 0
            depth = slot.depth * 0.95 + shift + fbBonus
            lat = 0.5 + (slot.lat - 0.5) * t.tactic.width.params.scale * 1.05
            if slot.role == .ST || slot.role == .W || slot.role == .AM {
                let line = offsideLineProg(t.side)
                depth = min(depth, max(line, ballProg) - 0.01)
            }
        } else {
            let L = t.tactic.line.params.depth + m.push * 0.5
            let blockShift = clamp(ballProg - 0.5, -0.25, 0.3) * 0.35
            let pressShift: Double = switch t.tactic.pressing { case .low: -0.07; case .mid: 0; case .high: 0.06 }
            depth = L + (slot.depth - 0.2) * 0.85 + blockShift + (slot.role == .CB || slot.role == .FB ? pressShift * 0.4 : pressShift)
            lat = 0.5 + (slot.lat - 0.5) * 0.72 + (ballLat - 0.5) * 0.3
        }
        return toWorld(t.side, clamp(depth, 0.03, 0.96), clamp(lat, 0.03, 0.97))
    }

    private func moveTeams() {
        struct Move { let t: TeamState; let o: OnPitch; let tx: Double; let ty: Double; let sprint: Bool; let pressing: Bool }
        var moves: [Move] = []
        let possSide: Side? = restart != nil ? nil : (transit.map { $0.side } ?? (owner != nil ? ownerSide : nil))
        for t in teams {
            let inPoss = possSide == t.side
            let ballProg = progOf(t.side, ballX)
            let ballLat = t.side == 0 ? ballY / PITCH_W : 1 - ballY / PITCH_W
            let players = onPitch(t.side)
            var pressers: [OnPitch] = []
            if !inPoss && restart == nil {
                let pr = t.tactic.pressing.params
                let oppProg = 1 - ballProg
                let trigger = oppProg >= 1 - pr.triggerDepth - 1e-9 || ballProg < pr.triggerDepth
                let sorted = players.filter { t.role($0) != .GK }
                    .map { (o: $0, d: dist($0.x, $0.y, ballX, ballY)) }.sorted { $0.d < $1.d }
                let n = trigger ? pr.pressers : 1
                for i in 0..<min(n, sorted.count) where i == 0 || sorted[i].d < pr.radius {
                    pressers.append(sorted[i].o)
                }
            }
            let isPresser = { (o: OnPitch) in pressers.contains { $0 === o } }
            var coverTargets: [ObjectIdentifier: (Double, Double)] = [:]
            if pressers.count > 1, let carrier = owner, ownerSide != t.side {
                let options = onPitch(ownerSide).filter { $0 !== carrier }
                    .sorted { dist($0.x, $0.y, carrier.x, carrier.y) < dist($1.x, $1.y, carrier.x, carrier.y) }
                let list = pressers.sorted { dist($0.x, $0.y, ballX, ballY) < dist($1.x, $1.y, ballX, ballY) }
                var i = 1
                while i < list.count && i - 1 < options.count {
                    let m = options[i - 1]
                    coverTargets[ObjectIdentifier(list[i])] = (carrier.x + (m.x - carrier.x) * 0.55, carrier.y + (m.y - carrier.y) * 0.55)
                    i += 1
                }
            }
            var marks: [ObjectIdentifier: (Double, Double)] = [:]
            if !inPoss && restart == nil {
                var zonal: [ObjectIdentifier: (Double, Double)] = [:]
                for o in players { zonal[ObjectIdentifier(o)] = targetFor(t, o, false, ballProg, ballLat) }
                let attSide = other(t.side)
                let threats = onPitch(attSide).filter { $0 !== owner && progOf(attSide, $0.x) > 0.55 }
                    .sorted { threat(attSide, $0.x, $0.y) > threat(attSide, $1.x, $1.y) }
                var free = players.filter { t.role($0) != .GK && !isPresser($0) }
                let gx = goalX(attSide)
                for a in threats {
                    var bestIdx: Int? = nil; var bd = 16.0
                    for (idx, o) in free.enumerated() {
                        let z = zonal[ObjectIdentifier(o)]!
                        let d = dist(z.0, z.1, a.x, a.y)
                        if d < bd { bd = d; bestIdx = idx }
                    }
                    guard let bi = bestIdx else { continue }
                    let best = free.remove(at: bi)
                    let vx = gx - a.x, vy = PITCH_W / 2 - a.y
                    var vl = ddist(vx, vy, 0, 0); if vl == 0 { vl = 1 }
                    let tight = 1.2 + (1 - attr(best, .positioning) / 100) * 2
                    marks[ObjectIdentifier(best)] = (a.x + (vx / vl) * tight, a.y + (vy / vl) * tight)
                }
            }
            for o in players {
                if owner === o { continue }
                let oid = ObjectIdentifier(o)
                var (tx, ty) = restart != nil ? restartTarget(t, o) : (marks[oid] ?? targetFor(t, o, inPoss, ballProg, ballLat))
                var sprint = marks[oid] != nil && dist(o.x, o.y, tx, ty) > 3
                let pressing = isPresser(o)
                if pressing {
                    if let cover = coverTargets[oid] { tx = cover.0; ty = cover.1 } else { tx = ballX + (t.side == 0 ? -1 : 1); ty = ballY }
                    sprint = true
                }
                if let tr = transit, tr.receiver === o { tx = tr.toX; ty = tr.toY; sprint = true }
                moves.append(Move(t: t, o: o, tx: tx, ty: ty, sprint: sprint, pressing: pressing))
            }
        }
        // İki takımın hedefleri aynı anlık konumlardan hesaplandıktan sonra birlikte uygulanır.
        for m in moves { stepToward(m.t, m.o, m.tx, m.ty, m.sprint, m.pressing) }
    }

    private func restartTarget(_ t: TeamState, _ o: OnPitch) -> (Double, Double) {
        let slot = formation(t.tactic.formation)[o.slot]
        let r = restart!
        if r.type == .kickoff {
            let d = min(0.47, slot.depth * 0.8)
            return toWorld(t.side, d, slot.lat)
        }
        let ballProg = progOf(t.side, r.x)
        let ballLat = t.side == 0 ? r.y / PITCH_W : 1 - r.y / PITCH_W
        return targetFor(t, o, r.side == t.side, ballProg, ballLat)
    }

    private func stepToward(_ t: TeamState, _ o: OnPitch, _ tx: Double, _ ty: Double, _ sprint: Bool, _ pressing: Bool = false) {
        let d = dist(o.x, o.y, tx, ty)
        if d < 0.05 { drain(t, o, 0, false, pressing); return }
        let top = 4.2 + 3.6 * attr(o, .pace) / 100
        let speed = sprint || d > 12 ? top : min(top * 0.5, max(0.8, d * 0.4))
        let step = min(d, speed)
        o.x = clamp(o.x + ((tx - o.x) / d) * step, 0, PITCH_L)
        o.y = clamp(o.y + ((ty - o.y) / d) * step, 0, PITCH_W)
        drain(t, o, step, sprint, pressing)
    }

    private func drain(_ t: TeamState, _ o: OnPitch, _ moved: Double, _ sprint: Bool, _ pressing: Bool = false) {
        o.st.distance += moved
        t.stats.distance += moved
        let third = min(2, clockSeconds() / 1800)
        t.stats.distanceByThird[third] += moved
        let staminaF = 1.35 - 0.7 * o.p.attrs.stamina / 100
        let press = pressing ? t.tactic.pressing.params.fatigue * 1.6 : 1
        let isGK = t.role(o) == .GK
        let d = (0.00003 + 0.000022 * moved * (sprint ? 1.6 : 1) * press) * staminaF * (isGK ? 0.3 : 1)
        o.fitness = max(0.2, o.fitness - d)
    }

    // ------------------------------------------------------------------ top sahibi kararları

    private enum Acquire { case receive, regain, restart }

    private func giveBall(_ o: OnPitch, _ side: Side, _ how: Acquire) {
        let prevSide = lastTouchSide
        if prevSide != side || (how == .restart && tick < 2) { teams[side].stats.possessions += 1 }
        owner = o; ownerSide = side; lastTouchSide = side
        ballX = o.x; ballY = o.y
        cooldown = 1
        protect = teams[side].role(o) == .GK ? 5 : 1
        if how == .regain && prevSide != side {
            if progOf(side, o.x) > 0.5 { teams[side].stats.regainsOppHalf += 1 }
            if progOf(other(side), o.x) < 0.5 { teams[other(side)].stats.turnoversOwnHalf += 1 }
        }
    }

    private func carrierAct() {
        let o = owner!; let side = ownerSide; let t = teams[side]
        let prog = progOf(side, o.x)
        let pressure = pressureOn(side, o.x, o.y)
        let nearestOpp = nearest(other(side), o.x, o.y)
        let intensity = teams[other(side)].tactic.pressing.params.intensity
        if let n = nearestOpp, n.d < 2.2, protect <= 0, rngDuel.chance(0.08 * intensity) {
            if duel(o, n.o, side) { return }
        }
        if protect > 0 { protect -= 1 }
        if pressure > 0.5 && cooldown > 0 { cooldown = 0 }
        if cooldown > 0 {
            cooldown -= 1
            if pressure < 0.4 { carry(o, side, 2.5 + 2 * attr(o, .pace) / 100, false) }
            return
        }
        let m = t.tactic.mentality.params
        let ps = t.tactic.passing.params
        let T = 0.012 * (1.45 - 0.8 * attr(o, .vision) / 100) * (1.25 - 0.25 * o.fitness)
        var opts: [(u: Double, run: () -> Void)] = []
        let here = threat(side, o.x, o.y)

        // 1) Şut
        let gd = dist(o.x, o.y, goalX(side), PITCH_W / 2)
        let range = m.shootRange + (o.p.attrs.finishing > 75 ? 3 : 0)
        if gd < range {
            let xg = shotXg(o, side)
            opts.append((xg * 0.9 - 0.018 + (t.tactic.mentality == .attacking ? 0.006 : 0), { self.shoot(o, side) }))
        }
        // 2) Paslar
        for r in onPitch(side) {
            if r === o { continue }
            let len = dist(o.x, o.y, r.x, r.y)
            if len < 4 || len > 55 { continue }
            let pass = evalPass(o, r, side, r.x, r.y, len, pressure)
            let gain = threat(side, r.x, r.y) - here
            let styleFit = -abs(len - ps.prefLen) * 0.0007
            let riskPenalty = (1 - pass.p) * (0.16 + threat(other(side), r.x, r.y) * 1.2) * (1 - m.risk * 0.6)
            let u = pass.p * (threat(side, r.x, r.y) + 0.03) - riskPenalty + max(0, gain) * max(0, m.risk) * 0.5 + styleFit
            let rx = r.x, ry = r.y
            opts.append((u, { self.pass(o, r, side, rx, ry, .pass, pass) }))
        }
        // 3) Ara pası
        let line = offsideLineProg(side)
        for r in onPitch(side) {
            let role = t.role(r)
            if r === o || !(role == .ST || role == .W || role == .AM) { continue }
            let rProg = progOf(side, r.x)
            if rProg < line - 0.06 || rProg < 0.55 || line > 0.8 { continue }
            let ahead = 7 + 5 * attr(r, .pace) / 100
            let tProg = min(progOf(side, r.x) + ahead / PITCH_L, 0.87)
            let tx = side == 0 ? tProg * PITCH_L : PITCH_L - tProg * PITCH_L
            if abs(tx - r.x) < 4 { continue }
            let ty = clamp(r.y + (PITCH_W / 2 - r.y) * 0.25, 3, PITCH_W - 3)
            let len = dist(o.x, o.y, tx, ty)
            if len > 50 { continue }
            let pass = evalPass(o, r, side, tx, ty, len, pressure, through: true)
            let u = pass.p * (threat(side, tx, ty) + 0.03) - (1 - pass.p) * (0.16 + threat(other(side), o.x, o.y)) * (1 - m.risk * 0.6)
            opts.append((u, { self.pass(o, r, side, tx, ty, .through, pass) }))
        }
        // 4) Orta
        let lat = o.y / PITCH_W
        if prog > 0.74 && (lat < 0.22 || lat > 0.78) {
            let crossW = t.tactic.width.params.cross
            opts.append(((0.045 + attr(o, .passing) / 100 * 0.03) * crossW - 0.01, { self.cross(o, side) }))
        }
        // 5) Top sürme
        let carryLen = 5 + 3 * attr(o, .dribbling) / 100
        do {
            let nx = side == 0 ? min(o.x + carryLen, PITCH_L * 0.93) : max(o.x - carryLen, PITCH_L * 0.07)
            let pDribble = (nearestOpp.map { $0.d < 5 } ?? false) ? 0.45 + attr(o, .dribbling) / 250 : 0.92
            let u = pDribble * (threat(side, nx, o.y) + 0.03) - (1 - pDribble) * (0.16 + threat(other(side), o.x, o.y)) - (pressure > 0.8 ? 0.02 : 0)
            opts.append((u, { self.carry(o, side, carryLen, true) }))
        }
        // 6) Uzaklaştırma
        if prog < 0.25 {
            let u = 0.0 + min(1, pressure) * 0.035 + (t.tactic.mentality == .defensive ? 0.015 : 0)
                + (t.tactic.passing == .direct ? 0.015 : 0) - (t.tactic.passing == .short ? 0.01 : 0)
            opts.append((u, { self.clear(o, side) }))
        }
        let maxU = opts.map(\.u).max()!
        let w = opts.map { dexp(($0.u - maxU) / T) }
        let i = rngDecide.weighted(w)
        opts[i].run()
        cooldown = ps.cooldown + (pressure > 0.5 ? 1 : 2)
    }

    private func nearest(_ side: Side, _ x: Double, _ y: Double) -> (o: OnPitch, d: Double)? {
        var best: (o: OnPitch, d: Double)? = nil
        for o in onPitch(side) {
            let d = dist(o.x, o.y, x, y)
            if best == nil || d < best!.d { best = (o, d) }
        }
        return best
    }

    private func evalPass(_ o: OnPitch, _ r: OnPitch, _ side: Side, _ tx: Double, _ ty: Double, _ len: Double, _ pressure: Double, through: Bool = false) -> PassEval {
        let skill = (attr(o, .passing) * 0.7 + attr(o, .vision) * 0.3) / 100
        let lenPen = max(0, len - 14) * 0.007 * (1.25 - skill)
        var lane = 0.0; var interceptor: OnPitch? = nil; var best = Double.infinity
        var interceptorOverride: OnPitch? = nil
        let opp = teams[other(side)]
        let pressMul = opp.tactic.pressing.params.intensity
        for d in onPitch(other(side)) {
            let ds = segDist(d.x, d.y, o.x, o.y, tx, ty)
            if ds < 3.2 {
                let along = projT(d.x, d.y, o.x, o.y, tx, ty)
                if along > 0.08 { lane += ((3.2 - ds) / 3.2) * 0.18 * (0.55 + attr(d, .positioning) / 200) * (progOf(side, d.x) < 0.5 ? pressMul : 1) }
            }
            if ds < best { best = ds; interceptor = d }
        }
        let rec = nearest(other(side), tx, ty)
        var recPress = 0.0
        if let rec, rec.d < 5 { recPress = ((5 - rec.d) / 5) * 0.3 * (0.8 + 0.2 * pressMul) * (0.6 + 0.4 * attr(rec.o, .positioning) / 100) }
        let underPress = pressure * 0.12 * (1.3 - 0.6 * attr(o, .composure) / 100)
        var cover = 0
        if progOf(side, tx) > 0.62 {
            for d in onPitch(other(side)) where progOf(side, d.x) > progOf(side, tx) - 0.02 && dist(d.x, d.y, tx, ty) < 12 { cover += 1 }
        }
        let blockPen = min(0.18, Double(cover) * 0.035)
        var p = 0.985 - lenPen - min(0.55, lane) - recPress - underPress - blockPen + (skill - 0.6) * 0.12
        if through {
            let runner = attr(r, .pace)
            let chaser = rec.map { attr($0.o, .pace) } ?? 50
            p -= 0.18 + (chaser - runner) / 300 + ((rec.map { $0.d < 6 } ?? false) ? 0.12 : 0)
            p += { switch opp.tactic.line { case .high: 0.05; case .normal: 0; case .deep: -0.06 } }()
            if let gk = onPitch(other(side)).first(where: { opp.role($0) == .GK }) {
                let tg = dist(gk.x, gk.y, tx, ty) / 6.5, tr = dist(r.x, r.y, tx, ty) / (4.2 + 3.6 * runner / 100)
                if tg < tr + 0.5 { p -= 0.3; interceptorOverride = gk }
            }
        }
        p *= homeBoost(side) * (0.97 + 0.03 * o.fit)
        if let io = interceptorOverride { return PassEval(p: clamp(p, 0.04, 0.985), interceptor: io, laneMin: 0) }
        return PassEval(p: clamp(p, 0.04, 0.985), interceptor: best < 6 ? interceptor : rec?.o, laneMin: best)
    }

    private func pass(_ o: OnPitch, _ r: OnPitch, _ side: Side, _ tx: Double, _ ty: Double, _ kind: TransitKind, _ ev: PassEval) {
        let t = teams[side]
        let len = dist(o.x, o.y, tx, ty)
        let speed = kind == .cross || len > 30 ? 22.0 : 16.0
        let dur = max(1, Int(ceil(len / speed)))
        t.stats.passes += 1; o.st.passes += 1
        let progressive = progOf(side, tx) - progOf(side, o.x) > 0.1
        var outcome = TransitOutcome.complete
        var receiver: OnPitch? = r
        if kind == .through {
            let trap = teams[other(side)].tactic.line.params.offsideTrap
            if rngDuel.chance(trap * 0.4) { outcome = .offside }
        }
        if outcome == .complete && !rngDuel.chance(ev.p) {
            if let ic = ev.interceptor, ev.laneMin < 6 { outcome = .intercept; receiver = ic }
            else if len > 25 && rngDuel.chance(0.5) { outcome = .out; receiver = nil }
            else { outcome = .intercept; receiver = nearest(other(side), tx, ty)!.o }
        }
        var ex = tx, ey = ty
        if outcome == .intercept, let rc = receiver {
            let tt = clamp(projT(rc.x, rc.y, o.x, o.y, tx, ty), 0.2, 1)
            ex = o.x + (tx - o.x) * tt; ey = o.y + (ty - o.y) * tt
        }
        transit = Transit(fromX: o.x, fromY: o.y, toX: ex, toY: ey, start: tick, end: tick + dur, side: side, passer: o,
                          outcome: outcome, receiver: receiver, kind: kind, progressive: progressive)
        owner = nil
        lastPasser = o
    }

    private func resolveTransit() {
        let tr = transit!; transit = nil
        let side = tr.side; let t = teams[side]
        ballX = tr.toX; ballY = tr.toY
        if tr.outcome == .complete, let rc = tr.receiver, !rc.sentOff {
            t.stats.passesCompleted += 1; tr.passer.st.passesCompleted += 1
            if tr.progressive { t.stats.progressivePasses += 1 }
            rc.x = tr.toX; rc.y = tr.toY
            giveBall(rc, side, .receive)
            if tr.kind == .through { cooldown = 0 }
            return
        }
        if tr.outcome == .offside {
            t.stats.offsides += 1
            event(.offside, side, tr.receiver, "\(tr.receiver?.p.name ?? "Oyuncu") ofsayta yakalandı.")
            setRestart(.freekick, other(side), tr.toX, tr.toY)
            return
        }
        if tr.outcome == .out {
            let xo = clamp(tr.toX, 0, PITCH_L)
            let over = side == 0 ? xo > PITCH_L - 3 : xo < 3
            setRestart(over ? .goalkick : .throwin, other(side), over ? goalX(side) : xo, over ? PITCH_W / 2 : (tr.toY < PITCH_W / 2 ? 0 : PITCH_W))
            return
        }
        // araya girme (TS ile aynı: tamamlanan ama alıcısı atılmış pas da bu yola düşer)
        let d = tr.receiver!
        d.st.interceptions += 1
        d.x = tr.toX; d.y = tr.toY
        giveBall(d, other(side), .regain)
    }

    private func carry(_ o: OnPitch, _ side: Side, _ len: Double, _ decisive: Bool) {
        let maxX = side == 0 ? PITCH_L * 0.93 : PITCH_L * 0.07
        let dx = side == 0 ? max(0, min(len, maxX - o.x)) : -max(0, min(len, o.x - maxX))
        let toCenter = (PITCH_W / 2 - o.y) * (progOf(side, o.x) > 0.7 ? 0.25 : 0.04)
        let nx = clamp(o.x + dx, 1, PITCH_L - 1), ny = clamp(o.y + toCenter, 1, PITCH_W - 1)
        drain(teams[side], o, len, true)
        var blocker: OnPitch? = nil; var bt = 2.0
        for d in onPitch(other(side)) where segDist(d.x, d.y, o.x, o.y, nx, ny) < 2.6 {
            let tt = projT(d.x, d.y, o.x, o.y, nx, ny)
            if tt < bt { bt = tt; blocker = d }
        }
        if let b = blocker {
            let sx = o.x + (nx - o.x) * max(0, bt - 0.1), sy = o.y + (ny - o.y) * max(0, bt - 0.1)
            o.x = sx; o.y = sy; ballX = sx; ballY = sy
            if duel(o, b, side) { return }
        }
        o.x = nx; o.y = ny; ballX = nx; ballY = ny
        if decisive && blocker == nil {
            if let n = nearest(other(side), nx, ny), n.d < 2.5, rngDuel.chance(0.5) { _ = duel(o, n.o, side) }
        }
    }

    /// İkili mücadele. true dönerse top el değiştirdi ya da oyun durdu.
    private func duel(_ att: OnPitch, _ def: OnPitch, _ side: Side) -> Bool {
        let dt = teams[other(side)]
        let intensity = dt.tactic.pressing.params.intensity
        let attack = attr(att, .dribbling) * 0.6 + attr(att, .pace) * 0.2 + attr(att, .composure) * 0.2
        let defend = attr(def, .tackling) * 0.7 + attr(def, .positioning) * 0.3
        let pWin = clamp(0.26 + (defend - attack) / 160 + (intensity - 1) * 0.06, 0.08, 0.7) * (side == 1 ? 1.03 : 1)
        let attProg = progOf(side, att.x)
        let inBox = attProg * PITCH_L > PITCH_L - BOX_X && att.y > BOX_Y0 && att.y < BOX_Y1
        let pFoul = clamp(0.09 * (0.5 + def.p.attrs.aggression / 100) * intensity * (inBox ? 0.05 : 1), 0.003, 0.2)
        let r = rngDuel.next()
        if r < pFoul { foul(def, att, side); return true }
        if r < pFoul + pWin {
            def.st.tackles += 1; dt.stats.tackles += 1
            giveBall(def, other(side), .regain)
            return true
        }
        return false
    }

    private func foul(_ def: OnPitch, _ att: OnPitch, _ attSide: Side) {
        let ds = other(attSide); let dt = teams[ds]
        dt.stats.fouls += 1; def.st.fouls += 1
        stoppageEvents += 1
        event(.foul, ds, def, "\(def.p.name), \(att.p.name)'e faul yaptı.", otherId: att.p.id, x: att.x, y: att.y)
        let isGK = dt.role(def) == .GK
        let pYellow = isGK ? 0.05 : 0.13 * (0.6 + def.p.attrs.aggression / 100) * (1.3 - def.p.personality.temperament / 40)
        if !isGK && rngDuel.chance(0.0025) { sendOff(def, "Doğrudan kırmızı kart") }
        else if rngDuel.chance(pYellow) {
            def.yellow += 1; def.st.yellow += 1; dt.stats.yellow += 1
            if def.yellow >= 2 { sendOff(def, "İkinci sarıdan kırmızı kart") }
            else { event(.yellow, ds, def, "\(def.p.name) sarı kart gördü.") }
        }
        let prog = progOf(attSide, att.x)
        let inBox = prog * PITCH_L > PITCH_L - BOX_X && att.y > BOX_Y0 && att.y < BOX_Y1
        setRestart(inBox ? .penalty : .freekick, attSide, att.x, att.y, fouled: att)
    }

    private func sendOff(_ o: OnPitch, _ why: String) {
        let side = o.st.side; let t = teams[side]
        o.sentOff = true; o.st.red = true; t.stats.red += 1
        event(.red, side, o, "\(o.p.name) oyundan atıldı (\(why)).")
        rosterChanges.append(RosterChange(tick: tick, side: side, slot: o.slot, playerId: nil))
        if owner === o { owner = nil }
    }

    private func cross(_ o: OnPitch, _ side: Side) {
        let t = teams[side]
        t.stats.passes += 1; o.st.passes += 1
        let attackers = onPitch(side).filter { $0 !== o && progOf(side, $0.x) > 0.72 && t.role($0) != .GK }
        let defenders = onPitch(other(side)).filter { progOf(other(side), $0.x) < 0.25 }
        let quality = attr(o, .passing) / 100
        let target = attackers.sorted { $0.p.attrs.heading > $1.p.attrs.heading }.first
        let gx = goalX(side)
        let tx = gx == PITCH_L ? PITCH_L - 9 : 9, ty = PITCH_W / 2 + rngSet.range(-6, 6)
        ballX = tx; ballY = ty
        lastPasser = o
        guard let target else { setRestart(.goalkick, other(side), gx, PITCH_W / 2); return }
        let defBest = defenders.reduce(0.0) { max($0, attr($1, .heading) + attr($1, .positioning) * 0.5) } / 1.5
        let pWin = clamp(0.32 + quality * 0.25 + (attr(target, .heading) - defBest) / 220 - Double(defenders.count) * 0.015, 0.08, 0.6)
        if rngSet.chance(pWin) {
            t.stats.passesCompleted += 1; o.st.passesCompleted += 1
            target.x = tx; target.y = ty
            header(target, side, o)
        } else if rngSet.chance(0.2) {
            t.stats.corners += 1
            event(.corner, side, o, "Orta savunmadan döndü, korner.")
            setRestart(.corner, side, gx, ty < PITCH_W / 2 ? 0 : PITCH_W)
        } else {
            let d = nearest(other(side), tx, ty)!.o
            d.x = tx; d.y = ty
            giveBall(d, other(side), .regain)
        }
    }

    private func header(_ target: OnPitch, _ side: Side, _ assister: OnPitch?) {
        let xg = clamp(0.06 + attr(target, .heading) / 100 * 0.1 - pressureOn(side, target.x, target.y) * 0.03, 0.02, 0.2)
        resolveShot(target, side, xg, true, assister)
    }

    private func shoot(_ o: OnPitch, _ side: Side) {
        let xg = shotXg(o, side)
        let lp = lastPasser
        let assister = (lp != nil && lp!.st.side == side && lp! !== o) ? lp : nil
        resolveShot(o, side, xg * homeBoost(side), false, assister)
    }

    private func resolveShot(_ o: OnPitch, _ side: Side, _ xg: Double, _ isHeader: Bool, _ assister: OnPitch?, penalty: Bool = false) {
        let t = teams[side]; let dt = teams[other(side)]
        let gk = onPitch(other(side)).first { dt.role($0) == .GK }
        let gkQ = gk.map { attr($0, .goalkeeping) / 100 } ?? 0.2
        let pGoal = clamp(xg * (1.3 - gkQ * 0.6), 0.003, 0.95)
        t.stats.shots += 1; o.st.shots += 1; t.stats.xg += xg; o.st.xg += xg
        let inBox = progOf(side, o.x) * PITCH_L > PITCH_L - BOX_X && o.y > BOX_Y0 && o.y < BOX_Y1
        if inBox || isHeader || penalty { t.stats.shotsByZone.box += 1 } else { t.stats.shotsByZone.outside += 1 }
        if xg >= 0.3 { t.stats.bigChances += 1 }
        if let a = assister { a.st.keyPasses += 1 }
        let gx = goalX(side)
        ballX = gx; ballY = PITCH_W / 2 + rngShot.range(-3, 3)
        let how = penalty ? " penaltıdan" : isHeader ? " kafayla" : ""
        let r = rngShot.next()
        owner = nil
        if r < pGoal {
            t.stats.goals += 1; t.stats.onTarget += 1; o.st.goals += 1
            let credited = penalty ? nil : assister
            if let a = credited { a.st.assists += 1 }
            stoppageEvents += 1
            event(.goal, side, o, "GOL! \(o.p.name)\(how) attı\(credited.map { " (asist: \($0.p.name))" } ?? "").",
                  otherId: credited?.p.id, xg: xg, x: o.x, y: o.y)
            setRestart(.kickoff, other(side), PITCH_L / 2, PITCH_W / 2)
            return
        }
        let pressure = pressureOn(side, o.x, o.y)
        let rest = rngShot.next()
        let pBlock = penalty || isHeader ? 0.05 : clamp(0.1 + 0.2 * pressure + 0.08 * Double(coneBlockers(side, o.x, o.y)), 0.08, 0.5)
        let pSave = penalty ? 0.7 : 0.45
        if rest < pBlock {
            event(.block, side, o, "\(o.p.name)'in şutu engellendi.", xg: xg, x: o.x, y: o.y)
            if rngShot.chance(0.25) { t.stats.corners += 1; setRestart(.corner, side, gx, ballY < PITCH_W / 2 ? 0 : PITCH_W) }
            else { let d = nearest(other(side), o.x, o.y)!.o; giveBall(d, other(side), .regain) }
        } else if rest < pBlock + (1 - pBlock) * pSave {
            t.stats.onTarget += 1
            if let gk { gk.st.saves += 1 }
            event(.save, side, o, "\(o.p.name)\(how) vurdu, \(gk?.p.name ?? "kaleci") kurtardı.", otherId: gk?.p.id, xg: xg, x: o.x, y: o.y)
            if rngShot.chance(0.2) { t.stats.corners += 1; setRestart(.corner, side, gx, ballY < PITCH_W / 2 ? 0 : PITCH_W) }
            else if let gk { gk.x = gx == PITCH_L ? PITCH_L - 3 : 3; gk.y = PITCH_W / 2; giveBall(gk, other(side), .regain); cooldown = 3 }
        } else {
            let wood = rngShot.chance(0.05)
            event(wood ? .woodwork : .miss, side, o, wood ? "\(o.p.name) direğe nişanladı!" : "\(o.p.name)\(how) vurdu, top dışarıda.", xg: xg, x: o.x, y: o.y)
            setRestart(.goalkick, other(side), gx, PITCH_W / 2)
        }
    }

    /// Uzun top / uzaklaştırma: düşme bölgesindeki hava/ikinci top mücadelesi belirler.
    private func clear(_ o: OnPitch, _ side: Side) {
        let t = teams[side]
        let fwds = onPitch(side).filter { [.ST, .W, .AM].contains(t.role($0)) }
        let target = fwds.isEmpty ? onPitch(side)[0] : fwds[rngDecide.int(0, fwds.count - 1)]
        let len = rngDecide.range(32, 48)
        let tProg = clamp(progOf(side, o.x) + len / PITCH_L, 0.35, 0.8)
        let tx = side == 0 ? tProg * PITCH_L : PITCH_L - tProg * PITCH_L
        let ty = clamp(target.y + rngDecide.range(-8, 8), 4, PITCH_W - 4)
        let att = nearest(side, tx, ty)!; let def = nearest(other(side), tx, ty)!
        let aScore = -att.d + attr(att.o, .heading) / 12 + attr(o, .passing) / 25
        let dScore = -def.d + attr(def.o, .heading) / 12 + 1.5
        let pWin = clamp(0.5 + (aScore - dScore) * 0.06, 0.15, 0.75)
        let win = rngDuel.chance(pWin)
        t.stats.passes += 1; o.st.passes += 1
        let dur = max(2, Int(ceil(dist(o.x, o.y, tx, ty) / 22)))
        transit = Transit(fromX: o.x, fromY: o.y, toX: tx, toY: ty, start: tick, end: tick + dur, side: side, passer: o,
                          outcome: win ? .complete : .intercept, receiver: win ? att.o : def.o, kind: .clear, progressive: true)
        owner = nil; lastPasser = o
    }

    // ------------------------------------------------------------------ duran toplar

    private func setRestart(_ type: Restart, _ side: Side, _ x: Double, _ y: Double, fouled: OnPitch? = nil) {
        owner = nil; transit = nil
        ballX = clamp(x, 0, PITCH_L); ballY = clamp(y, 0, PITCH_W)
        restart = RestartState(type: type, side: side, at: tick + type.pause, x: ballX, y: ballY)
        lastPasser = type == .freekick || type == .penalty ? fouled : nil
        if type == .kickoff { kickoffReset(side) }
    }

    private func kickoffReset(_ side: Side) {
        restart = RestartState(type: .kickoff, side: side, at: tick + (tick == 0 ? 1 : 40), x: PITCH_L / 2, y: PITCH_W / 2)
        ballX = PITCH_L / 2; ballY = PITCH_W / 2
    }

    private func takeRestart() {
        let r = restart!; restart = nil
        let t = teams[r.side]
        let players = onPitch(r.side)
        let byDist = { (a: OnPitch, b: OnPitch) in dist(a.x, a.y, r.x, r.y) < dist(b.x, b.y, r.x, r.y) }
        let taker: OnPitch
        switch r.type {
        case .goalkick: taker = players.first { t.role($0) == .GK } ?? players[0]
        case .penalty: taker = players.sorted { ($0.p.attrs.finishing + $0.p.attrs.composure) > ($1.p.attrs.finishing + $1.p.attrs.composure) }[0]
        case .kickoff: taker = players.filter { t.role($0) != .GK }.sorted(by: byDist).first ?? players[0]
        case .corner: taker = players.filter { t.role($0) != .GK }.sorted { $0.p.attrs.passing > $1.p.attrs.passing }.first ?? players[0]
        default: taker = players.filter { t.role($0) != .GK }.sorted(by: byDist).first ?? players[0]
        }
        taker.x = r.x; taker.y = r.y
        giveBall(taker, r.side, .restart)
        if r.type == .penalty {
            event(.penalty, r.side, taker, "Penaltı! \(taker.p.name) topun başında.")
            taker.x = r.side == 0 ? PITCH_L - 11 : 11; taker.y = PITCH_W / 2
            let xg = 0.76 * (0.85 + 0.3 * attr(taker, .composure) / 100)
            resolveShot(taker, r.side, clamp(xg, 0.6, 0.85), false, nil, penalty: true)
            return
        }
        if r.type == .corner { corner(taker, r.side); return }
        if r.type == .freekick {
            let d = dist(r.x, r.y, goalX(r.side), PITCH_W / 2)
            if d < 28 && abs(r.y - PITCH_W / 2) < 18 {
                let best = players.sorted { ($0.p.attrs.finishing + $0.p.attrs.passing) > ($1.p.attrs.finishing + $1.p.attrs.passing) }[0]
                best.x = r.x; best.y = r.y; giveBall(best, r.side, .restart)
                let xg = clamp(0.09 - (d - 18) * 0.004, 0.03, 0.1) * (0.8 + 0.4 * best.p.attrs.finishing / 100)
                resolveShot(best, r.side, xg, false, nil)
                return
            }
        }
        cooldown = 0
    }

    private func corner(_ taker: OnPitch, _ side: Side) {
        stoppageEvents += 0.2
        let t = teams[side]
        let attackers = onPitch(side).filter { $0 !== taker && t.role($0) != .GK }.sorted { $0.p.attrs.heading > $1.p.attrs.heading }
        let idx = rngSet.int(0, 2)
        let target = idx < attackers.count ? attackers[idx] : attackers[0]
        let gx = goalX(side)
        let tx = gx == PITCH_L ? PITCH_L - 8 : 8, ty = PITCH_W / 2 + rngSet.range(-5, 5)
        let defBest = onPitch(other(side)).reduce(0.0) { max($0, attr($1, .heading)) }
        let pWin = clamp(0.2 + (attr(target, .heading) - defBest) / 200 + attr(taker, .passing) / 1000, 0.1, 0.38)
        ballX = tx; ballY = ty
        if rngSet.chance(pWin) { target.x = tx; target.y = ty; header(target, side, taker) }
        else {
            let d = nearest(other(side), tx, ty)!.o
            giveBall(d, other(side), .regain)
        }
    }

    // ------------------------------------------------------------------ komutlar, YZ menajer, değişiklikler

    private func applyCommands() {
        while let c = commands.first, c.tick <= tick {
            commands.removeFirst()
            let t = teams[c.side]
            switch c.kind {
            case .tactic(let tac): setTactic(t, tac, "Teknik direktör taktiği değiştirdi")
            case .sub(let outId, let inId): _ = substitute(t, outId, inId)
            }
        }
    }

    private func setTactic(_ t: TeamState, _ tac: TacticPreset, _ why: String) {
        let formationChanged = tac.formation != t.tactic.formation
        t.tactic = tac
        if formationChanged {
            for case let o? in t.slots { o.fit = roleFit(o.p.role, o.p.altRoles, formation(tac.formation)[o.slot].role) }
        }
        event(.tactic, t.side, nil, "\(t.setup.club.short): \(why).")
    }

    @discardableResult
    func substitute(_ t: TeamState, _ outId: String, _ inId: String) -> Bool {
        if t.subsUsed >= 5 { return false }
        guard let idx = t.slots.firstIndex(where: { $0 != nil && $0!.p.id == outId && !$0!.sentOff }),
              let bi = t.bench.firstIndex(where: { $0.id == inId }) else { return false }
        let out = t.slots[idx]!; let inP = t.bench.remove(at: bi)
        let role = formation(t.tactic.formation)[idx].role
        let op = OnPitch(p: inP, slot: idx, x: out.x, y: out.y, fit: roleFit(inP.role, inP.altRoles, role), side: t.side, enteredTick: tick)
        out.st.minutes = Int(jsRound(Double(clockSeconds() - clockSeconds(out.enteredTick)) / 60))
        out.st.endFitness = out.fitness
        out.subbedOff = true
        t.slots[idx] = op; t.all.append(op); t.subsUsed += 1
        if owner === out { owner = op }
        stoppageEvents += 0.5
        rosterChanges.append(RosterChange(tick: tick, side: t.side, slot: idx, playerId: inP.id))
        event(.sub, t.side, op, "Değişiklik: \(inP.name) oyuna girdi, \(out.p.name) çıktı.", otherId: out.p.id)
        return true
    }

    private func aiManage() {
        let minute = Double(clockSeconds()) / 60
        let mi = Int(minute)
        for t in teams {
            let s = t.side
            let diff = t.stats.goals - teams[other(s)].stats.goals
            if t.setup.aiManager && half == 2 {
                if minute >= 60 && diff < 0 && !aiFlags.contains("\(s)chase60") && t.tactic.mentality != .attacking {
                    aiFlags.insert("\(s)chase60")
                    var nt = t.tactic; nt.mentality = .attacking; nt.pressing = t.tactic.pressing == .low ? .mid : .high
                    setTactic(t, nt, "Geride olduğu için hücuma döndü")
                    decisions.append(Decision(tick: tick, side: s, text: "\(mi)': \(diff) gol geride → hücumcu anlayış ve daha yüksek pres."))
                }
                if minute >= 75 && diff == 1 && !aiFlags.contains("\(s)hold75") {
                    aiFlags.insert("\(s)hold75")
                    var nt = t.tactic; nt.mentality = .defensive; nt.line = .deep; nt.pressing = .low
                    setTactic(t, nt, "Skoru korumak için geri çekildi")
                    decisions.append(Decision(tick: tick, side: s, text: "\(mi)': 1 gol önde → temkinli anlayış, derin savunma hattı."))
                }
            }
            if t.setup.autoSubs && half == 2 && t.subsUsed < 5 && tick % 300 == 0 && minute >= 58 {
                let tired = onPitch(s).filter { t.role($0) != .GK }
                    .filter { $0.fitness < 0.62 || ($0.yellow > 0 && minute > 65) }.sorted { $0.fitness < $1.fitness }
                for o in tired.prefix(2) {
                    let role = t.role(o)
                    let cand = t.bench.filter { $0.role != .GK }.map { (p: $0, v: roleFit($0.role, $0.altRoles, role) * overall($0)) }
                        .sorted { $0.v > $1.v }.first
                    if let cand, cand.v > overall(o.p) * 0.82, substitute(t, o.p.id, cand.p.id) {
                        decisions.append(Decision(tick: tick, side: s, text: "\(mi)': \(o.p.name) yoruldu (kondisyon %\(Int(jsRound(o.fitness * 100)))) → \(cand.p.name)."))
                    }
                }
            }
        }
    }

    // ------------------------------------------------------------------ ana döngü

    private func recordFrame() {
        let own: Float = transit != nil ? Float(transit!.side) : (owner != nil ? Float(ownerSide) : -1)
        frameBuf.append(Float(ballX)); frameBuf.append(Float(ballY)); frameBuf.append(own)
        for t in teams { for i in 0..<11 {
            if let o = t.slots[i], !o.sentOff { frameBuf.append(Float(o.x)); frameBuf.append(Float(o.y)) }
            else { frameBuf.append(-1); frameBuf.append(-1) }
        } }
        for t in teams { for i in 0..<11 {
            if let o = t.slots[i], !o.sentOff { frameBuf.append(Float(o.fitness)) } else { frameBuf.append(0) }
        } }
    }

    public func step() {
        applyCommands()
        aiManage()
        if let tr = transit {
            let k = clamp(Double(tick - tr.start) / Double(tr.end - tr.start), 0, 1)
            ballX = tr.fromX + (tr.toX - tr.fromX) * k; ballY = tr.fromY + (tr.toY - tr.fromY) * k
            if tick >= tr.end { resolveTransit() }
        } else if let r = restart {
            if tick >= r.at { takeRestart() }
        } else if let o = owner {
            if o.sentOff { owner = nil } else { carrierAct() }
        }
        if owner == nil && transit == nil && restart == nil {
            let a = nearest(0, ballX, ballY), b = nearest(1, ballX, ballY)
            if b == nil || (a != nil && a!.d <= b!.d) { giveBall(a!.o, 0, .regain) } else { giveBall(b!.o, 1, .regain) }
        }
        moveTeams()
        if let o = owner { ballX = o.x; ballY = o.y }
        let pSide: Side? = transit.map { $0.side } ?? (owner != nil ? ownerSide : nil)
        if let ps = pSide {
            teams[ps].stats.possessionTicks += 1
            let pr = progOf(ps, ballX)
            teams[ps].stats.territory[pr < 1.0 / 3 ? 0 : pr < 2.0 / 3 ? 1 : 2] += 1
        }
        recordFrame()
        tick += 1
        justHalftime = clockControl()
    }

    /// Yarı/maç sonu kontrolü. İlk yarı bu adımda bittiyse true döner.
    private func clockControl() -> Bool {
        if half == 1 && tick == HALF {
            h1End = HALF + Int(jsRound(clamp(60 + stoppageEvents * 25, 60, 300) / 60)) * 60
        }
        if half == 1 && tick >= h1End && tick > HALF {
            event(.halftime, 0, nil, "İlk yarı sona erdi: \(teams[0].stats.goals)-\(teams[1].stats.goals).")
            half = 2
            halftimeTick = tick
            stoppageEvents = 0
            setRestart(.kickoff, 1, PITCH_L / 2, PITCH_W / 2)
            for t in teams { for o in onPitch(t.side) { o.fitness = min(1, o.fitness + 0.06) } }
            return true
        }
        if half == 2 && h2End == 0 && clockSeconds() >= 2 * HALF {
            let extra = Int(jsRound(clamp(120 + stoppageEvents * 25, 120, 420) / 60)) * 60
            h2End = tick + extra
        }
        if half == 2 && h2End > 0 && tick >= h2End && !finished {
            finished = true
            event(.fulltime, 0, nil, "Maç bitti: \(teams[0].stats.goals)-\(teams[1].stats.goals).")
        }
        return false
    }

    public func run(_ stopAt: StopAt = .end) -> MatchResult {
        while !finished {
            step()
            if justHalftime && stopAt == .halftime { break }
        }
        return result()
    }

    public func result() -> MatchResult {
        var players: [PlayerMatchStats] = []
        for t in teams {
            var fitSum = 0.0, n = 0
            for o in t.all {
                if !o.subbedOff {
                    o.st.minutes = Int(jsRound(Double(clockSeconds() - clockSeconds(o.enteredTick)) / 60))
                    o.st.endFitness = o.fitness
                }
                if !o.subbedOff && !o.sentOff { fitSum += o.fitness; n += 1 }
                o.st.rating = rate(o.st, t.stats.goals, teams[other(t.side)].stats.goals, t.role(o))
                players.append(o.st)
            }
            t.stats.endFitness = n > 0 ? fitSum / Double(n) : 0
        }
        return MatchResult(
            matchId: input.matchId, seed: input.seed, engineVersion: ENGINE_VERSION,
            score: [teams[0].stats.goals, teams[1].stats.goals], events: events,
            stats: [teams[0].stats, teams[1].stats], players: players,
            frames: Frames(ticks: frameBuf.count / FRAME_STRIDE, stride: FRAME_STRIDE, data: frameBuf, playerOrder: initialOrder, rosterChanges: rosterChanges),
            finished: finished, lastTick: tick, halftimeTick: halftimeTick,
            finalTactics: [teams[0].tactic, teams[1].tactic], decisions: decisions)
    }
}

public enum HayalError: Error, Equatable { case invalidLineup(String), unknownClub(String), missingResource(String) }

public func overall(_ p: Player) -> Double {
    let a = p.attrs
    switch p.role {
    case .GK: return a.goalkeeping * 0.7 + a.positioning * 0.15 + a.composure * 0.15
    case .CB: return a.tackling * 0.3 + a.positioning * 0.25 + a.heading * 0.2 + a.pace * 0.1 + a.composure * 0.15
    case .FB: return a.pace * 0.25 + a.tackling * 0.25 + a.stamina * 0.2 + a.passing * 0.15 + a.positioning * 0.15
    case .DM: return a.tackling * 0.3 + a.positioning * 0.25 + a.passing * 0.25 + a.stamina * 0.1 + a.composure * 0.1
    case .CM: return a.passing * 0.3 + a.vision * 0.25 + a.stamina * 0.15 + a.tackling * 0.15 + a.composure * 0.15
    case .AM: return a.vision * 0.3 + a.passing * 0.25 + a.dribbling * 0.25 + a.finishing * 0.1 + a.composure * 0.1
    case .W: return a.pace * 0.3 + a.dribbling * 0.3 + a.passing * 0.2 + a.finishing * 0.1 + a.stamina * 0.1
    case .ST: return a.finishing * 0.4 + a.composure * 0.2 + a.pace * 0.15 + a.heading * 0.15 + a.dribbling * 0.1
    }
}

func rate(_ st: PlayerMatchStats, _ gf: Int, _ ga: Int, _ role: Role) -> Double {
    if st.minutes < 1 { return 6 }
    var r = 6.2 + Double(st.goals) * 1.0 + Double(st.assists) * 0.6 + Double(st.keyPasses) * 0.15 + Double(st.tackles) * 0.1
        + Double(st.interceptions) * 0.08 + Double(st.saves) * 0.25 + st.xg * 0.6
    if st.passes >= 10 { r += (Double(st.passesCompleted) / Double(st.passes) - 0.8) * 2 }
    r -= Double(st.fouls) * 0.08 + Double(st.yellow) * 0.3 + (st.red ? 1.5 : 0)
    if role == .GK || role == .CB || role == .FB { r -= Double(ga) * 0.25 - (ga == 0 ? 0.4 : 0) }
    r += gf > ga ? 0.3 : gf < ga ? -0.3 : 0
    return jsRound(clamp(r, 3, 10) * 10) / 10
}

func pointInTri(_ px: Double, _ py: Double, _ ax: Double, _ ay: Double, _ bx: Double, _ by: Double, _ cx: Double, _ cy: Double) -> Bool {
    let s1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax)
    let s2 = (cx - bx) * (py - by) - (cy - by) * (px - bx)
    let s3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx)
    return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)
}

func segDist(_ px: Double, _ py: Double, _ ax: Double, _ ay: Double, _ bx: Double, _ by: Double) -> Double {
    let t = projT(px, py, ax, ay, bx, by)
    return dist(px, py, ax + (bx - ax) * t, ay + (by - ay) * t)
}

func projT(_ px: Double, _ py: Double, _ ax: Double, _ ay: Double, _ bx: Double, _ by: Double) -> Double {
    let dx = bx - ax, dy = by - ay; let l2 = dx * dx + dy * dy
    if l2 == 0 { return 0 }
    return clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1)
}

/// Saf fonksiyon: aynı girdi → aynı sonuç.
public func simulateMatch(_ input: MatchInput) throws -> MatchResult {
    try MatchSim(input).run(input.stopAt)
}
