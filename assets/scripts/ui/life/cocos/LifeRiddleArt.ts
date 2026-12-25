/**
 * LifeRiddleArt — 元宵燈謎的圖示對照表與翻譯鍵（不 import cc）。
 *
 * 只列「現成且語意相符」的圖；沒列到的圖示代表缺圖，該題不出。中文後備在題庫 JSON。
 */
export interface RiddleArt {
    /** resources 路徑；結尾照該圖的匯入型別（spriteFrame 或 texture） */
    path: string;
    /** 同一張圖並排幾份 */
    copies: number;
}

export const LANTERN_RIDDLE_ART: Readonly<Record<string, RiddleArt>> = {
    '船': { path: 'life/skill-art/play/boat_top/texture', copies: 1 },
    '木船': { path: 'life/skill-art/play/boat_top/texture', copies: 1 },
    '江船': { path: 'life/skill-art/play/boat_top/texture', copies: 1 },
    '小舟': { path: 'life/skill-art/play/boat_top/texture', copies: 1 },
    '箭': { path: 'life/skill-art/archery/spriteFrame', copies: 1 },
    '長弓': { path: 'life/skill-art/archery/spriteFrame', copies: 1 },
    '琴': { path: 'life/skill-art/music_tea/spriteFrame', copies: 1 },
    '古琴': { path: 'life/skill-art/music_tea/spriteFrame', copies: 1 },
    '毛筆': { path: 'life/skill-art/play/brush/texture', copies: 1 },
    '木棍': { path: 'life/skill-art/staff/spriteFrame', copies: 1 },
    '小刀': { path: 'life/skill-art/dagger/spriteFrame', copies: 1 },
    '黑馬': { path: 'sprites/items/gear_jueying_black_horse/texture', copies: 1 },
    '銀槍': { path: 'sprites/items/gear_refined_steel_spear/texture', copies: 1 },
    '酒杯×3': { path: 'life/wedding/wedding_wine_cup/texture', copies: 3 },
    '竹簡': { path: 'sprites/items/item_bamboo_slips/texture', copies: 1 },
    '書信': { path: 'sprites/items/item_diplomatic_invitation/texture', copies: 1 },
};

