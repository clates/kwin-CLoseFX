# KWin Custom Window Effects

## What this project is

Building custom KWin window close/open animations for KDE Plasma on Wayland.
System: CachyOS, KDE Plasma 6.7.1, KWin 6.7.1, Wayland session.

All three animation styles are consolidated into a single effect package: `effects/window-magic`.
The effect exposes a config UI (wrench button in Desktop Effects) to choose the style and duration.

### Effects included in window-magic

- **Melt Away** — window drips downward in wavy columns (AnimationStyle = 0)
- **Eraser** — a horizontal band sweeps left-to-right with a rough, organic edge (AnimationStyle = 1)
- **Flush (Spiral)** — a spiral wipe from center outward (AnimationStyle = 2)

### Configuration

The combined effect uses `Effect-window-magic` as its kwinrc group.
- `effect.readConfig("AnimationStyle", 0)` → 0 = Melt Away, 1 = Eraser, 2 = Spiral
- `effect.readConfig("Duration", 800)` → animation duration in milliseconds

The config wrench appears in Desktop Effects because `metadata.json` includes
`"X-KDE-ConfigModule": "kcm_kwin4_genericscripted"` and the package provides
`contents/config/main.xml` (KConfigXT schema) and `contents/ui/config.ui` (Qt Designer UI).
Widget names in config.ui are prefixed with `kcfg_` for KConfigXT auto-binding.

---

## Background: How KWin effects work

### Two APIs — pick one

**1. C++ built-in effects** (full power, requires compiling)
- Can do quad/vertex subdivision — this is how "Fall Apart" slices the window into tiles
- Fall Apart source: https://invent.kde.org/plasma/kwin/-/tree/v6.7.1/src/plugins/fallapart
- Not scriptable; you'd fork KWin or submit upstream
- Not worth it for experimentation

**2. Scripted JS effects** (scriptable, installable from KDE Store)
- Supports: opacity, position, scale, rotation, brightness, saturation animations
- Supports: custom GLSL fragment shaders via `addFragmentShader()` — this is the right path
- Shader receives `animationProgress` (0.0→1.0) as a uniform automatically
- Shader support MR: https://invent.kde.org/plasma/kwin/-/merge_requests/2227

Fragment shaders let you do per-pixel effects on the window texture — melt, dissolve, wipe, erode, etc.
What you CANNOT do from scripts: move individual quads/tiles (that needs C++).

---

## Package structure

```
my-effect/
├── metadata.json
└── contents/
    ├── code/
    │   └── main.js
    ├── config/
    │   └── main.xml            # KConfigXT schema (optional, needed for config UI)
    ├── ui/
    │   └── config.ui           # Qt Designer UI (optional, shows wrench in Desktop Effects)
    └── shaders/
        ├── myeffect.frag       # GLSL 1.10 (compatibility profile)
        └── myeffect_core.frag  # GLSL 1.40 (core profile, used on most systems)
```

KWin picks the `_core` variant on modern OpenGL. Always provide both.

For the config wrench to appear: `metadata.json` must have
`"X-KDE-ConfigModule": "kcm_kwin4_genericscripted"` inside the KPlugin block,
the package must include `config/main.xml` and `ui/config.ui`, and widget names
in config.ui must be prefixed with `kcfg_` for KConfigXT auto-binding.
Use `QComboBox` (not `KComboBox`) in .ui files for KF6 compatibility.

---

## metadata.json format (KWin 6)

```json
{
    "KPlugin": {
        "Name": "My Effect",
        "Description": "What it does",
        "Category": "Appearance",
        "License": "GPL-2.0-or-later",
        "EnabledByDefault": false,
        "Id": "my-effect",
        "Version": "0.1"
    },
    "X-Plasma-MainScript": "code/main.js"
}
```

---

## main.js structure

```javascript
"use strict";

var myEffect = {
    duration: animationTime(800),

    init: function() {
        effects.windowClosed.connect(this.onWindowClosed.bind(this));
    },

    onWindowClosed: function(window) {
        if (!window.managed) return;
        animate({
            window: window,
            duration: myEffect.duration,
            animations: [{
                type: Effect.Shader,
                fragmentShader: myEffect.shaderId,
            }]
        });
    }
};

myEffect.shaderId = effect.addFragmentShader(Effect.MapTexture, "myeffect"); // NOT Effect.ShaderTrait.MapTexture — ShaderTrait is NOT a nested object
myEffect.init();
```

