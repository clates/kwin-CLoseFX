# Window Close Effect Ideas

---

## 1. Melt Away *(implemented)*
Window drips downward in wavy columns, pooling at the bottom of the screen.

---

## 2. Bullet Shoot-Out
Small circles ("bullet holes") are punched into the window in rapid succession until the
entire surface is covered. 3–4 predefined deterministic hole-placement sequences; one is
chosen at random each time the window closes. Each sequence should feel like a distinct
"spray pattern" — burst from center, spiral outward, grid sweep, random scatter, etc.

**Shader approach:** circles are pure geometry — `length(uv - center) < radius` — so this
is fully doable in a fragment shader. Pre-bake the sequences as const arrays of (x, y,
time) tuples; at each `uProgress` step render all holes whose time has passed.

---

## 3. Chomping Corners *(Jurassic Park / dinosaur theme)*
Bite marks appear simultaneously at all four corners and chomp inward until the window is
consumed. The bite shapes should look organic — irregular semicircles with tooth
silhouettes, not clean circles.

**Shader approach:** SDF (signed-distance-field) union of tooth-shaped primitives anchored
to each corner, growing over time. The "jaw closing" motion can be a simple scale on the
SDF radius driven by `uProgress`.

---

## 4. Carpet Roll-Up *(ambitious)*
The window is erased right-to-left. As the erase front advances, the last ~2N pixels of
already-erased content are replayed in a compressed strip — visually suggesting the carpet
curling over the roll's radius. The rolled portion shows a squished/perspective-foreshortened
copy of the content that just disappeared.

**Shader approach:** two regions —
- Left of front: transparent (rolled away).
- The roll itself (~N px wide): sample `texture` at `x + offset` with a nonlinear remap
  (simulating wrap-around a cylinder) and modulate brightness to fake the curve.
- Right of front: normal window content.

This is the most technically complex here. Needs careful UV remapping and possibly a fake
lighting pass to sell the cylindrical surface. Worth a dedicated planning session.

---

## 5. Match Burn
Click X → a match strikes at the close button (top-right). Flame ignites and spreads
across the entire window quickly. Key distinction from BMW Fire: this one **leaves ash**.
Once the flame passes, the window becomes a darkened, crumbling ash texture. Then the ash
layer breaks apart and drifts downward off screen.

**Two-phase shader:**
1. *Burn front* — flame sweeps from top-right, consuming the window (similar to BMW fire
   but initiated from a point, not the top edge).
2. *Ash fall* — the burned region transitions to a grayscale/dark texture that fragments
   (noise-based disintegration) and drifts downward with gravity-like offset.

---

## 6. Crumple into Paper Ball
The window crinkles and crumples as if it were a sheet of paper being balled up, then the
resulting ball is thrown off-screen (or bounces along the desktop before exiting).

**Two-phase approach:**
- *Crumple* — displace UVs with increasing high-frequency noise; darken crease lines;
  shrink overall scale toward center. Sell the 3D paper feel with fake shadow/highlight
  along wrinkle ridges.
- *Throw* — translate the crumpled ball off-screen with an arc (parabolic position
  curve), optionally with a spin (rotation uniform).

The crumple phase is very doable in a fragment shader (UV distortion + darkening).
The throw/bounce may need JS-side position animation layered on top of the shader.

---

## 7. Black Hole *(space theme)*
Click X → a singularity opens at the center of the window. Spacetime distorts; the window
texture warps inward (gravitational lensing). The corners stretch and spiral into the
center until nothing remains.

**Shader approach:** polar coordinate warp — offset each pixel's sample UV toward the
center by an amount that grows with `uProgress` and falls off with distance (inverse-
square-ish). Add a slight rotational component so pixels spiral rather than collapse
straight in. Erase pixels that cross the Schwarzschild radius (distance < threshold).

---

## 8. Tear in Half
The window splits as if torn along a roughly horizontal (or diagonal) line — ragged,
paper-like edge, not a clean cut. The two halves then fall away from each other under
gravity.

**Shader approach:**
- Define a tear line with low-frequency noise (jagged but consistent within a close).
- Above the line: translate upward + slight rotation.
- Below the line: translate downward + slight rotation.
- Add a paper-fiber fringe along the tear edge (noise-based alpha falloff at the boundary).

The falling motion may need JS-side translation animation.

---

## 9. Glass Shatter *(stained glass)*
Click X → a glassy overlay sweeps quickly from top-right to bottom-left (like a frost
forming). Then the whole window shatters — breaks into irregular polygonal shards that
spin and fall.

**Two-phase shader:**
1. *Frost sweep* — iridescent/reflective overlay advancing diagonally (fast, ~20% of
   duration).
2. *Shatter fall* — Voronoi cell decomposition; each cell (shard) gets its own fall
   velocity, rotation, and fade. Cells near the top-right origin shatter first.

The Voronoi + per-cell transform is the hard part. Can be approximated by hashing cell
IDs to per-shard offset/rotation/timing uniforms. This one needs planning.

---

## 10. Balloon Float *(string attached to the X)*
Click X → the three corners that weren't clicked begin to lift and curl inward as if the
window is filling with air. The whole window then rotates slightly (tilting toward the
clicked corner) and floats upward off-screen, as if a handle-string was attached to the
X button.

**Shader approach:**
- *Inflate* — UV distortion pushing corners inward/upward; slight bulge in the center
  (barrel distortion that grows over time).
- *Float* — JS-side translation upward + gentle rotation, combined with the shader's
  inflate distortion continuing as it moves.

The corner-curl is the interesting part — model each corner as a triangle folding inward
with a nonlinear UV remap.

---

## Complexity tiers

| Effect | Shader complexity | JS complexity | Notes |
|--------|------------------|---------------|-------|
| Bullet Shoot-Out | Medium | Low | Pre-baked sequences; pure geometry |
| Chomping Corners | Medium | Low | SDF teeth; 4-corner symmetry |
| Glass Shatter | High | Low | Voronoi shards need planning |
| Black Hole | Medium | Low | Polar warp; well-understood technique |
| Tear in Half | Medium | Medium | Shader tear + JS fall motion |
| Match Burn + Ash | High | Low | Two-phase; ash disintegration novel |
| Balloon Float | Medium | Medium | Inflate distortion + JS float |
| Carpet Roll-Up | High | Low | UV cylinder remap; most novel technically |
| Crumple + Throw | High | Medium | UV crumple + JS arc throw |
