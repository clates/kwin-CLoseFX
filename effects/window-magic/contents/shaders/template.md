# [Effect Name] Shader — Vision & Implementation Notes

## Overview

[1–3 sentences: what does the user see, and what is the real-world metaphor?
Describe the feel and direction of the animation — is it energetic, slow and dramatic,
mechanical, organic? Note which corner or edge the effect originates from, if relevant.]

---

## Coordinate system

[How `texcoord0` is mapped to the effect's working frame.
KWin convention: `(0,0)` = bottom-left, `(1,1)` = top-right, `y=0` at bottom.
Describe any derived axes — e.g., diagonal advance/position axes, polar radius/angle,
or a simple left→right sweep. Include an ASCII diagram if the geometry is non-trivial.]

```
(0,1) top-left ————————————— (1,1) top-right
  |                                   |
  |                                   |
(0,0) bottom-left ——————————— (1,0) bottom-right
```

---

## Phase structure

[If the animation has distinct phases, list them. If it's a single continuous motion,
write "Single phase" and give a one-line description.]

| Phase | `uProgress` range | What happens |
|-------|-------------------|--------------|
| ...   | 0.00 → ...        | ...          |
| ...   | ... → 1.00        | ...          |

---

## Key techniques

[The core algorithms that drive the effect. One paragraph or subsection per distinct
technique. Examples: noise-based boundary, Voronoi cells, SDF corner bites, growing
circle mask, polar coordinate spiral, bucket-based cascade, barrel distortion.]

---

## Visual details

[Secondary decoration layered on top of the core erase — scorch rings, paper fibers,
frost overlay, ash drift, cylinder shading, specular highlights, shadows, color tints.
Omit this section entirely if the effect has no decoration beyond the core erase.]

---

## Completion guarantee

[How does every pixel reach its terminal state (`fragColor = vec4(0.0)` or fully faded)
by `uProgress = 1.0`? Address: what covers corners and edges, whether a hard-clear
fallback is used, and whether fading vs. hard erasure is sufficient for the end state.]

---

## Tuning guide

| Parameter | Effect | Suggested range |
|-----------|--------|-----------------|
| ...       | ...    | ...             |
