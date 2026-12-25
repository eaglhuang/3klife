// @spec-source → 招式解說卡（2026-12-25 使用者定案）；戰法系統.md (doc_spec_0038)、奧義系統.md (doc_spec_0030)
/**
 * SkillExplain — 招式解說卡的資料形狀（純型別與小工具，不依賴 cc）。
 * 內容由 battle/shared/SkillExplainBuilder 從招式資料組出，ui 的卡片只負責畫。
 */

/** 介面文字：翻譯鍵、中文後備字、{0} 參數 */
export interface ExplainText { key: string; zh: string; args?: readonly (string | number)[] }

export type RangeRole = 'caster' | 'hit' | 'affect';

export interface RangeUnit { id: string; side: 'ally' | 'foe'; lane: number; depth: number; general?: boolean; /** 陣亡歸隊的友軍，畫半透明 */ fallen?: boolean }
export interface RangeCell { lane: number; depth: number; role: RangeRole }
export interface RangeMove { lane: number; from: number; to: number; role: RangeRole }

/** 小棋盤示意圖：玩家在 depth 0 那側，敵軍在 depth 大的那側 */
export interface RangeDiagram {
    lanes: number;
    depths: number;
    units: RangeUnit[];
    cells: RangeCell[];
    moves: RangeMove[];
    legend: { hit: ExplainText | null; affect: ExplainText | null };
}

export interface SkillExplain {
    kind: 'ultimate' | 'tactic';
    name: string;
    /** 一句白話 */
    line: string;
    power: ExplainText;
    cost: ExplainText;
    diagram: RangeDiagram;
}

/** 比例換成給玩家看的整數百分比 */
export function percentOf(ratio: number): number {
    return Math.floor(ratio * 100 + 0.5);
}

/** 完整說明太長時，小版只留第一句 */
export function firstSentence(text: string): string {
    const end = text.search(/[。！？]|[.!?](\s|$)/);
    return end < 0 ? text.trim() : text.slice(0, end).trim();
}
