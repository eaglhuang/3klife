// @spec-source → 抽將結果新版型（PROG-2-12471）
/** DrawResultModel — 抽將結果頁要畫什麼。純 TS；抽卡、入冊、扣款都不在這裡。 */
import type { GachaResultBadge } from '../../core/systems/GachaResultTexts';

/** 開關：預設關，抽完仍走原本的結果頁 */
export const DRAW_RESULT_SWITCH = { enabled: false };

export interface DrawResultCard {
    id: string; name: string; courtesy: string;
    /** N／R／SR／SSR／UR */
    rarity: string;
    stars: number;
    badge: GachaResultBadge | null;
    badgeLabel: string;
    /** 他說的話，沒有初次自我介紹時用台詞表 */
    line: string;
    /** 主角心裡話；沒有就空字串 */
    os: string;
}

export interface DrawResultInput {
    title: string;
    sub: string;
    cards: DrawResultCard[];
    /** 左上角；null＝這一池沒有「回大廳」（宿命池一定要先收下或重轉） */
    back: string | null;
    keep: string;
    /** null＝不能再抽 */
    again: { label: string; cost: string } | null;
    /** 重複武將自動升星之類的一行告知；空字串不畫 */
    notice: string;
    /** 告知列可點去看升星時的按鈕字；空字串不給點 */
    noticeButton: string;
}

/** 正在看哪一位：null＝十張總覽；只抽一位時直接看那一位 */
export const firstDetail = (count: number): number | null => (count === 1 ? 0 : null);

/** 上一位／下一位頭尾相接 */
export const stepDetail = (index: number, step: number, count: number): number => (index + step + count) % count;
