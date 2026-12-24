/**
 * OutingReveal — 伏筆→揭曉引擎（PROG-2-12590，純邏輯，不 import 'cc'）
 *
 * 規則（混合版定案 1220）：
 * - 選項寫入伏筆標記，每任務最多 2 個（滿了後續不再寫入）。
 * - 揭曉卡讀標記：我方兵種剋制敵方 +25%、被剋 -25%（±25% 待 PM 裁）。
 * - 敵方兵種由種子決定（任務 id + 存檔種子 + 卡 id），讀檔不重抽。
 * - 不新增存檔欄位。
 */
import { hashSeed, seededRandom } from './OutingCardPool';

export type UnitType = 'spear' | 'cavalry' | 'archer';

export const MAX_FORESHADOW_TAGS = 2;
export const COUNTER_BONUS = 0.25;
export const COUNTERED_PENALTY = 0.25;
export const UNIT_TAG_PREFIX = 'unit:';

/** 剋制環：槍剋騎、騎剋弓、弓剋槍 */
const BEATS: Record<UnitType, UnitType> = { spear: 'cavalry', cavalry: 'archer', archer: 'spear' };
const UNITS: UnitType[] = ['spear', 'cavalry', 'archer'];

/** 寫入伏筆標記：去重，最多 MAX_FORESHADOW_TAGS 個；回傳新陣列 */
export function writeForeshadow(current: string[], incoming: string[]): string[] {
    const out = current.slice();
    for (const t of incoming) {
        if (out.length >= MAX_FORESHADOW_TAGS) break;
        if (out.indexOf(t) < 0) out.push(t);
    }
    return out;
}

/** 敵方兵種：同種子永遠同結果 */
export function enemyUnitFor(seed: string, cardId: string): UnitType {
    const r = seededRandom(hashSeed(`${seed}#enemy#${cardId}`))();
    return UNITS[Math.min(UNITS.length - 1, Math.floor(r * UNITS.length))];
}

/** 從伏筆標記讀出我方兵種（找不到回 null） */
export function playerUnitFromTags(tags: string[]): UnitType | null {
    for (const t of tags) {
        if (t.indexOf(UNIT_TAG_PREFIX) === 0) {
            const u = t.slice(UNIT_TAG_PREFIX.length) as UnitType;
            if (UNITS.indexOf(u) >= 0) return u;
        }
    }
    return null;
}

/** 武將主兵種（mainTroopTypeOf 的結果）→ 揭曉兵種；步兵視為槍兵，其餘沒有剋制關係回 null */
export function unitOfTroop(troop: string | undefined): UnitType | null {
    if (troop === 'cavalry') return 'cavalry';
    if (troop === 'archer') return 'archer';
    if (troop === 'infantry') return 'spear';
    return null;
}

/** 剋制修正：+0.25 / -0.25 / 0 */
export function counterModifier(player: UnitType | null, enemy: UnitType): number {
    if (!player) return 0;
    if (BEATS[player] === enemy) return COUNTER_BONUS;
    if (BEATS[enemy] === player) return -COUNTERED_PENALTY;
    return 0;
}

/** 揭曉成功率：基礎成功率加剋制修正，夾在 0.05～0.95 */
export function revealRate(baseRate: number, tags: string[], seed: string, cardId: string): { rate: number; enemy: UnitType; modifier: number } {
    const enemy = enemyUnitFor(seed, cardId);
    const modifier = counterModifier(playerUnitFromTags(tags), enemy);
    const rate = Math.min(0.95, Math.max(0.05, baseRate + modifier));
    return { rate, enemy, modifier };
}
