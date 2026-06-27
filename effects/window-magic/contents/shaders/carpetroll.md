# Carpet Roll-Up Shader — Vision & Implementation Notes

## The effect

The window peels away like a carpet or scroll being rolled up. A cylindrical strip sweeps
from right to left — content appears to curve and compress onto the roll as it lifts off
the "floor." To the left of the roll the window is gone; to the right it still shows
normally. A narrow drop-shadow just behind the roll darkens the newly exposed desktop,
giving the roll a sense of physical lift.

---

## Coordinate frame

The shader works entirely in x. `texcoord0.y` passes through unchanged — the roll spans
the full height of the window in every column. Four x-regions are defined relative to
`rollX`, the right edge of the cylinder:

```
x=0 (left)                                              x=1 (right)
├───── erased ─────┤ shadow ├──── cylinder ────┤──── normal content ────┤
               shadowLeft               rollLeft                      rollX
```

`rollX = 1.0 - uProgress` — starts at `1.0` (right edge) and decreases to `0.0`
(left edge) as the animation progresses.

KWin convention: `(0,0)` = bottom-left, `(1,1)` = top-right. Because this shader is
purely horizontal, y-axis orientation does not affect the effect.

---

## Four x-regions

| Region | x range | Output |
|--------|---------|--------|
| Erased | `x < shadowLeft` | `vec4(0.0)` — premultiplied zero, no colour fringing |
| Shadow | `shadowLeft ≤ x < rollLeft` | Premultiplied black, alpha 0 → 0.35 toward roll |
| Cylinder | `rollLeft ≤ x < rollX` | Window content cosine-shaded to simulate curvature |
| Normal | `x ≥ rollX` | `texture(sampler, texcoord0)` — unmodified window |

Width constants: `ROLL_WIDTH = 0.06` (cylinder diameter as fraction of window width),
`SHADOW_WIDTH = 0.01`.

---

## Cylinder shading

Inside the cylinder strip a `localX` coordinate runs from 0 (left / inner edge) to
1 (right / lift-off edge). This maps to an angle over `[0, π]`:

```glsl
float angle      = localX * PI;
float brightness = max(0.2, cos(angle));
```

| localX | angle | cos | brightness |
|--------|-------|-----|------------|
| 0.0 | 0 | 1.0 | 1.0 — outer face, fully lit |
| 0.5 | π/2 | 0.0 | 0.2 — side turning away |
| 1.0 | π | −1.0 | 0.2 — underside, clamped above black |

The floor of `0.2` keeps the underside slightly visible so the roll reads as a solid
cylinder rather than disappearing into darkness at the lift edge.

Because the window texture is premultiplied, multiplying all four channels uniformly
preserves the premultiplied invariant: `fragColor = color * brightness`.

---

## Content sampling for the roll

Rather than sampling the cylinder at its own `texcoord0.x` (which would show content
from outside the roll region), the shader pulls from just ahead of the roll front —
the content that has just been lifted off the "floor":

```glsl
float sampleX = clamp(rollX + localX * ROLL_WIDTH * 0.5, 0.0, 1.0);
vec4  color   = texture(sampler, vec2(sampleX, y));
```

| localX | sampleX | reads from |
|--------|---------|------------|
| 0.0 | `rollX` | the seam where content lifts off |
| 1.0 | `rollX + ROLL_WIDTH * 0.5` | 3 % into the unrolled region |

The `* 0.5` factor compresses a window-space slice of `ROLL_WIDTH / 2` onto the full
`ROLL_WIDTH` of the visible cylinder, making content appear to wrap tightly around the
roll rather than stretch. Increasing this factor loosens the wrap; decreasing it makes
the content look more squeezed.

---

## Shadow strip

The shadow is cast by the roll onto the already-transparent desktop immediately to its
left. `t` ramps linearly from `0` at `shadowLeft` to `1` at `rollLeft`:

```glsl
float alpha = 0.35 * t;
fragColor   = vec4(0.0, 0.0, 0.0, alpha);
```

KWin's compositor uses premultiplied blending (`GL_ONE, GL_ONE_MINUS_SRC_ALPHA`).
Premultiplied black (RGB = 0) with partial alpha adds darkness to whatever the
compositor finds underneath the window, without tinting. The shadow is strongest
immediately beside the roll and fades to nothing at the outer edge.

**Why `vec4(rgb, 0.0)` would be wrong here**: even with `alpha = 0`, the premultiplied
blend formula would add the non-zero RGB channels directly to the composite. Setting
all channels to zero (or keeping RGB zero with a partial alpha as done here) avoids
any colour fringing at the fade boundary.

---

## Completion guarantee

At `uProgress = 1.0`:
- `rollX = 0.0`
- `rollLeft = -0.06`
- `shadowLeft = -0.07`

All valid texture coordinates satisfy `x ≥ 0.0`, so the conditions `x < shadowLeft`,
`x < rollLeft`, and `x < rollX` are all false. Every pixel falls into the Normal region
and outputs unmodified window content. The roll and shadow strips have moved entirely
off the left edge of the screen.

**Practical note**: because KWin removes the window immediately after the animation
completes, the final frame at `uProgress = 1.0` (window fully visible) is never
composited. The visual result is that the roll sweeps off-screen and the window
disappears in the same frame. If a hard `vec4(0.0)` fallback is desired before KWin
removes the window, a guard such as `if (uProgress >= 0.99) { fragColor = vec4(0.0);
return; }` can be added at the top of `main()`.

---

## Tuning guide

| Parameter | Effect | Suggested range |
|-----------|--------|-----------------|
| `ROLL_WIDTH` | Cylinder diameter as fraction of window width. Larger = fatter roll, more surface curvature visible | 0.03 – 0.12 |
| `SHADOW_WIDTH` | Width of the drop-shadow strip. Should stay narrow relative to `ROLL_WIDTH` | 0.005 – 0.03 |
| `max(0.2, …)` floor | Minimum brightness on the underside / lift edge. Lower = deeper inner-face shadow | 0.0 – 0.4 |
| Shadow `alpha` peak (`0.35`) | Maximum shadow opacity at the roll edge. Higher = more pronounced lift | 0.1 – 0.6 |
| `ROLL_WIDTH * 0.5` factor | Content compression ratio on the cylinder. Lower = tighter wrap; higher = looser/stretched | 0.2 – 1.0 |
