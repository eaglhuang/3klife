/**
 * 【待修重現，目前會紅】俘虜處置：頓悟詢問還沒回答時再按一次「確定」，第二名俘虜會照上一次的處置被處置掉。
 *
 * 檔名不是 *.test.ts、又放在 tests/repro/，所以不會被 `npm run test:unit` 收進去。
 * 怎麼跑、修好之後怎麼轉成正式測試：docs/repro-prisoner-double-confirm.md
 *
 * 只驗控制器（PrisonerDisposalController），不含 LobbyScene 的畫面與層序；session、錢包是假的。
 */
import { assert, TestSuite } from '../TestRunner';
import { PrisonerDisposalController, type PrisonerDisposalDeps } from '../../assets/scripts/ui/core/PrisonerDisposalController';
import type { PendingPrisoner, PowResolution, PowRecord, PrisonState } from '../../assets/scripts/core/systems/PrisonerOfWar';

const pending = (uid: string): PendingPrisoner => ({
    record: { targetUid: uid, targetName: uid, rarity: 'SR', decision: null, options: { persuadeRate: 30, recruitCost: { gold: 2000, troops: 500 }, prisonYield: { intel: 7, resource: 85 }, releaseFame: 300 } } as PowRecord,
    target: { faction: '魏', str: 90, lea: 88, gender: '男' },
});

function rig(uids: string[]) {
    const prison = { pending: uids.map(pending), prisoners: [], fame: 0 } as unknown as PrisonState;
    const disposed: string[] = [];
    const answers: Array<(yes: boolean) => void> = [];
    const deps: PrisonerDisposalDeps = {
        session: {
            prison,
            military: { cityTroops: 1800 } as never,
            territoryLevel: 1,
            async resolvePrisoner(uid, decision) {
                const p = prison.pending.find((x) => x.record.targetUid === uid)!;
                prison.pending.splice(prison.pending.indexOf(p), 1);
                disposed.push(`${uid}:${decision}`);
                return {
                    decision, ok: true, reasons: [], joined: false, imprisoned: false, released: true,
                    goldSpent: 0, cityTroopsSpent: 0, fameGained: 300, record: { ...p.record, decision },
                    epiphanyOffer: { cost: 500 },
                } as unknown as PowResolution;
            },
            async giftPrisoner() { return null; },
            // 少了這個，控制器不會跳頓悟詢問
            async acceptReleaseEpiphany() { return null; },
        },
        wallet: { gold: () => 3200, spendGold: () => true },
        // 模擬小卡開著、玩家還沒回答（或被蓋住看不到）
        askEpiphany: () => new Promise<boolean>((resolve) => answers.push(resolve)),
    };
    const c = new PrisonerDisposalController(deps);
    c.open();
    c.select('release');
    return { c, disposed, answers, prison };
}

const flush = async (): Promise<void> => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

async function pressTwice(uids: string[]) {
    const r = rig(uids);
    const first = r.c.confirm();
    await flush();
    assert.equals(1, r.answers.length, '第一次按確定後應該停在頓悟詢問');
    const second = r.c.confirm();
    await flush();
    const seen = { disposed: r.disposed.join(), left: r.prison.pending.length };
    r.answers.splice(0).forEach((answer) => answer(false));
    await Promise.all([first, second]);
    return seen;
}

export function createPrisonerDoubleConfirmReproSuite(): TestSuite {
    const suite = new TestSuite('待修重現：頓悟詢問未回答時連按兩次確定');

    suite.test('2 名俘虜：只能處置第 1 名', async () => {
        const seen = await pressTwice(['a', 'b']);
        assert.equals('a:release', seen.disposed);
        assert.equals(1, seen.left);
    });

    suite.test('對照組 1 名俘虜：只處置 1 次', async () => {
        const seen = await pressTwice(['a']);
        assert.equals('a:release', seen.disposed);
        assert.equals(0, seen.left);
    });

    return suite;
}

if (require.main === module) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createPrisonerDoubleConfirmReproSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
