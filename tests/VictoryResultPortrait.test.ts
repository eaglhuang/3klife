// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §2；直式 412 寬可讀性（PR 疊在 #5381）
/**
 * VictoryResultPortrait.test.ts — 直式勝利結算版面量測（純資料，不跑 cc）。
 * 以真實版面檔 result-popup-victory.portrait.json、真實樣式檔與 zh-TW 字串，
 * 在 412x892 螢幕（設計 1080 寬、fitWidth）算出每個文字框的寬高，驗證：
 *   - 字級換算後 ≥ 14px；
 *   - 文字框寬高容得下最壞情況文字（不被縮小、不超出框）；
 *   - 子框不超出父框；
 *   - 戰報＋再來一場一排、返回首頁一排，在最下方、都在畫面內；
 *   - 橫式版面檔與畫面檔橫式指向沒被動到。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';

const ROOT = join(__dirname, '..');
const readJson = (rel: string): any => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));

const portrait = readJson('assets/resources/ui-spec/layouts/result-popup-victory.portrait.json');
const landscape = readJson('assets/resources/ui-spec/layouts/result-popup-victory.json');
const screen = readJson('assets/resources/ui-spec/screens/result-popup-victory-screen.json');
const skin = readJson('assets/resources/ui-spec/skins/result-popup-default.json');
const zh = readJson('assets/resources/i18n/zh-TW.json') as Record<string, string>;

/** 真實螢幕 412x892；設計寬 1080，fitWidth 縮放 */
const SCREEN_W = 412;
const SCREEN_H = 892;
const DESIGN_W = portrait.canvas.designWidth as number;
const SCALE = SCREEN_W / DESIGN_W;
const DESIGN_H = SCREEN_H / SCALE;
/** 瀏海／手勢列保留（真機 412x892 上約 47／34 px） */
const SAFE_TOP = 47 / SCALE;
const SAFE_BOTTOM = 34 / SCALE;
const MIN_PX = 14;

interface Rect { id: string; node: any; x: number; y: number; w: number; h: number; parentW: number; parentH: number }

const num = (v: unknown, base: number): number | null => {
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && v.endsWith('%')) return (parseFloat(v) / 100) * base;
    return null;
};

/** 依版面資料遞迴算出每個有 id 節點的框（設計座標，左上為原點） */
function resolve(): Rect[] {
    const out: Rect[] = [];
    const root = portrait.root;
    const cardNode = root.children.find((c: any) => c.id === 'victoryCard');
    const cw = DESIGN_W - cardNode.widget.left - cardNode.widget.right;
    const availH = DESIGN_H - SAFE_TOP - SAFE_BOTTOM;
    const ch = availH - cardNode.widget.top - cardNode.widget.bottom;
    const walk = (node: any, x: number, y: number, w: number, h: number) => {
        const lay = node.layout;
        const pl = lay?.paddingLeft ?? 0, pr = lay?.paddingRight ?? 0, pt = lay?.paddingTop ?? 0, pb = lay?.paddingBottom ?? 0;
        const cwid = w - pl - pr, chei = h - pt - pb;
        const allKids = node.children ?? [];
        const kids = allKids.filter((c: any) => c.active !== false);
        // 預設隱藏的節點（戰報、首功、空戰利品）不佔排版，但仍量測自身尺寸
        for (const k of allKids.filter((c: any) => c.active === false)) place(k, x + pl, y + pt, num(k.width, cwid) ?? cwid, num(k.height, chei) ?? chei, cwid, chei);
        let cx = x + pl, cy = y + pt;
        const sp = lay?.spacing ?? 0;
        if (lay?.type === 'grid') {
            const cols = lay.constraintNum as number;
            kids.forEach((k: any, i: number) => {
                const col = i % cols, row = Math.floor(i / cols);
                const kx = x + pl + col * (lay.cellWidth + (lay.spacingX ?? 0));
                const ky = y + pt + row * (lay.cellHeight + (lay.spacingY ?? 0));
                const kw = num(k.width, cwid) ?? lay.cellWidth, kh = num(k.height, chei) ?? lay.cellHeight;
                place(k, kx, ky, kw, kh, cwid, chei);
            });
            return;
        }
        const sizes = kids.map((k: any) => ({
            w: num(k.width, cwid) ?? cwid,
            h: num(k.height, chei) ?? chei,
        }));
        if (lay?.type === 'vertical') {
            kids.forEach((k: any, i: number) => { place(k, cx, cy, sizes[i].w, sizes[i].h, cwid, chei); cy += sizes[i].h + sp; });
        } else if (lay?.type === 'horizontal') {
            const total = sizes.reduce((s: number, z: any) => s + z.w, 0) + sp * Math.max(0, kids.length - 1);
            if (lay.justifyContent === 'center') cx += (cwid - total) / 2;
            kids.forEach((k: any, i: number) => { place(k, cx, cy + (chei - sizes[i].h) / 2, sizes[i].w, sizes[i].h, cwid, chei); cx += sizes[i].w + sp; });
        } else {
            // 無排版：以 widget 置中近似（僅用來檢查尺寸，不用位置）
            kids.forEach((k: any, i: number) => place(k, cx, cy, sizes[i].w, sizes[i].h, cwid, chei));
        }
    };
    const place = (k: any, x: number, y: number, w: number, h: number, pw: number, ph: number) => {
        if (k.id) out.push({ id: k.id, node: k, x, y, w, h, parentW: pw, parentH: ph });
        walk(k, x, y, w, h);
    };
    const cardX = cardNode.widget.left, cardY = SAFE_TOP + cardNode.widget.top;
    out.push({ id: 'victoryCard', node: cardNode, x: cardX, y: cardY, w: cw, h: ch, parentW: DESIGN_W, parentH: DESIGN_H });
    walk(cardNode, cardX, cardY, cw, ch);
    return out;
}

