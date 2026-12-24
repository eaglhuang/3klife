import * as fs from 'fs';
import * as path from 'path';
import {
    estimateTextWidth, fitPremiumText, glassStateAlphaScale, isPremiumKitManifest, layoutGlassPanel, layoutPremiumBar, layoutPremiumPlaque,
    frameEdgeSegments, layoutPremiumPlate, layoutPremiumSeal, layoutSquareIcon, normalizePremiumStyle, parseHexRgb, pickPremiumState, premiumGlassPlateInput,
    premiumPlateFit, placeholderToneRgb, premiumPlaceholderInput, PremiumButtonKind, PremiumKitManifest, renderGlassPlate,
    renderPremiumPlaceholder,
} from '../assets/scripts/ui/core/PremiumKitLogic';
import {
    DEFAULT_PREMIUM_SHEEN, premiumButtonSheenRole, sheenAxis, sheenBandWeight, sheenCenter, sheenProgress, sheenTint,
} from '../assets/scripts/ui/core/PremiumSheenLogic';
import { TestSuite, assert } from './TestRunner';

const RESOURCES = path.resolve(__dirname, '../assets/resources');

function loadManifest(): PremiumKitManifest {
    const json: unknown = JSON.parse(fs.readFileSync(path.join(RESOURCES, 'ui-spec/skins/premium-kit-default.json'), 'utf8'));
    if (!isPremiumKitManifest(json)) throw new Error('premium kit config is malformed');
    return json;
}

const KINDS: PremiumButtonKind[] = ['primary', 'secondary', 'tab', 'price', 'square'];
/** Portrait phone: css px per design unit. */
const PHONE = 0.2;

