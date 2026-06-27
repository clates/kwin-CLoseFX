# Crumple Shader — Vision & Implementation Notes

## The effect

The window crumples like a piece of paper being balled up in someone's hand. It squishes
inward toward the center, growing more distorted as crease lines appear and deepen, then
collapses into a small ball shape that vanishes. The whole sequence happens in one
continuous motion driven by `uProgress`.

A "throw" phase (flying off-screen) is not implemented here — that would require
JS-side translation. The shader handles only the crumple and shrink.

---

## Coordinate frame

`texcoord0` uses the standard OpenGL convention: `(0,0)` is bottom-left, `(1,1)` is
top-right, `y=0` is at the bottom.

The shader works in two UV spaces simultaneously:

- **`uv`** — the original fragment coordinate in `[0,1]²`. Used for the circular mask
  (ball boundary is measured in this space so it stays geometrically round on screen).
- **`scaledUV`** — `uv` remapped through the scale transform toward center. Used as the
  base for distortion and crease darkening (so wrinkles track the compressed content,
  not the screen).
- **`distortedUV`** — `scaledUV` with FBM offset applied. The actual texture sample
  coordinate.

```
uv space (screen)          scaledUV space (content)
  (0,1)──────(1,1)           zooms out from center as scale shrinks
    │   ball  │              wrinkle frequency maps here
    │  radius │
  (0,0)──────(1,0)
        ↑
    measured in uv space
```

---

## Pipeline (one pass, 7 steps)

### Step 1 — Scale toward center

```glsl
float scale = 1.0 - uProgress * 0.7;        // 1.0 → 0.3
vec2 scaledUV = center + (uv - center) / scale;
```

Dividing by `scale` inverts the zoom: as `scale` shrinks, `scaledUV` expands outward
from center — meaning the texture is sampled from increasingly near-center positions,
making the visible content appear to compress inward. At `uProgress=1.0`, `scale=0.3`
and the window is squeezed to 30% of its original width and height.

### Step 2 — FBM distortion

```glsl
float distortionAmount = uProgress * 0.3;
float noiseFreq = 4.0 + uProgress * 12.0;   // 4 → 16
vec2 distortedUV = scaledUV + fbm(scaledUV * noiseFreq) * distortionAmount;
```

The noise frequency ramps from 4 (soft, large waves) to 16 (tight, paper-crinkle scale)
as the animation progresses. Amplitude ramps from 0 to 0.3. Both x and y are displaced
equally — the paper warps in all directions, not just one.

### Step 3 — Circular mask

```glsl
float ballRadius = scale * 0.5 * sqrt(2.0);  // ≈ 0.707 → 0.212
float edgeNoise = noise(uv * 10.0) * 0.05;
if (distFromCenter > ballRadius + edgeNoise) { fragColor = vec4(0.0); return; }
```

`0.5 * sqrt(2)` is the half-diagonal of the unit square — at `uProgress=0` the ball
radius equals exactly the distance from center to corner, so the mask encompasses the
entire window. As `scale` shrinks, the radius shrinks proportionally, pulling the visible
boundary inward. `edgeNoise` adds up to ±0.05 of organic roughness to the ball edge so
it looks torn rather than geometrically perfect.

### Step 4 — Out-of-bounds rejection

```glsl
if (distortedUV.x < 0.0 || distortedUV.x > 1.0 ||
    distortedUV.y < 0.0 || distortedUV.y > 1.0) {
    fragColor = vec4(0.0); return;
}
```

Heavy distortion near `uProgress=1.0` pushes many `scaledUV` values far outside `[0,1]`,
and FBM displacement extends that further. These pixels erase naturally without needing
a hard edge, contributing to the ragged interior of the collapsing ball.

### Step 5 — Texture sample

```glsl
vec4 color = texture(sampler, distortedUV);
```

The window content is sampled at the distorted coordinate. At high progress the visible
fragments of the window are heavily warped — content from the outer edges has been
pulled inward and scrambled, giving the look of crumpled material.

### Step 6 — Crease darkening

```glsl
float creaseFreq = 20.0 * (1.0 + uProgress * 3.0);  // 20 → 80
float creaseFactor = fbm(scaledUV * creaseFreq);
float darkening = uProgress * 0.6 * creaseFactor;
color.rgb -= darkening * color.a;
color.rgb = max(color.rgb, vec3(0.0));
```

A separate high-frequency FBM layer runs at 20–80 cycles per unit, simulating the
light-and-shadow pattern of paper creases. `creaseFactor` is a `[0,1]` noise value;
`darkening` reaches up to 0.6 at full progress. Subtracting from `color.rgb`
proportional to `color.a` preserves the premultiplied alpha relationship — transparent
pixels are not darkened, and the result stays correctly premultiplied for the compositor.

### Step 7 — Overall dimming

