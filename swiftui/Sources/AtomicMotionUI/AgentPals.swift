import QuartzCore
import SwiftUI
import UIKit

/// A slim black pill with a ring of little liquid animals, turning like cover flow.
///
/// Swipe, tap a neighbour or use the arrow keys to bring one to the middle. Tap the one in
/// the middle, or press Return, and the pill draws into a circle while the pal breaks into
/// drops that race round it like water loading, then pours back together and listens,
/// thinks with its glasses on, has an idea and gets to work. Tap again, or press Escape,
/// to choose another.
///
/// Every number here follows the React component of the same name: units are the same
/// (`cqw` is one percent of the agent's box), curves and timings are verbatim.
public struct AgentPals: View {
    @StateObject private var model = PalsModel()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @FocusState private var focused: Bool

    /// The system setting, or the debug flag that makes the web's reduced-motion still frames comparable.
    private var reduced: Bool {
        #if DEBUG
        if UserDefaults.standard.bool(forKey: "AgentPalsQAReduce") { return true }
        #endif
        return reduceMotion
    }

    public init() {}

    public var body: some View {
        TimelineView(.animation(paused: reduced && model.quiet)) { timeline in
            GeometryReader { geo in
                let zoom = max(0, min(1, (geo.size.width - 32) / PalsConst.pillWidth))
                let _ = model.advance(reduced: reduced, zoom: zoom, tick: timeline.date)
                let lay = model.layout
                ZStack {
                    PalsPill(model: model, tick: timeline.date)
                        .frame(width: lay.width, height: lay.height)
                        .contentShape(Capsule(style: .circular))
                        .scaleEffect(zoom)
                        .position(x: geo.size.width / 2, y: geo.size.height / 2)
                }
                .frame(width: geo.size.width, height: geo.size.height)
                .contentShape(Rectangle())
                .coordinateSpace(name: "agentPalsRoot")
                .gesture(drag(center: CGPoint(x: geo.size.width / 2, y: geo.size.height / 2), zoom: zoom))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .focusable()
        .focused($focused)
        .focusEffectDisabled()
        .onKeyPress(keys: [.return, .space, .escape, .leftArrow, .rightArrow], phases: [.down, .repeat]) { press in
            model.key(press.key, reduced: reduced)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(model.accessibilityText)
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { model.choose(!model.picked, reduced: reduced) }
        .accessibilityAdjustableAction { direction in
            guard !model.picked else { return }
            model.step(direction == .increment ? 1 : -1, reduced: reduced)
        }
        .onAppear {
            #if DEBUG
            model.qaStart(reduced: reduced)
            #endif
        }
    }

    private func drag(center: CGPoint, zoom: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 0, coordinateSpace: .named("agentPalsRoot"))
            .onChanged { value in
                focused = true
                let local = CGPoint(
                    x: (value.location.x - center.x) / max(zoom, 0.0001),
                    y: (value.location.y - center.y) / max(zoom, 0.0001)
                )
                let startLocal = CGPoint(
                    x: (value.startLocation.x - center.x) / max(zoom, 0.0001),
                    y: (value.startLocation.y - center.y) / max(zoom, 0.0001)
                )
                model.pointerMoved(start: startLocal, dx: local.x - startLocal.x, reduced: reduced)
            }
            .onEnded { _ in
                model.pointerUp(reduced: reduced)
            }
    }
}

// MARK: - Constants

private enum PalsConst {
    static let pillWidth: CGFloat = 380
    static let pillHeight: CGFloat = 162
    static let circleSize: CGFloat = 220
    static let circle: CGFloat = 80
    static let step: Double = 100
    static let sideX: Double = 96
    static let farX: Double = 60
    static let grow: Double = 0.3
    static let start = 0
    static let stateSeconds: Double = 4.6
    static let doing: [PalState: String] = [
        .idle: "", .listening: " is listening", .thinking: " is thinking",
        .idea: " has an idea", .working: " is working",
    ]
    static let states: [PalState] = [.listening, .thinking, .idea, .working]
    static let snapDuration: Double = 0.72
    static let n = 9
    static let arm = 5
    static let tempo: Double = 0.62
    static let gather: Double = 0.6
    static let floor: Double = 0.58
    static let pop = 8
    static let burst: Double = 2.5
    static let orbitR: Double = 1.72
    static let orbitY: Double = 0.2
    static let dot: Double = 19
    static let pull: Double = 0.8
    static let unit: Double = 40
    static let lens: Double = 12.5
    static let ink = Color(red: 0x17 / 255, green: 0x17 / 255, blue: 0x1C / 255)
    /// The agent box is 112% of the 80pt slot.
    static let agentBox: Double = 80 * 1.12
}

private enum PalState: Hashable { case idle, listening, thinking, idea, working }

private let jsPi = Double.pi

private func hex(_ v: UInt32, _ a: Double = 1) -> Color {
    Color(
        .sRGB,
        red: Double((v >> 16) & 0xFF) / 255,
        green: Double((v >> 8) & 0xFF) / 255,
        blue: Double(v & 0xFF) / 255,
        opacity: a
    )
}

/// JavaScript's Math.round: halves go up.
private func jsRound(_ x: Double) -> Double { (x + 0.5).rounded(.down) }
private func sign(_ x: Double) -> Double { x > 0 ? 1 : (x < 0 ? -1 : 0) }
private func clamp01(_ x: Double) -> Double { min(1, max(0, x)) }

private func smooth(_ a: Double, _ b: Double, _ x: Double) -> Double {
    let s = clamp01((x - a) / (b - a))
    return s * s * (3 - 2 * s)
}

private func wrap(_ d: Double, _ n: Double) -> Double {
    let a = (d + n / 2).truncatingRemainder(dividingBy: n)
    return ((a + n) .truncatingRemainder(dividingBy: n)) - n / 2
}

private func indexAt(_ track: Double, count: Int) -> Int {
    let r = Int(jsRound(-track / PalsConst.step))
    return ((r % count) + count) % count
}

private func hash(_ n: Double) -> Double {
    let s = sin(n * 12.9898) * 43758.5453
    return s - s.rounded(.down)
}

private func now(_ t: Double, _ speed: Double, _ sharp: Double = 10, _ phase: Double = 0) -> Double {
    pow(max(0, sin(t * speed + phase)), sharp)
}

private func breath(_ t: Double) -> Double { 1 + 0.025 * sin(t * 1.4) }

private func cubicBezier(_ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double, _ x: Double) -> Double {
    if x <= 0 { return 0 }
    if x >= 1 { return 1 }
    func bez(_ t: Double, _ a: Double, _ b: Double) -> Double {
        let u = 1 - t
        return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t
    }
    func dBez(_ t: Double, _ a: Double, _ b: Double) -> Double {
        let u = 1 - t
        return 3 * u * u * a + 6 * u * t * (b - a) + 3 * t * t * (1 - b)
    }
    var t = x
    for _ in 0..<8 {
        let e = bez(t, x1, x2) - x
        if abs(e) < 1e-6 { return bez(t, y1, y2) }
        let d = dBez(t, x1, x2)
        if abs(d) < 1e-6 { break }
        t -= e / d
    }
    var lo = 0.0, hi = 1.0
    t = x
    for _ in 0..<40 {
        let v = bez(t, x1, x2)
        if abs(v - x) < 1e-6 { break }
        if v < x { lo = t } else { hi = t }
        t = (lo + hi) / 2
    }
    return bez(t, y1, y2)
}

// MARK: - Pose

/// x, y in -1...1 (y down), scale, blur from 0 (sharp) to 1 (soft), and stretch: above 1 the
/// drop pulls out sideways, below 1 it pulls out upright.
private struct Pose {
    var x: Double
    var y: Double
    var s: Double
    var b: Double
    var w: Double = 1
}

private func square() -> Pose { Pose(x: 0, y: 0, s: 1, b: 0) }

private let headTable: [(Double, Double, Double)] = [
    (0, 0.12, 1.32), (-0.3, 0.16, 1.06), (0.3, 0.16, 1.06), (-0.15, 0.4, 0.96), (0.15, 0.4, 0.96),
]

private func head(_ i: Int, _ t: Double, wide: Double = 1, y: Double = 0) -> Pose {
    let (hx, hy, s) = headTable[i]
    return Pose(x: hx * (i == 0 ? 1 : wide), y: hy + y, s: s * breath(t), b: 0, w: i == 0 ? wide : 1)
}

/// Where a pal's two little eyes sit: the drop each follows, the offset from its centre and a size.
private struct EyeSpec { let drop: Int; let dx: Double; let dy: Double; let size: Double }

private struct Mood {
    let id: String
    let label: String
    let eyes: [EyeSpec]
    let at: (Int, Double) -> Pose
    let paints: [Color]
    let hats: (Double, Double, Double)?
}

private let moods: [Mood] = [
    Mood(
        id: "bunny", label: "Bunny",
        eyes: [EyeSpec(drop: 2, dx: -0.15, dy: 0, size: 1), EyeSpec(drop: 2, dx: 0.15, dy: 0, size: 1)],
        at: { i, t in
            let puff = breath(t)
            if i < 2 {
                let side: Double = i % 2 == 1 ? 1 : -1
                let twitch = side > 0 ? 0.05 * now(t, 0.7, 12) : 0
                return Pose(x: side * (0.22 + twitch), y: -0.53 - twitch, s: 0.76, b: 0, w: 0.74)
            }
            let body: [(Double, Double, Double, Double)] = [
                (0, -0.1, 1.55, 1.05), (-0.22, -0.04, 1.1, 1), (0.22, -0.04, 1.1, 1),
                (0, 0.36, 1.15, 1.2), (0, 0.46, 1, 1), (-0.22, 0.58, 0.62, 1.1), (0.22, 0.58, 0.62, 1.1),
            ]
            let (x, y, sc, w) = body[i - 2]
            return Pose(x: x, y: y, s: i < 7 ? sc * puff : sc, b: 0, w: w)
        },
        paints: [hex(0x9CCBFF), hex(0xFFFFFF), hex(0x6FAEFF), hex(0xE3F1FF)],
        hats: nil
    ),
    Mood(
        id: "cat", label: "Kitty",
        eyes: [EyeSpec(drop: 3, dx: -0.13, dy: -0.02, size: 0.8), EyeSpec(drop: 3, dx: 0.13, dy: -0.02, size: 0.8)],
        at: { i, t in
            let bob = 0.03 * sin(t * 1.4)
            let flick = 0.04 * now(t, 0.6, 12)
            let cat: [(Double, Double, Double, Double)] = [
                (0, 0.32, 1.52, 1.02), (-0.3, 0.3, 0.98, 1), (0.3, 0.3, 0.98, 1),
                (0, -0.12, 1.08, 1.02), (0, 0.06, 1.24, 1),
                (-0.24 - flick, -0.5 - flick, 0.52, 0.6), (0.24, -0.5, 0.52, 0.6),
                (0.72, 0.46 + bob, 0.82, 1), (0, -0.22, 0.9, 1.15),
            ]
            let (x, y, sc, w) = cat[i]
            return Pose(x: x, y: y, s: i < 5 ? sc * breath(t) : sc, b: 0, w: w)
        },
        paints: [hex(0xFF7A3D), hex(0xFFE0B8), hex(0xF2551E), hex(0xFFB36B)],
        hats: (0, -0.33, 0.9)
    ),
    Mood(
        id: "bear", label: "Bear",
        eyes: [EyeSpec(drop: 4, dx: -0.16, dy: -0.02, size: 1), EyeSpec(drop: 4, dx: 0.16, dy: -0.02, size: 1)],
        at: { i, t in
            if i >= 4 { return head(i - 4, t, wide: 1.05) }
            let side: Double = i % 2 == 1 ? 1 : -1
            let wiggle = 0.03 * now(t, 0.55, 8, side > 0 ? 0.4 : 0)
            return i < 2
                ? Pose(x: side * (0.46 + wiggle), y: -0.44 - wiggle, s: 0.66, b: 0)
                : Pose(x: side * 0.38, y: -0.34, s: 0.66, b: 0)
        },
        paints: [hex(0xC27A45), hex(0xF7D9B5), hex(0x9E5A2C), hex(0xE5A774)],
        hats: (0, -0.4, 1.1)
    ),
    Mood(
        id: "frog", label: "Frog",
        eyes: [EyeSpec(drop: 0, dx: 0, dy: 0.02, size: 1.1), EyeSpec(drop: 1, dx: 0, dy: 0.02, size: 1.1)],
        at: { i, t in
            let side: Double = i % 2 == 1 ? 1 : -1
            let blink = now(t, 0.5, 30)
            if i < 2 { return Pose(x: side * 0.4, y: -0.3 + 0.05 * blink, s: 0.8, b: 0, w: 1 + 0.9 * blink) }
            if i < 4 { return Pose(x: side * 0.36, y: -0.14, s: 0.7, b: 0) }
            let face: [(Double, Double, Double, Double)] = [
                (0, 0.16, 1.4, 1.6), (-0.42, 0.18, 0.95, 1), (0.42, 0.18, 0.95, 1),
                (-0.2, 0.32, 0.9, 1.3), (0.2, 0.32, 0.9, 1.3),
            ]
            let (x, y, sc, w) = face[i - 4]
            return Pose(x: x, y: y, s: sc * breath(t), b: 0, w: w)
        },
        paints: [hex(0x2FC47A), hex(0xD2FFE0), hex(0x13A35E), hex(0x7FE6A0)],
        hats: (0.4, -0.3, 1)
    ),
    Mood(
        id: "fish", label: "Fish",
        eyes: [EyeSpec(drop: 2, dx: -0.06, dy: -0.05, size: 1)],
        at: { i, t in
            let bob = 0.03 * sin(t * 1.1)
            let swish = 0.06 * sin(t * 2.2)
            let fish: [(Double, Double, Double, Double)] = [
                (-0.08, 0, 1.25, 1.35), (0.14, 0, 1.08, 1.2), (-0.32, 0.02, 0.96, 1),
                (-0.44, 0.02, 0.66, 1), (0.02, -0.28, 0.5, 1.3), (0.02, 0.24, 0.52, 1.2),
                (0.4, 0, 0.6, 1), (0.5, -0.17, 0.56, 1), (0.5, 0.17, 0.56, 1),
            ]
            let (x, y, s, w) = fish[i]
            let tail = i >= 6 ? swish * (i == 6 ? 0.5 : 1) : 0
            return Pose(x: x, y: y + bob + tail, s: i < 3 ? s * breath(t) : s, b: 0, w: w)
        },
        paints: [hex(0xFF4FA3), hex(0xFFD1E8), hex(0xE0328A), hex(0xFF9CCD)],
        hats: (0.22, -0.3, 0.85)
    ),
]

private let order = ["cat", "frog", "bunny", "bear", "fish"]
private let count = order.count
private func moodIndex(_ id: String) -> Int { max(0, moods.firstIndex { $0.id == id } ?? 0) }

// MARK: - Cover-flow pose

private struct SlotPose {
    var x: Double
    var scale: Double
    var rotateY: Double
    var light: Double
    var z: Double
}

private func slotPose(_ d: Double) -> SlotPose {
    let a = abs(d)
    let sg = sign(d)
    let near = min(a, 1)
    let far = max(a - 1, 0)
    return SlotPose(
        x: sg * (near * PalsConst.sideX + far * PalsConst.farX),
        scale: 1 - near * 0.2 - min(far, 2) * 0.1,
        rotateY: -sg * (near * 50 + min(far, 2) * 6),
        light: (1 - near * 0.4 - min(far, 1) * 0.35) * (1 - max(0, min(1, (a - 1.9) / 0.4))),
        z: 100 - jsRound(a * 10)
    )
}

// MARK: - Drop motion

private func turn(_ p: Pose, _ px: Double, _ py: Double, _ angle: Double) -> Pose {
    let c = cos(angle)
    let s = sin(angle)
    let dx = p.x - px
    let dy = p.y - py
    return Pose(x: px + dx * c - dy * s, y: py + dx * s + dy * c, s: p.s, b: p.b, w: p.w)
}

private func lean(_ p: Pose, _ angle: Double) -> Pose { turn(p, 0, PalsConst.floor, angle) }

private func squash(_ p: Pose, _ sy: Double, _ lift: Double = 0) -> Pose {
    Pose(x: p.x / sqrt(sy), y: PalsConst.floor + (p.y - PalsConst.floor) * sy - lift, s: p.s, b: p.b, w: p.w)
}

private func earTurn(_ p: Pose, _ angle: Double) -> Pose { turn(p, sign(p.x) * 0.2, -0.24, angle) }
private func isTop(_ p: Pose) -> Bool { p.y < -0.2 }

private func act(_ state: PalState, _ p: Pose, _ i: Int, _ t: Double) -> Pose {
    switch state {
    case .idle:
        return p
    case .listening:
        let word = abs(sin(t * 4.2) * sin(t * 1.6 + 0.6))
        var q = Pose(x: p.x, y: p.y, s: p.s * (1 + 0.04 * word), b: p.b, w: p.w)
        if isTop(p) {
            if p.x < 0 { q = earTurn(q, -0.6 - 0.08 * sin(t * 1.2)) } else { q.y -= 0.04 + 0.04 * word }
        }
        return lean(q, 0.1 + 0.02 * sin(t * 0.9))
    case .thinking:
        let sway = sin(t * 1.7)
        let lag = sin(t * 1.7 - 0.9)
        var q = isTop(p) ? earTurn(p, 0.32 * lag) : p
        q = squash(q, 1 - 0.03 * (1 - abs(sway)))
        return lean(q, 0.13 * sway)
    case .idea:
        let up = pow(max(0, sin(t * 3.4)), 2)
        let down = pow(max(0, -sin(t * 3.4)), 4)
        if i == PalsConst.pop { return Pose(x: 0, y: -0.98 - 0.04 * up, s: 0.25 + 0.35 * up, b: 0) }
        var q = squash(p, 1 + 0.2 * up - 0.16 * down, 0.18 * up)
        if isTop(p) { q.y -= 0.08 * up }
        return q
    case .working:
        let bob = sin(t * 5)
        var q = squash(p, 1 - 0.03 * (0.5 + 0.5 * bob))
        if isTop(p) { q.y += 0.03 * sin(t * 5 + (p.x < 0 ? 0 : jsPi)) }
        return q
    }
}

private func orbit(_ i: Int, _ tau: Double) -> Pose {
    let out = smooth(0, 0.45, tau)
    let home = smooth(1.85, 2.45, tau)
    let r = PalsConst.orbitR * out * (1 - home)
    let angle = -jsPi / 2 + 4.4 * tau - Double(i) * 0.27 * out
    let s = (0.95 - Double(i) * 0.05) * (1 - 0.3 * home)
    return Pose(x: r * cos(angle), y: PalsConst.orbitY * out * (1 - home) + r * sin(angle), s: s, b: 0, w: 1)
}

private final class Drops {
    var burstAt = -Double.infinity
    var current: Int
    var changedAt = -Double.infinity
    var state: PalState = .idle
    var stateAt = -Double.infinity
    var pose: [Pose]
    let speed: [Double]
    let curve: [Double]
    let phase: [Double]
    var out: [Pose]
    let wander: Double

    init(mood: String, wander: Double = 0.018) {
        self.wander = wander
        current = moodIndex(mood)
        pose = (0..<PalsConst.n).map { moods[moodIndex(mood)].at($0, 0) }
        speed = (0..<PalsConst.n).map { 1.3 + 1.4 * hash(Double($0 + 31)) }
        curve = (0..<PalsConst.n).map { (hash(Double($0 + 53)) - 0.5) * 1.1 }
        phase = (0..<PalsConst.n).map { hash(Double($0 + 97)) * jsPi * 2 }
        out = pose
    }

    func setMood(_ id: String, _ t: Double) {
        let next = moodIndex(id)
        if next == current { return }
        current = next
        changedAt = t
    }

    func setState(_ next: PalState, _ t: Double) {
        if next == state { return }
        state = next
        stateAt = t
    }

    func burst(_ t: Double) { burstAt = t }

    func scattered(_ t: Double) -> Double {
        let tau = t - burstAt
        if tau < 0 || tau > PalsConst.burst + 0.6 { return 0 }
        return smooth(0, 0.25, tau) * (1 - smooth(PalsConst.burst - 0.05, PalsConst.burst + 0.6, tau))
    }

    func step(_ t: Double, _ dt: Double) -> [Pose] {
        let gathering = dt >= 0 && t - changedAt < PalsConst.gather
        let bursting = dt >= 0 && t - burstAt < PalsConst.burst
        let shape = moods[current].at
        let at: (Int) -> Pose
        if bursting {
            at = { orbit($0, t - self.burstAt) }
        } else if gathering {
            at = { _ in square() }
        } else if state == .idle {
            at = { shape($0, t) }
        } else {
            let st = state
            at = { act(st, shape($0, t), $0, t * PalsConst.tempo) }
        }
        let follow: Double = bursting
            ? 7
            : (state == .idle ? 1 : 1 + 4 * min(1, max(0, (t - stateAt) / 1.2)))
        let w = dt < 0 ? 0 : wander
        for i in 0..<PalsConst.n {
            let target = at(i)
            var p = pose[i]
            let k = dt < 0 ? 1 : 1 - exp(-dt * speed[i] * follow)
            let dx = target.x - p.x
            let dy = target.y - p.y
            p.x += (dx - dy * curve[i]) * k
            p.y += (dy + dx * curve[i]) * k
            p.s += (target.s - p.s) * k
            p.b += (target.b - p.b) * k
            p.w += (target.w - p.w) * k
            pose[i] = p
            out[i] = Pose(
                x: p.x + w * sin(t * 1.3 + phase[i]),
                y: p.y + w * cos(t * 1.1 + phase[i] * 1.7),
                s: p.s, b: p.b, w: p.w
            )
        }
        return out
    }
}

// MARK: - Liquid agent (paint loop)

private let gazeTable: [PalState: (Double, Double, Double, Double)] = [
    .idle: (0, 0, 1, 1),
    .listening: (0, -0.035, 1, 1.1),
    .thinking: (0.045, -0.045, 0.9, 1),
    .idea: (0, -0.02, 0.32, 1.12),
    .working: (0, 0.035, 0.75, 1),
]

private struct Prop {
    var x = 0.0, y = 0.0, o = 0.0, sx = 1.0, sy = 1.0, r = 0.0
}

private struct Paw {
    var x = 0.0, y = 0.0, scale = 1.0, reach = 0.0
}

private struct SceneOut {
    var paw: Paw?
    var gaze: (Double, Double)?
}

private struct EyeDraw { var x = 0.0, y = 0.0, sx = 0.0, sy = 0.0, op = 1.0 }
private struct LensDraw { var x = 0.0, y = 0.0, scale = 1.0, op = 0.0 }
private struct BridgeDraw { var x = 0.0, y = 0.0, angle = 0.0, sx = 1.0, op = 0.0 }
private struct ArmDraw { var x = 0.0, y = 0.0, size = 0.0 }

private let seeds: [Double] = [-0.42, 0, 0.42]
private let fieldY = 0.7

private final class PalAgent {
    let id: String
    let mood: Mood
    let drops: Drops
    var acting: PalState = .idle
    var poses: [Pose]
    var eyeDraw: [EyeDraw]
    var lensDraw: [LensDraw]
    var bridge = BridgeDraw()
    var armDraw = [ArmDraw](repeating: ArmDraw(), count: PalsConst.arm)
    var parts: [String: [Prop]] = [:]
    var tongue = Prop()
    var tongueGeom = (mx: 0.0, my: 0.0, angle: 0.0, length: 0.0)
    let sizes: [Double] = [0.95, 1.05]
    let focus = 1.1
    var propState: PalState = .idle
    var propBurst = 0

    private var spots: [[Double]]
    private var lenses: [[Double]]
    private var glassesOn = false
    private var glassesAt = -Double.infinity
    private var working = false
    private var workAt = -Double.infinity
    private var placed = false

    init(id: String) {
        self.id = id
        mood = moods[moodIndex(id)]
        drops = Drops(mood: id)
        poses = (0..<PalsConst.n).map { moods[moodIndex(id)].at($0, 0) }
        eyeDraw = mood.eyes.map { _ in EyeDraw() }
        lensDraw = mood.eyes.map { _ in LensDraw() }
        spots = mood.eyes.map { _ in [0, 0, 1, 1] }
        lenses = mood.eyes.map { _ in [0, 0] }
        switch id {
        case "bunny":
            parts["field"] = [Prop()]
            parts["seed"] = [Prop(), Prop(), Prop()]
            parts["drop"] = [Prop(), Prop(), Prop()]
            parts["can"] = [Prop()]
        case "cat":
            parts["mouse"] = [Prop()]
        case "bear":
            parts["brick"] = [Prop(), Prop(), Prop(), Prop()]
        case "frog":
            parts["fly"] = [Prop()]
        default:
            parts["bubble"] = [Prop(), Prop(), Prop()]
        }
        if mood.hats != nil { parts["hat"] = [Prop()] }
    }

    func color(forDrop i: Int) -> Color {
        mood.paints[(i + Int((hash(Double(i * 3)) * 2).rounded(.down))) % mood.paints.count]
    }

    func dropSize(_ i: Int) -> Double { sizes[0] + (sizes[1] - sizes[0]) * hash(Double(i + 7)) }

    // MARK: scene helpers

    private func place(
        _ key: String, _ i: Int, _ x: Double, _ y: Double, _ o: Double,
        _ sx: Double = 1, _ sy: Double? = nil, _ r: Double = 0
    ) {
        guard var list = parts[key], i < list.count else { return }
        list[i] = Prop(x: x, y: y, o: o, sx: sx, sy: sy ?? sx, r: r)
        parts[key] = list
    }

    private func garden(u: Double, t: Double, shown: Double) -> SceneOut {
        let field = smooth(0, 0.3, u)
        place("field", 0, 0, fieldY, shown * field, 0.85 + 0.15 * field)
        let at = smooth(1.15, 1.4, u) + smooth(1.75, 2, u)
        let target = seeds[0] + 0.42 * at
        let rise = smooth(0.15, 0.6, u)
        let tilt = -0.6 * smooth(0.45, 0.75, u) + 0.06 * sin(t * 2.4) * smooth(0.75, 1, u)
        let big = 1.6
        func turned(_ dx: Double, _ dy: Double) -> (Double, Double) {
            ((dx * cos(tilt) - dy * sin(tilt)) * big, (dx * sin(tilt) + dy * cos(tilt)) * big)
        }
        let (tipX, tipY) = turned(-7.04, -1.76)
        let cx = target - tipX / PalsConst.unit + 0.02
        let cy = 0.16 + 0.4 * (1 - rise)
        place("can", 0, cx, cy, shown * smooth(0.1, 0.3, u), big, big, tilt)
        let (hx, hy) = turned(1.28, -4.88)
        let sx = cx + tipX / PalsConst.unit
        let sy = cy + tipY / PalsConst.unit
        let pour = smooth(0.7, 0.85, u) * shown
        for k in 0..<3 {
            let ph = (u * 2.2 + Double(k) / 3).truncatingRemainder(dividingBy: 1)
            place(
                "drop", k, sx - 0.02 * ph, sy + (fieldY - 0.1 - sy) * ph * ph,
                pour * smooth(0, 0.1, ph) * (1 - smooth(0.8, 1, ph))
            )
        }
        for k in 0..<3 {
            let grow = smooth(0.85 + 0.6 * Double(k), 1.35 + 0.6 * Double(k), u)
            let sway = 0.08 * sin(t * 3 + Double(k))
            place(
                "seed", k, seeds[k], fieldY - 0.19, shown * min(1, grow * 4),
                0.4 + 0.6 * grow, grow, sway * grow
            )
        }
        return SceneOut(
            paw: Paw(x: cx + hx / PalsConst.unit, y: cy + hy / PalsConst.unit, scale: 0.78, reach: shown * rise),
            gaze: (0.07 * target, 0.05)
        )
    }

    private func mouse(u: Double, shown: Double) -> SceneOut {
        let run = u * 2
        let mx = 0.72 * sin(run)
        let right = cos(run) > 0
        let hop = 0.025 * abs(sin(u * 16))
        place("mouse", 0, mx, 0.62 - hop, shown * smooth(0.1, 0.3, u), right ? -1.8 : 1.8, 1.8)
        let ph = (u.truncatingRemainder(dividingBy: 0.7)) / 0.7
        let slam = ph < 0.22 ? smooth(0, 0.22, ph) : 1 - smooth(0.3, 1, ph)
        return SceneOut(
            paw: Paw(x: 0.72 * sin(run - 0.36), y: 0.3 + 0.26 * slam, scale: 1, reach: shown * smooth(0.2, 0.4, u)),
            gaze: (0.07 * sin(run - 0.2), 0.05)
        )
    }

    private func bricks(u: Double, shown: Double) -> SceneOut {
        let P = 0.85
        let n = Int(min(3, (u / P).rounded(.down)))
        let c = u.truncatingRemainder(dividingBy: P) / P
        func slot(_ i: Int) -> (Double, Double) { (0.74, 0.66 - 0.23 * Double(i)) }
        for i in 0..<3 {
            let (x, y) = slot(i)
            let land = (i == n - 1 && u < 3 * P + 0.2) ? smooth(0, 0.2, c) : 1
            place("brick", i, x, y, i < n ? shown : 0, 1 + 0.12 * (1 - land), 1 - 0.15 * (1 - land))
        }
        if n >= 3 {
            place("brick", 3, 0, 0, 0)
            return SceneOut(paw: nil, gaze: (0.06, 0.02))
        }
        let e = smooth(0, 1, c)
        let (tx, ty) = slot(n)
        let x = -0.74 + (tx + 0.74) * e
        let y = 0.62 + (ty - 0.62) * e - 0.25 * sin(jsPi * e)
        let hold = smooth(0, 0.12, c)
        place("brick", 3, x, y, shown * hold)
        return SceneOut(
            paw: Paw(x: x, y: y - 0.17, scale: 1, reach: shown * hold * (1 - smooth(0.92, 1, c))),
            gaze: (0.06 * max(-1, min(1, x / 0.74)), 0.02)
        )
    }

    private func fly(u: Double, t: Double, shown: Double) -> SceneOut {
        let ph = u.truncatingRemainder(dividingBy: 1.4)
        let fx = 0.45 + 0.22 * sin(t * 4.2)
        let fy = -0.7 + 0.1 * sin(t * 8.4)
        let mx = 0.0
        let my = 0.18
        var len = 0.0
        var px = fx
        var py = fy
        var seen = smooth(0, 0.15, ph) * smooth(0.1, 0.3, u)
        if ph >= 0.9 && ph < 1.02 {
            len = smooth(0.9, 1.02, ph)
        } else if ph >= 1.02 {
            let back = smooth(1.02, 1.18, ph)
            len = 1 - back
            px = mx + (fx - mx) * (1 - back)
            py = my + (fy - my) * (1 - back)
            seen = 1 - smooth(1.12, 1.18, ph)
        }
        place("fly", 0, px, py, shown * seen, 1, 1 + 0.12 * sin(t * 50))
        let dist = hypot(fx - mx, fy - my) * len
        let angle = atan2(fy - my, fx - mx)
        tongue = Prop(x: mx, y: my, o: len > 0.01 ? shown : 0, sx: dist * PalsConst.unit, sy: 1, r: angle)
        tongueGeom = (mx, my, angle, dist)
        tip = Prop(x: mx + cos(angle) * dist, y: my + sin(angle) * dist, o: len > 0.01 ? shown : 0)
        return SceneOut(paw: nil, gaze: (0.04, -0.045))
    }

    var tip = Prop()

    private func bubbles(u: Double, shown: Double) -> SceneOut {
        let mx = -0.66
        let my = 0.02
        for k in 0..<3 {
            let ph = (u * 0.75 + Double(k) / 3).truncatingRemainder(dividingBy: 1)
            place(
                "bubble", k,
                mx - 0.1 * ph + 0.05 * sin(ph * 10 + Double(k) * 2),
                my - 0.95 * ph,
                shown * smooth(0.1, 0.3, u) * smooth(0, 0.08, ph) * (1 - smooth(0.8, 1, ph)),
                0.4 + 0.8 * ph
            )
        }
        return SceneOut(paw: nil, gaze: (-0.03, -0.04))
    }

    private func scene(u: Double, t: Double, shown: Double, head: (Double, Double)) -> SceneOut {
        if let hat = mood.hats {
            let on = smooth(0, 0.35, u)
            place("hat", 0, head.0 + hat.0, head.1 + hat.1 - 0.4 * (1 - on), shown * smooth(0, 0.15, u), hat.2)
        }
        switch id {
        case "bunny": return garden(u: u, t: t, shown: shown)
        case "cat": return mouse(u: u, shown: shown)
        case "bear": return bricks(u: u, shown: shown)
        case "frog": return fly(u: u, t: t, shown: shown)
        default: return bubbles(u: u, shown: shown)
        }
    }

    // MARK: paint

    func paint(_ t: Double, _ dt: Double) {
        let poses = drops.step(t, dt)
        self.poses = poses
        let doing = acting
        let eyes = mood.eyes
        let since: (Double) -> Double = { at in dt < 0 ? 10 : t - at }

        if (doing == .working) != working {
            working.toggle()
            workAt = t
        }
        let wu = since(workAt) * PalsConst.tempo
        let shown = working ? smooth(0, 0.25, wu) : 1 - smooth(0, 0.35, wu)
        var pawAt = Paw(x: 0, y: 0, scale: 1, reach: 0)
        var look: (Double, Double)?
        if shown > 0 || wu < 1 {
            let anchor = poses[eyes[0].drop]
            let out = scene(u: working ? wu : 10, t: t * PalsConst.tempo, shown: shown, head: (anchor.x, anchor.y))
            if let paw = out.paw { pawAt = paw }
            if working, let g = out.gaze { look = g }
        }

        let away = dt < 0 ? 0 : drops.scattered(t)
        let g = gazeTable[doing]!
        let (gx, gy) = look ?? (g.0, g.1)
        let open = g.2
        let grow = g.3
        let blink = dt < 0 ? 0 : now(t, 0.9, 60)
        let k = (!placed || dt < 0) ? 1 : 1 - exp(-dt * 9)
        for (n, eye) in eyes.enumerated() {
            let p = poses[eye.drop]
            let sy = max(0.12, open * (1 - 0.9 * min(1, blink * 2))) * grow * eye.size
            spots[n][0] += (p.x + eye.dx + gx - spots[n][0]) * k
            spots[n][1] += (p.y + eye.dy + gy - spots[n][1]) * k
            spots[n][2] += (grow * eye.size - spots[n][2]) * k
            spots[n][3] += (sy - spots[n][3]) * k
            eyeDraw[n] = EyeDraw(x: spots[n][0], y: spots[n][1], sx: spots[n][2], sy: spots[n][3], op: 1 - away)
            let spread = eyes.count == 2 ? sign(eye.dx != 0 ? eye.dx : (n != 0 ? 1 : -1)) * 0.03 : 0
            lenses[n][0] += (p.x + eye.dx + spread - lenses[n][0]) * k
            lenses[n][1] += (p.y + eye.dy - lenses[n][1]) * k
        }

        if (doing == .thinking) != glassesOn {
            glassesOn.toggle()
            glassesAt = t
        }
        let gu = since(glassesAt) * PalsConst.tempo
        var offX = 0.0
        var offY = 0.0
        var gScale = 1.0
        var gShow = 0.0
        var lift = 0.0
        var right = lenses[0]
        for l in lenses where l[0] > right[0] { right = l }
        let rim = 0.16 * (eyes.map { $0.size }.max() ?? 1)
        let hold = [right[0] + rim + 0.1, right[1] + 0.03]
        var gPaw = Paw(x: 0, y: 0, scale: 1, reach: 0)
        if glassesOn {
            let c = smooth(0.1, 0.6, gu)
            offX = (1 - c) * 0.12
            offY = (1 - c) * 0.45
            gScale = 0.75 + 0.25 * c
            gShow = smooth(0, 0.12, gu)
            let leave = smooth(0.7, 1, gu)
            gPaw = Paw(
                x: hold[0] + offX + 0.04 * leave,
                y: hold[1] + offY + 0.35 * leave,
                scale: 1,
                reach: smooth(0, 0.12, gu) * (1 - leave)
            )
            let reach = smooth(1.35, 1.55, gu) * (1 - smooth(2.05, 2.3, gu))
            let push = smooth(1.6, 1.75, gu) * (1 - smooth(1.9, 2.05, gu))
            lift = 0.035 * push
            if reach > gPaw.reach {
                gPaw = Paw(x: right[0] + 0.04, y: right[1] + 0.2 + 0.25 * (1 - reach) - lift, scale: 1, reach: reach)
            }
        } else if gu < 1.2 {
            let grab = smooth(0, 0.3, gu)
            let awayG = smooth(0.38, 0.85, gu)
            offX = 0.12 * awayG
            offY = 0.45 * awayG
            gScale = 1 - 0.25 * awayG
            gShow = 1 - smooth(0.65, 0.9, gu)
            gPaw = Paw(
                x: hold[0] + offX,
                y: hold[1] + offY + 0.35 * (1 - grab),
                scale: 1,
                reach: grab * (1 - smooth(0.7, 0.92, gu))
            )
        }
        for n in 0..<lensDraw.count {
            let size = eyes[n].size * gScale
            lensDraw[n] = LensDraw(x: lenses[n][0] + offX, y: lenses[n][1] + offY - lift, scale: size, op: gShow)
        }
        if lenses.count == 2 {
            let ax = lenses[0][0], ay = lenses[0][1], bx = lenses[1][0], by = lenses[1][1]
            let gap = hypot(bx - ax, by - ay) * PalsConst.unit
            let reach = max(0, gap - PalsConst.lens * (eyes[0].size + eyes[1].size) * 0.5)
            let angle = atan2(by - ay, bx - ax)
            bridge = BridgeDraw(
                x: ((ax + bx) / 2 + offX) * PalsConst.unit,
                y: ((ay + by) / 2 + offY - lift) * PalsConst.unit - 0.6,
                angle: angle,
                sx: reach * gScale + 0.6,
                op: gShow
            )
        }

        let pawPick = gPaw.reach > pawAt.reach ? gPaw : pawAt
        let px = pawPick.x, py = pawPick.y, pawScale = pawPick.scale, reach = pawPick.reach
        let shoulderX = 0.36 * tanh(px / 0.15)
        let shoulderY = 0.2
        let ex = shoulderX + (px - shoulderX) * reach
        let ey = shoulderY + (py - shoulderY) * reach
        let len = hypot(ex - shoulderX, ey - shoulderY)
        let ln = len == 0 ? 1 : len
        for k in 0..<PalsConst.arm {
            let f = Double(k + 1) / Double(PalsConst.arm)
            let bend = 0.06 * sin(jsPi * f) * reach
            let x = shoulderX + (ex - shoulderX) * f + (-(ey - shoulderY) / ln) * bend
            let y = shoulderY + (ey - shoulderY) * f + ((ex - shoulderX) / ln) * bend
            let size = (k == PalsConst.arm - 1 ? 0.42 * pawScale : 0.32 + 0.04 * f) * min(1, reach * 2.5)
            armDraw[k] = ArmDraw(x: x, y: y, size: size)
        }
        placed = true
    }
}

// MARK: - Noise tile

private enum Grain {
    /// Fine film grain: an opaque grey noise tile, laid over the liquid's colour with soft light.
    static let image: Image = {
        let side = 128
        var bytes = [UInt8](repeating: 0, count: side * side * 4)
        var seed: UInt64 = 7
        func rnd() -> Double {
            seed = seed &* 6364136223846793005 &+ 1442695040888963407
            return Double((seed >> 33) & 0xFFFFFF) / Double(0x1000000)
        }
        for i in 0..<(side * side) {
            let u1 = max(rnd(), 1e-6)
            let u2 = rnd()
            let gauss = sqrt(-2 * log(u1)) * cos(2 * jsPi * u2)
            let n = min(1, max(0, 0.5 + 0.125 * gauss))
            // The web's grey: 1.1 * noise - 0.05, fully opaque.
            let g = UInt8(255 * min(1, max(0, 1.1 * n - 0.05)))
            bytes[i * 4] = g
            bytes[i * 4 + 1] = g
            bytes[i * 4 + 2] = g
            bytes[i * 4 + 3] = 255
        }
        let provider = CGDataProvider(data: Data(bytes) as CFData)!
        let cg = CGImage(
            width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: side * 4,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
            provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent
        )!
        return Image(decorative: cg, scale: 1)
    }()
}

// MARK: - Agent drawing

private enum PalsDraw {
    /// SwiftUI premultiplies by the unclamped alpha, so `0 0 0 18 -7` cannot be one matrix here.
    /// The colour field (alpha forced to 1, colours kept) and the edge (the blurred alpha cut at
    /// the middle of `18a - 7`) are made separately, then the colour is cut with the edge.
    static let colourField: GraphicsContext.Filter = {
        var m = ColorMatrix()
        m.r1 = 1
        m.g2 = 1
        m.b3 = 1
        m.a4 = 0
        m.a5 = 1
        return GraphicsContext.Filter.colorMatrix(m)
    }()

    /// The goo: blur the drops together, sharpen the edge back up, soften it a touch, add grain.
    static func liquid(
        _ ctx: GraphicsContext, w: Double, colour: (inout GraphicsContext) -> Void, shape: (inout GraphicsContext) -> Void
    ) {
        ctx.drawLayer { layer in
            // The colour field is opaque everywhere, so the grain can be blended
            // into it with true soft light before the edge cuts the shape out.
            var field = layer
            field.addFilter(colourField)
            field.addFilter(.blur(radius: w * 0.045))
            field.drawLayer { l2 in
                var d = l2
                colour(&d)
            }
            var g = layer
            g.blendMode = .softLight
            let tile = 0.45 * w / PalsConst.agentBox
            g.fill(
                Path(CGRect(x: -w, y: -w, width: w * 4, height: w * 4)),
                with: .tiledImage(Grain.image, origin: .zero, sourceRect: CGRect(x: 0, y: 0, width: 1, height: 1), scale: tile)
            )
            // The edge: blur, cut at the middle of 18a - 7, then soften a touch.
            var cut = layer
            cut.blendMode = .destinationIn
            cut.addFilter(.blur(radius: w * 0.005))
            cut.addFilter(.alphaThreshold(min: 0.4167, color: .black))
            cut.addFilter(.blur(radius: w * 0.045))
            cut.drawLayer { l3 in
                var d = l3
                shape(&d)
            }
        }
    }

    static func dropGradientShading(centre: CGPoint, r: Double) -> GraphicsContext.Shading {
        .radialGradient(
            Gradient(stops: [
                .init(color: Color.white.opacity(0.3), location: 0),
                .init(color: Color.white.opacity(0), location: 1),
            ]),
            center: centre, startRadius: 0, endRadius: r * 0.62 * 1.41421356
        )
    }

    static func shapeDrop(_ c: inout GraphicsContext, centre: CGPoint, diameter: Double, sx: Double, sy: Double) {
        let rx = diameter / 2 * sx
        let ry = diameter / 2 * sy
        if rx <= 0.0001 || ry <= 0.0001 { return }
        c.fill(Path(ellipseIn: CGRect(x: centre.x - rx, y: centre.y - ry, width: rx * 2, height: ry * 2)), with: .color(.black))
    }

    static func drop(_ c: inout GraphicsContext, _ color: Color, centre: CGPoint, diameter: Double, sx: Double, sy: Double) {
        let rx = diameter / 2 * sx
        let ry = diameter / 2 * sy
        if rx <= 0.0001 || ry <= 0.0001 { return }
        let rect = CGRect(x: centre.x - rx, y: centre.y - ry, width: rx * 2, height: ry * 2)
        let path = Path(ellipseIn: rect)
        c.fill(path, with: .color(color))
        // The gradient is in the circle's own box, then squashed with it.
        var g = c
        g.translateBy(x: centre.x, y: centre.y)
        g.scaleBy(x: sx, y: sy)
        let r = diameter / 2
        let circle = Path(ellipseIn: CGRect(x: -r, y: -r, width: r * 2, height: r * 2))
        g.fill(circle, with: dropGradientShading(centre: .zero, r: r))
    }

    static func draw(agent a: PalAgent, ctx: inout GraphicsContext, w: Double) {
        let u = w / 100
        let centre = CGPoint(x: w, y: w)
        // Body
        liquid(ctx, w: w, colour: { d in
            for i in 0..<PalsConst.n {
                let p = a.poses[i]
                let dia = PalsConst.dot * a.dropSize(i) * u
                let cx = centre.x + p.x * 50 * PalsConst.pull * u
                let cy = centre.y + p.y * 50 * PalsConst.pull * u
                var one = d
                let blur = p.b * a.focus * 0.3 * u
                if blur > 0.01 {
                    one.addFilter(.blur(radius: blur))
                    one.drawLayer { l in
                        var l = l
                        drop(&l, a.color(forDrop: i), centre: CGPoint(x: cx, y: cy), diameter: dia, sx: p.s * p.w, sy: p.s / p.w)
                    }
                } else {
                    drop(&one, a.color(forDrop: i), centre: CGPoint(x: cx, y: cy), diameter: dia, sx: p.s * p.w, sy: p.s / p.w)
                }
            }
        }, shape: { d in
            for i in 0..<PalsConst.n {
                let p = a.poses[i]
                let dia = PalsConst.dot * a.dropSize(i) * u
                let cx = centre.x + p.x * 50 * PalsConst.pull * u
                let cy = centre.y + p.y * 50 * PalsConst.pull * u
                shapeDrop(&d, centre: CGPoint(x: cx, y: cy), diameter: dia, sx: p.s * p.w, sy: p.s / p.w)
            }
        })
        // Face and props, crisp, in cqw units from the middle of the agent.
        var f = ctx
        f.translateBy(x: centre.x, y: centre.y)
        f.scaleBy(x: u, y: u)
        face(agent: a, ctx: f)
        // The arm, in front, with a thin shade round it.
        if a.armDraw.contains(where: { $0.size > 0.001 }) {
            var s2 = ctx
            s2.addFilter(.shadow(color: .black.opacity(0.18), radius: 2 * u, x: 0, y: 0.8 * u, options: []))
            s2.drawLayer { l2 in
                var s1 = l2
                s1.addFilter(.shadow(color: .black.opacity(0.3), radius: 1 * u, x: 0, y: 0, options: []))
                s1.drawLayer { l1 in
                    let tone = a.mood.paints.count > 2 ? a.mood.paints[2] : a.mood.paints[0]
                    liquid(l1, w: w, colour: { d in
                        for k in 0..<PalsConst.arm {
                            let p = a.armDraw[k]
                            let cx = centre.x + p.x * 50 * PalsConst.pull * u
                            let cy = centre.y + p.y * 50 * PalsConst.pull * u
                            drop(&d, tone, centre: CGPoint(x: cx, y: cy), diameter: PalsConst.dot * u, sx: p.size, sy: p.size)
                        }
                    }, shape: { d in
                        for k in 0..<PalsConst.arm {
                            let p = a.armDraw[k]
                            let cx = centre.x + p.x * 50 * PalsConst.pull * u
                            let cy = centre.y + p.y * 50 * PalsConst.pull * u
                            shapeDrop(&d, centre: CGPoint(x: cx, y: cy), diameter: PalsConst.dot * u, sx: p.size, sy: p.size)
                        }
                    })
                }
            }
        }
    }

    // MARK: face

    static func face(agent a: PalAgent, ctx: GraphicsContext) {
        let unit = PalsConst.unit
        let ink = PalsConst.ink
        // Eyes
        for e in a.eyeDraw {
            if e.op <= 0.0005 || e.sx == 0 || e.sy == 0 { continue }
            var c = ctx
            c.opacity = e.op
            c.translateBy(x: e.x * unit, y: e.y * unit)
            c.scaleBy(x: e.sx, y: e.sy)
            let rect = CGRect(x: -2.3, y: -2.8, width: 4.6, height: 5.6)
            let shading = GraphicsContext.Shading.radialGradient(
                Gradient(stops: [
                    .init(color: .white, location: 0),
                    .init(color: .white, location: 0.18),
                    .init(color: ink, location: 0.22),
                    .init(color: ink, location: 1),
                ]),
                center: CGPoint(x: -2.3 + 0.36 * 4.6, y: -2.8 + 0.3 * 5.6),
                startRadius: 0, endRadius: 4.9035
            )
            c.fill(Path(ellipseIn: rect), with: shading)
        }
        // Lenses
        for l in a.lensDraw {
            if l.op <= 0.0005 { continue }
            var c = ctx
            c.opacity = l.op
            c.translateBy(x: l.x * unit, y: l.y * unit)
            c.scaleBy(x: l.scale, y: l.scale)
            let r = PalsConst.lens / 2
            let circle = Path(ellipseIn: CGRect(x: -r, y: -r, width: r * 2, height: r * 2))
            c.drawLayer { g in
                g.fill(circle, with: .linearGradient(
                    Gradient(stops: [
                        .init(color: Color.white.opacity(0.55), location: 0),
                        .init(color: Color.white.opacity(0.55), location: 0.22),
                        .init(color: Color.white.opacity(0.12), location: 0.23),
                        .init(color: Color.white.opacity(0.12), location: 1),
                    ]),
                    startPoint: CGPoint(x: -r, y: -r), endPoint: CGPoint(x: r, y: r)
                ))
                let ring = Path(ellipseIn: CGRect(x: -(r - 0.6), y: -(r - 0.6), width: (r - 0.6) * 2, height: (r - 0.6) * 2))
                g.stroke(ring, with: .color(ink), lineWidth: 1.2)
            }
        }
        // Bridge
        if a.bridge.op > 0.0005 {
            var c = ctx
            c.opacity = a.bridge.op
            c.translateBy(x: a.bridge.x, y: a.bridge.y)
            c.rotate(by: .radians(a.bridge.angle))
            c.scaleBy(x: a.bridge.sx, y: 1)
            c.fill(Path(CGRect(x: -0.5, y: -0.55, width: 1, height: 1.1)), with: .color(ink))
        }
        props(agent: a, ctx: ctx)
    }

    /// Element box of `w` by `h` cqw centred on the agent, moved like the web's `place()`.
    static func placed(
        _ ctx: GraphicsContext, _ p: Prop, origin: (Double, Double) = (0, 0), draw: (GraphicsContext) -> Void
    ) {
        if p.o <= 0.0005 { return }
        var c = ctx
        c.opacity = p.o
        c.translateBy(x: p.x * PalsConst.unit, y: p.y * PalsConst.unit)
        c.translateBy(x: origin.0, y: origin.1)
        c.rotate(by: .radians(p.r))
        c.scaleBy(x: p.sx, y: p.sy)
        c.translateBy(x: -origin.0, y: -origin.1)
        c.drawLayer { l in draw(l) }
    }

    /// An inline SVG of `w` by `h` cqw holding a viewBox, fitted the way `meet` does.
    static func svg(_ c: GraphicsContext, w: Double, h: Double, vb: (Double, Double), draw: (GraphicsContext) -> Void) {
        var s = c
        let k = min(w / vb.0, h / vb.1)
        s.translateBy(x: -vb.0 * k / 2, y: -vb.1 * k / 2)
        s.scaleBy(x: k, y: k)
        draw(s)
    }

    static func quad(_ p: inout Path, _ cx: Double, _ cy: Double, _ x: Double, _ y: Double) {
        p.addQuadCurve(to: CGPoint(x: x, y: y), control: CGPoint(x: cx, y: cy))
    }

    static func rotatedEllipse(_ c: GraphicsContext, cx: Double, cy: Double, rx: Double, ry: Double, deg: Double, color: Color) {
        var e = c
        e.translateBy(x: cx, y: cy)
        e.rotate(by: .degrees(deg))
        e.fill(Path(ellipseIn: CGRect(x: -rx, y: -ry, width: rx * 2, height: ry * 2)), with: .color(color))
    }

    static func props(agent a: PalAgent, ctx: GraphicsContext) {
        let paints = a.mood.paints
        let base = paints[0], pale = paints[1], deep = paints[2], light = paints[3]
        let ink = PalsConst.ink
        switch a.id {
        case "bunny":
            if let p = a.parts["field"]?.first {
                placed(ctx, p) { c in
                    svg(c, w: 64, h: 14, vb: (64, 14)) { s in
                        var path = Path()
                        path.move(to: CGPoint(x: 2, y: 7))
                        quad(&path, 2, 2.5, 8, 2.5)
                        quad(&path, 14, 1, 20, 2.6)
                        quad(&path, 26, 1.2, 32, 2.4)
                        quad(&path, 38, 1, 44, 2.6)
                        quad(&path, 50, 1.2, 56, 2.5)
                        quad(&path, 62, 2.5, 62, 7)
                        quad(&path, 62, 12.5, 56, 12.5)
                        path.addLine(to: CGPoint(x: 8, y: 12.5))
                        quad(&path, 2, 12.5, 2, 7)
                        path.closeSubpath()
                        let box = path.cgPath.boundingBox
                        s.fill(path, with: .linearGradient(
                            Gradient(colors: [base, deep]),
                            startPoint: CGPoint(x: 0, y: box.minY), endPoint: CGPoint(x: 0, y: box.maxY)
                        ))
                    }
                }
            }
            for p in a.parts["seed"] ?? [] {
                placed(ctx, p, origin: (0, 5.85)) { c in
                    svg(c, w: 10, h: 11.7, vb: (12, 14)) { s in
                        var stem = Path()
                        stem.move(to: CGPoint(x: 6, y: 14))
                        stem.addCurve(to: CGPoint(x: 6, y: 6), control1: CGPoint(x: 6, y: 11), control2: CGPoint(x: 5.6, y: 8))
                        s.stroke(stem, with: .color(pale), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
                        rotatedEllipse(s, cx: 3.4, cy: 5.4, rx: 3, ry: 1.6, deg: -28, color: pale)
                        rotatedEllipse(s, cx: 8.6, cy: 5, rx: 3, ry: 1.6, deg: 24, color: light)
                    }
                }
            }
            for p in a.parts["drop"] ?? [] {
                placed(ctx, p) { c in
                    var path = Path()
                    path.move(to: CGPoint(x: 0, y: 1.68))
                    path.addEllipse(in: .zero)
                    var d = Path()
                    d.addArc(center: .zero, radius: 1, startAngle: .zero, endAngle: .zero, clockwise: false)
                    _ = d
                    // Top half: rx 1, ry 1.68. Bottom half: rx 1, ry 1.12. Centre at (1, 1.68) in a 2 by 2.8 box.
                    var shape = Path()
                    let cx = 0.0, cy = -1.4 + 1.68
                    let steps = 24
                    for s in 0...steps {
                        let ang = Double.pi + Double.pi * Double(s) / Double(steps)
                        let pt = CGPoint(x: cx + cos(ang), y: cy + sin(ang) * 1.68)
                        if s == 0 { shape.move(to: pt) } else { shape.addLine(to: pt) }
                    }
                    for s in 0...steps {
                        let ang = Double.pi * Double(s) / Double(steps)
                        shape.addLine(to: CGPoint(x: cx + cos(ang), y: cy + sin(ang) * 1.12))
                    }
                    shape.closeSubpath()
                    c.fill(shape, with: .color(pale))
                    _ = path
                }
            }
            if let p = a.parts["can"]?.first {
                placed(ctx, p) { c in
                    svg(c, w: 16, h: 12.8, vb: (20, 16)) { s in
                        var handle = Path()
                        handle.move(to: CGPoint(x: 8, y: 5.2))
                        quad(&handle, 11.6, -1.2, 15.4, 5.2)
                        s.stroke(handle, with: .color(pale), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
                        var spout = Path()
                        spout.move(to: CGPoint(x: 7.5, y: 11))
                        spout.addLine(to: CGPoint(x: 1.5, y: 6))
                        s.stroke(spout, with: .color(light), style: StrokeStyle(lineWidth: 2, lineCap: .round))
                        s.fill(Path(ellipseIn: CGRect(x: 1.2 - 1.4, y: 5.8 - 1.4, width: 2.8, height: 2.8)), with: .color(pale))
                        let body = Path(roundedRect: CGRect(x: 6, y: 5, width: 10.5, height: 9.5), cornerRadius: 2.6)
                        s.fill(body, with: .color(light))
                        s.stroke(body, with: .color(deep), lineWidth: 0.65)
                        var band = s
                        band.opacity = 0.85
                        band.fill(Path(roundedRect: CGRect(x: 8, y: 6.6, width: 1.6, height: 5.4), cornerRadius: 0.8), with: .color(deep))
                    }
                }
            }
        case "cat":
            if let p = a.parts["mouse"]?.first {
                placed(ctx, p) { c in
                    svg(c, w: 11, h: 6.9, vb: (16, 10)) { s in
                        var tail = Path()
                        tail.move(to: CGPoint(x: 13, y: 7.6))
                        quad(&tail, 16.4, 7.4, 15.6, 3.6)
                        s.stroke(tail, with: .color(pale), style: StrokeStyle(lineWidth: 0.8, lineCap: .round))
                        var body = Path()
                        body.move(to: CGPoint(x: 1.6, y: 7.2))
                        quad(&body, 3, 3, 8, 3.2)
                        quad(&body, 13.4, 3.4, 13.4, 7.2)
                        quad(&body, 13.4, 9.6, 8, 9.6)
                        quad(&body, 3, 9.6, 1.6, 7.2)
                        body.closeSubpath()
                        s.fill(body, with: .color(pale))
                        func dot(_ x: Double, _ y: Double, _ r: Double, _ col: Color) {
                            s.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)), with: .color(col))
                        }
                        dot(6.4, 3.6, 2, light)
                        dot(6.4, 3.6, 1.05, base)
                        dot(4, 6.2, 0.65, ink)
                        dot(1.7, 7.2, 0.6, deep)
                    }
                }
            }
        case "bear":
            for p in a.parts["brick"] ?? [] {
                placed(ctx, p) { c in
                    let rect = CGRect(x: -9.5, y: -4.5, width: 19, height: 9)
                    let shape = Path(roundedRect: rect, cornerRadius: 1.8)
                    c.drawLayer { b in
                        b.clip(to: shape)
                        // linear-gradient(light 0 26%, deep 26%), top to bottom
                        b.fill(Path(rect), with: .color(deep))
                        b.fill(Path(CGRect(x: rect.minX, y: rect.minY, width: rect.width, height: rect.height * 0.26)), with: .color(light))
                        // inset 0 -1cqw 0 rgba(0,0,0,0.14)
                        var inset = Path(rect)
                        inset.addPath(Path(roundedRect: rect.offsetBy(dx: 0, dy: -1), cornerRadius: 1.8))
                        b.fill(inset, with: .color(.black.opacity(0.14)), style: FillStyle(eoFill: true))
                    }
                }
            }
        case "frog":
            let t = a.tongue
            if t.o > 0.0005 {
                var c = ctx
                c.opacity = t.o
                c.translateBy(x: t.x * PalsConst.unit, y: t.y * PalsConst.unit)
                c.rotate(by: .radians(t.r))
                c.scaleBy(x: max(t.sx, 0), y: 1)
                c.fill(Path(CGRect(x: 0, y: -1.7, width: 1, height: 3.4)), with: .color(pale))
            }
            let tp = a.tip
            if tp.o > 0.0005 {
                var c = ctx
                c.opacity = tp.o
                c.translateBy(x: tp.x * PalsConst.unit, y: tp.y * PalsConst.unit)
                c.fill(Path(ellipseIn: CGRect(x: -2.5, y: -2.5, width: 5, height: 5)), with: .color(pale))
            }
            if let p = a.parts["fly"]?.first {
                placed(ctx, p) { c in
                    svg(c, w: 11, h: 8.8, vb: (10, 8)) { s in
                        var wing = s
                        wing.opacity = 0.85
                        wing.fill(Path(ellipseIn: CGRect(x: 3.4 - 2.6, y: 2.6 - 1.7, width: 5.2, height: 3.4)), with: .color(.white))
                        wing.fill(Path(ellipseIn: CGRect(x: 6.6 - 2.6, y: 2.6 - 1.7, width: 5.2, height: 3.4)), with: .color(.white))
                        s.fill(Path(ellipseIn: CGRect(x: 5 - 2.4, y: 5 - 2.2, width: 4.8, height: 4.4)), with: .color(ink))
                    }
                }
            }
        default:
            for p in a.parts["bubble"] ?? [] {
                placed(ctx, p) { c in
                    let r = 4.5
                    let outer = Path(ellipseIn: CGRect(x: -r, y: -r, width: r * 2, height: r * 2))
                    c.fill(outer, with: .radialGradient(
                        Gradient(stops: [
                            .init(color: Color.white.opacity(0.75), location: 0),
                            .init(color: Color.white.opacity(0.75), location: 0.12),
                            .init(color: Color.white.opacity(0.08), location: 0.14),
                            .init(color: Color.white.opacity(0.08), location: 1),
                        ]),
                        center: CGPoint(x: -4.5 + 0.35 * 9, y: -4.5 + 0.3 * 9),
                        startRadius: 0, endRadius: 8.597
                    ))
                    let ring = Path(ellipseIn: CGRect(x: -(r - 0.4), y: -(r - 0.4), width: (r - 0.4) * 2, height: (r - 0.4) * 2))
                    c.stroke(ring, with: .color(Color.white.opacity(0.9)), lineWidth: 0.8)
                }
            }
        }
        // The straw hat sits on top of the job's props.
        if let p = a.parts["hat"]?.first {
            placed(ctx, p) { c in
                svg(c, w: 30, h: 16.5, vb: (40, 22)) { s in
                    s.fill(Path(ellipseIn: CGRect(x: 1, y: 11, width: 38, height: 10)), with: .color(base))
                    var dome = Path()
                    dome.move(to: CGPoint(x: 9.5, y: 16))
                    quad(&dome, 9.5, 3, 20, 3)
                    quad(&dome, 30.5, 3, 30.5, 16)
                    dome.closeSubpath()
                    let box = dome.cgPath.boundingBox
                    s.fill(dome, with: .linearGradient(
                        Gradient(colors: [pale, light]),
                        startPoint: CGPoint(x: 0, y: box.minY), endPoint: CGPoint(x: 0, y: box.maxY)
                    ))
                    var bandPath = Path()
                    bandPath.move(to: CGPoint(x: 9.8, y: 11.6))
                    quad(&bandPath, 20, 14.2, 30.2, 11.6)
                    bandPath.addLine(to: CGPoint(x: 30.5, y: 14.8))
                    quad(&bandPath, 20, 17.4, 9.5, 14.8)
                    bandPath.closeSubpath()
                    s.fill(bandPath, with: .color(deep))
                    var brim = Path()
                    brim.move(to: CGPoint(x: 4, y: 16.5))
                    quad(&brim, 20, 21, 36, 16.5)
                    s.stroke(brim, with: .color(deep), lineWidth: 0.8)
                }
            }
        }
    }
}

// MARK: - Model

private struct NameItem {
    var key: String
    var label: String
    var doing: String
    var enterAt: Double
    var enterFrom: Double
    var exitAt: Double?
    var exitFrom: Double = 1
}

private struct Layout {
    var width: CGFloat = PalsConst.pillWidth
    var height: CGFloat = PalsConst.pillHeight
    var capHeight: CGFloat = 18
    var capOpacity: Double = 1
    var rowTop: CGFloat = 0
    var rowHeight: CGFloat = 96
    var nameTop: CGFloat = 0
}

private struct PressState {
    var from: Double
    var slot: Int?
    var moved = false
}

private final class PalsModel: ObservableObject {
    let epoch = CACurrentMediaTime()
    var clockShift = 0.0
    var clock: Double { CACurrentMediaTime() - epoch + clockShift }
    var last: Double

