/**
 * SwornCeremonyStage — 結拜搞笑演出的武將表情表、花版／裙版判斷、時間線（純邏輯，不依賴 cc，tests 直接跑）。
 *
 * 座標為 Q 版圖的歸一化比例（0–1）。九位已取自試看檔 v7c，其餘為預設值（標註「待量測」）。
 * 不使用 cc 或任何 Cocos API。
 */

/** 正式開關，預設關閉。開啟前需總PM 同意。 */
export const SWORN_FUNNY_CEREMONY_ENABLED = false;

export interface SwornNormPoint {
    readonly x: number;
    readonly y: number;
}

export interface SwornFaceEntry {
    readonly generalId: string;
    readonly name: string;
    readonly skin: 'deep' | 'light';
    readonly faceCenter: SwornNormPoint;
    readonly headTop: SwornNormPoint;
    /** 髮色；null = 不染髮（hair color waits for Codex layered art，不憑空填色） */
    readonly hairColor: string | null;
    /** 衣色（十六進位，取自 chibi 圖身體區採樣）；無圖者暫為 #808080 */
    readonly clothColor: string;
}

/** 預設座標（待量測） */
const FACE_CENTER_DEFAULT: SwornNormPoint = { x: 0.5, y: 0.3 };
const HEAD_TOP_DEFAULT: SwornNormPoint = { x: 0.5, y: 0.12 };

/** 未列入表的武將用的預設（膚色 light） */
export const SWORN_FACE_DEFAULT: SwornFaceEntry = {
    generalId: '__default__',
    name: '預設',
    skin: 'light',
    faceCenter: FACE_CENTER_DEFAULT,
    headTop: HEAD_TOP_DEFAULT,
    hairColor: null, // hair color waits for Codex layered art
    clothColor: '#808080', // TODO 無對應 chibi 圖，待量測
};

/**
 * 武將表情表（至少含下列 14 位；其餘武將走 SWORN_FACE_DEFAULT）。
 * 座標取自試看檔 v7c 的 CFG（hx / hcy / top），換算為 Q 版圖框歸一化比例：
 *   faceCenter = (hx, hcy)，headTop = (hx, top)。
 * 已實測（v7c 有列）：劉備、關羽、趙雲、蔡琰、甄姬、大喬、張飛、馬超、黃忠。
 * 未實測（v7c 未列，維持預設，待量測）：唐姬、董白、曹華、孫尚香、黃月英。
 * 膚色：張飛 deep；馬超、黃忠 light（依派工單）。其餘膚色暫填 light，待量測。
 */