/** 最壞情況文字（動態內容用真實格式、最大位數／長度） */
function sampleText(id: string, node: any): string | null {
    if (node.textKey) {
        return String(zh[node.textKey] ?? '')
            .replace('{n}', '99').replace('{exp}', '9999').replace('{need}', '9999')
            .replace('{title}', '虎威將軍').replace('{city}', '洛陽城').replace('{faction}', '曹魏')
            .replace('{delta}', '+99').replace('{from}', '98').replace('{to}', '99');
    }
    const exact: Record<string, string> = {
        heroName: '關羽張飛趙雲', nextStepLabel: '先升級武將再挑戰下一關卡吧', lootEmpty: zh['ui.result.victory.loot.empty'],
    };
    if (exact[id]) return exact[id];
    if (/^expName/.test(id)) return '司馬懿仲達';
    if (/^expGain/.test(id)) return zh['ui.result.victory.exp.gain'].replace('{exp}', '9999');
    if (/^expNote/.test(id)) return zh['ui.result.victory.exp.levelup'].replace('{from}', '98').replace('{to}', '99');
    if (/^expLv/.test(id)) return 'Lv99';
    if (/^expMvp/.test(id)) return zh['ui.result.victory.exp.mvp'];
    if (/^lootIcon/.test(id)) return '糧';
    if (/^lootName/.test(id)) return '精鋼長槍';
    if (/^lootQty/.test(id)) return 'x9999';
    if (id === 'prestigeFame') return zh['ui.result.victory.prestige.fame'].replace('{n}', '9999');
    if (id === 'prestigeRankUp') return zh['ui.result.victory.prestige.rankup'].replace('{title}', '虎威將軍');
    if (id === 'prestigeCity') return zh['ui.result.victory.prestige.city'].replace('{city}', '洛陽城');
    if (id === 'prestigeFaction') return zh['ui.result.victory.prestige.faction'].replace('{faction}', '曹魏').replace('{delta}', '+99');
    if (id === 'prestigeWorld') return zh['ui.result.victory.prestige.world'].replace('{n}', '99');
    return null;
}

function fontOf(node: any): number {
    if (typeof node.fontSize === 'number') return node.fontSize;
    return skin.slots?.[node.styleSlot]?.fontSize ?? skin[node.styleSlot]?.fontSize ?? 0;
}

function textWidth(text: string, fs: number, letterSpacing: number): number {
    let w = 0;
    for (const ch of Array.from(text)) w += (ch.codePointAt(0) ?? 0) > 255 ? fs : fs * 0.62;
    return w + letterSpacing * Math.max(0, Array.from(text).length - 1);
}

