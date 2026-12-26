/**
 * BattleLogAppend — 戰場 View 寫戰報的共用入口：有 appendTr 的戰報面板走「鍵＋參數」（語系切換會重譯），
 * 沒有的（測試替身等）退回當下翻好的字串。
 */
import { battleTr } from '../../core/managers/BattleTr';

export interface BattleLogAppendTarget {
    append(text: string): void;
    appendTr?(key: string, fallback: string, ...args: (string | number)[]): void;
}

export function appendLogTr(panel: BattleLogAppendTarget | null | undefined, key: string, fallback: string, ...args: (string | number)[]): void {
    if (!panel) return;
    if (panel.appendTr) panel.appendTr(key, fallback, ...args);
    else panel.append(battleTr(key, fallback, ...args));
}
