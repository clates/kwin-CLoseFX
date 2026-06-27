#version 140

uniform sampler2D sampler;
uniform float uProgress;

in  vec2 texcoord0;
out vec4 fragColor;

// --- Noise helpers ---

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    // Smooth interpolation
    vec2 u = f * f * (3.0 - 2.0 * f);

    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    float frequency = 1.0;

    for (int i = 0; i < 4; i++) {
        value += amplitude * noise(p * frequency);
        frequency *= 2.0;
        amplitude *= 0.5;
    }
    return value;
}

void main() {
    vec2 uv = texcoord0;
    vec2 center = vec2(0.5, 0.5);

    // 1. Scale / shrink toward center
    float scale = 1.0 - uProgress * 0.7;  // shrinks to 30% of original size
    vec2 scaledUV = center + (uv - center) / scale;

    // 2. Apply crumple distortion to scaledUV
    float distortionAmount = uProgress * 0.3;
    float noiseFreq = 4.0 + uProgress * 12.0;
    vec2 distortedUV = scaledUV + fbm(scaledUV * noiseFreq) * distortionAmount * vec2(1.0, 1.0);

    // 3. Circular mask — the crumpling ball shape
    //    As scale shrinks, so does the ball radius
    float ballRadius = scale * 0.5 * sqrt(2.0);
    float edgeNoise = noise(uv * 10.0) * 0.05;
    float distFromCenter = length(uv - center);

    if (distFromCenter > ballRadius + edgeNoise) {
        fragColor = vec4(0.0);
        return;
    }

    // 4. Reject samples outside the window texture
    if (distortedUV.x < 0.0 || distortedUV.x > 1.0 ||
        distortedUV.y < 0.0 || distortedUV.y > 1.0) {
        fragColor = vec4(0.0);
        return;
    }

    // 5. Sample the window texture at the distorted UV
    vec4 color = texture(sampler, distortedUV);

    // 6. Crease darkening — high-frequency fbm simulates wrinkle ridges
    float creaseFreq = 20.0 * (1.0 + uProgress * 3.0);
    float creaseFactor = fbm(scaledUV * creaseFreq);
    float darkening = uProgress * 0.6 * creaseFactor;
    // Subtract from premultiplied rgb only (preserves alpha relationship)
    color.rgb -= darkening * color.a;
    color.rgb = max(color.rgb, vec3(0.0));

    // 7. Slight overall dimming as paper compresses
    color *= (1.0 - uProgress * 0.1);

    fragColor = color;
}
