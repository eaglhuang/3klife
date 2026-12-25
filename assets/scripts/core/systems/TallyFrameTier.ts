// @spec-source → 戰場UI規格 battle-ui-layout §2.2 卡牌樣式（品質外框 7 階：白綠藍紫金紅彩）；PROG-2-10881 使用者裁決：外框擴成 7 階
/**
 * TallyFrameTier — 虎符卡「品質外框 7 階」的資料驅動映射（純邏輯，不依賴 cc，可直接單元測試）。
 *
 * - 外框 7 階：白、綠、藍、紫、金、紅、彩（由低到高）；框圖路徑、色調、發光全在
 *   resources/ui-spec/tiger-tally-card-theme.json 的 frameTiers，換主題或補新框圖只改資料。
 * - 品階（R／SR／SSR／UR，卡面稀有度字）與外框階是兩件事：外框階 = f(品階, 星級)，
 *   對照規則在主題資料 frameTierRules，這裡只負責查表與驗證，不寫死對應。
 * - frame 路徑為 null 或缺檔時，畫面端統一用「單一共用框圖」乘 tint 暫代（手機只載一張圖）。
 *
 * Unity 對照：像一張 ScriptableObject 查表（rarity,star → frame preset），View 端只吃 preset。
 */
import type { Rgba, TallyTier } from './TallyCardStyle';

export const TALLY_FRAME_TIER_IDS = ['white', 'green', 'blue', 'purple', 'gold', 'red', 'rainbow'] as const;
export type TallyFrameTierId = typeof TALLY_FRAME_TIER_IDS[number];

export interface TallyFrameTierTheme {
    /** 外框階中文名（白／綠／藍／紫／金／紅／彩），僅供除錯與美術對照 */
    name: string;
    /** 正式框圖路徑（resources 相對路徑，不含副檔名）；null＝尚無美術，改用共用框圖乘 tint */
    frame: string | null;
    /** 直式框圖（287×402，窄版卡用）；null 或沒填＝沿用橫式那一套。戰場卡不讀 */
    framePortrait?: string | null;
    /** 共用框圖乘上的色調（有正式框圖時不使用） */
    tint: Rgba;
    /** 名稱、星級字的主色 */
    accent: Rgba;
    /** 外光暈色；null 不畫 */
    glow: Rgba | null;
}

/** 對照規則：同一品階內，星級達 minStar 的最高一條勝出（minStar 由小到大排列） */
export interface TallyFrameTierRule {
    minStar: number;
    tier: TallyFrameTierId;
}

export type TallyFrameTierRules = Readonly<Record<TallyTier, readonly TallyFrameTierRule[]>>;

/**
 * 依品階與星級查外框階。規則表不合格（空陣列）時退到白框，不拋例外，讓卡面永遠有框。
 */
export function resolveTallyFrameTier(rules: TallyFrameTierRules, tier: TallyTier, starLevel: number): TallyFrameTierId {
    const list = rules[tier] ?? [];
    const star = Number.isFinite(starLevel) ? Math.max(1, Math.floor(starLevel)) : 1;
    let result: TallyFrameTierId = list[0]?.tier ?? 'white';
    for (const rule of list) {
        if (star >= rule.minStar) result = rule.tier;
    }
    return result;
}

/** 外框階的序號 1~7（越大越稀有），排序與徽記用 */
export function tallyFrameTierRank(id: TallyFrameTierId): number {
    return TALLY_FRAME_TIER_IDS.indexOf(id) + 1;
}

/** 彩階色相循環一圈的秒數；畫面端以約 8Hz 低頻更新（TALLY_RAINBOW_TICK_SEC），不逐幀 */
export const TALLY_RAINBOW_PERIOD_SEC = 4;
export const TALLY_RAINBOW_TICK_SEC = 0.125;

/**
 * 彩階描邊的漸層色：依時間讓色相繞一圈（純函式）。hueOffset 0~1 讓光暈與框錯開色相。
 * 飽和度偏低（0.55）、明度滿，維持「彩」而不刺眼；只回傳 Rgba，不依賴 cc。
 */
export function tallyRainbowTint(timeSec: number, hueOffset = 0): Rgba {
    const t = Number.isFinite(timeSec) ? timeSec : 0;
    const hue = ((((t / TALLY_RAINBOW_PERIOD_SEC) + hueOffset) % 1) + 1) % 1;
    const s = 0.55;
    const v = 1;
    const h6 = hue * 6;
    const i = Math.floor(h6) % 6;
    const f = h6 - Math.floor(h6);
    const p = v * (1 - s);
    const q = v * (1 - s * f);
    const u = v * (1 - s * (1 - f));
    const rgb = [[v, u, p], [q, v, p], [p, v, u], [p, q, v], [u, p, v], [v, p, q]][i];
    return [Math.round(rgb[0] * 255), Math.round(rgb[1] * 255), Math.round(rgb[2] * 255), 255];
}

function isRgba(v: unknown): v is Rgba {
    return Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number' && n >= 0 && n <= 255);
}

const TIERS: readonly TallyTier[] = ['R', 'SR', 'SSR', 'UR'];

/** 檢查 frameTiers 與 frameTierRules；回傳缺漏／錯誤說明（空陣列代表合格） */
export function validateTallyFrameTiers(frameTiers: unknown, rules: unknown): string[] {
    const problems: string[] = [];
    const ft = frameTiers as Partial<Record<TallyFrameTierId, TallyFrameTierTheme>> | null;
    if (!ft || typeof ft !== 'object') return ['缺 frameTiers'];
    for (const id of TALLY_FRAME_TIER_IDS) {
        const t = ft[id];
        if (!t) { problems.push(`缺外框階 ${id}`); continue; }
        if (!t.name) problems.push(`${id} 缺 name`);
        if (t.frame !== null && (typeof t.frame !== 'string' || !t.frame)) problems.push(`${id}.frame 需為路徑或 null`);
        if (t.framePortrait !== undefined && t.framePortrait !== null && (typeof t.framePortrait !== 'string' || !t.framePortrait)) problems.push(`${id}.framePortrait 需為路徑或 null`);
        if (!isRgba(t.tint)) problems.push(`${id}.tint 色碼不合法`);
        if (!isRgba(t.accent)) problems.push(`${id}.accent 色碼不合法`);
        if (t.glow !== null && !isRgba(t.glow)) problems.push(`${id}.glow 需為色碼或 null`);
    }
    const r = rules as Partial<Record<TallyTier, TallyFrameTierRule[]>> | null;
    if (!r || typeof r !== 'object') { problems.push('缺 frameTierRules'); return problems; }
    for (const tier of TIERS) {
        const list = r[tier];
        if (!Array.isArray(list) || list.length === 0) { problems.push(`frameTierRules 缺品階 ${tier}`); continue; }
        let prev = 0;
        for (const rule of list) {
            if (!(TALLY_FRAME_TIER_IDS as readonly string[]).includes(rule.tier)) problems.push(`${tier} 規則指到不存在的外框階 ${rule.tier}`);
            if (typeof rule.minStar !== 'number' || rule.minStar <= prev) problems.push(`${tier} 規則 minStar 需由小到大且大於 0`);
            prev = rule.minStar;
        }
        if (list[0].minStar !== 1) problems.push(`${tier} 第一條規則 minStar 必須是 1`);
    }
    return problems;
}
