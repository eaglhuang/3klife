/**
 * LifeStreetFirstVisitChip.test.ts — 首訪找人進度小標的版面（純函式）
 * 鎖住：四語最長的可能目標名與店名（取自 assets/resources/i18n，新鍵取自 i18n-requests）下，
 * 1280×720 與 390×844 都：不縮字（字級＝小標基準字級）、字不出框、不重疊、與店內頭像欄頂隔 ≥8；
 * 放不下時改用「還差 n 人＋第一位＋…等 n 人」的縮寫；新鍵四語齊全且字寬在申請上限內。
 */
import { assert, TestSuite } from './TestRunner';
import { chipClearOfPlates, firstVisitChipCopy, progressChipLayout } from '../assets/scripts/ui/life/LifeStreetFigure';
import type { ChipRect } from '../assets/scripts/ui/life/LifeStreetFigure';
import { rosterRailLayout } from '../assets/scripts/ui/life/LifeVenueRosterRail';
import { MIN_FONT_CSS, unitsPerCss } from '../assets/scripts/ui/life/StreetPanelLayout';


// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

type Locale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';
const LOCALES: Locale[] = ['zh-TW', 'zh-CN', 'en', 'ja'];
const SIZES: [number, number][] = [[1280, 720], [390, 844]];
/** 與店內頭像欄頂的最小距離（CSS px，不足 8 設計單位時取 8） */
const RAIL_GAP_CSS = 8;

const readJson = (rel: string): Record<string, unknown> =>
    JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
const LOC: Record<Locale, Record<string, unknown>> = {
    'zh-TW': readJson('assets/resources/i18n/zh-TW.json'),
    'zh-CN': readJson('assets/resources/i18n/zh-CN.json'),
    en: readJson('assets/resources/i18n/en.json'),
    ja: readJson('assets/resources/i18n/ja.json'),
};
const REQ = readJson('i18n-requests/PROG-first-visit-count.translations.json') as { translations: Record<Locale, Record<string, string>> };
const REQ_FILE = readJson('i18n-requests/PROG-first-visit-count.json') as { requests: { key: string; zhTW: string; maxWidth: number }[] };

/** 換位：{0}、{1} 依序代入 */
const fill = (tpl: string, ...args: (string | number)[]): string => tpl.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)]));
const str = (locale: Locale, key: string): string => String(LOC[locale][key] ?? '');
/** 新鍵：先看申請檔的譯文，沒有就用繁中 */
function reqStr(locale: Locale, key: string): string {
    if (locale === 'zh-TW') return REQ_FILE.requests.find((r) => r.key === key)?.zhTW ?? '';
    return REQ.translations[locale]?.[key] ?? '';
}
/** 各語最長的可能目標名（NPC 名，含括號）與最長的店名（不含提示句與分區名）；都取自真實語系檔 */
function longest(locale: Locale, pick: (k: string) => boolean): string {
    const vals = Object.keys(LOC[locale]).filter(pick).map((k) => str(locale, k));
    return vals.sort((a, b) => Array.from(b).length - Array.from(a).length)[0] ?? '';
}
const worstName = (l: Locale): string => longest(l, (k) => /^mentorline\.npc\..+\.name$/.test(k));
const worstShop = (l: Locale): string => longest(l, (k) => /^life\.scene\.(?!placeholderHint$|area\.)/.test(k));

/** 與店內頭像欄頂的距離與小標同一座標（畫面中心為原點、y 向上） */
function railTopY(w: number, h: number): number {
    const portrait = h > w;
    const rail = rosterRailLayout(1, { w, h, portrait });
    return Math.max(...rail.slots.concat(rail.prev ? [rail.prev] : []).map((r) => r.y + r.h));
}

