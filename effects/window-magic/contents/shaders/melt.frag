uniform sampler2D sampler;
uniform float animationProgress;

varying vec2 texCoord;

void main() {
    float columns = 20.0;

    float column = floor(texCoord.x * columns);
    float phaseOffset = sin(column * 2.399) * 0.15;

    float meltFront = animationProgress + phaseOffset;
    meltFront = clamp(meltFront, 0.0, 1.0);

    if (texCoord.y > meltFront) {
        gl_FragColor = vec4(0.0);
        return;
    }

    float stretch = mix(1.0, 1.0 + animationProgress * 0.4, animationProgress);
    vec2 stretchedUV = vec2(texCoord.x, texCoord.y / stretch);

    vec4 color = texture2D(sampler, stretchedUV);

    float alpha = 1.0 - smoothstep(0.5, 1.0, animationProgress);
    gl_FragColor = vec4(color.rgb, color.a * alpha);
}
