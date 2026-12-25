/**
 * 大牢「招降」連按與重擲。已裁定的規則：第一次不必先探望；失敗後要再探望一次才能再勸。
 *
 * aff1642871：連按與依序按都能再擲。0f290d0193：連按已擋，依序按仍能再擲（權威端缺檢查）。
 *
 * 真的：PrisonCellPanel、PrisonCellController、GameSession、PlayerSaveService。
 * 假的：俘虜資料、亂數、畫面宿主、儲存後端（用 setTimeout 模擬 IndexedDB）。
 */
import { assert, TestSuite } from '../TestRunner';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

class SlowStorage extends MemoryStorageAdapter {
    async set<T>(key: string, value: T): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 2));
        await super.set(key, value);
    }
}

async function rig(rolls: number[] = [0.999, 0]) {
    const { PrisonCellPanel } = require('../../assets/scripts/ui/core/PrisonCellPanel');
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new SlowStorage()));
    (session as any)._prison = {
        ...session.prison,
        prisoners: [{
            targetUid: 'p1', targetName: '俘虜甲', visits: 0, yieldPerSeason: { intel: 5, resource: 50 }, imprisonedSeason: 0,
            target: { id: 'p1', name: '俘虜甲', faction: 'enemy', gender: '男', cha: 50, int: 50, pol: 50, luk: 50, str: 80, lea: 80, hp: 100, sp: 100 },
        }],
    };
    // 預設：第一擲必失敗、第二擲必成功
    let used = 0;
    session.setRandomSource(() => rolls[used++] ?? 0.999);
    const panel: any = new PrisonCellPanel({
        session,
        grantGold: () => undefined,
        mountHost: async () => ({ node: { active: false }, binder: null }),
        bringToFront: () => undefined,
    });
    await panel.open();
    const recruit = (): Promise<void> => panel._rowAction(0, (uid: string) => panel._controller.recruit(uid));
    return {
        recruit,
        visit: () => session.visitPrisoner('p1'),
        rolls: () => used,
        joined: () => session.roster.some((g) => g.id === 'p1'),
    };
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 1));

export function createPrisonRecruitDoubleClickReproSuite(): TestSuite {
    const suite = new TestSuite('待修重現：大牢招降連按兩次');

    suite.test('對照組 按一次：擲 1 次，失敗仍在牢裡', async () => {
        const r = await rig();
        await r.recruit();
        assert.equals(1, r.rolls());
        assert.equals(false, r.joined());
    });

    suite.test('連按兩次：沒再探望，只能擲 1 次', async () => {
        const r = await rig();
        const first = r.recruit();
        await tick();
        await Promise.all([first, r.recruit()]);
        console.log(`    連按兩次 rolls=${r.rolls()} joined=${r.joined()}`);
        assert.equals(1, r.rolls());
        assert.equals(false, r.joined());
    });

    suite.test('等第一次做完再按：沒再探望，也只能擲 1 次（權威端缺檢查）', async () => {
        const r = await rig();
        await r.recruit();
        await r.recruit();
        console.log(`    依序按兩次 rolls=${r.rolls()} joined=${r.joined()}`);
        assert.equals(1, r.rolls());
    });

    suite.test('失敗後探望一次：可以再勸', async () => {
        const r = await rig();
        await r.recruit();
        await r.visit();
        await r.recruit();
        assert.equals(2, r.rolls());
        assert.equals(true, r.joined());
    });

    suite.test('探望一次只換一次機會：再失敗後沒探望不能勸', async () => {
        const r = await rig([0.999, 0.999, 0]);
        await r.recruit();
        await r.visit();
        await r.recruit();
        await r.recruit();
        assert.equals(2, r.rolls());
        assert.equals(false, r.joined());
    });

    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createPrisonRecruitDoubleClickReproSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
