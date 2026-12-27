/** 外出／療養用掉的回合也要推進學府任務，下一回合修習、休息照常（雲端抓蟲 O1） */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_OUTING_MENU_ITEM_IDS } from '../assets/scripts/ui/core/AcademyOutingMenuView';
import { academyFlowBugRig, clearAcademyBlocks, type AcademyFlowBugRig } from './AcademyFlowBugRig';

async function goOut(h: AcademyFlowBugRig, pick: 'market' | 'recuperate'): Promise<void> {
    if (pick === 'recuperate') {
        // 有負面狀態才能療養（正式流程由訓練失敗掛上）；經正式入口重新載入
        h.port.record!.committed.negativeStatuses = ['YC_RESTLESS'];
        await h.ctrl.openFromMenu();
        await clearAcademyBlocks(h);
    }
    const turn = h.port.record!.committed.currentTurn;
    h.ctrl.openOuting();
    await h.ctrl.pickOuting(ACADEMY_OUTING_MENU_ITEM_IDS.indexOf(pick));
    await new Promise((r) => setTimeout(r, 50)); // pickOuting 不等結算，讓它跑完
    assert.equals(turn + 1, h.port.record!.committed.currentTurn, '這個行動要用掉一回合');
    await clearAcademyBlocks(h);
    assert.equals('idle', h.ctrl.mode);
}

async function started(): Promise<AcademyFlowBugRig> {
    const h = await academyFlowBugRig();
    assert.isTrue(await h.ctrl.enroll());
    assert.isTrue(await h.ctrl.act({ actionType: 'REST' }), '第 1 回合休息');
    await clearAcademyBlocks(h);
    return h;
}

export function createAcademyOutingThenTrainSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingThenTrain (外出／療養後的下一回合要能修習、休息)');
    for (const pick of ['market', 'recuperate'] as const) {
        for (const next of [{ actionType: 'TRAIN', targetStat: 'str' }, { actionType: 'REST' }] as const) {
            suite.test(`${pick} 之後 ${next.actionType}`, async () => {
                const h = await started();
                await goOut(h, pick);
                const seen = h.toasts.length;
                assert.isTrue(await h.ctrl.act(next), `下一回合被擋：${h.toasts.slice(seen).join('｜')}`);
            });
        }
    }
    suite.test('已卡住的進行中存檔（任務步數落後）重進後照常', async () => {
        const h = await started();
        // 舊版卡住的樣子：回合已前進兩步、任務步數沒跟上
        h.port.record!.committed.currentTurn += 2;
        await h.ctrl.leave();
        await h.ctrl.openFromMenu();
        await clearAcademyBlocks(h);
        assert.isTrue(await h.ctrl.act({ actionType: 'REST' }), h.toasts.join('｜'));
    });
    return suite;
}
