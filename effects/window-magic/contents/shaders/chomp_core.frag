#version 140

// Chomping Corners — four corners bite inward simultaneously with tooth silhouettes.
// KWin texcoord convention: y=0 is BOTTOM.
//   bottom-left  = (0,0),  bottom-right = (1,0)
//   top-left     = (0,1),  top-right    = (1,1)
// Premultiplied alpha: erase = vec4(0.0), pass-through = color.

uniform sampler2D sampler;   // premultiplied RGBA window texture
uniform float uProgress;     // 0.0 (open) → 1.0 (fully consumed)

in  vec2 texcoord0;
out vec4 fragColor;

// --- tunables ---
const float MAX_RADIUS = 0.85;  // fraction of UV space; must satisfy
                                  // MAX_RADIUS*(1-TOOTH_AMP) > sqrt(0.5) ≈ 0.707
                                  // so the trough still covers the window centre.
const float NUM_TEETH  = 12.0;  // angular frequency of the tooth sine wave;
                                  // over the ~π/2 arc visible per corner this
                                  // produces ~3 distinct tooth tips.
const float TOOTH_AMP  = 0.18;  // amplitude as a fraction of the current radius;
                                  // at MAX_RADIUS the trough = 0.85*(1-0.18) = 0.697 < 0.707
                                  // so add a small safety margin → hard-erase near end.

// Returns true if `uv` has been consumed by the corner bite centred at `corner`.
bool chompedByCorner(vec2 uv, vec2 corner, float radius) {
    vec2  diff  = uv - corner;
    float dist  = length(diff);
    float angle = atan(diff.y, diff.x);

    // Modulate the erase boundary with a tooth silhouette.
    // sin varies in [-1, 1] → radius oscillates between radius*(1±TOOTH_AMP).
    float toothRadius = radius * (1.0 + TOOTH_AMP * sin(angle * NUM_TEETH));

    return dist < toothRadius;
}

void main() {
    vec4 color = texture(sampler, texcoord0);

    // Hard erase in the final 5 % to guarantee every pixel is gone at 1.0,
    // compensating for tooth troughs that might not reach the window centre.
    if (uProgress >= 0.95) {
        fragColor = vec4(0.0);
        return;
    }

    float radius = uProgress * MAX_RADIUS;

    bool chomped =
        chompedByCorner(texcoord0, vec2(0.0, 0.0), radius) ||  // bottom-left
        chompedByCorner(texcoord0, vec2(1.0, 0.0), radius) ||  // bottom-right
        chompedByCorner(texcoord0, vec2(0.0, 1.0), radius) ||  // top-left
        chompedByCorner(texcoord0, vec2(1.0, 1.0), radius);    // top-right

    // Premultiplied alpha: all four channels must be zero to erase a pixel.
    fragColor = chomped ? vec4(0.0) : color;
}
