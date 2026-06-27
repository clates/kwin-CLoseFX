# Black Hole Shader — Vision & Implementation Notes

## The effect

A gravitational singularity opens at the window's center. Pixels outside the event horizon are
bent inward (gravitational lensing) and set spinning in a tightening spiral. A dark halo marks
the boundary. The horizon itself grows quadratically — barely visible at first, then expanding
with sudden urgency to swallow the final corners at the last moment.

---

## Coordinate frame

The shader works in polar coordinates centered on the window:

- **Center**: `(0.5, 0.5)` in `texcoord0` space. KWin places `y=0` at the bottom (OpenGL
  convention), so the center is equidistant from all four edges regardless of orientation.
- **`r`**: radial distance from center. `r=0` at the singularity; the four corners sit at
  `r = sqrt(0.5) ≈ 0.707` (half-diagonal of the unit square).
- **`angle`**: `atan(offset.y, offset.x)` — standard math angle, 0 pointing right,
  increasing counter-clockwise.

```
  (0,1) top-left                 (1,1) top-right
    ·             ╱ r            ·
                 ╱ angle
    ·         center (0.5, 0.5)  ·
  (0,0) bottom-left          (1,0) bottom-right

  r = 0.707 at every corner
  r = 0.5 at mid-edge
  r = 0.0 at center
```

The effect is radially symmetric in its erasure pattern; spiral asymmetry comes from the
`angle` term in `sampleAngle`.

---

## Phase structure

Single phase — all three processes (erasure, warp, darkening) run simultaneously from
`uProgress = 0.0` to `1.0`. There is no distinct setup or cleanup sub-phase.

| Process | Active range | What it does |
|---------|--------------|--------------|
| Event horizon erasure | 0.00 → 1.00 | Pixels with `r < horizonRadius` → `vec4(0.0)` |
| Gravitational warp + spiral | 0.00 → 1.00 | Outside pixels sample a shifted, rotated UV |
| Darkening halo | 0.00 → 1.00 | Band just outside horizon fades to black |

---

## Key techniques

### 1. Quadratic event horizon

```glsl
float horizonRadius = uProgress * uProgress * 0.72;
if (r < horizonRadius) { fragColor = vec4(0.0); return; }
```

Squaring `uProgress` makes the horizon expand slowly at first (feels like a pinhole opening)
then surge outward. The coefficient `0.72` is chosen so that at `uProgress=1.0` the horizon
just clears the farthest corners (`r≈0.707`), leaving no pixel behind.

Any pixel inside `horizonRadius` is immediately erased by writing `vec4(0.0)` — all four
channels zero, which is correct for KWin's premultiplied alpha blending. `return` exits early
so the warp and darkening code never runs on consumed pixels.

### 2. Inverse-sample gravitational warp

Rather than moving pixels toward the center, the shader computes where to *read from* —
pulling the sample coordinate inward instead. This is the standard "lens" trick: each output
pixel at `(uv)` renders content that was originally closer to the center.

```glsl
float warpStrength = (uProgress * uProgress * 1.5) / (r * 4.0 + 0.3);
warpStrength = clamp(warpStrength, 0.0, 0.95);
float r_warped = r * (1.0 - warpStrength);
```

- **Numerator** (`uProgress² × 1.5`): warp grows with progress, matching the horizon's
  acceleration. It is zero at the start, so there is no warp before the singularity forms.
- **Denominator** (`r × 4.0 + 0.3`): warp weakens at large radii (distant pixels feel little
  gravity) and the constant `0.3` prevents division by zero near the center.
- **Clamp to 0.95**: prevents `r_warped` from going negative (which would flip sample
  coordinates and create a mirrored artifact). At maximum warp a pixel samples content from
  5% of its original distance — extremely close to the singularity, appearing nearly black
  from the darkening halo.

### 3. Spiral rotation

```glsl
float rotSpeed   = 3.0 * PI;   // ~1.5 full turns at maximum
float sampleAngle = angle + uProgress * rotSpeed / (r + 0.01);
```

The sample angle is offset from the output angle by an amount that:
- **Grows with `uProgress`**: no rotation at the start, maximum at the end.
- **Grows as `1/r`**: inner pixels spin far faster than outer ones — they complete many
  orbits while the outer rim barely rotates. This produces the characteristic spiral streaking.
- The `0.01` floor prevents infinity at `r=0` (though those pixels are already consumed by
  the event horizon in practice).

Both warp and rotation are applied together to produce the final sample coordinate:

```glsl
vec2 sampleUV = center + r_warped * vec2(cos(sampleAngle), sin(sampleAngle));
sampleUV = clamp(sampleUV, 0.0, 1.0);
```

The explicit `clamp` keeps sampling within `[0,1]` even though the texture is
`GL_CLAMP_TO_EDGE`. It prevents the edge pixels (which can be non-transparent) from bleeding
in when warp pushes a sample coordinate slightly outside the unit square.

---

## Visual details

### Darkening halo (gravitational redshift)

```glsl
float edgeDist  = r - horizonRadius;
float darkening = smoothstep(0.0, 0.15, edgeDist);
fragColor = color * darkening;
```

A smooth black gradient occupies a band of width `0.15` (in `r` units) just outside the
event horizon. `edgeDist=0` at the horizon edge → `darkening=0` (black); `edgeDist=0.15`
→ `darkening=1` (unaffected). The band moves outward with the horizon as `uProgress` grows.

Because the texture is premultiplied, multiplying the whole `vec4` by `darkening` scales
`rgb` and `alpha` together — no ghost residue from unscaled RGB channels.

---

## Completion guarantee

All pixels reach `vec4(0.0)` by `uProgress = 1.0` via two paths:

1. **Event horizon coverage**: `horizonRadius = 1.0² × 0.72 = 0.72 > 0.707`. The horizon
   exceeds the half-diagonal, so every corner pixel (`r≈0.707`) is consumed before the
   animation ends.
2. **No uncovered pixels exist**: the horizon grows continuously from `r=0`, erasing all
   pixels within it at each frame. No pixel can lie outside the horizon at `uProgress=1.0`.

There is no hard-clear fallback — full coverage is guaranteed by the `0.72` coefficient alone.

---

## Tuning guide

| Parameter | Location in code | Effect | Suggested range |
|-----------|-----------------|--------|-----------------|
| `0.72` | `horizonRadius` coefficient | Final horizon size; must exceed `sqrt(0.5)≈0.707` to clear corners | 0.71 – 0.85 |
| Exponent on `uProgress` (horizon) | `uProgress * uProgress * 0.72` | Easing curve; squaring = slow start, fast end | quadratic (×²) to cubic (×³) |
| `1.5` | warp numerator | Overall warp intensity; higher = more extreme lensing | 0.5 – 3.0 |
| `4.0` | warp `r` scale | Radial falloff of warp; higher = warp confined closer to center | 2.0 – 8.0 |
| `0.3` | warp denominator constant | Floor that limits maximum warp at the horizon edge | 0.1 – 0.5 |
| `0.95` | warp clamp | Maximum warp; keep below 1.0 to prevent coordinate flip | 0.85 – 0.98 |
| `3.0 * PI` (`rotSpeed`) | spiral rotation speed | Total turns at `uProgress=1.0`; `3π` ≈ 1.5 turns | π – 6π |
| `0.15` | darkening `smoothstep` width | Width of the black halo band in `r` units | 0.05 – 0.30 |
