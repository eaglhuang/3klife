/**
 * LifeSceneLines.ts — 生活技能影響場景台詞（PROG-2-10451，純邏輯，不依賴 cc）
 *
 * 職責：依場景、武將性格與各技能等級挑一句環境台詞。
 *   1. 場景內有技能等級 ≥ minSkillLevel 的專屬技能 → 取等級最高者的專屬台詞（同等級取 id 字典序）。
 *   2. 否則退回通用場景台詞（life-scene-lines.json），依性別參數過濾。
 *   3. 性格 → 語氣標籤（tone）；專屬台詞若有同 tone 版本則優先從中抽。
 * 不負責：台詞實際顯示、i18n 查表、戰場或 UI 效果。
 * 亂數由呼叫端注入（同 seed 同結果）。
 */
import skillSceneLinesData from '../../../resources/data/life-skill-scene-lines.json';
import sceneLinesData from '../../../resources/data/life-scene-lines.json';
import type { IdlePersonality } from './IdleProposals';

export type LineTone = 'steady' | 'bold' | 'measured' | 'playful';
export type LineGender = 'male' | 'female';

export interface SkillSceneLine { key: string; tone: LineTone }
export interface SkillSceneLinesEntry { scene: string; lines: SkillSceneLine[] }

export interface SkillSceneLinesConfig {
    schema: string;
    minSkillLevel: number;
    personalityTone: Record<IdlePersonality, LineTone>;
    toneValues: LineTone[];
    skillLines: Record<string, SkillSceneLinesEntry>;
}

export interface GenericSceneLine { key: string; gender: 'any' | LineGender }
export interface GenericSceneLinesFile {
    schema: string;
    scenes: Record<string, { lines: GenericSceneLine[] }>;
}

export interface SceneLineInput {
    sceneId: string;
    personality: IdlePersonality;
    /** 武將各技能等級（skillId → Lv，0＝未學）。 */
    skillLevels: Record<string, number>;
    gender?: LineGender;
}

export interface SceneLinePick {
    key: string;
    /** 性格對應的語氣標籤（不論台詞本身 tone 為何，皆回傳性格 tone）。 */
    tone: LineTone;
    /** 命中的技能 id；通用台詞為 null。 */
    skillId: string | null;
}

/** 載入並驗證設定；缺欄位直接丟錯（fail-fast）。 */
export function validateSkillSceneLines(c: SkillSceneLinesConfig): SkillSceneLinesConfig {
    const need = (ok: boolean, msg: string): void => { if (!ok) throw new Error(`life-skill-scene-lines: ${msg}`); };
    need(c.minSkillLevel >= 1, 'minSkillLevel 需 ≥ 1');
    need(Array.isArray(c.toneValues) && c.toneValues.length > 0, 'toneValues');
    for (const p of ['Loyal', 'Brave', 'Wise', 'Playful'] as IdlePersonality[]) {
        need(c.toneValues.includes(c.personalityTone?.[p]), `personalityTone.${p} 非法`);
    }
    for (const [skillId, entry] of Object.entries(c.skillLines ?? {})) {
        need(!!entry.scene, `${skillId}.scene 缺漏`);
        need(Array.isArray(entry.lines) && entry.lines.length > 0, `${skillId}.lines 至少一句`);
        for (const l of entry.lines) {
            need(l.key.startsWith('life.skill_line.'), `${skillId} 台詞 key 格式錯 ${l.key}`);
            need(c.toneValues.includes(l.tone), `${skillId} tone 非法 ${l.tone}`);
        }
    }
    return c;
}

export const DEFAULT_SKILL_SCENE_LINES: SkillSceneLinesConfig =
    validateSkillSceneLines(skillSceneLinesData as unknown as SkillSceneLinesConfig);
export const DEFAULT_GENERIC_SCENE_LINES = sceneLinesData as unknown as GenericSceneLinesFile;

/** 性格 → 語氣標籤。 */
export function toneOfPersonality(cfg: SkillSceneLinesConfig, p: IdlePersonality): LineTone {
    return cfg.personalityTone[p];
}

/** 挑場景台詞。rng 回傳 [0,1)。無任何可用台詞時回 null。 */
export function pickSceneLine(
    cfg: SkillSceneLinesConfig,
    generic: GenericSceneLinesFile,
    input: SceneLineInput,
    rng: () => number,
): SceneLinePick | null {
    const tone = toneOfPersonality(cfg, input.personality);

    let bestSkill: string | null = null;
    let bestLv = 0;
    for (const skillId of Object.keys(cfg.skillLines).sort()) {
        const entry = cfg.skillLines[skillId];
        if (entry.scene !== input.sceneId) continue;
        const lv = input.skillLevels[skillId] ?? 0;
        if (lv >= cfg.minSkillLevel && lv > bestLv) { bestLv = lv; bestSkill = skillId; }
    }
    if (bestSkill !== null) {
        const lines = cfg.skillLines[bestSkill].lines;
        const sameTone = lines.filter(l => l.tone === tone);
        const pool = sameTone.length > 0 ? sameTone : lines;
        return { key: pool[Math.floor(rng() * pool.length)].key, tone, skillId: bestSkill };
    }

    const scene = generic.scenes[input.sceneId];
    if (!scene) return null;
    const pool = scene.lines.filter(l => l.gender === 'any' || l.gender === input.gender);
    if (pool.length === 0) return null;
    return { key: pool[Math.floor(rng() * pool.length)].key, tone, skillId: null };
}
