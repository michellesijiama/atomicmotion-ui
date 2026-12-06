import MetalKit
import SwiftUI
import UIKit

/// An autonomous morning agent as one floating panel over liquid chrome.
///
/// It wakes folded, a pill with the agent and what it is doing, and opens on a
/// spring while the agent drops from the pill into its dial. Then it reads your
/// Oura ring, books a Lyft and orders your Starbucks latte. The top line is what
/// it says; the black card is what it did, laid out like a Live Activity for that
/// app. Behind the frosted panel a chrome object melts into a new form each beat.
///
/// One Metal view draws the chrome, the frosted glass, the dial and the agent in
/// three passes. Everything else is SwiftUI laid over it at the same coordinates.
public struct LiquidChromeAgent: View {
    private let blur: Double
    private let background: Color
    @StateObject private var model = LiquidAgentModel()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// - Parameters:
    ///   - blur: Out-of-focus amount for the chrome under the panel, in points.
    ///   - background: The colour the scene sits on. Match the surface behind the view.
    public init(blur: Double = 12, background: Color = .white) {
        self.blur = blur
        self.background = background
    }

    public var body: some View {
        GeometryReader { proxy in
            let size = proxy.size
            let scale = LiquidAgentModel.panelScale(for: size)
            ZStack {
                background
                if LiquidChromeRenderer.resources != nil {
                    LiquidChromeSurface(model: model, blur: blur, background: background, still: reduceMotion)
                } else {
                    LiquidChromeFallback(model: model, scale: scale)
                }
                // Tapping anywhere outside the panel goes with the suggested reply.
                Color.clear
                    .contentShape(Rectangle())
                    .onTapGesture { model.skip(0) }
                LiquidPanel(model: model, s: scale)
                    .position(x: size.width / 2, y: size.height / 2)
            }
        }
        .frame(minHeight: 420)
        .clipped()
        .environment(\.colorScheme, .light)
    }
}

// MARK: - The morning

private enum AgentApp { case oura, lyft, starbucks }

private struct Decision {
    /// What you might say to it, shown word by word while it listens.
    let ask: String
    /// What it does while it thinks: first it reads, then it acts.
    let thinking: [String]
    /// What it tells you, revealed line by line.
    let say: String
    /// The app it worked in, whose card appears once it has said it.
    let app: AgentApp
    /// Three quick replies once it has spoken, the suggested one first.
    let replies: [String]
}

private let thumbsUp = "\u{1F44D}"

// One morning, in three beats. Index i matches chrome form i.
private let decisions: [Decision] = [
    Decision(
        ask: "How did I sleep",
        thinking: ["Waking up with you", "Reading your Oura ring"],
        say: "You slept 5h 40m, about 2 hours short",
        app: .oura,
        replies: ["Get me to work", "I'm late", "Let me rest"]
    ),
    Decision(
        ask: "How do I get to work",
        thinking: ["Checking your 9:30 meeting", "Booking on Lyft"],
        say: "Lyft booked for 8:30, rest on the way",
        app: .lyft,
        replies: ["Get me coffee", "My usual", "Something warm"]
    ),
    Decision(
        ask: "Can I get a coffee",
        thinking: ["Finding your usual order", "Ordering on DoorDash"],
        say: "Your oat latte arrives downstairs at 8:25",
        app: .starbucks,
        replies: ["All set", "Remind me later", thumbsUp]
    ),
]

private enum Pace {
    static let stages = 3
    static let read = 2.0    // seconds the replies wait for you before it picks one
    static let pick = 0.5    // seconds a reply takes to be chosen before it thinks
    static let morph = 3.0   // seconds of thinking, which is the slow melt to the next form
    static let listen = 2.8  // seconds it listens after Speak, before it thinks
    static let word = 0.11   // seconds per spoken word
    // The morning opens folded: the pill reads your Oura ring for `unfold` more
    // seconds before it opens, then the first line starts `wake` in.
    static let unfold = 1.6
    static let wake = unfold + 1.6
    static let sayWords = decisions.map { $0.say.split(separator: " ").count }

    /// How long a decision rests before it thinks: it says its line, the replies
    /// wait `read` for you, then one is chosen over `pick`.
    static func hold(_ beat: Int) -> Double {
        (beat == 0 ? wake : 0) + Double(sayWords[beat]) * word + 0.45 + read + pick
    }
}

// The panel's natural size in points, and how much of the stage it may take.
private enum PanelMetrics {
    static let width = 400.0
    static let height = 368.0
    // Folded, the panel is just its top row: a pill, like an island before it opens.
    static let foldWidth = 336.0
    static let foldHeight = 86.0
    static let padding = 18.0
    static let topRow = 50.0
    static let lowerTop = padding + topRow + 12
    static let lowerWidth = width - padding * 2
    static let dial = 144.0
    // The dial's centre inside the lower block, which starts below the top row.
    static let dialCenter = CGPoint(x: dial / 2, y: 98 + 20 + dial / 2)
    static let seat = 46.0
}

// MARK: - Easing

/// A CSS cubic-bezier timing function.
private func bezier(_ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double, _ x: Double) -> Double {
    if x <= 0 { return 0 }
    if x >= 1 { return 1 }
    func axis(_ t: Double, _ a: Double, _ b: Double) -> Double {
        let u = 1 - t
        return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t
    }
    var low = 0.0, high = 1.0, t = x
    for _ in 0..<24 {
        let value = axis(t, x1, x2)
        if abs(value - x) < 1e-5 { break }
        if value < x { low = t } else { high = t }
        t = (low + high) / 2
    }
    return axis(t, y1, y2)
}

private func sample(_ table: [Double], _ x: Double) -> Double {
    if x <= 0 { return table[0] }
    if x >= 1 { return table[table.count - 1] }
    let position = x * Double(table.count - 1)
    let index = Int(position)
    return table[index] + (table[index + 1] - table[index]) * (position - Double(index))
}

// An Apple-style spring with a slight overshoot: damping 0.72, about 0.8 s.
private let springTable: [Double] = [
    0, 0.0497, 0.1674, 0.3157, 0.4691, 0.6115, 0.7341, 0.8333, 0.9092, 0.9639, 1.0006, 1.0229, 1.0344, 1.0383,
    1.0372, 1.033, 1.0275, 1.0216, 1.016, 1.0111, 1.0071, 1.004, 1.0018, 1.0002, 0.9993, 0.9987, 0.9985, 0.9986, 1,
]

// A softer spring for the panel opening: damping 0.86 over 1.2 s, so it grows in
// one calm motion and settles with the faintest overshoot.
private let softTable: [Double] = [
    0, 0.0138, 0.0498, 0.1014, 0.1632, 0.2309, 0.3013, 0.3717, 0.4403, 0.5059, 0.5673, 0.6242, 0.6762, 0.7233,
    0.7653, 0.8027, 0.8355, 0.8641, 0.8889, 0.9102, 0.9283, 0.9436, 0.9564, 0.967, 0.9758, 0.9829, 0.9886, 0.9931,
    0.9967, 0.9994, 1.0014, 1.0029, 1.0039, 1.0045, 1.0049, 1.005, 1.005, 1.0048, 1.0046, 1.0043, 1,
]

private enum Curve {
    case soft, ease, standard

    func callAsFunction(_ x: Double) -> Double {
        switch self {
        case .soft: sample(softTable, x)
        case .ease: bezier(0.25, 0.1, 0.25, 1, x)
        case .standard: bezier(0.4, 0, 0.2, 1, x)
        }
    }
}

/// Plays one of the sampled springs above as a SwiftUI animation.
private struct TableAnimation: CustomAnimation {
    let table: [Double]
    let duration: Double

    func animate<V: VectorArithmetic>(value: V, time: TimeInterval, context: inout AnimationContext<V>) -> V? {
        guard time < duration else { return nil }
        return value.scaled(by: sample(table, time / duration))
    }
}

private extension Animation {
    static func soft(_ duration: Double) -> Animation { Animation(TableAnimation(table: softTable, duration: duration)) }
    static func pop(_ duration: Double) -> Animation { Animation(TableAnimation(table: springTable, duration: duration)) }
    static func out(_ duration: Double) -> Animation { .timingCurve(0.22, 1, 0.36, 1, duration: duration) }
    static func rise(_ duration: Double) -> Animation { .timingCurve(0.2, 0.8, 0.2, 1, duration: duration) }
}

// MARK: - Timeline

/// One value on its way somewhere, like a CSS transition.
private struct Tween {
    var from: Double
    var to: Double
    var start = 0.0
    var duration = 0.0
    var delay = 0.0
    var curve = Curve.ease

