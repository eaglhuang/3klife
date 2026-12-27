// @spec-source → 武將台詞系統（PROG-2-9964）；生活技能台詞接遊戲（PROG-2-11199）
import { fateLoreBlocked, visibleFateLines } from '../config/FateLoreVisibility';
import { isBrewBarred, isLineBlockedFor, mentionsBrew } from '../systems/AdultGate';

/**
 * LifeSkillLineService — 生活技能練習台詞（每武將 × 50 技能 × start／good／fail_or_idle）
 *
 * 台詞依「語系 × 技能」拆成 data/life-skill-lines/<lang>/<skillId>.json，只在玩家進入該技能練習時載入，
 * 離開就釋放（手機記憶體優先，不整包載入）。純邏輯：實際讀檔／釋放由注入的 loader 負責（見 LifeSkillLineLoader）。
 * 退回順序：目前語系缺檔 → zh-TW 同技能檔；武將或該類缺句 → 通用句（life-skill-lines-generic.json，隨語系）。
 * 掛在 DialogueSystem 底下（dialogue.lifeSkillLines），與中台生成台詞、本機心情台詞並列為台詞來源之一。
 */
export type LifeSkillLineKind = 'start' | 'good' | 'fail_or_idle';
export type LifeSkillLineLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

export const LIFE_SKILL_LINES_DIR = 'data/life-skill-lines';
export const LIFE_SKILL_LINE_KINDS: readonly LifeSkillLineKind[] = ['start', 'good', 'fail_or_idle'];
const FALLBACK_LOCALE: LifeSkillLineLocale = 'zh-TW';

/** 單一技能檔：武將 id → 三類各一句 */
export type LifeSkillLineFile = Record<string, Partial<Record<LifeSkillLineKind, string>>>;

export interface GenericLifeSkillLines {
    locales: Record<string, Partial<Record<LifeSkillLineKind, string[]>>>;
}

/** 讀檔／釋放介面：load 找不到檔回 null（不丟錯）；release 與 load 成功的次數一一對應 */
export interface LifeSkillLineLoader {
    load(path: string): Promise<unknown | null>;
    release(path: string): void;
}

export interface LifeSkillLineServiceDeps {
    loader: LifeSkillLineLoader;
    generic: GenericLifeSkillLines;
    locale: () => string;
    random?: () => number;
}

export function lifeSkillLinePath(locale: string, skillId: string): string {
    return `${LIFE_SKILL_LINES_DIR}/${locale}/${skillId}`;
}

/** 武將專屬生活技能台詞（PROG-2-11374）：data/dialogue/life/<locale>/<skillId>.json，武將 id → 句子陣列 */
export const LIFE_PERSONAL_LINES_DIR = 'data/dialogue/life';
export type LifePersonalLineFile = Record<string, string[]>;

export function lifePersonalLinePath(locale: string, skillId: string): string {
    return `${LIFE_PERSONAL_LINES_DIR}/${locale}/${skillId}`;
}

/** 12/17 中台生活技能完整版（只有繁中）：data/dialogue/life-skill-1217-full/<skillId>.json，{ skill, lines: { 武將 id: [6 句] } } */
export const LIFE_SKILL_FULL_DIR = 'data/dialogue/life-skill-1217-full';
export type LifeSkillFullFile = { skill?: string; lines?: Record<string, string[]> };

export function lifeSkillFullPath(skillId: string): string {
    return `${LIFE_SKILL_FULL_DIR}/${skillId}`;
}

/** 6 句依序拆給三類：1-2 句→start，3-4→good，5-6→fail_or_idle（不足則取到有的為止） */
export function fullSliceOf(sentences: readonly string[], kind: LifeSkillLineKind): string[] {
    const range: Record<LifeSkillLineKind, [number, number]> = { start: [0, 2], good: [2, 4], fail_or_idle: [4, 6] };
    const [a, b] = range[kind];
    return sentences.slice(a, b).filter((l) => typeof l === 'string' && l.trim().length > 0);
}

function isFullFile(raw: unknown): raw is LifeSkillFullFile {
    return !!raw && typeof raw === 'object' && !Array.isArray(raw) && !!(raw as LifeSkillFullFile).lines;
}

