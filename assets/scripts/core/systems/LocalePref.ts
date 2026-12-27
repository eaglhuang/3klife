/**
 * LocalePref — 玩家選的語言，存在 localStorage，開遊戲時讀回。純 TS，不依賴 cc。
 * 網址 ?lang=zh-TW|zh-CN|en|ja 優先並記住（某個語言打不開時，可以用它換回來）。
 * Unity 對照：PlayerPrefs.GetString("locale")。
 */
import type { LocaleCode } from './I18nSystem';

export const LOCALE_KEY = '3klife.locale';

/** 名稱用各語言自己的寫法，不翻譯 */
export const LOCALE_CHOICES: ReadonlyArray<readonly [LocaleCode, string]> = [
    ['zh-TW', '繁體中文'], ['zh-CN', '简体中文'], ['en', 'English'], ['ja', '日本語'],
];

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };

function asLocale(raw: string | null | undefined): LocaleCode | null {
    return LOCALE_CHOICES.find(([code]) => code === raw)?.[0] ?? null;
}

function storage(): Store | null {
    try { return (globalThis as { localStorage?: Store }).localStorage ?? null; } catch { return null; }
}

export function saveLocalePref(locale: LocaleCode): void {
    try { storage()?.setItem(LOCALE_KEY, locale); } catch { /* 存不了就只有這次有效 */ }
}

export function loadLocalePref(): LocaleCode {
    const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
    const forced = asLocale(/[?&]lang=([\w-]+)/.exec(search)?.[1]);
    if (forced) { saveLocalePref(forced); return forced; }
    try { return asLocale(storage()?.getItem(LOCALE_KEY)) ?? 'zh-TW'; } catch { return 'zh-TW'; }
}
