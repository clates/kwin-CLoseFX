"use strict";

const blacklist = {
    "ksmserver ksmserver": [],
    "ksmserver-logout-greeter ksmserver-logout-greeter": [],
    "ksplashqml ksplashqml": [],
    "spectacle org.kde.spectacle": ["region-editor"],
};

class WindowMagicEffect {
    constructor() {
        this.fireShader      = effect.addFragmentShader(Effect.MapTexture, "fire.frag");
        this.eraserShader    = effect.addFragmentShader(Effect.MapTexture, "eraser.frag");
        this.bulletShader    = effect.addFragmentShader(Effect.MapTexture, "bullet.frag");
        this.chompShader     = effect.addFragmentShader(Effect.MapTexture, "chomp.frag");
        this.blackholeShader = effect.addFragmentShader(Effect.MapTexture, "blackhole.frag");
        this.tearShader      = effect.addFragmentShader(Effect.MapTexture, "tear.frag");
        this.shatterShader   = effect.addFragmentShader(Effect.MapTexture, "shatter.frag");
        this.matchburnShader = effect.addFragmentShader(Effect.MapTexture, "matchburn.frag");
        this.crumpleShader   = effect.addFragmentShader(Effect.MapTexture, "crumple.frag");
        this.carpetrollShader= effect.addFragmentShader(Effect.MapTexture, "carpetroll.frag");
        this.balloonShader   = effect.addFragmentShader(Effect.MapTexture, "balloon.frag");

        effect.configChanged.connect(this.loadConfig.bind(this));
        effect.animationEnded.connect(this.cleanupForcedRoles.bind(this));
        effects.windowClosed.connect(this.onWindowClosed.bind(this));
        effects.windowDataChanged.connect(this.onWindowDataChanged.bind(this));
        this.loadConfig();
    }

    loadConfig() {
        this.duration = animationTime(effect.readConfig("Duration", 600));
        this.style    = effect.readConfig("AnimationStyle", 0);

        // Static fire uniforms — set once, not animated
        effect.setUniform(this.fireShader, 'uDuration',      this.duration * 0.001);
        effect.setUniform(this.fireShader, 'uScale',         1.0);
        effect.setUniform(this.fireShader, 'uMovementSpeed', 1.0);
        effect.setUniform(this.fireShader, 'u3DNoise',       1.0);
        effect.setUniform(this.fireShader, 'uRandomColor',   1.0);
        effect.setUniform(this.fireShader, 'uGradient1', [0.0,  0.0,  0.0,  0.0]);
        effect.setUniform(this.fireShader, 'uGradient2', [1.0,  0.05, 0.0,  0.5]);
        effect.setUniform(this.fireShader, 'uGradient3', [1.0,  0.40, 0.0,  0.8]);
        effect.setUniform(this.fireShader, 'uGradient4', [1.0,  0.80, 0.0,  0.9]);
        effect.setUniform(this.fireShader, 'uGradient5', [1.0,  1.0,  0.8,  1.0]);
    }

    static shouldAnimate(window) {
        const blacklistedTags = blacklist[window.windowClass];
        if (blacklistedTags && (blacklistedTags.length === 0 || blacklistedTags.includes(window.tag))) {
            return false;
        }
        if (!window.managed)     return false;
        if (window.popupWindow)  return false;
        if (window.outline)      return false;
        if (window.dock)         return false;
        if (window.skipsCloseAnimation) return false;
        if (window.deleted && effect.isGrabbed(window, Effect.WindowClosedGrabRole)) return false;
        return window.normalWindow || window.dialog || window.hasDecoration;
    }

    setupForcedRoles(window) {
        window.setData(Effect.WindowForceBackgroundContrastRole, true);
        window.setData(Effect.WindowForceBlurRole, true);
    }

    cleanupForcedRoles(window) {
        window.setData(Effect.WindowForceBackgroundContrastRole, null);
        window.setData(Effect.WindowForceBlurRole, null);
    }

    onWindowClosed(window) {
        if (effects.hasActiveFullScreenEffect) return;
        if (!WindowMagicEffect.shouldAnimate(window)) return;
        if (effect.isGrabbed(window, Effect.WindowClosedGrabRole)) return;

        this.setupForcedRoles(window);

        switch (this.style) {

        case 1: // Eraser — shader-based horizontal wipe
            window.magicAnimation = animate({
                window,
                curve: QEasingCurve.Linear,
                duration: this.duration,
                animations: [
                    {
                        type: Effect.ShaderUniform,
                        fragmentShader: this.eraserShader,
                        uniform: "uProgress",
                        from: 0.0,
                        to: 1.0,
                    }
                ]
            });
            break;

        case 2: // BMW Fire — shader-based burn effect
            effect.setUniform(this.fireShader, 'uForOpening',   0.0);
            effect.setUniform(this.fireShader, 'uIsFullscreen', window.fullScreen ? 1.0 : 0.0);
            effect.setUniform(this.fireShader, 'uSeed',         Math.random());
            window.magicAnimation = animate({
                window,
                curve: QEasingCurve.Linear,
                duration: this.duration,
                animations: [{
                    type:           Effect.ShaderUniform,
                    fragmentShader: this.fireShader,
                    uniform:        "uProgress",
                    from:           0.0,
                    to:             1.0,
                }]
            });
            break;

        case 3: // Bullet Shoot-Out
        case 4: // Chomping Corners
        case 5: // Black Hole
        case 6: // Tear in Half
        case 7: // Glass Shatter
        case 8: // Match Burn
        case 9: // Crumple
        case 10: // Carpet Roll-Up
        case 11: { // Balloon Float
            const shaderMap = {
                3: this.bulletShader, 4: this.chompShader, 5: this.blackholeShader,
                6: this.tearShader,   7: this.shatterShader, 8: this.matchburnShader,
                9: this.crumpleShader, 10: this.carpetrollShader, 11: this.balloonShader,
            };
            const shaderId = shaderMap[this.style];
            window.magicAnimation = animate({
                window,
                curve: QEasingCurve.Linear,
                duration: this.duration,
                animations: [{
                    type: Effect.ShaderUniform,
                    fragmentShader: shaderId,
                    uniform: "uProgress",
                    from: 0.0,
                    to: 1.0,
                }]
            });
            break;
        }

        default: // Melt Away — squish downward and fade
            window.magicAnimation = animate({
                window,
                duration: this.duration,
                curve: QEasingCurve.InCubic,
                animations: [
                    {
                        type: Effect.Scale,
                        to: 0.02
                    },
                    {
                        type: Effect.Translation,
                        to: { value1: 0, value2: window.height * 0.5 }
                    },
                    {
                        type: Effect.Opacity,
                        to: 0.0
                    }
                ]
            });
        }
    }

    onWindowDataChanged(window, role) {
        if (role === Effect.WindowClosedGrabRole) {
            if (window.magicAnimation && effect.isGrabbed(window, role)) {
                cancel(window.magicAnimation);
                delete window.magicAnimation;
                this.cleanupForcedRoles(window);
            }
        }
    }
}

new WindowMagicEffect();
