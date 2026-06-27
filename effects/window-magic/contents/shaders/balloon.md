# Balloon Float Shader — Vision & Implementation Notes

## The effect

The window puffs outward from its center as if being inflated like a balloon. The three
corners that do not hold the close button curl inward as the window rounds out into a
circular shape; the top-right corner (where the close button lives) stays anchored — it
is the balloon's knotted neck, and a short dark string runs inward from it. Once fully
inflated, the balloon floats upward (driven by JS) while fading gently to nothing.

---

## Coordinate system

KWin supplies `texcoord0` in standard OpenGL convention:

```
top-left  (0,1) ─────────────── top-right (1,1)  ← close-button corner
                                                      (balloon string handle)
     |                                   |
     |                                   |
bot-left  (0,0) ─────────────── bot-right (1,0)
```

- **y = 0** is the bottom edge of the window.
- **y = 1** is the top edge; the close button is at **(1, 1)**.
- The circular mask and barrel distortion are computed relative to **center (0.5, 0.5)**.
- The specular highlight is placed at **(0.55, 0.72)** — slightly above-right of centre,
  where light would catch the rounded top of a real balloon.

---

## Phase structure

| Phase | `uProgress` range | What happens |
|-------|-------------------|--------------|
| Inflate | 0.00 → 0.60 | Barrel distortion puffs the window outward; three corners curl in; circular mask rounds the silhouette; specular spot brightens; string appears |
| Float away | 0.60 → 1.00 | JS drives upward translation; shader uniformly fades all pixels to transparent |

`inflateT = clamp(uProgress / 0.6, 0.0, 1.0)` — drives all inflation work.
`floatT   = clamp((uProgress - 0.6) / 0.4, 0.0, 1.0)` — drives the fade.

---

## Key techniques

### Barrel distortion

Inflates the window content outward from the center by warping the texture sample UV:

```
offset = uv - center
r      = length(offset)
factor = 1 + BARREL_STRENGTH * inflateT * (1 - 2r)
distUV = center + offset * factor
```

The factor is greater than 1 near the center (r ≈ 0), so pixels there sample from a
wider area — the center looks magnified and puffed out. At r = 0.5 the factor equals 1
(no change). Beyond r = 0.5 the factor drops below 1, compressing the edges inward and
giving the balloon its rounded silhouette. `BARREL_STRENGTH` scales the total bulge;
higher values produce a fatter, more exaggerated balloon.

### Corner curl

Three corners — top-left (0,1), bottom-left (0,0), and bottom-right (1,0) — pull their
nearby pixels toward the center, simulating the window's rectangular corners folding in
as the shape rounds out. The top-right corner (1,1) is intentionally excluded: it is the
string handle and stays anchored.

For each corner `C`:
```
dC     = length(uv - C)
weight = max(0.0, 1.0 - dC / CORNER_RADIUS)   // linear falloff over influence radius
distUV += toCenter * weight * CORNER_PULL * inflateT
```

`toCenter = normalize(center - uv)` points each pixel toward the window center.
`CORNER_RADIUS` sets how far from the corner the curl is felt; `CORNER_PULL` sets the
maximum UV displacement at the corner tip.

### Circular balloon mask

After sampling the (distorted) texture, pixels outside a growing circle are erased:

```
balloonR  = mix(BALLOON_RADIUS_MIN, BALLOON_RADIUS_MAX, inflateT)
distC     = length(uv - center)
maskAlpha = smoothstep(balloonR + MASK_FEATHER, balloonR - MASK_FEATHER*0.5, distC)
color    *= maskAlpha
```

The mask starts slightly inside the window boundary (`BALLOON_RADIUS_MIN = 0.45`) and
expands to just cover it (`BALLOON_RADIUS_MAX = 0.50`). `MASK_FEATHER` softens the edge
so the balloon's outline is not a hard pixel staircase.

---

## Visual details

### Specular highlight

A soft, rounded bright spot sits at **(0.55, 0.72)**, off-center toward the upper-right,
mimicking light reflecting off the curved surface of an inflated balloon:

```glsl
hDist     = length(uv - vec2(0.55, 0.72))
hStr      = HIGHLIGHT_STR * inflateT * (1.0 - smoothstep(0.0, 0.22, hDist))
color.rgb += color.a * hStr * maskAlpha
```

The highlight is gated by `color.a` (premultiplied rule) and `maskAlpha` so transparent
or out-of-mask pixels never gain a bright halo.

### Tie-string from the close-button corner

A short dark segment runs from the top-right corner (1,1) inward to approximately
(0.86, 0.76), representing the balloon's knotted neck. It is rendered as an SDF
(signed-distance-field) line:

```glsl
strA = vec2(1.00, 1.00)   // corner anchor
strB = vec2(0.86, 0.76)   // inner end of visible string

along     = clamp(dot(uv - strA, normalize(strB - strA)), 0, length(strB - strA))
distToStr = length(uv - (strA + normalize(strB - strA) * along))
strAlpha  = inflateT * smoothstep(STRING_WIDTH*2.0, STRING_WIDTH*0.4, distToStr)
```

The string is tinted a dark brownish-tan (premultiplied RGBA ≈ `(0.14, 0.09, 0.02) *
strAlpha`) and composited over the balloon content using the standard premultiplied
over operator:

```glsl
color = strColor + color * (1.0 - strAlpha)
```

This ensures the string appears on top of whatever window content lies beneath it,
without double-counting alpha.

---

## Completion guarantee

Every pixel reaches `vec4(0.0)` by `uProgress = 1.0`. Two mechanisms enforce this:

1. **Circular mask** clips all pixels outside the balloon silhouette to zero during
   Phase 1; anything that was already outside the window is gone before Phase 2 starts.
2. **Phase 2 uniform fade**: `color *= (1.0 - floatT)`. At `uProgress = 1.0`,
   `floatT = 1.0`, so `(1.0 - floatT) = 0.0` and every channel is zeroed exactly.
   No pixel can survive: even pixels inside the mask are multiplied to zero by the
   phase-2 scale, satisfying the premultiplied rule (`vec4(0.0)` contributes nothing
   to the compositor blend).

---

## Tuning guide

| Parameter | Effect | Suggested range |
|-----------|--------|-----------------|
| `BARREL_STRENGTH` | How much the centre bulges; higher = fatter balloon | 0.20 – 0.60 |
| `CORNER_PULL` | UV distance corners curl inward at full inflation | 0.05 – 0.30 |
| `CORNER_RADIUS` | How far from each corner the curl is felt | 0.25 – 0.55 |
| `BALLOON_RADIUS_MIN` | Mask radius at inflateT = 0 (start of inflate) | 0.40 – 0.48 |
| `BALLOON_RADIUS_MAX` | Mask radius at inflateT = 1 (end of inflate) | 0.48 – 0.52 |
| `MASK_FEATHER` | Soft edge width on the circular mask | 0.010 – 0.050 |
| `HIGHLIGHT_STR` | Brightness of the specular spot | 0.05 – 0.35 |
| `STRING_WIDTH` | Half-width of the tie-string line (UV units) | 0.002 – 0.008 |
