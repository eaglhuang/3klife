/**
 * LifeHowTo — 「怎麼玩」說明卡的純邏輯（PROG-2-12535 a；不依賴 cc）。
 *
 * 每個玩法（技能練習 skillId、店遊戲 id）第一次進入時彈出說明卡，之後不再自動彈，右上「?」可重看。
 * 「已看過」只存本機偏好（HintStorage，localStorage 相容），不進存檔；壞值一律當全新。
 */
import type { HintStorage } from './LifeFirstVisitHint';

export const HOWTO_STORAGE_KEY = 'life.howto.seen.v1';

/** 說明卡文字的 i18n 鍵（中文退回字在 cocos 層 LifeHowToCard.ts 的 HOWTO_FALLBACK；本檔不放中文顯示字） */
export const HOWTO_KEYS = {
    title: 'life.howto.title',
    op: 'life.howto.op',
    win: 'life.howto.win',
    ok: 'life.howto.ok',
    help: 'life.howto.help',
} as const;

export function loadHowToSeen(storage: HintStorage | null): Set<string> {
    if (!storage) return new Set();
    try {
        const raw = JSON.parse(storage.getItem(HOWTO_STORAGE_KEY) ?? 'null');
        if (!Array.isArray(raw)) return new Set();
        return new Set(raw.filter((x): x is string => typeof x === 'string' && x.length > 0));
    } catch {
        return new Set();
    }
}

export function isHowToSeen(storage: HintStorage | null, gameId: string): boolean {
    return loadHowToSeen(storage).has(gameId);
}

/** 標記已看過；回傳是否有寫入（storage 為 null 或已看過回 false） */
export function markHowToSeen(storage: HintStorage | null, gameId: string): boolean {
    if (!storage || !gameId) return false;
    const seen = loadHowToSeen(storage);
    if (seen.has(gameId)) return false;
    seen.add(gameId);
    try {
        storage.setItem(HOWTO_STORAGE_KEY, JSON.stringify(Array.from(seen).sort()));
        return true;
    } catch {
        return false;
    }
}

/** 進入玩法時是否要自動彈出說明卡 */
export function shouldAutoShowHowTo(storage: HintStorage | null, gameId: string): boolean {
    return !isHowToSeen(storage, gameId);
}

/** 說明卡四行（標題、目標、操作、成功）；goalText 由呼叫端傳該玩法自己的簡介（缺就用空字串略過）；tr 由呼叫端給（key → 譯文） */
export function howToLines(goalText: string, tr: (key: string) => string): string[] {
    const lines = [tr(HOWTO_KEYS.title)];
    const goal = goalText.trim();
    if (goal) lines.push(goal);
    lines.push(tr(HOWTO_KEYS.op), tr(HOWTO_KEYS.win));
    return lines;
}