export const SWORN_FACE_TABLE: Readonly<Record<string, SwornFaceEntry>> = Object.freeze({
    // 已實測座標；膚色 deep（依派工單）
    zhang_fei: { generalId: 'zhang_fei', name: '張飛', skin: 'deep', faceCenter: { x: 0.50, y: 0.22 }, headTop: { x: 0.50, y: 0.08 }, hairColor: null, clothColor: '#543f3c' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 已實測座標；膚色 light（依派工單）
    ma_chao: { generalId: 'ma_chao', name: '馬超', skin: 'light', faceCenter: { x: 0.50, y: 0.22 }, headTop: { x: 0.50, y: 0.08 }, hairColor: null, clothColor: '#956a5a' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 已實測座標；膚色 light（依派工單）
    huang_zhong: { generalId: 'huang_zhong', name: '黃忠', skin: 'light', faceCenter: { x: 0.50, y: 0.22 }, headTop: { x: 0.50, y: 0.08 }, hairColor: null, clothColor: '#a47755' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 已實測座標；膚色待量測（暫填 light）
    liu_bei: { generalId: 'liu_bei', name: '劉備', skin: 'light', faceCenter: { x: 0.50, y: 0.22 }, headTop: { x: 0.50, y: 0.06 }, hairColor: null, clothColor: '#827a50' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 已實測座標；膚色待量測（暫填 light）
    guan_yu: { generalId: 'guan_yu', name: '關羽', skin: 'light', faceCenter: { x: 0.66, y: 0.30 }, headTop: { x: 0.66, y: 0.15 }, hairColor: null, clothColor: '#5c4e3b' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 已實測座標；膚色待量測（暫填 light）
    zhao_yun: { generalId: 'zhao_yun', name: '趙雲', skin: 'light', faceCenter: { x: 0.56, y: 0.25 }, headTop: { x: 0.56, y: 0.11 }, hairColor: null, clothColor: '#776165' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 已實測座標；膚色待量測（暫填 light）
    cai_yan: { generalId: 'cai_yan', name: '蔡琰', skin: 'light', faceCenter: { x: 0.52, y: 0.22 }, headTop: { x: 0.52, y: 0.07 }, hairColor: null, clothColor: '#b48c7f' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 已實測座標；膚色待量測（暫填 light）
    zhen_ji: { generalId: 'zhen_ji', name: '甄姬', skin: 'light', faceCenter: { x: 0.50, y: 0.22 }, headTop: { x: 0.50, y: 0.06 }, hairColor: null, clothColor: '#bea1a8' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 已實測座標；膚色待量測（暫填 light）
    da_qiao: { generalId: 'da_qiao', name: '大喬', skin: 'light', faceCenter: { x: 0.52, y: 0.24 }, headTop: { x: 0.52, y: 0.10 }, hairColor: null, clothColor: '#b6847d' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 待量測：座標與膚色（暫填 light）
    tang_ji: { generalId: 'tang_ji', name: '唐姬', skin: 'light', faceCenter: FACE_CENTER_DEFAULT, headTop: HEAD_TOP_DEFAULT, hairColor: null, clothColor: '#986767' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 待量測：座標與膚色（暫填 light）
    dong_bai: { generalId: 'dong_bai', name: '董白', skin: 'light', faceCenter: FACE_CENTER_DEFAULT, headTop: HEAD_TOP_DEFAULT, hairColor: null, clothColor: '#59414a' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 待量測：座標與膚色（暫填 light）
    cao_hua: { generalId: 'cao_hua', name: '曹華', skin: 'light', faceCenter: FACE_CENTER_DEFAULT, headTop: HEAD_TOP_DEFAULT, hairColor: null, clothColor: '#7d757b' }, // 衣色：chibi 圖採樣；hair color waits for Codex layered art
    // 待量測：座標與膚色（暫填 light）
    sun_shang_xiang: { generalId: 'sun_shang_xiang', name: '孫尚香', skin: 'light', faceCenter: FACE_CENTER_DEFAULT, headTop: HEAD_TOP_DEFAULT, hairColor: null, clothColor: '#808080' }, // TODO 無 chibi 圖，衣色待量測；hair color waits for Codex layered art
    // 待量測：座標與膚色（暫填 light）
    huang_yue_ying: { generalId: 'huang_yue_ying', name: '黃月英', skin: 'light', faceCenter: FACE_CENTER_DEFAULT, headTop: HEAD_TOP_DEFAULT, hairColor: null, clothColor: '#808080' }, // TODO 無 chibi 圖，衣色待量測；hair color waits for Codex layered art
});

/** 找不到的武將回傳 SWORN_FACE_DEFAULT。 */
export function getFaceEntry(generalId: string): SwornFaceEntry {
    return Object.prototype.hasOwnProperty.call(SWORN_FACE_TABLE, generalId)
        ? SWORN_FACE_TABLE[generalId]
        : SWORN_FACE_DEFAULT;
}

/** 花被吹走版的少女名單。 */
export const SWORN_FLOWER_BLOW_IDS: readonly string[] = ['dong_bai', 'cao_hua', 'tang_ji'];

/** 任一人在名單，或玩家子嗣未滿 18 歲 → 花版；否則裙版。 */
export function ceremonyVariantFor(pairIds: [string, string], playerChildUnder18: boolean): 'skirt' | 'flower' {
    const hasGirl = pairIds.some(id => SWORN_FLOWER_BLOW_IDS.includes(id));
    return hasGirl || playerChildUnder18 ? 'flower' : 'skirt';
}

/** 未滿 18 歲判定：undefined、null、非有限數字一律視為未滿（查不到年齡當未滿）；< 18 為未滿。 */
export function isUnder18(age: number | undefined | null): boolean {
    if (typeof age !== 'number' || !Number.isFinite(age)) return true;
    return age < 18;
}

/** 子女名單任一人未滿 18 歲 → true；名單為空 → false。年齡查不到者以未滿計。 */
export function childUnder18Flag(childIds: string[], ageOf: (id: string) => number | undefined): boolean {
    return childIds.some(id => isUnder18(ageOf(id)));
}

export interface SwornTimelineStep {
    readonly t: number;
    readonly id: string;
    /** 停留秒數（僅記錄用；timelineAt 以下一步開始時間為界） */
    readonly hold?: number;
}

export const SWORN_TIMELINE: readonly SwornTimelineStep[] = [
    { t: 3.4, id: 'wind_start' },
    { t: 3.9, id: 'stare_hold', hold: 0.5 },
    { t: 4.5, id: 'fall' },
    { t: 5.5, id: 'sit_laugh' },
    { t: 6.5, id: 'rite_done' },
];

export const SWORN_TOTAL_SECONDS = 8;

/**
 * 回傳 sec 所處的步驟 id。
 * 第一步之前回傳 'intro'；每步持續到下一步開始；sec ≥ SWORN_TOTAL_SECONDS 回傳 'end'。
 */
export function timelineAt(sec: number): string {
    if (sec >= SWORN_TOTAL_SECONDS) return 'end';
    let current = 'intro';
    for (const step of SWORN_TIMELINE) {
        if (sec >= step.t) current = step.id;
    }
    return current;
}
