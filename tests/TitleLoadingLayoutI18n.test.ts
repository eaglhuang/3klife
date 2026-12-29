// 守門（PROG-r60）：標題畫面與命鏡載入畫面的可見中文必須走 textKey；每個 textKey 四語都要有值（主檔或申請檔）。
// 載入進度文字改走 i18n：字典沒載（或查不到）時退回繁中原文，不露出鍵名。
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { resolveLocalizedStringOr } from '../assets/scripts/core/systems/LocaleFallback';
import { sceneLoadingProgressText } from '../assets/scripts/ui/core/UIBloodlineMirrorLoading';

type LayoutNode = { name?: string; text?: string; textKey?: string; children?: LayoutNode[] };
type Dict = Record<string, string>;

const ROOT = join(__dirname, '..');
const LAYOUT_DIR = join(ROOT, 'assets/resources/ui-spec/layouts');
const I18N_DIR = join(ROOT, 'assets/resources/i18n');
const REQUEST_DIR = join(ROOT, 'i18n-requests');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const CJK = /[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/;

/** 標題畫面的三個「傳／告／設／籍」印章單字：版面裡的美術字，不是文案，不進字典。 */
const SEAL_GLYPH_NODES = new Set(['TitleScreen_span_4', 'TitleScreen_span_9', 'TitleScreen_span_10', 'TitleScreen_span_11']);

const TITLE_LAYOUTS = ['title-screen.json', 'title-screen.layout.json'];
const LOADING_LAYOUTS = ['bloodline-mirror-loading-main.json', 'bloodline-mirror-loading-main.portrait.json'];

const walk = (n: LayoutNode, out: LayoutNode[] = []): LayoutNode[] => {
    out.push(n);
    for (const c of n.children ?? []) walk(c, out);
    return out;
};
const loadLayout = (file: string): LayoutNode => JSON.parse(readFileSync(join(LAYOUT_DIR, file), 'utf8')).root;

/** 可見中文節點（有 text 且含 CJK），排除印章單字 */
const visibleCjkNodes = (file: string): LayoutNode[] =>
    walk(loadLayout(file)).filter(n => typeof n.text === 'string' && CJK.test(n.text) && !SEAL_GLYPH_NODES.has(n.name ?? ''));

const loadMain = (): Record<string, Dict> =>
    Object.fromEntries(LOCALES.map(l => [l, JSON.parse(readFileSync(join(I18N_DIR, `${l}.json`), 'utf8')) as Dict]));

/** 申請檔：zh-TW 來自 requests[].zhTW，其他語系來自 *.translations.json */
const loadRequests = (): { zhTW: Dict; translations: Record<string, Dict> } => {
    const zhTW: Dict = {};
    const translations: Record<string, Dict> = {};
    for (const f of readdirSync(REQUEST_DIR).sort()) {
        if (!f.endsWith('.json') || f.startsWith('_')) continue;
        const j = JSON.parse(readFileSync(join(REQUEST_DIR, f), 'utf8'));
        if (f.endsWith('.translations.json')) {
            for (const l of LOCALES) {
                translations[l] = { ...(translations[l] ?? {}), ...(j.translations?.[l] ?? {}) };
            }
        } else if (Array.isArray(j.requests)) {
            for (const r of j.requests) if (typeof r?.key === 'string' && typeof r.zhTW === 'string') zhTW[r.key] = r.zhTW;
        }
    }
    return { zhTW, translations };
};

/** 翻譯函式：與 I18nSystem.tr 同樣的回退（目標語系 → zh-TW → zh-CN → 原文），字典用傳入的表 */
const makeTr = (locale: string, tables: Record<string, Dict>) =>
    (key: string, zhTW: string, ...args: (string | number)[]): string => {
        const s = resolveLocalizedStringOr(key, locale, l => tables[l], zhTW);
        return s.replace(/\{(\d+)\}/g, (m, i: string) => String(args[Number(i)] ?? m));
    };

export function createTitleLoadingLayoutI18nSuite(): TestSuite {
    const suite = new TestSuite('標題與載入版面 textKey 覆蓋、四語有值、載入進度不露鍵名 PROG-r60');

    for (const file of [...TITLE_LAYOUTS, ...LOADING_LAYOUTS]) {
        suite.test(`${file}：可見中文 text 都有 textKey`, () => {
            const missing = visibleCjkNodes(file).filter(n => !n.textKey).map(n => `${n.name}「${n.text}」`);
            assert.equals('', missing.join('、'));
        });
    }

    suite.test('版面用到的 textKey 四語都有值（主檔或申請檔）', () => {
        const main = loadMain();
        const req = loadRequests();
        const gaps: string[] = [];
        for (const file of [...TITLE_LAYOUTS, ...LOADING_LAYOUTS]) {
            for (const n of walk(loadLayout(file))) {
                if (!n.textKey) continue;
                for (const l of LOCALES) {
                    const hasMain = !!main[l][n.textKey];
                    const hasReq = l === 'zh-TW' ? !!req.zhTW[n.textKey] : !!req.translations[l]?.[n.textKey];
                    if (!hasMain && !hasReq) gaps.push(`${file}:${n.textKey}@${l}`);
                }
            }
        }
        assert.equals('', gaps.join('、'));
    });

    suite.test('載入進度：字典沒載時退回繁中原文，不露鍵名', () => {
        const empty = makeTr('en', {});
        const text = sceneLoadingProgressText(0, 0, empty);
        const pct = sceneLoadingProgressText(1, 2, empty);
        assert.equals('載入中…', text);
        assert.equals('載入中 50%', pct);
        assert.isFalse(/ui\.|loading\./.test(text + pct), '不應露出鍵名');
    });

    suite.test('載入進度：不傳翻譯函式時仍是繁中（舊行為）', () => {
        assert.equals('載入中 25%', sceneLoadingProgressText(1, 4));
        assert.equals('載入中…', sceneLoadingProgressText(0, 0));
    });

    suite.test('載入進度：字典有譯文時走字典（英文）', () => {
        const main = loadMain();
        const tr = makeTr('en', { en: main.en, 'zh-TW': main['zh-TW'] });
        assert.equals(main.en['ui.mingjing.loading.progress'].replace('{0}', '50'), sceneLoadingProgressText(1, 2, tr));
        assert.equals(main.en['ui.loading'], sceneLoadingProgressText(0, 0, tr));
    });

    return suite;
}