function isLineFile(raw: unknown): raw is LifeSkillLineFile {
    return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

function isPersonalFile(raw: unknown): raw is LifePersonalLineFile {
    return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

interface Slot {
    skillId: string;
    /** 通用 start/good/fail_or_idle 檔路徑（缺檔時為 null） */
    path: string | null;
    data: LifeSkillLineFile;
    /** 武將專屬台詞檔路徑（缺檔時為 null） */
    personalPath: string | null;
    personal: LifePersonalLineFile;
    /** 中台完整版句池（只繁中；缺檔為 null、內容為空物件） */
    fullPath: string | null;
    full: Record<string, string[]>;
    refs: number;
}

interface Loaded<T> { path: string; data: T }

export class LifeSkillLineService {
    private readonly _slots = new Map<string, Slot>();
    private readonly _pending = new Map<string, Promise<boolean>>();
    private readonly _random: () => number;

    constructor(private readonly _deps: LifeSkillLineServiceDeps) {
        this._random = _deps.random ?? Math.random;
    }

    /** 進入某技能練習：載入該技能檔（同技能重複進入只加計數）。回傳是否有任何技能檔可用。 */
    public async enter(skillId: string): Promise<boolean> {
        const existing = this._slots.get(skillId);
        if (existing) { existing.refs += 1; return true; }
        const pending = this._pending.get(skillId);
        if (pending) {
            const ok = await pending;
            const slot = this._slots.get(skillId);
            if (slot) slot.refs += 1;
            return ok && !!slot;
        }
        const job = this._load(skillId);
        this._pending.set(skillId, job);
        try { return await job; } finally { this._pending.delete(skillId); }
    }

    private async _load(skillId: string): Promise<boolean> {
        const main = await this._loadFirst(skillId, lifeSkillLinePath, isLineFile);
        const personal = await this._loadFirst(skillId, lifePersonalLinePath, isPersonalFile);
        // 完整版只讀繁中；缺檔不影響其他層
        let full: Loaded<LifeSkillFullFile> | null = null;
        if (this._deps.locale() === FALLBACK_LOCALE) {
            const fullPath = lifeSkillFullPath(skillId);
            let raw: unknown | null = null;
            try { raw = await this._deps.loader.load(fullPath); } catch { raw = null; }
            if (isFullFile(raw)) full = { path: fullPath, data: raw };
            else if (raw != null) this._deps.loader.release(fullPath);
        }
        if (!main && !personal && !full) return false;
        this._slots.set(skillId, {
            skillId,
            path: main ? main.path : null,
            data: main ? (main.data as LifeSkillLineFile) : {},
            personalPath: personal ? personal.path : null,
            personal: personal ? (personal.data as LifePersonalLineFile) : {},
            fullPath: full ? full.path : null,
            full: full ? ((full.data.lines ?? {}) as Record<string, string[]>) : {},
            refs: 1,
        });
        return true;
    }

    /** 依 語系 → zh-TW 順序讀檔；守門失敗的內容立即釋放。 */
    private async _loadFirst<T>(
        skillId: string,
        pathOf: (locale: string, skillId: string) => string,
        guard: (raw: unknown) => raw is T,
    ): Promise<Loaded<T> | null> {
        const want = this._deps.locale();
        const order = want === FALLBACK_LOCALE ? [want] : [want, FALLBACK_LOCALE];
        for (const locale of order) {
            const path = pathOf(locale, skillId);
            let raw: unknown | null = null;
            try { raw = await this._deps.loader.load(path); } catch { raw = null; }
            if (guard(raw)) return { path, data: raw };
            if (raw != null) this._deps.loader.release(path);
        }
        return null;
    }

    private _releaseSlot(slot: Slot): void {
        if (slot.path) this._deps.loader.release(slot.path);
        if (slot.personalPath) this._deps.loader.release(slot.personalPath);
        if (slot.fullPath) this._deps.loader.release(slot.fullPath);
    }

    /** 離開某技能練習：計數歸零就釋放該技能檔。沒進入過的技能忽略。 */
    public leave(skillId: string): void {
        const slot = this._slots.get(skillId);
        if (!slot) return;
        slot.refs -= 1;
        if (slot.refs > 0) return;
        this._slots.delete(skillId);
        this._releaseSlot(slot);
    }

    /** 目前已載入（尚未釋放）的技能 id */
    public loadedSkills(): string[] {
        return Array.from(this._slots.keys());
    }

    /** 釋放全部（場景切換或登出時用） */
    public releaseAll(): void {
        for (const slot of Array.from(this._slots.values())) this._releaseSlot(slot);
        this._slots.clear();
    }

    /**
     * 取一句。查詢順序：（1）武將專屬生活技能台詞（data/dialogue/life）→（2）同技能通用檔的該武將該類句
     * →（3）通用句（life-skill-lines-generic）。沒進入該技能、檔缺、武將缺句時退回下一層；全部沒有回空字串。
     */
    public lineFor(generalId: string, skillId: string, kind: LifeSkillLineKind): string {
        const slot = this._slots.get(skillId);
        const personal = slot?.personal[generalId];
        // 未成年做菜時不講釀酒、喝酒的句子
        const barred = isBrewBarred(generalId, skillId);
        const ok = (line: string): boolean => (!barred || !mentionsBrew(line)) && !isLineBlockedFor(generalId, line);
        if (Array.isArray(personal)) {
            const usable = personal.filter((l) => typeof l === 'string' && l.trim().length > 0 && !fateLoreBlocked(l) && ok(l));
            if (usable.length > 0) {
                const idx = Math.min(usable.length - 1, Math.max(0, Math.floor(this._random() * usable.length)));
                return usable[idx];
            }
        }
        const own = slot?.data[generalId]?.[kind];
        // 中台完整版的句子是加句池：與既有句一起隨機取，不覆蓋舊句
        const extra = slot ? fullSliceOf(slot.full[generalId] ?? [], kind) : [];
        const pool = visibleFateLines([...(typeof own === 'string' && own.trim() ? [own] : []), ...extra]).filter(ok);
        if (pool.length > 0) return pool[Math.min(pool.length - 1, Math.max(0, Math.floor(this._random() * pool.length)))];
        return this._genericLine(kind, ok);
    }

    private _genericLine(kind: LifeSkillLineKind, ok: (line: string) => boolean): string {
        const locales = this._deps.generic.locales;
        const pool = (locales[this._deps.locale()]?.[kind] ?? locales[FALLBACK_LOCALE]?.[kind] ?? []).filter(ok);
        if (pool.length === 0) return '';
        const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(this._random() * pool.length)));
        return pool[idx];
    }
}
