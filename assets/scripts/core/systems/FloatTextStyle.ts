// @spec-source → 主戰場UI規格書.md (doc_ui_0001) §3.2；PROG-2-9401 受擊表現與跳傷害字
/**
 * FloatTextStyle — 飄字樣式表與錯開位移（純資料與純函式，不依賴 cc 引擎，可直接單元測試）。
 *
 * 規格（2026-11-18 使用者選定）：
 *   - 一般傷害：白字往上飄。
 *   - 爆擊：金色大字，放大後回彈。
 *   - 治療：綠字。
 *   - 閃避：灰字。
 *   - 數字要清楚（描邊）；同一單位短時間連續跳字要錯開，不能疊在一起。
 *
 * Unity 對照：DamagePopup 的 ScriptableObject 樣式表 + 同一目標的堆疊偏移計算。
 */

/**
 * 飄字類型 — 決定外觀（顏色/大小/動畫速度）。
 * 擴充方式：在此新增類型名稱，並在 FLOAT_TEXT_STYLES 加入對應設定。
 */
export type FloatTextType =
    | 'dmg_player'  // 我方單位受傷（白）
    | 'dmg_enemy'   // 敵方單位受傷（白）
    | 'dmg_crit'    // 暴擊傷害（金色大字，放大後回彈）
    | 'dmg_heavy'   // 重擊（非暴擊但一下打掉大量兵力；橘色中大字，PROG-2-9412）
    | 'dmg_burn'    // 燃燒／火格回合扣血（橘紅，讓玩家分得出是燒傷不是被打）
    | 'dmg_dot_poison' // 中毒／持續減益回合扣血（紫綠）
    | 'dmg_miss'    // 閃避（灰）
    | 'heal'        // 治療量（綠）
    | 'status'      // 狀態效果（暈眩/Buff，水藍）
    | 'status_buff'    // 增益狀態（金綠）
    | 'status_debuff'  // 減益狀態（橘紅）
    | 'status_control' // 控制狀態（紫）
    | 'poison'      // 毒箭上身（紫綠，PROG-2-9731；數值由 data/battle-ui-feedback.json 覆蓋）
    | 'hint'        // 場景提示 / Debug 用（半透明白）
    | 'loot'        // 掠奪資源（金色，戰法系統 §H-3）
    | 'defeat'      // 單位倒下的漫畫式短字（白字深描邊，系統字型；小兵／武將共用）
    | 'sp_gain';    // 擊殺後光點飛向主將的「+N SP」（UnitRenderer 自建節點，只讀字級／顏色／描邊）

/** 純資料色彩（避免依賴 cc.Color，才能在單元測試直接比對）。 */
export interface FloatRgba { r: number; g: number; b: number; a: number }

export interface FloatTextStyle {
    color: FloatRgba;
    fontSize: number;
    isBold: boolean;
    durationMs: number;    // 飄字存在總時長（毫秒）
    risePixels: number;    // 向上飄動的像素距離
    /** 出現時的起始縮放（< 1 = 由小彈出）。 */
    startScale: number;
    /** 彈出峰值縮放；與 startScale、1 組成「起始 → 峰值 → 回彈到 1」三段。 */
    peakScale: number;
    /** 起始 → 峰值 的秒數；0 表示沒有放大段（沿用舊的「由大縮回」）。 */
    popInSec: number;
    /** 峰值 → 1 的回彈秒數（使用 backOut 緩動，產生回彈感）。 */
    settleSec: number;
    maxConcurrent: number; // 同類型同時存在上限；超過時強制回收最舊節點
    randomOffsetX: number; // ±隨機水平偏移（小幅；主要的錯開由 floatStaggerOffset 負責）
    /** 描邊（系統字型才生效；BMFont 的描邊已烘在貼圖裡）。 */
    outlineColor: FloatRgba;
    outlineWidth: number;
}

const OUTLINE_DARK: FloatRgba = { r: 20, g: 20, b: 30, a: 255 };

/**
 * 手機小螢幕飄字放大目標：實際螢幕像素 / 設計單位的下限（812x375 約 0.347，會放大到此值；1920x1080 為 1 不放大）。
 * 由 BattleReadableScale.readableScaleFor 換算倍率，上限 2 倍。
 */
export const FLOAT_READABLE_TARGET = 0.4;

/** 沒有特別設計彈出的舊類型：保持「一出現就是大字、0.15 秒縮回 1」的原行為。 */
function legacyPop(scalePop: number): Pick<FloatTextStyle, 'startScale' | 'peakScale' | 'popInSec' | 'settleSec'> {
    return { startScale: scalePop, peakScale: scalePop, popInSec: 0, settleSec: 0.15 };
}

/**
 * 各類型外觀設定一覽 — 視覺調整只需改這裡，程式邏輯不要動。
 */
