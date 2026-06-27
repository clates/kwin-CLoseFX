uniform sampler2D sampler;
uniform float animationProgress;

varying vec2 texCoord;

#define PI 3.14159265358979

void main() {
    vec2 uv = texCoord - vec2(0.5);

    float angle = atan(uv.y, uv.x);
    float radius = length(uv);

    float normalizedAngle = (angle + PI) / (2.0 * PI);

    float turns = 2.5;
    float spiralPhase = radius / 0.707 + normalizedAngle / turns;

    if (spiralPhase < animationProgress * (1.0 + 1.0 / turns)) {
        gl_FragColor = vec4(0.0);
        return;
    }

    vec4 color = texture2D(sampler, texCoord);

    float edge = 0.05;
    float dist = spiralPhase - animationProgress * (1.0 + 1.0 / turns);
    float alpha = smoothstep(0.0, edge, dist);

    gl_FragColor = vec4(color.rgb, color.a * alpha);
}