    init(_ value: Double) {
        from = value
        to = value
    }

    func value(at now: Double) -> Double {
        guard duration > 0 else { return to }
        let progress = (now - start - delay) / duration
        if progress <= 0 { return from }
        if progress >= 1 { return to }
        return from + (to - from) * curve(progress)
    }

    mutating func go(to target: Double, at now: Double, duration: Double, delay: Double = 0, curve: Curve) {
        from = value(at: now)
        to = target
        start = now
        self.duration = duration
        self.delay = delay
        self.curve = curve
    }
}

final class LiquidAgentModel: ObservableObject {
    /// What the panel says. SwiftUI only hears about it when it changes.
    struct Snapshot: Equatable {
        var item = 0
        /// Folded to its top row, like an island before it opens.
        var folded = true
        var thinking = false
        var line = 0
        var listening = false
        /// Words of your question heard so far.
        var words = 0
        /// Words of its answer said so far.
        var said = 0
        /// Whether what it did has appeared.
        var confirmed = false
        /// The reply being chosen, tapped or picked for you, or -1.
        var picked = -1
        /// Whether it picked for you, so a fingertip shows the press.
        var auto = false
    }

    /// The panel's shape while it folds and opens, in panel points.
    struct Layout: Equatable {
        var panelWidth = PanelMetrics.foldWidth
        var panelHeight = PanelMetrics.foldHeight
        var seatWidth = PanelMetrics.seat
        var seatMargin = 12.0
        var lowerOpacity = 0.0
        var lowerBlur = 12.0
        /// 0 while the lower block is lifted and small, 1 once it has settled.
        var lowerSettle = 0.0
    }

    /// Everything the shaders need for one frame, in shader units (centre origin, y up).
    struct Frame {
        var time: Float
        var stageA: Int32
        var stageB: Int32
        var mix: Float
        var rotation: SIMD2<Float>
        var voice: Float
        var card: SIMD4<Float>
        var cardRadius: Float
        var disc: SIMD4<Float>
        var agent: SIMD4<Float>
        var dots: [SIMD4<Float>]
        /// Points per shader unit: the stage's shorter side.
        var unit: Float
    }

    @Published private(set) var view = Snapshot()
    @Published private(set) var layout = Layout()

    // A decision rests for its hold, then the agent thinks for `morph` while
    // everything melts into the next one. After the last beat the panel folds
    // away while it thinks, and unfolds into the next morning.
    private var beat = Pace.stages - 1
    private var hold = Pace.hold(Pace.stages - 1)
    private var local = Pace.hold(Pace.stages - 1) + Pace.morph - 1.1 // open folded, a moment before it wakes
    // Where the agent sits: 0 in the pill, 1 in the dial, on a spring.
    private var seat = 0.0
    private var seatVelocity = 0.0
    // The agent's dots and their velocities, eased by a spring.
    private var dots = LiquidAgentModel.pose(.rest, time: 0, voice: 0)
    private var dotVelocity = [SIMD3<Double>](repeating: .zero, count: 6)
    private var time = 0.0
    private var yaw = 0.4
    // Speak: no microphone, just the shape of one. It "hears" the next
    // decision's question, then thinks and answers with that decision.
    private var listening = false
    private var listenTime = 0.0
    private var voice = 0.0
    // The reply it goes with: the one you tap, or the suggested one if you
    // leave it. Either way it is chosen visibly before it starts thinking.
    private var pick = -1
    private var auto = false

    private var folded = true
    private var panelWidth = Tween(PanelMetrics.foldWidth)
    private var panelHeight = Tween(PanelMetrics.foldHeight)
    private var seatWidth = Tween(PanelMetrics.seat)
    private var seatMargin = Tween(12)
    private var lowerOpacity = Tween(0)
    private var lowerBlur = Tween(12)
    private var lowerSettle = Tween(0)

    /// Scales the panel to the stage, from about a phone's width up.
    static func panelScale(for size: CGSize) -> CGFloat {
        max(0.01, min(1.1, size.width * 0.74 / PanelMetrics.width, size.height * 0.44 / PanelMetrics.height))
    }

    func skip(_ index: Int) {
        guard !listening, pick < 0, local < hold, view.confirmed else { return }
        pick = index
        auto = false
        local = max(local, hold - Pace.pick)
    }

    func speak() {
        guard !listening, pick < 0, local < hold, !view.folded else { return }
        listening = true
        listenTime = 0
    }

    private enum AgentState { case rest, talk, think, listen, wait }

    /// The agent is six dots (x, y, radius, in its own scale) that spring toward
    /// a pose for each state. Resting it is one soft dot; talking, three dots bob
    /// like a typing indicator; thinking, a cluster circles and breathes;
    /// listening, a core swells with your voice while satellites drift. Dots with
    /// nothing to do hide inside the others.
    private static func pose(_ state: AgentState, time t: Double, voice: Double) -> [SIMD3<Double>] {
        switch state {
        case .wait:
            // Waiting on you: the dot breathes while one small dot circles it, so
            // it reads as attentive rather than finished.
            let a = t * 1.4
            let core = 0.5 + 0.03 * sin(t * 1.6)
            let hidden = SIMD3(0, 0, 0.28)
            return [SIMD3(0, 0, core), SIMD3(cos(a) * 0.86, sin(a) * 0.86, 0.12), hidden, hidden, hidden, hidden]
        case .talk:
            let row = [-0.62, 0, 0.62].enumerated().map { i, x in
                SIMD3(x, 0.16 * sin(t * 6.5 - Double(i) * 0.9), 0.27)
            }
            return row + row.map { SIMD3($0.x, $0.y, 0.15) }
        case .think:
            let ring = 0.52 + 0.1 * sin(t * 2.1)
            let cluster = (0..<5).map { i -> SIMD3<Double> in
                let a = t * 1.5 + Double(i) / 5 * .pi * 2
                return SIMD3(cos(a) * ring, sin(a) * ring, 0.2 + 0.05 * sin(t * 3 + Double(i) * 1.3))
            }
            return cluster + [SIMD3(0, 0, 0.12)]
        case .listen:
            let satellites = (0..<4).map { i -> SIMD3<Double> in
                let a = t * 0.5 + Double(i) / 4 * .pi * 2
                let r = 0.8 + 0.12 * voice
                return SIMD3(cos(a) * r, sin(a) * r, 0.09 + 0.08 * voice)
            }
            return [SIMD3(0, 0, 0.36 + 0.22 * voice)] + satellites + [SIMD3(0, 0, 0.2)]
        case .rest:
            let hidden = SIMD3(0, 0, 0.3)
            return [SIMD3(0, 0, 0.6 + 0.03 * sin(t * 1.6)), hidden, hidden, hidden, hidden, hidden]
        }
    }

    private func setFolded(_ value: Bool) {
        guard value != folded else { return }
        folded = value
        if value {
            panelWidth.go(to: PanelMetrics.foldWidth, at: time, duration: 0.56, delay: 0.12, curve: .standard)
            panelHeight.go(to: PanelMetrics.foldHeight, at: time, duration: 0.6, curve: .standard)
            seatWidth.go(to: PanelMetrics.seat, at: time, duration: 0.56, curve: .soft)
            seatMargin.go(to: 12, at: time, duration: 0.56, curve: .soft)
            // Everything below the top row leaves first when it folds.
            lowerOpacity.go(to: 0, at: time, duration: 0.24, curve: .ease)
            lowerBlur.go(to: 12, at: time, duration: 0.24, curve: .ease)
            lowerSettle.go(to: 0, at: time, duration: 0.3, curve: .ease)
        } else {
            panelWidth.go(to: PanelMetrics.width, at: time, duration: 1.5, curve: .soft)
            panelHeight.go(to: PanelMetrics.height, at: time, duration: 1.5, curve: .soft)
            seatWidth.go(to: 0, at: time, duration: 1.1, curve: .soft)
            seatMargin.go(to: 4, at: time, duration: 1.1, curve: .soft)
            // It waits for the panel to be mostly open, then settles in.
            lowerOpacity.go(to: 1, at: time, duration: 0.76, delay: 0.56, curve: .ease)
            lowerBlur.go(to: 0, at: time, duration: 0.9, delay: 0.56, curve: .ease)
            lowerSettle.go(to: 1, at: time, duration: 1.3, delay: 0.48, curve: .soft)
        }
    }

