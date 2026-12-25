import { assert, TestSuite } from '../../../../tests/TestRunner';
import { harness, clearBlocks } from './harness';
import { advanceTo, buy } from './shop-season-cap.test';
export function createComingOfAgeSlotFullSuite(): TestSuite {
    const suite = new TestSuite('ComingOfAgeSlotFull (弱冠禮選的戰法不可無聲消失)');
    for (const full of [false, true]) suite.test(full ? '戰法格已滿 3 門' : '對照：戰法格有空', async () => {
        const h = await harness({ replace: true }); // 正式版有掛換法視窗（LobbyScene）
        const snap = () => h.port.record!.committed;
        assert.isTrue(await h.ctrl.enroll());
        await advanceTo(h, 26); await clearBlocks(h);
        assert.equals(26, snap().currentTurn);
        if (full) for (let i = 0; i < 3 && snap().learnedTactics.length < 3; i++) { const p = await buy(h, 'small') ?? await buy(h, 'medium'); void p; h.ctrl.tapShop('shopClose'); }
        else h.port.record!.committed.learnedTactics = snap().learnedTactics.slice(0, 1);
        if (full) assert.equals(3, snap().learnedTactics.length, '用商店買滿 3 門');
        else await h.ctrl.openFromMenu();
        await clearBlocks(h);
        for (let i = 0; i < 6 && snap().pendingInterrupt !== 'COMING_OF_AGE'; i++) {
            if (snap().pendingInterrupt) await h.ctrl.resolveInterrupt();
            else if (h.ctrl.mode === 'settling') await h.ctrl.confirm();
            else if (snap().currentTurn === 26) await h.ctrl.act({ actionType: 'REST' });
            else await clearBlocks(h);
        }
        assert.equals('COMING_OF_AGE', snap().pendingInterrupt as string);
        if (h.ctrl.mode === 'settling') await h.ctrl.confirm();
        const pick = snap().interruptOptions.find((o) => snap().learnedTactics.indexOf(o) < 0)!;
        const before = [...snap().learnedTactics];
        const seen = h.toasts.length;
        await h.ctrl.resolveInterrupt(pick);
        const log = snap().chronicles.filter((c) => c.kind === 'COMING_OF_AGE').pop();
        assert.isTrue(!!log, '已處理');
        const pendingAny = snap().pendingInterrupt || (snap() as { opportunityPending?: unknown }).opportunityPending;
        assert.isTrue(snap().learnedTactics.indexOf(pick) >= 0 || !!pendingAny,
            `選了 ${pick}；紀事 ${log!.description}[${(log!.descArgs ?? []).join(',')}]（領悟 {0}）；入禮前已學 ${before.join('、')}；替換待決=${String(pendingAny ?? '無')}；提示=${h.toasts.slice(seen).join('｜') || '無'}`);
    });
    return suite;
}
