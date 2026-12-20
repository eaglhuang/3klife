// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603) §8 底列；實作卡 PROG-2-12588（編隊戰前提示奧義與戰法）
/**
 * 出征編制底列的「可用奧義／戰法」提示（純函式，不碰 cc 節點）。
 *
 * 畫面端只畫兩顆小圖示（奧、戰）與一顆「？」鈕；文字說明收在「？」開出的詳情子視窗，由 buildSortieSkillHintBody 組出。
 */
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { CanonicalTacticDefinition, CanonicalUltimateDefinition } from '../../shared/SkillRuntimeContract';

export interface SortieSkillHint {
    /** 已配置的戰法 id（依槽位順序） */
    tacticIds: string[];
    /** 目前可施放的奧義 id（已解鎖） */
    ultimateIds: string[];
    /** 尚未解鎖的奧義：id 與需要的轉數 */
    lockedUltimates: Array<{ id: string; unlockReincarnation: number }>;
}

type SkillSlotSource = Pick<GeneralConfig, 'tacticSlots' | 'ultimateSlots'>;

export function sortieSkillHintOf(general: SkillSlotSource | undefined): SortieSkillHint {
    const hint: SortieSkillHint = { tacticIds: [], ultimateIds: [], lockedUltimates: [] };
    if (!general) return hint;
    for (const slot of general.tacticSlots ?? []) {
        if (slot.tacticId) hint.tacticIds.push(slot.tacticId);
    }
    for (const slot of general.ultimateSlots ?? []) {
        if (!slot.ultimateId) continue;
        if (slot.isUnlocked === true) hint.ultimateIds.push(slot.ultimateId);
        else hint.lockedUltimates.push({ id: slot.ultimateId, unlockReincarnation: slot.unlockReincarnation ?? slot.slot });
    }
    return hint;
}

export interface SortieSkillHintBodyDeps {
    tactics: ReadonlyMap<string, CanonicalTacticDefinition>;
    ultimates: ReadonlyMap<string, CanonicalUltimateDefinition>;
    /** 戰法說明文案（descKey → 已翻譯文字；查無翻譯回 undefined） */
    describeTactic: (descKey: string) => string | undefined;
    /** 介面文案：key → 已翻譯文字；查無翻譯（回傳 key 本身或空）時退回中文預設 */
    label?: (key: string) => string;
}

export const SORTIE_SKILL_HINT_KEYS = {
    title: 'sortie.skillhint.title',
    ultimate: 'sortie.skillhint.ultimate',
    tactic: 'sortie.skillhint.tactic',
    locked: 'sortie.skillhint.locked',
    none: 'sortie.skillhint.none',
} as const;

const DEFAULT_LABELS: Record<string, string> = {
    [SORTIE_SKILL_HINT_KEYS.title]: '奧義與軍師戰法',
    [SORTIE_SKILL_HINT_KEYS.ultimate]: '【奧義】',
    [SORTIE_SKILL_HINT_KEYS.tactic]: '【軍師戰法】',
    [SORTIE_SKILL_HINT_KEYS.locked]: '{0} 轉解鎖',
    [SORTIE_SKILL_HINT_KEYS.none]: '這位武將沒有可用的奧義與戰法。',
};

/** 取文案：有翻譯用翻譯，沒有（回 key 或空字串）就用中文預設 */
export function sortieHintLabel(key: string, label?: (key: string) => string): string {
    const text = label?.(key);
    return text && text !== key ? text : (DEFAULT_LABELS[key] ?? key);
}

/** 詳情子視窗內文：奧義、戰法各一段，每項「名稱：說明」。 */
export function buildSortieSkillHintBody(hint: SortieSkillHint, deps: SortieSkillHintBodyDeps): string {
    const lines: string[] = [];
    const L = (key: string): string => sortieHintLabel(key, deps.label);
    if (hint.ultimateIds.length > 0 || hint.lockedUltimates.length > 0) {
        lines.push(L(SORTIE_SKILL_HINT_KEYS.ultimate));
        for (const id of hint.ultimateIds) {
            const u = deps.ultimates.get(id);
            lines.push(u?.description ? `${u.name}：${u.description}` : (u?.name ?? id));
        }
        for (const locked of hint.lockedUltimates) {
            const name = deps.ultimates.get(locked.id)?.name ?? locked.id;
            lines.push(`${name}（${L(SORTIE_SKILL_HINT_KEYS.locked).replace('{0}', String(locked.unlockReincarnation))}）`);
        }
    }
    if (hint.tacticIds.length > 0) {
        if (lines.length > 0) lines.push('');
        lines.push(L(SORTIE_SKILL_HINT_KEYS.tactic));
        for (const id of hint.tacticIds) {
            const t = deps.tactics.get(id);
            const desc = t?.descKey ? deps.describeTactic(t.descKey) : undefined;
            lines.push(desc ? `${t?.displayName ?? id}：${desc}` : (t?.displayName ?? id));
        }
    }
    return lines.length > 0 ? lines.join('\n') : L(SORTIE_SKILL_HINT_KEYS.none);
}
