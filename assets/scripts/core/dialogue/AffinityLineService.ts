// @spec-source → 武將台詞系統（PROG-2-9964）；好感段台詞依友誼段表（友誼行為權重表規格書）
/**
 * AffinityLineService — 好感段台詞：每武將 × 四段（陌生／點頭之交熟識／好友／摯友至交）× greet／request／thanks，
 * 另有任務完成／失敗各一組。台詞依「語系 × 情境」拆成 data/affinity-lines/<lang>/<kind>.json，
 * 第一次需要才懶載入，語系缺檔退回 zh-TW。段門檻由 data/affinity-line-stages.json 注入（不寫死在程式）。
 * 純邏輯：實際讀檔／釋放由注入的 loader 負責。用法：先 ensure(kind) 預載，之後 pick(武將, kind, 友誼值, 上一句) 同步取句。
 */
import type { LobbyLineLoader } from './LobbyLineService';
import { isLineBlockedFor } from '../systems/AdultGate';

export type AffinityStage = 'stranger' | 'acquaint' | 'friend' | 'close';
export type AffinityStagedKind = 'greet' | 'request' | 'thanks';
export type AffinityMissionKind = 'mission_done' | 'mission_fail';
export type AffinityLineKind = AffinityStagedKind | AffinityMissionKind;
export type AffinityLineLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

export const AFFINITY_LINES_DIR = 'data/affinity-lines';
export const AFFINITY_STAGES: readonly AffinityStage[] = ['stranger', 'acquaint', 'friend', 'close'];
export const AFFINITY_STAGED_KINDS: readonly AffinityStagedKind[] = ['greet', 'request', 'thanks'];
export const AFFINITY_MISSION_KINDS: readonly AffinityMissionKind[] = ['mission_done', 'mission_fail'];
export const AFFINITY_LINE_LOCALES: readonly AffinityLineLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja'];
const FALLBACK_LOCALE: AffinityLineLocale = 'zh-TW';

/** 段門檻表（data/affinity-line-stages.json 的 stages）：minFriendship 為該段下限 */
export interface AffinityStageThreshold { id: AffinityStage; minFriendship: number }
export type AffinityStageTable = readonly AffinityStageThreshold[];

/** 依友誼值回段：取下限不超過友誼值的最高段；表空時回陌生段 */
export function affinityStageOf(friendship: number, table: AffinityStageTable): AffinityStage {
    let stage: AffinityStage = 'stranger';
    let best = -Infinity;
    for (const row of table) {
        if (friendship >= row.minFriendship && row.minFriendship >= best) {
            stage = row.id;
            best = row.minFriendship;
        }
    }
    return stage;
}

export function affinityLinePath(locale: string, kind: AffinityLineKind): string {
    return `${AFFINITY_LINES_DIR}/${locale}/${kind}`;
}

/** greet／request／thanks 檔：武將 id → 四段 → 句子 */
export type AffinityStagedFile = Record<string, Partial<Record<AffinityStage, string[]>>>;
/** mission_done／mission_fail 檔：武將 id → 句子 */
export type AffinityMissionFile = Record<string, string[]>;

export interface AffinityLinePick {
    text: string;
    lineId: string;
}

export interface AffinityLineServiceDeps {
    loader: LobbyLineLoader;
    locale: () => string;
    stages: AffinityStageTable;
    random?: () => number;
}

function normalizeLocale(raw: string): AffinityLineLocale {
    return (AFFINITY_LINE_LOCALES as readonly string[]).includes(raw) ? (raw as AffinityLineLocale) : FALLBACK_LOCALE;
}

function isObject(raw: unknown): raw is Record<string, unknown> {
    return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

function isMissionKind(kind: AffinityLineKind): kind is AffinityMissionKind {
    return (AFFINITY_MISSION_KINDS as readonly string[]).includes(kind);
}

interface Slot {
    kind: AffinityLineKind;
    path: string;
    data: AffinityStagedFile | AffinityMissionFile;
}

export class AffinityLineService {
    private readonly _slots = new Map<AffinityLineKind, Slot>();
    private readonly _pending = new Map<AffinityLineKind, Promise<boolean>>();
    private readonly _random: () => number;

    constructor(private readonly _deps: AffinityLineServiceDeps) {
        this._random = _deps.random ?? Math.random;
    }

    /** 確保某情境檔已載入（重複呼叫不重讀）。回傳是否已有可用檔。 */
    public ensure(kind: AffinityLineKind): Promise<boolean> {
        if (this._slots.has(kind)) return Promise.resolve(true);
        const pending = this._pending.get(kind);
        if (pending) return pending;
        const job = this._load(kind).finally(() => { this._pending.delete(kind); });
        this._pending.set(kind, job);
        return job;
    }

    /** 同步取句：情境檔未載入、武將無句、或該段無句時回 null。避開上一句（有第二句可選時）。 */
    public pick(generalId: string, kind: AffinityLineKind, friendship: number, lastLineId: string | null = null): AffinityLinePick | null {
        const slot = this._slots.get(kind);
        if (!slot) return null;
        let lines: unknown;
        let bucket: string;
        if (isMissionKind(kind)) {
            lines = (slot.data as AffinityMissionFile)[generalId];
            bucket = 'mission';
        } else {
            const stage = affinityStageOf(friendship, this._deps.stages);
            lines = ((slot.data as AffinityStagedFile)[generalId] ?? {})[stage];
            bucket = stage;
        }
        if (!Array.isArray(lines)) return null;
        const usable = lines
            .map((text, index) => ({ text: typeof text === 'string' && !isLineBlockedFor(generalId, text) ? text.trim() : '', index }))
            .filter((line) => line.text.length > 0);
        if (usable.length === 0) return null;
        const idOf = (index: number) => `affinity:${kind}:${bucket}:${index}`;
        const candidates = usable.length > 1 && lastLineId
            ? usable.filter((line) => idOf(line.index) !== lastLineId)
            : usable;
        const pool = candidates.length > 0 ? candidates : usable;
        const chosen = pool[Math.min(pool.length - 1, Math.floor(this._random() * pool.length))];
        return { text: chosen.text, lineId: idOf(chosen.index) };
    }

    /** 目前交情段的全部句子（未載入或沒有回空陣列） */
    public linesOf(generalId: string, kind: AffinityStagedKind, friendship: number): string[] {
        const data = this._slots.get(kind)?.data as AffinityStagedFile | undefined;
        const lines = data?.[generalId]?.[affinityStageOf(friendship, this._deps.stages)];
        return Array.isArray(lines) ? lines.filter((l) => typeof l === 'string' && !isLineBlockedFor(generalId, l)).map((l) => l.trim()).filter((l) => l.length > 0) : [];
    }

    /** 離開大廳或換語系時釋放已載入的情境檔（release 與 load 成功次數一一對應）。 */
    public releaseAll(): void {
        for (const slot of this._slots.values()) this._deps.loader.release(slot.path);
        this._slots.clear();
    }

    private async _load(kind: AffinityLineKind): Promise<boolean> {
        const want = normalizeLocale(this._deps.locale());
        const order = want === FALLBACK_LOCALE ? [want] : [want, FALLBACK_LOCALE];
        for (const locale of order) {
            const path = affinityLinePath(locale, kind);
            let raw: unknown | null = null;
            try { raw = await this._deps.loader.load(path); } catch { raw = null; }
            if (isObject(raw)) {
                this._slots.set(kind, { kind, path, data: raw as AffinityStagedFile | AffinityMissionFile });
                return true;
            }
        }
        return false;
    }
}
