// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603) §8 底列；實作卡 PROG-2-12588（編隊戰前提示奧義與戰法）
/**
 * 出征編制底列的「可用奧義／戰法」提示（純函式，不碰 cc 節點）。
 *
 * 畫面端只畫兩顆小圖示（奧、戰）與一顆「？」鈕；文字說明收在「？」開出的詳情子視窗，由 buildSortieSkillHintBody 組出。
 */
import { unnamedTacticName } from '../../core/systems/TacticFallbackName';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { CanonicalTacticDefinition, CanonicalUltimateDefinition } from '../../shared/SkillRuntimeContract';
import { resolveUltimateChoices, type UltimateChoice } from '../../core/systems/UltimateChoice';
import { isUltimateSlotUnlocked, withInheritedUltimates } from '../../core/systems/UltimateSlotUnlock';

/** 通用奧義 id（與 GAME_CONFIG.genericUltimate.skillId 相同；UI 層不引用 Constants，這裡寫字面值，見測試） */
const GENERIC_ULTIMATE_SKILL_ID = 'generic-all-out-charge';

export interface SortieSkillHint {
    /** 已配置的戰法 id（依槽位順序） */
    tacticIds: string[];
    /** 目前可施放的奧義 id（已解鎖） */
    ultimateIds: string[];
    /** 尚未解鎖的奧義：id 與需要的轉數 */
    lockedUltimates: Array<{ id: string; unlockReincarnation: number }>;
    /** 戰場實際會放的招（與戰場同一套規則；解鎖奧義為空時是主技能或通用奧義後備） */
    choices: UltimateChoice[];
}

type SkillSlotSource = Pick<GeneralConfig, 'tacticSlots' | 'ultimateSlots' | 'inheritedUltimates'> & Partial<Pick<GeneralConfig, 'rebirthCount' | 'skillId' | 'battlePrimarySkillId'>>;

/**
 * @param defs 奧義定義（用來讀 battleSkillId）；未載入時傳空 Map，選招會退回主技能。
 */
export function sortieSkillHintOf(general: SkillSlotSource | undefined, defs: ReadonlyMap<string, { battleSkillId?: string | null }> = new Map()): SortieSkillHint {
    const hint: SortieSkillHint = { tacticIds: [], ultimateIds: [], lockedUltimates: [], choices: [] };
    if (!general) return hint;
    const slots = withInheritedUltimates(general.ultimateSlots, general.inheritedUltimates);
    hint.choices = resolveUltimateChoices(
        { ultimateSlots: slots, rebirthCount: general.rebirthCount, skillId: general.skillId, battlePrimarySkillId: general.battlePrimarySkillId },
        defs,
        GENERIC_ULTIMATE_SKILL_ID,
    );
    for (const slot of general.tacticSlots ?? []) {
        if (slot.tacticId) hint.tacticIds.push(slot.tacticId);
    }
    for (const slot of slots) {
        if (!slot.ultimateId) continue;
        // 解鎖判定與戰場同源：轉數夠或學府提前送（見 UltimateSlotUnlock.ts）
        if (isUltimateSlotUnlocked(slot, general.rebirthCount)) hint.ultimateIds.push(slot.ultimateId);
        else hint.lockedUltimates.push({ id: slot.ultimateId, unlockReincarnation: slot.unlockReincarnation ?? slot.slot });
    }
    return hint;
}

export interface SortieSkillHintBodyDeps {
    tactics: ReadonlyMap<string, CanonicalTacticDefinition>;
    ultimates: ReadonlyMap<string, CanonicalUltimateDefinition>;
    /** 戰法說明文案（descKey → 已翻譯文字；查無翻譯回 undefined） */
    describeTactic: (descKey: string) => string | undefined;
    /** 招式顯示名（後備招用；應回傳已翻譯的名稱，不可回內部 id）；未給時退回 id */
    skillName?: (skillId: string) => string;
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

/** 一招一行：奧義槽用奧義定義的名稱與說明；後備招找同招式的奧義定義，沒有就用招式顯示名。 */
function choiceLine(choice: UltimateChoice, deps: SortieSkillHintBodyDeps): string {
    const byUltimate = choice.ultimateId ? deps.ultimates.get(choice.ultimateId) : undefined;
    const bound = byUltimate ?? Array.from(deps.ultimates.values()).find((u) => u.battleSkillId === choice.skillId);
    // 奧義槽：用奧義定義的名稱；後備招：用招式顯示名（BattleSkillPresentation／action.getSkill），沒有才用奧義定義名
    const skillName = deps.skillName?.(choice.skillId);
    const name = choice.source === 'slot'
        ? (byUltimate?.name ?? bound?.name ?? skillName ?? choice.skillId)
        : (skillName && skillName !== choice.skillId ? skillName : (bound?.name ?? skillName ?? choice.skillId));
    const desc = bound?.description;
    return desc ? `${name}：${desc}` : name;
}

/** 詳情子視窗內文：奧義、戰法各一段，每項「名稱：說明」。 */
export function buildSortieSkillHintBody(hint: SortieSkillHint, deps: SortieSkillHintBodyDeps): string {
    const lines: string[] = [];
    const L = (key: string): string => sortieHintLabel(key, deps.label);
    if (hint.choices.length > 0 || hint.lockedUltimates.length > 0) {
        lines.push(L(SORTIE_SKILL_HINT_KEYS.ultimate));
        if (hint.ultimateIds.length > 0) {
            // 已解鎖奧義槽：列奧義定義的名稱與說明（與 choices 的奧義槽一致，不依賴定義是否載入）
            for (const id of hint.ultimateIds) {
                const u = deps.ultimates.get(id);
                lines.push(u?.description ? `${u.name}：${u.description}` : (u?.name ?? id));
            }
        } else {
            // 沒有解鎖奧義：戰場改放主技能或通用奧義（後備招）
            for (const choice of hint.choices) lines.push(choiceLine(choice, deps));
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
            const label = t?.displayName ?? unnamedTacticName(id);
            lines.push(desc ? `${label}：${desc}` : label);
        }
    }
    return lines.length > 0 ? lines.join('\n') : L(SORTIE_SKILL_HINT_KEYS.none);
}