export const FLOAT_TEXT_STYLES: Readonly<Record<FloatTextType, FloatTextStyle>> = {
    // 一般傷害：白字，小幅彈出（0.6 → 1.3 → 1）
    // 方案B（#4986）：字色維持白，陣營色改放在描邊：我方受傷珊瑚紅邊、敵方受傷冰藍邊；暴擊金、重擊橘不變
    dmg_player: { color: { r: 255, g: 255, b: 255, a: 255 }, fontSize: 52, isBold: true, durationMs: 900, risePixels: 90,
        startScale: 0.6, peakScale: 1.3, popInSec: 0.06, settleSec: 0.10, maxConcurrent: 12, randomOffsetX: 8,
        outlineColor: { r: 230, g: 85, b: 70, a: 255 }, outlineWidth: 3 },
    dmg_enemy: { color: { r: 255, g: 255, b: 255, a: 255 }, fontSize: 52, isBold: true, durationMs: 900, risePixels: 90,
        startScale: 0.6, peakScale: 1.3, popInSec: 0.06, settleSec: 0.10, maxConcurrent: 12, randomOffsetX: 8,
        outlineColor: { r: 60, g: 140, b: 220, a: 255 }, outlineWidth: 3 },
    // 爆擊：金色大字，放大到 2 倍後回彈到 1（backOut 會稍微過衝再收）
    dmg_crit: { color: { r: 255, g: 210, b: 40, a: 255 }, fontSize: 66, isBold: true, durationMs: 1000, risePixels: 110,
        startScale: 0.5, peakScale: 2.0, popInSec: 0.09, settleSec: 0.12, maxConcurrent: 8, randomOffsetX: 10,
        outlineColor: { r: 110, g: 45, b: 0, a: 255 }, outlineWidth: 4 },
    // 重擊（PROG-2-9412）：橘色、比一般大、比爆擊小，玩家一眼分得出「這下打得重」。
    // 避開地形適性飄字的綠 #48C774／藍 #3273DC／紅 #F14668，也不和爆擊金撞色。
    dmg_heavy: { color: { r: 255, g: 150, b: 40, a: 255 }, fontSize: 64, isBold: true, durationMs: 1000, risePixels: 105,
        startScale: 0.55, peakScale: 1.65, popInSec: 0.08, settleSec: 0.13, maxConcurrent: 10, randomOffsetX: 9,
        outlineColor: { r: 95, g: 30, b: 0, a: 255 }, outlineWidth: 4 },
    // 持續傷害回合扣血（燃燒／中毒）：比一般傷害小一級、不彈出重擊，顏色讓玩家一眼看出是持續傷害
    dmg_burn: { color: { r: 255, g: 120, b: 40, a: 255 }, fontSize: 54, isBold: true, durationMs: 1000, risePixels: 90,
        startScale: 0.7, peakScale: 1.2, popInSec: 0.07, settleSec: 0.10, maxConcurrent: 10, randomOffsetX: 10,
        outlineColor: { r: 110, g: 20, b: 0, a: 255 }, outlineWidth: 3 },
    dmg_dot_poison: { color: { r: 170, g: 255, b: 110, a: 255 }, fontSize: 54, isBold: true, durationMs: 1000, risePixels: 90,
        startScale: 0.7, peakScale: 1.2, popInSec: 0.07, settleSec: 0.10, maxConcurrent: 10, randomOffsetX: 10,
        outlineColor: { r: 70, g: 20, b: 100, a: 255 }, outlineWidth: 3 },
    // SP 飄字：金黃、描邊與其他飄字一致；飛行軌跡與時長仍由 UnitRenderer.playSpGainAnimation 的 tween 決定
    sp_gain: { color: { r: 255, g: 230, b: 80, a: 255 }, fontSize: 30, isBold: true, durationMs: 900, risePixels: 60,
        ...legacyPop(1.0), maxConcurrent: 6, randomOffsetX: 0, outlineColor: OUTLINE_DARK, outlineWidth: 2 },
    // 閃避：灰字，不彈出
    dmg_miss: { color: { r: 175, g: 175, b: 175, a: 255 }, fontSize: 40, isBold: false, durationMs: 800, risePixels: 70,
        ...legacyPop(1.0), maxConcurrent: 8, randomOffsetX: 6, outlineColor: OUTLINE_DARK, outlineWidth: 2 },
    // 治療：綠字（BMFont 貼圖本身已是綠色，這裡的色值是系統字型後備；用偏亮的綠避免相乘後變暗）
    heal: { color: { r: 190, g: 255, b: 170, a: 255 }, fontSize: 48, isBold: true, durationMs: 1000, risePixels: 85,
        startScale: 0.7, peakScale: 1.2, popInSec: 0.07, settleSec: 0.10, maxConcurrent: 10, randomOffsetX: 8,
        outlineColor: { r: 10, g: 70, b: 20, a: 255 }, outlineWidth: 3 },
    // 狀態（暈眩／定身／增減益，PROG-2-9435）：以前 30px 細字、無彈出，壓在部隊框上幾乎讀不到，
    // 改成比一般傷害小一級的粗字、小幅彈出、深色粗描邊，停留拉長，玩家看得出自己的招讓誰中了什麼狀態
    status: { color: { r: 100, g: 220, b: 255, a: 255 }, fontSize: 42, isBold: true, durationMs: 1500, risePixels: 85,
        startScale: 0.7, peakScale: 1.25, popInSec: 0.07, settleSec: 0.10, maxConcurrent: 10, randomOffsetX: 20,
        outlineColor: OUTLINE_DARK, outlineWidth: 3 },
    // 狀態飄字依極性分色（PROG-2-9857）：增益金綠、減益橘紅、控制紫，玩家一眼分得出好壞
    status_buff: { color: { r: 190, g: 255, b: 120, a: 255 }, fontSize: 42, isBold: true, durationMs: 1500, risePixels: 85,
        startScale: 0.7, peakScale: 1.25, popInSec: 0.07, settleSec: 0.10, maxConcurrent: 10, randomOffsetX: 20,
        outlineColor: { r: 30, g: 90, b: 20, a: 255 }, outlineWidth: 3 },
    status_debuff: { color: { r: 255, g: 130, b: 70, a: 255 }, fontSize: 42, isBold: true, durationMs: 1500, risePixels: 85,
        startScale: 0.7, peakScale: 1.25, popInSec: 0.07, settleSec: 0.10, maxConcurrent: 10, randomOffsetX: 20,
        outlineColor: { r: 110, g: 20, b: 0, a: 255 }, outlineWidth: 3 },
    status_control: { color: { r: 215, g: 150, b: 255, a: 255 }, fontSize: 42, isBold: true, durationMs: 1500, risePixels: 85,
        startScale: 0.7, peakScale: 1.25, popInSec: 0.07, settleSec: 0.10, maxConcurrent: 10, randomOffsetX: 20,
        outlineColor: { r: 60, g: 20, b: 100, a: 255 }, outlineWidth: 3 },
    // 毒箭上身（PROG-2-9731，使用者選「毒紫綠」）：亮綠字配紫黑描邊；顏色與大小以 battle-ui-feedback.json 為準
    poison: { color: { r: 170, g: 255, b: 110, a: 255 }, fontSize: 46, isBold: true, durationMs: 1300, risePixels: 85,
        startScale: 0.7, peakScale: 1.3, popInSec: 0.07, settleSec: 0.10, maxConcurrent: 8, randomOffsetX: 16,
        outlineColor: { r: 70, g: 20, b: 100, a: 255 }, outlineWidth: 3 },
    loot: { color: { r: 255, g: 215, b: 0, a: 255 }, fontSize: 32, isBold: true, durationMs: 1400, risePixels: 100,
        ...legacyPop(1.2), maxConcurrent: 10, randomOffsetX: 12, outlineColor: OUTLINE_DARK, outlineWidth: 2 },
    // 單位倒下短字：白字、小幅彈出、停留短；無血腥，只是漫畫式「啪」一聲
    defeat: { color: { r: 255, g: 255, b: 255, a: 255 }, fontSize: 44, isBold: true, durationMs: 850, risePixels: 70,
        startScale: 0.5, peakScale: 1.5, popInSec: 0.08, settleSec: 0.12, maxConcurrent: 6, randomOffsetX: 10,
        outlineColor: { r: 40, g: 40, b: 70, a: 255 }, outlineWidth: 4 },
    hint: { color: { r: 255, g: 255, b: 200, a: 150 }, fontSize: 22, isBold: false, durationMs: 2000, risePixels: 40,
        ...legacyPop(1.0), maxConcurrent: 6, randomOffsetX: 0, outlineColor: { r: 20, g: 20, b: 30, a: 150 }, outlineWidth: 1 },
};

