"use strict";

const blacklist = {
    "ksmserver ksmserver": [],
    "ksmserver-logout-greeter ksmserver-logout-greeter": [],
    "ksplashqml ksplashqml": [],
    "spectacle org.kde.spectacle": ["region-editor"],
};

class WindowMagicEffect {
    constructor() {
        effect.configChanged.connect(this.loadConfig.bind(this));
        effect.animationEnded.connect(this.cleanupForcedRoles.bind(this));
        effects.windowClosed.connect(this.onWindowClosed.bind(this));
        effects.windowDataChanged.connect(this.onWindowDataChanged.bind(this));
        this.loadConfig();
    }

    loadConfig() {
        this.duration = animationTime(effect.readConfig("Duration", 600));
        this.style    = effect.readConfig("AnimationStyle", 0);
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

        case 1: // Eraser — slide out to the left while fading
            window.magicAnimation = animate({
                window,
                duration: this.duration,
                curve: QEasingCurve.InQuart,
                animations: [
                    {
                        type: Effect.Translation,
                        to: { value1: -(window.width * 1.1), value2: 0 }
                    },
                    {
                        type: Effect.Opacity,
                        to: 0.0
                    }
                ]
            });
            break;

        case 2: // Flush — shrink to center and fade
            window.magicAnimation = animate({
                window,
                duration: this.duration,
                curve: QEasingCurve.InBack,
                animations: [
                    {
                        type: Effect.Scale,
                        to: 0.0
                    },
                    {
                        type: Effect.Opacity,
                        to: 0.0
                    }
                ]
            });
            break;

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
