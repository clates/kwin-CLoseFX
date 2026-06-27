#version 140

uniform sampler2D sampler;
uniform float animationProgress;

in vec2 texCoord;
out vec4 fragColor;

// Hash for pseudo-random noise — gives the eraser a rough, hand-drawn edge
float hash(float n) {
    return fract(sin(n) * 43758.5453);
}

void main() {
    // Eraser sweeps left-to-right. The "erase front" is the current X position.
    float eraseFront = animationProgress;

    // Add noise along the edge so it looks like a physical eraser rather than a clean line.
    // The noise varies by Y position and wobbles slightly over time.
    float edgeNoise = (hash(floor(texCoord.y * 40.0) + animationProgress * 3.0) - 0.5) * 0.04;
    float localFront = eraseFront + edgeNoise;

    if (texCoord.x < localFront) {
        // Erased region — fully transparent
        fragColor = vec4(0.0);
        return;
    }

    vec4 color = texture(sampler, texCoord);

    // Soft fade just ahead of the erase front for a smudge effect
    float smudgeWidth = 0.06;
    float smudge = smoothstep(localFront, localFront + smudgeWidth, texCoord.x);
    fragColor = vec4(color.rgb, color.a * smudge);
}