    var picked = false
    var ready = false
    var phase = 0
    var burst = 0
    var burstSlot = -1
    var pourAt: Double?
    var phaseAt: Double?
    var track = -Double(PalsConst.start) * PalsConst.step
    var tween: (from: Double, to: Double, start: Double)?
    var trackPrev = (value: 0.0, time: 0.0)
    var trackCurr = (value: 0.0, time: 0.0)
    var focus = 0.0
    var focusVelocity = 0.0
    var press: PressState?
    var index = PalsConst.start
    var zoom: CGFloat = 1
    var layout = Layout()
    var reduced = false
    var quiet = false
    var announcedQuiet = false
    var names: [NameItem] = []
    var namesStarted = false
    var didStill = false
    var keyboard = false

    let agents: [PalAgent] = order.map { PalAgent(id: $0) }

    init() {
        last = CACurrentMediaTime() - epoch
        trackPrev = (track, 0)
        trackCurr = (track, 0)
    }

    var doing: PalState {
        picked && ready ? PalsConst.states[phase % PalsConst.states.count] : .idle
    }

    var accessibilityText: String {
        let label = moods[moodIndex(order[index])].label
        if picked { return "\(label)\(PalsConst.doing[doing] ?? ""). Press Escape to choose another agent" }
        return "Choose your agent, \(label) of \(count). Swipe or use the arrow keys to see the others, then press Enter"
    }

