// @spec-source → 生活技能終極絕招與念佛修心規格書（doc_spec 見 docs/遊戲規格文件/系統規格書/生活技能終極絕招與念佛修心規格書.md）；PROG-2-12211
/**
 * LifeSkillUltimates.ts — 生活技能終極絕招：資料驗證、學習進度與機率判定（純函式，不依賴 cc）
 *
 * 職責：讀 life-skill-ultimates.json；NPC 友好度分級透露所需研習經驗；達門檻後每次練習擲學會機率，含保底。
 * 不負責：絕招效果套用（各系統接點自接）、友好度來源、存檔、UI。亂數一律由呼叫端注入（0 ≤ r < 1），同種子可重現。
 * Unity 對照：一份唯讀 ScriptableObject 加一組無狀態判定函式。
 */
import ultimatesData from '../../../resources/data/life-skill-ultimates.json';

export interface UltimateLearnDef { minLevel: number; tier: number; expNeed: [number, number]; chance: [number, number]; pityTries: number }
export interface UltimateLimit { mode: string; count: number; perYear?: number }
export interface UltimateDef {
    skillId: string; ultimateId: string; nameKey: string; name: string; type: string; system: string;
    effect: { kind: string; params: Record<string, unknown> };
    effectTextKey: string; effectText: string; limit: UltimateLimit; learn: UltimateLearnDef;
    mentorType: string; provisional: boolean; art: { iconKey: string; missing: boolean };
}
export interface HiddenSkillDef {
    hiddenId: string; nameKey: string; name: string; skillId: string; type: string; system: string;
    effect: { kind: string; params: Record<string, unknown> };
    effectTextKey: string; effectText: string; limit: UltimateLimit;
    unlock: { requireUltimate: string; skillLevel: number; mentorFriendMin: number; mentorType: string; encounterId: string };
    hint: { mode: string; nameShownBeforeUnlock: string; mentorFriendHint: number; hintKeys: string[] };
    provisional: boolean;
}
export interface UltimatesFile {
    schema: string;
    revealRules: { hintFriendMin: number; exactFriendMin: number; chanceFriendFull: number; chanceFriendBase: number };
    mentorTypes: Array<{ id: string; name: string }>;
    ultimates: UltimateDef[];
    hiddenSkills: HiddenSkillDef[];
}

/** 單一技能的絕招學習進度（存檔切片，由呼叫端保存）。 */
export interface UltimateProgress {
    /** 是否聽過 NPC 透露（友好度 ≥ hintFriendMin 時才會被標記）。聽過才開始累積研習經驗。 */
    hinted: boolean;
    /** 本人這次要達到的研習經驗（首次透露時由 rollNeedExp 決定並固定）；0 表示尚未決定。 */
    needExp: number;
    studyExp: number;
    failedRolls: number;
    learned: boolean;
}

export type RevealLevel = 'none' | 'hint' | 'exact';

export const DEFAULT_ULTIMATES = ultimatesData as unknown as UltimatesFile;

export function newProgress(): UltimateProgress {
    return { hinted: false, needExp: 0, studyExp: 0, failedRolls: 0, learned: false };
}

/** 驗證資料：每個 catalog 技能（含額外 ids）都剛好一招、名稱四字內、範圍合理。回傳錯誤字串陣列，空陣列即通過。 */
export function validateUltimates(data: UltimatesFile, skillIds: string[]): string[] {
    const errs: string[] = [];
    const seen = new Set<string>();
    const names = new Set<string>();
    for (const u of data.ultimates) {
        if (seen.has(u.skillId)) errs.push(`重複技能 ${u.skillId}`);
        seen.add(u.skillId);
        if (names.has(u.name)) errs.push(`絕招名重複 ${u.name}`);
        names.add(u.name);
        if (u.name.length > 4 || u.name.length < 2) errs.push(`${u.skillId} 名稱長度`);
        const l = u.learn;
        if (l.expNeed[0] <= 0 || l.expNeed[0] > l.expNeed[1]) errs.push(`${u.skillId} expNeed`);
        if (l.chance[0] <= 0 || l.chance[0] > l.chance[1] || l.chance[1] > 1) errs.push(`${u.skillId} chance`);
        if (l.pityTries < 1) errs.push(`${u.skillId} pityTries`);
        if (!data.mentorTypes.some((m) => m.id === u.mentorType)) errs.push(`${u.skillId} mentorType`);
    }
    for (const id of skillIds) if (!seen.has(id)) errs.push(`缺少絕招 ${id}`);
    for (const id of seen) if (!skillIds.includes(id)) errs.push(`多餘絕招 ${id}`);
    for (const h of data.hiddenSkills) if (!seen.has(h.skillId)) errs.push(`隱藏技能 ${h.hiddenId} 技能不存在`);
    return errs;
}

export function getUltimate(skillId: string, data: UltimatesFile = DEFAULT_ULTIMATES): UltimateDef | undefined {
    return data.ultimates.find((u) => u.skillId === skillId);
}

