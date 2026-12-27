// @spec-source → D 重驗 fix3：戰鬥結束但沒走到入帳的出口，中途暫存沒清，大廳一直問要不要接回
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
const { BattleUIBridge, createBattleSceneContext } = require('../assets/scripts/battle/views/BattleUIBridge');

const flush = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };

async function run(options: { free?: boolean; noLead?: boolean; takenOver?: boolean; boom?: boolean; recordFails?: boolean; result?: string }) {
    services().initialize();
    const ctrl = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    const ctx = createBattleSceneContext();
    ctx.ctrl = ctrl;
    if (!options.noLead) ctx.pg = ctrl.state.playerGeneral;
    const bridge = new BattleUIBridge(ctx, {});
    const count = { cleared: 0, recorded: 0, threw: false, clearedBeforeRecordDone: 0 };
    bridge.onBattleSettling = () => (options.takenOver ? false : () => { count.cleared += 1; });
    bridge['_freeRetryActive'] = options.free === true;
    const session = services().session as any;
    const record = session.recordBattle;
    const story = session.isFreeRetryStoryLoss;
    session.recordBattle = async () => {
        count.recorded += 1;
        if (options.recordFails) throw new Error('入帳失敗');
        return { entries: [], awakenings: [], captureNotices: [], aftermathLines: [] };
    };
    if (options.boom) session.isFreeRetryStoryLoss = () => { throw new Error('結算中途出錯'); };
    // 入帳失敗的那條沒有接 catch，測試自己收掉
    const swallow = () => undefined;
    if (options.recordFails) process.on('unhandledRejection', swallow);
    try {
        try { bridge['_settleRosterBattle'](options.result ?? 'enemy-win'); } catch { count.threw = true; }
        count.clearedBeforeRecordDone = count.cleared;
        await flush();
    } finally {
        session.recordBattle = record;
        session.isFreeRetryStoryLoss = story;
        if (options.recordFails) process.removeListener('unhandledRejection', swallow);
    }
    return count;
}

export function createBattleResumeExitsSuite(): TestSuite {
    const suite = new TestSuite('BattleResumeExits 戰鬥結束的每個出口都清暫存');

    suite.test('阿米免費重打輸掉（含撤退）：不入帳，但清暫存一次', async () => {
        const c = await run({ free: true });
        assert.equals(0, c.recorded);
        assert.equals(1, c.cleared);
    });

    suite.test('沒有主將編號：不入帳，清暫存一次', async () => {
        const c = await run({ noLead: true });
        assert.equals(0, c.recorded);
        assert.equals(1, c.cleared);
    });

    suite.test('結算中途丟錯：錯誤照丟，暫存仍清掉', async () => {
        const c = await run({ boom: true });
        assert.isTrue(c.threw);
        assert.equals(1, c.cleared);
    });

    suite.test('另一個分頁接手：免費重打戰敗也不清', async () => {
        const c = await run({ free: true, takenOver: true });
        assert.equals(0, c.cleared);
    });

    suite.test('一般結算：入帳完成才清，只清一次', async () => {
        const c = await run({ result: 'player-win' });
        assert.equals(1, c.recorded);
        assert.equals(0, c.clearedBeforeRecordDone);
        assert.equals(1, c.cleared);
    });

    return suite;
}