/** 以資料檔覆蓋某個飄字類型的外觀（只覆蓋有給的欄位）；PROG-2-9731 毒字從 JSON 讀色與大小 */
export function overrideFloatTextStyle(type: FloatTextType, patch: Partial<Pick<FloatTextStyle, 'color' | 'outlineColor' | 'fontSize' | 'durationMs'>>): void {
    Object.assign(FLOAT_TEXT_STYLES[type], patch);
}

/** 閃避飄字文案。miss 的 BMFont 只有小寫 i/m/s 三個字，裝不下中文，所以閃避改走系統字型（見 BattleSceneLoader）。 */
export const FLOAT_MISS_TEXT = '閃避';

/** 同一錨點（單位）在這個視窗內連續跳字視為「連續」，要錯開位置（舊式後備：未提供存活時間時使用）。 */
export const FLOAT_STAGGER_WINDOW_MS = 450;
/**
 * PROG-2-9402：前一個字存活時間的這個比例內，視為「仍佔位」，新字必須錯開。
 * 原本只看固定 450 毫秒，爆擊字存在 1100 毫秒，晚 450 毫秒以上的閃避字就疊在大字上。
 * 70% 之後字已在淡出（後半段淡出），可以回到原位。
 */
export const FLOAT_STAGGER_OCCUPY_RATIO = 0.7;
/** 錯開位移循環長度：超過就回到第一格，避免一路往下堆到畫面外。 */
const FLOAT_STAGGER_CYCLE = 5;
/** 第 N 個連續飄字的水平位移（像素）：中、右、左、小右、小左，左右交錯不重疊。 */
const FLOAT_STAGGER_X: ReadonlyArray<number> = [0, 26, -26, 13, -13];
/** 每多一個連續飄字的最小垂直間距（像素，新字往下）。 */
const FLOAT_STAGGER_STEP_Y = 30;
/**
 * PROG-2-9402：相鄰兩字的垂直間距 = 兩字「有效高度」平均 * 此係數，並不小於 FLOAT_STAGGER_STEP_Y。
 * 有效高度 = fontSize * (1 + (peakScale - 1) / 2)；峰值放大只持續約 0.25 秒就回彈到 1，
 * 所以取峰值與 1 倍的中間值。爆擊(78px, 峰值 2 倍)有效高度 117，接閃避(40px)間距約 47 像素。
 */
