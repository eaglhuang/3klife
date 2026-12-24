import * as fs from 'fs';
import * as path from 'path';
import {
    estimateTextWidth, fitPremiumText, isPremiumKitManifest, layoutPremiumBar, layoutPremiumPlate, pickPremiumState, premiumPlateFit,
    PremiumButtonKind, PremiumKitManifest,
} from '../assets/scripts/ui/core/PremiumKitLogic';
import { TestSuite, assert } from './TestRunner';

const RESOURCES = path.resolve(__dirname, '../assets/resources');

function loadManifest(): PremiumKitManifest {
    const json: unknown = JSON.parse(fs.readFileSync(path.join(RESOURCES, 'ui-spec/skins/premium-kit-default.json'), 'utf8'));
    if (!isPremiumKitManifest(json)) throw new Error('premium kit config is malformed');
    return json;
}

const KINDS: PremiumButtonKind[] = ['primary', 'secondary', 'tab', 'price'];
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
        const at = (ratio: number) => layoutPremiumBar(spec, [0, 20, 0, 20], ratio, 1, 300, 22);
        assert.equals(at(0).fillSpriteWidth, 0);
        assert.equals(at(Number.NaN).fillSpriteWidth, 0);
        assert.equals(at(0.001).fillSpriteWidth, 40);
        assert.equals(at(2).fillSpriteWidth, at(1).fillSpriteWidth);
        const full = at(1);
        assert.isTrue(full.fillX + full.fillSpriteWidth * full.fillScale <= 150);
    });

    suite.test('config matches the shipped textures and their .meta borders', () => {
        const { slots, kit } = loadManifest();
        const check = (file: string, border: number[], size?: [number, number]) => {
            const png = fs.readFileSync(path.join(RESOURCES, `${file}.png`));
            const meta = JSON.parse(fs.readFileSync(path.join(RESOURCES, `${file}.png.meta`), 'utf8'));
            const data = meta.subMetas.f9941.userData;
            assert.equals([data.borderTop, data.borderRight, data.borderBottom, data.borderLeft].join(), border.join(), file);
            assert.equals([data.width, data.height].join(), [png.readUInt32BE(16), png.readUInt32BE(20)].join(), file);
            if (size) assert.equals([data.width, data.height].join(), size.join(), file);
        };
        for (const kind of KINDS) {
            const spec = kit.buttons[kind];
            const slot = slots[spec.skin];
            if (slot.kind !== 'button-skin') throw new Error(`${spec.skin} is not a button skin`);
            for (const file of [slot.normal, slot.pressed, slot.disabled, slot.selected]) {
                if (file) check(file, slot.border ?? [], spec.texture);
            }
            for (const label of Object.values(spec.labels)) assert.equals(slots[label]?.kind, 'label-style', label);
        }
        const sprites = [kit.progress.track, ...Object.values(kit.progress.fills), kit.frames.gold.skin];
        for (const id of sprites) {
            const slot = slots[id];
            if (slot.kind !== 'sprite-frame') throw new Error(`${id} is not a sprite frame`);
            check(slot.path, slot.border ?? []);
        }
    });

    suite.test('display plate keeps its design size below the touch minimum', () => {
        const fit = premiumPlateFit(100, 60, PHONE);
        assert.equals(Math.round(fit.height * fit.scale), 60);
        assert.equals(Math.round(fit.width * fit.scale), 100);
        assert.equals(Math.round(fit.height * PHONE), 44);
        assert.equals(premiumPlateFit(100, 300, PHONE).scale, 1);
    });

    return suite;
}
