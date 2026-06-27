uniform sampler2D sampler;
uniform float animationProgress;

varying vec2 texCoord;

float hash(float n) {
    return fract(sin(n) * 43758.5453);
}

void main() {
    float eraseFront = animationProgress;

    float edgeNoise = (hash(floor(texCoord.y * 40.0) + animationProgress * 3.0) - 0.5) * 0.04;
    float localFront = eraseFront + edgeNoise;

    if (texCoord.x < localFront) {
        gl_FragColor = vec4(0.0);
        return;
    }

    vec4 color = texture2D(sampler, texCoord);

    float smudgeWidth = 0.06;
    float smudge = smoothstep(localFront, localFront + smudgeWidth, texCoord.x);
    gl_FragColor = vec4(color.rgb, color.a * smudge);
}