// 總 PM 12/13 裁定：字距至少等於字高（原為 0.6 倍），狀態字連疊時才不會互相蓋住
const FLOAT_STAGGER_GAP_RATIO = 1.0;
/** 垂直位移上限（像素，往下為負）：總 PM 12/13 放寬到 340，讓 8 個狀態字（7 格 × 約 46px）能完整排開。 */
const FLOAT_STAGGER_MAX_Y = 340;

/**
 * 第 index 個（0 起算）連續飄字的位移。index 0 = 不位移。純函式。
 */
export function floatStaggerOffset(index: number): { x: number; y: number } {
    const slot = ((Math.floor(index) % FLOAT_STAGGER_CYCLE) + FLOAT_STAGGER_CYCLE) % FLOAT_STAGGER_CYCLE;
    return { x: FLOAT_STAGGER_X[slot], y: slot * FLOAT_STAGGER_STEP_Y };
}

/** 同錨點連續傷害字的垂直錯開步長（像素，往下）與循環格數：第 3 格後回到第 1 格。 */
export const FLOAT_ANCHOR_STACK_STEP_PX = 24;
export const FLOAT_ANCHOR_STACK_CYCLE = 3;

/**
 * 同錨點第 index 個（0 起算）連續傷害字的 Y 偏移（像素，負值為往下）。純函式。
 * 第 0 格不偏移；每多一格往下 24px；超過 FLOAT_ANCHOR_STACK_CYCLE 格循環，不會一路堆出畫面。
 * 注意：FloatTextSystem 目前已用 FloatStaggerTracker 做同錨點錯開，接線前需先決定只保留一套。
 */
export function floatAnchorStackOffsetY(index: number): number {
    const slot = ((Math.floor(index) % FLOAT_ANCHOR_STACK_CYCLE) + FLOAT_ANCHOR_STACK_CYCLE) % FLOAT_ANCHOR_STACK_CYCLE;
    return -slot * FLOAT_ANCHOR_STACK_STEP_PX;
}

/** 飄字的有效高度（像素），用來估算與相鄰字的垂直間距。純函式。 */
export function floatEffectiveHeight(style: Pick<FloatTextStyle, 'fontSize' | 'peakScale'>): number {
    return style.fontSize * (1 + (Math.max(1, style.peakScale) - 1) / 2);
}

/**
 * 記錄各錨點（通常是單位 id）目前被哪些飄字佔位，回報「這個字要放第幾格、位移多少」。
 * PROG-2-9402：佔位時間依「前一個字的存活時間」判斷，而不是固定視窗。
 * 只存少量數字，不配置節點；過期的鍵會在數量偏多時順便清掉。
 */
/**
 * 跳字存活時間換成真實毫秒（PROG-2-10363）：durationMs 是 tween 時間，會被戰場 x2／x3 與敵方回合 x1.5 縮短，
 * 錯開佔位用的是真實時鐘，要除以倍率才不會佔位比字實際壽命長。倍率夾在 [0.25, 8]，暫停（極小值）時不會算出天文數字。
 */
export function floatRealLifeMs(durationMs: number, timeScale: number): number {
    const scale = Number.isFinite(timeScale) ? Math.min(8, Math.max(0.25, timeScale)) : 1;
    return durationMs / scale;
}

/**
 * 呼叫端手上只有座標、沒有單位 id 時的錯開錨點（PROG-2-10363）：同一格附近的字視為同一錨點，才會依序錯開不疊字。
 * 世界座標以 0.5 為單位量化（一格約 0.86），y 不參與（同格不同高度仍是同一堆字）。
 */
export function floatPositionAnchorKey(pos: { x: number; z: number }): string {
    return `pos:${Math.round(pos.x * 2)},${Math.round(pos.z * 2)}`;
}

