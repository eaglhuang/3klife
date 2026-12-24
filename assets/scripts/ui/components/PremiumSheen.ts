// @spec-source → 見 docs/cross-reference-index.md
/**
 * PremiumSheen — the one shared sheen material and its global clock.
 * Any load failure leaves sprites on their default material (no sheen).
 */
import { Color, Director, director, game, Material, resources, Sprite, SpriteFrame, Vec4, view } from 'cc';
import { loadReduceMotionPref, onReduceMotionChanged } from '../../core/systems/BattleSettingsView';
import { LogCategory, UCUFLogger } from '../../core/utils/UCUFLogger';
import { currentScreenCssScale } from '../core/ReadableText';
import {
    PremiumSheenConfig, PremiumSheenRole, sheenAxis, sheenCenter, sheenProgress, sheenTint,
} from '../core/PremiumSheenLogic';

export interface PremiumSheenAssets {
    material: Material;
    /** null when the mask is not configured or failed to load. */
    rim: SpriteFrame | null;
}

export class PremiumSheen {
    private static _request: Promise<PremiumSheenAssets | null> | null = null;
    private static _material: Material | null = null;
    private static _config: PremiumSheenConfig | null = null;
    private static _reduced = false;
    private static _sweeping = false;

    static load(materialPath: string, config: PremiumSheenConfig): Promise<PremiumSheenAssets | null> {
        if (!materialPath || !config.enabled) return Promise.resolve(null);
        if (!PremiumSheen._request) PremiumSheen._request = PremiumSheen._create(materialPath, config);
        return PremiumSheen._request;
    }

    static apply(sprite: Sprite, material: Material, role: PremiumSheenRole): void {
        const [r, g, b] = sheenTint(role);
        sprite.customMaterial = material;
        sprite.color = new Color(r, g, b, 255);
    }

    static clear(sprite: Sprite): void {
        if (!sprite.customMaterial) return;
        sprite.customMaterial = null;
        sprite.color = Color.WHITE;
    }

    private static async _create(materialPath: string, config: PremiumSheenConfig): Promise<PremiumSheenAssets | null> {
        const material = await new Promise<Material | null>((resolve) => {
            resources.load(materialPath, Material, (err, asset) => resolve(err || !asset?.effectAsset ? null : asset));
        });
        if (!material) {
            UCUFLogger.warn(LogCategory.UI, `[PremiumSheen] cannot load ${materialPath}, buttons stay static`);
            return null;
        }
        const rim = config.rimMask ? await new Promise<SpriteFrame | null>((resolve) => {
            resources.load(`${config.rimMask}/spriteFrame`, SpriteFrame, (err, asset) => resolve(err ? null : asset));
        }) : null;
        // Shared for the whole session: scene changes must not release them.
        material.addRef();
        rim?.addRef();
        PremiumSheen._material = material;
        PremiumSheen._config = config;
        PremiumSheen._reduced = loadReduceMotionPref();
        material.setProperty('sheenBand', new Vec4(0, 1, 0, 0));
        onReduceMotionChanged(() => { PremiumSheen._reduced = loadReduceMotionPref(); });
        director.on(Director.EVENT_BEFORE_DRAW, PremiumSheen._tick);
        return { material, rim };
    }

    /** Writes the shared uniforms only while sweeping; one extra write turns the light off. */
    private static _tick(): void {
        const material = PremiumSheen._material;
        const config = PremiumSheen._config;
        if (!material || !config) return;
        const progress = sheenProgress(game.totalTime / 1000, config);
        if (progress === null || (PremiumSheen._sweeping && PremiumSheen._reduced)) {
            if (PremiumSheen._sweeping) material.setProperty('sheenBand', new Vec4(0, 1, 0, 0));
            PremiumSheen._sweeping = false;
            return;
        }
        const scale = currentScreenCssScale();
        if (!PremiumSheen._sweeping) {
            // Preferences and screen size are sampled once per sweep.
            PremiumSheen._reduced = loadReduceMotionPref();
            if (PremiumSheen._reduced) return;
            PremiumSheen._sweeping = true;
            const [x, y] = sheenAxis(config.angleDeg);
            material.setProperty('sheenAxis', new Vec4(x, y, config.ceiling, 0));
            material.setProperty('sheenTail', new Vec4(
                config.tailOffset / scale, config.tailHalfWidth / scale, config.tailCoreWidth / scale, config.tailStrength));
            material.setProperty('sheenLevel', new Vec4(
                config.mainStrength, config.subStrength, config.frameStrength, config.rimHalfWidth / scale));
        }
        const size = view.getVisibleSize();
        material.setProperty('sheenBand', new Vec4(
            sheenCenter(progress, size.width, size.height, config, scale),
            config.halfWidth / scale, config.coreWidth / scale, 1));
    }
}
