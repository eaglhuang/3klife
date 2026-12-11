/**
 * DailyLordNews — 三國日報的「主公小事」段（純邏輯，不依賴 cc）
 *
 * 記下本季玩家做過的幾件事（送禮、探望牢中人、練習、雜貨鋪買賣），每個登入日挑次數最多的一件，
 * 寫成一則白話短訊，例如「主公這季送了三次禮，城裡都說主公大方」。
 * 次數為 0 不出；同次數依固定順序（送禮、探望、練習、買賣）取一。句型由登入日雜湊決定，不耗亂數。
 * 句庫都在 daily-lord-news.json（四語系）。
 *
 * Unity 對照：像城裡的閒話板，記的是主公這季自己做過的事，每天挑一件貼上去。
 */
import lordData from '../../../resources/data/daily-lord-news.json';
import type { DailyNewsItem } from './DailyNewsEngine';

/** 可被記下的主公行為（送禮、探望牢中人、練習、雜貨鋪買賣） */
export type LordDeedKey = 'gift' | 'prison' | 'practice' | 'trade';

/** 挑選時的同分順序 */
export const LORD_DEED_ORDER: readonly LordDeedKey[] = ['gift', 'prison', 'practice', 'trade'];

export type LordNewsLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

export interface SeasonDeeds {
    readonly season: string;
    readonly counts: Readonly<Record<LordDeedKey, number>>;
}

type LocaleText = Readonly<Record<LordNewsLocale, string>>;

export interface LordNewsData {
    readonly character: LocaleText;
    readonly emotion: LocaleText;
    readonly deeds: Readonly<Record<LordDeedKey, { readonly act: LocaleText; readonly talk: LocaleText }>>;
}

const EMPTY_COUNTS: Readonly<Record<LordDeedKey, number>> = { gift: 0, prison: 0, practice: 0, trade: 0 };

function isDeedKey(key: string): key is LordDeedKey {
    return (LORD_DEED_ORDER as readonly string[]).includes(key);
}

/** 換季時立刻丟掉舊季計數：季不同回傳 undefined，同季原樣保留（GameSession.advanceSeason 呼叫） */
export function carrySeasonDeeds(prev: SeasonDeeds | undefined, season: string): SeasonDeeds | undefined {
    return prev && prev.season === season ? prev : undefined;
}

/** 把任意語系字串收斂成句庫支援的四語系；不認得的回傳 zh-TW */
export function toLordNewsLocale(locale: string): LordNewsLocale {
    return locale === 'zh-CN' || locale === 'en' || locale === 'ja' ? locale : 'zh-TW';
}

/** 本季某件事加一次；換季時從零開始計 */
export function bumpSeasonDeed(prev: SeasonDeeds | undefined, season: string, key: LordDeedKey): SeasonDeeds {
    const base = prev && prev.season === season ? prev.counts : EMPTY_COUNTS;
    return { season, counts: { ...base, [key]: (base[key] ?? 0) + 1 } };
}

/** 讀存檔用：格式不對回傳 undefined；計數取非負整數 */
export function normalizeSeasonDeeds(raw: unknown): SeasonDeeds | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const { season, counts } = raw as { season?: unknown; counts?: Record<string, unknown> };
    if (typeof season !== 'string' || !season || !counts || typeof counts !== 'object') return undefined;
    const clean = { ...EMPTY_COUNTS };
    for (const key of LORD_DEED_ORDER) {
        const v = counts[key];
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) clean[key] = Math.floor(v);
    }
    return { season, counts: clean };
}

function fill(template: string, n: number): string {
    return template.replace(/\{n\}/g, String(n));
}

/** 挑出本季次數最多的一件事（同分依 LORD_DEED_ORDER）；沒有任何次數回傳 undefined */
export function pickLordDeed(deeds: SeasonDeeds | undefined): { key: LordDeedKey; count: number } | undefined {
    if (!deeds) return undefined;
    let best: { key: LordDeedKey; count: number } | undefined;
    for (const key of LORD_DEED_ORDER) {
        const count = deeds.counts[key] ?? 0;
        if (count > 0 && (!best || count > best.count)) best = { key, count };
    }
    return best;
}

/**
 * 本季的「主公小事」（0 或 1 則）；句型固定，不耗亂數、不看日期。
 * locale 預設 zh-TW；句庫缺項或本季無紀錄時不出。
 */
export function dailyLordNews(
    deeds: SeasonDeeds | undefined,
    data: LordNewsData = lordData as LordNewsData,
    locale: LordNewsLocale = 'zh-TW',
): DailyNewsItem[] {
    const pick = pickLordDeed(deeds);
    if (!pick) return [];
    const entry = data.deeds[pick.key];
    if (!entry || !isDeedKey(pick.key)) return [];
    const act = fill(entry.act[locale] ?? entry.act['zh-TW'], pick.count);
    const talk = entry.talk[locale] ?? entry.talk['zh-TW'];
    if (!act || !talk) return [];
    return [{
        type: 'LORD',
        character: data.character[locale] ?? data.character['zh-TW'],
        emotion: data.emotion[locale] ?? data.emotion['zh-TW'],
        action: act,
        result: talk,
    }];
}