**Critical**: use `Effect.ShaderUniform` (not `Effect.Shader`) and animate the uniform
explicitly with `from`/`to`. `Effect.Shader` loads without error but the uniform stays
frozen at 0.0 the entire animation (window appears static then snaps closed).

```javascript
animations: [{
    type: Effect.ShaderUniform,
    fragmentShader: myEffect.shaderId,
    uniform: "animationProgress",
    from: 0.0,
    to: 1.0,
}]
```

Source: https://github.com/Schneegans/Burn-My-Windows (kwin/main.js.in)

Key signals available:
- `effects.windowClosed` — window is being closed
- `effects.windowAdded` — window opened
- `effects.windowMinimized` / `effects.windowUnminimized`

Key guards to add at the top of `onWindowClosed`:
```javascript
if (!window.managed) return;           // skip unmanaged (menus, tooltips)
if (window.dock) return;               // skip panels
if (!effects.animationsSupported) return;
```

---

## Shader API (confirmed working, KWin 6.7.1)

Source: https://develop.kde.org/docs/plasma/kwin/api/
Shader support MR: https://invent.kde.org/plasma/kwin/-/merge_requests/2227

**ShaderTrait constants** live directly on `Effect` — NOT nested under `Effect.ShaderTrait`:

| Constant | Purpose |
|----------|---------|
| `Effect.MapTexture` | Sample the window texture — use this for wipe/dissolve shaders |
| `Effect.UniformColor` | Solid color |
| `Effect.Modulate` | Multiply by color |
| `Effect.AdjustSaturation` | Saturation control |

**Critical pitfall**: `Effect.ShaderTrait.MapTexture` throws `Cannot read property 'MapTexture' of undefined`
and causes a silent load failure. Always use `Effect.MapTexture`.

**setUniform** — update a shader uniform at runtime:
```javascript
effect.setUniform(shaderId, "myParam", 0.5);               // float
effect.setUniform(shaderId, "myColor", [1.0, 0.0, 0.0, 1.0]); // vec4 as array
```

---

## Shader uniforms (auto-provided by KWin)

```glsl
uniform sampler2D sampler;       // the window texture (PREMULTIPLIED alpha — see below)
uniform float animationProgress; // 0.0 (start) → 1.0 (end)
```

You may also have access to:
```glsl
uniform vec2 textureSize;        // size of texture in pixels
uniform vec4 modulation;         // color modulation (premultiplied alpha)
```

Verify available uniforms by checking KWin source:
https://invent.kde.org/plasma/kwin/-/blob/master/src/libkwineffects/kwinanimationeffect.cpp

---

## CRITICAL: Premultiplied alpha — window texture and compositor blending

**KWin's compositor uses premultiplied alpha blending** (`GL_ONE, GL_ONE_MINUS_SRC_ALPHA`).
The window texture provided via `sampler` is also **premultiplied** — `color.rgb` already
has alpha baked in (`rgb_stored = rgb_linear * alpha`).

### What this means for shaders

**Passing through unchanged** — just output `color` as-is:
```glsl
fragColor = color;  // correct: premultiplied RGBA passed through unchanged
```

**Erasing a pixel completely** — zero ALL four channels, not just alpha:
```glsl
// WRONG — leaves premultiplied RGB bleeding into the composite even with alpha=0:
fragColor = vec4(color.rgb, 0.0);

// CORRECT — all zeros means no contribution to the blend:
fragColor = vec4(0.0);
```

**Why vec4(color.rgb, 0.0) is wrong**: with premultiplied blending the formula is
`output = src.rgb + dst.rgb * (1 - src.a)`. When `src.a = 0` but `src.rgb` is non-zero,
`src.rgb` still adds directly to the output — visible as a faint "ghost" of the window
lingering after the animation should have finished.

**Fading/dissolving** — scale all four channels together:
```glsl
fragColor = color * (1.0 - animationProgress);  // correct fade
// NOT: vec4(color.rgb, color.a * (1.0 - animationProgress))  // leaves RGB unscaled
```

**Working in straight alpha** (e.g. if you need to do colour math) — un-premultiply on
read, re-premultiply on write. This is what Burn My Windows does:
```glsl
// Read
vec4 c = texture(sampler, texcoord0);
if (c.a > 0.0) c.rgb /= c.a;   // un-premultiply → straight alpha

// ... manipulate c in straight-alpha space ...

// Write
fragColor = vec4(c.rgb * c.a, c.a);  // re-premultiply before output
```

### Texture coordinate convention

`texcoord0.y = 0` is at the **bottom** of the window (standard OpenGL). If your shader
uses y to compute geometry (e.g. a wipe direction), remember:
- top-right corner = `(1.0, 1.0)`
- bottom-left corner = `(0.0, 0.0)`

