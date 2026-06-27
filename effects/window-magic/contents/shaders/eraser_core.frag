#version 140

uniform sampler2D sampler;
uniform float uProgress;

in vec2 texcoord0;
out vec4 fragColor;

// ═══════════════════════════════════════════════════════════════════
//  TUNABLE PARAMETERS
// ═══════════════════════════════════════════════════════════════════

const int   N_STROKES    = 5;    // Number of diagonal sweeps. 8=coarse, 24=rapid-fire.
const float STROKE_SPEED = 0.9;  // Fraction of each time slot used for the sweep.
                                  // 1.0=no gap, 0.6=noticeable pause between strokes.

// ═══════════════════════════════════════════════════════════════════

void main() {
    float x = texcoord0.x;
    float y = texcoord0.y;
    vec4  color = texture(sampler, texcoord0);

    // Diagonal coordinate frame:
    //   adv: 0.0 at top-right corner → 1.0 at bottom-left corner
    //   pos: 0.0 at top-left  corner → 1.0 at bottom-right corner
    // KWin texcoords: y=0 at bottom (OpenGL convention), so top-right=(1,1), bottom-left=(0,0).
    float adv = 1.0 - (x + y) * 0.5;
    float pos  = (x - y + 1.0) * 0.5;

    // Assign every pixel to exactly one stroke bucket (clamp ensures the
    // top-right corner pixel at adv=0 and any fp edge cases stay in range).
    float dt = 1.0 / float(N_STROKES);
    int   s  = min(int(adv / dt), N_STROKES - 1);

    // How far through this stroke's time slot are we?
    float t     = clamp((uProgress - float(s) * dt) / dt, 0.0, 1.0);
    float sweep = min(t / STROKE_SPEED, 1.0);

    // Alternating directions: even strokes sweep pos 0→1, odd strokes 1→0.
    bool erased = (s % 2 == 0) ? (pos <= sweep) : (pos >= 1.0 - sweep);

    fragColor = erased ? vec4(0.0) : color;
}