    // MARK: actions

    func setTrack(_ v: Double, _ now: Double) {
        trackPrev = trackCurr
        trackCurr = (v, now)
        track = v
        index = indexAt(v, count: count)
    }

    func settle(_ target: Double, reduced: Bool) {
        let n = clock
        if reduced {
            tween = nil
            setTrack(target, n)
        } else {
            tween = (track, target, n)
        }
        quiet = false
        announcedQuiet = false
    }

    func step(_ by: Double, reduced: Bool) {
        settle((jsRound(track / PalsConst.step) - by) * PalsConst.step, reduced: reduced)
        objectWillChange.send()
    }

    func choose(_ on: Bool, reduced: Bool) {
        let n = clock
        pourAt = nil
        phaseAt = nil
        if on {
            phase = 0
            settle(jsRound(track / PalsConst.step) * PalsConst.step, reduced: reduced)
            if reduced {
                ready = true
            } else {
                ready = false
                burst += 1
                burstSlot = indexAt(track, count: count)
                pourAt = n + PalsConst.burst
            }
        }
        picked = on
        quiet = false
        announcedQuiet = false
        objectWillChange.send()
    }

    func key(_ key: KeyEquivalent, reduced: Bool) -> KeyPress.Result {
        keyboard = true
        if key == .return || key == .space {
            choose(!picked, reduced: reduced)
        } else if key == .escape && picked {
            choose(false, reduced: reduced)
        } else if picked {
            return .ignored
        } else if key == .rightArrow {
            step(1, reduced: reduced)
        } else if key == .leftArrow {
            step(-1, reduced: reduced)
        } else {
            return .ignored
        }
        return .handled
    }

