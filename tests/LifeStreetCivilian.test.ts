/**
 * LifeStreetCivilian.test.ts — 市井大街 Q 頭市民層的純邏輯（PROG-2-10830）
 *
 * 鎖住：
 *  - 台詞依序輪用、同一位市民連續兩句不重複；空台詞不出字；
 *  - 走動／停留狀態機：走動不穿出地面帶、停留時 x 不動、到時間會換態；
 *  - 性別框色：女粉紅、男淺藍，且資料檔的框色與之一致；
 *  - 資料檔：每位市民都有真實武將 Q 頭圖、性別與稀有度合法、台詞非空且不含「AI」「系統」字樣。
 * 純函式測試，不建立 cc 節點；Q 頭實際畫面與點擊泡泡需真機或截圖驗收。
 */
import { existsSync } from 'fs';
import { resolve } from 'path';
import { assert, TestSuite } from './TestRunner';
import type { Node } from 'cc';
import {
    STREET_CIVILIAN_DATA,
    frameRgb,
    pickLine,
    qheadTexturePath,
    setLayerRecursive,
    stepWalkState,
} from '../assets/scripts/ui/life/cocos/LifeStreetCivilianLayer';
import type { WalkState } from '../assets/scripts/ui/life/cocos/LifeStreetCivilianLayer';
import { DS3_RARITY_PILL_BG } from '../assets/scripts/ui/core/UIContrast';

const BAND = { x: -400, y: -100, w: 800, h: 200 };
const WALK = { walkSec: 4, staySec: 2 };
const ASSETS_RESOURCES = resolve(__dirname, '..', 'assets', 'resources');

export function createLifeStreetCivilianSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetCivilian (市井 Q 頭市民層 PROG-2-10830)');

    suite.test('台詞：依序輪用，同一位市民連續兩句不重複', () => {
        const lines = ['甲', '乙', '丙'];
        let last = -1;
        const seq: number[] = [];
        for (let i = 0; i < 7; i++) {
            const p = pickLine(lines, last);
            seq.push(p.index);
            last = p.index;
        }
        assert.equals('0,1,2,0,1,2,0', seq.join(','));
    });

    suite.test('台詞：只有一句時永遠是那句；空台詞回傳索引 -1 且文字為空', () => {
        assert.equals(0, pickLine(['唯一'], -1).index);
        assert.equals(0, pickLine(['唯一'], 0).index);
        const empty = pickLine([], -1);
        assert.equals(-1, empty.index);
        assert.equals('', empty.text);
    });

    suite.test('走動：長時間往返都落在地面帶內（不穿出左右界）', () => {
        let s: WalkState = { x: 0, dir: 1, moving: true, t: 0 };
        for (let i = 0; i < 5000; i++) {
            s = stepWalkState(s, 0.05, BAND, WALK);
            assert.isTrue(s.x >= BAND.x && s.x <= BAND.x + BAND.w, `越界 i=${i} x=${s.x}`);
        }
    });

    suite.test('停留：停留態 x 不變，持續 staySec 後換成走動', () => {
        const start: WalkState = { x: 100, dir: 1, moving: false, t: 0 };
        const mid = stepWalkState(start, 1, BAND, WALK);
        assert.equals(100, mid.x, '停留時不應移動');
        assert.isFalse(mid.moving, '未到時間不換態');
        const after = stepWalkState(mid, 1.5, BAND, WALK);
        assert.isTrue(after.moving, '停留滿 staySec 後應換成走動');
    });

    suite.test('走動：滿 walkSec 後換成停留', () => {
        const start: WalkState = { x: 0, dir: 1, moving: true, t: 3.9 };
        const next = stepWalkState(start, 0.2, BAND, WALK);
        assert.isFalse(next.moving, '走動滿 walkSec 後應停留');
        assert.equals(0, next.t, '換態後計時歸零');
    });

    suite.test('UI_2D 層：遞迴設到所有子孫（含延後建立的泡泡與其 Text 子節點）', () => {
        // 只用到 layer 與 children，以一般物件組樹，避開 cc stub 沒有樹狀 API 的限制
        type Fake = { layer: number; children: Fake[] };
        const leaf = (): Fake => ({ layer: 0, children: [] });
        const bubble: Fake = { layer: 0, children: [leaf()] };
        const root: Fake = { layer: 0, children: [{ layer: 0, children: [leaf(), leaf()] }, bubble] };
        setLayerRecursive(root as unknown as Node, 5);
        const all: Fake[] = [];
        const walk = (n: Fake): void => {
            all.push(n);
            n.children.forEach(walk);
        };
        walk(root);
        assert.equals(6, all.length);
        assert.equals(5, Math.min(...all.map((n) => n.layer)));
        assert.equals(5, Math.max(...all.map((n) => n.layer)));
    });

    suite.test('框色：女粉紅 FF7DAF、男淺藍 78BEFF，資料檔與規則一致', () => {
        assert.equals('255,125,175', frameRgb(STREET_CIVILIAN_DATA.frameColor.F).join(','));
        assert.equals('120,190,255', frameRgb(STREET_CIVILIAN_DATA.frameColor.M).join(','));
        assert.equals('255,125,175', frameRgb('FF7DAF').join(','));
    });

    suite.test('資料：每位市民都有真實武將 Q 頭圖、性別與稀有度合法', () => {
        assert.isTrue(STREET_CIVILIAN_DATA.civilians.length > 0, '至少要有一位市民');
        const ids = new Set<string>();
        for (const c of STREET_CIVILIAN_DATA.civilians) {
            assert.isFalse(ids.has(c.id), `重複的 id：${c.id}`);
            ids.add(c.id);
            assert.isTrue(c.gender === 'M' || c.gender === 'F', `性別不合法：${c.id}`);
            assert.isTrue(c.rarity in DS3_RARITY_PILL_BG, `稀有度不合法：${c.id}`);
            const png = resolve(ASSETS_RESOURCES, 'sprites', 'generals', 'qhead', `${c.id}_qhead.png`);
            assert.isTrue(existsSync(png), `缺 Q 頭圖：${c.id}`);
            assert.equals(`sprites/generals/qhead/${c.id}_qhead/texture`, qheadTexturePath(c.id));
        }
    });

    suite.test('資料：台詞非空、為白話，且不含「AI」「系統」字樣', () => {
        for (const c of STREET_CIVILIAN_DATA.civilians) {
            assert.isTrue(c.lines.length > 0, `台詞為空：${c.id}`);
            for (const line of c.lines) {
                assert.isTrue(line.trim().length > 0, `空白台詞：${c.id}`);
                assert.isFalse(/AI|系統/.test(line), `玩家可見文字不可出現 AI／系統：${line}`);
            }
        }
    });

    return suite;
}

if (require.main === module) {
    createLifeStreetCivilianSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                const mark = r.passed ? 'PASS' : 'FAIL';
                console.log(`[${mark}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
