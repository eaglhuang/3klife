/**
 * 打聽情報存檔欄位：舊檔照讀；存檔往返仍在；過季與壞資料丟掉；不上傳；不改版號。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { normalizeFalseIntel, normalizeIntelBought } from '../assets/scripts/core/systems/IntelSave';
import { INTEL_SAVE_HELD_BACK_ROOTS } from '../assets/scripts/core/systems/IntelSaveHeldBack';
import { createPlayerSaveSnapshot, validatePlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';
import { SyncManager } from '../assets/scripts/core/systems/SyncManager';
import { unknownServerRoots } from '../assets/scripts/core/systems/SyncServerRoots';

const report = { nationId: 'wu', season: 1, tierId: 'spy', reliable: true, direction: 'hostile' as const, kinds: ['war' as const], actions: [{ kind: 'war' as const, targetNationId: 'player' }] };
const memo = { tierId: 'spy', own: ['a'], lines: ['a', 'b'], report };
const planted = { ok: true as const, nationId: 'wu', season: 1, believed: true };
const roundTrip = (v: unknown) => validatePlayerSaveSnapshot(JSON.parse(JSON.stringify(v)));
const fresh = () => createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date(0));

export function createIntelSaveSuite(): TestSuite {
    const suite = new TestSuite('IntelSave（打聽情報存檔欄位）');

    suite.test('舊檔沒有兩個欄位：讀回不多出欄位、版號不變', () => {
        const snapshot = fresh();
        const old = roundTrip(snapshot);
        assert.isTrue(old.intelBought === undefined && old.falseIntel === undefined);
        assert.equals(snapshot.schemaVersion, old.schemaVersion);
    });

    suite.test('存檔→重開仍在；換季後過期的清掉', async () => {
        const first = new GameSession();
        first.setAutoSave(false);
        assert.equals(1, first.nextSeasonIndex);
        first.intelMemo.set('1|wu', memo);
        first.falseIntel.set('wu', planted);
        const saved = roundTrip(first.createSnapshot(new Date(0)));
        const again = new GameSession();
        again.setAutoSave(false);
        await again.applySnapshot(saved);
        assert.equals(JSON.stringify(memo), JSON.stringify(again.intelMemo.get('1|wu')));
        assert.equals(true, again.falseIntel.get('wu')?.believed);
        await again.advanceSeason();
        assert.equals(0, again.intelMemo.size + again.falseIntel.size);
        await again.advanceSeason(); // 假消息的結果再留一季給出征用
        const later = again.createSnapshot(new Date(0));
        assert.isTrue(later.intelBought === undefined && later.falseIntel === undefined);
    });

    suite.test('欄位壞掉不擋讀檔；過季資料丟掉', async () => {
        assert.equals(0, normalizeIntelBought([null, 3, {}, { ...memo, lines: 5 }, { ...memo, report: { ...report, actions: [null] } }], 1).length);
        assert.equals(0, normalizeFalseIntel('x', 1).length + normalizeFalseIntel([null, { nationId: 'wu' }], 1).length);
        assert.equals(0, normalizeIntelBought([memo], 2).length + normalizeFalseIntel([planted], 2).length);
        const session = new GameSession();
        session.setAutoSave(false);
        const base = session.createSnapshot(new Date(0));
        await session.applySnapshot(roundTrip({ ...base, intelBought: 'broken', falseIntel: [7] }));
        assert.equals(0, session.intelMemo.size + session.falseIntel.size);
    });

    suite.test('不上傳：兩欄在只留本機清單，也不在伺服器認得的欄位裡', () => {
        assert.equals('intelBought,falseIntel', INTEL_SAVE_HELD_BACK_ROOTS.join());
        assert.equals('intelBought,falseIntel', unknownServerRoots({ intelBought: [], falseIntel: [] }).join());
        const sync = new SyncManager() as unknown as { withoutHeldBack(save: object, roots: readonly string[]): object };
        const sent = sync.withoutHeldBack({ ...fresh(), intelBought: [memo], falseIntel: [planted] }, INTEL_SAVE_HELD_BACK_ROOTS);
        assert.isTrue(!('intelBought' in sent) && !('falseIntel' in sent), '送出的內容不含兩欄');
        const loader = (require('fs') as typeof import('fs')).readFileSync('assets/scripts/core/managers/ServiceLoader.ts', 'utf8');
        assert.isTrue(/unionHeldBackRoots\(FIRST_YEAR_SAVE_HELD_BACK_ROOTS, INTEL_SAVE_HELD_BACK_ROOTS\)/.test(loader), '要接進同步的只留本機清單');
    });

    return suite;
}