    func pointerMoved(start: CGPoint, dx: Double, reduced: Bool) {
        keyboard = false
        let n = clock
        if press == nil {
            tween = nil
            press = PressState(from: track, slot: hit(start))
        }
        guard var p = press else { return }
        if abs(dx) > 4 { p.moved = true }
        press = p
        if p.moved && !picked {
            setTrack(p.from + dx, n)
            quiet = false
            announcedQuiet = false
        }
        objectWillChange.send()
    }

    func pointerUp(reduced: Bool) {
        guard let p = press else { return }
        press = nil
        let n = clock
        defer { objectWillChange.send() }
        if !p.moved {
            guard let slot = p.slot else {
                if !picked { settle(jsRound(track / PalsConst.step) * PalsConst.step, reduced: reduced) }
                return
            }
            if picked {
                choose(false, reduced: reduced)
            } else {
                let d = jsRound(wrap(Double(slot) + track / PalsConst.step, Double(count)))
                if d == 0 { choose(true, reduced: reduced) } else { step(d, reduced: reduced) }
            }
            return
        }
        if picked { return }
        let from = jsRound(p.from / PalsConst.step) * PalsConst.step
        let travel = track - from
        var speed = 0.0
        if n - trackCurr.time <= 0.03 && trackCurr.time > trackPrev.time {
            speed = (trackCurr.value - trackPrev.value) / (trackCurr.time - trackPrev.time)
        }
        let flick = abs(speed) > 320 ? sign(speed) : 0
        let dir = abs(travel) > PalsConst.step / 3 ? sign(travel) : flick
        settle(from + dir * PalsConst.step, reduced: reduced)
    }

