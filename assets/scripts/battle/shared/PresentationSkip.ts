/**
 * PresentationSkip.ts — 戰場演出「點一下跳過」（只跳視覺，不碰結算）
 *
 * 規則：
 *   - 回合橫幅與「結算停頓」（子回合後的視覺緩衝）可以點一下跳過。
 *   - 跳過只會把「還在等的計時」提前觸發；被跳過的那一段回呼照常執行，
 *     因此結算順序、數值與勝負完全不變（回呼內的守衛條件仍然有效）。
 *   - 沒有待跳過的演出時，點擊什麼都不發生，也不吞掉點擊（不影響棋盤操作）。
 *
 * Unity 對照：一個 static 的「跳過演出」事件，WaitForSeconds 被打斷時直接呼叫後續 callback。
 */

/** 可被跳過的計時宿主（Cocos Component 的 scheduleOnce／unschedule 子集，測試時可替換） */
export interface PresentationPauseHost {
    readonly isValid?: boolean;
    scheduleOnce(callback: () => void, delaySec: number): void;
    /** 取消排程（有則呼叫；即使沒有，回呼也有 done 旗標防止重複觸發） */
    unschedule?(callback: () => void): void;
}

interface PendingPause {
    readonly host: PresentationPauseHost;
    readonly fire: () => void;
    done: boolean;
}

const pendingPauses = new Set<PendingPause>();
const skippers = new Set<() => boolean>();

/**
 * 登記一段可跳過的結算停頓：時間到或被跳過時，cb 只會執行一次。
 * 回傳 void；要跳過請呼叫 requestPresentationSkip()。
 */
export function skippablePause(host: PresentationPauseHost, delaySec: number, cb: () => void): void {
    const entry: PendingPause = {
        host,
        done: false,
        fire: () => {
            if (entry.done) return;
            entry.done = true;
            pendingPauses.delete(entry);
            cb();
        },
    };
    pendingPauses.add(entry);
    host.scheduleOnce(entry.fire, delaySec);
}

/**
 * 登記一個會自行收掉的視覺跳過器（例如回合橫幅）。回傳取消登記的函式。
 * 跳過器回傳 true 代表它真的收掉了東西。
 */
export function registerPresentationSkipper(skip: () => boolean): () => void {
    skippers.add(skip);
    return () => { skippers.delete(skip); };
}

/**
 * 玩家點一下：收掉可跳過的橫幅，並把待中的結算停頓提前觸發。
 * 回傳是否真的跳過了什麼（給呼叫端／測試判斷用，呼叫端不應因此吞掉點擊）。
 */
export function requestPresentationSkip(): boolean {
    let skipped = false;
    for (const skip of Array.from(skippers)) {
        if (skip()) skipped = true;
    }
    for (const entry of Array.from(pendingPauses)) {
        if (entry.done) continue;
        // 宿主已銷毀（場景換掉）的停頓不再觸發，直接丟棄，避免碰到舊戰場的狀態
        if (entry.host.isValid === false) {
            entry.done = true;
            pendingPauses.delete(entry);
            continue;
        }
        entry.host.unschedule?.(entry.fire);
        entry.fire();
        skipped = true;
    }
    return skipped;
}

/** 目前還在等待中的可跳過停頓數（測試與除錯用） */
export function pendingPresentationPauseCount(): number {
    return pendingPauses.size;
}

/** 清空所有登記（測試用，避免測試之間互相汙染） */
export function resetPresentationSkipForTest(): void {
    pendingPauses.clear();
    skippers.clear();
}
