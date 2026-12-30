// @spec-source → 生活技能終極絕招與念佛修心規格書（docs/遊戲規格文件/系統規格書/生活技能終極絕招與念佛修心規格書.md）；PROG-2-12249
/**
 * LifeSkillUltimateUse.ts — 絕招存檔切片、效果查詢、使用次數帳本（純函式，不依賴 cc）
 *
 * 職責：把各技能學習進度（UltimateProgress）與「已用次數」收成一份存檔欄位；
 *       查已學絕招、查效果參數（買賣折扣、結義進度格數）、判定與扣除次數限制（每戰／每季／每年…，含般若清心每年 4 次）。
 * 不負責：學習判定（見 LifeSkillUltimates.ts）、各系統真正套用效果、UI、戰場行為（戰場類絕招只提供 canUse／consume 介面）。
 * 所有函式不改傳入物件，回傳新物件。Unity 對照：一份可序列化 SaveData 加一組無狀態查詢。
 */
import {
    DEFAULT_ULTIMATES, UltimatesFile, UltimateDef, HiddenSkillDef, UltimateLimit, UltimateProgress, newProgress, getUltimate,
} from './LifeSkillUltimates';

/** 存檔欄位。progress 以 skillId 為鍵；hiddenLearned 為已解鎖的隱藏技能 id；uses 為次數帳本。 */
export interface UltimateSave {
    version: 1;
    progress: Record<string, UltimateProgress>;
    hiddenLearned: string[];
    /** 次數帳本：鍵為「絕招或隱藏技能 id｜時間窗」，值為已用次數。每戰窗不入此表（見 battleUsed）。 */
    uses: Record<string, number>;
    /** 本場戰鬥已用過的 id（開戰時清空）。 */
    battleUsed: string[];
}

/** 判定使用次數時的時間與對象脈絡。缺少該限制需要的欄位時一律拒絕。 */
export interface UseContext {
    year: number;
    season?: number;
    /** 當季第幾天。 */
    day?: number;
    /** 結義對象（perBond）。 */
    bondId?: string;
    /** 互動對象（perTargetYear）。 */
    targetId?: string;
    /** 子女誕生編號（perBirth）。 */
    birthId?: string;
}

export type UseDenyReason = 'unknown' | 'notLearned' | 'ctxMissing' | 'limitReached' | 'battleUsed';
export interface UseCheck { ok: boolean; reason?: UseDenyReason; remaining?: number }

export function newUltimateSave(): UltimateSave {
    return { version: 1, progress: {}, hiddenLearned: [], uses: {}, battleUsed: [] };
}

/** 讀存檔並補齊缺欄位（舊檔或壞檔不炸）。 */
export function normalizeUltimateSave(raw: Partial<UltimateSave> | null | undefined): UltimateSave {
    const s = newUltimateSave();
    if (!raw) return s;
    return {
        version: 1,
        progress: { ...(raw.progress ?? s.progress) },
        hiddenLearned: Array.isArray(raw.hiddenLearned) ? raw.hiddenLearned.slice() : s.hiddenLearned,
        uses: { ...(raw.uses ?? s.uses) },
        battleUsed: Array.isArray(raw.battleUsed) ? raw.battleUsed.slice() : s.battleUsed,
    };
}

export function getProgress(save: UltimateSave, skillId: string): UltimateProgress {
    return save.progress[skillId] ?? newProgress();
}

export function setProgress(save: UltimateSave, skillId: string, p: UltimateProgress): UltimateSave {
    return { ...save, progress: { ...save.progress, [skillId]: p } };
}

export function isUltimateLearned(save: UltimateSave, skillId: string): boolean {
    return !!save.progress[skillId]?.learned;
}

export function learnedUltimateIds(save: UltimateSave, data: UltimatesFile = DEFAULT_ULTIMATES): string[] {
    return data.ultimates.filter((u) => isUltimateLearned(save, u.skillId)).map((u) => u.ultimateId);
}

/** 標記隱藏技能已解鎖（解鎖條件由 hiddenUnlocked 判斷）。重複標記無效果。 */
export function learnHidden(save: UltimateSave, hiddenId: string): UltimateSave {
    return save.hiddenLearned.includes(hiddenId) ? save : { ...save, hiddenLearned: [...save.hiddenLearned, hiddenId] };
}

/** 已學絕招的效果：未學回 undefined。 */
export function getLearnedEffect(save: UltimateSave, skillId: string, data: UltimatesFile = DEFAULT_ULTIMATES): UltimateDef['effect'] | undefined {
    const u = getUltimate(skillId, data);
    return u && isUltimateLearned(save, skillId) ? u.effect : undefined;
}

/** 依效果種類找已學絕招的參數（一種效果只對應一招）。 */
export function getEffectParams(save: UltimateSave, kind: string, data: UltimatesFile = DEFAULT_ULTIMATES): Record<string, unknown> | undefined {
    const u = data.ultimates.find((x) => x.effect.kind === kind && isUltimateLearned(save, x.skillId));
    return u?.effect.params;
}

function num(v: unknown, d: number): number { return typeof v === 'number' && isFinite(v) ? v : d; }

/** 買賣絕招「討價還價」：買入價乘數（已學 0.9，否則 1）與賣出價乘數（已學 1.05，否則 1）。 */
export function shopPriceMultipliers(save: UltimateSave, data: UltimatesFile = DEFAULT_ULTIMATES): { buy: number; sell: number } {
    const p = getEffectParams(save, 'shopDiscount', data);
    if (!p) return { buy: 1, sell: 1 };
    return { buy: 1 - num(p.buyCut, 0), sell: 1 + num(p.sellAdd, 0) };
}