export function createPremiumKitLogicSuite(): TestSuite {
    const suite = new TestSuite('PremiumKitLogic');

    suite.test('state priority: disabled, then pressed, then selected', () => {
        assert.equals(pickPremiumState({ disabled: true, pressed: true, selected: true }), 'disabled');
        assert.equals(pickPremiumState({ disabled: false, pressed: true, selected: true }), 'pressed');
        assert.equals(pickPremiumState({ disabled: false, pressed: false, selected: true }), 'selected');
        assert.equals(pickPremiumState({ disabled: false, pressed: false, selected: false }), 'normal');
    });

    suite.test('text shrinks but never below the minimum, then wraps', () => {
        assert.equals(fitPremiumText('升星', 200, 40, 20).fontSize, 40);
        const shrunk = fitPremiumText('升星升星升星', 180, 40, 20);
        assert.equals(shrunk.fontSize, 30);
        assert.isFalse(shrunk.wrap);
        const wrapped = fitPremiumText('Claim all daily rewards', 100, 40, 20);
        assert.equals(wrapped.fontSize, 20);
        assert.isTrue(wrapped.wrap);
    });

    suite.test('every button keeps a 44 css px touch height even when asked smaller', () => {
        const { slots, kit } = loadManifest();
        for (const kind of KINDS) {
            const spec = kit.buttons[kind];
            const slot = slots[spec.skin];
            const border: [number, number, number, number] = slot.kind === 'button-skin' && slot.border ? slot.border : [0, 0, 0, 0];
            const layout = layoutPremiumPlate({ spec, border, cssScale: PHONE, minTouchCssPx: 44, textReserve: 1.5, textWidth: 0, width: 10, height: 10 });
            assert.isTrue(layout.height * PHONE >= 44 - 1e-6, `${kind} height`);
            assert.isTrue(layout.width * PHONE >= 44 - 1e-6, `${kind} width`);
            assert.isTrue(layout.spriteWidth >= border[1] + border[3] - 1e-6, `${kind} caps`);
        }
    });

    suite.test('automatic width reserves 1.5x the text width', () => {
        const spec = loadManifest().kit.buttons.primary;
        const textWidth = estimateTextWidth('領取獎勵領取獎勵領取獎勵', 100);
        const layout = layoutPremiumPlate({ spec, border: [0, 150, 0, 150], cssScale: PHONE, minTouchCssPx: 44, textReserve: 1.5, textWidth });
        assert.isTrue(Math.abs(layout.textWidth - textWidth * 1.5) < 1e-6);
    });

    suite.test('progress fill clamps to the track and hides at zero', () => {
        const spec = loadManifest().kit.progress;
        const at = (ratio: number) => layoutPremiumBar(spec, [0, 10, 0, 10], ratio, 1, 300, 22);
        assert.equals(at(0).fillSpriteWidth, 0);
        assert.equals(at(Number.NaN).fillSpriteWidth, 0);
        assert.equals(at(0.001).fillSpriteWidth, 20);
        assert.equals(at(2).fillSpriteWidth, at(1).fillSpriteWidth);
        const full = at(1);
        assert.isTrue(full.fillX + full.fillSpriteWidth * full.fillScale <= 150);
    });

    suite.test('each slot has a shipped texture or a code placeholder; shipped meta matches the config', () => {
        const { slots, kit } = loadManifest();
        const check = (file: string, border: number[], size: [number, number]) => {
            const png = fs.readFileSync(path.join(RESOURCES, `${file}.png`));
            const meta = JSON.parse(fs.readFileSync(path.join(RESOURCES, `${file}.png.meta`), 'utf8'));
            const data = meta.subMetas.f9941.userData;
            assert.equals([data.borderTop, data.borderRight, data.borderBottom, data.borderLeft].join(), border.join(), file);
            assert.equals([data.width, data.height].join(), size.join(), file);
            assert.equals([png.readUInt32BE(16), png.readUInt32BE(20)].join(), size.join(), `${file} png`);
        };
        const sizeFor = (id: string): [number, number] => {
            if (id === kit.progress.track) return kit.progress.texture;
            if (id === kit.progress.fill) return kit.progress.fillTexture;
            if (id === kit.frames.gold.skin) return kit.frames.gold.texture;
            return [0, 0];
        };
        for (const kind of KINDS) {
            const spec = kit.buttons[kind];
            const slot = slots[spec.skin];
            if (slot.kind !== 'button-skin') throw new Error(`${spec.skin} is not a button skin`);
            for (const state of [slot.normal, slot.pressed, slot.disabled, slot.selected]) {
                if (state) check(state, slot.border ?? [], spec.texture);
                else assert.isTrue(kit.placeholders[spec.skin] !== undefined, `${spec.skin} placeholder`);
            }
            for (const label of Object.values(spec.labels)) assert.equals(slots[label]?.kind, 'label-style', label);
        }
        const sprites = [kit.progress.track, kit.progress.fill, kit.frames.gold.skin];
        for (const id of sprites) {
            const slot = slots[id];
            if (slot.kind !== 'sprite-frame') throw new Error(`${id} is not a sprite frame`);
            if (slot.path) check(slot.path, slot.border ?? [], sizeFor(id));
            else assert.isTrue(kit.placeholders[id] !== undefined, `${id} placeholder`);
        }
        assert.equals(Object.keys(kit.progress.tints).join(), 'gold,jade,violet');
        assert.equals(typeof kit.sharedMaterial, 'string');
    });

    suite.test('bar side borders scale with the display height (uniform node scale)', () => {
        const spec = loadManifest().kit.progress;
        const short = layoutPremiumBar(spec, [0, 10, 0, 10], 0.5, 1, 300, 22);
        const tall = layoutPremiumBar(spec, [0, 10, 0, 10], 0.5, 1, 300, 44);
        assert.isTrue(Math.abs(tall.trackScale / short.trackScale - 2) < 1e-9, 'track scale doubles');
        assert.isTrue(Math.abs(tall.fillScale / short.fillScale - 2) < 1e-9, 'fill scale doubles');
    });

    suite.test('placeholder plate: lit top, shaded bottom, rounded corners, solid middle', () => {
        const input = premiumPlaceholderInput({ base: '#D4AF37', radius: 10, edge: 2 }, [40, 30], 'normal');
        const px = renderPremiumPlaceholder(input);
        assert.equals(px.length, 40 * 30 * 4);
        const at = (x: number, y: number) => px.slice((y * 40 + x) * 4, (y * 40 + x) * 4 + 4);
        assert.equals(at(0, 0)[3], 0);
        assert.equals(at(39, 29)[3], 0);
        assert.equals(at(20, 15)[3], 255);
        assert.isTrue(at(20, 0)[0] > at(20, 15)[0], 'top edge is lighter than the middle');
        assert.isTrue(at(20, 29)[0] < at(20, 15)[0], 'bottom edge is darker than the middle');
        assert.equals(at(20, 10).join(), at(20, 20).join(), 'middle is one flat color');
    });

    suite.test('placeholder ring: transparent inside, opaque on the metal edge', () => {
        const input = premiumPlaceholderInput({ base: '#D4AF37', mode: 'ring', radius: 12, ringWidth: 4 }, [60, 60], 'normal');
        const px = renderPremiumPlaceholder(input);
        const at = (x: number, y: number) => px[(y * 60 + x) * 4 + 3];
        assert.equals(at(30, 30), 0);
        assert.equals(at(30, 1), 255);
        assert.equals(at(1, 30), 255);
    });

    suite.test('placeholder states: pressed darker, disabled grayer, selected lighter', () => {
        const base = parseHexRgb('#2A3A5A');
        const sum = (c: [number, number, number]) => c[0] + c[1] + c[2];
        assert.isTrue(sum(placeholderToneRgb(base, 'pressed')) < sum(base));
        assert.isTrue(sum(placeholderToneRgb(base, 'selected')) > sum(base));
        assert.equals(placeholderToneRgb(base, 'normal').join(), base.join());
        assert.equals(placeholderToneRgb(base, 'disabled').join() !== base.join(), true);
        assert.equals(parseHexRgb('#D4AF37').join(), [212, 175, 55].join());
        assert.equals(parseHexRgb('bad').join(), [0, 0, 0].join());
    });

    suite.test('display plate keeps its design size below the touch minimum', () => {
        const fit = premiumPlateFit(100, 60, PHONE);
        assert.equals(Math.round(fit.height * fit.scale), 60);
        assert.equals(Math.round(fit.width * fit.scale), 100);
        assert.equals(Math.round(fit.height * PHONE), 44);
        assert.equals(premiumPlateFit(100, 300, PHONE).scale, 1);
    });

    suite.test('square icon centers alone and moves up above a short text, inside the plate', () => {
        const alone = layoutSquareIcon(100, 100, false);
        assert.equals(alone.y, 0);
        assert.isTrue(alone.size / 2 <= 50);
        const withText = layoutSquareIcon(100, 100, true);
        assert.isTrue(withText.y > 0);
        assert.isTrue(withText.y + withText.size / 2 <= 50);
        assert.equals(layoutSquareIcon(-10, 40, false).size, 0);
    });

    suite.test('title plate keeps its css size and shrinks text to 14 css px, then wraps', () => {
        const spec = loadManifest().kit.plaque;
        const short = layoutPremiumPlaque(spec, PHONE, '升星', 22);
        assert.equals(Math.round(short.height * PHONE), 92);
        assert.equals(short.fontSize, Math.ceil(22 / PHONE));
        assert.isFalse(short.wrap);
        const long = layoutPremiumPlaque(spec, PHONE, '天下太平萬事如意國泰民安天下太平萬事如意國泰民安', 22);
        assert.equals(long.fontSize, Math.ceil(14 / PHONE));
        assert.isTrue(long.wrap);
        assert.isTrue(long.textWidth > 0 && long.textHeight > 0);
    });

    suite.test('seal keeps its css size and blocks input without a tap target', () => {
        const seal = layoutPremiumSeal(loadManifest().kit.seal, PHONE);
        assert.equals(Math.round(seal.width * PHONE), 88);
        assert.equals(Math.round(seal.height * PHONE), 88);
        assert.isTrue(seal.blocksTouch);
    });

    suite.test('seal and title plate textures ship with meta matching the config', () => {
        const { slots, kit } = loadManifest();
        const checkShipped = (id: string, size: [number, number]) => {
            const slot = slots[id];
            if (slot.kind !== 'sprite-frame' || !slot.path) throw new Error(`${id} is not a shipped sprite frame`);
            const meta = JSON.parse(fs.readFileSync(path.join(RESOURCES, `${slot.path}.png.meta`), 'utf8'));
            const data = meta.subMetas.f9941.userData;
            assert.equals([data.borderTop, data.borderRight, data.borderBottom, data.borderLeft].join(), (slot.border ?? []).join(), id);
            assert.equals([data.width, data.height].join(), size.join(), id);
        };
        checkShipped(kit.seal.skin, kit.seal.texture);
        checkShipped(kit.plaque.skin, kit.plaque.texture);
        assert.equals(slots[kit.seal.label]?.kind, 'label-style');
        assert.equals(slots[kit.plaque.label]?.kind, 'label-style');
    });

    suite.test('sheen sweeps 1.2 s with ease in-out, then rests 4.5 s', () => {
        const cfg = DEFAULT_PREMIUM_SHEEN;
        assert.equals(sheenProgress(0, cfg), 0);
        assert.equals(Math.round((sheenProgress(0.6, cfg) ?? -1) * 100), 50);
        assert.isTrue((sheenProgress(0.3, cfg) ?? 1) < 0.25);
        assert.isTrue((sheenProgress(0.9, cfg) ?? 0) > 0.75);
        assert.equals(sheenProgress(1.3, cfg), null);
        assert.equals(sheenProgress(5.6, cfg), null);
        assert.equals(sheenProgress(5.7, cfg), 0);
    });

    suite.test('sheen band starts and ends fully off screen', () => {
        const cfg = DEFAULT_PREMIUM_SHEEN;
        const [x, y] = sheenAxis(cfg.angleDeg);
        assert.isTrue(x > 0 && y < 0);
        const start = sheenCenter(0, 1000, 2000, cfg, 0.5);
        const end = sheenCenter(1, 1000, 2000, cfg, 0.5);
        assert.isTrue(start + (cfg.tailOffset + cfg.tailHalfWidth) / 0.5 <= y * 2000 + 0.001);
        assert.isTrue(end - cfg.halfWidth / 0.5 >= x * 1000 - 0.001);
    });

    suite.test('sheen band weight and per role tint', () => {
        assert.equals(sheenBandWeight(0, 34, 9), 1);
        assert.equals(sheenBandWeight(34, 34, 9), 0);
        const roles = [sheenTint('main'), sheenTint('sub'), sheenTint('frame'), sheenTint('rim'), sheenTint('off')];
        assert.equals(new Set(roles.map((c) => c.join())).size, roles.length);
        assert.equals(premiumButtonSheenRole('primary', 'normal', false), 'main');
        assert.equals(premiumButtonSheenRole('secondary', 'normal', false), 'sub');
        assert.equals(premiumButtonSheenRole('primary', 'disabled', false), 'off');
        assert.equals(premiumButtonSheenRole('primary', 'normal', true), 'off');
        assert.equals(premiumButtonSheenRole('price', 'normal', false), null);
        assert.equals(premiumButtonSheenRole('tab', 'selected', false), null);
    });

    suite.test('config ships the shared material, its effect and the rim mask', () => {
        const { kit } = loadManifest();
        const material: { _effectAsset: { __uuid__: string } } = JSON.parse(
            fs.readFileSync(path.join(RESOURCES, `${kit.sharedMaterial}.mtl`), 'utf8'));
        const effect: { uuid: string } = JSON.parse(
            fs.readFileSync(path.join(RESOURCES, 'effects/ui-premium-sheen.effect.meta'), 'utf8'));
        assert.equals(material._effectAsset.__uuid__, effect.uuid);
        assert.isTrue(fs.existsSync(path.join(RESOURCES, `${kit.sheen?.rimMask}.png`)));
    });

    suite.test('style name: only "glass" switches; anything else is premium', () => {
        assert.equals(normalizePremiumStyle(undefined), 'premium');
        assert.equals(normalizePremiumStyle('premium'), 'premium');
        assert.equals(normalizePremiumStyle('glass'), 'glass');
        assert.equals(normalizePremiumStyle('Glass'), 'premium');
    });

    suite.test('glass config ships with valid colors, alphas and a texture size matching the secondary button', () => {
        const { kit } = loadManifest();
        const plates = [kit.glass.panel, kit.glass.secondary];
        for (const plate of plates) {
            assert.isTrue(/^#[0-9A-Fa-f]{6}$/.test(plate.fill), `fill ${plate.fill}`);
            assert.isTrue(/^#[0-9A-Fa-f]{6}$/.test(plate.edge), `edge ${plate.edge}`);
            assert.isTrue(plate.fillAlpha > 0 && plate.fillAlpha <= 1, 'fill alpha range');
            assert.isTrue(plate.edgeAlpha > 0 && plate.edgeAlpha <= 1, 'edge alpha range');
            assert.isTrue(plate.edgeWidth >= 0 && plate.radius >= 0, 'edge and radius are not negative');
        }
        assert.equals(kit.glass.secondary.texture.join(), kit.buttons.secondary.texture.join(), 'secondary texture size');
        assert.isTrue(kit.glass.pressedAlphaScale > 1, 'pressed glass is brighter');
        assert.isTrue(kit.glass.disabledAlphaScale > 0 && kit.glass.disabledAlphaScale < 1, 'disabled glass is dimmer');
    });

    suite.test('glass plate: transparent outside the corners, translucent fill, brighter thin edge', () => {
        const spec = loadManifest().kit.glass.secondary;
        const input = premiumGlassPlateInput(spec, [40, 30], 1);
        const px = renderGlassPlate(input);
        assert.equals(px.length, 40 * 30 * 4);
        const at = (x: number, y: number) => px.slice((y * 40 + x) * 4, (y * 40 + x) * 4 + 4);
        assert.equals(at(0, 0)[3], 0, 'corner is transparent');
        const center = at(20, 15)[3];
        assert.isTrue(Math.abs(center - Math.round(spec.fillAlpha * 255)) <= 1, 'center alpha equals fill alpha');
        assert.isTrue(center < 255, 'center is see-through');
        assert.isTrue(at(20, 0)[3] > center, 'edge is more opaque than the fill');
        const edgeRgb = parseHexRgb(spec.edge);
        const e = at(20, 0);
        assert.isTrue(Math.abs(e[0] - edgeRgb[0]) < 40 && Math.abs(e[2] - edgeRgb[2]) < 40, 'edge carries the edge color');
    });

    suite.test('glass state scale: pressed is more opaque, disabled is more transparent, normal keeps the base', () => {
        const glass = loadManifest().kit.glass;
        const base = glass.secondary.fillAlpha;
        const alphaOf = (state: 'normal' | 'pressed' | 'disabled') => {
            const input = premiumGlassPlateInput(glass.secondary, [10, 10], glassStateAlphaScale(glass, state));
            return input.fillAlpha;
        };
        assert.isTrue(Math.abs(alphaOf('normal') - base) < 1e-9, 'normal keeps the base alpha');
        assert.isTrue(alphaOf('pressed') > alphaOf('normal'), 'pressed > normal');
        assert.isTrue(alphaOf('disabled') < alphaOf('normal'), 'disabled < normal');
        assert.isTrue(premiumGlassPlateInput(glass.secondary, [10, 10], 100).fillAlpha <= 1, 'alpha is clamped to 1');
        assert.equals(premiumGlassPlateInput(glass.secondary, [10, 10], -5).fillAlpha, 0);
    });

    suite.test('bare row keeps its box without a backing plate; a panel keeps its size', () => {
        const panel = layoutGlassPanel(300, 80, false);
        assert.isTrue(panel.backed);
        assert.equals(panel.width, 300);
        assert.equals(panel.height, 80);
        const bare = layoutGlassPanel(300, 80, true);
        assert.isFalse(bare.backed);
        assert.equals(bare.width, 300);
        assert.equals(bare.height, 80);
        assert.equals(layoutGlassPanel(-10, -4, false).width, 0);
        assert.equals(layoutGlassPanel(-10, -4, false).height, 0);
    });

    suite.test('premium components pass child node names as string literals, not bare identifiers', () => {
        const compDir = path.resolve(__dirname, '../assets/scripts/ui/components');
        const files = fs.readdirSync(compDir).filter((f) => f.startsWith('Premium') && f.endsWith('.ts'));
        assert.isTrue(files.length > 0, 'premium component sources found');
        // Flags a bare Capitalized identifier (e.g. Icon) passed as a child name. Lowercase parameters such as `name` are allowed.
        const bare = /(getChildByName|premiumSprite|premiumLabel)\(\s*(?:[\w.]+\s*,\s*)?([A-Z][\w$]*)\s*\)/g;
        const offenders: string[] = [];
        for (const f of files) {
            const src = fs.readFileSync(path.join(compDir, f), 'utf8');
            let m: RegExpExecArray | null;
            while ((m = bare.exec(src)) !== null) {
                offenders.push(`${f}: ${m[0]}`);
            }
        }
        assert.equals(offenders.length, 0, `bare child-name identifiers: ${offenders.join(' | ')}`);
    });

    suite.test('frame edges: four straight runs between the corner insets, none for a box too small', () => {
        const segs = frameEdgeSegments(100, 60, 24, 2);
        assert.equals(segs.length, 4);
        const top = segs[0];
        assert.equals(top[1], 29); // top run sits at h/2 - thickness/2
        assert.equals(top[0], -26); // starts after the left corner inset
        assert.equals(top[2], 26);
        assert.equals(frameEdgeSegments(40, 100, 24, 2).length, 0, 'too narrow for two insets');
        assert.equals(frameEdgeSegments(100, 40, 24, 2).length, 0, 'too short for two insets');
    });

    return suite;
}
