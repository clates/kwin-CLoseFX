# Eraser Shader — Vision & Implementation Notes

## The effect

A diagonal eraser sweeping from the top-right corner (where the window's close button lives)
toward the bottom-left. Many narrow strokes sweep quickly in alternating directions, giving
the feeling of someone rapidly scrubbing a surface clean with short, energetic strokes.

---

## Coordinate frame

The shader uses a 45° diagonal coordinate system:

- **`adv`** (advance): 0.0 at the top-right corner → 1.0 at the bottom-left corner.
  This controls the ORDER in which strokes fire — earlier strokes start near the close button.
- **`pos`** (position along stroke): 0.0 at the top-left corner → 1.0 at the bottom-right corner.
  This is the direction each individual stroke sweeps through its band.

```
(0,0) top-left ——→ pos ——→ (1,0) top-right
   ↑                          ↑
  adv=0.5                   adv=0.0   ← strokes start here (close button)
   ↓                          ↓
(0,1) bottom-left ←— adv ←— (1,1) bottom-right
   adv=1.0
```

---

## Stroke cascade

`N_STROKES` (default 16) diagonal bands are erased in sequence, starting from `adv=0`
(top-right) and advancing toward `adv=1` (bottom-left).

Each stroke:
1. **Owns an advance band** — a thin diagonal slice of the window in the `adv` direction.
   `BAND_OVERLAP` ensures adjacent bands overlap so no pixel slips through.
2. **Sweeps along `pos`** — the stroke's erasure front moves from one end to the other
   within its time slot. Even-numbered strokes go left→right (`pos` 0→1); odd strokes
   go right→left (`pos` 1→0), creating the natural back-and-forth rhythm.
3. **Completes in `STROKE_SPEED` fraction of its time slot** — the remaining fraction
   is a brief pause before the next stroke begins. Shorter gaps make it feel more fluid;
   longer gaps emphasise the individual stroke rhythm.

---

## Phase structure

| Phase | `uProgress` range | What happens |
|-------|-------------------|--------------|
| Cascade | 0.00 → 0.97 | N_STROKES bands fired in sequence, each sweeping pos 0→1 or 1→0 |
| Hard clear | 0.97 → 1.00 | Any remaining alpha driven to zero (imperceptible at normal speed) |

There is no separate "cleanup phase" — the coverage guarantee makes it unnecessary.

---

## Completion guarantee

Every pixel reaches `alpha = 0` before `uProgress = 1.0`. Enforced by:

1. **Band sizing**: each band's `adv` range is `[s/N, (s+1)/N]`, and `BAND_OVERLAP` is added
   to both edges. The union of all bands covers `[0, 1]` completely with overlap to spare.
2. **Full-width sweeps**: each stroke sweeps `pos` all the way from 0 to 1 (or 1 to 0).
   Every pixel in the band is reached when sweep reaches 1.0.
3. **Hard floor**: `smoothstep(HARD_CLEAR, 1.0, uProgress)` drives remaining alpha to zero
   in the final 3% of the animation. Silent failsafe.

---

## Felt texture

The leading edge of each sweep has organic roughness via `feltNoise(adv, s)`:
- Noise varies along the `adv` direction (perpendicular to the stroke)
- This makes the diagonal edge look like an uneven felt pad, not a laser-straight line
- `FELT_AMP` controls roughness (should stay below `BAND_OVERLAP` to preserve coverage)

---

## Chalk-dust haze

Pixels just ahead of the active sweep front are blended slightly toward white,
simulating chalk dust being pushed ahead of the eraser. Controlled by `HAZE_WIDTH`
(how far ahead the glow reaches, in `pos` units) and `HAZE_AMOUNT` (white blend intensity).
Set both to 0 to disable.

---

## Tuning guide

| Parameter | Effect | Range |
|-----------|--------|-------|
| `N_STROKES` | More strokes = finer, faster individual sweeps | 8–24 |
| `STROKE_SPEED` | Lower = more gap between strokes (choppy); higher = fluid | 0.6–1.0 |
| `BAND_OVERLAP` | Must exceed `FELT_AMP` to guarantee coverage | 0.01–0.04 |
| `FELT_FREQ` | Higher = finer noise texture on leading edge | 10–40 |
| `FELT_AMP` | Higher = rougher edge (stay below `BAND_OVERLAP`) | 0.0–0.025 |
| `HAZE_WIDTH` | Width of glow ahead of the stroke | 0.0–0.15 |
| `HAZE_AMOUNT` | Brightness of the chalk-dust glow | 0.0–0.4 |
| `RESIDUE` | Ghost alpha left after erasing | 0.0–0.08 |
