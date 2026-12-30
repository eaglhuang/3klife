/**
 * i18nLenGuard.ts — 多語長度守門共用函式（PROG-2-lenguard，12/12 總 PM 裁決）
 *
 * 兩層規則：
 *  1. 警告層：en／ja 字元數 > zh-TW × 1.8，只警告不擋 CI（學府、戰場、生活圈全部適用）。
 *  2. 擋 CI 層：tests/i18n-width-budget.json 內有標註「最大顯示寬度」的鍵，超過就失敗。
 *     顯示寬度：中日韓字元與全形符號算 2，英數與半形符號算 1。
 */
const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');

export const RATIO_LIMIT = 1.8;
export const ROOT = path.resolve(__dirname, '..');
export const WARN_REPORT_PATH = path.join(ROOT, 'artifacts', 'i18n-len-warnings.json');
export const WIDTH_BUDGET_PATH = path.join(__dirname, 'i18n-width-budget.json');

export type LenLang = 'zh-TW' | 'en' | 'ja';
export type LocaleMap = Record<string, string>;

/** 字元數（code point）。 */
export const charLen = (s: string): number => [...(s ?? '')].length;

/** 全形（寬度 2）：CJK、假名、諺文、全形標點與符號。 */
const isWide = (cp: number): boolean =>
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x3000 && cp <= 0x303f) ||
    (cp >= 0x1f300 && cp <= 0x1faff) ||
    (cp >= 0x20000 && cp <= 0x3fffd);

/** 顯示寬度：中日文字算 2，英數與半形算 1。placeholder（{0}）照字面計算。 */
export function displayWidth(s: string): number {
    let w = 0;
    for (const ch of s ?? '') w += isWide(ch.codePointAt(0) as number) ? 2 : 1;
    return w;
}

export interface LenWarning { key: string; lang: 'en' | 'ja'; len: number; base: number; }

/** 警告層：回傳字元數超過 zh-TW × RATIO_LIMIT 的鍵（可用 filter 限定範圍）。 */
export function collectLenWarnings(
    zh: LocaleMap, en: LocaleMap, ja: LocaleMap, filter: (key: string) => boolean = () => true,
): LenWarning[] {
    const out: LenWarning[] = [];
    for (const key of Object.keys(zh)) {
        if (!filter(key)) continue;
        const base = charLen(zh[key]);
        if (base === 0) continue;
        for (const [lang, loc] of [['en', en], ['ja', ja]] as const) {
            const v = loc[key];
            if (typeof v === 'string' && charLen(v) > base * RATIO_LIMIT) {
                out.push({ key, lang, len: charLen(v), base });
            }
        }
    }
    return out;
}

/** 範圍分組：學府／戰場／生活圈／其他。 */
export function scopeOf(key: string): string {
    if (key.startsWith('ui.academy.') || key.startsWith('academy.')) return 'academy';
    if (key.startsWith('battle.') || key.startsWith('ui.battle.')) return 'battle';
    if (key.startsWith('life.') || key.startsWith('ui.life.')) return 'life';
    return 'other';
}

/** 摘要字串（給 console 與報告）。 */
export function summarizeWarnings(ws: LenWarning[]): string {
    const by: Record<string, number> = {};
    for (const w of ws) { const s = scopeOf(w.key); by[s] = (by[s] ?? 0) + 1; }
    const parts = Object.keys(by).sort().map((s) => `${s}=${by[s]}`).join(' ');
    return `[i18n-len-warn] 字元數超過 zh-TW x${RATIO_LIMIT} 共 ${ws.length} 筆（${parts || '無'}）；僅警告不擋 CI，明細：artifacts/i18n-len-warnings.json`;
}

/** 輸出警告摘要到 console 並寫明細檔；寫檔失敗不影響測試。 */
export function reportWarnings(ws: LenWarning[]): string {
    const msg = summarizeWarnings(ws);
    console.warn(msg);
    try {
        fs.mkdirSync(path.dirname(WARN_REPORT_PATH), { recursive: true });
        fs.writeFileSync(WARN_REPORT_PATH, JSON.stringify({ summary: msg, warnings: ws }, null, 1), 'utf8');
    } catch { /* 明細寫不出來就只留 console 摘要 */ }
    return msg;
}

export interface WidthViolation { key: string; lang: string; width: number; max: number; text: string; }

/** 擋 CI 層：budget（鍵→最大顯示寬度）對各語系檢查；缺鍵也回報（lang 後綴 missing）。 */
export function checkWidthBudget(
    budget: Record<string, number>, locales: Record<string, LocaleMap>,
): WidthViolation[] {
    const out: WidthViolation[] = [];
    for (const key of Object.keys(budget)) {
        if (key.startsWith('_')) continue;
        const max = budget[key];
        for (const lang of Object.keys(locales)) {
            const text = locales[lang][key];
            if (typeof text !== 'string') { out.push({ key, lang: `${lang}:missing`, width: 0, max, text: '' }); continue; }
            const width = displayWidth(text);
            if (width > max) out.push({ key, lang, width, max, text });
        }
    }
    return out;
}

export function readBudget(): Record<string, number> {
    return JSON.parse(fs.readFileSync(WIDTH_BUDGET_PATH, 'utf8')) as Record<string, number>;
}

/** 讀主檔並併入 parts/*.{lang}.json（主檔優先，與執行期一致）。 */
export function loadMergedLocale(lang: string): LocaleMap {
    const dir = path.join(ROOT, 'assets/resources/i18n');
    const merged: LocaleMap = {};
    const partDir = path.join(dir, 'parts');
    for (const f of fs.readdirSync(partDir).sort()) {
        if (f.endsWith(`.${lang}.json`)) Object.assign(merged, JSON.parse(fs.readFileSync(path.join(partDir, f), 'utf8')));
    }
    return Object.assign(merged, JSON.parse(fs.readFileSync(path.join(dir, `${lang}.json`), 'utf8')));
}

/** 單點警告（不擋 CI）：既有各測試的 1.8 倍檢查統一走這裡。 */
export function warnLen(msg: string): void {
    console.warn(`[i18n-len-warn] ${msg}`);
}