    /// Advances the morning by `dt` seconds and describes the frame to draw.
    func step(dt: Double, size: CGSize) -> Frame? {
        let unit = min(size.width, size.height)
        guard unit > 0, unit.isFinite else { return nil }
        time += dt
        local += dt
        if listening {
            listenTime += dt
            if listenTime >= Pace.listen {
                listening = false
                local = hold // heard it: start thinking
            } else {
                local = min(local, hold - Pace.pick - 0.01) // hold still while listening
            }
        }
        // A syllable-like envelope while listening, settling to nothing after.
        let voiceTarget = listening ? 0.3 + 0.6 * abs(sin(time * 8.3) * sin(time * 2.9 + 1)) : 0
        voice += (voiceTarget - voice) * min(1, dt * 12)
        if local >= hold + Pace.morph {
            local -= hold + Pace.morph
            beat = (beat + 1) % Pace.stages
            hold = Pace.hold(beat)
            pick = -1
        }
        if pick < 0, !listening, local >= hold - Pace.pick, local < hold {
            pick = 0
            auto = true
        }

        let thinking = local >= hold
        let speaking = !thinking && !listening
        let nowFolded = (beat == Pace.stages - 1 && thinking) || (beat == 0 && local < Pace.unfold)
        let sayWords = Pace.sayWords[beat]
        let sayAt = beat == 0 ? local - Pace.wake : local // the morning line waits for the panel to open
        var next = Snapshot()
        next.item = speaking ? beat : (beat + 1) % Pace.stages
        next.folded = nowFolded
        next.thinking = thinking
        next.line = thinking && local - hold > Pace.morph / 2 ? 1 : 0
        next.listening = listening
        next.words = listening ? Int(listenTime / 0.36) + 1 : 0
        next.said = speaking && sayAt > 0 ? min(sayWords, Int(sayAt / Pace.word) + 1) : 0
        next.confirmed = speaking && sayAt > Double(sayWords) * Pace.word + 0.45
        // The chosen reply stays while it thinks, like a sent message.
        next.picked = local >= hold - Pace.pick ? pick : -1
        next.auto = local >= hold - Pace.pick && pick >= 0 && auto
        if next != view { view = next }
        setFolded(nowFolded)

        // It turns on its own, a little faster while the agent thinks.
        yaw += dt * (thinking ? 0.5 : 0.22)
        let pitch = sin(time * 0.3) * 0.15
        let progress = min(1, max(0, (local - hold) / Pace.morph))
        let mix = progress < 0.5 ? 4 * progress * progress * progress : 1 - pow(-2 * progress + 2, 3) / 2

        // The agent: dots that split, circle and fuse with what it is doing.
        let talking = speaking && next.said > 0 && next.said < sayWords
        let state: AgentState = thinking ? .think : listening ? .listen : talking ? .talk : next.confirmed ? .wait : .rest
        let target = Self.pose(state, time: time, voice: voice)
        // A soft spring (damping about 0.8) so every change of state flows.
        let stepTime = min(dt, 1.0 / 30)
        for index in 0..<6 {
            dotVelocity[index] += ((target[index] - dots[index]) * 120 - dotVelocity[index] * 18) * stepTime
            dots[index] += dotVelocity[index] * stepTime
        }
        seatVelocity += (((nowFolded ? 0 : 1) - seat) * 24 - seatVelocity * 9.8) * stepTime // about 1.4 s, no bounce
        seat += seatVelocity * stepTime
        // Should anything ever go non-finite, start the springs over rather
        // than lose the agent for good.
        if !seat.isFinite || !seatVelocity.isFinite {
            seat = nowFolded ? 0 : 1
            seatVelocity = 0
        }
        if dots.contains(where: { !($0.x.isFinite && $0.y.isFinite && $0.z.isFinite) }) {
            dots = target
            dotVelocity = [SIMD3<Double>](repeating: .zero, count: 6)
        }

        var shape = Layout()
        shape.panelWidth = panelWidth.value(at: time)
        shape.panelHeight = panelHeight.value(at: time)
        shape.seatWidth = max(0, seatWidth.value(at: time))
        shape.seatMargin = seatMargin.value(at: time)
        shape.lowerOpacity = min(1, max(0, lowerOpacity.value(at: time)))
        shape.lowerBlur = max(0, lowerBlur.value(at: time))
        shape.lowerSettle = lowerSettle.value(at: time)
        if shape != layout { layout = shape }

        // The panel sits at the centre of the stage. Positions below are in
        // points from that centre, y down, then turned into shader units.
        let s = Double(Self.panelScale(for: size))
        let left = -shape.panelWidth * s / 2
        let top = -shape.panelHeight * s / 2
        // The disc travels between the pill's seat and the dial, growing as it
        // drops. The seat's height holds still while its width folds away.
        let seatRadius = PanelMetrics.seat / 2
        let seatX = left + (PanelMetrics.padding + seatRadius) * s
        let seatY = top + (PanelMetrics.padding + PanelMetrics.topRow / 2) * s
        // The lower block scales about its top centre and lifts while folded.
        let grow = 0.98 + 0.02 * shape.lowerSettle
        let lift = -10 * (1 - shape.lowerSettle)
        let originX = PanelMetrics.padding + PanelMetrics.lowerWidth / 2
        let dialX = left + (originX + (PanelMetrics.dialCenter.x - PanelMetrics.lowerWidth / 2) * grow) * s
        let dialY = top + (PanelMetrics.lowerTop + lift + PanelMetrics.dialCenter.y * grow) * s
        let dialRadius = PanelMetrics.dial / 2 * grow
        let discX = seatX + (dialX - seatX) * seat
        let discY = seatY + (dialY - seatY) * seat
        let discRadius = (seatRadius + (dialRadius - seatRadius) * seat) * s
        // Folded the agent sits straight on the glass; its white face only
        // fills in as it drops into the dial.
        let face = min(1, max(0, (seat - 0.15) / 0.6))
        let faceAlpha = face * face * (3 - 2 * face)

        let u = Double(unit)
        return Frame(
            time: Float(time),
            stageA: Int32(beat),
            stageB: Int32((beat + 1) % Pace.stages),
            mix: Float(mix),
            rotation: SIMD2(Float(yaw), Float(pitch)),
            voice: Float(voice),
            card: SIMD4(0, 0, Float(shape.panelWidth * s / 2 / u), Float(shape.panelHeight * s / 2 / u)),
            cardRadius: Float(40 * s / u),
            disc: SIMD4(Float(discX / u), Float(-discY / u), Float(discRadius / u), Float(faceAlpha)),
            // The agent spans a little over half the dial.
            agent: SIMD4(Float(discX / u), Float(-discY / u), Float(discRadius * 0.5 / u), 0),
            dots: dots.map { SIMD4(Float($0.x), Float($0.y), Float($0.z), 0) },
            unit: Float(unit)
        )
    }
}

// MARK: - Metal

private struct LiquidChromeSurface: UIViewRepresentable {
    let model: LiquidAgentModel
    let blur: Double
    let background: Color
    let still: Bool

    func makeCoordinator() -> LiquidChromeRenderer { LiquidChromeRenderer(model: model) }

    func makeUIView(context: Context) -> MTKView {
        let view = MTKView(frame: .zero, device: LiquidChromeRenderer.resources?.device)
        view.colorPixelFormat = .bgra8Unorm
        view.preferredFramesPerSecond = 60
        // The renderer sizes the drawable itself, at no more than 2x.
        view.autoResizeDrawable = false
        (view.layer as? CAMetalLayer)?.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
        view.delegate = context.coordinator
        view.isUserInteractionEnabled = false
        view.isOpaque = true
        return view
    }

    func updateUIView(_ view: MTKView, context: Context) {
        var red: CGFloat = 1, green: CGFloat = 1, blue: CGFloat = 1, alpha: CGFloat = 1
        UIColor(background).getRed(&red, green: &green, blue: &blue, alpha: &alpha)
        context.coordinator.background = SIMD4(Float(red), Float(green), Float(blue), 1)
        context.coordinator.blur = Float(blur)
        context.coordinator.still = still
        view.preferredFramesPerSecond = still ? 4 : 60
    }
}

final class LiquidChromeRenderer: NSObject, MTKViewDelegate {
    struct Resources {
        let device: MTLDevice
        let queue: MTLCommandQueue
        let chrome: MTLRenderPipelineState
        let blur: MTLRenderPipelineState
        let composite: MTLRenderPipelineState

