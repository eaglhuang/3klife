// @spec-source → v67 預做：神器掉落計算（總 PM 1040 派工；純邏輯，不接畫面、不加存檔欄位、不動現有機率）
/**
 * 神器掉落（Boss 倒下時判定）。
 *
 * 規則：
 * - 基礎機率 baseChance（1%）。
 * - 全隊運氣乘數：只算 Boss 倒下時還活著的隊員；平均運氣換成乘數，上限 luckMulMax（×2）。【provisional】
 * - 特殊生活技能乘數：每一種特殊技能取隊上（活人）最高的一位；等級 >= specialSkillMinLevel（4 級）才算；全部相乘，上限 skillMulMax（×2）。【provisional】
 * - 總機率上限 maxChance（4%）；沒有保底。
 * - 同一件神器天下只能出現一次：已出現清單由呼叫端傳入；全部出完就不掉。
 * - 同時可掉的多件神器：目前暫定由候選清單（有序）中以亂數均勻挑一件。【provisional】
 * - 亂數由呼叫端傳入（rand 回 [0, 1)），結果可重現。
 *
 * 數字放在 assets/resources/data/artifact-drop-config.json。
 * 本檔不套用掉落效果，只回傳結果；入帳與存檔由呼叫端決定。
 */

import cfgJson from '../../../resources/data/artifact-drop-config.json';

export interface ArtifactDropConfig {
    readonly baseChance: number;
    readonly maxChance: number;
    readonly luckMaxPoint: number;
    readonly luckMulMax: number;
    readonly specialSkillMinLevel: number;
    readonly skillMulPerLevelAbove: number;
    readonly skillMulMax: number;
    readonly specialSkills: readonly string[];
}

const CONFIG = cfgJson as unknown as ArtifactDropConfig;

/** 生活技能等級上限（與 life-skills-config.json 的 maxLevel 一致） */
export const ARTIFACT_DROP_MAX_SKILL_LEVEL = 5;
/** 運氣上限（LUK_MAX，見 LuckThresholds.ts） */
export const ARTIFACT_DROP_MAX_LUK = 100;

export function artifactDropConfig(): ArtifactDropConfig {
    return CONFIG;
}

export interface ArtifactDropMember {
    readonly id: string;
    readonly alive: boolean;
    readonly luk: number;
    /** 生活技能等級，鍵為技能 id（如 smithing）；缺的鍵視為 0 */
    readonly lifeSkills: Readonly<Record<string, number>>;
}

export interface ArtifactDropInput {
    readonly party: readonly ArtifactDropMember[];
    /** 本 Boss 可掉的神器 id，依序（挑選時照此順序） */
    readonly candidates: readonly string[];
    /** 已出現過的神器 id（不再掉） */
    readonly appeared: readonly string[];
    /** 呼叫端提供的亂數，每次回 [0, 1) */
    readonly rand: () => number;
    /** 可選：替換設定（測試用）；預設為設定檔 */
    readonly config?: ArtifactDropConfig;
}

export type ArtifactDropReason = 'dropped' | 'roll-miss' | 'no-living' | 'exhausted';

export type ArtifactDropResult =
    | { readonly ok: true; readonly dropped: string | null; readonly chance: number; readonly luckMul: number; readonly skillMul: number; readonly reason: ArtifactDropReason }
    | { readonly ok: false; readonly reason: string };

function illegal(reason: string): ArtifactDropResult {
    return { ok: false, reason };
}

/** 計算並判定本次 Boss 倒下是否掉神器。非法輸入回 { ok: false }，不丟例外。 */
export function computeArtifactDrop(input: ArtifactDropInput): ArtifactDropResult {
    const cfg = input.config ?? CONFIG;
    if (typeof input.rand !== 'function') return illegal('rand 必須是函式');
    const seen = new Set<string>();
    for (const c of input.candidates) {
        if (typeof c !== 'string' || c === '') return illegal('候選神器 id 不合法');
        if (seen.has(c)) return illegal(`候選神器重複：${c}`);
        seen.add(c);
    }
    for (const m of input.party) {
        if (typeof m.alive !== 'boolean') return illegal(`隊員 ${m.id} 的 alive 不是布林值`);
        if (typeof m.luk !== 'number' || !Number.isFinite(m.luk) || m.luk < 0 || m.luk > ARTIFACT_DROP_MAX_LUK) {
            return illegal(`隊員 ${m.id} 運氣不合法：${m.luk}`);
        }
        for (const [skill, lv] of Object.entries(m.lifeSkills)) {
            if (!Number.isInteger(lv) || lv < 0 || lv > ARTIFACT_DROP_MAX_SKILL_LEVEL) {
                return illegal(`隊員 ${m.id} 的技能 ${skill} 等級不合法：${lv}`);
            }
        }
    }

    const living = input.party.filter((m) => m.alive);
    if (living.length === 0) return { ok: true, dropped: null, chance: 0, luckMul: 1, skillMul: 1, reason: 'no-living' };
    const remaining = input.candidates.filter((c) => !input.appeared.includes(c));
    if (remaining.length === 0) return { ok: true, dropped: null, chance: 0, luckMul: 1, skillMul: 1, reason: 'exhausted' };

    const avgLuk = living.reduce((sum, m) => sum + m.luk, 0) / living.length;
    const luckMul = Math.min(cfg.luckMulMax, 1 + avgLuk / cfg.luckMaxPoint);

    let skillMul = 1;
    for (const skill of cfg.specialSkills) {
        const top = Math.max(0, ...living.map((m) => m.lifeSkills[skill] ?? 0));
        if (top >= cfg.specialSkillMinLevel) {
            skillMul *= 1 + cfg.skillMulPerLevelAbove * (top - (cfg.specialSkillMinLevel - 1));
        }
    }
    skillMul = Math.min(cfg.skillMulMax, skillMul);

    const chance = Math.min(cfg.maxChance, cfg.baseChance * luckMul * skillMul);

    const r1 = input.rand();
    if (typeof r1 !== 'number' || !(r1 >= 0 && r1 < 1)) return illegal('rand 回傳值必須在 [0, 1)');
    if (r1 >= chance) return { ok: true, dropped: null, chance, luckMul, skillMul, reason: 'roll-miss' };

    const r2 = input.rand();
    if (typeof r2 !== 'number' || !(r2 >= 0 && r2 < 1)) return illegal('rand 回傳值必須在 [0, 1)');
    const index = Math.min(remaining.length - 1, Math.floor(r2 * remaining.length));
    return { ok: true, dropped: remaining[index], chance, luckMul, skillMul, reason: 'dropped' };
}

/** 神器名單（divine-artifacts-and-horses.v1）裡算神器的段落；套裝、名馬、記憶碎片不算 */
const ROSTER_SECTIONS = ['weaponArtifacts', 'gearArtifacts'] as const;

/**
 * 從神器名單取出可掉的 id，照名單順序；只認 id，名稱與說明改了不影響。
 * 名單由呼叫端傳入；缺段落、缺 id 或重複 id 的項目略過。
 */
export function artifactIdsFromRoster(roster: unknown): string[] {
    const ids: string[] = [];
    for (const section of ROSTER_SECTIONS) {
        const rows = (roster as Record<string, unknown> | null | undefined)?.[section];
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
            const id = (row as { id?: unknown } | null)?.id;
            if (typeof id === 'string' && id && !ids.includes(id)) ids.push(id);
        }
    }
    return ids;
}
