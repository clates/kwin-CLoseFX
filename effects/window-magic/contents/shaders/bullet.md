# Bullet Shoot-Out Shader — Vision & Implementation Notes

## The effect

Twenty-five bullet holes are punched into the window in rapid succession. The holes appear
in a choreographed order — corners first, then edge midpoints, then the center, then
remaining edge positions, and finally interior fill holes — so that the early, large-radius
holes eat up the perimeter while later holes clean up the interior. Each hole opens from a
point and grows linearly over time. A dark scorch ring clings to the outside of every hole,
simulating the burn and crumple of material around an entry wound.

---

## Coordinate frame

The shader operates directly in `texcoord0` space with no remapping:

```
(0,1) top-left          (1,1) top-right
  |                          |
  |   corners spawn here ────┤  ← (0.09,0.91) and (0.91,0.92)
  |   and here ──────────────┘
  |
  |   corners spawn here ────┐  ← (0.08,0.08) and (0.92,0.07)
  |                          |
(0,0) bottom-left       (1,0) bottom-right
```

`y=0` is at the **bottom** (OpenGL / KWin convention). All hole coordinates in `hx[]`/`hy[]`
are expressed in this space. Corners are placed ~0.08–0.09 units from each edge to keep
the hole centers inside the window while still covering the very corners as the radius grows.

---

## Phase structure

| Phase | `uProgress` range | What happens |
|-------|-------------------|--------------|
| Corner punch | 0.00 → 0.12 | Four corner holes spawn ~40ms apart; all grow immediately |
| Edge cascade | 0.17 → 0.60 | Eight edge holes spawn (midpoints first, then cardinal positions); all active holes continue growing |
| Interior fill | 0.62 → 0.82 | Eight interior holes spawn (quadrant centers, then cross positions); 17 holes already growing |
| Full growth | 0.82 → 1.00 | No new holes; all 25 holes grow until coverage is complete |

The last hole spawns at `uProgress = 0.82`, leaving 18% of the animation for final growth.

---

## Key techniques

### Deterministic spawn times

Each hole has a fixed `ht[i]` value — the `uProgress` at which it first appears. The main
loop skips any hole whose `ht[i]` has not yet been reached:

```glsl
if (uProgress <= ht[i]) continue;
```

This creates the staccato "rapid fire" feel without any randomness.

### Linear radius growth

Once spawned, a hole's radius grows linearly:

```glsl
float radius = (uProgress - ht[i]) * GROW_SPEED;
```

`GROW_SPEED = 0.42` means the very first corner hole reaches radius 0.42 by `uProgress = 1.0`
(large enough to engulf roughly 0.55 of the unit-square area on its own). Later holes spawn
with less time remaining and therefore reach smaller final radii — the interior cross holes
top out at ~0.075–0.113.

### Signed distance field

For each active hole, the shader computes the signed distance from the current pixel to the
hole boundary:

```glsl
float d    = length(uv - vec2(hx[i], hy[i]));
float edge = d - radius;   // negative = inside hole, positive = outside
```

`erased` is set true if `edge <= 0.0` for any hole. `minEdge` accumulates the
smallest positive `edge` across all holes — that is, the distance to the nearest hole rim
from outside, which drives the scorch ring.

### Ordering strategy for guaranteed coverage

The hole positions are not random. They follow a deliberate spatial strategy:

1. **Four corners** (indices 0–3, spawn 0.00–0.12): placed at `(~0.08, ~0.08)` etc. These
   get the most growth time and reach the largest final radii (~0.42). They consume the
   four corner regions that no edge or interior hole can efficiently reach.
2. **Four edge midpoints** (indices 4–7, spawn 0.17–0.32): bottom, top, left, right edges.
   Cover the cardinal perimeter strips.
3. **Center** (index 8, spawn 0.37): final radius ~0.265, clearing the central region.
4. **Remaining edge positions** (indices 9–16, spawn 0.40–0.60): fill the gaps between
   corner holes and edge midpoints.
5. **Interior quadrant centers** (indices 17–20, spawn 0.62–0.70): placed at `(0.30, 0.30)`,
   `(0.70, 0.30)`, `(0.30, 0.70)`, `(0.70, 0.70)`.
6. **Interior cross** (indices 21–24, spawn 0.73–0.82): placed at `(0.50, 0.30)`,
   `(0.50, 0.70)`, `(0.30, 0.50)`, `(0.70, 0.50)`.

---

## Visual details

### Scorch ring

Pixels not yet inside any hole but within `SCORCH_WIDTH` of the nearest hole edge receive
a darkening effect:

```glsl
float t = minEdge / SCORCH_WIDTH;          // 0.0 at hole edge → 1.0 at outer boundary
fragColor = color * (0.08 + 0.92 * t * t); // quadratic ramp, darkest at rim
```

At the hole edge (`t=0`): colour is scaled to 8% brightness — nearly black, like scorched
material. At the outer scorch boundary (`t=1`): colour is unmodified (seamless join with the
undamaged window). The quadratic ramp concentrates the darkening near the rim, producing a
thin sharp burn ring rather than a broad gradient smear.

Because `minEdge` is the global minimum across all holes, pixels sitting between two
adjacent holes correctly adopt the scorch colour from whichever hole is closer.

---

## Completion guarantee

Coverage relies entirely on hole placement and growth time, with **no hard-clear failsafe**.
The approach depends on two geometric properties:

1. **Early holes grow large**: the four corner holes spawn at `uProgress = 0.00–0.12` and
   each reaches radius ≥ 0.37 by the end. The union of four circles of that size, placed at
   the corners of the unit square, covers a large fraction of the perimeter area.

2. **Interior holes overlap by design**: the center hole (radius ~0.265) and the eight
   interior fill holes are positioned so that every interior pixel lies within the final
   radius of at least one hole. The tightest gaps are in the mid-interior; those are covered
   by the quadrant-center holes (radius ~0.126–0.160) and the cross holes (radius ~0.076–0.113).

If you reduce `GROW_SPEED` significantly or move holes without re-auditing coverage, gaps
may appear at `uProgress = 1.0`. There is no safety net.

---

## Tuning guide

| Parameter | Effect | Suggested range |
|-----------|--------|-----------------|
| `N_HOLES` | Total number of holes; also the array sizes — changing this requires updating all three arrays and the loop bound | Fixed at 25; redesign arrays to change |
| `GROW_SPEED` | Radius gained per `uProgress` unit. Higher = holes grow faster and the effect feels more violent. Below ~0.38 risks uncovered pixels at `uProgress=1.0`. | 0.38–0.60 |
| `SCORCH_WIDTH` | Radial width of the dark burn ring outside each hole, in `texcoord0` units. Wider rings look heavier and more dramatic; narrow rings look crisp and fresh. | 0.008–0.030 |
| `ht[]` spawn times | Stagger between holes controls pacing. Compress the array toward 0 for a rapid burst; spread it out for a slow deliberate sequence. Last spawn must leave enough growth time for adequate coverage. | Last spawn ≤ 0.85 |
| `hx[]` / `hy[]` positions | Repositioning holes changes which areas clear first. Corners must stay near the edges (~0.05–0.12 from each side). Interior holes must maintain mutual overlap given the chosen `GROW_SPEED`. | Design-time; verify coverage |