    /// Which slot is topmost under a point in pill coordinates (centre at 0,0), or nil.
    func hit(_ pt: CGPoint) -> Int? {
        let lay = layout
        let px = Double(pt.x)
        let py = Double(pt.y) + Double(lay.height) / 2 - Double(lay.rowTop + lay.rowHeight / 2)
        var best: (Int, Double)?
        for i in 0..<count {
            let d = wrap(Double(i) + track / PalsConst.step, Double(count))
            let pose = slotPose(d)
            let scale = pose.scale * (i == index ? 1 + PalsConst.grow * focus : 1 - 0.3 * focus)
            let half = PalsConst.agentBox / 2 * scale
            let th = pose.rotateY * jsPi / 180
            func project(_ u: Double) -> Double {
                let f = 640 / (640 + u * sin(th))
                return (pose.x + u * cos(th)) * f
            }
            let x0 = project(-half), x1 = project(half)
            let fy = 640 / 640.0
            if px >= min(x0, x1) && px <= max(x0, x1) && abs(py) <= half * fy {
                if best == nil || pose.z > best!.1 { best = (i, pose.z) }
            }
        }
        return best?.0
    }

    // MARK: frame

    @discardableResult
    func advance(reduced: Bool, zoom: CGFloat, tick: Date) -> Bool {
        self.reduced = reduced
        self.zoom = zoom
        let n = clock
        let dtRaw = max(0, n - last)
        last = n
        let dt = min(0.05, dtRaw)

        // Timers: the pour back together, then the forms in turn.
        if let at = pourAt, n >= at {
            pourAt = nil
            if picked {
                ready = true
                phaseAt = reduced ? nil : n + PalsConst.stateSeconds
            }
        }
        if let at = phaseAt, picked, ready, !reduced, n >= at {
            phase += 1
            phaseAt = at + PalsConst.stateSeconds
        }

        // The settle after a swipe.
        var moving = false
        if let tw = tween {
            let p = (n - tw.start) / PalsConst.snapDuration
            if p >= 1 {
                tween = nil
                setTrack(tw.to, n)
            } else {
                setTrack(tw.from + (tw.to - tw.from) * cubicBezier(0.2, 0.7, 0.2, 1, p), n)
                moving = true
            }
        }

        // The focus spring: 0 while choosing, 1 once chosen. Stiffness 200, damping 30.
        let target: Double = picked ? 1 : 0
        let sub = max(1, Int((dtRaw / (1.0 / 240)).rounded(.up)))
        let h = min(dtRaw, 0.25) / Double(sub)
        for _ in 0..<sub {
            let a = -200 * (focus - target) - 30 * focusVelocity
            focusVelocity += a * h
            focus += focusVelocity * h
        }
        let springing = !(abs(focus - target) < 0.0005 && abs(focusVelocity) < 0.01)
        if !springing {
            focus = target
            focusVelocity = 0
        }

        updateLayout()

        // Each pal follows the props it is given, like the web's effects.
        let doingNow = doing
        for (i, agent) in agents.enumerated() {
            let st: PalState = i == index ? doingNow : .idle
            let br = i == burstSlot ? burst : 0
            if st != agent.propState {
                agent.propState = st
                agent.drops.setState(st, n)
                agent.acting = st
            }
            if br != agent.propBurst {
                agent.propBurst = br
                if br != 0 { agent.drops.burst(n) }
            }
            if reduced {
                if !didStill { agent.paint(0, -1) }
            } else {
                agent.paint(n, dt)
            }
        }
        if reduced { didStill = true }

        updateNames(n)
        let fading = names.contains { $0.exitAt != nil } || names.contains { n - $0.enterAt < 0.45 }
        let isQuiet = !moving && !springing && !fading && tween == nil && press == nil && pourAt == nil
        quiet = isQuiet
        if isQuiet && !announcedQuiet {
            announcedQuiet = true
            DispatchQueue.main.async { [weak self] in self?.objectWillChange.send() }
        }
        return true
    }

