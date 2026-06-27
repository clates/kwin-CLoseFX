#version 140

// Glass Shatter close animation for KWin (GLSL 1.40, core profile)
//
// Phase 1 (uProgress 0.0 → 0.2):
//   A frosty/icy overlay sweeps in from top-right to bottom-left.
//
// Phase 2 (uProgress 0.2 → 1.0):
//   The window shatters into Voronoi shards.  Shards near the top-right
//   break away first; each spins and falls independently until gone.
//
// KWin texcoord convention: y=0 is BOTTOM.
//   top-right = (1,1)   top-left = (0,1)
//   bottom-right = (1,0) bottom-left = (0,0)
//
// Premultiplied-alpha blending (GL_ONE / GL_ONE_MINUS_SRC_ALPHA):
//   Erase a pixel  → fragColor = vec4(0.0)       ← ALL channels zero
//   Pass through   → fragColor = color            ← from texture()
//   Fade to 50%    → fragColor = color * 0.5      ← scale rgb AND a together

uniform sampler2D sampler;
uniform float     uProgress;

in  vec2 texcoord0;
out vec4 fragColor;

// ─── Pseudo-random helpers ────────────────────────────────────────────────────

float hash11(float n) {
    return fract(sin(n) * 43758.5453);
}

// Hash a 2-D cell coordinate (integer grid position) to a scalar in [0, 1).
float cellHash(vec2 c) {
    return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
}

// Two independent values in [0, 1)^2 for a cell — used to jitter site centres.
vec2 cellJitter(vec2 c) {
    float h = cellHash(c);
    return vec2(hash11(h + 0.11), hash11(h + 17.3));
}

// ─── Voronoi (8×8 grid, 3×3 neighbourhood search) ────────────────────────────

const float GRID = 8.0;

void voronoi(vec2 uv,
             out vec2  nearestCell,   // integer grid cell of nearest site
             out vec2  cellCenterUV,  // UV-space position of nearest site
             out float minDist,       // grid-space distance to nearest site
             out float secondDist)    // grid-space distance to second-nearest
{
    vec2 gp      = uv * GRID;
    vec2 baseCell = floor(gp);

    minDist    = 1.0e9;
    secondDist = 1.0e9;
    nearestCell   = vec2(0.0);
    cellCenterUV  = vec2(0.0);

    for (int dy = -1; dy <= 1; dy++) {
        for (int dx = -1; dx <= 1; dx++) {
            vec2 nb   = baseCell + vec2(float(dx), float(dy));
            vec2 site = nb + cellJitter(nb);     // site in grid space
            float d   = length(gp - site);

            if (d < minDist) {
                secondDist   = minDist;
                minDist      = d;
                nearestCell  = nb;
                cellCenterUV = site / GRID;      // convert to UV space
            } else if (d < secondDist) {
                secondDist = d;
            }
        }
    }
}

// ─── Main ─────────────────────────────────────────────────────────────────────

