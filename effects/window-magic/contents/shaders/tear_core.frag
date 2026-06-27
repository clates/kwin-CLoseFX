#version 140

uniform sampler2D sampler;
uniform float uProgress;

in  vec2 texcoord0;
out vec4 fragColor;

// ═══════════════════════════════════════════════════════════════════
//  TUNABLE PARAMETERS
// ═══════════════════════════════════════════════════════════════════

// How many UV units each half travels (0.5 = half window height)
const float SEPARATION  = 0.5;
// Width budget for the paper-fiber fringe (base; noise adds more)
const float FRINGE_BASE = 0.008;
const float FRINGE_RAND = 0.022;   // per-column random extra
// How many UV units the dark crack opens in phase 1
const float CRACK_SCALE = 0.5;     // fraction of fiberLen used for crack width

// ═══════════════════════════════════════════════════════════════════
//  NOISE
// ═══════════════════════════════════════════════════════════════════

float hash(float n) {
    return fract(sin(n) * 43758.5453);
}

// Smooth value noise — linear interpolation with smoothstep
float valueNoise(float x) {
    float i = floor(x);
    float f = fract(x);
    float u = f * f * (3.0 - 2.0 * f);
    return mix(hash(i), hash(i + 1.0), u);
}

// ═══════════════════════════════════════════════════════════════════
//  TEAR GEOMETRY
// ═══════════════════════════════════════════════════════════════════

// Y coordinate of the tear line at column x.
// Three octaves of low-frequency noise keep it near 0.5 but ragged.
// KWin texcoord convention: y=0 bottom, y=1 top.
float tearY(float x) {
    return 0.5
        + (valueNoise(x *  5.0 + 0.00) - 0.5) * 0.050
        + (valueNoise(x * 11.0 + 3.73) - 0.5) * 0.020
        + (valueNoise(x * 23.0 + 7.11) - 0.5) * 0.008;
}

// Per-column paper fiber length — gives the torn edge its irregular shape.
float fiberLen(float x) {
    return FRINGE_BASE + valueNoise(x * 55.0 + 1.37) * FRINGE_RAND;
}

// ═══════════════════════════════════════════════════════════════════
//  MAIN
// ═══════════════════════════════════════════════════════════════════

void main() {
    float x = texcoord0.x;
    float y = texcoord0.y;

    float ty = tearY(x);
    float fl = fiberLen(x);

    // ─────────────────────────────────────────────────────────────
    // Phase 1 (uProgress 0 → 0.3)
    //   A crack forms along tearY: first a dark seam widens, then
    //   a bright paper-fiber fringe blooms around it.
    // ─────────────────────────────────────────────────────────────
    if (uProgress < 0.3) {
        float t = uProgress / 0.3;                  // 0 → 1 within phase 1
        vec4  col = texture(sampler, texcoord0);
        float d   = abs(y - ty);

        float crackHalf  = fl * CRACK_SCALE * t;   // growing dark crack half-width
        float fringeHalf = fl * t;                  // growing bright fringe half-width

        if (d < crackHalf) {
            // Dark crack: darken toward black as we approach the centre seam.
            float k = 1.0 - d / max(crackHalf, 1e-5);
            fragColor = col * (1.0 - k * 0.75);
        } else if (d < fringeHalf) {
            // Paper-fiber fringe: add a white highlight on top.
            // Premultiplied: adding vec4(k) brightens all channels.
            float k = 1.0 - (d - crackHalf) / max(fringeHalf - crackHalf, 1e-5);
            fragColor = clamp(col + vec4(k * 0.65 * t), 0.0, 1.0);
        } else {
            fragColor = col;
        }
        return;
    }

    // ─────────────────────────────────────────────────────────────
    // Phase 2 (uProgress 0.3 → 1.0)
    //   The two halves slide apart and fade out.
    //
    //   OpenGL texcoord y:  0 = bottom,  1 = top
    //   "top half"   = y > tearY(x)   → moves upward   (increasing y)
    //   "bottom half" = y < tearY(x)  → moves downward  (decreasing y)
    //
    //   For a fragment at (x, y) belonging to the top half after
    //   it has moved up by `sep` UV units, we sample the texture
    //   at (x, y - sep) — the position the content came from.
    //   Symmetrically the bottom half samples at (x, y + sep).
    // ─────────────────────────────────────────────────────────────
    float t2   = (uProgress - 0.3) / 0.7;          // 0 → 1 within phase 2
    float sep  = t2 * SEPARATION;
    float fade = t2;                                 // 0 = fully opaque → 1 = gone

    float topEdge    = ty + sep;   // current screen y of top-half's lower edge
    float bottomEdge = ty - sep;   // current screen y of bottom-half's upper edge

    // ── Gap region (bottomEdge < y < topEdge) ──────────────────
    // The gap is initially zero-width and grows as the halves separate.
    // Paper fibers hang from each inner edge into the gap.
    if (y > bottomEdge && y < topEdge) {
        float fringeLen = fl * (1.0 - fade * 0.5); // fibers shorten as halves fade

        float dTop    = topEdge    - y;   // distance below the top half's torn edge
        float dBottom = y - bottomEdge;   // distance above the bottom half's torn edge

        float intensity = 0.0;
        if (dTop    < fringeLen) intensity = max(intensity, 1.0 - dTop    / fringeLen);
        if (dBottom < fringeLen) intensity = max(intensity, 1.0 - dBottom / fringeLen);

        // Premultiplied white fiber: vec4(a, a, a, a)
        float alpha = intensity * (1.0 - fade);
        fragColor = vec4(alpha);
        return;
    }

    // ── Top half (y >= topEdge): sample shifted upward ─────────
    if (y >= topEdge) {
        // Sample from where the content came from (shift down by sep)
        vec2 uv = vec2(x, y - sep);
        // uv.y is guaranteed in [ty, 1.0] here — no out-of-bounds possible.
        vec4 col = texture(sampler, uv) * (1.0 - fade);

        // Subtle fringe brightening at the torn edge (bottom of top half)
        float dEdge = y - topEdge;
        if (dEdge < fl * 0.6) {
            float k = (1.0 - dEdge / (fl * 0.6)) * (1.0 - fade) * 0.45;
            col = clamp(col + vec4(k), 0.0, 1.0);
        }

        fragColor = col;
        return;
    }

    // ── Bottom half (y <= bottomEdge): sample shifted downward ──
    {
        // Sample from where the content came from (shift up by sep)
        vec2 uv = vec2(x, y + sep);
        // uv.y is guaranteed in [0, ty] here — no out-of-bounds possible.
        vec4 col = texture(sampler, uv) * (1.0 - fade);

        // Subtle fringe brightening at the torn edge (top of bottom half)
        float dEdge = bottomEdge - y;
        if (dEdge < fl * 0.6) {
            float k = (1.0 - dEdge / (fl * 0.6)) * (1.0 - fade) * 0.45;
            col = clamp(col + vec4(k), 0.0, 1.0);
        }

        fragColor = col;
    }
}