export function createVictoryResultPortraitSuite(): TestSuite {
    const suite = new TestSuite('VictoryResultPortrait');
    const rects = resolve();
    const byId = new Map(rects.map((r) => [r.id, r]));

    suite.test('畫面檔：直式指向專用版面，橫式仍是原檔', () => {
        assert.equals('result-popup-victory.portrait', screen.layoutPortrait);
        assert.equals('result-popup-victory', screen.layout);
        assert.equals('result-popup-victory.portrait', portrait.id);
        assert.equals(1920, landscape.canvas.designWidth);
    });

    suite.test('直式版面節點 id 涵蓋橫式版面全部 id（程式依 id 取節點）', () => {
        const ids = (n: any, s = new Set<string>()): Set<string> => { if (n.id) s.add(n.id); (n.children ?? []).forEach((c: any) => ids(c, s)); return s; };
        const p = ids(portrait.root);
        const missing = [...ids(landscape.root)].filter((i) => !p.has(i));
        assert.equals(0, missing.length, `直式缺節點：${missing.join(',')}`);
    });

    suite.test('單欄由上往下：標題星數 → 主將 → 經驗 → 戰利品 → 聲望 → 按鈕列', () => {
        const order = ['titleRow', 'poseColumn', 'expPanel', 'lootPanel', 'prestigePanel', 'buttonRow'];
        for (let i = 1; i < order.length; i++) {
            const a = byId.get(order[i - 1])!, b = byId.get(order[i])!;
            assert.isTrue(b.y >= a.y + a.h - 0.5, `${order[i]} 應在 ${order[i - 1]} 下方（${b.y} < ${a.y + a.h}）`);
            assert.isTrue(Math.abs(a.x - b.x) < 60 || order[i] === 'buttonRow' || order[i - 1] === 'titleRow', `${order[i]} 不是單欄`);
        }
    });

    suite.test('文字字級：412 寬下每個文字節點 ≥ 14px 等效', () => {
        let count = 0;
        for (const r of rects) {
            const n = r.node;
            if (n.type !== 'label' && !(n.type === 'button' && n.textKey)) continue;
            const fs = fontOf(n);
            assert.isTrue(fs * SCALE >= MIN_PX - 1e-9, `${r.id} 字級 ${fs} → ${(fs * SCALE).toFixed(1)}px < ${MIN_PX}px`);
            count++;
        }
        assert.isTrue(count >= 60, `文字節點數過少 ${count}`);
    });

    suite.test('文字框：最壞情況文字放得進框（寬、高皆足，不需縮字）', () => {
        let checked = 0;
        for (const r of rects) {
            const n = r.node;
            if (n.type !== 'label' && !(n.type === 'button' && n.textKey)) continue;
            const text = sampleText(r.id, n);
            if (!text) continue;
            const fs = fontOf(n);
            const ls = skin.slots?.[n.styleSlot]?.letterSpacing ?? skin[n.styleSlot]?.letterSpacing ?? 0;
            const need = textWidth(text, fs, ls);
            // 按鈕框內縮 24 設計像素當按鈕邊
            const inner = n.type === 'button' ? r.w - 24 : r.w;
            assert.isTrue(need <= inner + 0.5, `${r.id}「${text}」需寬 ${need.toFixed(0)} > 框 ${inner.toFixed(0)}`);
            assert.isTrue(fs * 1.25 <= r.h + 0.5, `${r.id} 字高 ${(fs * 1.25).toFixed(0)} > 框高 ${r.h.toFixed(0)}`);
            checked++;
        }
        assert.isTrue(checked >= 50, `量測節點數過少 ${checked}`);
    });

    suite.test('子框不超出父框（寬、高；含格狀與直列合計）', () => {
        const eps = 0.5;
        for (const r of rects) {
            if (r.id === 'victoryCard' || r.node.widget) continue;
            assert.isTrue(r.w <= r.parentW + eps, `${r.id} 寬 ${r.w.toFixed(0)} > 父內寬 ${r.parentW.toFixed(0)}`);
            assert.isTrue(r.h <= r.parentH + eps, `${r.id} 高 ${r.h.toFixed(0)} > 父內高 ${r.parentH.toFixed(0)}`);
        }
        // 直列：子項（含間距）合計不超過父框
        const walk = (node: any) => {
            const me = byId.get(node.id);
            const lay = node.layout;
            const kids = (node.children ?? []).filter((c: any) => c.id && byId.has(c.id) && !c.widget && c.active !== false);
            if (me && lay && kids.length > 0) {
                const rs = kids.map((k: any) => byId.get(k.id)!);
                const sp = lay.spacing ?? 0;
                if (lay.type === 'vertical') {
                    const total = rs.reduce((s: number, k: Rect) => s + k.h, 0) + sp * (rs.length - 1);
                    const inner = me.h - (lay.paddingTop ?? 0) - (lay.paddingBottom ?? 0);
                    assert.isTrue(total <= inner + 1, `${node.id} 直列合計 ${total.toFixed(0)} > 內高 ${inner.toFixed(0)}`);
                } else if (lay.type === 'horizontal') {
                    const total = rs.reduce((s: number, k: Rect) => s + k.w, 0) + sp * (rs.length - 1);
                    const inner = me.w - (lay.paddingLeft ?? 0) - (lay.paddingRight ?? 0);
                    assert.isTrue(total <= inner + 1, `${node.id} 橫列合計 ${total.toFixed(0)} > 內寬 ${inner.toFixed(0)}`);
                } else if (lay.type === 'grid') {
                    const rows = Math.ceil(kids.length / lay.constraintNum);
                    const h = rows * lay.cellHeight + (rows - 1) * (lay.spacingY ?? 0);
                    const w = lay.constraintNum * lay.cellWidth + (lay.constraintNum - 1) * (lay.spacingX ?? 0);
                    assert.isTrue(h <= me.h - (lay.paddingTop ?? 0) - (lay.paddingBottom ?? 0) + 1, `${node.id} 格高 ${h} 超出 ${me.h.toFixed(0)}`);
                    assert.isTrue(w <= me.w - (lay.paddingLeft ?? 0) - (lay.paddingRight ?? 0) + 1, `${node.id} 格寬 ${w} 超出 ${me.w.toFixed(0)}`);
                    for (const k of rs) assert.isTrue(k.w <= lay.cellWidth + 0.5 && k.h <= lay.cellHeight + 0.5, `${k.id} 超出格子`);
                }
            }
            for (const c of node.children ?? []) walk(c);
        };
        walk(portrait.root.children.find((c: any) => c.id === 'victoryCard'));
    });

    suite.test('按鈕：戰報在上排、再來一場與返回首頁在下排同寬並排，都在 412x892 畫面內', () => {
        const home = byId.get('btnHome')!, again = byId.get('btnAgain')!, main = byId.get('mainRow')!;
        const report = byId.get('btnReportToggle')!;
        assert.isTrue(report.y + report.h <= again.y, '戰報在上排，不可重疊');
        assert.isTrue(Math.abs(again.y - home.y) < 0.5 && Math.abs(again.w - home.w) < 0.5, '再來一場與返回首頁同排同寬');
        assert.isTrue(again.y >= main.y + main.h && home.y >= main.y + main.h, '按鈕應在主內容下方');
        for (const b of [home, again]) {
            assert.isTrue(b.x >= 0 && b.x + b.w <= DESIGN_W, `${b.id} 橫向超出畫面`);
            assert.isTrue(b.y >= 0 && b.y + b.h <= DESIGN_H, `${b.id} 縱向超出畫面`);
            // 按鈕夠大：實際高 ≥ 44px、寬 ≥ 120px
            assert.isTrue(b.h * SCALE >= 44, `${b.id} 實際高 ${(b.h * SCALE).toFixed(0)}px 太小`);
            assert.isTrue(b.w * SCALE >= 120, `${b.id} 實際寬 ${(b.w * SCALE).toFixed(0)}px 太小`);
        }
        assert.isTrue(again.x + again.w <= home.x, '並排兩顆不可重疊');
        assert.isTrue(home.y + home.h <= DESIGN_H - SAFE_BOTTOM + 0.5, '按鈕應在手勢列上方');
    });

    return suite;
}
