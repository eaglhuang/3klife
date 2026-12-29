/**
 * DiplomacyAllianceSubFit.test.ts — 外交結盟鈕（BtnPickAlliance）副字要放進按鈕內寬。
 * 直屏 720×1280、橫屏 1280×720；zh-TW／zh-CN／en／ja。
 * 斷言：副字估寬（UxDraw.uxTextWidth × 字級）≤ 按鈕內寬（uxButtonInnerW）；
 * 若副字已改為換行（subWrap），則改為斷言標籤＋副字行高 ≤ 按鈕高。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { diplomacyBoard } from '../assets/scripts/ui/coreux/DiplomacyLayout';
import { createRivalWorld, nationDef } from '../assets/scripts/core/systems/RivalNations';
import { uxTextWidth, uxButtonInnerW, uxLineCount, UX_LINE, type UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { rivalText } from '../assets/scripts/ui/coreux/RivalText';
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';

const ROOT = path.join(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const DIRS = [{ name: '直屏', w: 720, h: 1280 }, { name: '橫屏', w: 1280, h: 720 }] as const;

type Table = Record<string, string>;
const table = (lang: string): Table => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', `${lang}.json`), 'utf8'));
const fill = (s: string, args: unknown[]): string => s.replace(/\{(\d+)\}/g, (m, i: string) => (args[Number(i)] !== undefined ? String(args[Number(i)]) : m));
const lookupOf = (tb: Table) => (key: string, ...args: string[]): string => {
    const v = tb[key];
    return typeof v === 'string' ? fill(v, args) : key;
};

/** 結盟鈕副字會依狀態換成：未擋時「對方可能不答應」，被擋時是 blockText（如「再等 N 季才能問」）。逐一量。 */
type Nation = ReturnType<typeof createRivalWorld>['nations'][number];
const STATES: Array<[string, Partial<Nation> & { wait?: number; refusesAlliance?: boolean }]> = [
    ['open', { relation: 100 }],
    ['relation', { relation: 0 }],
    ['war', { relation: 100, atWar: true }],
    ['allied', { relation: 100, allied: true }],
    ['refuses', { relation: 100, refusesAlliance: true }],
    ['fallen', { relation: 100, fallen: true }],
    ['wait', { relation: 100, proposalBlockedUntil: 5 }],
];

/** 量一次 BtnPickAlliance 的副字：單行估寬、內寬、字級；換行時的行數與按鈕高 */
function measureAllianceSub(w: number, h: number, lang: string, over: Partial<Nation>): { sub: string; subW: number; inner: number; subSize: number; wrap: boolean; need: number; btnH: number } {
    const tb = table(lang);
    const t = rivalText(lookupOf(tb));
    const nations = createRivalWorld().nations.map((n, i) => (i === 0 ? { ...n, ...over } : n));
    const leader = (id: string) => ({ id, name: nationDef(id)?.name ?? id });
    setV66Switch('cityTribute', true);
    try {
        const b = diplomacyBoard(w, h, { nations, leader, selected: nations[0].id, scroll: 0, gold: 3000, season: 3, wanted: 'alliance', note: '', intel: tb['ui.rival.ux.intel'] ?? '打聽消息' }, t);
        const btn = b.items.find((i: UxItem): i is Extract<UxItem, { k: 'button' }> => i.k === 'button' && i.name === 'BtnPickAlliance');
        if (!btn || btn.k !== 'button') throw new Error('找不到 BtnPickAlliance');
        const sub = btn.sub ?? '';
        const subSize = btn.subSize ?? (b.frame.portrait ? 13 : 29);
        const inner = uxButtonInnerW(btn.w, b.frame.portrait);
        const labelSize = btn.size ?? (b.frame.portrait ? 13 : 29);
        // 換行版：標籤一行（字級×1.25）加副字全部行高；單行版：只看寬
        const need = (btn as { subWrap?: boolean }).subWrap ? labelSize * 1.25 + uxLineCount(sub, subSize, inner) * subSize * UX_LINE : 0;
        return {
            sub, subW: uxTextWidth(sub, subSize), inner, subSize,
            wrap: !!(btn as { subWrap?: boolean }).subWrap, need, btnH: btn.h,
        };
    } finally {
        setV66Switch('cityTribute', null);
    }
}

export function createDiplomacyAllianceSubFitSuite(): TestSuite {
    const suite = new TestSuite('DiplomacyAllianceSubFit (結盟鈕副字放得進內寬)');
    for (const dir of DIRS) for (const lang of LANGS) for (const [st, over] of STATES) {
        suite.test(`[A-sub] 外交結盟副字 ${dir.name}×${lang}×${st}`, () => {
            const r = measureAllianceSub(dir.w, dir.h, lang, over);
            // 單行：副字估寬必須 ≤ 內寬；換行：標籤＋全部副字行高必須 ≤ 按鈕高
            if (!r.wrap) {
                const msg = `${dir.name}×${lang}×${st}：副字「${r.sub}」估寬 ${r.subW.toFixed(1)} > 內寬 ${r.inner.toFixed(1)}（字級 ${r.subSize}）`;
                assert.equals(true, r.subW <= r.inner + 0.5, msg);
            } else {
                const msg = `${dir.name}×${lang}×${st}：副字「${r.sub}」換行後需高 ${r.need.toFixed(1)} > 按鈕高 ${r.btnH.toFixed(1)}`;
                assert.equals(true, r.need <= r.btnH + 0.5, msg);
            }
        });
    }
    return suite;
}