void main() {
    vec2 uv = texcoord0;

    // ---------- phase clocks ----------
    // frostProgress: 0 → 1 while uProgress is 0 → 0.2
    float frostProgress   = clamp(uProgress / 0.2, 0.0, 1.0);
    // shatterProgress: 0 → 1 while uProgress is 0.2 → 1.0
    float shatterProgress = clamp((uProgress - 0.2) / 0.8, 0.0, 1.0);

    // Sweep-front coordinate: 0 at top-right (1,1), 1 at bottom-left (0,0).
    // A pixel is "behind the frost front" when advCoord < frostProgress.
    float advCoord = 1.0 - (uv.x + uv.y) * 0.5;

    // ---------- Voronoi ----------
    vec2  cellID, cellCenterUV;
    float minDist, secondDist;
    voronoi(uv, cellID, cellCenterUV, minDist, secondDist);

    // Edge proximity in UV space.  Points on the Voronoi boundary have
    // secondDist ≈ minDist; the difference grows with perpendicular distance.
    // Dividing by GRID converts from grid-space to UV-space.
    float edgeUV = (secondDist - minDist) / GRID;
    bool  onEdge = edgeUV < 0.005;

    // ---------- per-cell properties ----------
    float ch  = cellHash(cellID);
    float ch2 = hash11(ch * 37.7);   // independent second hash for the cell

    // When does this cell start shattering?
    //   distTR ≈ 0  → top-right corner → shatters immediately (time ≈ 0)
    //   distTR ≈ 1  → bottom-left corner → shatters late   (time ≈ 0.7+)
    float distTR      = length(cellCenterUV - vec2(1.0, 1.0)) / 1.414;
    float shatterTime = clamp(distTR * 0.70 + ch2 * 0.10, 0.0, 0.90);

    // Spin: direction (±) and speed (0.5 – 2 full rotations over localT 0→1)
    float spinDir   = ch > 0.5 ? 1.0 : -1.0;
    float spinSpeed = 0.5 + hash11(ch * 17.0) * 1.5;

    // ---------- source colour ----------
    vec4  origColor = texture(sampler, uv);
    float alpha     = origColor.a;

    // Frost tint values in premultiplied form (at the pixel's own alpha).
    // Straight colour: (0.80, 0.90, 1.00) — a cool, icy blue-white.
    // Premultiplied:   straight * alpha
    vec3 frostPM    = vec3(0.80, 0.90, 1.00) * alpha;
    vec3 frostEdgePM = vec3(0.95, 0.98, 1.00) * alpha;

    const float FROST_MIX = 0.45;   // how strongly the frost tint overrides

    // ═══════════════════════════════════════════════════════════════
    // PHASE 1 — frost sweep  (uProgress 0 → 0.2)
    // ═══════════════════════════════════════════════════════════════
    if (uProgress <= 0.2) {
        if (advCoord >= frostProgress) {
            // Ahead of the frost front — pixel is untouched.
            fragColor = origColor;
        } else {
            // Behind the frost front — apply icy tint.
            // Tint strengthens slightly the further behind the front we are.
            float behind  = clamp((frostProgress - advCoord) / 0.5, 0.0, 1.0);
            float tint    = FROST_MIX * (0.70 + 0.30 * behind);

            fragColor.rgb = mix(origColor.rgb, frostPM, tint);
            fragColor.a   = alpha;

            // Highlight Voronoi edges to show the crack pattern forming.
            if (onEdge) {
                fragColor.rgb = mix(fragColor.rgb, frostEdgePM, 0.55);
            }
        }
        return;
    }

    // ═══════════════════════════════════════════════════════════════
    // PHASE 2 — shatter  (uProgress 0.2 → 1.0)
    // ═══════════════════════════════════════════════════════════════

    if (shatterProgress <= shatterTime) {
        // This cell hasn't broken yet — show it fully frosted.
        fragColor.rgb = mix(origColor.rgb, frostPM, FROST_MIX);
        fragColor.a   = alpha;
        if (onEdge) {
            fragColor.rgb = mix(fragColor.rgb, frostEdgePM, 0.55);
        }
        return;
    }

    // This cell is in motion.
    float localT = clamp(
        (shatterProgress - shatterTime) / (1.0 - shatterTime),
        0.0, 1.0);

    if (localT >= 1.0) {
        // Shard has fully disappeared.
        fragColor = vec4(0.0);
        return;
    }

    // ---- inverse-transform to find where to sample ----
    //
    // Forward motion of the shard (applied to every point in the shard):
    //   1. Rotate by `angle` around cellCenterUV
    //   2. Translate down by fallY  (y decreases = moves toward screen bottom)
    //
    // To render this fragment at position `uv`, we need to find which point
    // in the *original* texture maps here after those two transforms.
    // Inverse: un-translate (shift uv up by fallY), then un-rotate (by −angle).

    float angle = spinDir * spinSpeed * 3.14159265 * localT;
    float fallY = localT * 0.5;    // max fall: 0.5 UV units downward

    vec2 shiftedUV  = uv + vec2(0.0, fallY);         // undo the downward shift
    vec2 fromCenter = shiftedUV - cellCenterUV;

    float cosA = cos(-angle);
    float sinA = sin(-angle);
    vec2 sampleUV = cellCenterUV + vec2(
        fromCenter.x * cosA - fromCenter.y * sinA,
        fromCenter.x * sinA + fromCenter.y * cosA
    );

    // Shard has moved off the window area → erase.
    if (sampleUV.x < 0.0 || sampleUV.x > 1.0 ||
        sampleUV.y < 0.0 || sampleUV.y > 1.0) {
        fragColor = vec4(0.0);
        return;
    }

    vec4  shardColor  = texture(sampler, sampleUV);
    float shardAlpha  = shardColor.a * (1.0 - localT);   // fade to transparent

    // Frost tint for this shard, scaled to its new (faded) alpha.
    vec3 shardFrostPM = vec3(0.80, 0.90, 1.00) * shardAlpha;
    vec3 shardEdgePM  = vec3(0.95, 0.98, 1.00) * shardAlpha;

    // shardColor.rgb is premultiplied; scale by (1-localT) to match shardAlpha.
    vec3 fadedRGB = shardColor.rgb * (1.0 - localT);

    fragColor.rgb = mix(fadedRGB, shardFrostPM, FROST_MIX);
    fragColor.a   = shardAlpha;

    // Keep shard edges glinting as the shard tumbles.
    if (onEdge) {
        fragColor.rgb = mix(fragColor.rgb, shardEdgePM, 0.4);
    }
}
