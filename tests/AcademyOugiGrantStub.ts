/**
 * AcademyOugiGrantStub.ts — 測試用替身：照 12/22 裁定寫的專屬奧義送法（只給測試用）
 *
 * 正式規則由戰場組寫在 UltimateSlotUnlock.ts 的 grantNextExclusiveUltimate，尚未合入前，
 * 測試以這個替身注入，不代表正式規則。規則：
 *   - 專屬格依陣列順序；第一個「轉數未到且 isUnlocked 不是 true」的專屬格 → 解鎖，ultLevel=1（kind unlock）
 *   - 全開或只有一招 → 第一個專屬格的 ultLevel +1（kind level）；替身不設上限
 *   - 沒有專屬格 → kind none、ultimateId null
 */
import type { GeneralUltimateSlotConfig } from '../assets/scripts/core/models/GeneralUnit';
import { normalizeRebirthCount } from '../assets/scripts/core/systems/Rebirth';
import type { ExclusiveUltimateGrantFn } from '../assets/scripts/core/systems/nurture/AcademyFinalAllocApply';

export const stubGrant: ExclusiveUltimateGrantFn = (slots, rebirthCount) => {
    const rb = normalizeRebirthCount(rebirthCount);
    const next: GeneralUltimateSlotConfig[] = slots.map((s) => ({ ...s }));
    const exIdx = next.map((s, i) => (s.isExclusive && s.ultimateId ? i : -1)).filter((i) => i >= 0);
    if (exIdx.length === 0) return { slots: next, kind: 'none', ultimateId: null, level: 0 };
    const locked = exIdx.find((i) => next[i].unlockReincarnation > rb && next[i].isUnlocked !== true);
    if (locked !== undefined) {
        next[locked] = { ...next[locked], isUnlocked: true, ultLevel: 1 };
        return { slots: next, kind: 'unlock', ultimateId: next[locked].ultimateId, level: 1 };
    }
    const first = exIdx[0];
    const raw = next[first].ultLevel;
    const cur = typeof raw === 'number' && Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
    next[first] = { ...next[first], ultLevel: cur + 1 };
    return { slots: next, kind: 'level', ultimateId: next[first].ultimateId, level: cur + 1 };
};
