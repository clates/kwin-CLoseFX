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

myEffect.shaderId = effect.addFragmentShader(Effect.ShaderTrait.MapTexture, "myeffect");
myEffect.init();
```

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

## Shader uniforms (auto-provided by KWin)

```glsl
uniform sampler2D sampler;       // the window texture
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

## Fragment shader template (core profile, .frag + _core.frag)

`_core.frag` (GLSL 1.40):
```glsl
#version 140

uniform sampler2D sampler;
uniform float animationProgress;

in vec2 texCoord;
out vec4 fragColor;

void main() {
    vec4 color = texture(sampler, texCoord);
    // manipulate color based on animationProgress and texCoord
    fragColor = color;
}
```

`.frag` (GLSL 1.10, compatibility):
```glsl
uniform sampler2D sampler;
uniform float animationProgress;

varying vec2 texCoord;

void main() {
    vec4 color = texture2D(sampler, texCoord);
    // same logic
    gl_FragColor = color;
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
cp -r ./my-effect ~/.local/share/kwin/effects/
qdbus6 org.kde.KWin /KWin unloadEffect my-effect
qdbus6 org.kde.KWin /KWin loadEffect my-effect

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
