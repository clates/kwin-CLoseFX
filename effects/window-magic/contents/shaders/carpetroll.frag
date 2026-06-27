uniform sampler2D sampler;
uniform float uProgress;
varying vec2 texcoord0;
void main() {
    gl_FragColor = texture2D(sampler, texcoord0);
}

