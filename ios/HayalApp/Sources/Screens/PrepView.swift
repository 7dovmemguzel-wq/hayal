import SwiftUI
import HayalCore

/// Maç öncesi: rakip raporu, ilk 11 ve taktik. Her talimatın motordaki etkisi tablodan açıklanır.
struct PrepView: View {
    @EnvironmentObject var game: GameModel
    @State private var swapFrom: Int?

    var body: some View {
        if let club = game.club, let opp = game.opponent, let lineup = game.lineup {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack {
                        CrestView(club: club, size: 44)
                        Text("vs").font(.headline).foregroundStyle(.secondary)
                        CrestView(club: opp, size: 44)
                        VStack(alignment: .leading) {
                            Text(opp.name).font(.headline)
                            Text("Rakip kimliği: \(describeTactic(opp.identity))").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    issues(club: club, lineup: lineup)
                    FormationBoard(club: club, players: game.players(club), lineup: lineup, formation: game.tactic.formation, selected: swapFrom) { i in
                        tapSlot(i)
                    }
                    if swapFrom != nil {
                        Text("Yer değiştirmek için ikinci oyuncuya ya da yedeklerden birine dokun.").font(.footnote).foregroundStyle(Theme.warn)
                    }
                    BenchList(players: game.players(club), lineup: lineup) { benchIdx in
                        if let s = swapFrom { swap(slot: s, bench: benchIdx) }
                    }
                    TacticEditor(tactic: $game.tactic, onFormation: { game.setFormation($0) })
                    Button { game.startMatch() } label: {
                        Text("MAÇA BAŞLA").font(Theme.pixelFont).frame(maxWidth: .infinity).padding()
                            .background(RoundedRectangle(cornerRadius: 14).fill(Theme.accent)).foregroundStyle(.black)
                    }
                    .disabled(!validateLineup(game.players(club), lineup, game.tactic.formation).filter { $0.level == .error }.isEmpty)
                }
                .padding()
            }
            .background(Theme.bg.ignoresSafeArea())
            .navigationTitle("Maç hazırlığı")
            .navigationBarTitleDisplayMode(.inline)
        }
    }

    @ViewBuilder func issues(club: Club, lineup: Lineup) -> some View {
        let list = validateLineup(game.players(club), lineup, game.tactic.formation)
        if !list.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                ForEach(list, id: \.self) { i in
                    Label(i.text, systemImage: i.level == .error ? "xmark.octagon.fill" : "exclamationmark.triangle.fill")
                        .font(.caption).foregroundStyle(i.level == .error ? Theme.bad : Theme.warn)
                }
            }
        }
    }

    func tapSlot(_ i: Int) {
        guard var lu = game.lineup else { return }
        if let s = swapFrom {
            if s != i { lu.slots.swapAt(s, i); game.lineup = lu }
            swapFrom = nil
        } else { swapFrom = i }
    }

    func swap(slot: Int, bench: Int) {
        guard var lu = game.lineup, bench < lu.bench.count else { return }
        let out = lu.slots[slot]
        lu.slots[slot] = lu.bench[bench]
        lu.bench[bench] = out
        game.lineup = lu
        swapFrom = nil
    }
}

struct FormationBoard: View {
    let club: Club
    let players: [Player]
    let lineup: Lineup
    let formation: FormationId
    let selected: Int?
    let onTap: (Int) -> Void