/**
 * 同一錨點仍在畫面上的字數達上限（PROG-2-10643）時，回傳要快速淡出的最舊字在 starts 裡的索引；未達上限回傳 -1。純函式。
 * 錯開格數只有 FLOAT_STAGGER_CYCLE 格，第 cap+1 字若不先讓出格子，就會疊在仍可見的第 1 字上。
 * @param starts 同錨點各字目前的起始時間（毫秒），順序不限
 * @param cap    同錨點同時存活的上限（≤ 0 視為不限制）
 */
export function floatAnchorEvictIndex(starts: readonly number[], cap: number): number {
    if (cap <= 0 || starts.length < cap) return -1;
    let oldest = 0;
    for (let i = 1; i < starts.length; i++) if (starts[i] < starts[oldest]) oldest = i;
    return oldest;
}

export class FloatStaggerTracker {
    private readonly records = new Map<string, { busyUntilMs: number; count: number; lastY: number; lastHeight: number }>();

    /** @param windowMs 未提供 lifeMs 時的佔位時間（毫秒）。 */
    constructor(private readonly windowMs = FLOAT_STAGGER_WINDOW_MS) {}

    /**
     * 安排一個新飄字。
     * @param lifeMs   這個字的存活時間（毫秒）；省略則用 windowMs
     * @param heightPx 這個字的有效高度（見 floatEffectiveHeight）；省略則只用最小間距
     */
    place(key: string, nowMs: number, lifeMs?: number, heightPx = 0): { index: number; x: number; y: number } {
        const rec = this.records.get(key);
        const occupied = !!rec && nowMs <= rec.busyUntilMs;
        // 循環只管左右（x）：滿 FLOAT_STAGGER_CYCLE 格後 x 回到第一格，但 y 仍接續往下（QA 12/13 項3 b1：
        // 原本第 6 字 y 回到 0，與第 1 字完全重疊）。垂直總量由 FLOAT_STAGGER_MAX_Y 封頂。
        const index = occupied ? rec!.count % FLOAT_STAGGER_CYCLE : 0;
        let y = 0;
        if (occupied) {
            // PROG-2-9402：往「下」錯開（y 為負）。舊字會繼續往上飄，兩者只會越離越遠；
            // 若往上錯開，新字剛好落在舊字已飄高的位置而疊字。間距依兩字大小決定，大字（爆擊）後面的字壓得更低
            const gap = Math.max(FLOAT_STAGGER_STEP_Y, (rec!.lastHeight + heightPx) / 2 * FLOAT_STAGGER_GAP_RATIO);
            y = Math.max(rec!.lastY - gap, -FLOAT_STAGGER_MAX_Y);
        }
        const holdMs = (lifeMs ?? this.windowMs / FLOAT_STAGGER_OCCUPY_RATIO) * FLOAT_STAGGER_OCCUPY_RATIO;
        // 佔位到所有仍在畫面上的字都淡出為止
        const busyUntilMs = Math.max(nowMs + holdMs, occupied ? rec!.busyUntilMs : 0);
        this.records.set(key, { busyUntilMs, count: (occupied ? rec!.count : 0) + 1, lastY: y, lastHeight: heightPx });
        if (this.records.size > 64) this.prune(nowMs);
        return { index, x: FLOAT_STAGGER_X[index], y };
    }

    /** 回傳這次飄字的連續序號（0 = 第一格）。相容舊介面。 */
    next(key: string, nowMs: number, lifeMs?: number): number {
        return this.place(key, nowMs, lifeMs).index;
    }

    private prune(nowMs: number): void {
        for (const [key, rec] of this.records) {
            if (nowMs > rec.busyUntilMs) this.records.delete(key);
        }
    }
}

// ─────────────────────────────────────────
//  同單位短時間連打合併（dmgtext-stack）
// ─────────────────────────────────────────

/** 同一單位這段時間內（毫秒，真實時間）算同一波連打 */
export const FLOAT_BURST_WINDOW_MS = 150;
/** 一波連打最多同時顯示幾個字；超過的併入最後一個字（顯示總和） */
export const FLOAT_BURST_MAX_SHOWN = 4;

/** 傷害類跳字型別：只有這些數字字會合併 */
export function isFloatBurstType(type: FloatTextType): boolean {
    return type === 'dmg_player' || type === 'dmg_enemy' || type === 'dmg_crit' || type === 'dmg_heavy' || type === 'heal';
}

/** 只接受整數字串（可帶正負號，治療字是「+N」）；其他文字回 null，不合併 */
export function parseFloatBurstValue(text: string): number | null {
    return /^[+-]?\d+$/.test(text) ? Number(text) : null;
}

/** 合併記錄用的錨點：治療與傷害分開算，同單位同時被打又被補不會互相併成一個數字 */
export function floatBurstKey(anchor: string, type: FloatTextType): string {
    return type === 'heal' ? `${anchor}|heal` : anchor;
}

/** 合併後的顯示字：治療補回「+」，傷害的負號由總和本身帶出 */
export function floatBurstText(type: FloatTextType, total: number): string {
    return type === 'heal' && total >= 0 ? `+${total}` : `${total}`;
}

