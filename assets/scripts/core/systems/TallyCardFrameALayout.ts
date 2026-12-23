// @spec-source → 虎符卡面三版設計-1223「A 鑄金印璽」（使用者選定）
/**
 * TallyCardFrameALayout — 鑄金印璽卡面的元素位置（純資料與換算，不依賴 cc，可直接單元測試）。
 *
 * 座標一律以 287×142 的卡面設計稿為準；畫面端依實際卡寬等比換算，
 * ui-spec/layouts/tiger-tally-main.json 放的是 1920 基準卡寬的換算結果（測試會比對）。
 * 框、包角、牌匾、菱章與圓幣底都烤在 tally_frame_*.png（tools_node/gen-tally-card-frames.py），這裡只排文字與徽章。
 */
import { TALLY_CARD_WIDTH } from './TallyCardFace';

export interface TallyFrameABox {
    /** 水平貼哪一邊；center＝置中 */
    h: 'left' | 'center' | 'right';
    /** 垂直貼哪一邊 */
    v: 'top' | 'bottom';
    /** 距 h 邊的距離（center 忽略） */
    x: number;
    /** 距 v 邊的距離 */
    y: number;
    width: number;
    height: number;
    /** 字級；沒有文字的節點不填 */
    font?: number;
}

/** 版面節點名（不含槽號）→ 位置。菱章中心 (23,23)、圓幣中心 (262,117)，與框圖烤的位置一致 */
export const TALLY_FRAME_A_BOXES: Readonly<Record<string, TallyFrameABox>> = {
    UnitTypeBadge: { h: 'left', v: 'top', x: 0.5, y: 0.5, width: 45, height: 45, font: 21 },
    RarityLabel: { h: 'center', v: 'top', x: 0, y: -4, width: 56, height: 25, font: 15 },
    DeployedFlag: { h: 'left', v: 'top', x: 54, y: 24, width: 70, height: 19, font: 15 },
    InfuseBadge: { h: 'left', v: 'top', x: 54, y: 43, width: 56, height: 19, font: 15 },
    UnitSub: { h: 'left', v: 'top', x: 17, y: 62, width: 150, height: 19, font: 15 },
    StarsLabel: { h: 'left', v: 'top', x: 17, y: 84, width: 120, height: 19, font: 14 },
    UnitName: { h: 'left', v: 'bottom', x: 17, y: 12, width: 140, height: 28, font: 22 },
    ResonanceLabel: { h: 'right', v: 'bottom', x: 46, y: 12, width: 80, height: 20, font: 13 },
    CostBadge: { h: 'right', v: 'bottom', x: 4, y: 4, width: 42, height: 42, font: 19 },
};

/** 卡圖視窗內縮（設計稿 3% 卡寬） */
export const TALLY_FRAME_A_ART_INSET = 8.6;
/** 出征費用的兵力章：圓幣上方靠右（右距、距卡頂的中心高、字級） */
export const TALLY_FRAME_A_TROOP_COST = { right: 8, centerY: 81, font: 16 } as const;
/** 狀態小標：右上角，讓開缺口徽章 */
export const TALLY_FRAME_A_STATE_TAGS = { top: 24, right: 10 } as const;

export function tallyFrameAScale(cardWidth: number): number {
    return (cardWidth > 0 ? cardWidth : TALLY_CARD_WIDTH) / TALLY_CARD_WIDTH;
}

/** 依實際卡寬換算後的位置（距離與尺寸取到 0.1，字級取整） */
export function tallyFrameABoxFor(name: string, cardWidth: number): TallyFrameABox | null {
    const box = TALLY_FRAME_A_BOXES[name];
    if (!box) return null;
    const k = tallyFrameAScale(cardWidth);
    const s = (n: number): number => Math.round(n * k * 10) / 10;
    return {
        h: box.h, v: box.v,
        x: s(box.x), y: s(box.y), width: s(box.width), height: s(box.height),
        font: box.font === undefined ? undefined : Math.round(box.font * k),
    };
}
