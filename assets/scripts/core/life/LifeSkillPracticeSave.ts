// @spec-source → 生活技能最小練習小遊戲細則（包 5）；PROG-2-10534 引擎；存檔接線 PROG-2-10546
/**
 * LifeSkillPracticeSave.ts — 把 LifeSkillPracticeEngine 的練習結算寫進 lifeSkills 存檔（純函式，不依賴 cc、不碰 UI）
 *
 * 職責：接收引擎算好的 PracticeResult（exp 已含倍率與加成），寫入該武將該技能的經驗、
 *       夾在經驗上限內、回報升級前後等級，並回傳新的存檔物件（不修改傳入的 save）。
 * 不負責：體力／次數扣除（練習本身不耗體力，沿用既有 LifeSkillBook 規則，此層不另扣）；
 *       UI 顯示與呼叫時機（遊戲端層）；存檔落地（呼叫端存回 lifeSkills）。
 * 舊存檔：save 為 undefined 或缺該武將／技能時，視為 0 經驗；起始等級依 LifeSkillBook 種子規則補上。
 */
import {
    DEFAULT_LIFE_SKILLS,
    DEFAULT_LIFE_SKILLS_PROFILE,
    LifeSkillBook,
    findLifeSkillDef,
    levelOfExp,
} from './LifeSkills';
import type { LifeSkillsConfig, LifeSkillsProfileFile } from './LifeSkills';
import { LIFE_WORKS_SAVE_KEY, splitLifeSkillsSave } from './LifeWorks';
import type { LifeSkillsSave } from './LifeWorks';
import type { PracticeResult as PracticeEngineResult } from './LifeSkillPracticeEngine';

export type ApplyPracticeRefusal = 'invalidGeneral' | 'invalidSkill' | 'invalidExp' | 'quotaExhausted';

export interface ApplyPracticeOutcome {
    /** false＝輸入不合法，save 原樣回傳，未寫入任何經驗。 */
    ok: boolean;
    reason?: ApplyPracticeRefusal;
    /** 寫入後的新存檔（ok=false 時為傳入的同一個物件）。 */
    save: LifeSkillsSave | undefined;
    skillId: string;
    gained: number;
    /** 寫入前後的熟練度（經驗）總量，供結算畫面顯示進度條。 */
    expBefore: number;
    expAfter: number;
    levelBefore: number;
    levelAfter: number;
    leveledUp: boolean;
    /** 本次經驗被經驗上限截斷。 */
    capped: boolean;
}

/**
 * 結算一次練習到存檔。
 * @param save      目前的 lifeSkills 存檔（可為 undefined＝舊檔或尚無經驗）
 * @param generalId 練習的武將 id（lifeSkills 以武將為鍵）
 * @param skillId   生活技能 id，須存在於 life-skills-config
 * @param result    LifeSkillPracticeEngine.resolvePractice 的結果；只使用其 exp
 */
export function applyPracticeResult(
    save: LifeSkillsSave | undefined,
    generalId: string,
    skillId: string,
    result: PracticeEngineResult,
    cfg: LifeSkillsConfig = DEFAULT_LIFE_SKILLS,
    profile: LifeSkillsProfileFile = DEFAULT_LIFE_SKILLS_PROFILE,
): ApplyPracticeOutcome {
    const refuse = (reason: ApplyPracticeRefusal): ApplyPracticeOutcome => ({
        ok: false, reason, save, skillId, gained: 0, expBefore: 0, expAfter: 0, levelBefore: 0, levelAfter: 0, leveledUp: false, capped: false,
    });

    if (typeof generalId !== 'string' || generalId.length === 0 || generalId === LIFE_WORKS_SAVE_KEY) return refuse('invalidGeneral');
    const def = findLifeSkillDef(cfg, skillId);
    if (!def) return refuse('invalidSkill');
    const gain = result && typeof result.exp === 'number' ? result.exp : NaN;
    if (!Number.isFinite(gain) || gain < 0) return refuse('invalidExp');

    const { exp, works } = splitLifeSkillsSave(save);
    // LifeSkillBook 負責起始等級種子（名人表優先，否則依屬性推導）；只借用其種子與快照，不修改 save。
    const book = new LifeSkillBook(cfg, profile, exp);
    book.exp(generalId, skillId);
    const current = { ...(book.snapshot()[generalId] ?? {}) };

    const before = current[skillId] ?? 0;
    const curve = def.levelExp ?? cfg.levelExp;
    const cap = curve[cfg.maxLevel - 1];
    const after = Math.min(cap, before + gain);
    const levelBefore = levelOfExp(cfg, before, curve);
    const levelAfter = levelOfExp(cfg, after, curve);

    const next: LifeSkillsSave = { ...exp, [generalId]: { ...current, [skillId]: after } };
    if (works) next[LIFE_WORKS_SAVE_KEY] = works;

    return {
        ok: true,
        save: next,
        skillId,
        gained: after - before,
        expBefore: before,
        expAfter: after,
        levelBefore,
        levelAfter,
        leveledUp: levelAfter > levelBefore,
        capped: before + gain > cap,
    };
}