// ─────────────────────────────────────────
//  減少動態、層級、同字狀態 ×N
// ─────────────────────────────────────────

/** 減少動態時的彈出峰值上限（不再放大成 2 倍的暴擊大字） */
export const FLOAT_CALM_PEAK_MAX = 1.15;

/**
 * 依「減少動態」調整彈出：不歪斜、峰值壓低、回彈改平順緩動。純函式；資訊（上飄與淡出）不受影響。
 * @param tilt     暴擊字原本的歪斜角度（度）
 * @param peakBase 原本的彈出峰值倍率
 */
export function floatMotionFor(calm: boolean, tilt: number, peakBase: number): { tilt: number; peakBase: number; settleEasing: 'backOut' | 'quadOut' } {
    if (!calm) return { tilt, peakBase, settleEasing: 'backOut' };
    return { tilt: 0, peakBase: Math.min(peakBase, FLOAT_CALM_PEAK_MAX), settleEasing: 'quadOut' };
}

/** 層級權重：數字越大越在上面。暴擊／重擊 > 傷害 > 治療／閃避 > 狀態 > 提示 */
export function floatLayerWeight(type: FloatTextType): number {
    switch (type) {
        case 'dmg_crit': return 6;
        case 'dmg_heavy': return 5;
        case 'dmg_player': case 'dmg_enemy': case 'dmg_burn': case 'dmg_dot_poison': return 4;
        case 'heal': case 'dmg_miss': case 'defeat': return 3;
        case 'hint': return 1;
        default: return 2;
    }
}

/**
 * 新字要插到的兄弟索引：比它權重高的字當中最低的那個位置（插在它們下面）；沒有比它高的就放最上層。純函式。
 * @param heavierIndices 權重比新字高的字目前的兄弟索引
 * @param topIndex       最上層索引（新字剛掛上去時的位置）
 */
export function floatLayerInsertIndex(heavierIndices: readonly number[], topIndex: number): number {
    let at = topIndex;
    for (const i of heavierIndices) if (i < at) at = i;
    return at;
}

/** 同字狀態合併時使用的型別（狀態字：增益、減益、控制、一般、毒） */
export function isFloatRepeatType(type: FloatTextType): boolean {
    return type === 'status' || type === 'status_buff' || type === 'status_debuff' || type === 'status_control' || type === 'poison';
}

/** 狀態字視窗：同單位同文字在這段真實時間內再跳，就改成「文字 ×N」 */
export const FLOAT_REPEAT_WINDOW_MS = 600;

/** 第 count 次的顯示字（1 次維持原字） */
export function floatRepeatText(text: string, count: number): string {
    return count <= 1 ? text : `${text} ×${count}`;
}

/** 同單位同文字的狀態字合併記錄。純邏輯，只存參照與數字。 */
export class FloatRepeatMerger<T extends { startMs: number }> {
    private readonly records = new Map<string, { ref: T; count: number; startMs: number }>();

    /** 有仍活著的同字就累加並回傳；否則回 null（呼叫端新增節點後再 register） */
    hit(key: string, nowMs: number, windowMs: number, isAlive: (ref: T) => boolean): { ref: T; count: number } | null {
        const rec = this.records.get(key);
        if (!rec) return null;
        // 節點被物件池重用會換 startMs；超過視窗或已回收就不併
        if (rec.ref.startMs !== rec.startMs || nowMs - rec.startMs > windowMs || !isAlive(rec.ref)) {
            this.records.delete(key);
            return null;
        }
        rec.count++;
        return { ref: rec.ref, count: rec.count };
    }

    register(key: string, ref: T): void {
        this.records.set(key, { ref, count: 1, startMs: ref.startMs });
        if (this.records.size > 64) {
            for (const [k, r] of this.records) if (r.ref.startMs !== r.startMs) this.records.delete(k);
        }
    }
}

export interface FloatBurstDecision<T> {
    /** true：不要新增節點，改把 value 併入 target 並以 total 重設文字 */
    merge: boolean;
    target: T | null;
    total: number;
}

/**
 * 同錨點連打合併。純邏輯，與動態設定（減少動態）無關，兩種模式行為相同。
 * 窗內已有 maxShown 個字時，新字併入最後一個字；否則登記為新字（呼叫端新增節點後再 register）。
 */
export class FloatBurstMerger<T> {
    private readonly records = new Map<string, { ms: number; total: number; ref: T }[]>();

    constructor(
        private readonly windowMs = FLOAT_BURST_WINDOW_MS,
        private readonly maxShown = FLOAT_BURST_MAX_SHOWN,
    ) {}

    /** 先問：這個字要合併還是新增？合併時內部總和已更新 */
    check(anchor: string, nowMs: number, value: number): FloatBurstDecision<T> {
        const list = this.live(anchor, nowMs);
        if (this.maxShown > 0 && list.length >= this.maxShown) {
            const last = list[list.length - 1];
            last.total += value;
            return { merge: true, target: last.ref, total: last.total };
        }
        return { merge: false, target: null, total: value };
    }