/** 依 NPC 友好度判定透露程度：<hint 不說；≥hint 說範圍；≥exact 說精確數字。 */
export function revealLevel(friend: number, data: UltimatesFile = DEFAULT_ULTIMATES): RevealLevel {
    if (friend >= data.revealRules.exactFriendMin) return 'exact';
    if (friend >= data.revealRules.hintFriendMin) return 'hint';
    return 'none';
}

/** 決定這位玩家這次實際要多少研習經驗（落在 expNeed 範圍內，整數）。r 為 [0,1)。 */
export function rollNeedExp(u: UltimateDef, r: number): number {
    const [lo, hi] = u.learn.expNeed;
    return lo + Math.min(hi - lo, Math.floor(r * (hi - lo + 1)));
}

export interface NeedDescription { level: RevealLevel; min?: number; max?: number; exact?: number }

/** NPC 該說什麼：none 什麼都不給；hint 給範圍；exact 給本人實際所需數字（needExp 尚未決定時退回範圍）。 */
export function describeNeed(u: UltimateDef, friend: number, needExp: number, data: UltimatesFile = DEFAULT_ULTIMATES): NeedDescription {
    const level = revealLevel(friend, data);
    if (level === 'none') return { level };
    if (level === 'hint' || needExp <= 0) return { level: level === 'exact' && needExp <= 0 ? 'hint' : level, min: u.learn.expNeed[0], max: u.learn.expNeed[1] };
    return { level, exact: needExp, min: u.learn.expNeed[0], max: u.learn.expNeed[1] };
}

/** 與 NPC 對話：友好度夠才標記已聽過，並在首次時固定所需經驗。回傳新進度（不改傳入物件）。 */
export function onMentorTalk(p: UltimateProgress, u: UltimateDef, friend: number, r: number, data: UltimatesFile = DEFAULT_ULTIMATES): UltimateProgress {
    if (p.learned || revealLevel(friend, data) === 'none') return p;
    return { ...p, hinted: true, needExp: p.needExp > 0 ? p.needExp : rollNeedExp(u, r) };
}

/** 練習一次後累積研習經驗：技能達 minLevel 且已聽過 NPC 透露才累積。 */
export function addStudyExp(p: UltimateProgress, u: UltimateDef, skillLevel: number, gain: number): UltimateProgress {
    if (p.learned || !p.hinted || skillLevel < u.learn.minLevel || gain <= 0) return p;
    return { ...p, studyExp: p.studyExp + gain };
}

/** 學會機率：友好度 ≤ chanceFriendBase 取下限，≥ chanceFriendFull 取上限，中間線性。 */
export function learnChance(u: UltimateDef, mentorFriend: number, data: UltimatesFile = DEFAULT_ULTIMATES): number {
    const { chanceFriendBase: a, chanceFriendFull: b } = data.revealRules;
    const t = Math.max(0, Math.min(1, (mentorFriend - a) / (b - a)));
    return u.learn.chance[0] + (u.learn.chance[1] - u.learn.chance[0]) * t;
}

export interface LearnRollResult { progress: UltimateProgress; rolled: boolean; learned: boolean; chance: number; byPity: boolean }

/** 每次練習結算後呼叫：研習經驗達標才擲；連續失敗達保底次數必得。r 為 [0,1)。 */
export function tryLearn(p: UltimateProgress, u: UltimateDef, skillLevel: number, mentorFriend: number, r: number, data: UltimatesFile = DEFAULT_ULTIMATES): LearnRollResult {
    const chance = learnChance(u, mentorFriend, data);
    if (p.learned || !p.hinted || skillLevel < u.learn.minLevel || p.needExp <= 0 || p.studyExp < p.needExp) {
        return { progress: p, rolled: false, learned: false, chance, byPity: false };
    }
    const byPity = p.failedRolls + 1 >= u.learn.pityTries;
    if (byPity || r < chance) return { progress: { ...p, learned: true }, rolled: true, learned: true, chance, byPity: byPity && !(r < chance) };
    return { progress: { ...p, failedRolls: p.failedRolls + 1 }, rolled: true, learned: false, chance, byPity: false };
}

export interface HiddenContext { learnedUltimateIds: string[]; skillLevels: Record<string, number>; mentorFriend: number; doneEncounters: string[] }

/** 隱藏技能解鎖：已學對應絕招、技能滿級、住持友好度夠、奇遇完成。 */
export function hiddenUnlocked(h: HiddenSkillDef, c: HiddenContext): boolean {
    const un = h.unlock;
    return c.learnedUltimateIds.includes(un.requireUltimate)
        && (c.skillLevels[h.skillId] ?? 0) >= un.skillLevel
        && c.mentorFriend >= un.mentorFriendMin
        && c.doneEncounters.includes(un.encounterId);
}

/** 隱藏提示：未解鎖時顯示的名稱（問號）；住持友好度夠時才多給提示句 key。 */
export function hiddenHintKeys(h: HiddenSkillDef, mentorFriend: number): string[] {
    return mentorFriend >= h.hint.mentorFriendHint ? h.hint.hintKeys : [];
}