```glsl
color *= (1.0 - uProgress * 0.1);
```

A subtle 10% global dimming across all four channels simulates the paper losing
reflectivity as it compresses. This does not affect the completion guarantee because
it scales all channels uniformly (correct for premultiplied alpha).

---

## Phase structure

The animation is continuous — there are no discrete phases. All parameters are driven by
`uProgress` as smooth ramps:

| `uProgress` | scale | ballRadius | noiseFreq | creaseFreq | distortionAmt |
|-------------|-------|------------|-----------|------------|---------------|
| 0.0 | 1.00 | 0.707 | 4.0 | 20 | 0.00 |
| 0.25 | 0.825 | 0.583 | 7.0 | 35 | 0.075 |
| 0.5 | 0.65 | 0.460 | 10.0 | 50 | 0.15 |
| 0.75 | 0.475 | 0.336 | 13.0 | 65 | 0.225 |
| 1.0 | 0.30 | 0.212 | 16.0 | 80 | 0.30 |

---

## Completion guarantee

At `uProgress=1.0`, `ballRadius ≈ 0.212`. All pixels beyond ~0.262 from center (ball +
max edge noise) are hard-erased by the circular mask. The remaining live pixels — a small
disc around the window center — are heavily distorted and darkened, but are not driven
to `vec4(0.0)` by the shader alone.

In practice this is fine: KWin removes the window at `uProgress=1.0`, so the final frame
is never composited. The disc is small enough (≈21% of the window's diagonal from center)
that the snap is imperceptible at normal animation speed.

If a fully guaranteed zero is needed, add a hard floor in step 7:

```glsl
// Optional: force full erase in the last few percent
color *= (1.0 - smoothstep(0.92, 1.0, uProgress));
```

---

## Premultiplied alpha notes

The shader correctly handles KWin's premultiplied alpha convention throughout:

- **Erase**: `vec4(0.0)` — zeroes all four channels, no RGB ghost residue.
- **Crease darkening**: `color.rgb -= darkening * color.a` — scales the subtraction by
  alpha so the operation is equivalent to darkening the straight-alpha colour and
  then re-premultiplying.
- **Overall dimming**: `color *= scalar` — scales all four channels together, maintaining
  the `rgb = rgb_straight * a` invariant.

---

## Noise and FBM

Both the distortion and crease layers use the same two-stage noise stack:

```
hash(p)   — deterministic pseudo-random float from ivec2 grid cell
noise(p)  — bilinear interpolation between four hash values (value noise)
fbm(p)    — 4 octaves: amplitude 0.5, 0.25, 0.125, 0.0625; frequency doubles each octave
```

FBM output is roughly in `[0.05, 0.95]` in practice (the theoretical max from 4 octaves
is 0.9375). The same `fbm()` function serves both roles; only the frequency at call-site
differs:

| Use | Call-site frequency | Purpose |
|-----|---------------------|---------|
| UV distortion | `scaledUV * noiseFreq` (4–16) | Large warp, controls overall crumple shape |
| Crease darkening | `scaledUV * creaseFreq` (20–80) | Fine detail, simulates paper ridge shadows |

Using `scaledUV` (not `uv`) for both means the noise pattern tracks the compressed
content rather than screen space — wrinkle density appears consistent as the ball shrinks.

---

## Tuning guide

All tuneable values are inline magic numbers in `crumple_core.frag`. Extract to `#define`
constants at the top of the file if you want to experiment.

| Parameter | Location | Effect | Suggested range |
|-----------|----------|--------|-----------------|
| `0.7` in scale formula | step 1 | Final ball size — larger = smaller ball | 0.5–0.85 |
| `0.3` in distortionAmount | step 2 | How much the texture warps at full crumple | 0.1–0.5 |
| `4.0` base noiseFreq | step 2 | Warp grain at start (lower = smoother waves) | 2.0–8.0 |
| `12.0` noiseFreq ramp | step 2 | Additional frequency added at uProgress=1 | 6.0–20.0 |
| `0.5 * sqrt(2.0)` ball factor | step 3 | Ball radius relative to scale (keep ≥ 0.707 to start full-coverage) | fixed |
| `10.0` edge noise frequency | step 3 | Grain of the rough ball boundary | 5.0–20.0 |
| `0.05` edge noise amplitude | step 3 | Roughness of ball edge; increase for a more torn look | 0.0–0.10 |
| `20.0` base creaseFreq | step 6 | Crease density at start | 10.0–30.0 |
| `3.0` creaseFreq ramp | step 6 | Multiplier on crease density added by uProgress=1 | 1.0–5.0 |
| `0.6` darkening scale | step 6 | Maximum crease shadow depth | 0.2–0.8 |
| `0.1` overall dimming | step 7 | Global brightness loss at full crumple | 0.0–0.3 |
