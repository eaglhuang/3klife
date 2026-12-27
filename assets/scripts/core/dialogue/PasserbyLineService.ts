// @spec-source → 市井大街路人說話（PROG-2-12457）
/**
 * PasserbyLineService — 路人台詞（職業 × 性格 × 心情 × 招呼／閒話／告別）
 *
 * 台詞依「語系 × 職業」拆成 data/dialogue/npc-pool/<lang>/<職業>.json。open() 之後有人要開口才載那一職業，
 * 最多同時留 maxLoaded 份（最久沒用的先放掉），close() 全部釋放。缺語系檔退回 zh-TW。
 * 同一人避開最近 recentLimit 句。讀檔／釋放由注入的 loader 負責，load 與 release 次數一一對應。
 */
import type { LifeSkillLineLoader } from './LifeSkillLineService';

export const PASSERBY_LINES_DIR = 'data/dialogue/npc-pool';
export type PasserbyLineKind = 'greet' | 'idle' | 'farewell';
export type PasserbyMood = 'happy' | 'normal' | 'tired' | 'worried';
/** 單一職業檔：性格 → 心情 → 用途 → 句子 */
export type PasserbyLineFile = Record<string, Record<string, Record<string, string[]>>>;

export interface PasserbyLineServiceDeps {
    loader: LifeSkillLineLoader;
    locale: () => string;
    random?: () => number;
    maxLoaded?: number;
    recentLimit?: number;
    /** 不能講的句子（年齡閘）；整組都被擋就不出聲 */
    blocked?: (text: string, occupation: string, listenerId?: string) => boolean;
    /** 被擋的句子換成什麼（邀酒改請茶）；回 null 就拿掉 */
    substitute?: (text: string) => string | null;
}

export interface PasserbySpeaker {
    /** 同一人固定的代號 */
    id: string;
    occupation: string;
    /** 任意整數，決定固定的性格 */
    seed: number;
    /** 這句是對哪位武將說的（年齡閘用）；沒指定＝只看當家 */
    listenerId?: string;
}

export function passerbyLinePath(locale: string, occupation: string): string {
    return `${PASSERBY_LINES_DIR}/${locale}/${occupation}`;
}

/** 12/17 中台路人台詞（只有繁體中文）：data/dialogue/npc-pool-1217/<職業>.json，內容包在 { job, lines } 裡 */
export const PASSERBY_LINES_1217_DIR = 'data/dialogue/npc-pool-1217';
export function passerbyLine1217Path(occupation: string): string {
    return `${PASSERBY_LINES_1217_DIR}/${occupation}`;
}

interface Slot { path: string; locale: string; data: PasserbyLineFile }

export class PasserbyLineService {
    /** Map 的順序就是使用先後，最前面的最久沒用 */
    private readonly _slots = new Map<string, Slot>();
    private readonly _pending = new Map<string, Promise<Slot | null>>();
    private readonly _recent = new Map<string, string[]>();
    private readonly _random: () => number;
    private _open = false;
    /** 每次 close 加一，讓晚到的讀檔知道自己過期 */
    private _epoch = 0;

    constructor(private readonly _deps: PasserbyLineServiceDeps) {
        this._random = _deps.random ?? Math.random;
    }

    public open(): void { this._open = true; }

    /** 離開大街：釋放全部台詞檔；還在讀的檔讀完立即釋放 */
    public close(): void {
        this._open = false;
        this._epoch += 1;
        for (const slot of Array.from(this._slots.values())) this._deps.loader.release(slot.path);
        this._slots.clear();
        this._pending.clear();
    }

    public loadedOccupations(): string[] { return Array.from(this._slots.keys()); }

    /** 取一句；沒開、缺檔或途中離開回 null */
    public async line(who: PasserbySpeaker, kind: PasserbyLineKind, mood: PasserbyMood): Promise<string | null> {
        if (!this._open) return null;
        const epoch = this._epoch;
        const slot = await this._ensure(who.occupation);
        if (!slot || epoch !== this._epoch) return null;
        const personalities = Object.keys(slot.data).sort();
        if (personalities.length === 0) return null;
        const byMood = slot.data[personalities[Math.abs(Math.floor(who.seed)) % personalities.length]];
        const pool = ((byMood[mood] ?? byMood.normal)?.[kind] ?? [])
            .map((l) => (this._deps.blocked?.(l, who.occupation, who.listenerId) ? this._deps.substitute?.(l) ?? '' : l))
            .filter((l) => l !== '');
        if (pool.length === 0) return null;
        const recent = this._recent.get(who.id) ?? [];
        let fresh = pool.filter((l) => !recent.includes(l));
        if (fresh.length === 0) fresh = pool.filter((l) => l !== recent[recent.length - 1]);
        if (fresh.length === 0) fresh = pool;
        const text = fresh[Math.min(fresh.length - 1, Math.floor(this._random() * fresh.length))];
        this._recent.set(who.id, [...recent, text].slice(-(this._deps.recentLimit ?? 3)));
        return text;
    }

    private _ensure(occupation: string): Promise<Slot | null> {
        const have = this._slots.get(occupation);
        if (have) {
            this._slots.delete(occupation);
            if (have.locale === this._deps.locale()) {
                this._slots.set(occupation, have);
                return Promise.resolve(have);
            }
            this._deps.loader.release(have.path); // 換過語系，重讀
        }
        const pending = this._pending.get(occupation);
        if (pending) return pending;
        const job = this._load(occupation);
        this._pending.set(occupation, job);
        const done = (): void => { if (this._pending.get(occupation) === job) this._pending.delete(occupation); };
        void job.then(done, done);
        return job;
    }

    private async _load(occupation: string): Promise<Slot | null> {
        const epoch = this._epoch;
        const want = this._deps.locale();
        // 先試 12/17 中台台詞（只有繁中，且只在繁中時用）；找不到或格式不對，退回原本的 npc-pool
        const candidates: { path: string; unwrap: boolean }[] = [];
        if (want === 'zh-TW') candidates.push({ path: passerbyLine1217Path(occupation), unwrap: true });
        for (const locale of want === 'zh-TW' ? [want] : [want, 'zh-TW']) candidates.push({ path: passerbyLinePath(locale, occupation), unwrap: false });
        for (const cand of candidates) {
            const path = cand.path;
            let raw: unknown = null;
            try { raw = await this._deps.loader.load(path); } catch { raw = null; }
            if (epoch !== this._epoch) {
                if (raw !== null && raw !== undefined) this._deps.loader.release(path);
                return null;
            }
            if (raw === null || raw === undefined) continue;
            const data = cand.unwrap ? (raw as { lines?: PasserbyLineFile }).lines : (raw as PasserbyLineFile);
            if (!data || typeof data !== 'object' || Object.keys(data).length === 0) {
                this._deps.loader.release(path);
                continue;
            }
            const slot: Slot = { path, locale: want, data };
            this._slots.set(occupation, slot);
            const max = Math.max(1, this._deps.maxLoaded ?? 4);
            for (const [id, old] of Array.from(this._slots)) {
                if (this._slots.size <= max) break;
                this._slots.delete(id);
                this._deps.loader.release(old.path);
            }
            return slot;
        }
        return null;
    }
}
