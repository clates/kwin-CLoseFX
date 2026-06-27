# Tear in Half Shader — Vision & Implementation Notes

## The effect

The window is ripped horizontally through the middle like a sheet of paper. A ragged seam
cracks open along an irregular tear line near the vertical center, paper fiber fringe blooms
at the wound, then the two halves slide apart — the top half rising off screen, the bottom
half falling — both fading as the gap between them grows.

---

## Coordinate frame

KWin texcoord convention: `y = 0` at the bottom of the window, `y = 1` at the top.

```
(0.0, 1.0) top-left ────────────── (1.0, 1.0) top-right
                                                        
      TOP HALF  (y > tearY(x))  →  moves upward        
                                                        
- - - - - tearY(x) ≈ 0.5, ragged per column - - - - -  
                                                        
      BOTTOM HALF (y < tearY(x)) →  moves downward      
                                                        
(0.0, 0.0) bottom-left ────────── (1.0, 0.0) bottom-right
```

The tear line is defined per column by `tearY(x)`, which stays near `0.5` but varies
by a few percent of window height, giving it the organic raggedness of real torn paper.

---

## Phase structure

| Phase | `uProgress` range | What happens |
|-------|-------------------|--------------|
| Crack formation | 0.00 → 0.30 | A dark seam opens along `tearY`, then a bright paper-fiber fringe blooms around it |
| Separation & fade | 0.30 → 1.00 | The two halves slide apart; the gap fills with dangling white fibers; both halves fade to nothing |

---

## Tear geometry

### `tearY(x)` — the irregular tear line

Three octaves of smooth value noise are summed to produce the tear position at each column:

```
tearY(x) = 0.5
          + (noise(x *  5.0 + 0.00) - 0.5) * 0.050   // large-scale sway
          + (noise(x * 11.0 + 3.73) - 0.5) * 0.020   // medium detail
          + (noise(x * 23.0 + 7.11) - 0.5) * 0.008   // fine grain
```

The amplitudes taper by roughly 2.5× per octave, so the large-scale silhouette reads
clearly from a distance while fine grain prevents the edge from looking algorithmic.
The tear never strays more than ~±7.8% of window height from center.

### `fiberLen(x)` — per-column fringe length

A single high-frequency noise sample (`x * 55.0`) controls how far paper fibers extend
from the torn edge at each column. This is independent of `tearY` so fiber length and
tear position vary independently, producing a natural uneven fringe.

---

## Phase 1 — Crack formation (0.0 → 0.3)

Within this phase, `t = uProgress / 0.3` runs 0 → 1. The window is otherwise unchanged;
every pixel is sampled at its true position.

Two zones grow outward symmetrically from `tearY(x)`:

```
         ← fringeHalf = fl * t →
         ← crackHalf = fl * CRACK_SCALE * t →
         
 [fringe] [  dark crack  ] tearY [  dark crack  ] [fringe]
```

**Dark crack** (`d < crackHalf`): pixels are darkened toward black. The darkening is
strongest at the center seam (`d ≈ 0`) and fades out to the crack edge:
`fragColor = col * (1.0 - k * 0.75)` where `k = 1 - d/crackHalf`.

**Fringe** (`crackHalf ≤ d < fringeHalf`): a white highlight is added on top of the
original pixel. The brightness peaks at the crack edge and falls off toward the outer
fringe boundary. Because the output is premultiplied, `col + vec4(k * 0.65 * t)` adds
equal amounts to all four channels, brightening the pixel toward white without
introducing hue shift.

---

## Phase 2 — Separation and fade (0.3 → 1.0)

Within this phase, `t2 = (uProgress - 0.3) / 0.7` runs 0 → 1.

`sep = t2 * SEPARATION` is the current UV displacement each half has traveled from its
original position. `fade = t2` is a linear opacity multiplier (0 = fully opaque, 1 = gone).

Three screen regions are handled separately:

### Gap region (`bottomEdge < y < topEdge`)

`topEdge = tearY(x) + sep` is the current screen position of the top half's lower edge.
`bottomEdge = tearY(x) - sep` is the current screen position of the bottom half's upper edge.

The gap is initially zero-width and widens as `sep` grows. Inside it, white paper fibers
dangle from both torn edges. The fiber intensity at a point is:

