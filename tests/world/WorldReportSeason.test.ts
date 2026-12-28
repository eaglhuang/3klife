/**
 * 本季戰報挑選測試：0 場不跳、1 場、5 場以上（headline＋rest）、同 warId 合併、上季事件排除。
 * 假資料只放在這支測試裡，正式碼不得引用。
 */
import { assert, TestSuite } from '../TestRunner';
import type { LordWorldEvent, WorldWar } from '../../assets/scripts/core/world/WorldEventContract';
import { pickSeasonReport } from '../../assets/scripts/core/world/WorldReportSeason';

const lords: Record<string, string> = { a: '甲家', b: '乙家', c: '丙家', d: '丁家', e: '戊家', f: '己家', player: '我方' };
const cities: Record<string, string> = { c1: '城一', c2: '城二', c3: '城三', c4: '城四', c5: '城五', c6: '城六' };
const names = {
    lordName: (id: string): string | undefined => lords[id],
    cityName: (id: string): string | undefined => cities[id],
};

const ev = (e: Partial<LordWorldEvent> & Pick<LordWorldEvent, 'season' | 'kind' | 'lordId'>): LordWorldEvent => ({ ...e });

/** 一場完整戰事：宣戰、戰鬥、結束（同 warId） */
function war(warId: string, season: number, att: string, def: string, city: string, outcome: LordWorldEvent['outcome']): LordWorldEvent[] {
    return [
        ev({ season, kind: 'warDeclared', lordId: att, targetLordId: def, cityId: city, warId }),
        ev({ season, kind: 'battle', lordId: att, targetLordId: def, cityId: city, warId }),
        ev({ season, kind: 'warEnded', lordId: att, targetLordId: def, cityId: city, warId, outcome }),
    ];
}

export function createWorldReportSeasonSuite(): TestSuite {
    const suite = new TestSuite('WorldReportSeason');

    suite.test('0 場：不跳，回 show=false、headline=null、rest 空', () => {
        const evs = [ev({ season: 3, kind: 'gift', lordId: 'a', targetLordId: 'b' }), ev({ season: 3, kind: 'lordFell', lordId: 'c' })];
        const r = pickSeasonReport(evs, 3, names);
        assert.equals(false, r.show);
        assert.equals(null, r.headline);
        assert.equals(0, r.rest.length);
    });

    suite.test('0 場：空清單也不跳', () => {
        const r = pickSeasonReport([], 1, names);
        assert.equals(false, r.show);
    });

    suite.test('1 場：headline 有值，rest 空', () => {
        const r = pickSeasonReport(war('w1', 2, 'a', 'b', 'c1', 'repelled'), 2, names);
        assert.equals(true, r.show);
        assert.equals('w1', r.headline!.warId);
        assert.equals('甲家', r.headline!.attackerName);
        assert.equals('乙家', r.headline!.defenderName);
        assert.equals('城一', r.headline!.cityName);
        assert.equals(0, r.rest.length);
    });

    suite.test('5 場以上：挑有城易主者當 headline，其餘每場一筆進 rest', () => {
        const evs: LordWorldEvent[] = [
            ...war('w1', 4, 'a', 'b', 'c1', 'withdrawn'),
            ...war('w2', 4, 'b', 'c', 'c2', 'repelled'),
            ...war('w3', 4, 'c', 'd', 'c3', 'peace'),
            ...war('w4', 4, 'd', 'e', 'c4', 'withdrawn'),
            // w5：有城易主，原順序在後，仍應排第一
            ...war('w5', 4, 'e', 'f', 'c5', 'captured'),
            ev({ season: 4, kind: 'cityCaptured', lordId: 'e', targetLordId: 'f', cityId: 'c5', warId: 'w5' }),
            ...war('w6', 4, 'f', 'a', 'c6', 'repelled'),
        ];
        const wars: WorldWar[] = [
            { warId: 'w2', attackerId: 'b', defenderId: 'c', cityId: 'c2', startSeason: 4, attackerTroops: 0, officerIds: [], allies: [], rounds: [{ season: 4, attackerLoss: 10, defenderLoss: 3 }] } as unknown as WorldWar,
        ];
        const r = pickSeasonReport(evs, 4, names, wars);
        assert.equals(true, r.show);
        assert.equals('w5', r.headline!.warId);
        assert.equals(true, r.headline!.captured);
        assert.equals(5, r.rest.length);
        // 無城易主的場次：折損合計大者在前（w2 有折損 13，其餘沒有），其餘照原順序
        assert.equals('w2', r.rest[0].warId);
        assert.equals(13, r.rest[0].losses!.attacker + r.rest[0].losses!.defender);
        assert.equals('w1,w3,w4,w6', r.rest.slice(1).map((x) => x.warId).join(','));
    });

    suite.test('同 warId 合併成一場，captured 與 lordFell 由整組判斷', () => {
        const evs: LordWorldEvent[] = [
            ...war('w1', 5, 'a', 'b', 'c1', 'captured'),
            ev({ season: 5, kind: 'cityCaptured', lordId: 'a', targetLordId: 'b', cityId: 'c1', warId: 'w1' }),
            ev({ season: 5, kind: 'lordFell', lordId: 'b', warId: 'w1' }),
        ];
        const r = pickSeasonReport(evs, 5, names);
        assert.equals(true, r.show);
        assert.equals(0, r.rest.length);
        assert.equals(true, r.headline!.captured);
        assert.equals(true, r.headline!.lordFell);
    });

    suite.test('上季與其他季事件排除', () => {
        const evs: LordWorldEvent[] = [
            ...war('old', 2, 'a', 'b', 'c1', 'captured'),
            ev({ season: 2, kind: 'cityCaptured', lordId: 'a', targetLordId: 'b', cityId: 'c1', warId: 'old' }),
            ...war('next', 4, 'c', 'd', 'c2', 'peace'),
        ];
        const r = pickSeasonReport(evs, 3, names);
        assert.equals(false, r.show);
        const r4 = pickSeasonReport(evs, 4, names);
        assert.equals(0, r4.rest.length);
        assert.equals('next', r4.headline!.warId);
    });

    suite.test('名字或城名查不到的那場整場不顯示', () => {
        const evs: LordWorldEvent[] = [
            ...war('ok', 1, 'a', 'b', 'c1', 'repelled'),
            ...war('bad', 1, 'a', 'zz', 'c2', 'repelled'),
        ];
        const r = pickSeasonReport(evs, 1, names);
        assert.equals(true, r.show);
        assert.equals('ok', r.headline!.warId);
        assert.equals(0, r.rest.length);
    });

    suite.test('沒有 warId 的事件不成場；只有這種事件時不跳', () => {
        const r = pickSeasonReport([ev({ season: 1, kind: 'lordFell', lordId: 'a' })], 1, names);
        assert.equals(false, r.show);
    });

    suite.test('不改輸入', () => {
        const evs = war('w1', 1, 'a', 'b', 'c1', 'repelled');
        const snap = JSON.stringify(evs);
        pickSeasonReport(evs, 1, names);
        assert.equals(snap, JSON.stringify(evs));
    });

    return suite;
}