    func updateLayout() {
        let f = CGFloat(focus)
        var lay = Layout()
        lay.width = PalsConst.pillWidth + (PalsConst.circleSize - PalsConst.pillWidth) * f
        lay.height = PalsConst.pillHeight + (PalsConst.circleSize - PalsConst.pillHeight) * f
        lay.capHeight = 18 * (1 - f)
        lay.capOpacity = 1 - focus
        lay.rowHeight = (PalsConst.circle + 16) + ((PalsConst.circle * (1 + PalsConst.grow) + 20) - (PalsConst.circle + 16)) * f
        let total = lay.capHeight + 2 + lay.rowHeight + 2 + 20
        let top = (lay.height - total) / 2
        lay.rowTop = top + lay.capHeight + 2
        lay.nameTop = lay.rowTop + lay.rowHeight + 2
        layout = lay
    }

    // MARK: name label

    private let ease: (Double) -> Double = { cubicBezier(0.22, 1, 0.36, 1, $0) }

    func opacityOf(_ item: NameItem, _ n: Double) -> Double {
        if reduced { return item.exitAt == nil ? 1 : 0 }
        if let ex = item.exitAt {
            let p = ease(clamp01((n - ex) / 0.45))
            return item.exitFrom * (1 - p)
        }
        let p = ease(clamp01((n - item.enterAt) / 0.45))
        return item.enterFrom + (1 - item.enterFrom) * p
    }

