// Liquid Chrome Agent, three passes that mirror the WebGL version:
//   1. liquidChrome: the chrome object, ray-marched into a texture.
//   2. liquidBlur: a golden-angle disc blur, only under the panel.
//   3. liquidComposite: the frosted pane, the dial face and the agent's dots.
#include <metal_stdlib>
using namespace metal;

struct Raster { float4 position [[position]]; };

vertex Raster liquidVertex(uint vertexID [[vertex_id]]) {
    // One oversized triangle covers the viewport for every pass.
    float2 corners[3] = { float2(-1.0, -1.0), float2(3.0, -1.0), float2(-1.0, 3.0) };
    Raster out;
    out.position = float4(corners[vertexID], 0.0, 1.0);
    return out;
}

struct ChromeUniforms {
    float2 res;
    float2 rot;
    float2 offset;
    float time;
    float blend;
    float focal;
    float voice;
    int stageA;
    int stageB;
    float4 bg; // the page colour behind the scene
};

static float2 rot2(float2 q, float a) {
    float c = cos(a), s = sin(a);
    return float2(c * q.x + s * q.y, -s * q.x + c * q.y);
}

static float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
}

// 0. A flat ribbon bent into a ring that twists one and a half times.
static float sdRibbon(float3 p, float time) {
    float ang = atan2(p.z, p.x);
    float2 q = float2(length(p.xz) - 0.66, p.y);
    q = rot2(q, ang * 1.5 + time * 0.35);
    float2 b = abs(q) - float2(0.3, 0.07);
    return (length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 0.06) * 0.8;
}

