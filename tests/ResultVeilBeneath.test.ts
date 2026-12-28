import { TestSuite, assert } from './TestRunner';

/** 結算窗蓋住時戰場停畫、收窗恢復（假引擎：不代表真 Cocos 繪製次數） */
export function createResultVeilBeneathSuite(): TestSuite {
    const suite = new TestSuite('ResultVeilBeneath');

    function node(active = true, opacity?: number, camera = false) {
        let veil: { opacity: number } | null = opacity === undefined ? null : { opacity };
        let cam = false;
        return {
            active,
            getComponent: (type: { name?: string }) => (type?.name === 'Camera' ? (camera ? {} : null) : veil),
            addComponent: () => (veil = { opacity: 255 }),
            get opacity() { return veil?.opacity ?? 255; },
            set opacity(v: number) { if (veil) veil.opacity = v; else cam = !cam; },
        };
    }

    suite.test('窗底下停畫、相機不畫層；還原回原值，窗上面與停用的不動', () => {
        const { veilBeneath } = require('../assets/scripts/ui/core/DrawVeil');
        const hud = node(), shade = node(true, 128), off = node(false), lens = node(true, undefined, true), popup = node() as any, toast = node();
        popup.parent = { children: [hud, shade, off, lens, popup, toast] };
        const world = { visibility: 7, node: { isChildOf: () => false } };
        const uiCam = { visibility: 3, node: { isChildOf: () => true } };
        popup.scene = { getComponentsInChildren: () => [world, uiCam] };
        const restore = veilBeneath(popup);
        assert.equals([hud, shade, off, lens, toast].map((n) => n.opacity).join(), '0,0,255,255,255');
        assert.equals([world.visibility, uiCam.visibility].join(), '0,3');
        restore();
        assert.equals([hud.opacity, shade.opacity].join(), '255,128');
        assert.equals(world.visibility, 7);
    });

    suite.test('蓋住期間別處改過的值不覆寫', () => {
        const { veilBeneath } = require('../assets/scripts/ui/core/DrawVeil');
        const hud = node(), popup = node() as any;
        popup.parent = { children: [hud, popup] };
        popup.scene = null;
        const restore = veilBeneath(popup);
        hud.opacity = 90;
        restore();
        assert.equals(hud.opacity, 90);
    });

    return suite;
}
