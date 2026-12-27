/**
 * 測試輔助：用「按鈕代號」操作修業流程，走的是新修業頁的分派 sessionAction（舊修業畫面宿主已移除）。
 * 代號沿用舊畫面的 buttonId，只是為了讓既有流程測試的劇本不必改寫。
 */
import type { AcademyFlowController } from '../assets/scripts/ui/core/AcademyFlowController';

export function sessionClickers<H extends { node: { active: boolean } }>(ctrl: AcademyFlowController<H>): Record<string, () => void> {
    const act = (action: string) => (): void => { void ctrl.sessionAction(action); };
    const out: Record<string, () => void> = {
        btnAcLeave: () => { void ctrl.leave(); },
        btnAcMode: () => { void ctrl.cycleSessionMode(); },
        btnAcRest: act('rest'),
        btnAcSummerCamp: act('summer'),
        summerCampSelectClose: act('summerclose'),
        btnAcShop: act('shop'),
        btnAcLedger: act('ledger'),
        btnAcCanteen: act('canteen'),
        btnAcLedgerClose: act('ledgerclose'),
        btnAcOuting: act('outing'),
        outingMenuClose: act('outingclose'),
        btnAcPrayerOk: act('prayerOk'),
        btnAcConfirm: act('confirm'),
        btnAcInterrupt: act('interrupt'),
        btnAcDebate: act('debate'),
        btnAcSkip: act('skip'),
        btnAcDecline: act('decline'),
        btnAcEventA: act('eventA'),
        btnAcEventB: act('eventB'),
        btnAcEventC: act('eventC'),
        btnAcGuideOk: () => { void ctrl.dismissGuide(false); },
        btnAcGuideReplay: () => { void ctrl.replayGuide(); },
        btnAcGuideSkip: () => { void ctrl.requestSkipGuide(); },
    };
    for (const id of ['shopClose', 'shopTabTactic', 'shopTabFacility', 'shopTabSpend', 'shopPagePrev', 'shopPageNext']) out[id] = act(`shop:${id}`);
    for (let i = 0; i < 6; i++) {
        out[`summerCampItemPick${i}`] = act(`summerpick:${i}`);
        out[`outingItem${i}`] = act(`outingpick:${i}`);
        out[`btnAcCard${i}`] = act(`card:${i}`);
    }
    // 課程卡點兩下：第一下選取、第二下訓練（第一堂課第一下就練，第二下被忙碌中擋掉）
    for (const stat of ctrl.trainStatKeys) {
        const tap = act(`course:${stat}`);
        out[`btnAcTrain_${stat}`] = () => { tap(); tap(); };
    }
    return out;
}
