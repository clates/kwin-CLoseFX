#version 140

// Carpet Roll-Up close effect
// The window rolls up from right to left. As the roll front advances left,
// a cylindrical strip appears at the leading edge showing the content being
// rolled up. Behind the roll: transparent. Ahead: normal window content.

uniform sampler2D sampler;
uniform float uProgress;   // 0.0 (start, roll at right edge) → 1.0 (roll off left edge)

in  vec2 texcoord0;        // KWin convention: (0,0) = bottom-left, (1,1) = top-right
out vec4 fragColor;

const float PI           = 3.14159265358979323846;
const float ROLL_WIDTH   = 0.06;   // cylinder diameter as fraction of window width
const float SHADOW_WIDTH = 0.01;   // drop-shadow strip width

void main() {
    float x = texcoord0.x;
    float y = texcoord0.y;

    // Roll front moves from x=1.0 (right edge) to x=0.0 (left edge)
    float rollX      = 1.0 - uProgress;
    float rollLeft   = rollX - ROLL_WIDTH;        // left edge of cylinder strip
    float shadowLeft = rollLeft - SHADOW_WIDTH;   // left edge of drop-shadow

    if (x < shadowLeft) {
        // ── Region 1: fully erased ────────────────────────────────────────────
        // Premultiplied zero — all channels must be zero to avoid colour fringing.
        fragColor = vec4(0.0);

    } else if (x < rollLeft) {
        // ── Shadow strip ──────────────────────────────────────────────────────
        // The roll casts a narrow shadow onto the desktop visible through the
        // already-erased region. Grows stronger toward the roll edge.
        float t     = (x - shadowLeft) / SHADOW_WIDTH;  // 0 → 1 toward rollLeft
        float alpha = 0.35 * t;
        // Premultiplied black: RGB already 0, only alpha carries the darkening.
        fragColor = vec4(0.0, 0.0, 0.0, alpha);

    } else if (x < rollX) {
        // ── Region 2: inside the cylinder roll ───────────────────────────────
        // localX: 0 at the left (inner) edge of the roll, 1 at the right (lift) edge
        float localX = (x - rollLeft) / ROLL_WIDTH;

        // Cosine remap simulates the cylinder surface curvature.
        // angle 0 (left edge) → PI (right edge).
        // cos goes 1 → -1; brightness is brightest on the outer face.
        float angle      = localX * PI;
        float cosAngle   = cos(angle);
        float brightness = max(0.2, cosAngle);

        // Sample the content being rolled up — pulled from just ahead of the
        // roll front (content that has just been lifted off the "floor").
        float sampleX = clamp(rollX + localX * ROLL_WIDTH * 0.5, 0.0, 1.0);
        vec4  color   = texture(sampler, vec2(sampleX, y));

        // Apply cylinder lighting. color is premultiplied so multiplying all
        // channels uniformly preserves the premultiplied invariant.
        fragColor = color * brightness;

    } else {
        // ── Region 3: unrolled, normal window content ─────────────────────────
        fragColor = texture(sampler, texcoord0);
    }
}
