import SwiftUI
import SpriteKit
import HayalCore

struct MatchScreen: View {
    @EnvironmentObject var game: GameModel
    var body: some View {
        if let m = game.match { MatchStage(m: m) }
    }
}

/// Maç oynatma ekranı; oturumu doğrudan gözler (skor/dakika/olaylar her saniye yenilenir).
struct MatchStage: View {
    @EnvironmentObject var game: GameModel
    @ObservedObject var m: MatchSession
    @State private var scene: MatchScene = {
        let s = MatchScene(size: CGSize(width: 390, height: 700))
        s.scaleMode = .resizeFill
        return s
    }()
    @State private var speedIdx = 1
    @State private var showHalftime = false
    @State private var htTactic = DEFAULT_TACTIC
    private let speeds: [Double] = [4, 12, 40, 120]

    var body: some View {
        if let home = game.club, let away = game.opponent {
            ZStack(alignment: .top) {
                SpriteView(scene: scene, preferredFramesPerSecond: 60).ignoresSafeArea()
                VStack(spacing: 8) {
                    Scoreboard(home: home, away: away, score: m.score, minute: m.minute)
                    Spacer()
                    EventTicker(events: m.visibleEvents, home: home, away: away, players: playerNames())
                    controls(m)
                }
                .padding(.horizontal).padding(.bottom, 8)
                if m.computing { ProgressView("Maç hesaplanıyor…").padding().background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12)).padding(.top, 200) }
            }
            .navigationBarBackButtonHidden(true)
            .toolbar(.hidden, for: .navigationBar)
            .task { await start(m, home: home, away: away) }
            .sheet(isPresented: $showHalftime) { halftimeSheet(m, home: home, away: away) }
        }
    }

    func playerNames() -> [String: String] {
        var d: [String: String] = [:]
        for p in game.world.players.values { d[p.id] = p.name }
        return d
    }

    func start(_ m: MatchSession, home: Club, away: Club) async {
        guard m.result == nil else { return }
        await m.compute()
        guard let r = m.result else { return }
        scene.stopTick = r.halftimeTick ?? .max
        scene.speed_ = speeds[speedIdx]
        scene.onTick = { t in
            m.tick = t
            if m.phase == .firstHalf, let ht = m.result?.halftimeTick, t >= ht - 1 {
                m.phase = .halftime
                htTactic = game.tactic
                showHalftime = true
            } else if m.phase == .secondHalf, let r = m.result, t >= r.frames.ticks - 1 {
                m.phase = .finished
                game.path.append(.result)
            }
        }
        scene.load(result: r, home: home, away: away, keepPlayhead: false)
    }

    @ViewBuilder func controls(_ m: MatchSession) -> some View {
        HStack(spacing: 10) {
            Button { scene.paused_.toggle() } label: { Image(systemName: "playpause.fill").frame(width: 44, height: 36) }
            ForEach(speeds.indices, id: \.self) { i in
                Button { speedIdx = i; scene.speed_ = speeds[i] } label: {
                    Text("\(Int(speeds[i]))×").font(.system(.caption, design: .monospaced).bold()).frame(width: 48, height: 36)
                        .background(RoundedRectangle(cornerRadius: 8).fill(i == speedIdx ? Theme.accent : Theme.card))
                        .foregroundStyle(i == speedIdx ? .black : .white)
                }
            }
            Button { scene.zoom(0.45) } label: { Image(systemName: "plus.magnifyingglass").frame(width: 36, height: 36) }
            Button { scene.zoom(0.9) } label: { Image(systemName: "minus.magnifyingglass").frame(width: 36, height: 36) }
        }
        .padding(8).background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 14))
    }

    @ViewBuilder func halftimeSheet(_ m: MatchSession, home: Club, away: Club) -> some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if let r = m.result {
                        StatBars(stats: r.stats, home: home, away: away)
                        VStack(alignment: .leading, spacing: 6) {
                            Text("Rakip teknik direktörün maç öncesi planı").font(.headline)
                            ForEach(m.oppReasons, id: \.self) { Text("• \($0)").font(.caption).foregroundStyle(.secondary) }
                        }
                    }
                    TacticEditor(tactic: $htTactic, onFormation: { htTactic.formation = $0 })
                }
                .padding()
            }
            .background(Theme.bg)
            .navigationTitle("Devre arası \(m.score.0)-\(m.score.1)")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("İkinci yarı") {
                        if htTactic != game.tactic { m.changeTactic(htTactic) }
                        showHalftime = false
                        Task {
                            await m.continueSecondHalf()
                            if let r = m.result {
                                scene.stopTick = .max
                                scene.load(result: r, home: home, away: away, keepPlayhead: true)
                            }
                        }
                    }
                }
            }
        }
        .interactiveDismissDisabled()
    }
}

