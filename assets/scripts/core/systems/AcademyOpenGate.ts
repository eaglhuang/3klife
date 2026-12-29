/**
 * AcademyOpenGate — 學府開放條件判定（純邏輯，不依賴 cc，不接畫面、不寫存檔）。
 *
 * 規則（v67 預做，門檻來自 assets/resources/data/academy-open-gate.json）：
 * - 第 k 級（1 起算）需要同時達到：學府聲望 ≥ reputation[k−1]，且佔有城數 ≥ cities[k−1]。
 * - 依序開放：從目前等級往上，一級一級判定，遇到未達條件即停。
 * - 開了不回收：回傳的 level 不會低於 currentLevel；聲望或城數掉下來也不降級。呼叫端需自行保存 level。
 * - 回傳還差多少（聲望差幾、城差幾）供畫面用；全部開完時 next 為 null。
 * - 非法輸入（聲望 NaN／負數／非有限、城數非整數或負數、目前等級非整數或超過最高級）回 ok: false，不丟錯。
 *
 * 聲望來源與「學府四類檔」不在本檔範圍內；本檔只吃呼叫端傳入的數字。
 */
import academyOpenGateJson from '../../../resources/data/academy-open-gate.json';

export interface AcademyOpenGateConfig {
    readonly maxLevel: number;
    /** 下標 = 級數 − 1 */
    readonly reputation: readonly number[];
    /** 下標 = 級數 − 1 */
    readonly cities: readonly number[];
}

export interface AcademyOpenGateInput {
    /** 學府聲望（有限、非負） */
    readonly reputation: number;
    /** 佔有城數（非負整數） */
    readonly ownedCities: number;
    /** 目前已開到第幾級（整數 0 ～ maxLevel，0 代表尚未開放任何一級） */
    readonly currentLevel: number;
}

export interface AcademyOpenGateNext {
    /** 下一個待開的級數 */
    readonly level: number;
    /** 還差的聲望（≥ 0） */
    readonly reputationShort: number;
    /** 還差的城數（≥ 0，整數） */
    readonly citiesShort: number;
}

export type AcademyOpenGateResult =
    | { ok: false; message: string }
    | {
          ok: true;
          previousLevel: number;
          level: number;
          /** 本次新開的級數，依序排列；沒有新開時為空陣列 */
          newlyOpened: number[];
          next: AcademyOpenGateNext | null;
      };

/** 預設門檻（來自 academy-open-gate.json）。 */
export const ACADEMY_OPEN_GATE_CONFIG = academyOpenGateJson as unknown as AcademyOpenGateConfig;

function isInt(v: unknown, min: number, max: number): v is number {
    return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

/** 判定學府開放進度。 */
export function evaluateAcademyOpenGate(
    input: AcademyOpenGateInput,
    config: AcademyOpenGateConfig = ACADEMY_OPEN_GATE_CONFIG,
): AcademyOpenGateResult {
    const { reputation, ownedCities, currentLevel } = input;
    if (typeof reputation !== 'number' || !Number.isFinite(reputation) || reputation < 0) {
        return { ok: false, message: `學府聲望須為非負有限數，收到 ${reputation}` };
    }
    if (!isInt(ownedCities, 0, Number.MAX_SAFE_INTEGER)) {
        return { ok: false, message: `佔有城數須為非負整數，收到 ${ownedCities}` };
    }
    if (!isInt(currentLevel, 0, config.maxLevel)) {
        return { ok: false, message: `目前等級須為 0～${config.maxLevel} 的整數，收到 ${currentLevel}` };
    }

    let level = currentLevel;
    const newlyOpened: number[] = [];
    while (level < config.maxLevel) {
        const k = level + 1;
        if (reputation >= config.reputation[k - 1] && ownedCities >= config.cities[k - 1]) {
            level = k;
            newlyOpened.push(k);
        } else {
            break;
        }
    }

    let next: AcademyOpenGateNext | null = null;
    if (level < config.maxLevel) {
        const k = level + 1;
        next = {
            level: k,
            reputationShort: Math.max(0, config.reputation[k - 1] - reputation),
            citiesShort: Math.max(0, config.cities[k - 1] - ownedCities),
        };
    }

    return { ok: true, previousLevel: currentLevel, level, newlyOpened, next };
}