```
intensity = max(
    1 - dTop    / fringeLen,   // contribution from fibers hanging down from top edge
    1 - dBottom / fringeLen    // contribution from fibers rising up from bottom edge
)
```

where `fringeLen = fl * (1 - fade * 0.5)` shortens the fibers by up to 50% as the halves
fade, so fibers look like they're drying up and dissolving along with the paper.

The gap pixel is output as a premultiplied white: `fragColor = vec4(alpha)` where
`alpha = intensity * (1 - fade)`.

### Top half (`y >= topEdge`)

The fragment at screen position `(x, y)` samples the texture at `(x, y - sep)` — the
location the content originally came from before it moved up. The sample is multiplied by
`(1 - fade)` to fade the half out as it slides away.

A subtle fringe highlight brightens the torn bottom edge of the top half (within `fl * 0.6`
UV units of `topEdge`). The same `col + vec4(k)` technique used in phase 1 adds a thin
white glow that recalls the exposed paper fibers without needing separate geometry.

### Bottom half (`y <= bottomEdge`)

Mirror image of the top half. The fragment at `(x, y)` samples at `(x, y + sep)` — shifted
upward by `sep` to recover the original content — then faded by `(1 - fade)`. The fringe
highlight runs along the top edge of the bottom half within `fl * 0.6` UV units of
`bottomEdge`.

---

## Completion guarantee

Every pixel reaches `vec4(0.0)` at `uProgress = 1.0`.

1. **Gap coverage**: at `t2 = 1.0`, `sep = SEPARATION = 0.5`. With `tearY ≈ 0.5`,
   `topEdge ≈ 1.0` and `bottomEdge ≈ 0.0`, so the gap occupies the entire window and
   there are no surviving top-half or bottom-half fragments.
2. **Fade**: `fade = t2 = 1.0`, so `col * (1 - fade) = vec4(0.0)` for both halves.
3. **Gap fibers**: `alpha = intensity * (1 - fade) = 0.0` at `fade = 1.0`.

Because the two mechanisms (separation and fade) both reach their terminus at the same time
and the gap swallows the full window, no pixel can survive past `uProgress = 1.0`.

---

## Visual details

- **Three-octave tear line**: the large-scale sway (octave 1) reads as the overall tear
  shape; medium and fine octaves add texture. Seeding each octave with a different offset
  (`0.00`, `3.73`, `7.11`) prevents the octaves from reinforcing each other into
  visually regular bumps.
- **Independent fiber length**: `fiberLen` uses a frequency (`x * 55.0`) much higher than
  the coarsest tear-line octave (`x * 5.0`), so fiber length and tear shape are
  decorrelated — just as in real torn paper.
- **Phase 1 → Phase 2 continuity**: at `uProgress = 0.3` (`t = 1.0`), the dark crack
  half-width is `fl * CRACK_SCALE` and the fringe half-width is `fl`. Phase 2 starts
  with `sep = 0`, so the gap is zero-width and the fringe at each edge is `fl`. The visual
  state is continuous across the boundary.
- **Premultiplied alpha throughout**: all erased pixels emit `vec4(0.0)` (not
  `vec4(rgb, 0.0)`), all fades multiply the full premultiplied sample, and the white fiber
  `vec4(alpha)` uses equal RGBA so no color fringing appears under the KWin compositor's
  `GL_ONE / GL_ONE_MINUS_SRC_ALPHA` blend mode.

---

## Tuning guide

| Parameter | Effect | Suggested range |
|-----------|--------|-----------------|
| `SEPARATION` | Total UV distance each half travels; 0.5 = half window height, enough to clear the screen at `tearY ≈ 0.5` | 0.4 – 0.6 |
| `FRINGE_BASE` | Minimum fiber length in UV units; prevents fibers from disappearing on columns that lose the noise lottery | 0.004 – 0.015 |
| `FRINGE_RAND` | Maximum random extra fiber length added per column; controls how spiky the fringe looks | 0.010 – 0.040 |
| `CRACK_SCALE` | Fraction of `fiberLen` used for the dark crack half-width in phase 1 (0.5 = crack is half the fringe width) | 0.3 – 0.7 |
| Phase 1 end (`0.3`) | Fraction of the total animation devoted to crack formation; lower = crack snaps open faster | 0.15 – 0.45 |
