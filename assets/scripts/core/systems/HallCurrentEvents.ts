// @spec-source → 大廳閒聊時事（PROG-2-11369）
/**
 * HallCurrentEvents — 大廳武將閒聊時，有機率改說「天下大事」，讓世界感覺是活的。
 *
 * 只讀本季的天下事件（WorldEvent），不取走、不改佇列。機率與句庫在 data/hall-map/hall-current-events.json。
 * 句庫依事件 kind 分類，模板用 {actor}（事件主角勢力）與 {target}（對象勢力）佔位；
 * 文字一律白話、不血腥，四語系都放在 parts 裡。純 TS，不依賴 cc。
 */
import type { WorldEvent } from './RivalWorldEvents';

export type CurrentEventLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';
export const CURRENT_EVENT_LOCALES: readonly CurrentEventLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja'];
const FALLBACK_LOCALE: CurrentEventLocale = 'zh-TW';

export interface CurrentEventParts {
    /** 對象勢力查不到時的稱呼（四語系） */
    readonly fallbackTarget: Readonly<Record<CurrentEventLocale, string>>;
    /** 玩家自己（source 為 player）的稱呼（四語系） */
    readonly playerName: Readonly<Record<CurrentEventLocale, string>>;
    /** kind → 語系 → 模板句 */
    readonly kinds: Readonly<Record<string, Readonly<Partial<Record<CurrentEventLocale, readonly string[]>>>>>;
}

export interface CurrentEventBook {
    /** 閒聊時改說時事的機率（0～1） */
    readonly chance: number;
    readonly parts: CurrentEventParts;
}

export interface CurrentEventTalkInput {
    readonly events: readonly WorldEvent[];
    readonly book: CurrentEventBook | null;
    readonly nationName: (nationId: string) => string;
    readonly locale: string;
    readonly lastLineId: string | null;
    readonly random: () => number;
}

export interface CurrentEventTalkPick {
    readonly text: string;
    readonly lineId: string;
}

function normalizeLocale(raw: string): CurrentEventLocale {
    return (CURRENT_EVENT_LOCALES as readonly string[]).includes(raw) ? (raw as CurrentEventLocale) : FALLBACK_LOCALE;
}

function isLocaleRecord(raw: unknown): boolean {
    return !!raw && typeof raw === 'object' && CURRENT_EVENT_LOCALES.every((l) => typeof (raw as Record<string, unknown>)[l] === 'string');
}

/** 解析 JSON；格式不對回 null（不讓壞檔影響閒聊） */
export function parseCurrentEventBook(raw: unknown): CurrentEventBook | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as { chance?: unknown; parts?: unknown };
    if (typeof obj.chance !== 'number' || obj.chance < 0 || obj.chance > 1) return null;
    const parts = obj.parts as Partial<CurrentEventParts> | undefined;
    if (!parts || !isLocaleRecord(parts.fallbackTarget) || !isLocaleRecord(parts.playerName) || !parts.kinds) return null;
    return { chance: obj.chance, parts: parts as CurrentEventParts };
}

function fill(template: string, actor: string, target: string): string {
    return template.replace(/\{actor\}/g, actor).replace(/\{target\}/g, target);
}

/**
 * 閒聊時說一句時事。機率沒中、沒有本季事件、或句庫沒有對應句，都回 null（呼叫端退回一般閒聊）。
 * 只取最新一季的事件；同一句連說時避開 lastLineId。
 */
export function pickCurrentEventTalk(input: CurrentEventTalkInput): CurrentEventTalkPick | null {
    const { book } = input;
    if (!book || input.events.length === 0) return null;
    if (input.random() >= book.chance) return null;
    const latest = Math.max(...input.events.map((e) => e.season));
    const locale = normalizeLocale(input.locale);
    const { parts } = book;
    const options: CurrentEventTalkPick[] = [];
    for (const event of input.events) {
        if (event.season !== latest) continue;
        const templates = parts.kinds[event.kind]?.[locale] ?? parts.kinds[event.kind]?.[FALLBACK_LOCALE] ?? [];
        const actor = event.source === 'player' ? parts.playerName[locale] : input.nationName(event.nationId);
        const targetId = event.targetNationId;
        const target = !targetId ? parts.fallbackTarget[locale]
            : targetId === 'player' ? parts.playerName[locale]
            : input.nationName(targetId);
        templates.forEach((template, index) => {
            options.push({ text: fill(template, actor, target), lineId: `cur:${event.seq}:${index}` });
        });
    }
    if (options.length === 0) return null;
    const pool = options.length > 1 && input.lastLineId ? options.filter((o) => o.lineId !== input.lastLineId) : options;
    const pick = pool[Math.min(pool.length - 1, Math.floor(input.random() * pool.length))];
    return pick;
}