    /** 新增節點後登記（ref 為該字的節點資料） */
    register(anchor: string, nowMs: number, value: number, ref: T): void {
        const list = this.live(anchor, nowMs);
        list.push({ ms: nowMs, total: value, ref });
        this.records.set(anchor, list);
        if (this.records.size > 64) this.prune(nowMs);
    }

    private live(anchor: string, nowMs: number): { ms: number; total: number; ref: T }[] {
        const list = (this.records.get(anchor) ?? []).filter((r) => nowMs - r.ms <= this.windowMs);
        if (list.length > 0) this.records.set(anchor, list); else this.records.delete(anchor);
        return list;
    }

    private prune(nowMs: number): void {
        for (const [key, list] of this.records) {
            if (!list.some((r) => nowMs - r.ms <= this.windowMs)) this.records.delete(key);
        }
    }
}

// ─────────────────────────────────────────
//  避讓棋盤標記（PROG-2-9415）
// ─────────────────────────────────────────

/** 跳字要避開的矩形（UI 座標，中心＋半寬半高）。例如棋盤 buff 格的圖示與倍數。 */
export interface FloatAvoidRect { x: number; y: number; halfW: number; halfH: number }

/** 跳字與標記之間至少留的空隙（像素） */
export const FLOAT_AVOID_MARGIN = 6;
/** 最多水平挪動多少像素；再遠字就離開受擊單位，寧可維持原位 */
export const FLOAT_AVOID_MAX_SHIFT = 140;
/**
 * 大字（爆擊）光半寬就接近上限，正對標記時一定挪不開；上限至少放寬到「字的半寬＋這個距離」，
 * 讓字靠近單位的那一側邊緣最多離原中心這麼遠，字仍貼在受擊單位旁。
 */
export const FLOAT_AVOID_EDGE_REACH = 70;

/** 跳字最寬允許多少像素；超過就等比縮字級，免得長句（攻擊 +40 生命 -96）蓋住名牌（PROG-2-10045） */
export const FLOAT_MAX_WIDTH = 340;
/** 縮字級的下限，再小在戰場上就看不清 */
export const FLOAT_MIN_FONT_SIZE = 28;

/**
 * 長字縮放：依估算寬度把字級縮到不超過 FLOAT_MAX_WIDTH，但不低於 FLOAT_MIN_FONT_SIZE（也不放大）。純函式。
 * 短字（傷害數字、兩三個中文字）寬度不到上限，原樣回傳設定字級。
 */
export function floatFitFontSize(text: string, fontSize: number): number {
    const width = floatHalfWidth(text, { fontSize }) * 2;
    if (width <= FLOAT_MAX_WIDTH) return fontSize;
    const fitted = Math.floor((fontSize * FLOAT_MAX_WIDTH) / width);
    return Math.max(Math.min(FLOAT_MIN_FONT_SIZE, fontSize), fitted);
}

/** 範圍招跨單位錯開的參數（資料來源 battle-juice.json floatPop.spread*，PROG-2-10588） */
export interface FloatSpreadTuning { enabled: boolean; stepYPx: number; stepXPx: number; maxTries: number; marginPx: number }

/** 畫面上已有的字：目前位置、半寬半高、往上飄的總距離與已完成的比例（0～1，依 quadOut 緩動換算） */
export interface FloatSpreadRect { x: number; y: number; halfW: number; halfH: number; rise: number; prog: number }

/** 預測路徑的取樣點數（含起點與終點）：用來檢查「現在不重疊、之後新字追上舊字」的情況 */
const FLOAT_SPREAD_SAMPLES = 5;
const easeQuadOut = (u: number): number => 1 - (1 - u) * (1 - u);

/**
 * 範圍招同幀多個單位各跳一個字時，不同單位的錨點不同，單位內的錯開（FloatStaggerTracker）管不到彼此。
 * 這裡把新字的起點與畫面上「仍可見」的字比對，重疊就往下、往左右挪開。
 *
 * 重疊檢查不只看起點：字都是 quadOut 往上飄，後出現的字起步快、會追上先出現的字，
 * 所以沿著舊字剩餘的生命取樣幾個時間點，新舊兩字在任何一點重疊都算擠（不然剛好挪開、之後又疊上）。
 * 候選順序：第 k 步往下 k*stepYPx，依序試 正中、右 stepXPx、左 stepXPx；全擠不開取重疊數最少者。
 * 結果寫進 out（呼叫端重用同一個物件，不配置）；回傳是否有挪動。純函式，只讀 rects 前 count 筆。
 *
 * @param newRise 新字往上飄的總距離（像素）
 */
