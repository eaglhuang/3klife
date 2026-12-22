/**
 * LifeVenueNightFill.test.ts — 時段換到「夜」店內人數、橫式大街 6 人上限（純函式）
 * 鎖住：有開門的店在晨／上午／傍晚／夜都補到 VENUE_FILL_MIN 人；人從傍晚留到夜仍有人；
 * 打烊的店（openSlots 沒有該時段）不補；大街 1／4／6／10 人時上限 6，其餘不站出來。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_LIFE_ENERGY } from '../assets/scripts/core/life/LifeEnergy';
import type { LifeData } from '../assets/scripts/core/life/types';
import { isShopOpenAt, pickVenueFill, VENUE_FILL_MIN, type VenueFillCandidate, type VenueFillInput } from '../assets/scripts/ui/life/LifeVenueFill';
import { LANDSCAPE_STREET_FIGURE_MAX, spreadLandscapeFigures } from '../assets/scripts/ui/life/LifeStreetSpread';

const ROOT = path.join(__dirname, '..');
const read = (n: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', n), 'utf8'));
const data: LifeData = {
    profiles: read('life-profile.json'), factors: read('life-factors.json'), scenes: read('life-scenes.json'), roster: read('life-roster.json'),
    energy: DEFAULT_LIFE_ENERGY,
};

/** 12 位有圖、不在大街、不在店裡的候選人 */
function candidates(n = 12): VenueFillCandidate[] {
    return Array.from({ length: n }, (_, i) => ({ id: `c${String(i).padStart(2, '0')}`, faction: 'neutral', intimacy: 50 - i, hasFigure: true }));
}

/** slotSeq＝時段 1～7 對應的序號（第 0 季第 0 日起算） */
const seqOf = (slot: number) => slot - 1;

function input(shopId: string, slot: number, inShop: string[] = [], cands = candidates()): VenueFillInput {
    return { data, quarter: 1, slotSeq: seqOf(slot), shopId, candidates: cands, inShopFigureIds: inShop, busyIds: [] };
}

export function createLifeVenueNightFillSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueNightFill (夜間店內人數／橫式大街 6 人上限)');

    suite.test('開門的店在晨、上午、傍晚、夜都補到 VENUE_FILL_MIN 人', () => {
        const cases: Array<[string, number]> = [['mkt_teahouse', 1], ['mkt_tailor', 2], ['mkt_inn', 5], ['mkt_inn', 6]];
        for (const [shopId, slot] of cases) {
            assert.isTrue(isShopOpenAt(data, shopId, slot), `${shopId} 在時段 ${slot} 應開門（資料前提）`);
            const ids = pickVenueFill(input(shopId, slot));
            assert.equals(VENUE_FILL_MIN, ids.length, `${shopId} 時段 ${slot} 應補 ${VENUE_FILL_MIN} 人`);
        }
    });

    suite.test('人從傍晚留在店裡跨到夜：店內已有的人保留，只再補到 VENUE_FILL_MIN', () => {
        const cands = candidates();
        const atDusk = pickVenueFill(input('mkt_inn', 5, [], cands));
        assert.equals(VENUE_FILL_MIN, atDusk.length);
        // 換到夜：店內原本那幾位仍在（以 inShop 表示），還沒人在店內時要補滿
        const stillIn = atDusk.slice(0, 1);
        const atNight = pickVenueFill(input('mkt_inn', 6, stillIn, cands.filter((c) => stillIn.indexOf(c.id) < 0)));
        assert.equals(VENUE_FILL_MIN - stillIn.length, atNight.length);
        assert.isTrue(stillIn.concat(atNight).length === VENUE_FILL_MIN);
    });

    suite.test('打烊的店（夜沒開門）不補人', () => {
        assert.isFalse(isShopOpenAt(data, 'mkt_grocery', 6), 'mkt_grocery 夜間應打烊（資料前提）');
        assert.equals(0, pickVenueFill(input('mkt_grocery', 6)).length);
    });

    suite.test('大街 1、4、6、10 人：上限 6，其餘不站出來（留給頭像欄）', () => {
        assert.equals(6, LANDSCAPE_STREET_FIGURE_MAX);
        for (const [n, placed] of [[1, 1], [4, 4], [6, 6], [10, 6]] as const) {
            const ids = Array.from({ length: n }, (_, i) => `s${i}`);
            const spots = spreadLandscapeFigures(ids, 1688, 780);
            assert.equals(placed, Object.keys(spots).length, `${n} 人應站出 ${placed} 位`);
            const rest = ids.filter((id) => !spots[id]);
            assert.equals(n - placed, rest.length, `${n} 人其餘要在頭像欄`);
        }
    });

    return suite;
}

