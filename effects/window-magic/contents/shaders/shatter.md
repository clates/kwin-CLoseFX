# Glass Shatter Shader — Vision & Implementation Notes

## The effect

The window freezes over like a pane of glass — an icy frost sweeps in from the top-right
corner — then it shatters. The Voronoi crack lines have been building on screen during the
frost phase, so the break feels inevitable. Shards near the close button fly apart first;
each one spins and drops at its own rate, fading to nothing as it falls.

---

## Coordinate frame

KWin delivers `texcoord0` in standard OpenGL orientation:

```
(0,1) top-left ────────── (1,1) top-right   ← shatters first
                                    ↑
                                advCoord = 0
  y=0 at BOTTOM
                                    ↓
(0,0) bottom-left ──────── (1,0) bottom-right
                                    advCoord = 1
```

The diagonal sweep coordinate is:

```glsl
float advCoord = 1.0 - (uv.x + uv.y) * 0.5;
```

This maps `(1,1)` (top-right) → `advCoord = 0` and `(0,0)` (bottom-left) → `advCoord = 1`.
The frost front and the shatter cascade both travel along this diagonal axis.

---

## Phase structure

| Phase | `uProgress` range | `frostProgress` / `shatterProgress` | What happens |
|-------|-------------------|-------------------------------------|--------------|
| Frost sweep | 0.00 → 0.20 | `frostProgress` 0 → 1 | Icy overlay sweeps from top-right to bottom-left; Voronoi crack lines appear |
| Shatter cascade | 0.20 → 1.00 | `shatterProgress` 0 → 1 | Cells break away in sequence; each shard spins, falls, and fades |

The frost phase uses its own normalised clock:

```glsl
float frostProgress   = clamp(uProgress / 0.2, 0.0, 1.0);
float shatterProgress = clamp((uProgress - 0.2) / 0.8, 0.0, 1.0);
```

---

## Key techniques

### Voronoi decomposition (8×8 grid, 3×3 neighbourhood)

The UV square is divided into an 8×8 grid. Each cell has a randomised site centre
(`cellJitter`) drawn from `cellHash`, a dot-product hash of the integer cell coordinate.
The Voronoi function searches the 3×3 neighbourhood of adjacent cells to find the two
nearest sites, returning:

- `nearestCell` — the integer grid coordinate of the owning cell
- `cellCenterUV` — the site centre in UV space (used as the rotation pivot)
- `minDist` — grid-space distance to nearest site
- `secondDist` — grid-space distance to second-nearest site

Edge detection falls out naturally: where `secondDist ≈ minDist`, the pixel sits on a
Voronoi boundary. The per-UV-unit gap is:

```glsl
float edgeUV = (secondDist - minDist) / GRID;
bool  onEdge = edgeUV < 0.005;
```

### Per-cell properties derived from hashes

Each cell gets its own scalar hash `ch = cellHash(cellID)` and a second independent hash
`ch2 = hash11(ch * 37.7)`. These drive three per-cell properties that are constant for
all pixels inside that cell:

| Property | Derivation | Range |
|----------|-----------|-------|
| Shatter time | `distTR * 0.70 + ch2 * 0.10` | 0.00 – 0.90 |
| Spin direction | `ch > 0.5 ? +1 : −1` | ±1 |
| Spin speed | `0.5 + hash11(ch * 17.0) * 1.5` | 0.5 – 2.0 rotations |

`distTR` is the normalised distance from the cell's site centre to `(1,1)`:

```glsl
float distTR = length(cellCenterUV - vec2(1.0, 1.0)) / 1.414;
```

A cell at the top-right corner gets `shatterTime ≈ 0`; one at the bottom-left corner gets
`shatterTime ≈ 0.70–0.80`. The `ch2 * 0.10` jitter prevents adjacent cells from all
breaking at exactly the same moment.

### Inverse-transform texture sampling

When a shard is in motion, each fragment in the *current* screen position of the shard
must look up the *original* texture colour from before the shard moved. The forward motion
applied to every point of a shard is:

1. Rotate by `angle` around `cellCenterUV`
2. Translate down by `fallY` (toward `y = 0`, the screen bottom in KWin coordinates)

To render fragment `uv`, the shader applies the inverse in reverse order:

