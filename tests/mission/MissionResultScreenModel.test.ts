/**
 * MissionResultScreenModel.test.ts — 任務回報的內容與排版（PROG-2-12393）
 *
 * Unity 對照：對 ViewModel 與排版表寫 EditMode 測試，不開場景。
 */
import { assert, TestSuite } from '../TestRunner';
import type { HallMissionReportCardWithLine } from '../../assets/scripts/core/mission/MissionReactionCards';
import { missionTextKey } from '../../assets/scripts/core/mission/MissionTextKeys';
import { missionResultLayout } from '../../assets/scripts/ui/mission/MissionResultLayout';
import { buildMissionResultScreen, type MissionResultContext } from '../../assets/scripts/ui/mission/MissionResultModel';

const ctx: MissionResultContext = { season: 6, statsOf: () => ({ pol: 95 }) };
const card = (over: Partial<HallMissionReportCardWithLine> = {}): HallMissionReportCardWithLine => ({
    missionId: 'M1', title: '倉廩點查', generalId: 'cao-cao', generalName: '曹操', tier: 'success', line: '辦妥了。', friendship: 0,
    gains: { grain: 35, gold: 0, silver: 0, generalExp: 12 }, keyStats: { pol: 1 }, officerExp: 3, fame: 0, story: '補上了一部分糧。', ...over,
});
const build = (cards: HallMissionReportCardWithLine[], i = 0, c = ctx) => buildMissionResultScreen(cards, i, c)!;

export function createMissionResultScreenModelSuite(): TestSuite {
    const suite = new TestSuite('MissionResultScreenModel（任務回報 PROG-2-12393）');

    suite.test('只列有變動的項目；損失和受傷標紅', () => {
        assert.equals('+35 糧草,+12 曹操經驗,+3 官職經驗', build([card()]).gains.map((g) => `${g.value} ${g.label}`).join(','));
        const bad = build([card({ tier: 'disaster', gains: { grain: -1200, gold: 0, silver: 0, generalExp: 0 }, officerExp: 0, friendship: -2, injuredSeasons: 2 })]);
        assert.equals('−1,200 糧草,−2 曹操交情,休養 2 季 曹操受傷', bad.gains.map((g) => `${g.value} ${g.label}`).join(','));
        assert.isTrue(bad.gains.every((g) => g.tone === 'short'));
    });

    suite.test('扣名聲：寫扣多少', () => {
        const fame = build([card({ tier: 'disaster', fame: -3 })]).gains.find((g) => g.label === '名聲')!;
        assert.equals('−3/short', `${fame.value}/${fame.tone}`);
    });

    suite.test('印章和按鈕依結果不同', () => {
        const of = (over: Partial<HallMissionReportCardWithLine>): string => { const v = build([card(over)]); return `${v.stamp}/${v.go}`; };
        assert.equals('大成功/收下', of({ tier: 'critical' }));
        assert.equals('成功/收下', of({}));
        assert.equals('沒辦成/知道了', of({ tier: 'fail' }));
        assert.equals('搞砸了/先去休息吧', of({ tier: 'disaster', injuredSeasons: 1 }));
        assert.equals('搞砸了/知道了', of({ tier: 'disaster' }), '沒受傷就不叫他休息');
    });

    suite.test('一季多件：寫第幾件；最後一件沒有「全部收下」', () => {
        const cards = [card(), card({ tier: 'fail' }), card()];
        assert.equals('第 1 件，共 3 件|全部收下|收下，看下一件', [build(cards).progress, build(cards).all, build(cards).go].join('|'));
        assert.equals('看下一件', build(cards, 1).go);
        assert.equals('|收下', [build(cards, 2).all, build(cards, 2).go].join('|'));
        assert.equals('', build([card()]).progress);
        assert.equals(null, buildMissionResultScreen(cards, 3, ctx));
    });

    suite.test('經過：有譯文用譯文，沒有就顯示中文；舊回報卡沒有新欄位也能開', () => {
        const key = missionTextKey.story('補上了一部分糧。');
        assert.equals('Some grain is back.', build([card()], 0, { ...ctx, tr: (k) => (k === key ? 'Some grain is back.' : k) }).story);
        assert.equals('補上了一部分糧。', build([card()], 0, { ...ctx, tr: (k) => k }).story);
        const old = build([card({ story: undefined, fame: undefined, officerExp: undefined, keyStats: undefined, scene: undefined })]);
        assert.equals('', old.story);
        assert.equals(2, old.gains.length);
        assert.isTrue(old.scene.length > 0);
    });

    suite.test('連續任務標籤', () => {
        assert.equals('連續任務 1/3', build([card({ chain: { depth: 1, total: 3, completed: false } })]).tag);
        assert.equals('連續任務完結！', build([card({ chain: { depth: 3, total: 3, completed: true } })]).tag);
    });

    suite.test('排版：橫直屏、0～8 格獎勵都不重疊、不出卡片', () => {
        for (const [w, h] of [[1920, 886], [1920, 1080], [2400, 1080], [780, 1688], [1080, 1920]]) {
            for (let n = 0; n <= 8; n++) for (const lines of [0, 1, 3]) for (const next of [false, true]) {
                const L = missionResultLayout(w, h, n, lines, next);
                const name = `${w}x${h} ${n} 格 ${lines} 行`;
                const all = [L.avatar, L.stamp, L.name, L.bubble, ...L.gains, L.go, ...(lines ? [L.story] : []), ...(L.all ? [L.all] : [])];
                assert.equals(n, L.gains.length);
                assert.isTrue(L.card.y >= 120 && L.card.y + L.card.h <= L.h, `${name} 卡片出界`);
                all.forEach((a, i) => {
                    assert.isTrue(a.x >= L.card.x && a.y >= L.card.y && a.x + a.w <= L.card.x + L.card.w + 0.5 && a.y + a.h <= L.card.y + L.card.h, `${name} 第 ${i} 塊出卡片`);
                    all.slice(i + 1).forEach((b, k) => assert.isFalse(
                        a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5, `${name} 第 ${i} 塊壓到第 ${i + k + 1} 塊`));
                });
            }
        }
    });

    return suite;
}