        init?() {
            guard let device = MTLCreateSystemDefaultDevice(),
                  let queue = device.makeCommandQueue(),
                  let url = Bundle.module.url(forResource: "LiquidChrome", withExtension: "metal", subdirectory: "LiquidChromeAgent"),
                  let source = try? String(contentsOf: url, encoding: .utf8) else { return nil }
            do {
                let library = try device.makeLibrary(source: source, options: nil)
                func pipeline(_ fragment: String) throws -> MTLRenderPipelineState {
                    let descriptor = MTLRenderPipelineDescriptor()
                    descriptor.vertexFunction = library.makeFunction(name: "liquidVertex")
                    descriptor.fragmentFunction = library.makeFunction(name: fragment)
                    descriptor.colorAttachments[0].pixelFormat = .bgra8Unorm
                    return try device.makeRenderPipelineState(descriptor: descriptor)
                }
                chrome = try pipeline("liquidChrome")
                blur = try pipeline("liquidBlur")
                composite = try pipeline("liquidComposite")
            } catch {
                #if DEBUG
                print("Liquid Chrome Agent Metal shader: \(error)")
                #endif
                return nil
            }
            self.device = device
            self.queue = queue
        }
    }

    // These mirror the structs in LiquidChrome.metal field for field.
    struct ChromeUniforms {
        var res: SIMD2<Float>
        var rot: SIMD2<Float>
        var offset: SIMD2<Float>
        var time: Float
        var blend: Float
        var focal: Float
        var voice: Float
        var stageA: Int32
        var stageB: Int32
        var bg: SIMD4<Float>
    }

    struct BlurUniforms {
        var card: SIMD4<Float>
        var res: SIMD2<Float>
        var unit: Float
        var blur: Float
        var cardR: Float
    }

    struct CompositeUniforms {
        var card: SIMD4<Float>
        var disc: SIMD4<Float>
        var agent: SIMD4<Float>
        var dots: (SIMD4<Float>, SIMD4<Float>, SIMD4<Float>, SIMD4<Float>, SIMD4<Float>, SIMD4<Float>)
        var res: SIMD2<Float>
        var unit: Float
        var cardR: Float
    }

    static let resources = Resources()
    // The chrome sits behind the panel at this focal length (larger is bigger).
    // At 1.0 the widest form, spikes included, spans about three quarters of the
    // stage's shorter side, so it is never cropped.
    static let focal: Float = 1.35

    var background = SIMD4<Float>(1, 1, 1, 1)
    var blur: Float = 12
    var still = false
    private let model: LiquidAgentModel
    private var lastTime: CFTimeInterval?
    private var sharp: MTLTexture?
    private var soft: MTLTexture?

    init(model: LiquidAgentModel) {
        self.model = model
    }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

    private func target(_ device: MTLDevice, width: Int, height: Int, mipmapped: Bool) -> MTLTexture? {
        let descriptor = MTLTextureDescriptor.texture2DDescriptor(
            pixelFormat: .bgra8Unorm, width: width, height: height, mipmapped: mipmapped
        )
        descriptor.usage = [.renderTarget, .shaderRead]
        descriptor.storageMode = .private
        return device.makeTexture(descriptor: descriptor)
    }

    private func pass(_ texture: MTLTexture) -> MTLRenderPassDescriptor {
        let descriptor = MTLRenderPassDescriptor()
        descriptor.colorAttachments[0].texture = texture
        descriptor.colorAttachments[0].loadAction = .dontCare
        descriptor.colorAttachments[0].storeAction = .store
        return descriptor
    }

    func draw(in view: MTKView) {
        guard let resources = Self.resources else { return }
        let bounds = view.bounds.size
        guard bounds.width >= 1, bounds.height >= 1 else { return }
        // Drawn at the screen's density, capped at 2x like the web version.
        let density = min(max(view.traitCollection.displayScale, 1), 2)
        let pixels = CGSize(width: (bounds.width * density).rounded(), height: (bounds.height * density).rounded())
        if view.drawableSize != pixels {
            view.drawableSize = pixels
            sharp = nil
            soft = nil
        }

        let now = CACurrentMediaTime()
        let dt = still ? 0 : min(0.05, now - (lastTime ?? now))
        lastTime = now
        guard let frame = model.step(dt: dt, size: bounds) else { return }

        let width = Int(pixels.width), height = Int(pixels.height)
        // The blur reads the chrome through its mipmaps, so each of its few taps
        // is already an average of the area around it: no ghost copies or rings.
        if sharp == nil { sharp = target(resources.device, width: width, height: height, mipmapped: true) }
        if soft == nil { soft = target(resources.device, width: width, height: height, mipmapped: false) }
        guard let sharp, let soft,
              let drawable = view.currentDrawable, let screen = view.currentRenderPassDescriptor,
              let commands = resources.queue.makeCommandBuffer() else { return }

        let res = SIMD2(Float(width), Float(height))
        let scale = Float(density)

        // Pass 1: the chrome.
        var chrome = ChromeUniforms(
            res: res, rot: frame.rotation, offset: .zero, time: frame.time, blend: frame.mix,
            focal: Self.focal, voice: frame.voice, stageA: frame.stageA, stageB: frame.stageB, bg: background
        )
        guard let first = commands.makeRenderCommandEncoder(descriptor: pass(sharp)) else { return }
        first.setRenderPipelineState(resources.chrome)
        first.setFragmentBytes(&chrome, length: MemoryLayout<ChromeUniforms>.stride, index: 0)
        first.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        first.endEncoding()
        guard let mipmaps = commands.makeBlitCommandEncoder() else { return }
        mipmaps.generateMipmaps(for: sharp)
        mipmaps.endEncoding()

        // Pass 2: lens blur, none over the page and heavy under the panel.
        var lens = BlurUniforms(
            card: frame.card, res: res, unit: frame.unit * scale,
            blur: blur * (0.9 + 0.1 * sin(frame.time * 0.7)) * scale, cardR: frame.cardRadius
        )
        guard let second = commands.makeRenderCommandEncoder(descriptor: pass(soft)) else { return }
        second.setRenderPipelineState(resources.blur)
        second.setFragmentBytes(&lens, length: MemoryLayout<BlurUniforms>.stride, index: 0)
        second.setFragmentTexture(sharp, index: 0)
        second.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        second.endEncoding()

        // Pass 3: frosted panel, dial face and the agent.
        let d = frame.dots
        var glass = CompositeUniforms(
            card: frame.card, disc: frame.disc, agent: frame.agent,
            dots: (d[0], d[1], d[2], d[3], d[4], d[5]),
            res: res, unit: frame.unit * scale, cardR: frame.cardRadius
        )
        guard let third = commands.makeRenderCommandEncoder(descriptor: screen) else { return }
        third.setRenderPipelineState(resources.composite)
        third.setFragmentBytes(&glass, length: MemoryLayout<CompositeUniforms>.stride, index: 0)
        third.setFragmentTexture(soft, index: 0)
        third.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        third.endEncoding()

        commands.present(drawable)
        commands.commit()
    }
}

/// Shown only where Metal is missing: a soft ball and a milky pane, advanced by
/// a timer so the morning still plays.
private struct LiquidChromeFallback: View {
    @ObservedObject var model: LiquidAgentModel
    let scale: CGFloat
    private let tick = Timer.publish(every: 1.0 / 30, on: .main, in: .common).autoconnect()

    var body: some View {
        GeometryReader { proxy in
            let side = min(proxy.size.width, proxy.size.height)
            ZStack {
                Circle()
                    .fill(RadialGradient(
                        stops: [
                            .init(color: .white, location: 0), .init(color: Color(white: 0.6), location: 0.38),
                            .init(color: Color(white: 0.1), location: 0.62), .init(color: Color(white: 0.85), location: 1),
                        ],
                        center: UnitPoint(x: 0.5, y: 0.3), startRadius: 0, endRadius: side * 0.45
                    ))
                    .frame(width: side * 0.8, height: side * 0.8)
                    .blur(radius: 12)
                RoundedRectangle(cornerRadius: 40 * scale)
                    .fill(Color(white: 0.97).opacity(0.82))
                    .frame(width: model.layout.panelWidth * scale, height: model.layout.panelHeight * scale)
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
            .onReceive(tick) { _ in _ = model.step(dt: 1.0 / 30, size: proxy.size) }
        }
    }
}

// MARK: - Type

private enum Weight { case regular, medium, bold }

private func poppins(_ size: CGFloat, _ weight: Weight = .regular) -> Font {
    switch weight {
    case .regular: DesignFont.bundled("Poppins-Regular", size: size, fallback: .system(size: size))
    case .medium: DesignFont.bundled("Poppins-Medium", size: size, fallback: .system(size: size, weight: .medium))
    case .bold: DesignFont.bundled("Poppins-SemiBold", size: size, fallback: .system(size: size, weight: .bold))
    }
}

/// The same face as a UIFont, for measuring where a line wraps.
private func poppinsMetrics(_ size: CGFloat) -> UIFont {
    _ = poppins(size) // registers the bundled fonts
    return UIFont(name: "Poppins-Regular", size: size) ?? .systemFont(ofSize: size)
}

// MARK: - Entrances

/// Animates a view in once, when it appears, the way a CSS keyframe with
/// `animation-fill-mode: both` does.
private struct Enter: ViewModifier {
    var opacity: Double = 0
    var blur: CGFloat = 0
    var y: CGFloat = 0
    var scale: CGFloat = 1
    let animation: Animation
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        let on = shown || reduceMotion
        content
            .opacity(on ? 1 : opacity)
            .blur(radius: on ? 0 : blur)
            .scaleEffect(on ? 1 : scale)
            .offset(y: on ? 0 : y)
            .onAppear { withAnimation(animation) { shown = true } }
    }
}

