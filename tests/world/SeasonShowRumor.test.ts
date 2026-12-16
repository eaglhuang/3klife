/**
 * SeasonShowRumor 單元測試（PROG-2-12208）
 * 確定性、僅 C 級且 C<0.5、S/A/B/D 永不失真、失真機率大致符合、子虛烏有每季上限、揭曉一定發生
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { distortProbability, hashString, isRumorEligible, makeRng, parseRumorParams, planRumors, resolveDueRumors, rumorSeed, RumorCandidate } from '../../assets/scripts/core/world/SeasonShowRumor';
import type { RumorRecord, ShowGrade } from '../../assets/scripts/core/world/SeasonShowTypes';

const DATA = path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'season-show-grading.json');
const params = () => parseRumorParams(JSON.parse(fs.readFileSync(DATA, 'utf8')));

function cand(id: string, grade: ShowGrade, c: number, extra: Record<string, unknown> = {}): RumorCandidate {
    return {
        graded: { event: { id, kind: 'raid', cityId: 'far', outcome: 'win', quantity: 1000, actorIds: ['lord-a', 'lord-b'], ...extra }, grade, ruleId: 't' },
        credibility: c,
    };
}
const ctx = (saveId = 'save-1', season = 12) => ({ saveId, season, params: params(), swapPool: ['lord-a', 'lord-b', 'lord-c', 'lord-d'] });

export function createSeasonShowRumorSuite(): TestSuite {
    const suite = new TestSuite('SeasonShowRumor');

    suite.test('種子與亂數確定性：同輸入同結果，不同事件／季／存檔不同', () => {
        assert.equals(rumorSeed('s', 1, 'e'), rumorSeed('s', 1, 'e'));
        assert.notEquals(rumorSeed('s', 1, 'e'), rumorSeed('s', 2, 'e'));
        assert.notEquals(rumorSeed('s', 1, 'e'), rumorSeed('t', 1, 'e'));
        assert.notEquals(rumorSeed('s', 1, 'e'), rumorSeed('s', 1, 'f'));
        assert.equals(hashString('abc'), hashString('abc'));
        const a = makeRng(42), b = makeRng(42);
        for (let i = 0; i < 20; i++) {
            const x = a();
            assert.equals(x, b());
            assert.isTrue(x >= 0 && x < 1);
        }
    });

    suite.test('資格：只有 C 級且 C<0.5；S/A/B/D 一律不是', () => {
        const p = params();
        assert.isTrue(isRumorEligible(cand('e', 'C', 0.49), p));
        assert.isFalse(isRumorEligible(cand('e', 'C', 0.5), p));
        for (const g of ['S', 'A', 'B', 'D'] as ShowGrade[]) assert.isFalse(isRumorEligible(cand('e', g, 0.05), p));
        const plan = planRumors((['S', 'A', 'B', 'D'] as ShowGrade[]).map((g) => cand(`e-${g}`, g, 0.05)), ctx());
        assert.lengthEquals(0, plan.records);
    });

    suite.test('失真機率 = (1−C)×0.4', () => {
        const p = params();
        assert.isTrue(Math.abs(distortProbability(0.05, p) - 0.38) < 1e-9);
        assert.isTrue(Math.abs(distortProbability(0.3, p) - 0.28) < 1e-9);
    });

    suite.test('確定性：同季重播結果逐位相同，輸入順序不影響', () => {
        const list = Array.from({ length: 30 }, (_, i) => cand(`ev-${i}`, 'C', 0.05));
        const a = planRumors(list, ctx());
        const b = planRumors(list.slice().reverse(), ctx());
        assert.equals(JSON.stringify(a.records), JSON.stringify(b.records));
        const c = planRumors(list, ctx('other-save'));
        assert.notEquals(JSON.stringify(a.records), JSON.stringify(c.records));
    });

    suite.test('大量樣本：失真率約 38%（C=0.05），子虛烏有每季最多 1 件，失真紀錄欄位自洽', () => {
        let distorted = 0, total = 0;
        for (let season = 1; season <= 40; season++) {
            const list = Array.from({ length: 25 }, (_, i) => cand(`ev-${i}`, 'C', 0.05));
            const plan = planRumors(list, ctx('save-x', season));
            assert.isTrue(plan.records.filter((r) => r.distort === 'fabricated').length <= 1);
            for (const r of plan.records) {
                total++;
                assert.isTrue(r.resolveAtSeason === season + 1 || r.resolveAtSeason === season + 2);
                if (r.distort) distorted++;
                if (r.distort === 'fabricated') assert.isTrue(r.truthEventId === undefined);
                else assert.equals(r.sourceEventId, r.truthEventId);
                if (r.distort === 'flip') assert.equals('lose', r.claimedParams.outcome);
                if (r.distort === 'swap') assert.isFalse(['lord-a', 'lord-b'].includes(r.claimedParams.swapTo as string));
                if (r.distort === 'inflate') assert.isTrue((r.claimedParams.quantity as number) >= 1300 && (r.claimedParams.quantity as number) <= 2000);
            }
        }
        const rate = distorted / total;
        assert.inRange(rate, 0.3, 0.45);
    });

    suite.test('缺少可失真素材時退回可用種類；高可信度不失真但仍留如實紀錄', () => {
        const only = planRumors([cand('x', 'C', 0.0, { outcome: undefined, quantity: undefined, actorIds: [] })], {
            ...ctx(), params: { ...params(), distortFactor: 1 },
        });
        assert.equals('fabricated', only.records[0].distort);
        const none = planRumors([cand('y', 'C', 0.0, { outcome: undefined, quantity: undefined, actorIds: [] }),
            cand('z', 'C', 0.0, { outcome: undefined, quantity: undefined, actorIds: [] })], { ...ctx(), params: { ...params(), distortFactor: 1 } });
        assert.equals(1, none.records.filter((r) => r.distort === 'fabricated').length);
        assert.equals(1, none.records.filter((r) => r.distort === null).length);
        const plan = planRumors([cand('ok', 'C', 0.49)], { ...ctx(), params: { ...params(), distortFactor: 0 } });
        assert.equals(null, plan.records[0].distort);
        assert.equals('ok', plan.byEventId.get('ok')!.truthEventId);
    });

    suite.test('揭曉：到期一定蓋章，如實為證、失真為訛，未到期保留', () => {
        const mk = (id: string, at: number, distort: RumorRecord['distort']): RumorRecord => ({
            rumorId: id, season: 5, sourceEventId: id, distort, claimedText: 'k', claimedParams: {}, resolveAtSeason: at,
        });
        const { due, remaining } = resolveDueRumors([mk('a', 6, null), mk('b', 6, 'flip'), mk('c', 7, 'fabricated'), mk('d', 8, null)], 7);
        assert.equals(3, due.length);
        assert.equals('confirmed', due[0].verdict);
        assert.equals('refuted', due[1].verdict);
        assert.equals('refuted', due[2].verdict);
        assert.equals(1, remaining.length);
        assert.equals('d', remaining[0].rumorId);
        // 一季季末跑完所有 pending 最終都會被揭曉
        const later = resolveDueRumors(remaining, 8);
        assert.equals(1, later.due.length);
        assert.equals(0, later.remaining.length);
    });

    suite.test('壞參數丟明確錯誤', () => {
        assert.throws(() => parseRumorParams(null));
        const good = JSON.parse(fs.readFileSync(DATA, 'utf8'));
        good.rumor.kinds = ['flip', 'nope'];
        assert.throws(() => parseRumorParams(good));
    });

    return suite;
}