// A cone with rounded ends from a (radius r1) to b (radius r2).
static float sdRoundCone(float3 p, float3 a, float3 b, float r1, float r2) {
    float3 ba = b - a;
    float l2 = dot(ba, ba);
    float rr = r1 - r2;
    float a2 = l2 - rr * rr;
    float il2 = 1.0 / l2;
    float3 pa = p - a;
    float y = dot(pa, ba);
    float z = y - l2;
    float3 xv = pa * l2 - ba * y;
    float x2 = dot(xv, xv);
    float y2 = y * y * l2;
    float z2 = z * z * l2;
    float k = sign(rr) * rr * rr * x2;
    if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
    if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
    return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

// 2. A star: a core with fourteen tapered spikes along the axes and the
// cube diagonals, folded into one octant so it costs four cones.
static float sdUrchin(float3 p) {
    float3 a = abs(p);
    float d = length(p) - 0.5;
    d = smin(d, sdRoundCone(a, float3(0.0), float3(0.95, 0.0, 0.0), 0.21, 0.065), 0.08);
    d = smin(d, sdRoundCone(a, float3(0.0), float3(0.0, 0.95, 0.0), 0.21, 0.065), 0.08);
    d = smin(d, sdRoundCone(a, float3(0.0), float3(0.0, 0.0, 0.95), 0.21, 0.065), 0.08);
    d = smin(d, sdRoundCone(a, float3(0.0), float3(0.5), 0.21, 0.065), 0.08);
    return d;
}

// 1. A gyroscope: three thin rings at right angles around a small core.
static float sdGyro(float3 p, float time) {
    float d = length(p) - 0.32;
    d = min(d, length(float2(length(p.xz) - 0.82, p.y)) - 0.075);
    // The inner rings spin on their own axes, like a gimbal.
    float3 q = p;
    q.xz = rot2(q.xz, time * 0.5);
    d = min(d, length(float2(length(q.xy) - 0.66, q.z)) - 0.075);
    q.xy = rot2(q.xy, time * 0.7);
    d = min(d, length(float2(length(q.yz) - 0.5, q.x)) - 0.075);
    return d;
}

static float chromeShape(int i, float3 p, float time) {
    if (i == 0) return sdRibbon(p, time);
    if (i == 1) return sdGyro(p, time);
    return sdUrchin(p);
}

static float chromeMap(float3 pw, constant ChromeUniforms &u) {
    float3 p = pw;
    p.xz = rot2(p.xz, u.rot.x);
    p.yz = rot2(p.yz, u.rot.y);
    float d = mix(chromeShape(u.stageA, p, u.time), chromeShape(u.stageB, p, u.time), u.blend);
    // The wobble is what turns a mix into a melt: it swells halfway through
    // each change, then settles.
    float w = sin(3.14159 * u.blend) * 0.035 + u.voice * 0.025;
    d += w * sin(pw.x * 4.0 + u.time * 1.2) * sin(pw.y * 4.3 - u.time * 1.0) * sin(pw.z * 3.9 + u.time * 0.8);
    // It swells a little with the voice it hears.
    d -= u.voice * 0.04;
    return d;
}

// A greyscale photo studio: dark ceiling with three bright windows, a hard
// dark horizon and a white floor. Chrome is nothing but this, reflected.
static float chromeEnv(float3 r, float time) {
    float y = r.y;
    float a = atan2(r.x, r.z) + time * 0.08;
    float c = mix(0.72, 0.08, smoothstep(0.05, 0.7, y));
    c = mix(c, 0.98, smoothstep(0.0, -0.3, y));
    c -= 0.55 * exp(-pow((y - 0.02) * 9.0, 2.0));
    float win = smoothstep(0.34, 0.2, abs(sin(a * 1.5)));
    win *= smoothstep(0.08, 0.3, y) * smoothstep(0.95, 0.6, y);
    c = mix(c, 1.0, win * 0.95);
    c = mix(c, 1.0, smoothstep(0.85, 0.97, y) * 0.7);
    return clamp(c, 0.0, 1.0);
}

fragment float4 liquidChrome(Raster in [[stage_in]], constant ChromeUniforms &u [[buffer(0)]]) {
    // Metal's pixel origin is the top left; the scene is laid out y up.
    float2 frag = float2(in.position.x, u.res.y - in.position.y);
    float2 uv = (frag - 0.5 * u.res) / min(u.res.x, u.res.y) - u.offset;
    float3 ro = float3(0.0, 0.0, 3.2);
    float3 rd = normalize(float3(uv, -u.focal));
    // How wide one pixel is at distance t, for edge coverage.
    float pix = 1.0 / (min(u.res.x, u.res.y) * u.focal);
    float t = 1.6;
    float hit = -1.0;
    float near = 1e9; // closest approach, in pixels
    float nearT = t;
    for (int i = 0; i < 120; i++) {
        float d = chromeMap(ro + rd * t, u);
        float r = d / (pix * t);
        if (r < near) { near = r; nearT = t; }
        if (r < 0.2) { hit = t; break; }
        t += d * 0.8;
        if (t > 5.0) break;
    }
    // A ray that only grazes the object still covers part of its pixel, so
    // the silhouette fades over one pixel instead of stepping.
    float cover = hit > 0.0 ? 1.0 : clamp(1.0 - near, 0.0, 1.0);
    float3 col = u.bg.rgb;
    if (cover > 0.0) {
        float th = hit > 0.0 ? hit : nearT;
        float3 p = ro + rd * th;
        // Normals sampled about a pixel wide, so thin tips don't shimmer.
        float ne = max(0.0015, pix * th * 0.8);
        float2 e = float2(ne, -ne);
        float3 n = normalize(
            e.xyy * chromeMap(p + e.xyy, u) + e.yyx * chromeMap(p + e.yyx, u) +
            e.yxy * chromeMap(p + e.yxy, u) + e.xxx * chromeMap(p + e.xxx, u));
        float c = chromeEnv(reflect(rd, n), u.time);
        float fres = pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
        c = c * (0.86 + 0.14 * fres) + 0.04 * fres;
        float ao = clamp(chromeMap(p + n * 0.12, u) / 0.12, 0.0, 1.0);
        col = mix(u.bg.rgb, float3(c * (0.65 + 0.35 * ao)), cover);
    }
    return float4(col, 1.0);
}

static float sdRoundBox(float2 p, float2 b, float r) {
    float2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

struct BlurUniforms {
    float4 card; // the panel: centre and half-size, in units
    float2 res;
    float unit;
    float blur;
    float cardR;
};

// A smooth disc with no per-pixel randomness: random sample angles turn the
// moving chrome into sparkling noise. The pane's grain comes later, and holds still.
fragment float4 liquidBlur(Raster in [[stage_in]], constant BlurUniforms &u [[buffer(0)]], texture2d<float> tex [[texture(0)]]) {
    constexpr sampler linearSampler(filter::linear, mip_filter::linear, address::clamp_to_edge);
    float2 frag = in.position.xy;
    float2 p = float2(frag.x - 0.5 * u.res.x, 0.5 * u.res.y - frag.y) / u.unit;
    float inCard = 1.0 - smoothstep(-0.02, 0.02, sdRoundBox(p - u.card.xy, u.card.zw, u.cardR));
    // Outside the panel the chrome stays sharp; under it, the frosted glass.
    float radius = u.blur * 1.7 * inCard;
    if (radius < 0.5) {
        return float4(tex.sample(linearSampler, frag / u.res, level(0.0)).rgb, 1.0);
    }
    // Taps sit about 0.3 radius apart, so read a mip level that wide.
    float lod = log2(max(1.0, radius * 0.3));
    float3 acc = float3(0.0);
    for (int i = 0; i < 36; i++) {
        float fi = float(i) + 0.5;
        float r = sqrt(fi / 36.0) * radius;
        float a = fi * 2.39996;
        acc += tex.sample(linearSampler, (frag + float2(cos(a), sin(a)) * r) / u.res, level(lod)).rgb;
    }
    return float4(acc / 36.0, 1.0);
}

struct CompositeUniforms {
    float4 card;    // the panel: centre and half-size, in units
    float4 disc;    // the dial: centre, radius and how much of its white face shows
    float4 agent;   // the agent: centre and scale, in units
    float4 dots[6]; // its dots: offset and radius, in agent scale
    float2 res;
    float unit;
    float cardR;
};

// The agent: a few black dots that fuse like drops of ink where they meet,
// so one dot can split into a cluster and pull back together.
static float agentField(float2 p, constant CompositeUniforms &u) {
    float2 q = (p - u.agent.xy) / u.agent.z;
    if (length(q) > 2.2) return 1.0;
    float d = 1e5;
    for (int i = 0; i < 6; i++) {
        d = smin(d, length(q - u.dots[i].xy) - u.dots[i].z, 0.24);
    }
    return d * u.agent.z;
}

static float grain(float2 p) { return fract(sin(dot(p, float2(127.1, 311.7))) * 43758.5453); }

fragment float4 liquidComposite(Raster in [[stage_in]], constant CompositeUniforms &u [[buffer(0)]], texture2d<float> tex [[texture(0)]]) {
    constexpr sampler linearSampler(filter::linear, address::clamp_to_edge);
    float2 frag = in.position.xy;
    float2 p = float2(frag.x - 0.5 * u.res.x, 0.5 * u.res.y - frag.y) / u.unit;

    float3 col = tex.sample(linearSampler, frag / u.res).rgb;
    float px = 1.0 / u.unit;

    // The card: a milky pane with a fine static grain and a bright hairline.
    float card = sdRoundBox(p - u.card.xy, u.card.zw, u.cardR);
    float inCard = 1.0 - smoothstep(-px, px, card);
    // Frosted enough that black text stays readable over the darkest chrome,
    // while the liquid still shows through.
    col = mix(col, float3(0.97), 0.66 * inCard);
    col += (grain(floor(frag) * 1.37 + 3.1) - 0.5) * 0.03 * inCard;
    float edge = 1.0 - smoothstep(0.0, px * 1.3, abs(card + px * 0.5));
    col = mix(col, float3(1.0), 0.7 * edge);

    // The dial: a flat near-white disc with the agent on it at full black.
    // Folded only the agent shows, straight on the glass; both stay inside
    // the panel as it moves.
    float disc = length(p - u.disc.xy) - u.disc.z;
    float inDisc = 1.0 - smoothstep(-px, px, disc);
    col = mix(col, float3(0.99), 0.95 * inCard * u.disc.w * inDisc);
    float g = agentField(p, u);
    // A fixed pixel-wide edge: a derivative would spike where the field
    // stops early, and draw a dotted ring around the dial.
    col = mix(col, float3(0.03), inCard * (1.0 - smoothstep(-px * 0.6, px * 0.6, g)));

    return float4(col, 1.0);
}