private extension View {
    /// Fades up 3 points over 420 ms.
    func fadeIn(delay: Double = 0, s: CGFloat) -> some View {
        modifier(Enter(y: 3 * s, animation: .out(0.42).delay(delay)))
    }

    /// Pops from small on a spring.
    func popIn(delay: Double = 0) -> some View {
        modifier(Enter(scale: 0.3, animation: .pop(0.52).delay(delay)))
    }
}

/// A 0 to 1 value that runs once when the view appears, for drawn-on effects.
private struct Reveal<Content: View>: View {
    let animation: Animation
    @ViewBuilder let content: (CGFloat) -> Content
    @State private var progress: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        content(reduceMotion ? 1 : progress)
            .onAppear { withAnimation(animation) { progress = 1 } }
    }
}

// MARK: - Panel

private struct LiquidPanel: View {
    @ObservedObject var model: LiquidAgentModel
    let s: CGFloat

    var body: some View {
        let view = model.view
        let layout = model.layout
        let corner = RoundedRectangle(cornerRadius: 40 * s)
        Color.clear
            .frame(width: layout.panelWidth * s, height: layout.panelHeight * s)
            .overlay(alignment: .topLeading) {
                ZStack(alignment: .topLeading) {
                    TopRow(model: model, view: view, layout: layout, s: s)
                        .frame(width: max(0, layout.panelWidth - PanelMetrics.padding * 2) * s, height: PanelMetrics.topRow * s)
                        .offset(x: PanelMetrics.padding * s, y: PanelMetrics.padding * s)
                    // Everything below the top row. It fades and settles in after
                    // the panel starts to open, and leaves first when it folds.
                    LowerBlock(model: model, view: view, s: s)
                        .frame(width: PanelMetrics.lowerWidth * s, alignment: .topLeading)
                        .opacity(layout.lowerOpacity)
                        .blur(radius: layout.lowerOpacity > 0 ? layout.lowerBlur * s : 0)
                        .scaleEffect(0.98 + 0.02 * layout.lowerSettle, anchor: .top)
                        .offset(
                            x: PanelMetrics.padding * s,
                            y: (PanelMetrics.lowerTop - 10 * (1 - layout.lowerSettle)) * s
                        )
                        .allowsHitTesting(!view.folded)
                        .accessibilityHidden(view.folded)
                }
                .fixedSize()
            }
            .clipShape(corner)
            .contentShape(corner)
            // The panel itself swallows taps, so only its buttons act.
            .onTapGesture {}
    }
}

private struct TopRow: View {
    let model: LiquidAgentModel
    let view: LiquidAgentModel.Snapshot
    let layout: LiquidAgentModel.Layout
    let s: CGFloat

    var body: some View {
        let decision = decisions[view.item]
        HStack(spacing: 0) {
            // The agent's seat while folded: the shader draws it here, then
            // drops it into the dial as the panel opens.
            Color.clear
                .frame(width: layout.seatWidth * s, height: PanelMetrics.seat * s)
                .padding(.trailing, layout.seatMargin * s)
            if view.folded {
                Thought(text: view.thinking ? decision.thinking[view.line] : decision.thinking[1], size: 15, lineHeight: 20, tracking: -0.01, s: s)
                    .lineLimit(1)
                    .id("f\(view.item)\(view.line)")
            } else {
                Text("Good morning, Alex")
                    .font(poppins(15 * s, .medium))
                    .tracking(-0.15 * s)
                    .lineLimit(1)
                    .foregroundStyle(.black)
                    .padding(.leading, 4 * s)
                    .fadeIn(s: s)
                    .id("t\(view.item)")
            }
            Spacer(minLength: 12 * s)
            SpeakButton(listening: view.listening, s: s) { model.speak() }
                .disabled(view.thinking || view.folded)
        }
    }
}

/// Speak: no microphone, just the shape of one. While it listens the mic turns
/// into a live level.
private struct SpeakButton: View {
    let listening: Bool
    let s: CGFloat
    let action: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle().fill(listening ? Color.black : Color.white.opacity(0.65))
                // A hairline ring just outside the tile.
                Circle().strokeBorder(Color.white.opacity(listening ? 0 : 0.8), lineWidth: s).padding(-s)
                if listening {
                    TimelineView(.animation(paused: reduceMotion)) { context in
                        let t = context.date.timeIntervalSinceReferenceDate
                        HStack(spacing: 2 * s) {
                            ForEach(0..<4, id: \.self) { index in
                                let phase = (t + Double(index) * 0.17) / 0.7
                                Capsule()
                                    .fill(.white)
                                    .frame(width: 2 * s, height: (reduceMotion ? 4 : 4 + 12 * (0.5 - 0.5 * cos(phase * 2 * .pi))) * s)
                            }
                        }
                        .frame(width: 16 * s, height: 16 * s)
                    }
                } else {
                    MicShape()
                        .stroke(.black, style: StrokeStyle(lineWidth: 1.8 * 0.75 * s, lineCap: .round, lineJoin: .round))
                        .frame(width: 18 * s, height: 18 * s)
                }
            }
            .frame(width: 46 * s, height: 46 * s)
            .animation(.easeInOut(duration: 0.3), value: listening)
        }
        .buttonStyle(PressScale(enabled: false))
        .accessibilityLabel(listening ? "Listening" : "Speak")
        .accessibilityAddTraits(listening ? .isSelected : [])
    }
}

private struct MicShape: Shape {
    func path(in rect: CGRect) -> Path {
        let k = rect.width / 24
        var path = Path()
        path.addRoundedRect(in: CGRect(x: 9 * k, y: 3 * k, width: 6 * k, height: 11 * k), cornerSize: CGSize(width: 3 * k, height: 3 * k))
        path.move(to: CGPoint(x: 5.5 * k, y: 11 * k))
        path.addArc(center: CGPoint(x: 12 * k, y: 11 * k), radius: 6.5 * k, startAngle: .degrees(180), endAngle: .degrees(0), clockwise: true)
        path.move(to: CGPoint(x: 12 * k, y: 17.5 * k))
        path.addLine(to: CGPoint(x: 12 * k, y: 21 * k))
        return path
    }
}

/// What it is doing while it wakes and works. Its words drift from blue through
/// warm gold to silver, each dark enough to read.
private struct Thought: View {
    let text: String
    let size: CGFloat
    let lineHeight: CGFloat
    let tracking: CGFloat
    let s: CGFloat
    @State private var start = Date()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let tint: [(Color, Double)] = [
        (Color(red: 0x3f / 255, green: 0x62 / 255, blue: 0xa6 / 255), 0),
        (Color(red: 0x8a / 255, green: 0x64 / 255, blue: 0x18 / 255), 0.33),
        (Color(red: 0x5f / 255, green: 0x67 / 255, blue: 0x73 / 255), 0.66),
        (Color(red: 0x3f / 255, green: 0x62 / 255, blue: 0xa6 / 255), 1),
    ]
    // Two tiles of the tint side by side, so it can slide without a seam.
    private static let stops: [Gradient.Stop] = [0.0, 1.0].flatMap { (tile: Double) -> [Gradient.Stop] in
        tint.map { Gradient.Stop(color: $0.0, location: (tile + $0.1) / 2) }
    }

    var body: some View {
        TimelineView(.animation(paused: reduceMotion)) { context in
            // The tint is twice as wide as the text and slides one full tile every 1.8 s.
            let phase = reduceMotion ? 0.5 : context.date.timeIntervalSince(start).truncatingRemainder(dividingBy: 1.8) / 1.8
            let offset = -1 + 2 * phase
            Text(text)
                .font(poppins(size * s))
                .tracking(tracking * size * s)
                .lineLimit(1)
                .frame(height: lineHeight * s)
                .foregroundStyle(LinearGradient(
                    stops: Self.stops,
                    startPoint: UnitPoint(x: offset - 2, y: 0.5),
                    endPoint: UnitPoint(x: offset + 2, y: 0.5)
                ))
        }
        .modifier(Enter(blur: 4 * s, y: 2 * s, animation: .out(0.48)))
    }
}

