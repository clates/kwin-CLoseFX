# Agent Guidelines — kwin-effects

## What this project is

A single KWin scripted effect package (`effects/window-magic`) with three window-close
animation styles selectable via a config dialog. The goal is to iterate on one style
at a time until each feels good, then move to the next.

---

## The one rule

**Work on one animation style per session.** The user will tell you which one.
Do not touch the other two cases in the switch statement. Do not refactor structure
unless explicitly asked.

---

## Project layout

```
effects/window-magic/
├── metadata.json               — package identity, do not edit unless asked
├── contents/
│   ├── code/main.js            — all animation logic lives here
│   ├── config/main.xml         — config schema, edit if adding new config keys
│   ├── ui/config.ui            — Qt Designer UI for the wrench dialog
│   └── shaders/                — currently unused; shader API not available in KWin 6.7.1
```

The shaders/ directory exists for future use. Do not attempt to use `effect.addFragmentShader()`
or `Effect.Shader` — they are not present in this version of KWin and will silently break
the effect.

---

## Animation API — what actually works

These are confirmed working based on the built-in KWin effects on this system:

```javascript
animate({
    window,
    duration: this.duration,       // milliseconds
    curve: QEasingCurve.InCubic,   // easing applied to all animations in this call
    animations: [
        { type: Effect.Scale,       to: 0.0 },
        { type: Effect.Opacity,     to: 0.0 },
        { type: Effect.Translation, to: { value1: dx, value2: dy } },
        { type: Effect.Brightness,  to: 0.0 },
        { type: Effect.Saturation,  to: 0.0 },
    ]
});
```

Available easing curves (confirmed in built-in effects):
`QEasingCurve.Linear`, `QEasingCurve.InCubic`, `QEasingCurve.OutCubic`,
`QEasingCurve.InOutCubic`, `QEasingCurve.InQuart`, `QEasingCurve.OutQuart`,
`QEasingCurve.InBack`, `QEasingCurve.OutBack`, `QEasingCurve.InOutBack`

Useful window properties available in `onWindowClosed(window)`:
- `window.width`, `window.height` — current size in pixels
- `window.normalWindow`, `window.dialog`, `window.hasDecoration`
- `window.skipsCloseAnimation`, `window.popupWindow`, `window.dock`

**Do not guess at other API surface.** If you want to use something not listed here,
check `/usr/share/kwin-wayland/effects/` for a built-in effect that uses it first.

---

## Iteration workflow

1. Edit `effects/window-magic/contents/code/main.js`
2. Deploy and reload:
   ```bash
   cp -r effects/window-magic ~/.local/share/kwin/effects/ && qdbus6 org.kde.KWin /KWin reconfigure
   ```
3. Check logs for JS errors:
   ```bash
   journalctl --user -n 30 | grep -i "kwin\|error\|magic"
   ```
4. Test by closing a throwaway window:
   ```bash
   kdialog --msgbox "test"
   ```
5. Report what you observe. Do not claim success without having reloaded and checked logs.

If `unloadEffect`/`loadEffect` via qdbus6 returns an error, always fall back to `reconfigure`.

---

## Config keys

Defined in `contents/config/main.xml` and read in `loadConfig()`:

| Key              | Type | Default | Meaning                        |
|------------------|------|---------|--------------------------------|
| `AnimationStyle` | Int  | 0       | 0 = Melt, 1 = Eraser, 2 = Flush |
| `Duration`       | Int  | 600     | Animation duration in ms       |

Read in JS with: `effect.readConfig("KeyName", defaultValue)`

To add a new config key: add it to `main.xml`, add a widget to `config.ui`
(widget name must be `kcfg_<KeyName>`), and read it in `loadConfig()`.

---

## Installing from scratch

```bash
cd ~/Projects/kwin-effects
./install.sh effects/window-magic
```

`install.sh` uses `kpackagetool6 --type KWin/Effect` (case-sensitive).
The effect will appear unchecked in System Settings → Desktop Effects → Appearance.

---

## What not to do

- Do not use `Effect.Shader`, `effect.addFragmentShader()`, or `Effect.ShaderTrait` — not available
- Do not use `effects.animationsSupported` — not a valid check in KWin 6 JS effects
- Do not add `kwriteconfig6` calls to force-enable the effect — let the user toggle it
- Do not change `metadata.json` fields `KPackageStructure`, `X-Plasma-API`, or `X-KDE-ConfigModule`
  without understanding the consequences (they were hard-won)
- Do not split into multiple effect packages — the user specifically wants one checkbox
- Do not edit `install.sh` unless the install process itself is broken
