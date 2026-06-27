#version 140

// Black Hole — window close effect
// A singularity opens at center; pixels spiral inward and are consumed.
//
// KWin texcoord convention: y=0 is BOTTOM (OpenGL standard).
// Blending: GL_ONE / GL_ONE_MINUS_SRC_ALPHA → premultiplied alpha.
//   Erase:       fragColor = vec4(0.0);
//   Pass-through: fragColor = color;          (color already premultiplied)
//   Darken:       fragColor = color * factor;

uniform sampler2D sampler;   // premultiplied RGBA window texture
uniform float uProgress;     // 0.0 → 1.0, linear over animation duration

in  vec2 texcoord0;
out vec4 fragColor;

const float PI = 3.14159265359;

void main() {
    vec2 uv     = texcoord0;
    vec2 center = vec2(0.5, 0.5);
    vec2 offset = uv - center;
    float r     = length(offset);
    float angle = atan(offset.y, offset.x);

    // ---- Event horizon -----------------------------------------------
    // Grows quadratically: slow at first, then rapidly swallows the window.
    // At uProgress=1.0 → 0.72, just past the half-diagonal (≈0.707) so
    // every corner is consumed before the animation ends.
    float horizonRadius = uProgress * uProgress * 0.72;

    if (r < horizonRadius) {
        // Pixel has crossed the event horizon — consumed by singularity.
        fragColor = vec4(0.0);
        return;
    }

    // ---- Gravitational warp ------------------------------------------
    // Pull each pixel's sample coordinate toward center.
    // Stronger near the singularity; ramps up with progress.
    //   warpStrength ∈ [0, 0.95]
    //   r_warped = r * (1 - warpStrength)  →  samples closer to center
    float warpStrength = (uProgress * uProgress * 1.5) / (r * 4.0 + 0.3);
    warpStrength = clamp(warpStrength, 0.0, 0.95);

    float r_warped = r * (1.0 - warpStrength);

    // ---- Spiral rotation ---------------------------------------------
    // Pixels orbit the singularity faster the closer they are and the
    // further along the animation is.  Using uProgress (not uProgress²)
    // here so rotation is perceptible early and builds momentum.
    float rotSpeed   = 3.0 * PI;   // ~1.5 full turns at maximum
    float sampleAngle = angle + uProgress * rotSpeed / (r + 0.01);

    vec2 sampleUV = center + r_warped * vec2(cos(sampleAngle), sin(sampleAngle));

    // Stay within valid texture coordinates (texture is GL_CLAMP_TO_EDGE,
    // but an explicit clamp avoids sampling the wrong edge pixels).
    sampleUV = clamp(sampleUV, 0.0, 1.0);

    vec4 color = texture(sampler, sampleUV);

    // ---- Gravitational darkening (redshift / light-bending) ----------
    // Smooth black gradient in a band just outside the event horizon.
    // edgeDist = 0 at the horizon, 1 at 0.15 units out.
    float edgeDist  = r - horizonRadius;
    float darkening = smoothstep(0.0, 0.15, edgeDist);

    // Premultiplied: multiply the whole vec4 (rgb already scaled by alpha).
    fragColor = color * darkening;
}