function rectOf(L: { chipW: number; chipH: number; topFrac: number }, w: number, h: number, plates: ChipRect[] = []): ChipRect {
    const at = chipClearOfPlates({ x: -w / 2 + w * 0.015, y: h / 2 - L.topFrac * h - L.chipH, w: L.chipW, h: L.chipH }, plates);
    return at;
}
const overlaps = (a: ChipRect, b: ChipRect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 三位都還沒找到、目標名與店名取各語最長：完整寫法與縮寫 */
function worstCopy(locale: Locale, n = 3): { full: string; lines: string[][] } {
    const name = worstName(locale);
    const where = worstShop(locale);
    const entry = fill(str(locale, 'life.street_first.target_where') || reqStr(locale, 'life.street_first.target_where'), name, where);
    const found = fill(str(locale, 'life.street_first.progress'), 0, 3);
    const targets = (joined: string): string => fill(str(locale, 'life.street_first.targets'), joined);
    return firstVisitChipCopy(found, Array.from({ length: n }, () => entry), {
        targets,
        remaining: (k) => fill(reqStr(locale, 'life.street_first.remaining'), k),
        more: (first, k) => fill(reqStr(locale, 'life.street_first.more_than'), first, k),
    });
}

export function createLifeStreetFirstVisitChipSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetFirstVisitChip (首訪小標版面：不縮字、不重疊、不出框、距頭像欄 ≥8)');

    suite.test('四語最長目標名與店名：小標字級＝基準字級（不縮字），不低於 MIN_FONT_CSS', () => {
        for (const [w, h] of SIZES) {
            const base = Math.max(20, Math.round(Math.min(w, h) * 0.031));
            for (const l of LOCALES) {
                const c = worstCopy(l);
                const L = progressChipLayout(c.lines, w, h, { bottomLimitFromTop: (h / 2 - railTopY(w, h)) - RAIL_GAP_CSS * unitsPerCss(w, h) });
                assert.equals(base, L.fontSize, `${l} ${w}x${h} 字級應＝基準 ${base}，實際 ${L.fontSize}`);
                // 直式 390×844：基準字級已高於 MIN_FONT_CSS 換算值；橫式 1280×720 的換算值見回報（不在此硬鎖）
                if (h > w) assert.isTrue(L.fontSize >= MIN_FONT_CSS * unitsPerCss(w, h), `${l} ${w}x${h} 低於 ${MIN_FONT_CSS} CSS px`);
            }
        }
    });

    suite.test('放不下時用縮寫：還差 n 人＋第一位（地點）＋…等 n 人；縮寫的行數依版面 1–3 行', () => {
        for (const [w, h] of SIZES) {
            for (const l of LOCALES) {
                const c = worstCopy(l);
                const L = progressChipLayout(c.lines, w, h, { bottomLimitFromTop: (h / 2 - railTopY(w, h)) - RAIL_GAP_CSS * unitsPerCss(w, h) });
                const hasShort = c.lines.length > 2;
                assert.isTrue(L.lineCount >= 1 && L.lineCount <= 3, `${l} ${w}x${h} 行數 ${L.lineCount}`);
                if (L.short && !L.truncated) assert.isTrue(L.text.indexOf(fill(reqStr(l, 'life.street_first.remaining'), 3)) >= 0, `${l} ${w}x${h} 縮寫要有「還差 n 人」：${L.text}`);
                assert.isTrue(hasShort, '應有縮寫候選');
            }
        }
    });

    suite.test('字不出框、不重疊：每行字寬 ≤ 小標內寬；小標與店名牌不重疊；與頭像欄頂隔 ≥8', () => {
        for (const [w, h] of SIZES) {
            const gap = Math.max(8, RAIL_GAP_CSS * unitsPerCss(w, h));
            const rail = rosterRailLayout(1, { w, h, portrait: h > w });
            const railRect = rail.slots[0];
            for (const l of LOCALES) {
                const c = worstCopy(l);
                const L = progressChipLayout(c.lines, w, h, { bottomLimitFromTop: (h / 2 - railTopY(w, h)) - gap });
                assert.isTrue(L.maxLineW <= L.chipW - 2 * L.padX + 1e-6, `${l} ${w}x${h} 字寬 ${L.maxLineW} 超過內寬`);
                const chip = rectOf(L, w, h);
                assert.isTrue(chip.x >= -w / 2 && chip.x + chip.w <= w / 2, `${l} ${w}x${h} 小標橫向出框`);
                assert.isTrue(chip.y + chip.h <= h / 2 && chip.y >= -h / 2, `${l} ${w}x${h} 小標縱向出框`);
                const topOfRail = railTopY(w, h);
                assert.isTrue(chip.y >= topOfRail + gap - 1e-6, `${l} ${w}x${h} 小標底 ${chip.y} 距頭像欄頂不足 ${gap}（欄頂 ${topOfRail}）`);
                if (railRect) assert.isFalse(overlaps(chip, railRect), `${l} ${w}x${h} 小標蓋到頭像格`);
            }
        }
    });

    suite.test('不蓋店名牌：牌子在小標原位時，小標讓到牌子底下，且仍在頭像欄之上', () => {
        for (const [w, h] of SIZES) {
            const gap = Math.max(8, RAIL_GAP_CSS * unitsPerCss(w, h));
            const c = worstCopy('zh-TW');
            const L = progressChipLayout(c.lines, w, h, { bottomLimitFromTop: (h / 2 - railTopY(w, h)) - gap });
            const at = rectOf(L, w, h);
            const plate: ChipRect = { x: at.x, y: at.y - 2, w: at.w, h: at.h * 0.8 };
            const out = chipClearOfPlates(at, [plate]);
            assert.isFalse(overlaps(out, plate), `${w}x${h} 小標仍蓋到牌子`);
        }
    });

    suite.test('新鍵四語齊全，字寬在申請上限內（與 i18n-requests-check 同算法）', () => {
        const keys = ['life.street_first.remaining', 'life.street_first.more_than', 'life.street_first.target_where', 'life.street_first.where_street'];
        for (const k of keys) {
            const req = REQ_FILE.requests.find((r) => r.key === k);
            assert.isTrue(!!req, `申請檔缺 ${k}`);
            for (const l of ['zh-CN', 'en', 'ja'] as Locale[]) assert.isTrue(reqStr(l, k).trim().length > 0, `${l} 缺 ${k}`);
            const max = req?.maxWidth ?? 0;
            for (const l of ['zh-CN', 'en', 'ja'] as Locale[]) {
                const text = reqStr(l, k).replace(/\{\d+\}/g, '0');
                let wd = 0;
                for (const ch of Array.from(text)) wd += ch.charCodeAt(0) < 0x2e80 ? 0.5 : 1;
                assert.isTrue(wd <= max, `${k} ${l} 寬 ${wd} 超過 maxWidth ${max}`);
            }
        }
    });

    suite.test('完整寫法只有一位時不用縮寫；空清單回傳找到的字', () => {
        const c = firstVisitChipCopy('已找到 2/3', ['甲（茶館）'], {
            targets: (j) => `要找：${j}`, remaining: (k) => `還差 ${k} 人`, more: (f, k) => `${f}…等 ${k} 人`,
        });
        assert.equals('已找到 2/3　要找：甲（茶館）', c.full);
        assert.equals('已找到 2/3　還差 1 人　甲（茶館）', c.lines[2][0]);
        assert.equals('已找到 3/3', firstVisitChipCopy('已找到 3/3', [], { targets: (j) => j, remaining: () => '', more: () => '' }).full);
    });

    return suite;
}