```glsl
// Step 1: undo the downward translation
vec2 shiftedUV = uv + vec2(0.0, fallY);

// Step 2: undo the rotation (rotate by -angle around the pivot)
vec2 fromCenter = shiftedUV - cellCenterUV;
float cosA = cos(-angle);
float sinA = sin(-angle);
vec2 sampleUV = cellCenterUV + vec2(
    fromCenter.x * cosA - fromCenter.y * sinA,
    fromCenter.x * sinA + fromCenter.y * cosA
);
```

If `sampleUV` lands outside `[0,1]×[0,1]` the shard has drifted off the window, and
the fragment is immediately erased with `vec4(0.0)`.

### Per-shard local time

Each cell runs its own normalised `localT` (0 → 1) that starts when `shatterProgress`
exceeds the cell's `shatterTime`:

```glsl
float localT = clamp(
    (shatterProgress - shatterTime) / (1.0 - shatterTime),
    0.0, 1.0);
```

`localT` reaches `1.0` exactly when `shatterProgress` reaches `1.0`, regardless of when
the shard broke. At `localT = 1.0` the shard is fully gone.

---

## Visual details

### Frost overlay

The icy tint is a cool blue-white, expressed in premultiplied form because the compositor
blends premultiplied:

```glsl
vec3 frostPM     = vec3(0.80, 0.90, 1.00) * alpha;   // body tint
vec3 frostEdgePM = vec3(0.95, 0.98, 1.00) * alpha;   // crack highlight
```

During Phase 1, tint strength increases the further a pixel is behind the frost front:

```glsl
float behind = clamp((frostProgress - advCoord) / 0.5, 0.0, 1.0);
float tint   = FROST_MIX * (0.70 + 0.30 * behind);   // 0.315 → 0.45
```

`FROST_MIX = 0.45` is the maximum tint weight; the window content remains visible
underneath throughout both phases.

### Crack pre-visualisation

Voronoi edges are highlighted in both phases, so the shard outlines appear during the frost
sweep and remain visible while cells wait to break. This makes the shattering feel
pre-figured — the glass was already cracked before it fell apart.

### Edge glinting during tumble

While a shard is in motion, `onEdge` pixels are blended toward the bright edge tint at
`0.40` weight. Because the shard is simultaneously rotating, the glint changes character as
the fragment turns — mimicking the way light catches a tumbling piece of broken glass.

---

## Completion guarantee

Every pixel reaches `vec4(0.0)` by `uProgress = 1.0`. Three layers enforce this:

1. **`shatterTime` ceiling**: `shatterTime` is clamped to `0.90`, so even the slowest
   cell begins moving at `shatterProgress = 0.90`.  Its `localT` therefore reaches `1.0`
   exactly when `shatterProgress = 1.0` (and `uProgress = 1.0`).

2. **`localT >= 1.0` guard**: when a shard's local clock finishes, the shader immediately
   outputs `vec4(0.0)` rather than attempting to sample a rotated/translated texture that
   may alias or exceed bounds.

3. **Out-of-bounds erase**: if the inverse-transform `sampleUV` falls outside
   `[0,1]×[0,1]`, the fragment is immediately erased.  Shards that fall or spin past the
   window edge disappear cleanly rather than clamping to border texels.

---

## Tuning guide

| Parameter | Effect | Suggested range |
|-----------|--------|-----------------|
| `GRID` | Number of cells per axis — larger = finer, more numerous shards | 6 – 16 |
| `FROST_MIX` | How strongly the icy tint overrides window content | 0.25 – 0.60 |
| `shatterTime` distance weight (`0.70`) | Sharpness of top-right-first cascade; raise to make the break more directional | 0.50 – 0.90 |
| `shatterTime` jitter weight (`0.10`) | Per-cell randomness on break time; raise to desynchronise neighbours | 0.05 – 0.20 |
| `spinSpeed` range (`0.5 + rand * 1.5`) | Min/max full rotations during fall; raise for more violent tumble | 0.3 – 3.0 |
| `fallY` maximum (`localT * 0.5`) | How far (in UV units) shards drop before vanishing | 0.2 – 0.8 |
| Phase 1 duration (`0.2` of `uProgress`) | Length of frost sweep relative to total animation | 0.10 – 0.35 |
| `edgeUV` threshold (`0.005`) | Width of the glinting crack lines | 0.002 – 0.012 |
| Edge glint blend (`0.55` / `0.40`) | Intensity of crack highlight in freeze / tumble phases | 0.20 – 0.70 |