/// TV tarzı skor tabelası.
struct Scoreboard: View {
    let home: Club, away: Club
    let score: (Int, Int)
    let minute: Int
    var body: some View {
        HStack(spacing: 0) {
            team(home, left: true)
            Text("\(score.0) - \(score.1)").font(.system(size: 20, weight: .black, design: .monospaced))
                .padding(.horizontal, 12).padding(.vertical, 6).background(Color.black.opacity(0.85))
            team(away, left: false)
            Text("\(min(minute, 120))'").font(.system(size: 14, weight: .bold, design: .monospaced))
                .padding(.horizontal, 8).padding(.vertical, 8).background(Theme.accent).foregroundStyle(.black)
        }
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .shadow(radius: 6)
        .padding(.top, 8)
    }
    func team(_ c: Club, left: Bool) -> some View {
        HStack(spacing: 6) {
            if !left { Rectangle().fill(Color(hex: c.colors.primary)).frame(width: 5) }
            Text(c.short).font(.system(size: 15, weight: .heavy, design: .monospaced)).padding(.horizontal, 6)
            if left { Rectangle().fill(Color(hex: c.colors.primary)).frame(width: 5) }
        }
        .frame(height: 36).background(Color(white: 0.12))
    }
}

struct EventTicker: View {
    let events: [MatchEvent]
    let home: Club, away: Club
    let players: [String: String]
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ForEach(Array(events.suffix(3).enumerated()), id: \.offset) { _, e in
                HStack(spacing: 6) {
                    Text("\(e.minute)'").font(.caption.monospaced().bold()).foregroundStyle(Theme.accent)
                    Text(icon(e.type))
                    Text(e.text).font(.caption).lineLimit(2)
                }
            }
        }
        .padding(10).frame(maxWidth: .infinity, alignment: .leading)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
        .opacity(events.isEmpty ? 0 : 1)
        .animation(.easeOut, value: events.count)
    }
    func icon(_ t: MatchEventType) -> String {
        switch t {
        case .goal: "⚽"; case .yellow: "🟨"; case .red: "🟥"; case .sub: "🔁"; case .save: "🧤"; case .penalty: "❗"
        case .woodwork: "🥅"; case .halftime, .fulltime: "⏱"; case .tactic: "📋"; default: "•"
        }
    }
}

struct StatBars: View {
    let stats: [TeamStats]
    let home: Club, away: Club
    var body: some View {
        let a = stats[0], b = stats[1]
        let poss = Double(a.possessionTicks) / Double(max(1, a.possessionTicks + b.possessionTicks))
        VStack(spacing: 8) {
            bar("Topa sahip olma", "%\(Int((poss * 100).rounded()))", "%\(Int(((1 - poss) * 100).rounded()))", poss)
            bar("Gol beklentisi (xG)", String(format: "%.2f", a.xg), String(format: "%.2f", b.xg), a.xg / max(0.01, a.xg + b.xg))
            bar("Şut (isabet)", "\(a.shots) (\(a.onTarget))", "\(b.shots) (\(b.onTarget))", Double(a.shots) / Double(max(1, a.shots + b.shots)))
            bar("Pas isabeti", "%\(pct(a))", "%\(pct(b))", Double(pct(a)) / Double(max(1, pct(a) + pct(b))))
            bar("Rakip yarıda top kazanma", "\(a.regainsOppHalf)", "\(b.regainsOppHalf)", Double(a.regainsOppHalf) / Double(max(1, a.regainsOppHalf + b.regainsOppHalf)))
            bar("Kondisyon", "%\(Int((a.endFitness * 100).rounded()))", "%\(Int((b.endFitness * 100).rounded()))", a.endFitness / max(0.01, a.endFitness + b.endFitness))
        }
        .padding().background(RoundedRectangle(cornerRadius: 16).fill(Theme.card))
    }
    func pct(_ s: TeamStats) -> Int { s.passes > 0 ? Int((Double(s.passesCompleted) / Double(s.passes) * 100).rounded()) : 0 }
    func bar(_ title: String, _ l: String, _ r: String, _ share: Double) -> some View {
        VStack(spacing: 3) {
            HStack { Text(l).bold(); Spacer(); Text(title).font(.caption).foregroundStyle(.secondary); Spacer(); Text(r).bold() }.font(.caption.monospaced())
            GeometryReader { g in
                HStack(spacing: 2) {
                    Rectangle().fill(Color(hex: home.colors.primary)).frame(width: max(2, g.size.width * share))
                    Rectangle().fill(Color(hex: away.colors.primary))
                }
            }
            .frame(height: 6).clipShape(Capsule())
        }
    }
}