private struct LowerBlock: View {
    let model: LiquidAgentModel
    let view: LiquidAgentModel.Snapshot
    let s: CGFloat

    var body: some View {
        let decision = decisions[view.item]
        // While it starts thinking the view has moved on to the next decision,
        // but the reply it chose still belongs to this one.
        let replyItem = view.thinking ? (view.item + Pace.stages - 1) % Pace.stages : view.item
        // The card is never empty: it switches to the next app the moment the
        // agent starts working in it, and until then keeps the last one.
        let working = view.thinking ? view.line == 1 : !view.listening
        let cardItem = working ? view.item : (view.item + Pace.stages - 1) % Pace.stages

        VStack(alignment: .leading, spacing: 20 * s) {
            // What it says and your replies to it, as one conversation block,
            // straight on the glass with no tile.
            VStack(alignment: .leading, spacing: 10 * s) {
                Group {
                    // Before its first word lands it is still working, so the
                    // line keeps its last thought instead of going blank.
                    if view.thinking || (!view.listening && view.said == 0) {
                        Thought(text: decision.thinking[view.thinking ? view.line : 1], size: 18, lineHeight: 25, tracking: -0.015, s: s)
                            .id("k\(view.item)\(view.thinking ? view.line : 1)")
                    } else {
                        SpokenLine(
                            text: view.listening ? decision.ask : decision.say,
                            revealed: view.listening ? view.words : view.said,
                            color: view.listening ? .black.opacity(0.6) : .black,
                            s: s
                        )
                        .id(view.listening ? "heard" : "s\(view.item)")
                    }
                }
                .padding(.horizontal, 8 * s)
                .padding(.top, 4 * s)
                .frame(width: PanelMetrics.lowerWidth * s, height: 54 * s, alignment: .topLeading)

                // Your replies, once it has spoken: three things you might say
                // next, the suggested one filled black. Tap one, or leave them
                // and it picks the suggested one: the chosen reply presses in and
                // turns black while the others stay in place, dimmed. All three
                // hold while the agent starts thinking, then fade out together.
                HStack(spacing: 6 * s) {
                    if !view.listening && (view.confirmed || view.picked >= 0) {
                        ForEach(Array(decisions[replyItem].replies.enumerated()), id: \.offset) { index, reply in
                            ReplyChip(
                                label: reply,
                                index: index,
                                picked: view.picked,
                                auto: view.auto,
                                leaving: view.thinking && view.line == 1,
                                s: s
                            ) { model.skip(index) }
                            .id("r\(replyItem)\(index)")
                        }
                    }
                }
                .padding(.horizontal, 4 * s)
                .frame(width: PanelMetrics.lowerWidth * s, height: 34 * s, alignment: .leading)
            }

            HStack(spacing: 12 * s) {
                // The agent itself is drawn by the shader inside this ring.
                DialTicks(thinking: view.thinking, spinning: view.thinking || view.listening)
                    .frame(width: PanelMetrics.dial * s, height: PanelMetrics.dial * s)
                    .accessibilityHidden(true)

                // What it did, in the app it did it in, once it has said it.
                ZStack {
                    RoundedRectangle(cornerRadius: 32 * s).fill(.black)
                    AppCard(app: decisions[cardItem].app, s: s)
                        .padding(14 * s)
                        .modifier(Enter(blur: 6 * s, scale: 0.97, animation: .out(0.6)))
                        .id("c\(cardItem)")
                }
                .foregroundStyle(.white)
                .frame(height: PanelMetrics.dial * s)
            }
        }
    }
}

/// What it says, laid out whole from the start so revealing a word never reflows
/// the ones before it. Once the voice reaches a line's first word, the whole
/// line rises out of the blur together, with a small left-to-right lag.
private struct SpokenLine: View {
    let text: String
    let revealed: Int
    let color: Color
    let s: CGFloat

    private struct Word: Identifiable {
        let id: Int
        let text: String
        /// Index of the first word on this word's line.
        let lineStart: Int
    }

    private var lines: [[Word]] {
        let font = poppinsMetrics(18)
        let attributes: [NSAttributedString.Key: Any] = [.font: font, .kern: -0.27]
        let space = (" " as NSString).size(withAttributes: attributes).width
        let limit = PanelMetrics.lowerWidth - 16
        var result: [[Word]] = [[]]
        var width = 0.0
        for (index, word) in text.split(separator: " ").map(String.init).enumerated() {
            let wordWidth = (word as NSString).size(withAttributes: attributes).width
            if !result[result.count - 1].isEmpty, width + space + wordWidth > limit, result.count < 2 {
                result.append([])
                width = 0
            }
            let lineStart = result[result.count - 1].first?.lineStart ?? index
            width += (result[result.count - 1].isEmpty ? 0 : space) + wordWidth
            result[result.count - 1].append(Word(id: index, text: word, lineStart: lineStart))
        }
        return result
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                HStack(alignment: .firstTextBaseline, spacing: 0) {
                    ForEach(line) { word in
                        let on = word.lineStart < revealed
                        let delay = Double(word.id - word.lineStart) * 0.03
                        Text(word.text + " ")
                            .font(poppins(18 * s))
                            .tracking(-0.27 * s)
                            .foregroundStyle(color)
                            .fixedSize()
                            .offset(y: on ? 0 : 9 * s)
                            .animation(.soft(0.9).delay(delay), value: on)
                            .blur(radius: on ? 0 : 10 * s)
                            .animation(.rise(0.76).delay(delay), value: on)
                            .opacity(on ? 1 : 0)
                            .animation(.rise(0.62).delay(delay), value: on)
                    }
                }
                .frame(height: 25 * s)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(text)
    }
}

private struct ReplyChip: View {
    let label: String
    let index: Int
    let picked: Int
    let auto: Bool
    let leaving: Bool
    let s: CGFloat
    let action: () -> Void

    var body: some View {
        let chosen = picked == index
        let dropped = picked >= 0 && !chosen
        let dark = index == 0 || chosen
        let thumbs = label == thumbsUp
        Button(action: action) {
            Text(label)
                .font(poppins((thumbs ? 11.5 : 12) * s, .medium))
                .foregroundStyle(dark ? Color.white : Color.black)
                .padding(.horizontal, thumbs ? 0 : 14 * s)
                .frame(width: thumbs ? 34 * s : nil, height: 34 * s)
                .background(Capsule().fill(dark ? Color.black : Color.white))
                .fixedSize()
        }
        .buttonStyle(PressScale(enabled: picked < 0))
        // When it picks for you, a fingertip lands on the reply just before it
        // presses in, then lifts away.
        .overlay {
            if chosen && auto && !leaving {
                GeometryReader { proxy in
                    TouchPoint(s: s)
                        .position(x: proxy.size.width * 0.58, y: proxy.size.height * 0.56)
                }
                .allowsHitTesting(false)
            }
        }
        .keyframeAnimator(initialValue: CGFloat(1), trigger: chosen) { content, scale in
            content.scaleEffect(chosen ? scale : 1)
        } keyframes: { _ in
            KeyframeTrack {
                LinearKeyframe(1, duration: auto ? 0.14 : 0.001)
                CubicKeyframe(0.9, duration: 0.147)
                CubicKeyframe(1, duration: 0.273)
            }
        }
        .opacity(leaving ? 0 : dropped ? 0.4 : 1)
        .blur(radius: leaving ? 6 * s : 0)
        .animation(.timingCurve(0.3, 0, 0.2, 1, duration: 0.42).delay(leaving ? Double(index) * 0.06 : 0), value: leaving)
        .animation(.timingCurve(0.3, 0, 0.2, 1, duration: 0.42), value: picked)
        .modifier(Enter(blur: 6 * s, y: 8 * s, animation: .rise(0.62).delay(Double(index) * 0.07)))
        .allowsHitTesting(picked < 0)
        .accessibilityLabel(thumbs ? "Thumbs up" : label)
    }
}

