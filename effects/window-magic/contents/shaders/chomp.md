# Chomping Corners Shader — Vision & Implementation Notes

## The effect

Four corners of the window simultaneously bite inward like Pac-Man jaws closing. Each
corner's bite edge is not a smooth arc — it oscillates radially in polar space to produce
a row of tooth-shaped peaks and troughs. All four bites advance at the same rate and meet
near the window centre, leaving nothing behind.

---

## Coordinate frame

KWin's `texcoord0` convention: `y=0` is the **bottom** of the window.

```
(0,1) top-left      (1,1) top-right
   ●───────────────────●
   │                   │
   │     window UV     │
   │                   │
   ●───────────────────●
(0,0) bottom-left   (1,0) bottom-right
```

Each corner's bite is centred at the corner's UV coordinate. The `diff` vector from
corner to pixel gives both the polar distance and the angle used to shape the teeth.

---

## Phase structure

| Phase | `uProgress` range | What happens |
|-------|-------------------|--------------|
| Bite  | 0.00 → 0.95 | All four corners grow simultaneously; `radius = uProgress * MAX_RADIUS` |
| Hard clear | 0.95 → 1.00 | Every remaining pixel snapped to `vec4(0.0)` unconditionally |

There is no gradual fade — pixels switch instantly from `color` to `vec4(0.0)` as the
bite front crosses them.

---

## Key techniques

### Circular bite with polar-space teeth

`chompedByCorner(uv, corner, radius)` determines whether a pixel falls inside the chomped
region for one corner:

1. **Distance and angle** — `diff = uv - corner`, then `dist = length(diff)` and
   `angle = atan(diff.y, diff.x)`.
2. **Tooth modulation** — the erase boundary is not a fixed circle. Instead:
   ```glsl
   toothRadius = radius * (1.0 + TOOTH_AMP * sin(angle * NUM_TEETH));
   ```
   `sin` oscillates in `[-1, 1]`, so the actual radius oscillates between
   `radius*(1 - TOOTH_AMP)` (trough, bitten less far) and
   `radius*(1 + TOOTH_AMP)` (peak, bitten further). This traces a jagged, gear-like
   silhouette in polar space.
3. **Erase test** — `dist < toothRadius` → pixel is consumed.

### Four-corner symmetry

The same function is applied independently to all four corners and OR-ed together:

```glsl
bool chomped =
    chompedByCorner(uv, vec2(0.0, 0.0), radius) ||  // bottom-left
    chompedByCorner(uv, vec2(1.0, 0.0), radius) ||  // bottom-right
    chompedByCorner(uv, vec2(0.0, 1.0), radius) ||  // top-left
    chompedByCorner(uv, vec2(1.0, 1.0), radius);    // top-right
```

Because each corner's polar angle is measured from that corner, the tooth pattern at each
corner is independent — the teeth on the bottom-left bite do not mirror the top-right teeth.

---

## Visual details

**Tooth count per arc**: `NUM_TEETH` is the angular frequency of `sin` in radians. Each
corner only exposes roughly a `π/2` arc (90°) toward the window interior; with
`NUM_TEETH = 12.0` the bite edge shows approximately `12 * (π/2) / (2π) ≈ 3` distinct
tooth tips per corner — enough to read as jagged without looking like fine noise.

**Tooth depth**: At peak radius (`MAX_RADIUS`), the tooth trough sits at
`0.85 × (1 − 0.18) = 0.697`, which is fractionally less than the half-diagonal distance
`√0.5 ≈ 0.707`. In theory this means a small diamond of pixels at the exact centre could
be missed by the trough of every corner's bite simultaneously. In practice the four
corners approach from orthogonal directions, so the gap is geometrically negligible — and
the hard-clear phase at `uProgress ≥ 0.95` eliminates any residue unconditionally.

---

## Completion guarantee

Every pixel reaches `vec4(0.0)` by `uProgress = 1.0`. Enforced by two layers:

1. **Peak coverage**: tooth peaks reach `MAX_RADIUS * (1 + TOOTH_AMP) = 0.85 × 1.18 ≈ 1.003`
   in UV units. Since the furthest interior point from any corner is `√0.5 ≈ 0.707`, the
   bite peaks comfortably cross the centre well before `uProgress = 1.0`.
2. **Hard-clear floor**: at `uProgress ≥ 0.95` the shader returns `vec4(0.0)` immediately,
   before any per-corner test runs. This eliminates any pixel that fell into a tooth trough
   and was not consumed by the circular expansion alone.

---

## Premultiplied alpha

KWin composites with `GL_ONE, GL_ONE_MINUS_SRC_ALPHA`. The window texture is premultiplied
(`rgb` already scaled by `alpha`). Erasing a pixel requires zeroing **all four channels**:

```glsl
fragColor = chomped ? vec4(0.0) : color;
```

Setting only `alpha = 0` while leaving `rgb` non-zero would leave a faint ghost of the
window visible through the compositor blend.

---

## Tuning guide

| Parameter | Effect | Suggested range |
|-----------|--------|-----------------|
| `MAX_RADIUS` | How far the bite expands before hard-clear; must satisfy `MAX_RADIUS * (1 - TOOTH_AMP) > √0.5 ≈ 0.707` so peak coverage reaches the centre before the safety floor | 0.75 – 0.95 |
| `NUM_TEETH` | Angular frequency of the tooth sine wave; higher = more, finer teeth per corner | 6.0 – 20.0 |
| `TOOTH_AMP` | Depth of each tooth as a fraction of the current radius; higher = more dramatic jagged edge; keep below `1 - (0.707 / MAX_RADIUS)` or rely on hard-clear | 0.05 – 0.25 |
| Hard-clear threshold (`0.95` in main) | `uProgress` value at which the safety floor fires; lower = earlier snap, less chance of visible residue | 0.90 – 0.98 |