The test harness vertex shader has `y=0` at the **top** (canvas convention), so if you
flip y in geometric calculations (`float y = 1.0 - texcoord0.y;`), `adaptKWinCompat()`
in `shader-lab/test-harness.html` must apply the same flip so previews match KWin.

---

## Fragment shader template (core profile)

Only ship `_core.frag` (GLSL 1.40). KWin always loads the `_core` variant on modern
OpenGL (every system running KDE Plasma 6). The compat `.frag` (GLSL 1.10) is a fallback
for OpenGL 2.x hardware that doesn't exist in practice — don't bother maintaining it.

`_core.frag` (GLSL 1.40):
```glsl
#version 140

uniform sampler2D sampler;       // premultiplied RGBA window texture
uniform float uProgress;         // 0.0 → 1.0  (use Effect.ShaderUniform in main.js)

in  vec2 texcoord0;              // y=0 at bottom (OpenGL convention)
out vec4 fragColor;

void main() {
    vec4 color = texture(sampler, texcoord0);

    // Example: hard wipe — erase left half, keep right half
    bool erased = texcoord0.x < uProgress;
    fragColor = erased ? vec4(0.0) : color;  // vec4(0.0) zeroes all channels
}
```

---

## Install / uninstall / reload

```bash
# Install an effect
kpackagetool6 --install ./my-effect --type kwin/effect

# Uninstall
kpackagetool6 --remove my-effect --type kwin/effect

# Or just copy manually (no install tool needed)
cp -r ./my-effect ~/.local/share/kwin/effects/

# Enable it (then toggle in System Settings > Desktop Effects > Appearance)
kwriteconfig6 --file kwinrc --group Plugins --key my-effectEnabled true
qdbus6 org.kde.KWin /KWin reconfigure

# Reload after editing code/shaders (copy first, then reload — skips metadata re-scan)
# Only use this when metadata.json has NOT changed
# NOTE: D-Bus object is /Effects, NOT /KWin — /KWin does not expose these methods
cp -r ./my-effect ~/.local/share/kwin/effects/
qdbus6 org.kde.KWin /Effects org.kde.kwin.Effects.unloadEffect my-effect
qdbus6 org.kde.KWin /Effects org.kde.kwin.Effects.loadEffect my-effect

# If metadata.json changed, use install.sh instead (copies + full reconfigure)

# Check KWin logs for shader/script errors
journalctl --user -u plasma-kwin_wayland -f
# or
KWIN_LOGGING=true kwin_wayland --replace 2>&1 | grep -i "effect\|shader\|error"
```

---

## Debugging tips

- Shader compile errors appear in `journalctl --user -f` when the effect loads
- JS errors appear there too — KWin logs uncaught exceptions
- If an effect crashes KWin, it's auto-disabled; re-enable in System Settings
- Test on a throwaway window (e.g., `xterm` or `kdialog`) before windows you care about
- `animationProgress` goes 0.0 → 1.0 over `duration` ms; at 1.0 the window is removed

---

## Effect ideas and shader approaches

### Melt Away
Window "drips" downward. Each column melts at a slightly different rate (wavy).
- Use `sin(texCoord.x * freq)` to vary melt per column
- Pixels below the melt threshold become transparent
- Pixels above stretch downward

### Eraser
A horizontal or diagonal band sweeps across, erasing the window.
- Simple: `if (texCoord.x < animationProgress) discard;`
- Fancier: add noise at the edge for an organic erase feel

### Flush / Spiral
A spiral or circular wipe from the center outward (or inward).
- Convert to polar coords: `atan(uv.y - 0.5, uv.x - 0.5)` for angle
- `length(uv - 0.5)` for radius
- Combine angle + radius for a spiral: `angle + radius * turns`

---

## Reference links

- Fall Apart source: https://invent.kde.org/plasma/kwin/-/tree/v6.7.1/src/plugins/fallapart
- KWin effects developer docs: https://develop.kde.org/docs/plasma/kwineffect/
- JS scripted effects API: https://techbase.kde.org/Development/Tutorials/KWin/Effects/JS_API
- KWin scripting API: https://develop.kde.org/docs/plasma/kwin/api/
- Shader support MR (!2227): https://invent.kde.org/plasma/kwin/-/merge_requests/2227
- KDE Store (KWin effects): https://store.kde.org/browse?cat=209&ord=latest
- KWin repo: https://invent.kde.org/plasma/kwin