    func updateNames(_ n: Double) {
        let hidden = picked && !ready
        let label = moods[moodIndex(order[index])].label
        let text = PalsConst.doing[doing] ?? ""
        let key = order[index] + "\(doing)"
        var wanted: String? = hidden ? nil : key
        if !namesStarted {
            namesStarted = true
            if let w = wanted {
                names = [NameItem(key: w, label: label, doing: text, enterAt: n - 10, enterFrom: 1)]
                wanted = w
            }
            return
        }
        let current = names.last { $0.exitAt == nil }
        if current?.key != wanted {
            for i in names.indices where names[i].exitAt == nil {
                names[i].exitFrom = opacityOf(names[i], n)
                names[i].exitAt = n
            }
            if let w = wanted {
                names.append(NameItem(key: w, label: label, doing: text, enterAt: n, enterFrom: 0))
            }
        }
        names.removeAll { item in
            if let ex = item.exitAt { return reduced || n - ex >= 0.45 }
            return false
        }
    }

    #if DEBUG
    /// Launch with `-AgentPalsQA bunny` to turn to that pal and choose it, for frame comparisons.
    func qaStart(reduced: Bool) {
        if UserDefaults.standard.string(forKey: "AgentPalsQADrag") != nil {
            let drag = -UserDefaults.standard.double(forKey: "AgentPalsQADrag")
            setTrack(drag, clock)
            objectWillChange.send()
            return
        }
        guard let id = UserDefaults.standard.string(forKey: "AgentPalsQA"),
              let at = order.firstIndex(of: id) else { return }
        settle(-Double(at) * PalsConst.step, reduced: reduced)
        objectWillChange.send()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
            if let self, UserDefaults.standard.bool(forKey: "AgentPalsQASync") {
                // Choose at clock 10 s, as the web QA script does with performance.now(), so phases line up.
                self.clockShift += 10 - self.clock
                self.last = 10
            }
            self?.choose(true, reduced: reduced)
            NSLog("AgentPalsQA chose %@", id)
        }
    }
    #endif
}

