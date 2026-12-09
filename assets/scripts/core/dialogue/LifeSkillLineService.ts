// @spec-source → 武將台詞系統（PROG-2-9964）；生活技能台詞接遊戲（PROG-2-11199）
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

function isLineFile(raw: unknown): raw is LifeSkillLineFile {
    return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

interface Slot {
    skillId: string;
    /** 實際載入成功的語系（可能是退回的 zh-TW） */
    locale: string;
    path: string;
    data: LifeSkillLineFile;
    refs: number;
}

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
        const want = this._deps.locale();
        const order = want === FALLBACK_LOCALE ? [want] : [want, FALLBACK_LOCALE];
        for (const locale of order) {
            const path = lifeSkillLinePath(locale, skillId);
            let raw: unknown | null = null;
            try { raw = await this._deps.loader.load(path); } catch { raw = null; }
            if (isLineFile(raw)) {
                this._slots.set(skillId, { skillId, locale, path, data: raw, refs: 1 });
                return true;
            }
            if (raw != null) this._deps.loader.release(path);
        }
        return false;
    }

    /** 離開某技能練習：計數歸零就釋放該技能檔。沒進入過的技能忽略。 */
    public leave(skillId: string): void {
        const slot = this._slots.get(skillId);
        if (!slot) return;
        slot.refs -= 1;
        if (slot.refs > 0) return;
        this._slots.delete(skillId);
        this._deps.loader.release(slot.path);
    }

    /** 目前已載入（尚未釋放）的技能 id */
    public loadedSkills(): string[] {
        return Array.from(this._slots.keys());
    }

    /** 釋放全部（場景切換或登出時用） */
    public releaseAll(): void {
        for (const slot of Array.from(this._slots.values())) this._deps.loader.release(slot.path);
        this._slots.clear();
    }

    /**
     * 取一句。有該武將專屬句就用；否則（沒進入該技能、檔缺、武將缺句）退回通用句；通用句也沒有回空字串。
     */
    public lineFor(generalId: string, skillId: string, kind: LifeSkillLineKind): string {
        const own = this._slots.get(skillId)?.data[generalId]?.[kind];
        if (typeof own === 'string' && own.trim()) return own;
        return this._genericLine(kind);
    }

    private _genericLine(kind: LifeSkillLineKind): string {
        const locales = this._deps.generic.locales;
        const pool = locales[this._deps.locale()]?.[kind] ?? locales[FALLBACK_LOCALE]?.[kind] ?? [];
        if (pool.length === 0) return '';
        const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(this._random() * pool.length)));
        return pool[idx];
    }
}
