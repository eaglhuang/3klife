// @spec-source → PROG-2-10070 子嗣成長事件彈窗；使用者 12/22：手機上改成左右兩顆大按鈕＋示意圖＋頭像
/**
 * ChildGrowthPopupIcons — 成長小事彈窗「哪個選項配哪個圖」（純資料，不依賴 cc）
 *
 * 效果的圖依選項文字括號內的順序排；測試會對照事件資料與四語文字的項數，事件改了這裡沒跟上會紅。
 */
export type GrowthIcon =
    | 'check' | 'cross'
    | 'strength' | 'intelligence' | 'politics' | 'charisma'
    | 'heart' | 'silver' | 'shard' | 'prestige' | 'friend' | 'luck';

export interface GrowthOptionArt {
    /** 按鈕上方的大圖 */
    emblem: GrowthIcon;
    /** 每一項效果的小圖，順序同選項文字 */
    effects: readonly GrowthIcon[];
}

const art = (emblem: GrowthIcon, ...effects: GrowthIcon[]): GrowthOptionArt => ({ emblem, effects });
/** 沒有「准／不准」之分的選項，大圖就用第一項效果 */
const gain = (...effects: GrowthIcon[]): GrowthOptionArt => ({ emblem: effects[0], effects });

/** 不准／處罰＝叉，答應／陪他＝勾；其餘用效果圖，避免暗示哪個才對 */
export const GROWTH_OPTION_ART: Readonly<Record<string, { A: GrowthOptionArt; B: GrowthOptionArt }>> = {
    child_y3_stove_sugar: { A: art('cross', 'politics', 'heart'), B: art('check', 'heart', 'shard') },
    child_y4_academy_nap: { A: art('cross', 'intelligence', 'silver'), B: art('check', 'heart') },
    child_y5_push_cart: { A: gain('strength', 'prestige'), B: gain('charisma', 'friend') },
    PF_01: { A: gain('heart'), B: gain('heart') },
    PF_02: { A: gain('luck'), B: gain('heart') },
    PF_03: { A: gain('heart'), B: gain('heart') },
    PF_04: { A: gain('heart'), B: gain('luck') },
    PF_05: { A: gain('friend'), B: gain('heart') },
    PF_06: { A: gain('luck'), B: gain('heart') },
    PF_07: { A: gain('heart'), B: gain('heart') },
    PF_08: { A: gain('friend'), B: gain('luck') },
};

export function growthOptionArt(eventId: string, optionId: 'A' | 'B'): GrowthOptionArt {
    return GROWTH_OPTION_ART[eventId]?.[optionId] ?? { emblem: 'heart', effects: [] };
}

/** 「嚴厲訓斥（政略 +1、好感 -2）」→ 做什麼＋各項效果；沒有括號就整句當做什麼 */
export function splitGrowthLabel(label: string): { action: string; effects: string[] } {
    const m = /^(.*?)\s*[（(]([^（()）]*)[)）]\s*$/.exec(label);
    if (!m) return { action: label, effects: [] };
    return { action: m[1], effects: m[2].split(/[、,，]/).map((s) => s.trim()).filter((s) => s !== '') };
}
