/**
 * 【待修重現，目前會紅】大牢「招降」連按兩次：第一次失敗、存檔還沒寫完，第二次又擲一次，把人招進來。
 *
 * 程式註解寫的是「失敗需再探望才能再勸」，但 PrisonCellPanel 沒有忙碌旗標，
 * GameSession.persuadeImprisoned 也沒檢查探望次數（慢慢按第二次同樣能再擲，見最後一個案例）。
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

async function rig() {
    const { PrisonCellPanel } = require('../../assets/scripts/ui/core/PrisonCellPanel');
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new SlowStorage()));
    (session as any)._prison = {
        ...session.prison,
        prisoners: [{
            targetUid: 'p1', targetName: '俘虜甲', visits: 3, yieldPerSeason: { intel: 5, resource: 50 }, imprisonedSeason: 0,
            target: { id: 'p1', name: '俘虜甲', faction: 'enemy', gender: '男', cha: 50, int: 50, pol: 50, luk: 50, str: 80, lea: 80, hp: 100, sp: 100 },
        }],
    };
    // 第一擲必失敗、第二擲必成功
    const rolls = [0.999, 0];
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

    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createPrisonRecruitDoubleClickReproSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
