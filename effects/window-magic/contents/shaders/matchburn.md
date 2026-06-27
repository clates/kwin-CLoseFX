# Match Burn Shader — Vision & Implementation Notes

## The effect

Like holding a lit match to the top-right corner of a piece of paper — the corner where the
close button lives. A ragged flame ignites there and burns diagonally toward the bottom-left,
leaving a trail of dark gray ash. Once the entire surface is ash, it crumbles: individual
particles drift downward and dissolve, the way ash falls off a piece of burnt paper when you
tap it.

---

## Coordinate frame

The shader maps the window onto a single diagonal axis:

- **`adv`** (advance): `1.0 - (uv.x + uv.y) * 0.5` — 0.0 at the top-right corner, 1.0 at
  the bottom-left corner. This is the direction the burn travels.

```
KWin texcoord0: y=0 at BOTTOM (OpenGL convention)

top-left (0,1) ——————————————— top-right (1,1)
     |                               |
     |   adv=0.5              adv=0.0  ← flame ignites here (close button)
     |                               |
bottom-left (0,0) ————————— bottom-right (1,0)
     adv=1.0
```

The diagonal coordinate `adv` compresses both x and y into one number that expresses
"how far from the ignition corner is this pixel?" — so a single threshold value controls
the entire burn front regardless of aspect ratio.

---

## Phase structure

| Phase | `uProgress` range | What happens |
|-------|-------------------|--------------|
| Burn front | 0.00 → 0.60 | Flame ignites at top-right and sweeps toward bottom-left; behind it is ash, at the front is active flame, ahead is the unmodified window |
| Ash crumble | 0.60 → 1.00 | All window pixels are now ash; each drifts downward with a slight horizontal wobble and dissolves at its individual random lifetime threshold |

---

## Phase 1 — Burn front

`burnFront = uProgress / 0.6` runs 0→1 over the first 60% of the animation.

A noise term perturbs the burn edge to give it an organic, jagged shape:

```
burnEdge = burnFront + noise(uv * 8.0) * 0.1 - 0.05
```

Each pixel is assigned to one of three zones by comparing `adv` to `burnEdge`:

### Zone A — Burned ash (`adv < burnEdge - 0.05`)

Fully consumed. Rendered as dark gray with fine granular noise texture:

```glsl
ashColor = vec3(0.15 + noise(uv * 20.0) * 0.08)
fragColor = vec4(ashColor, 1.0)
```

`alpha = 1.0` here because the ash is opaque — it occludes the window beneath.
In premultiplied terms, `vec4(rgb, 1.0)` with `rgb = rgb*1` is already premultiplied.

### Zone B — Active flame front (`burnEdge - 0.05 ≤ adv < burnEdge`)

A 0.05-wide band in `adv` space. The blend parameter `t` moves 0→1 from the outer
(leading) edge toward the inner (trailing) edge:

```glsl
t = (burnEdge - adv) / 0.05   // 0 at outer edge, 1 at inner edge
```

Flame color flickers between orange and yellow using time-varying noise:

```glsl
flameColor = mix(
    vec4(1.0, 0.4, 0.0, 1.0),   // orange
    vec4(1.0, 0.9, 0.0, 1.0),   // yellow
    noise(uv * 5.0 + uProgress)
)
fragColor = mix(color, flameColor, t)
```

At the leading edge (`t=0`) the pixel blends from the original window toward full flame
as `t` approaches 1. This creates a short heat-shimmer transition rather than a hard cut.

### Zone C — Unburned (`adv ≥ burnEdge`)

Original window texture, unchanged:

```glsl
fragColor = color
```

---

## Phase 2 — Ash crumble

`ashProgress = (uProgress - 0.6) / 0.4` runs 0→1 over the last 40%.

Every pixel is now ash, but each particle has its own random lifespan and drifts
independently before vanishing.

### Downward drift with horizontal wobble

```glsl
driftX = (noise(vec2(uv.x * 10.0, ashProgress)) - 0.5) * 0.04 * ashProgress
ashUV  = uv - vec2(driftX, ashProgress * 0.3)
```

- `ashProgress * 0.3` shifts the sample point downward in UV space as time advances,
  making particles appear to fall (decreasing y = downward in OpenGL convention).
- `driftX` adds a small lateral wobble that grows with `ashProgress`, simulating
  the way light ash drifts sideways as it falls.
- Sampling the ash texture at `ashUV` instead of `uv` lets the texture "travel" with
  the particle, keeping the grain pattern consistent as it moves.

