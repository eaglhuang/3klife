/**
 * 生活圈行動點計數的存檔形狀（PM 12/19 裁定、使用者同意：重開不歸零）。
 * 只收 `<武將id>|ap|<季>` 鍵；值為已花掉的行動點（非負整數）。
 */
export type LifeActionPointState = Record<string, number>;

export const LIFE_ACTION_POINT_KEY_MARK = '|ap|';
const MAX_KEYS = 400;

export function isLifeActionPointKey(key: string): boolean {
    return key.includes(LIFE_ACTION_POINT_KEY_MARK);
}

/** 讀檔時清理：丟掉非行動點鍵、非法值；缺欄位回空物件 */
export function normalizeLifeActionPoints(raw: unknown): LifeActionPointState {
    const out: LifeActionPointState = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        if (!isLifeActionPointKey(key)) continue;
        if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
        out[key] = Math.floor(value);
        if (Object.keys(out).length >= MAX_KEYS) break;
    }
    return out;
}
