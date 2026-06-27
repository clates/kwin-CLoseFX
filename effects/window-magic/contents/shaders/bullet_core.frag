#version 140

// ═══════════════════════════════════════════════════════════════════
//  Bullet Shoot-Out — window close effect
//
//  25 bullet holes are punched into the window in rapid succession.
//  Each hole appears at a deterministic uProgress value (spawn time)
//  and its radius grows linearly until the window is fully erased.
//
//  Hole ordering strategy (for guaranteed coverage):
//    1. Four corners first — they grow large by uProgress=1.0 and
//       cover the perimeter area that no other hole reaches.
//    2. Edge midpoints — fill the cardinal edges.
//    3. Window center.
//    4. Remaining edge positions.
//    5. Interior fill holes.
//
//  Coordinate convention (KWin / OpenGL):
//    texcoord0 = (0,0) → bottom-left,  (1,1) → top-right
//
//  Premultiplied alpha blending (GL_ONE / GL_ONE_MINUS_SRC_ALPHA):
//    erase pixel  → fragColor = vec4(0.0)   // ALL channels zero
//    pass through → fragColor = color
// ═══════════════════════════════════════════════════════════════════

uniform sampler2D sampler;
uniform float     uProgress;

in  vec2 texcoord0;
out vec4 fragColor;

// ───────────────────────────────────────────────────────────────────
//  TUNABLE PARAMETERS
// ───────────────────────────────────────────────────────────────────
const int   N_HOLES    = 25;
const float GROW_SPEED = 0.42;  // radius units gained per uProgress unit
                                 // first hole reaches r=0.42 by uProgress=1.0
const float SCORCH_WIDTH = 0.014; // width of dark burn ring outside each hole
// ───────────────────────────────────────────────────────────────────

// Hole x-coordinates
const float hx[25] = float[25](
    // --- corners (4) ---
    0.08, 0.92, 0.09, 0.91,
    // --- edge midpoints: bottom, top, left, right (4) ---
    0.51, 0.50, 0.07, 0.93,
    // --- center (1) ---
    0.50,
    // --- remaining bottom/top edge positions (4) ---
    0.28, 0.72, 0.27, 0.73,
    // --- remaining left/right edge positions (4) ---
    0.07, 0.08, 0.92, 0.93,
    // --- interior quadrant centres (4) ---
    0.30, 0.70, 0.30, 0.70,
    // --- interior cross (4) ---
    0.50, 0.50, 0.30, 0.70
);

// Hole y-coordinates
const float hy[25] = float[25](
    // --- corners ---
    0.08, 0.07, 0.91, 0.92,
    // --- edge midpoints ---
    0.06, 0.93, 0.51, 0.49,
    // --- center ---
    0.50,
    // --- remaining bottom/top edge ---
    0.07, 0.08, 0.93, 0.92,
    // --- remaining left/right edge ---
    0.27, 0.73, 0.28, 0.72,
    // --- interior quadrant centres ---
    0.30, 0.30, 0.70, 0.70,
    // --- interior cross ---
    0.30, 0.70, 0.50, 0.50
);

// Spawn times — uProgress value at which each hole first appears
const float ht[25] = float[25](
    // --- corners ---
    0.00, 0.04, 0.08, 0.12,
    // --- edge midpoints ---
    0.17, 0.22, 0.27, 0.32,
    // --- center ---
    0.37,
    // --- remaining bottom/top edge ---
    0.40, 0.43, 0.46, 0.49,
    // --- remaining left/right edge ---
    0.52, 0.55, 0.57, 0.60,
    // --- interior quadrant centres ---
    0.62, 0.65, 0.67, 0.70,
    // --- interior cross ---
    0.73, 0.76, 0.79, 0.82
);

void main() {
    vec4  color   = texture(sampler, texcoord0);
    vec2  uv      = texcoord0;

    bool  erased  = false;
    float minEdge = 1.0e6; // smallest signed distance to any hole boundary
                            // (positive = outside hole, negative = inside)

    for (int i = 0; i < N_HOLES; i++) {
        if (uProgress <= ht[i]) continue;       // hole not yet spawned

        float radius = (uProgress - ht[i]) * GROW_SPEED;
        float d      = length(uv - vec2(hx[i], hy[i]));
        float edge   = d - radius;              // <0 means inside this hole

        if (edge <= 0.0) erased = true;
        minEdge = min(minEdge, edge);
    }

    if (erased) {
        // Premultiplied-alpha erase: all channels must be zero
        fragColor = vec4(0.0);
    } else if (minEdge < SCORCH_WIDTH) {
        // Dark scorched ring just outside each hole gives a punched-through look.
        // t=0 at hole edge → t=1 at outer scorch boundary.
        float t = minEdge / SCORCH_WIDTH;
        fragColor = color * (0.08 + 0.92 * t * t);
    } else {
        fragColor = color;
    }
}
