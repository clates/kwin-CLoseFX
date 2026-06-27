#version 140

uniform sampler2D sampler;
uniform float uProgress;

in  vec2 texcoord0;
out vec4 fragColor;

// ═══════════════════════════════════════════════════════════════════
//  BALLOON FLOAT effect — prototype
//
//  KWin texcoord convention (OpenGL):
//    y = 0 → bottom,  y = 1 → top
//    top-right = (1,1)  ← close-button corner (the "handle")
//    top-left  = (0,1)
//    bot-right = (1,0)
//    bot-left  = (0,0)
//
//  Phase 1  [uProgress 0 → 0.6]  Inflate
//    • Barrel distortion — window puffs outward from centre
//    • Three non-handle corners curl inward
//    • Circular balloon mask grows in
//    • Soft highlight near top of balloon
//
//  Phase 2  [uProgress 0.6 → 1.0]  Float away (fade)
//    • JS drives upward translation; shader just fades to transparent
//
//  Premultiplied alpha rules used throughout:
//    erase pixel  → fragColor = vec4(0.0)       // all channels zero
//    fade pixel   → fragColor = color * k        // uniform scale
//    add "white"  → color.rgb += color.a * k     // scale by alpha first
// ═══════════════════════════════════════════════════════════════════

// ── Tunable knobs ──────────────────────────────────────────────────
const float BARREL_STRENGTH    = 0.40;   // how much the centre bulges
const float CORNER_PULL        = 0.15;   // UV distance corners curl inward
const float CORNER_RADIUS      = 0.40;   // influence radius of each corner
const float BALLOON_RADIUS_MIN = 0.45;   // mask radius at inflateT = 0
const float BALLOON_RADIUS_MAX = 0.50;   // mask radius at inflateT = 1
const float MASK_FEATHER       = 0.025;  // soft edge width
const float HIGHLIGHT_STR      = 0.18;   // brightness of specular spot
const float STRING_WIDTH       = 0.004;  // half-width of the tie string (UV)
// ───────────────────────────────────────────────────────────────────

void main() {
    vec2 uv     = texcoord0;
    vec2 center = vec2(0.5, 0.5);

    // ── Phase parameters ──────────────────────────────────────────
    float inflateT = clamp(uProgress / 0.6, 0.0, 1.0);
    float floatT   = clamp((uProgress - 0.6) / 0.4, 0.0, 1.0);

    // ── Barrel distortion ─────────────────────────────────────────
    // distortedUV = where we sample the texture.
    // Factor = 1 + strength*(1 - 2r):
    //   near centre (r≈0): factor > 1 → sampling from wider area → centre looks bigger
    //   at r = 0.5      : factor = 1 → no change
    //   at edges (r>0.5): factor < 1 → edges compressed inward (balloon silhouette)
    vec2  offset  = uv - center;
    float r       = length(offset);
    float factor  = 1.0 + BARREL_STRENGTH * inflateT * (1.0 - r * 2.0);
    vec2  distUV  = center + offset * factor;

    // ── Corner curl — three corners that aren't the close button ──
    // Pull each corner's pixels toward centre by up to CORNER_PULL UV.
    // top-right (1,1) is the close-button handle — intentionally omitted.
    vec2 toCenter = (r > 0.001) ? normalize(center - uv) : vec2(0.0);

    // top-left  (0, 1)
    float dTL = length(uv - vec2(0.0, 1.0));
    distUV += toCenter * max(0.0, 1.0 - dTL / CORNER_RADIUS) * CORNER_PULL * inflateT;

    // bottom-left  (0, 0)
    float dBL = length(uv - vec2(0.0, 0.0));
    distUV += toCenter * max(0.0, 1.0 - dBL / CORNER_RADIUS) * CORNER_PULL * inflateT;

    // bottom-right (1, 0)
    float dBR = length(uv - vec2(1.0, 0.0));
    distUV += toCenter * max(0.0, 1.0 - dBR / CORNER_RADIUS) * CORNER_PULL * inflateT;

    // ── Sample window texture at distorted UV ─────────────────────
    vec4 color = vec4(0.0);
    if (distUV.x >= 0.0 && distUV.x <= 1.0 &&
        distUV.y >= 0.0 && distUV.y <= 1.0) {
        color = texture(sampler, distUV);
    }

    // ── Circular balloon mask (grows with inflation) ───────────────
    // Pixels outside the balloon radius are erased.
    float balloonR  = mix(BALLOON_RADIUS_MIN, BALLOON_RADIUS_MAX, inflateT);
    float distC     = length(uv - center);
    float maskAlpha = smoothstep(balloonR + MASK_FEATHER, balloonR - MASK_FEATHER * 0.5, distC);
    color *= maskAlpha;

    // ── Specular highlight — soft spot in upper area of balloon ───
    // (0.55, 0.72) in y=1-top space: slightly above-right of centre.
    // Simulates light catching the rounded balloon surface.
    float hDist  = length(uv - vec2(0.55, 0.72));
    float hStr   = HIGHLIGHT_STR * inflateT * (1.0 - smoothstep(0.0, 0.22, hDist));
    // Premultiplied: boost RGB proportional to existing alpha so transparent
    // pixels don't get a bright halo.
    color.rgb += color.a * hStr * maskAlpha;

    // ── Subtle tie-string from the top-right (close-button) corner ─
    // A short dark line runs from corner (1,1) toward the balloon body,
    // representing the balloon's knotted neck / string handle.
    // In y=1-top convention this is a tail pointing inward-downward.
    vec2 strA    = vec2(1.00, 1.00);  // corner
    vec2 strB    = vec2(0.86, 0.76);  // end of visible string segment
    vec2 strDir  = strB - strA;
    float strLen = length(strDir);
    vec2  strN   = strDir / strLen;

    float along      = clamp(dot(uv - strA, strN), 0.0, strLen);
    float distToStr  = length(uv - (strA + strN * along));
    float strAlpha   = inflateT
                       * smoothstep(STRING_WIDTH * 2.0, STRING_WIDTH * 0.4, distToStr);

    // Dark brownish string (premultiplied).
    vec4 strColor = vec4(0.14 * strAlpha, 0.09 * strAlpha, 0.02 * strAlpha, strAlpha);

    // Composite: string over balloon content using standard premultiplied over.
    color = strColor + color * (1.0 - strAlpha);

    // ── Phase 2: fade out as balloon floats away ──────────────────
    // (JS handles the upward translation.)
    color *= (1.0 - floatT);

    fragColor = color;
}
