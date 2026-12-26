/**
 * LifeTheater 測試 — 30 則欄位完整、好感不超既有上限、同一天同一對最多 1 則。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { normalizeLifeTheaterData, pickTheater, markTheaterPlayed, affinityActionForTier, type TheaterPickInput } from '../assets/scripts/core/life/LifeTheater';

const ROOT = path.resolve(__dirname, '..');
const readJson = (p: string): unknown => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

export function createLifeTheaterSuite(): TestSuite {
    const suite = new TestSuite('LifeTheater');

    suite.test('30 則欄位完整', () => {
        const list = normalizeLifeTheaterData(readJson('assets/resources/data/life-theater-30.json'));
        assert.equals(list.length, 30, '應讀到 30 則');
        const ids: string[] = [];
        for (let i = 0; i < list.length; i++) {
            const t = list[i];
            assert.isFalse(ids.indexOf(t.id) >= 0, '重複 id ' + t.id);
            ids.push(t.id);
            assert.isTrue(t.sceneId.length > 0 && t.triggerKey.length > 0 && t.titleKey.length > 0, t.id + ' 缺欄');
            assert.equals(t.beatKeys.length, 3, t.id + ' 三拍');
            assert.equals(t.endings.length, 3, t.id + ' 三結局');
        }
    });

    suite.test('好感 tier 對應既有動作，且不超過每季上限（每對 2 次）', () => {
        const weights = readJson('assets/resources/data/friendship-action-weights.json') as { actions: { actionId: string; delta: number; perSeasonCap: number }[] };
        const list = normalizeLifeTheaterData(readJson('assets/resources/data/life-theater-30.json'));
        for (let i = 0; i < list.length; i++) {
            for (let j = 0; j < list[i].endings.length; j++) {
                const tier = list[i].endings[j].affinityTier;
                const action = affinityActionForTier(tier);
                if (action === null) continue;
                const hit = weights.actions.filter((a) => a.actionId === action);
                assert.equals(hit.length, 1, action + ' 應存在');
                assert.isTrue(hit[0].perSeasonCap <= 2, action + ' 每季上限超過 2');
                assert.isTrue(Math.abs(hit[0].delta) <= 2, action + ' 好感超過 ±2');
            }
        }
    });

    suite.test('同一天同一對最多 1 則', () => {
        const list = normalizeLifeTheaterData(readJson('assets/resources/data/life-theater-30.json'));
        const input: TheaterPickInput = {
            sceneId: 'mkt_street', presentIds: ['g1', 'g2'], lordPresent: true,
            relationOf: () => 'friend', killKinOf: () => false, playedPairKeysToday: [],
        };
        const first = pickTheater(list, input);
        assert.isTrue(first !== null, '第一次應可演');
        const played = markTheaterPlayed([], first!);
        const second = pickTheater(list, { ...input, playedPairKeysToday: played });
        if (second !== null) {
            assert.isFalse(second.pairKeys.indexOf(first!.pairKeys[0]) >= 0, '同日同對第二次不應再演');
        }
    });

    suite.test('主公不在場、關係不符、殺親仇人都不演', () => {
        const list = normalizeLifeTheaterData(readJson('assets/resources/data/life-theater-30.json'));
        const base: TheaterPickInput = {
            sceneId: 'mkt_bookshop', presentIds: ['g1', 'g2'], lordPresent: true,
            relationOf: () => 'peer', killKinOf: () => false, playedPairKeysToday: [],
        };
        assert.isTrue(pickTheater(list, { ...base, lordPresent: false }) === null, '主公不在場');
        assert.isTrue(pickTheater(list, { ...base, relationOf: () => 'rival' }) === null, '關係不符');
        const rivalBase: TheaterPickInput = { ...base, sceneId: 'mkt_tavern', relationOf: () => 'rival', killKinOf: () => true };
        assert.isTrue(pickTheater(list, rivalBase) === null, '殺親之仇不可演仇人類');
    });

    return suite;
}