/** 結義進度一次前進幾格：預設 1；已學「義結金蘭」且本次對飲此酒才為 2。 */
export function bondProgressStep(save: UltimateSave, drankBrew: boolean, data: UltimatesFile = DEFAULT_ULTIMATES): number {
    if (!drankBrew) return 1;
    const p = getEffectParams(save, 'bondProgressDouble', data);
    return p ? Math.max(1, Math.floor(num(p.slotsPerStep, 1))) : 1;
}

/** 解析限制所屬的時間窗鍵；缺脈絡回 undefined；passive 與 perBattle 無鍵（回空字串）。 */
export function windowKey(mode: string, c: UseContext): string | undefined {
    switch (mode) {
        case 'passive': case 'perBattle': return '';
        case 'perYear': return `y${c.year}`;
        case 'perSeason': return c.season === undefined ? undefined : `y${c.year}s${c.season}`;
        case 'perDay': return c.season === undefined || c.day === undefined ? undefined : `y${c.year}s${c.season}d${c.day}`;
        case 'perBond': return c.bondId === undefined ? undefined : `b${c.bondId}`;
        case 'perTargetYear': return c.targetId === undefined ? undefined : `y${c.year}t${c.targetId}`;
        case 'perBirth': return c.birthId === undefined ? undefined : `n${c.birthId}`;
        default: return undefined;
    }
}

interface Target { id: string; limit: UltimateLimit; learned: boolean }

function findTarget(save: UltimateSave, id: string, data: UltimatesFile): Target | undefined {
    const u = data.ultimates.find((x) => x.ultimateId === id || x.skillId === id);
    if (u) return { id: u.ultimateId, limit: u.limit, learned: isUltimateLearned(save, u.skillId) };
    const h: HiddenSkillDef | undefined = data.hiddenSkills.find((x) => x.hiddenId === id);
    if (h) return { id: h.hiddenId, limit: h.limit, learned: save.hiddenLearned.includes(h.hiddenId) };
    return undefined;
}

function useKey(id: string, w: string): string { return `${id}|${w}`; }

/**
 * 判定絕招或隱藏技能此刻能否施放。id 可為 ultimateId、skillId 或 hiddenId。
 * 每個限制都要過：主限制（mode/count）、每戰 1 次（perBattle）、每年上限（perYear 欄，如般若清心每年 4 次）。
 */
export function canUse(save: UltimateSave, id: string, c: UseContext, data: UltimatesFile = DEFAULT_ULTIMATES): UseCheck {
    const t = findTarget(save, id, data);
    if (!t) return { ok: false, reason: 'unknown' };
    if (!t.learned) return { ok: false, reason: 'notLearned' };
    const { mode, count, perYear } = t.limit;
    if (mode === 'passive') return { ok: true };
    let remaining = Infinity;
    if (mode === 'perBattle') {
        if (save.battleUsed.includes(t.id)) return { ok: false, reason: 'battleUsed', remaining: 0 };
        remaining = Math.max(0, count) - 0;
    } else {
        const w = windowKey(mode, c);
        if (w === undefined) return { ok: false, reason: 'ctxMissing' };
        const left = count - (save.uses[useKey(t.id, w)] ?? 0);
        if (left <= 0) return { ok: false, reason: 'limitReached', remaining: 0 };
        remaining = left;
    }
    if (perYear !== undefined) {
        const left = perYear - (save.uses[useKey(t.id, `y${c.year}`)] ?? 0);
        if (left <= 0) return { ok: false, reason: 'limitReached', remaining: 0 };
        remaining = Math.min(remaining, left);
    }
    return { ok: true, remaining };
}

/** 施放成功後扣次數；不能用時原樣回傳存檔（ok=false）。 */
export function consumeUse(save: UltimateSave, id: string, c: UseContext, data: UltimatesFile = DEFAULT_ULTIMATES): { save: UltimateSave; check: UseCheck } {
    const check = canUse(save, id, c, data);
    const t = findTarget(save, id, data);
    if (!check.ok || !t || t.limit.mode === 'passive') return { save, check };
    const uses = { ...save.uses };
    let battleUsed = save.battleUsed;
    if (t.limit.mode === 'perBattle') battleUsed = [...battleUsed, t.id];
    else { const k = useKey(t.id, windowKey(t.limit.mode, c) as string); uses[k] = (uses[k] ?? 0) + 1; }
    if (t.limit.perYear !== undefined) { const k = useKey(t.id, `y${c.year}`); uses[k] = (uses[k] ?? 0) + 1; }
    return { save: { ...save, uses, battleUsed }, check };
}

/** 開戰時呼叫：清空「每戰」已用紀錄。 */
export function startBattle(save: UltimateSave): UltimateSave {
    return save.battleUsed.length === 0 ? save : { ...save, battleUsed: [] };
}

/** 跨年整理：丟掉早於 keepFromYear 的年／季／日帳本，避免存檔無限變大（每年一次、每季一次的鍵都帶年份）。 */
export function pruneUses(save: UltimateSave, keepFromYear: number): UltimateSave {
    const uses: Record<string, number> = {};
    for (const k of Object.keys(save.uses)) {
        const m = /\|y(\d+)/.exec(k);
        if (m && Number(m[1]) < keepFromYear) continue;
        uses[k] = save.uses[k];
    }
    return { ...save, uses };
}
