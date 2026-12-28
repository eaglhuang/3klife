/**
 * FirstYearSaveFlag.test.ts — 存檔標記 firstYearRework：認一次就記住、舊檔照原判斷、伺服器認得前不上傳
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { newGame, withFlag } from './FirstYearSpringStreet.test';
import { CloudSaveSync } from '../assets/scripts/core/managers/CloudSaveSync';
import { FIRST_YEAR_SAVE_HELD_BACK_ROOTS } from '../assets/scripts/core/systems/FirstYearSaveHeldBack';

/** 六少年畢業後的樣子：名冊裡沒有「待入學」的少年了 */
const graduated = (snapshot: any) => ({
    ...snapshot,
    roster: snapshot.roster.map((g: any) => ({ ...g, hiddenFlags: [] })),
});

export function createFirstYearSaveFlagSuite(): TestSuite {
    const suite = new TestSuite('FirstYearSaveFlag');

    suite.test('新版開局的存檔帶標記；少年畢業、讀回後仍算新版', () => withFlag(true, async () => {
        const session = await newGame();
        const saved = session.createSnapshot();
        assert.equals(true, saved.firstYearRework);
        await session.applySnapshot(graduated(saved));
        assert.isTrue(session.isReworkSave());
        assert.equals(true, session.createSnapshot().firstYearRework);
    }));

    suite.test('沒有標記的舊檔一律舊流程：名冊再像新流程也不補記', () => withFlag(true, async () => {
        const session = await newGame();
        const { firstYearRework: _drop, ...old } = session.createSnapshot();
        await session.applySnapshot(old);
        assert.isFalse(session.isReworkSave());
        assert.equals(undefined, session.createSnapshot().firstYearRework);
        await session.applySnapshot(graduated(old));
        assert.isFalse(session.isReworkSave());
        assert.equals(undefined, session.createSnapshot().firstYearRework);
    }));

    suite.test('舊檔只有兩位待入學：不寫永久標記，念完就回舊流程', () => withFlag(true, async () => {
        const session = await newGame();
        const two = session.createSnapshot() as any;
        delete two.firstYearRework;
        let kept = 0;
        for (const g of two.roster) if (g.hiddenFlags?.includes('needs-academy') && ++kept > 2) g.hiddenFlags = [];
        assert.isTrue(kept > 2, '前提：開局至少三位待入學');
        await session.applySnapshot(two);
        assert.isFalse(session.isReworkSave(), '沒有標記就是舊流程');
        assert.equals(undefined, session.createSnapshot().firstYearRework);
        await session.applySnapshot(graduated(session.createSnapshot()));
        assert.isFalse(session.isReworkSave());
    }));

    suite.test('只認布林 true；總開關關掉時不作用但標記留著', async () => {
        let saved: any;
        await withFlag(true, async () => { saved = (await newGame()).createSnapshot(); });
        await withFlag(true, async () => {
            const session = await newGame();
            await session.applySnapshot(graduated({ ...saved, firstYearRework: 'yes' }));
            assert.isFalse(session.isReworkSave());
        });
        await withFlag(false, async () => {
            const session = await newGame();
            await session.applySnapshot(saved);
            assert.isFalse(session.isReworkSave());
            assert.equals(true, session.createSnapshot().firstYearRework);
        });
    });

    suite.test('同步伺服器認得前，標記不上傳', () => {
        assert.isTrue(FIRST_YEAR_SAVE_HELD_BACK_ROOTS.includes('firstYearRework'));
        const loader = readFileSync(join(__dirname, '../assets/scripts/core/managers/ServiceLoader.ts'), 'utf8');
        assert.contains(loader, 'unionHeldBackRoots(FIRST_YEAR_SAVE_HELD_BACK_ROOTS, ');
    });

    suite.test('雲端衝突：同一局才把本機標記補回，別局的舊檔不貼', async () => {
        const merged = async (serverGame: string) => {
            let applied: any;
            const sync = { setHeldBackRoots: () => undefined, syncDelta: async () => ({ status: 'skipped' }), syncFull: async () => ({ status: 'skipped' }) };
            const session = { applySnapshot: async (s: any) => { applied = s; } };
            const cloud = new CloudSaveSync(sync as never, session as never, () => undefined, () => FIRST_YEAR_SAVE_HELD_BACK_ROOTS);
            (cloud as any).lastLocal = { npcPlayerId: 'npc-a', firstYearRework: true };
            await cloud.onConflictResolved({ status: 'server-wins', snapshot: { npcPlayerId: serverGame } } as never);
            return applied;
        };
        assert.equals(true, (await merged('npc-a')).firstYearRework);
        assert.equals(undefined, (await merged('npc-b')).firstYearRework);
    });

    suite.test('雲端衝突：坐騎、活教官、當季紀錄只補回同一局，不會帶進別局', async () => {
        const local: Record<string, unknown> = {
            cityExtra: { luoyang: { s: 1 } }, livingInstructors: ['cao-cao'], mounts: [{ id: 'red-hare', y: 190 }], prisonerFameClaimed: ['cao-cao'],
            lastBattleClaimId: 'claim-1', lifeStreetDay: { season: 3 }, friendshipSeason: { season: 3 },
        };
        const merged = async (serverGame: string): Promise<Record<string, unknown>> => {
            let applied: any;
            const sync = { setHeldBackRoots: () => undefined, syncDelta: async () => ({ status: 'skipped' }), syncFull: async () => ({ status: 'skipped' }) };
            const cloud = new CloudSaveSync(sync as never, { applySnapshot: async (s: any) => { applied = s; } } as never, () => undefined);
            (cloud as any).lastLocal = { npcPlayerId: 'npc-a', ...local };
            await cloud.onConflictResolved({ status: 'server-wins', snapshot: { npcPlayerId: serverGame } } as never);
            return applied;
        };
        const same = await merged('npc-a');
        const other = await merged('npc-b');
        for (const key of Object.keys(local)) {
            assert.equals(JSON.stringify(local[key]), JSON.stringify(same[key]), `同一局補回 ${key}`);
            assert.equals(undefined, other[key], `別局不補 ${key}`);
        }
    });

    return suite;
}
