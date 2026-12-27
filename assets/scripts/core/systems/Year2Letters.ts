/**
 * Year2Letters — 第二年學府四封劇情信（純邏輯，不依賴 cc）
 *
 * 到了指定學府回合就送；回合被跳過（夏訓、快進）就在下一個停下來的回合補送，一次一封、照回合順序。
 * 「看過哪封、回了哪個」用既有劇情紀錄 storyMeta.seen（story-config.json 每封每個選項一筆劇本），不加存檔欄位。
 * 資料在 data/year2-letters.json；enabled 不是 true 就完全不出。只給翻譯鍵，不寫文字。
 */
import data from '../../../resources/data/year2-letters.json';

export type Year2LetterOption = 'a' | 'b';
export const YEAR2_LETTER_OPTIONS: readonly Year2LetterOption[] = ['a', 'b'];

export interface Year2Letter {
    readonly id: string;
    readonly turn: number;
    readonly friendshipIds: readonly string[];
    readonly friendship: number;
    /** 回復的學府體力 */
    readonly energy: number;
    /** 有託付孩子時的親子好感 */
    readonly childFavor: number;
    /** 有託付孩子時本文改用孩子版 */
    readonly childBody?: boolean;
}

export interface Year2LetterTable {
    readonly enabled: boolean;
    /** 送信人（阿米）的街坊代號：信頁頭像 */
    readonly messengerId: string;
    readonly letters: readonly Year2Letter[];
}

export const YEAR2_LETTER_TABLE: Year2LetterTable = data;

export const year2LetterStoryId = (letterId: string, option: Year2LetterOption): string => `YEAR2_LETTER_${letterId}_${option}`;

export const year2LetterKey = (letterId: string, part: string): string => `ui.year2_letter.${letterId}.${part}`;

export function isYear2LetterSeen(letterId: string, seen: Readonly<Record<string, unknown>>): boolean {
    return YEAR2_LETTER_OPTIONS.some((option) => seen[year2LetterStoryId(letterId, option)] !== undefined);
}

/** 這個回合停下來時該送的那一封；沒有回 null */
export function dueYear2Letter(table: Year2LetterTable, turn: number, seen: Readonly<Record<string, unknown>>): Year2Letter | null {
    if (table.enabled !== true) return null;
    return [...table.letters].sort((a, b) => a.turn - b.turn).find((l) => l.turn <= turn && !isYear2LetterSeen(l.id, seen)) ?? null;
}