export function floatSpreadShift(
    x: number, y: number, halfW: number, halfH: number, newRise: number,
    rects: readonly FloatSpreadRect[], count: number, tuning: FloatSpreadTuning, out: { x: number; y: number },
): boolean {
    out.x = 0; out.y = 0;
    if (!tuning.enabled || count <= 0) return false;
    const overlaps = (dx: number, dy: number): number => {
        let n = 0;
        for (let i = 0; i < count; i++) {
            const r = rects[i];
            if (Math.abs(x + dx - r.x) >= halfW + r.halfW + tuning.marginPx) continue; // 水平不重疊：兩字都只往上飄，x 不變
            const prog = r.prog < 0 ? 0 : r.prog > 1 ? 1 : r.prog;
            const age = 1 - Math.sqrt(1 - prog); // 舊字目前的生命進度（quadOut 反推）
            const steps = age >= 1 || r.rise <= 0 ? 1 : FLOAT_SPREAD_SAMPLES;
            for (let k = 0; k < steps; k++) {
                const tau = steps === 1 ? 0 : (k / (steps - 1)) * (1 - age); // 新字已經過的生命比例
                const oldY = r.y + r.rise * (easeQuadOut(age + tau) - prog);
                const newY = y + dy + newRise * easeQuadOut(tau);
                if (Math.abs(newY - oldY) < halfH + r.halfH + tuning.marginPx) { n++; break; }
            }
        }
        return n;
    };
    const base = overlaps(0, 0);
    if (base === 0) return false;
    let bestN = base, bestX = 0, bestY = 0;
    for (let k = 1; k <= tuning.maxTries; k++) {
        const dy = -k * tuning.stepYPx;
        for (let side = 0; side < 3; side++) {
            const dx = side === 0 ? 0 : side === 1 ? tuning.stepXPx : -tuning.stepXPx;
            const n = overlaps(dx, dy);
            if (n < bestN) { bestN = n; bestX = dx; bestY = dy; }
            if (n === 0) { out.x = dx; out.y = dy; return true; }
        }
    }
    out.x = bestX; out.y = bestY;
    return bestN < base;
}

/** 格子錨點：沒有單位 id 的字（地形、buff、毒、狀態）用「格子」當錨點，同格連發才會依序錯開 */
export function cellFloatAnchor(lane: number, depth: number): string {
    return `cell:${lane}:${depth}`;
}

/**
 * 估算跳字的半寬（像素）。數字與英文約 0.6 字寬，中日韓字約 1 字寬。純函式。
 * 用回彈後的大小（縮放 1）計算：彈出峰值只維持不到 0.1 秒、且還在起點，往上飄的大半段都是縮放 1。
 */
export function floatHalfWidth(text: string, style: Pick<FloatTextStyle, 'fontSize'>): number {
    let units = 0;
    for (const ch of text) units += ch.charCodeAt(0) > 0x2e7f ? 1 : 0.6;
    return (units * style.fontSize) / 2;
}

/**
 * 跳字往上飄的整條路徑若會蓋到任何標記，回傳最小的水平挪動量（左負右正）；不重疊或挪不開都回傳 0。純函式。
 * 挪動上限＝max(maxShift, 半寬＋FLOAT_AVOID_EDGE_REACH)。
 *
 * 路徑視為一根直立長條：x ∈ [startX ± halfW]、y 從 startY − halfH 到 startY + rise + halfH。
 * 候選位置＝每個重疊標記的左右緊貼位置；依挪動距離由小到大試，第一個完全不重疊的就用它。
 * 只用區域變數與傳入陣列，不配置物件（每次跳字呼叫一次，量很小）。
 *
 * Unity 對照：DamagePopup 生成前對 HUD 標記做一次 1D 掃描避讓。
 */
export function floatAvoidShift(
    startX: number, startY: number, halfW: number, halfH: number, rise: number,
    rects: readonly FloatAvoidRect[], margin = FLOAT_AVOID_MARGIN, maxShift = FLOAT_AVOID_MAX_SHIFT,
): number {
    const cap = Math.max(maxShift, halfW + FLOAT_AVOID_EDGE_REACH);
    const bottom = startY - halfH;
    const top = startY + rise + halfH;
    const blocked = (dx: number): boolean => {
        const left = startX + dx - halfW;
        const right = startX + dx + halfW;
        for (const r of rects) {
            if (top <= r.y - r.halfH - margin || bottom >= r.y + r.halfH + margin) continue;
            if (right <= r.x - r.halfW - margin || left >= r.x + r.halfW + margin) continue;
            return true;
        }
        return false;
    };
    if (!blocked(0)) return 0;
    let best = 0;
    let bestAbs = Infinity;
    for (const r of rects) {
        // 多 0.5 像素，避免浮點誤差剛好落在邊界上被判成重疊
        const toLeft = (r.x - r.halfW - margin - halfW - 0.5) - startX;
        const toRight = (r.x + r.halfW + margin + halfW + 0.5) - startX;
        for (let side = 0; side < 2; side++) {
            const dx = side === 0 ? toLeft : toRight;
            const abs = Math.abs(dx);
            if (abs >= bestAbs || abs > cap) continue;
            if (!blocked(dx)) { best = dx; bestAbs = abs; }
        }
    }
    return best;
}
