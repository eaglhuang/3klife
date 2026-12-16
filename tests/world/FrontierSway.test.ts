/**
 * 邊疆部族剪影隨事件變動（純邏輯）：涉事移向邊城、被攻變淡、無事晃動、找不到城不動、取最高等級、壞參數回預設。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import {
    DEFAULT_SWAY_PARAMS, normalizeSwayParams, planFrontierSway, pulseFactor, stepToward, swayOffset, type GradedFrontierEvent,
} from '../../assets/scripts/core/world/FrontierSway';

const homes: Record<string, { x: number; y: number }> = { xiongnu: { x: 0.5, y: 0.0 }, qiang: { x: 0.0, y: 0.5 } };
const cityPts: Record<string, { x: number; y: number }> = { yanmen: { x: 0.5, y: 0.4 }, tianshui: { x: 0.2, y: 0.5 } };
const base = { tribeIds: ['xiongnu', 'qiang'], homePt: (t: string) => homes[t] ?? null, cityPt: (c: string) => cityPts[c] ?? null };
const ev = (id: string, grade: string, over: Partial<GradedFrontierEvent['event']>): GradedFrontierEvent => ({ grade, event: { id, kind: 'raid', ...over } });

export function createFrontierSwaySuite(): TestSuite {
    const suite = new TestSuite('FrontierSway');

    suite.test('涉事：目標在原地到事發城之間，距離比例＝approachRatio，不貼到城上', () => {
        const [x] = planFrontierSway({ ...base, events: [ev('e1', 'C', { cityId: 'yanmen', actorIds: ['xiongnu'] })] });
        assert.equals('involved', x.state);
        assert.isTrue(!!x.target && Math.abs((x.target as { y: number }).y - 0.14) < 1e-9, '0.0→0.4 走 0.35＝0.14');
        assert.equals('yanmen', x.recent?.cityId ?? '');
        assert.isFalse(x.recent?.repelled ?? true);
        assert.isTrue(!!x.cityPoint && Math.abs(x.cityPoint.y - 0.4) < 1e-9 && Math.abs(x.cityPoint.x - 0.5) < 1e-9, '箭頭要指到被打的城本身（0.5,0.4），不是帳篷停靠點');
    });

    suite.test('被攻（部族這方 outcome=lose）：不移動、變淡一季，近況標被擊退', () => {
        const [x] = planFrontierSway({ ...base, events: [ev('e1', 'B', { cityId: 'yanmen', actorIds: ['xiongnu'], outcome: 'lose' })] });
        assert.equals('repelled', x.state);
        assert.isTrue(x.target === null);
        assert.equals(DEFAULT_SWAY_PARAMS.fadedAlpha, x.alpha);
        assert.isTrue(x.recent?.repelled === true);
    });

    suite.test('沒有牽涉事件：idle、不移動、不變淡、沒有近況', () => {
        const plans = planFrontierSway({ ...base, events: [ev('e1', 'A', { cityId: 'yanmen', actorIds: ['cao_cao'] })] });
        plans.forEach((p) => {
            assert.equals('idle', p.state);
            assert.isTrue(p.target === null && p.recent === null);
            assert.equals(1, p.alpha);
        });
    });

    suite.test('找不到城座標、沒有事發城、沒有部族原地：一律視為沒事件（不丟例外）', () => {
        const plans = planFrontierSway({
            ...base,
            tribeIds: ['xiongnu', 'qiang', 'ghost'],
            events: [ev('e1', 'S', { cityId: 'nowhere', actorIds: ['xiongnu'] }), ev('e2', 'S', { actorIds: ['qiang'] }), ev('e3', 'S', { cityId: 'yanmen', actorIds: ['ghost'] })],
        });
        plans.forEach((p) => assert.equals('idle', p.state));
    });

    suite.test('同族多事件取最高等級；同級取 id 字母序小者（穩定）', () => {
        const events = [
            ev('b', 'C', { cityId: 'yanmen', actorIds: ['xiongnu'] }),
            ev('a', 'A', { cityId: 'tianshui', actorIds: ['xiongnu'] }),
            ev('c', 'A', { cityId: 'yanmen', actorIds: ['xiongnu'] }),
        ];
        const [x] = planFrontierSway({ ...base, events });
        assert.equals('tianshui', x.recent?.cityId ?? '');
        const [y] = planFrontierSway({ ...base, events: events.slice().reverse() });
        assert.equals('tianshui', y.recent?.cityId ?? '', '順序顛倒結果相同');
    });

    suite.test('subjectIds 含部族 id 也算涉事', () => {
        const [x] = planFrontierSway({ ...base, events: [ev('e1', 'D', { cityId: 'yanmen', subjectIds: ['xiongnu'] })] });
        assert.equals('involved', x.state);
    });

    suite.test('晃動幅度在 JSON 範圍內；各族相位錯開；亮一下只在到位後的區間；stepToward 到點即停', () => {
        const p = normalizeSwayParams(JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'frontier-sway.provisional.json'), 'utf8')));
        for (let t = 0; t < 12; t += 0.37) {
            const o = swayOffset(0, t, p);
            assert.isTrue(Math.abs(o.x) <= p.swayPx + 1e-9 && Math.abs(o.y) <= p.swayPx + 1e-9, `t=${t}`);
        }
        assert.isTrue(swayOffset(0, 1, p).x !== swayOffset(1, 1, p).x, '相位錯開');
        assert.equals(1, pulseFactor(-0.1, p));
        assert.equals(1, pulseFactor(p.pulseSec + 0.1, p));
        assert.isTrue(pulseFactor(p.pulseSec / 2, p) > 1);
        assert.equals(1, stepToward(0.9, 1, 5, 1.2));
        assert.equals(0, stepToward(0.1, 0, 5, 1.0));
        assert.isTrue(Math.abs(stepToward(0, 1, 0.6, 1.2) - 0.5) < 1e-9);
    });

    suite.test('參數壞值回預設、極端值夾住；JSON 檔本身合法', () => {
        const bad = normalizeSwayParams({ approachRatio: 'x', swayPx: 999, fadedAlpha: -3, pulseSec: NaN });
        assert.equals(DEFAULT_SWAY_PARAMS.approachRatio, bad.approachRatio);
        assert.equals(12, bad.swayPx);
        assert.equals(0.1, bad.fadedAlpha);
        assert.equals(DEFAULT_SWAY_PARAMS.pulseSec, bad.pulseSec);
        assert.equals(DEFAULT_SWAY_PARAMS.approachRatio, normalizeSwayParams(null).approachRatio);
        const file = normalizeSwayParams(JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'frontier-sway.provisional.json'), 'utf8')));
        assert.equals(DEFAULT_SWAY_PARAMS.approachRatio, file.approachRatio);
    });

    return suite;
}
