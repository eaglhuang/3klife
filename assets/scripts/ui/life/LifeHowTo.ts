/**
 * LifeHowTo — 「怎麼玩」說明卡的純邏輯（PROG-2-12535 a；不依賴 cc）。
 *
 * 每個玩法（技能練習 skillId、店遊戲 id）第一次進入時彈出說明卡，之後不再自動彈，右上「?」可重看。
 * 「已看過」只存本機偏好（HintStorage，localStorage 相容），不進存檔；壞值一律當全新。
 */
import type { HintStorage } from './LifeFirstVisitHint';

export const HOWTO_STORAGE_KEY = 'life.howto.seen.v1';

/** 說明卡四行文字的 i18n 鍵與中文退回字（缺譯時顯示退回字；四語系由翻譯管理員補） */
export interface HowToKeys { key: string; fallback: string }
export const HOWTO_TEXT: Readonly<Record<'title' | 'op' | 'win' | 'ok' | 'help', HowToKeys>> = {
    title: { key: 'life.howto.title', fallback: '怎麼玩' },
    op: { key: 'life.howto.op', fallback: '怎麼操作：照畫面提示點按或拖曳，不用急，慢慢來。' },
    win: { key: 'life.howto.win', fallback: '怎麼算成功：完成目標就會結算，成績越好，獎勵越多。' },
    ok: { key: 'life.howto.ok', fallback: '知道了' },
    help: { key: 'life.howto.help', fallback: '？' },
};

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
        storage.setItem(HOWTO_STORAGE_KEY, JSON.stringify([...seen].sort()));
        return true;
    } catch {
        return false;
    }
}

/** 進入玩法時是否要自動彈出說明卡 */
export function shouldAutoShowHowTo(storage: HintStorage | null, gameId: string): boolean {
    return !isHowToSeen(storage, gameId);
}

/** 說明卡四行（標題、目標、操作、成功）；goalText 由呼叫端傳該玩法自己的簡介（缺就用空字串略過） */
export function howToLines(goalText: string, tr: (key: string, fallback: string) => string): string[] {
    const lines = [tr(HOWTO_TEXT.title.key, HOWTO_TEXT.title.fallback)];
    const goal = goalText.trim();
    if (goal) lines.push(goal);
    lines.push(tr(HOWTO_TEXT.op.key, HOWTO_TEXT.op.fallback), tr(HOWTO_TEXT.win.key, HOWTO_TEXT.win.fallback));
    return lines;
}
