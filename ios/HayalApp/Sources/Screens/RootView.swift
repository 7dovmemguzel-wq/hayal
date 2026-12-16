import SwiftUI
import HayalCore

struct RootView: View {
    @EnvironmentObject var game: GameModel
    var body: some View {
        NavigationStack(path: $game.path) {
            StartView()
                .navigationDestination(for: Route.self) { r in
                    switch r {
                    case .clubPick(let mode): ClubPickView(mode: mode)
                    case .prep: PrepView()
                    case .match: MatchScreen()
                    case .result: ResultView()
                    }
                }
        }
    }
}

struct StartView: View {
    @EnvironmentObject var game: GameModel
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("HAYAL").font(.system(size: 44, weight: .black, design: .monospaced)).foregroundStyle(Theme.accent)
                    Text("Teknik direktörlük kariyerin burada başlıyor.").foregroundStyle(.secondary)
                }
                .padding(.top, 24)
                if let err = game.loadError { Text(err).foregroundStyle(Theme.bad) }
                Text("Nasıl başlamak istersin?").font(.title3.bold())
                ForEach(LeagueMode.allCases) { mode in
                    Button { game.path.append(.clubPick(mode)) } label: { ModeCard(mode: mode) }
                        .buttonStyle(.plain)
                        .disabled(!mode.available)
                }
                VStack(alignment: .leading, spacing: 6) {
                    Label("Online lig ve teknik direktör rütbesi", systemImage: "trophy.fill").font(.headline)
                    Text("Çevrimdışı kariyer tamamlandıktan sonra gelecek: Game Center ile giriş, maçlar sunucuda aynı motorla doğrulanır.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                .padding().frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 16).strokeBorder(.white.opacity(0.12)))
            }
            .padding()
        }
        .background(Theme.bg.ignoresSafeArea())
    }
}

struct ModeCard: View {
    let mode: LeagueMode
    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: mode.icon).font(.title2).frame(width: 44, height: 44)
                .background(Circle().fill(Theme.accent.opacity(mode.available ? 0.2 : 0.06)))
                .foregroundStyle(mode.available ? Theme.accent : .secondary)
            VStack(alignment: .leading, spacing: 3) {
                HStack {
                    Text(mode.title).font(.headline)
                    if !mode.available {
                        Text("SIRADAKİ ADIM").font(.caption2.bold()).padding(.horizontal, 6).padding(.vertical, 2)
                            .background(Capsule().fill(.white.opacity(0.1)))
                    }
                }
                Text(mode.subtitle).font(.subheadline).foregroundStyle(.secondary)
            }
            Spacer()
            Image(systemName: "chevron.right").foregroundStyle(.secondary)
        }
        .padding()
        .background(RoundedRectangle(cornerRadius: 16).fill(Theme.card))
        .opacity(mode.available ? 1 : 0.55)
    }
}

struct ClubPickView: View {
    @EnvironmentObject var game: GameModel
    let mode: LeagueMode
    var body: some View {
        List(game.world.clubs.sorted { $0.reputation > $1.reputation }) { c in
            Button { game.pick(club: c) } label: {
                HStack(spacing: 12) {
                    CrestView(club: c, size: 40)
                    VStack(alignment: .leading) {
                        Text(c.name).font(.headline)
                        Text("\(c.city) · \(c.identity.formation.rawValue) · \(c.identity.mentality.params.label)").font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    StarRating(value: c.reputation)
                }
            }
            .listRowBackground(Theme.card)
        }
        .scrollContentBackground(.hidden)
        .background(Theme.bg.ignoresSafeArea())
        .navigationTitle("Kulübünü seç")
    }
}

/// Basit, kodla çizilen arma (kulüp renkleri + kısaltma). Lisanslı/kopya görsel yok.
struct CrestView: View {
    let club: Club
    var size: CGFloat = 36
    var body: some View {
        ZStack {
            Shield().fill(Color(hex: club.colors.primary))
            Shield().stroke(Color(hex: club.colors.secondary), lineWidth: size * 0.07)
            Text(club.short).font(.system(size: size * 0.28, weight: .black, design: .monospaced))
                .foregroundStyle(Color(hex: club.colors.text))
        }
        .frame(width: size, height: size * 1.12)
    }
}

struct Shield: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.minY + r.height * 0.55))
        p.addQuadCurve(to: CGPoint(x: r.midX, y: r.maxY), control: CGPoint(x: r.maxX, y: r.maxY * 0.92))
        p.addQuadCurve(to: CGPoint(x: r.minX, y: r.minY + r.height * 0.55), control: CGPoint(x: r.minX, y: r.maxY * 0.92))
        p.closeSubpath()
        return p
    }
}

struct StarRating: View {
    let value: Double
    var body: some View {
        let stars = max(1, min(5, Int((value - 40) / 10)))
        HStack(spacing: 1) {
            ForEach(0..<5, id: \.self) { i in
                Image(systemName: i < stars ? "star.fill" : "star").font(.caption2)
                    .foregroundStyle(i < stars ? Theme.warn : .secondary)
            }
        }
    }
}
