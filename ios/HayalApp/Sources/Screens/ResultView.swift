import SwiftUI
import HayalCore

/// Maç sonu: istatistik, oyuncu puanları ve "Ne oldu?" (kanıtıyla, güven düzeyiyle).
struct ResultView: View {
    @EnvironmentObject var game: GameModel
    var body: some View {
        if let m = game.match, let r = m.result, let home = game.club, let away = game.opponent {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack {
                        CrestView(club: home, size: 48)
                        Spacer()
                        Text("\(r.score[0]) - \(r.score[1])").font(.system(size: 40, weight: .black, design: .monospaced))
                        Spacer()
                        CrestView(club: away, size: 48)
                    }
                    StatBars(stats: r.stats, home: home, away: away)
                    Text("Ne oldu?").font(.title3.bold())
                    ForEach(explainMatch(r, side: 0, startTactic: game.tactic), id: \.self) { o in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Circle().fill(o.tone == .good ? Theme.accent : o.tone == .bad ? Theme.bad : .gray).frame(width: 8, height: 8)
                                Text(o.title).font(.subheadline.bold())
                                Spacer()
                                Text(o.confidence.rawValue).font(.caption2).padding(.horizontal, 6).padding(.vertical, 2).background(Capsule().fill(.white.opacity(0.1)))
                            }
                            Text(o.evidence).font(.caption).foregroundStyle(.secondary)
                        }
                        .padding().background(RoundedRectangle(cornerRadius: 12).fill(Theme.card))
                    }
                    Text(ANALYSIS_CAVEAT).font(.caption2).foregroundStyle(.secondary)
                    Text("Oyuncu puanları").font(.title3.bold())
                    ForEach(r.players.filter { $0.side == 0 && $0.minutes > 0 }.sorted { $0.rating > $1.rating }, id: \.playerId) { p in
                        HStack {
                            Text(game.world.players[p.playerId]?.name ?? p.playerId).font(.subheadline)
                            Spacer()
                            if p.goals > 0 { Text(String(repeating: "⚽", count: p.goals)) }
                            Text(String(format: "%.1f", p.rating)).font(.subheadline.monospaced().bold())
                                .foregroundStyle(p.rating >= 7 ? Theme.accent : p.rating < 6 ? Theme.bad : .white)
                        }
                    }
                    Button { game.match = nil; game.path = [] } label: {
                        Text("ANA MENÜ").font(Theme.pixelFont).frame(maxWidth: .infinity).padding()
                            .background(RoundedRectangle(cornerRadius: 14).fill(Theme.accent)).foregroundStyle(.black)
                    }
                }
                .padding()
            }
            .background(Theme.bg.ignoresSafeArea())
            .navigationTitle("Maç sonu")
            .navigationBarBackButtonHidden(true)
        }
    }
}
