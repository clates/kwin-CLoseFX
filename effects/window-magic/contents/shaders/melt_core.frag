#version 140

uniform sampler2D sampler;
uniform float animationProgress;

in vec2 texCoord;
out vec4 fragColor;

void main() {
    // Number of "drip columns" across the width
    float columns = 20.0;

    // Each column gets a unique phase offset so they melt at different rates.
    // sin() gives a wavy, organic edge rather than a straight horizontal line.
    float column = floor(texCoord.x * columns);
    float phaseOffset = sin(column * 2.399) * 0.15; // 2.399 ≈ golden angle, avoids repetition

    // How far down the melt front has travelled in this column (0=top, 1=bottom)
    float meltFront = animationProgress + phaseOffset;
    meltFront = clamp(meltFront, 0.0, 1.0);

    // Below the melt front: transparent
    if (texCoord.y > meltFront) {
        fragColor = vec4(0.0);
        return;
    }

    // Above the melt front: stretch the remaining pixels downward so the
    // window appears to elongate before disappearing (classic melt look).
    float stretch = mix(1.0, 1.0 + animationProgress * 0.4, animationProgress);
    vec2 stretchedUV = vec2(texCoord.x, texCoord.y / stretch);

    vec4 color = texture(sampler, stretchedUV);

    // Fade out the top portion as overall progress increases
    float alpha = 1.0 - smoothstep(0.5, 1.0, animationProgress);
    fragColor = vec4(color.rgb, color.a * alpha);
}
