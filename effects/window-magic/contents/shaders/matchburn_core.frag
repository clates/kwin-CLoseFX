#version 140

// Match Burn — window close effect
// Phase 1 (uProgress 0.0→0.6): flame ignites at top-right, burns toward bottom-left
// Phase 2 (uProgress 0.6→1.0): ash crumbles and drifts downward off screen
//
// KWin texcoord convention: y=0 is BOTTOM (OpenGL standard)
//   top-right = (1.0, 1.0), bottom-left = (0.0, 0.0)
// Premultiplied alpha blending (GL_ONE / GL_ONE_MINUS_SRC_ALPHA)
//   erase pixel  → fragColor = vec4(0.0)
//   pass through → fragColor = color
//   fade out     → fragColor = color * (1.0 - t)
//   solid opaque → fragColor = vec4(rgb, 1.0)   // premult rgb = rgb*1 = rgb

uniform sampler2D sampler;   // premultiplied RGBA window texture
uniform float uProgress;     // 0.0 → 1.0, linear

in  vec2 texcoord0;
out vec4 fragColor;

// --- Noise helpers ----------------------------------------------------------

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    // Smooth Hermite interpolation
    vec2 u = f * f * (3.0 - 2.0 * f);

    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));

    return mix(mix(a, b, u.x),
               mix(c, d, u.x),
               u.y);
}

// ---------------------------------------------------------------------------

void main() {
    vec2 uv    = texcoord0;
    vec4 color = texture(sampler, uv);

    // Advance coordinate:
    //   0.0 at top-right (1,1)  — ignition point (close button corner)
    //   1.0 at bottom-left (0,0) — last region to burn
    // y=0 is bottom, so top = high y. Both axes contribute equally.
    float adv = 1.0 - (uv.x + uv.y) * 0.5;

    // -----------------------------------------------------------------------
    // Phase 1: Burning front sweeps from top-right to bottom-left
    // -----------------------------------------------------------------------
    if (uProgress < 0.6) {
        float burnFront = uProgress / 0.6;   // 0→1 over the first 60%

        // Jagged, organic flame edge via noise
        float burnEdge = burnFront + noise(uv * 8.0) * 0.1 - 0.05;

        if (adv < burnEdge - 0.05) {
            // --- Fully burned region: dark gray ash ---
            float ashNoise  = noise(uv * 20.0);
            vec3  ashColor  = vec3(0.15 + ashNoise * 0.08);
            // alpha = 1.0 → premult rgb = rgb * 1 = rgb
            fragColor = vec4(ashColor, 1.0);

        } else if (adv < burnEdge) {
            // --- Active flame front ---
            float t = (burnEdge - adv) / 0.05;   // 0 at outer edge, 1 at inner edge

            // Flicker between orange and yellow using animated noise
            vec4 flameColor = mix(
                vec4(1.0, 0.4, 0.0, 1.0),
                vec4(1.0, 0.9, 0.0, 1.0),
                noise(uv * 5.0 + uProgress)
            );
            // Blend from window color (t=0) toward flame (t=1)
            fragColor = mix(color, flameColor, t);

        } else {
            // --- Unburned: pass through the original window ---
            fragColor = color;
        }

    // -----------------------------------------------------------------------
    // Phase 2: All ash — crumbles and drifts downward off screen
    // -----------------------------------------------------------------------
    } else {
        float ashProgress = (uProgress - 0.6) / 0.4;   // 0→1 over the last 40%

        // Downward drift (decreasing y = falling in OpenGL convention)
        // Slight per-column horizontal wobble using time-varying noise
        float driftX = (noise(vec2(uv.x * 10.0, ashProgress)) - 0.5) * 0.04 * ashProgress;
        vec2  ashUV  = uv - vec2(driftX, ashProgress * 0.3);

        // Each pixel has a unique lifespan: disappears when ashProgress exceeds its threshold
        float particleThreshold = noise(uv * 15.0);   // [0,1] per-pixel random lifetime

        if (ashProgress > particleThreshold) {
            // Particle has crumbled away — fully transparent
            fragColor = vec4(0.0);

        } else {
            // Ash still present; fade out as it approaches its disappearance point
            float ashNoise = noise(ashUV * 20.0);
            vec3  ashColor = vec3(0.15 + ashNoise * 0.08);

            // fade: 1.0 when ashProgress=0, 0.0 when ashProgress=particleThreshold
            float fade = 1.0 - ashProgress / max(particleThreshold, 0.001);
            fade = clamp(fade, 0.0, 1.0);

            // Premultiplied: rgb component = color * alpha
            fragColor = vec4(ashColor * fade, fade);
        }
    }
}
