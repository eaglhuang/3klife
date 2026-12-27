// 戰鬥中途暫存的詢問流程（假核心、假畫面）
import { TestSuite, assert } from './TestRunner';
import { runBattleResumeFlow, type BattleResumeCore, type BattleResumeStatus, type BattleResumeView } from '../assets/scripts/ui/core/BattleResumePort';

function fake(statuses: BattleResumeStatus[], answers: string[], resumed = true, abandonFails = 0) {
    const log: string[] = [];
    const core: BattleResumeCore = {
        check: async () => statuses.length > 1 ? statuses.shift()! : statuses[0],
        resume: async () => { log.push('resume'); return resumed; },
        abandon: async () => { log.push('abandon'); if (abandonFails-- > 0) throw new Error('x'); },
    };
    const view: BattleResumeView = {
        ask: async (turn) => { log.push(`ask${turn}`); return answers.shift() as 'resume'; },
        confirmAbandon: async () => { log.push('confirm'); return answers.shift() as 'abandon'; },
        waiting: () => { log.push('wait'); return () => { log.push('waitEnd'); }; },
        rejected: async (reason) => { log.push(`rejected:${reason}`); },
        failed: async () => { log.push('failed'); },
    };
    return { log, run: () => runBattleResumeFlow(core, view) };
}

const READY: BattleResumeStatus = { kind: 'ready', turn: 5 };
const OLD: BattleResumeStatus = { kind: 'rejected', reason: 'expired' };

export function createBattleResumeFlowSuite(): TestSuite {
    const suite = new TestSuite('BattleResumeFlow');
    const expect = async (f: ReturnType<typeof fake>, outcome: string, log: string): Promise<void> => {
        assert.equals(outcome, await f.run());
        assert.equals(log, f.log.join());
    };
    suite.test('沒有暫存：什麼都不跳', () => expect(fake([{ kind: 'none' }], []), 'done', ''));
    suite.test('接著打：顯示等待，進戰場後大廳不再開窗', () => expect(fake([READY], ['resume']), 'left', 'ask5,wait,resume,waitEnd'));
    suite.test('放棄要再確認一次；按返回不結算', () => expect(fake([READY], ['abandon', 'back', 'abandon', 'abandon']), 'left', 'ask5,confirm,ask5,confirm,abandon'));
    suite.test('放棄失敗：提示後重問', () => expect(fake([READY], ['abandon', 'abandon', 'resume'], true, 1), 'left', 'ask5,confirm,abandon,failed,ask5,wait,resume,waitEnd'));
    suite.test('不能接：說原因', () => expect(fake([OLD], []), 'done', 'rejected:expired'));
    suite.test('重播失敗：再問核心原因', () => expect(fake([READY, OLD], ['resume'], false), 'done', 'ask5,wait,resume,waitEnd,rejected:expired'));
    suite.test('畫面被關掉：不結算', () => expect(fake([READY], ['dismissed']), 'left', 'ask5'));
    return suite;
}