    var body: some View {
        let slots = FORMATIONS[formation]!
        let byId = Dictionary(uniqueKeysWithValues: players.map { ($0.id, $0) })
        GeometryReader { geo in
            ZStack {
                PitchBackdrop()
                ForEach(0..<11, id: \.self) { i in
                    let s = slots[i]
                    let p = byId[lineup.slots[i]]
                    VStack(spacing: 2) {
                        PixelPlayerIcon(primary: Color(hex: club.colors.primary), secondary: Color(hex: club.colors.secondary), keeper: s.role == .GK)
                            .frame(width: 26, height: 34)
                            .overlay(RoundedRectangle(cornerRadius: 4).stroke(selected == i ? Theme.warn : .clear, lineWidth: 2))
                        Text(p.map { shortName($0.name) } ?? "—").font(.system(size: 10, weight: .bold, design: .monospaced))
                            .lineLimit(1).fixedSize()
                        Text(s.label).font(.system(size: 8, weight: .semibold)).foregroundStyle(.secondary)
                    }
                    .position(x: s.lat * geo.size.width, y: (1 - s.depth) * geo.size.height * 0.92 + 4)
                    .onTapGesture { onTap(i) }
                }
            }
        }
        .frame(height: 380)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    func shortName(_ n: String) -> String { n.split(separator: " ").last.map(String.init) ?? n }
}

struct PitchBackdrop: View {
    var body: some View {
        Canvas { ctx, size in
            for i in 0..<10 {
                let r = CGRect(x: 0, y: size.height * CGFloat(i) / 10, width: size.width, height: size.height / 10)
                ctx.fill(Path(r), with: .color(i % 2 == 0 ? Color(red: 0.13, green: 0.42, blue: 0.22) : Color(red: 0.15, green: 0.46, blue: 0.24)))
            }
            let line = GraphicsContext.Shading.color(.white.opacity(0.5))
            ctx.stroke(Path(CGRect(x: 6, y: 6, width: size.width - 12, height: size.height - 12)), with: line, lineWidth: 1.5)
            ctx.stroke(Path(CGRect(x: size.width * 0.2, y: size.height - 6 - size.height * 0.16, width: size.width * 0.6, height: size.height * 0.16)), with: line, lineWidth: 1.5)
            ctx.stroke(Path(CGRect(x: size.width * 0.2, y: 6, width: size.width * 0.6, height: size.height * 0.16)), with: line, lineWidth: 1.5)
            var mid = Path(); mid.move(to: CGPoint(x: 6, y: size.height / 2)); mid.addLine(to: CGPoint(x: size.width - 6, y: size.height / 2))
            ctx.stroke(mid, with: line, lineWidth: 1.5)
        }
    }
}

struct BenchList: View {
    let players: [Player]
    let lineup: Lineup
    let onTap: (Int) -> Void
    var body: some View {
        let byId = Dictionary(uniqueKeysWithValues: players.map { ($0.id, $0) })
        VStack(alignment: .leading, spacing: 6) {
            Text("Yedekler").font(.headline)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack {
                    ForEach(Array(lineup.bench.enumerated()), id: \.offset) { idx, id in
                        if let p = byId[id] {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(p.role.rawValue).font(.caption2.bold()).foregroundStyle(Theme.accent)
                                Text(p.name).font(.caption).lineLimit(1)
                                Text("Güç \(Int(overall(p).rounded()))").font(.caption2).foregroundStyle(.secondary)
                            }
                            .padding(8).frame(width: 110, alignment: .leading)
                            .background(RoundedRectangle(cornerRadius: 10).fill(Theme.card))
                            .onTapGesture { onTap(idx) }
                        }
                    }
                }
            }
        }
    }
}

struct TacticEditor: View {
    @Binding var tactic: TacticPreset
    let onFormation: (FormationId) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Taktik").font(.headline)
            Picker("Diziliş", selection: Binding(get: { tactic.formation }, set: { onFormation($0) })) {
                ForEach(FormationId.allCases, id: \.self) { Text($0.rawValue).tag($0) }
            }.pickerStyle(.segmented)
            row("Anlayış", $tactic.mentality, Mentality.allCases, { $0.params.label }, tactic.mentality.params.desc)
            row("Pres", $tactic.pressing, Pressing.allCases, { $0.params.label }, tactic.pressing.params.desc)
            row("Savunma hattı", $tactic.line, LineHeight.allCases, { $0.params.label }, tactic.line.params.desc)
            row("Pas", $tactic.passing, PassStyle.allCases, { $0.params.label }, tactic.passing.params.desc)
            row("Genişlik", $tactic.width, Width.allCases, { $0.params.label }, tactic.width.params.desc)
        }
        .padding().background(RoundedRectangle(cornerRadius: 16).fill(Theme.card))
    }

    func row<T: Hashable>(_ title: String, _ sel: Binding<T>, _ all: [T], _ label: @escaping (T) -> String, _ desc: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.subheadline.bold())
            Picker(title, selection: sel) { ForEach(all, id: \.self) { Text(label($0)).tag($0) } }.pickerStyle(.segmented)
            Text(desc).font(.caption).foregroundStyle(.secondary)
        }
    }
}
