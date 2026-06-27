#version 140

uniform sampler2D sampler;
uniform float animationProgress;

in vec2 texCoord;
out vec4 fragColor;

#define PI 3.14159265358979

void main() {
    // Polar coordinates centered on the window
    vec2 uv = texCoord - vec2(0.5);

    float angle = atan(uv.y, uv.x);   // -PI to +PI
    float radius = length(uv);         // 0.0 (center) to ~0.7 (corner)

    // Normalize angle to 0..1
    float normalizedAngle = (angle + PI) / (2.0 * PI);

    // Number of spiral arms (higher = tighter spiral)
    float turns = 2.5;

    // The "spiral front" combines angle and radius:
    // pixels close to center flush first, outer pixels last.
    // Adding normalizedAngle * (1/turns) makes it spiral rather than a plain circle wipe.
    float spiralPhase = radius / 0.707 + normalizedAngle / turns;

    // Pixels whose phase is behind the flush front disappear
    if (spiralPhase < animationProgress * (1.0 + 1.0 / turns)) {
        fragColor = vec4(0.0);
        return;
    }

    vec4 color = texture(sampler, texCoord);

    // Soft edge just ahead of the spiral front
    float edge = 0.05;
    float dist = spiralPhase - animationProgress * (1.0 + 1.0 / turns);
    float alpha = smoothstep(0.0, edge, dist);

    fragColor = vec4(color.rgb, color.a * alpha);
}
