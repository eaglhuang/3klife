/**
 * 戰鬥中途暫存：畫面與核心的接口（不依賴 cc）。
 * 核心呼叫 registerBattleResumeCore；沒註冊時大廳什麼都不跳。
 */
export type BattleResumeRejectReason = 'version' | 'corrupt' | 'expired' | 'save-changed' | 'mismatch';

export type BattleResumeStatus =
    | { kind: 'none' }
    | { kind: 'ready'; turn: number }
    | { kind: 'rejected'; reason: BattleResumeRejectReason };

export interface BattleResumeCore {
    /** rejected：回傳前已刪掉暫存；下次回 none。出征兵糧打完才入帳，沒有東西要退 */
    check(): Promise<BattleResumeStatus>;
    /** 進戰場重播到中斷點；false＝接不了 */
    resume(): Promise<boolean>;
    /** 進戰場接回後立刻撤退，走原本的結算 */
    abandon(): Promise<void>;
}

/** 畫面端；'dismissed'＝畫面被關掉，玩家沒有選 */
export interface BattleResumeView {
    ask(turn: number): Promise<'resume' | 'abandon' | 'dismissed'>;
    confirmAbandon(): Promise<'abandon' | 'back' | 'dismissed'>;
    /** 顯示等待畫面，回傳收掉它的函式 */
    waiting(): () => void;
    rejected(reason: BattleResumeRejectReason): Promise<void>;
    failed(): Promise<void>;
}

/** left＝已進戰場或畫面被關掉（大廳不要再開別的窗）；done＝大廳照常 */
export type BattleResumeOutcome = 'left' | 'done';

let registered: BattleResumeCore | null = null;
export function registerBattleResumeCore(core: BattleResumeCore | null): void { registered = core; }
export function battleResumeCore(): BattleResumeCore | null { return registered; }

export async function runBattleResumeFlow(core: BattleResumeCore, view: BattleResumeView): Promise<BattleResumeOutcome> {
    for (;;) {
        let status: BattleResumeStatus;
        try { status = await core.check(); } catch { return 'done'; }
        if (status.kind === 'none') return 'done';
        if (status.kind === 'rejected') {
            await view.rejected(status.reason);
            return 'done';
        }
        const choice = await view.ask(status.turn);
        if (choice === 'dismissed') return 'left';
        if (choice === 'abandon') {
            const sure = await view.confirmAbandon();
            if (sure === 'dismissed') return 'left';
            if (sure === 'back') continue;
            // 放棄要進戰場結算，大廳不再開別的窗
            try { await core.abandon(); return 'left'; } catch { await view.failed(); continue; }
        }
        const close = view.waiting();
        let resumed = false;
        try { resumed = await core.resume(); } catch { resumed = false; } finally { close(); }
        if (resumed) return 'left';
        // 接不了：重新問核心原因；核心仍說可接就提示失敗後再問一次
        let after: BattleResumeStatus;
        try { after = await core.check(); } catch { return 'done'; }
        if (after.kind === 'rejected') { await view.rejected(after.reason); return 'done'; }
        if (after.kind === 'none') return 'done';
        await view.failed();
    }
}