// MARK: - Views

private struct PalsPill: View {
    @ObservedObject var model: PalsModel
    var tick: Date

    var body: some View {
        let lay = model.layout
        let n = model.clock
        ZStack(alignment: .topLeading) {
            Color.black
            Text("Choose your agent")
                .font(DesignFont.sans(13))
                .foregroundColor(Color(.sRGB, red: 0xC4 / 255, green: 0xC5 / 255, blue: 0xCB / 255))
                .lineLimit(1)
                .frame(width: lay.width, height: 18)
                .frame(width: lay.width, height: max(0, lay.capHeight), alignment: .top)
                .clipped()
                .opacity(lay.capOpacity)
                .offset(y: lay.rowTop - 2 - lay.capHeight)
            PalsRow(model: model, tick: tick)
            ZStack {
                ForEach(Array(model.names.enumerated()), id: \.offset) { _, item in
                    let o = model.opacityOf(item, n)
                    (Text(item.label).foregroundColor(.white)
                        + Text(item.doing).foregroundColor(Color(.sRGB, red: 0x8B / 255, green: 0x8C / 255, blue: 0x92 / 255)))
                        .font(DesignFont.sans(14))
                        .tracking(-0.14)
                        .lineLimit(1)
                        .frame(width: lay.width, height: 20)
                        .opacity(o)
                        .blur(radius: 4 * (1 - o))
                }
            }
            .frame(width: lay.width, height: 20)
            .offset(y: lay.nameTop)
        }
        .frame(width: lay.width, height: lay.height, alignment: .topLeading)
        .clipShape(Capsule(style: .circular))
        .background(
            Capsule(style: .circular)
                .fill(Color.black.opacity(model.keyboard ? 0.18 : 0))
                .padding(-3)
        )
    }
}

private struct PalsRow: View {
    @ObservedObject var model: PalsModel
    var tick: Date

    var body: some View {
        let lay = model.layout
        let cx = lay.width / 2
        let cy = lay.rowTop + lay.rowHeight / 2
        ZStack(alignment: .topLeading) {
            ForEach(0..<count, id: \.self) { i in
                slot(i, cx: cx, cy: cy)
            }
            Circle()
                .stroke(Color.white, lineWidth: 1.5)
                .frame(width: 88 * 98 / 100, height: 88 * 98 / 100)
                .opacity(1 - model.focus)
                .position(x: cx, y: cy)
                .zIndex(200)
        }
        .frame(width: lay.width, height: lay.height, alignment: .topLeading)
        .allowsHitTesting(false)
    }

    @ViewBuilder
    private func slot(_ i: Int, cx: CGFloat, cy: CGFloat) -> some View {
        let d = wrap(Double(i) + model.track / PalsConst.step, Double(count))
        let pose = slotPose(d)
        let mine = i == model.index
        let scale = pose.scale * (mine ? 1 + PalsConst.grow * model.focus : 1 - 0.3 * model.focus)
        let opacity = pose.light * (mine ? 1 : 1 - model.focus)
        let w = PalsConst.agentBox * scale
        let side = CGFloat(w * 2)
        let agent = model.agents[i]
        PalsAgentCanvas(agent: agent, w: w, tick: tick)
            .frame(width: side, height: side)
            .compositingGroup()
            .opacity(opacity)
            .projectionEffect(ProjectionTransform(Self.matrix(x: pose.x, rotateY: pose.rotateY, side: side)))
            .position(x: cx, y: cy)
            .zIndex(pose.z)
    }

    /// translateX(x) rotateY(θ) about the slot centre, seen through `perspective: 640px` from the middle of the row.
    static func matrix(x: Double, rotateY: Double, side: CGFloat) -> CATransform3D {
        let theta = CGFloat(rotateY * .pi / 180)
        let rotate = CATransform3DMakeRotation(theta, 0, 1, 0)
        let move = CATransform3DMakeTranslation(CGFloat(x), 0, 0)
        var persp = CATransform3DIdentity
        persp.m34 = -1 / 640
        let toCentre = CATransform3DMakeTranslation(-side / 2, -side / 2, 0)
        let back = CATransform3DMakeTranslation(side / 2, side / 2, 0)
        var m = CATransform3DConcat(rotate, move)
        m = CATransform3DConcat(m, persp)
        m = CATransform3DConcat(toCentre, m)
        m = CATransform3DConcat(m, back)
        return m
    }
}

private struct PalsAgentCanvas: View {
    let agent: PalAgent
    let w: Double
    let tick: Date

    var body: some View {
        Canvas(rendersAsynchronously: false) { ctx, _ in
            var c = ctx
            PalsDraw.draw(agent: agent, ctx: &c, w: w)
        }
        .allowsHitTesting(false)
    }
}
