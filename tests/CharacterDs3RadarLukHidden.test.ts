/**
 * CharacterDs3RadarLukHidden.test.ts — 深褐頁雷達圖與「X型」標籤：運氣未揭曉時不洩值（LUK-08）
 *
 * 未揭曉：雷達拿掉運氣軸（五角），「X型」標籤不從運氣取最高；揭曉：六軸照舊。
 */
import { TestSuite, assert } from './TestRunner';
import { radarVisibleKeys, radarAxisValue, pickTopStatKey, radarSourceFor } from '../assets/scripts/ui/components/character-ds3/CharacterDs3StatsChild';

// 用 require：渲染器依賴 cc，靜態匯入會拉進整個繪圖層（同 DeadButtons.test.ts 寫法）
const rendererClass = (): any => require('../assets/scripts/ui/platform/cocos/CocosCompositeRenderer').CocosCompositeRenderer;

export function createCharacterDs3RadarLukHiddenSuite(): TestSuite {
    const suite = new TestSuite('CharacterDs3RadarLukHidden (深褐頁雷達運氣軸隱藏 LUK-08)');

    suite.test('未揭曉（缺值或 false）時雷達不含運氣軸，剩五軸', () => {
        for (const visible of [undefined, false]) {
            const keys = radarVisibleKeys(visible);
            assert.equals(5, keys.length);
            assert.equals(false, keys.includes('luk'));
        }
    });

    suite.test('揭曉（true）時六軸齊全，運氣在內', () => {
        const keys = radarVisibleKeys(true);
        assert.equals(6, keys.length);
        assert.equals(true, keys.includes('luk'));
    });

    suite.test('軸值 = current/100 夾在 0..1；揭曉時運氣那格為 current/100', () => {
        assert.equals(0.8, radarAxisValue(80));
        assert.equals(1, radarAxisValue(150));
        assert.equals(0, radarAxisValue(-5));
        const cur: Record<string, number> = { str: 50, int: 50, lea: 50, pol: 50, cha: 50, luk: 80 };
        const hiddenValues = radarVisibleKeys(false).map((k) => radarAxisValue(cur[k]));
        assert.equals(5, hiddenValues.length);
        const shownKeys = radarVisibleKeys(true);
        const shownValues = shownKeys.map((k) => radarAxisValue(cur[k]));
        assert.equals(0.8, shownValues[shownKeys.indexOf('luk')]);
    });

    suite.test('「X型」標籤：未揭曉時運氣不參與最高能力，揭曉時照舊可為運氣', () => {
        const stats = [
            { key: 'str', value: 30 },
            { key: 'int', value: 50 },
            { key: 'lea', value: 40 },
            { key: 'pol', value: 20 },
            { key: 'cha', value: 10 },
            { key: 'luk', value: 99 },
        ];
        assert.equals('int', pickTopStatKey(stats, undefined));
        assert.equals('int', pickTopStatKey(stats, false));
        assert.equals('luk', pickTopStatKey(stats, true));
    });

    suite.test('底圖來源：未揭曉時不讀取、回傳 undefined（畫成五角格線）；揭曉時回傳讀到的值', () => {
        let calls = 0;
        const svg = { viewBox: { x: 0, y: 0, width: 100, height: 100 } };
        const read = () => { calls += 1; return svg; };
        assert.equals(undefined, radarSourceFor(false, read));
        assert.equals(0, calls);
        assert.equals(svg, radarSourceFor(true, read));
        assert.equals(1, calls);
    });

    suite.test('未揭曉（不傳底圖）時軸名仍畫出：每軸一個標籤，字串為軸名', () => {
        const { Node, Label } = require('cc');
        // stub 的 Node 只有 children／getChildByName；標籤路徑還需要 addChild／setPosition／destroy，只在本案內補上、跑完還原
        const added: string[] = [];
        const patch: Record<string, unknown> = {
            addChild(this: any, c: any) { c.parent = this; this.children.push(c); },
            setPosition() { /* 位置不在此測 */ },
            destroy() { /* no-op */ },
        };
        for (const key of Object.keys(patch)) if (!(key in Node.prototype)) { Node.prototype[key] = patch[key]; added.push(key); }
        try {
            const renderer = Object.create(rendererClass().prototype);
            const names = ['力', '智', '統', '政', '魅'];
            const root = new Node('container');
            renderer._syncRadarAxisLabels(root, { axes: names, sourceSvg: undefined, axisLabelRadius: 100, showAxisLabels: true }, 90, []);
            const labelRoot = root.getChildByName('RadarAxisLabels');
            assert.equals(true, labelRoot !== null);
            const texts = labelRoot.children.map((n: any) => n.getComponent(Label)?.string);
            assert.equals(JSON.stringify(names), JSON.stringify(texts));
        } finally {
            for (const key of added) delete Node.prototype[key];
        }
    });

    suite.test('未揭曉五角：第 k 個頂點角度 = 格線第 k 條射線角度（同一公式，容差 1e-9）', () => {
        const renderer = Object.create(rendererClass().prototype);
        const n = 5;
        const norm = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
        for (let k = 0; k < n; k += 1) {
            const expectedAngle = ((2 * Math.PI * k) / n) - (Math.PI / 2);
            const [vx, vy] = renderer._radarValuePoint(k, 1, n, null);
            const [gx, gy] = renderer._radialPoint(k, 1, n);
            assert.equals(true, Math.abs(vx - gx) < 1e-9 && Math.abs(vy - gy) < 1e-9);
            const angle = Math.atan2(-vy, vx);
            assert.equals(true, Math.abs(norm(angle) - norm(expectedAngle)) < 1e-9);
        }
    });

    return suite;
}