private struct PressScale: ButtonStyle {
    let enabled: Bool

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(enabled && configuration.isPressed ? 0.96 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

/// The fingertip shown when it picks a reply for you.
private struct TouchPoint: View {
    let s: CGFloat
    @State private var start = Date()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    // Keyframes over 760 ms: time, opacity, scale.
    private static let frames: [(Double, Double, Double)] = [(0, 0, 0.5), (0.22, 1, 1), (0.55, 1, 0.86), (1, 0, 1.35)]

    var body: some View {
        TimelineView(.animation(paused: reduceMotion)) { context in
            let progress = min(1, context.date.timeIntervalSince(start) / 0.76)
            let index = min(Self.frames.count - 2, Self.frames.lastIndex { $0.0 <= progress } ?? 0)
            let from = Self.frames[index], to = Self.frames[index + 1]
            let eased = bezier(0.3, 0, 0.2, 1, (progress - from.0) / (to.0 - from.0))
            Circle()
                .fill(Color(white: 150 / 255).opacity(0.62))
                .overlay(Circle().strokeBorder(Color.white.opacity(0.85), lineWidth: 2 * s))
                .shadow(color: .black.opacity(0.12), radius: 4 * s, y: 2 * s)
                .frame(width: 36 * s, height: 36 * s)
                .scaleEffect(from.2 + (to.2 - from.2) * eased)
                .opacity(reduceMotion ? 0 : from.1 + (to.1 - from.1) * eased)
        }
    }
}

/// The ring of ticks around the agent. It turns while it thinks or listens.
private struct DialTicks: View {
    let thinking: Bool
    let spinning: Bool
    @State private var spinStart = Date()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(paused: !spinning || reduceMotion)) { context in
            let turn = spinning && !reduceMotion ? context.date.timeIntervalSince(spinStart) / 2.4 : 0
            Canvas { canvas, size in
                let k = size.width / 150
                for index in 0..<24 {
                    let angle = Double(index) / 24 * 2 * .pi + turn * 2 * .pi
                    let major = index % 6 == 0
                    let radius = (major ? 1.8 : 1) * k
                    let center = CGPoint(x: (75 + cos(angle) * 68) * k, y: (75 + sin(angle) * 68) * k)
                    let dot = Path(ellipseIn: CGRect(x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2))
                    canvas.fill(dot, with: .color(.black.opacity(thinking && major ? 1 : 0.3)))
                }
            }
        }
        .onChange(of: spinning) { _, _ in spinStart = Date() }
    }
}

// MARK: - Cards

private let lyftPink = Color(red: 1, green: 0, blue: 0xbf / 255)
private let dashRed = Color(red: 1, green: 0x30 / 255, blue: 0x08 / 255)

private func bundledImage(_ name: String) -> UIImage? {
    guard let url = Bundle.module.url(forResource: name, withExtension: "jpg", subdirectory: "LiquidChromeAgent") else { return nil }
    return UIImage(contentsOfFile: url.path)
}

private struct AppCard: View {
    let app: AgentApp
    let s: CGFloat

    var body: some View {
        switch app {
        case .oura: OuraCard(s: s)
        case .lyft: LyftCard(s: s)
        case .starbucks: DoorDashCard(s: s)
        }
    }
}

/// Every card opens with its app's icon, always the same size in the same
/// corner, so you can tell at a glance which app is talking. The marks are
/// simplified stand-ins, not the brands' official artwork.
private struct AppIcon: View {
    let app: AgentApp
    let s: CGFloat

    var body: some View {
        let side = 24 * s
        let shape = RoundedRectangle(cornerRadius: side * 0.28)
        ZStack {
            switch app {
            case .oura:
                shape.fill(Color(red: 0x0b / 255, green: 0x0b / 255, blue: 0x0c / 255))
                OuraMark()
                    .stroke(.white, style: StrokeStyle(lineWidth: 2 * 16 / 24 * s, lineCap: .round, lineJoin: .round))
                    .frame(width: 16 * s, height: 16 * s)
            case .lyft:
                shape.fill(lyftPink)
                Text("lyft")
                    .font(poppins(9 * s, .bold))
                    .tracking(-0.27 * s)
                    .foregroundStyle(.white)
            case .starbucks:
                shape.fill(dashRed)
                DashMark()
                    .fill(.white)
                    .frame(width: side * 0.78, height: side * 0.78)
            }
            shape.strokeBorder(Color.white.opacity(0.15), lineWidth: 1)
        }
        .frame(width: side, height: side)
        .popIn()
        .accessibilityLabel(app == .oura ? "Oura" : app == .lyft ? "Lyft" : "DoorDash")
    }
}

// A ring with a bar above it.
private struct OuraMark: Shape {
    func path(in rect: CGRect) -> Path {
        let k = rect.width / 24
        var path = Path()
        path.addEllipse(in: CGRect(x: (12 - 6.2) * k, y: (14 - 6.2) * k, width: 12.4 * k, height: 12.4 * k))
        path.move(to: CGPoint(x: 8.6 * k, y: 4.6 * k))
        path.addLine(to: CGPoint(x: 15.4 * k, y: 4.6 * k))
        return path
    }
}

private struct DashMark: Shape {
    func path(in rect: CGRect) -> Path {
        let k = rect.width / 24
        func point(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: (x + 0.4) * k, y: (y - 0.7) * k) }
        var path = Path()
        path.move(to: point(4.2, 8.3))
        path.addLine(to: point(14.5, 8.3))
        path.addArc(center: point(14.5, 12.7), radius: 4.4 * k, startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: false)
        path.addLine(to: point(9.3, 17.1))
        path.addLine(to: point(7.6, 14.6))
        path.addLine(to: point(14.5, 14.6))
        path.addArc(center: point(14.5, 12.7), radius: 1.9 * k, startAngle: .degrees(90), endAngle: .degrees(-90), clockwise: true)
        path.addLine(to: point(6, 10.8))
        path.closeSubpath()
        return path
    }
}

/// The head every card shares, in two clear levels: a quiet row with the app
/// icon, what this is and a secondary detail, then the one value that matters
/// set large on its own line.
private struct CardHead<Value: View, Detail: View>: View {
    let app: AgentApp
    let label: String
    let s: CGFloat
    @ViewBuilder let value: Value
    @ViewBuilder let detail: Detail

    var body: some View {
        VStack(alignment: .leading, spacing: 8 * s) {
            HStack(spacing: 0) {
                AppIcon(app: app, s: s)
                Text(label)
                    .font(poppins(12 * s))
                    .foregroundStyle(.white.opacity(0.6))
                    .lineLimit(1)
                    .padding(.leading, 8 * s)
                    .fadeIn(delay: 0.08, s: s)
                Spacer(minLength: 8 * s)
                detail.fixedSize().fadeIn(delay: 0.16, s: s)
            }
            .frame(height: 24 * s)
            value
                .font(poppins(26 * s, .medium))
                .tracking(-0.78 * s)
                .lineLimit(1)
                .frame(height: 26 * s)
                .fadeIn(delay: 0.12, s: s)
        }
    }
}

// One night as Oura charts it: stages in minutes from 1:04 am to 7:02 am.
// 0 awake, 1 REM, 2 light, 3 deep. 5h 40m asleep, 18m awake.
private let night: [(stage: Int, minutes: Double)] = [
    (0, 6), (2, 22), (3, 38), (2, 30), (1, 14), (2, 26), (3, 24), (2, 20), (0, 4),
    (2, 28), (1, 22), (2, 30), (3, 12), (2, 24), (1, 26), (2, 24), (0, 8),
]
// Oura's palette: cream for awake, three blues from REM down to deep.
private let stageColors = [
    Color(red: 0xf2 / 255, green: 0xeb / 255, blue: 0xe6 / 255),
    Color(red: 0xa8 / 255, green: 0xd8 / 255, blue: 0xf2 / 255),
    Color(red: 0x48 / 255, green: 0xb0 / 255, blue: 0xe6 / 255),
    Color(red: 0x2b / 255, green: 0x6a / 255, blue: 0x8f / 255),
]

private struct Hypnogram: View {
    var body: some View {
        Canvas { canvas, size in
            let total = night.reduce(0) { $0 + $1.minutes }
            let kx = size.width / total
            let ky = size.height / 54
            var at = 0.0
            for (index, bar) in night.enumerated() {
                let rect = CGRect(x: at * kx, y: Double(bar.stage) * 14 * ky, width: bar.minutes * kx, height: 12 * ky)
                canvas.fill(Path(rect), with: .color(stageColors[bar.stage]))
                if index + 1 < night.count {
                    let next = night[index + 1].stage
                    var joint = Path()
                    joint.move(to: CGPoint(x: (at + bar.minutes) * kx, y: (Double(min(bar.stage, next)) * 14 + 6) * ky))
                    joint.addLine(to: CGPoint(x: (at + bar.minutes) * kx, y: (Double(max(bar.stage, next)) * 14 + 6) * ky))
                    canvas.stroke(joint, with: .color(.white.opacity(0.35)), lineWidth: 1)
                }
                at += bar.minutes
            }
        }
        .accessibilityLabel("Sleep stages from 1:04 am to 7:02 am")
    }
}

