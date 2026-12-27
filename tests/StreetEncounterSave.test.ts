/**
 * StreetEncounterSave.test.ts — 街頭奇遇狀態的存檔相容（PROG-2-12369）
 * 規則：只新增選填欄位、缺欄位有預設值、舊存檔直接能開、不升主版本、不改既有欄位。
 * 覆蓋：新局不寫欄位、舊存檔（無欄位）讀入為空狀態、來回還原、壞值讀回預設、
 *       新存檔拿掉新欄位後（＝舊版只認得舊欄位）仍能開，且其餘欄位與無欄位存檔一致。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { createStreetEncounterState, isEmptyStreetEncounterState, normalizeStreetEncounterState } from '../assets/scripts/core/life/StreetEncounterRoller';

function sessionOn(adapter: MemoryStorageAdapter, seed: number): GameSession {
    const s = new GameSession(seed);
    s.setSaveService(new PlayerSaveService(adapter));
    return s;
}
const raw = async (a: MemoryStorageAdapter) => JSON.parse(JSON.stringify(await a.get<unknown>(PLAYER_SAVE_KEY)));

export function createStreetEncounterSaveSuite(): TestSuite {
    const suite = new TestSuite('StreetEncounterSave 街頭奇遇存檔相容 (PROG-2-12369)');

    suite.test('新局為空狀態，存檔不寫 streetEncounter 欄位', async () => {
        const a = new MemoryStorageAdapter();
        const s = sessionOn(a, 21);
        s.startNewGame(21);
        assert.isTrue(isEmptyStreetEncounterState(s.streetEncounterState));
        await s.save();
        assert.equals(undefined, (await raw(a)).streetEncounter);
    });

    suite.test('舊存檔（沒有此欄位）讀入：成功且為空狀態，先前有值也會被重置', async () => {
        const a = new MemoryStorageAdapter();
        const s = sessionOn(a, 22);
        s.startNewGame(22);
        await s.save();
        const r = sessionOn(a, 22);
        const st = createStreetEncounterState(3);
        st.minorUsed = 2;
        r.setStreetEncounterState(st);
        assert.isTrue(await r.load());
        assert.isTrue(isEmptyStreetEncounterState(r.streetEncounterState));
    });

    suite.test('來回還原：計數、冷卻、婉拒、保底旗標都保留', async () => {
        const a = new MemoryStorageAdapter();
        const s = sessionOn(a, 23);
        s.startNewGame(23);
        const st = createStreetEncounterState(5);
        st.minorUsed = 3; st.majorUsed = 1; st.firstVisitDone = true; st.minorActive = ['lost_child'];
        st.lastSeenSeason = { broken_cart: 4 }; st.declinedUntil = { mystery_elder: 7 };
        s.setStreetEncounterState(st);
        await s.save();
        const r = sessionOn(a, 23);
        assert.isTrue(await r.load());
        assert.equals(JSON.stringify(st), JSON.stringify(r.streetEncounterState));
    });

    suite.test('新存檔在「只認舊欄位」的舊版下仍能開：拿掉新欄位後其餘欄位與無欄位存檔一致', async () => {
        const a1 = new MemoryStorageAdapter();
        const plain = sessionOn(a1, 24);
        plain.startNewGame(24);
        await plain.save();
        const base = await raw(a1);

        const a2 = new MemoryStorageAdapter();
        const withField = sessionOn(a2, 24);
        withField.startNewGame(24);
        const st = createStreetEncounterState(1);
        st.minorUsed = 1;
        withField.setStreetEncounterState(st);
        await withField.save();
        const next = await raw(a2);
        assert.isTrue(next.streetEncounter !== undefined);
        assert.isDefined(base.saveVersion);
        assert.equals(base.saveVersion, next.saveVersion, '版號不升');
        assert.equals(base.schemaVersion, next.schemaVersion, '版號不升');
        const stripped = { ...next };
        delete stripped.streetEncounter;
        const keys = (o: Record<string, unknown>) => Object.keys(o).sort().join(',');
        assert.equals(keys(base), keys(stripped), '既有欄位不增不減');
        // 舊版：把拿掉新欄位的存檔寫回，仍能讀
        await a2.set(PLAYER_SAVE_KEY, stripped);
        const old = sessionOn(a2, 24);
        assert.isTrue(await old.load());
        assert.isTrue(isEmptyStreetEncounterState(old.streetEncounterState));
    });

    suite.test('壞值讀回預設，不拋錯', () => {
        for (const bad of [null, 5, 'x', [], { minorUsed: -3, lastSeenSeason: { a: 'x', b: 2 }, minorActive: [1, 'ok'] }]) {
            const n = normalizeStreetEncounterState(bad);
            assert.equals(0, n.minorUsed);
        }
        const n = normalizeStreetEncounterState({ lastSeenSeason: { a: 'x', b: 2 }, minorActive: [1, 'ok'] });
        assert.equals(2, n.lastSeenSeason.b);
        assert.equals(undefined, n.lastSeenSeason.a);
        assert.equals(1, n.minorActive.length);
    });

    return suite;
}