/** 每題四個鍵：三個選項（照題庫順序）與一句解釋 */
export const LANTERN_RIDDLE_KEYS: Readonly<Record<string, readonly [string, string, string, string]>> = {
    rid_01: ['life.riddle.rid_01.o1', 'life.riddle.rid_01.o2', 'life.riddle.rid_01.o3', 'life.riddle.rid_01.why'],
    rid_02: ['life.riddle.rid_02.o1', 'life.riddle.rid_02.o2', 'life.riddle.rid_02.o3', 'life.riddle.rid_02.why'],
    rid_03: ['life.riddle.rid_03.o1', 'life.riddle.rid_03.o2', 'life.riddle.rid_03.o3', 'life.riddle.rid_03.why'],
    rid_04: ['life.riddle.rid_04.o1', 'life.riddle.rid_04.o2', 'life.riddle.rid_04.o3', 'life.riddle.rid_04.why'],
    rid_05: ['life.riddle.rid_05.o1', 'life.riddle.rid_05.o2', 'life.riddle.rid_05.o3', 'life.riddle.rid_05.why'],
    rid_06: ['life.riddle.rid_06.o1', 'life.riddle.rid_06.o2', 'life.riddle.rid_06.o3', 'life.riddle.rid_06.why'],
    rid_07: ['life.riddle.rid_07.o1', 'life.riddle.rid_07.o2', 'life.riddle.rid_07.o3', 'life.riddle.rid_07.why'],
    rid_08: ['life.riddle.rid_08.o1', 'life.riddle.rid_08.o2', 'life.riddle.rid_08.o3', 'life.riddle.rid_08.why'],
    rid_09: ['life.riddle.rid_09.o1', 'life.riddle.rid_09.o2', 'life.riddle.rid_09.o3', 'life.riddle.rid_09.why'],
    rid_10: ['life.riddle.rid_10.o1', 'life.riddle.rid_10.o2', 'life.riddle.rid_10.o3', 'life.riddle.rid_10.why'],
    rid_11: ['life.riddle.rid_11.o1', 'life.riddle.rid_11.o2', 'life.riddle.rid_11.o3', 'life.riddle.rid_11.why'],
    rid_12: ['life.riddle.rid_12.o1', 'life.riddle.rid_12.o2', 'life.riddle.rid_12.o3', 'life.riddle.rid_12.why'],
    rid_13: ['life.riddle.rid_13.o1', 'life.riddle.rid_13.o2', 'life.riddle.rid_13.o3', 'life.riddle.rid_13.why'],
    rid_14: ['life.riddle.rid_14.o1', 'life.riddle.rid_14.o2', 'life.riddle.rid_14.o3', 'life.riddle.rid_14.why'],
    rid_15: ['life.riddle.rid_15.o1', 'life.riddle.rid_15.o2', 'life.riddle.rid_15.o3', 'life.riddle.rid_15.why'],
    rid_16: ['life.riddle.rid_16.o1', 'life.riddle.rid_16.o2', 'life.riddle.rid_16.o3', 'life.riddle.rid_16.why'],
    rid_17: ['life.riddle.rid_17.o1', 'life.riddle.rid_17.o2', 'life.riddle.rid_17.o3', 'life.riddle.rid_17.why'],
    rid_18: ['life.riddle.rid_18.o1', 'life.riddle.rid_18.o2', 'life.riddle.rid_18.o3', 'life.riddle.rid_18.why'],
    rid_19: ['life.riddle.rid_19.o1', 'life.riddle.rid_19.o2', 'life.riddle.rid_19.o3', 'life.riddle.rid_19.why'],
    rid_20: ['life.riddle.rid_20.o1', 'life.riddle.rid_20.o2', 'life.riddle.rid_20.o3', 'life.riddle.rid_20.why'],
    rid_21: ['life.riddle.rid_21.o1', 'life.riddle.rid_21.o2', 'life.riddle.rid_21.o3', 'life.riddle.rid_21.why'],
    rid_22: ['life.riddle.rid_22.o1', 'life.riddle.rid_22.o2', 'life.riddle.rid_22.o3', 'life.riddle.rid_22.why'],
    rid_23: ['life.riddle.rid_23.o1', 'life.riddle.rid_23.o2', 'life.riddle.rid_23.o3', 'life.riddle.rid_23.why'],
    rid_24: ['life.riddle.rid_24.o1', 'life.riddle.rid_24.o2', 'life.riddle.rid_24.o3', 'life.riddle.rid_24.why'],
    rid_25: ['life.riddle.rid_25.o1', 'life.riddle.rid_25.o2', 'life.riddle.rid_25.o3', 'life.riddle.rid_25.why'],
    rid_26: ['life.riddle.rid_26.o1', 'life.riddle.rid_26.o2', 'life.riddle.rid_26.o3', 'life.riddle.rid_26.why'],
    rid_27: ['life.riddle.rid_27.o1', 'life.riddle.rid_27.o2', 'life.riddle.rid_27.o3', 'life.riddle.rid_27.why'],
    rid_28: ['life.riddle.rid_28.o1', 'life.riddle.rid_28.o2', 'life.riddle.rid_28.o3', 'life.riddle.rid_28.why'],
    rid_29: ['life.riddle.rid_29.o1', 'life.riddle.rid_29.o2', 'life.riddle.rid_29.o3', 'life.riddle.rid_29.why'],
    rid_30: ['life.riddle.rid_30.o1', 'life.riddle.rid_30.o2', 'life.riddle.rid_30.o3', 'life.riddle.rid_30.why'],
};