/// Oura's Time Asleep card: the total and score, then the night itself.
private struct OuraCard: View {
    let s: CGFloat

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHead(app: .oura, label: "Time asleep", s: s) {
                Text("5h 40m")
            } detail: {
                (Text("Score ").foregroundStyle(.white.opacity(0.7)) + Text("62").font(poppins(11 * s, .medium)))
                    .font(poppins(11 * s))
                    .padding(.horizontal, 8 * s)
                    .padding(.vertical, 3 * s)
                    .background(Capsule().fill(.white.opacity(0.12)))
                    .offset(y: s)
            }
            Spacer(minLength: 0)
            Reveal(animation: .out(1.4).delay(0.25)) { progress in
                Hypnogram()
                    .frame(height: 30 * s)
                    .mask(alignment: .leading) {
                        GeometryReader { proxy in
                            Rectangle().frame(width: proxy.size.width * progress)
                        }
                    }
            }
            HStack {
                Text("1:04 am")
                Spacer()
                Text("7:02 am")
            }
            .font(poppins(11 * s))
            .foregroundStyle(.white.opacity(0.6))
            .padding(.top, 4 * s)
            .fadeIn(delay: 0.38, s: s)
        }
    }
}

private struct RouteShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: 14, y: 70))
        path.addLine(to: CGPoint(x: 14, y: 34))
        path.addLine(to: CGPoint(x: 58, y: 34))
        path.addLine(to: CGPoint(x: 58, y: 16))
        return path
    }
}

/// Lyft's Live Activity: when the car arrives, who is driving it and in what,
/// and the route on a small map to the side.
private struct LyftCard: View {
    let s: CGFloat

    var body: some View {
        HStack(spacing: 10 * s) {
            VStack(alignment: .leading, spacing: 0) {
                CardHead(app: .lyft, label: "Arrives in", s: s) {
                    Text("4 min")
                } detail: {
                    EmptyView()
                }
                Spacer(minLength: 0)
                HStack(spacing: 8 * s) {
                    Group {
                        if let face = bundledImage("driver-sam") {
                            Image(uiImage: face).resizable().scaledToFill()
                        } else {
                            Color.white.opacity(0.15).overlay(Text("S").font(poppins(12 * s, .medium)))
                        }
                    }
                    // Like the web layout, the photo gives up a point or two
                    // before the driver's name is cut short.
                    .frame(minWidth: 22 * s, idealWidth: 28 * s, maxWidth: 28 * s)
                    .frame(height: 28 * s)
                    .clipShape(Capsule())
                    .popIn()
                    VStack(alignment: .leading, spacing: 0) {
                        Text("Sam, 4.9 ★").font(poppins(12 * s, .medium)).frame(height: 15 * s)
                        Group {
                            Text("Grey Camry")
                            Text("7XJK284").tracking(0.44 * s)
                        }
                        .font(poppins(11 * s))
                        .foregroundStyle(.white.opacity(0.65))
                        .frame(height: 13.75 * s)
                    }
                    .lineLimit(1)
                    .fixedSize()
                    .layoutPriority(1)
                }
                .fadeIn(delay: 0.24, s: s)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            // The route: a few streets, the line it will drive, and the car on it.
            GeometryReader { proxy in
                // A 74 by 100 drawing, fitted inside the map and centred.
                let k = min(proxy.size.width / 74, proxy.size.height / 100)
                ZStack(alignment: .topLeading) {
                    Canvas { canvas, _ in
                        var streets = Path()
                        for x in [14.0, 30, 46, 62] {
                            streets.move(to: CGPoint(x: x, y: 0))
                            streets.addLine(to: CGPoint(x: x, y: 100))
                        }
                        for y in [16.0, 34, 52, 70, 88] {
                            streets.move(to: CGPoint(x: 0, y: y))
                            streets.addLine(to: CGPoint(x: 74, y: y))
                        }
                        canvas.stroke(streets, with: .color(.white.opacity(0.09)), lineWidth: 1.2)
                    }
                    Reveal(animation: .out(1.4).delay(0.4)) { progress in
                        RouteShape()
                            .trim(from: 0, to: progress)
                            .stroke(lyftPink, style: StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round))
                    }
                    Circle()
                        .fill(.black)
                        .overlay(Circle().stroke(lyftPink, lineWidth: 2))
                        .frame(width: 8, height: 8)
                        .offset(x: 10, y: 66)
                    RoundedRectangle(cornerRadius: 4)
                        .fill(.white)
                        .frame(width: 12, height: 12)
                        .offset(x: 52, y: 10)
                }
                .frame(width: 74, height: 100, alignment: .topLeading)
                .scaleEffect(k, anchor: .topLeading)
                .offset(x: (proxy.size.width - 74 * k) / 2, y: (proxy.size.height - 100 * k) / 2)
            }
            .frame(width: 68 * s)
            .background(Color(red: 0x1c / 255, green: 0x1d / 255, blue: 0x22 / 255))
            .clipShape(RoundedRectangle(cornerRadius: 18 * s))
            .popIn(delay: 0.16)
            .accessibilityHidden(true)
        }
    }
}

private struct BagShape: Shape {
    func path(in rect: CGRect) -> Path {
        let k = rect.width / 10
        var path = Path()
        path.move(to: CGPoint(x: 2 * k, y: 3.5 * k))
        path.addLine(to: CGPoint(x: 8 * k, y: 3.5 * k))
        path.addLine(to: CGPoint(x: 7.4 * k, y: 8.5 * k))
        path.addLine(to: CGPoint(x: 2.6 * k, y: 8.5 * k))
        path.closeSubpath()
        path.move(to: CGPoint(x: 3.6 * k, y: 3.5 * k))
        path.addLine(to: CGPoint(x: 3.6 * k, y: 2.6 * k))
        path.addArc(center: CGPoint(x: 5 * k, y: 2.6 * k), radius: 1.4 * k, startAngle: .degrees(180), endAngle: .degrees(360), clockwise: false)
        path.addLine(to: CGPoint(x: 6.4 * k, y: 3.5 * k))
        return path
    }
}

/// DoorDash's delivery Live Activity: when it reaches you on top, then the
/// order and how far along the road it is.
private struct DoorDashCard: View {
    let s: CGFloat

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHead(app: .starbucks, label: "At your door", s: s) {
                Text("in ") + Text("8m").foregroundStyle(dashRed)
            } detail: {
                EmptyView()
            }
            Spacer(minLength: 0)
            HStack(spacing: 10 * s) {
                Group {
                    if let photo = bundledImage("starbucks-latte") {
                        Image(uiImage: photo).resizable().scaledToFill()
                    } else {
                        Color.white.opacity(0.12)
                    }
                }
                .frame(width: 36 * s, height: 36 * s)
                .clipShape(RoundedRectangle(cornerRadius: 10 * s))
                .popIn()
                VStack(alignment: .leading, spacing: 8 * s) {
                    Text("Starbucks oat latte")
                        .font(poppins(12 * s, .medium))
                        .lineLimit(1)
                        .frame(height: 15 * s)
                    // The road from the store to you, with the bag riding along it.
                    Reveal(animation: .out(1.6).delay(0.5)) { progress in
                        GeometryReader { proxy in
                            let reach = proxy.size.width * 0.64 * progress
                            ZStack(alignment: .leading) {
                                Capsule().fill(.white.opacity(0.15)).frame(height: 5 * s)
                                Circle()
                                    .fill(.white.opacity(0.5))
                                    .frame(width: 5 * s, height: 5 * s)
                                    .offset(x: proxy.size.width - 9 * s)
                                Capsule().fill(dashRed).frame(width: reach, height: 5 * s)
                                RoundedRectangle(cornerRadius: 4 * s)
                                    .fill(dashRed)
                                    .frame(width: 14 * s, height: 14 * s)
                                    .overlay(
                                        BagShape()
                                            .stroke(.white, style: StrokeStyle(lineWidth: 1.1 * 0.8 * s, lineJoin: .round))
                                            .frame(width: 8 * s, height: 8 * s)
                                    )
                                    .offset(x: reach - 7 * s)
                            }
                            .frame(height: 5 * s)
                        }
                        .frame(height: 5 * s)
                    }
                }
                .fadeIn(delay: 0.22, s: s)
            }
            Spacer(minLength: 0)
            HStack {
                Text("Picked up")
                Spacer()
                Text("Delivered").foregroundStyle(.white.opacity(0.65))
            }
            .font(poppins(11 * s, .medium))
            .fadeIn(delay: 0.32, s: s)
        }
    }
}
