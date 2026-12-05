// @spec-source → docs/主戰場UI規格書.md §6.3（地形／天氣百分點摘要）；PROG-2-10387 戰場內顯示天氣與季節
/**
 * BattleEnvChip — 戰場頂列「季節・天氣」小標籤的資料與文字（純邏輯，不依賴 cc，可單測）
 *
 * 位置只用「頂端偏移＋距右緣偏移」兩個錨點量，不寫死整體座標；尺寸、字級、配色與各天氣色票
 * 全放 resources/data/battle-env-chip.json（缺欄位或型別不對就逐欄退回 DEFAULT_BATTLE_ENV_CHIP）。
 * 文字走 i18n（battle.env.season.N／battle.env.weather.CODE／battle.env.chip），四語系各一份。
 *
 * Unity 對照：HUD 上一個 TextMeshPro 加 ScriptableObject 版面資料。
 */

/** 資料檔路徑（resources 相對，不含副檔名） */
export const BATTLE_ENV_CHIP_PATH = 'data/battle-env-chip';

export interface BattleEnvChipConfig {
    /** 距頂緣（設計 px）；頂列高 88、標籤高 44 時置中為 22 */
    top: number;
    /** 距右緣（設計 px）：要讓開右側功能鈕列（約 536）再加間距 */
    right: number;
    width: number;
    height: number;
    fontSize: number;
    /** 底板填色與外框（#RRGGBB） */
    fill: string;
    fillAlpha: number;
    ring: string;
    /** 預設字色與各天氣代碼字色 */
    defaultTint: string;
    weatherTint: Record<string, string>;
}

export const DEFAULT_BATTLE_ENV_CHIP: BattleEnvChipConfig = {
    top: 22,
    right: 556,
    width: 260,
    height: 44,
    fontSize: 24,
    fill: '#160F09',
    fillAlpha: 215,
    ring: '#8A6A2F',
    defaultTint: '#F2E6C8',
    weatherTint: {
        SUNNY: '#FFD66B',
        RAINY: '#8EC5FF',
        FOG: '#C9D3DA',
        WINDY: '#9FE3C2',
        NIGHT: '#B3A4FF',
        THUNDER: '#FFE15A',
        SNOW: '#E4F0FF',
        SANDSTORM: '#E0B56A',
    },
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim());

/** 把載入的 JSON 轉成設定；每個欄位各自驗證，壞的退回預設（寧可少換一項，也不讓整個標籤壞掉） */
export function parseBattleEnvChipConfig(raw: unknown): BattleEnvChipConfig {
    const base = DEFAULT_BATTLE_ENV_CHIP;
    const out: BattleEnvChipConfig = { ...base, weatherTint: { ...base.weatherTint } };
    if (!raw || typeof raw !== 'object') return out;
    const src = raw as Record<string, unknown>;
    for (const key of ['top', 'right', 'fillAlpha'] as const) {
        const v = src[key];
        if (isNum(v) && v >= 0) out[key] = v;
    }
    for (const key of ['width', 'height', 'fontSize'] as const) {
        const v = src[key];
        if (isNum(v) && v > 0) out[key] = v;
    }
    out.fillAlpha = Math.min(255, out.fillAlpha);
    for (const key of ['fill', 'ring', 'defaultTint'] as const) {
        const v = src[key];
        if (isHex(v)) out[key] = v.trim();
    }
    const tint = src.weatherTint;
    if (tint && typeof tint === 'object') {
        for (const [code, v] of Object.entries(tint as Record<string, unknown>)) {
            if (isHex(v)) out.weatherTint[code] = v.trim();
        }
    }
    return out;
}

export type EnvChipTranslate = (key: string, ...args: string[]) => string;

/** 季節只收 1～4、天氣沒給就略過；兩者缺一就只顯示另一半，都沒有回空字串（標籤隱藏） */
export function envChipText(t: EnvChipTranslate, weather: string | null, season: number): string {
    const seasonText = Number.isInteger(season) && season >= 1 && season <= 4 ? t(`battle.env.season.${season}`) : '';
    const weatherText = weather ? t(`battle.env.weather.${weather}`) : '';
    if (seasonText && weatherText) return t('battle.env.chip', seasonText, weatherText);
    return seasonText || weatherText;
}

/** 天氣對應字色；沒有色票的天氣用預設色 */
export function envChipTint(cfg: BattleEnvChipConfig, weather: string | null): string {
    return (weather && cfg.weatherTint[weather]) || cfg.defaultTint;
}