### Per-pixel random lifetime

```glsl
particleThreshold = noise(uv * 15.0)   // unique [0,1] per pixel
```

When `ashProgress > particleThreshold` the particle has already crumbled — return
`vec4(0.0)` (all channels zero, required for premultiplied blending). Otherwise,
fade out as the particle approaches its threshold:

```glsl
fade = 1.0 - ashProgress / max(particleThreshold, 0.001)
fragColor = vec4(ashColor * fade, fade)   // premultiplied: rgb*alpha, alpha
```

`fade` starts at 1.0 when `ashProgress=0` and reaches 0.0 exactly when
`ashProgress = particleThreshold`. The `max(..., 0.001)` guard prevents
a divide-by-zero for the vanishingly rare pixel where `particleThreshold` rounds to 0.

The staggered thresholds mean particles disappear at different times, giving the
impression of an uneven crumble rather than a uniform wipe.

---

## Visual details

| Element | Implementation detail |
|---------|----------------------|
| Flame colors | Orange `(1.0, 0.4, 0.0)` to yellow `(1.0, 0.9, 0.0)`, chosen to match real combustion |
| Flame flicker | `noise(uv*5 + uProgress)` — the `+ uProgress` shifts the noise lookup over time, giving animated shimmer without any time uniform |
| Ash base color | `vec3(0.15 ± 0.04)` — very dark gray (nearly black), matching paper ash |
| Ash grain | `noise(uv * 20.0)` — high-frequency noise for fine texture |
| Particle scatter | `noise(uv * 15.0)` — medium-frequency noise gives visible clusters of particles that crumble together |
| Drift distance | Up to 0.3 UV units downward over Phase 2 — particles can travel roughly 30% of the window height before vanishing |

---

## Completion guarantee

Every pixel reaches `vec4(0.0)` by `uProgress = 1.0`:

1. **Phase 1 coverage**: `burnFront` reaches 1.0 at `uProgress = 0.6`. At that point
   `burnEdge ≈ 1.0 + noise_offset`, which exceeds `adv` for every pixel in the window
   (all `adv` values are in `[0, 1]`). Every pixel has entered Zone A (ash) by the
   end of Phase 1.
2. **Phase 2 termination**: `ashProgress` reaches 1.0 at `uProgress = 1.0`. Since
   `particleThreshold ∈ [0, 1]`, the condition `ashProgress > particleThreshold` is
   true for all pixels when `ashProgress = 1.0`. Every surviving particle is erased
   before the animation ends.
3. **Premultiplied correctness**: transparent pixels use `vec4(0.0)` (not
   `vec4(rgb, 0.0)`), which is required with `GL_ONE / GL_ONE_MINUS_SRC_ALPHA`
   blending to avoid a faint RGB ghost of the window persisting after erasure.

---

## Tuning guide

| Parameter | Location in shader | Effect | Suggested range |
|-----------|-------------------|--------|-----------------|
| Phase split | `uProgress < 0.6` | Move split earlier for longer ash crumble; later for longer burn sweep | 0.4–0.75 |
| Edge noise frequency | `noise(uv * 8.0)` | Higher = finer, more intricate flame edge | 4.0–16.0 |
| Edge noise amplitude | `* 0.1 - 0.05` | Larger = more ragged, torn-looking edge | 0.05–0.20 |
| Flame band width | `/ 0.05` divisor and `burnEdge - 0.05` | Thicker flame = more visible heat shimmer | 0.02–0.12 |
| Flame flicker frequency | `noise(uv * 5.0 + ...)` | Lower = broad color patches; higher = fine speckle | 2.0–15.0 |
| Ash base brightness | `vec3(0.15 + ... * 0.08)` | Increase for lighter ash (newsprint vs. thick paper) | 0.05–0.30 |
| Ash grain frequency | `noise(uv * 20.0)` | Higher = finer grain texture | 10.0–40.0 |
| Particle threshold frequency | `noise(uv * 15.0)` | Higher = more granular per-pixel crumble; lower = coarser chunks | 5.0–30.0 |
| Drift distance | `ashProgress * 0.3` | Larger = particles fall further before vanishing | 0.1–0.6 |
| Wobble amplitude | `* 0.04 * ashProgress` | Larger = more lateral sway as particles fall | 0.0–0.10 |
| Wobble frequency | `uv.x * 10.0` | Higher = more columns oscillating independently | 5.0–20.0 |
