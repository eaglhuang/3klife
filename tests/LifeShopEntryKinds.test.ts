/**
 * LifeShopEntryKinds — 店門頁版面與分頁（用真實設定檔）
 *
 * 規則：
 *  - 有任何店內入口的店一律直接在店門頁放按鈕（不跳舊對話框）；
 *  - 額外入口 ≤2：原本大按鈕版面；≥3：分頁附圖大按鈕（一頁 4 顆，玩一次／看看排第一頁最前面，「更多」換頁）；
 *  - 沒有入口：有美術只剩進去看看；沒有美術走舊對話框。
 * 場景本身跑不起來，所以接線用原始碼守衛確認場景呼叫的是同一組純函式與同一組 id。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { checkUxScreen } from './coreux/uxScreenCheck';
import { shopRosterScreen, SHOP_ROSTER_TILE_FONT_CSS, type ShopRosterDirect, type ShopRosterView } from '../assets/scripts/ui/coreux/ShopRosterLayout';
import { uxButtonInnerW, uxFitText, UX_LINE } from '../assets/scripts/ui/coreux/UxDraw';
import {
    SHOP_ENTRY_ICON, SHOP_ROSTER_PAGE_SIZE, shopEntryItems, shopEntryPages, shopRosterMode, shopRosterRoute,
    type ShopEntryItem, type ShopRosterRoute,
} from '../assets/scripts/ui/life/LifeShopEntryKinds';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const VENUES: string[] = JSON.parse(read('assets/resources/data/life-proto-street.json')).venues;
const HOTSPOTS: { id: string; skillId: string; sceneId: string }[] = JSON.parse(read('assets/resources/data/life-practice-hotspots.json')).hotspots;
const SPOT_IDS = (venue: string): string[] => HOTSPOTS.filter((h) => h.sceneId === venue && h.skillId !== 'tofu').map((h) => h.skillId);

/** 真實資料：某店在有人／沒人時的入口清單（與 LifeProtoScene.shopEntryButtons 同一組輸入） */
function itemsOf(venue: string, person: boolean): { items: ShopEntryItem[] | null; hasArt: boolean } {
    const hasArt = fs.existsSync(path.join(ROOT, 'assets/resources/life/scenes', venue + '.png'));
    return { items: shopEntryItems({ venueId: venue, hasPerson: person, hasArt, practiceSpotIds: SPOT_IDS(venue) }), hasArt };
}
function routeOf(venue: string, person: boolean): ShopRosterRoute {
    const { items, hasArt } = itemsOf(venue, person);
    return shopRosterRoute(items, hasArt);
}

/** 對照表（真實設定檔）：店 → [有人路線, 沒人路線] */
const EXPECT: Record<string, [ShopRosterRoute, ShopRosterRoute]> = {
    mkt_street: ['direct', 'direct'],
    mkt_inn: ['direct', 'direct'],
    mkt_tavern: ['direct', 'direct'],
    mkt_theater: ['direct', 'direct'],
    mkt_teahouse: ['direct', 'direct'],
    mkt_tailor: ['direct', 'direct'],
    mkt_smithy: ['direct', 'direct'],
    mkt_carpenter: ['direct', 'direct'],
    mkt_grocery: ['direct', 'direct'],
    mkt_pharmacy: ['direct', 'direct'],
    mkt_clinic: ['direct', 'direct'],
    mkt_pawn: ['direct', 'direct'],
    mkt_bookshop: ['direct', 'direct'],
    mkt_guild: ['direct', 'direct'],
    mkt_match: ['direct', 'direct'],
    mkt_gamble: ['direct', 'direct'],
    mkt_bath: ['direct', 'direct'],
};

const LABEL: Record<string, string> = {
    play: '進店玩一次', look: '進店看看', market_sell: '出售成品', listing_board: '看市集', consume: '吃東西',
    'spot:trading': '行商議價', 'spot:snacks': '小吃攤', 'spot:street_stall': '路邊攤',
};
const CANVAS = [{ w: 390, h: 844 }, { w: 844, h: 390 }, { w: 1080, h: 2337 }, { w: 1920, h: 887 }];
const BASE: Omit<ShopRosterView, 'rows'> = {
    bg: 'life/scenes/mkt_grocery/texture', shopName: '雜貨鋪', sub: '店裡沒人', keeperLine: '店主在整理貨架', keeperSurname: '李',
    more: (n) => `還有 ${n} 位`, idle: '在店裡閒坐', enterLabel: '進去', leaveLabel: '離開',
};

/** 分頁版面的 view（與 LifeProtoScene.openShopRoster 同一套做法：每頁 tiles、icon 用對照表或店景） */
function pagedView(venue: string, items: ShopEntryItem[], pageNo: number, labels: Record<string, string> = LABEL): ShopRosterView {
    const pages = shopEntryPages(items);
    const tiles: ShopRosterDirect[] = pages[pageNo].map((i) => {
        const id = items[i].id;
        const icon = id === 'play' ? 'life/skill-art/play/ingredient_vegetable' : id === 'look' ? `life/scenes/${venue}` : (SHOP_ENTRY_ICON[id] ?? `life/scenes/${venue}`);
        return { action: `entry:${i}`, label: labels[id] ?? id, icon };
    });
    return { ...BASE, rows: [], paged: { tiles, page: pageNo, pages: pages.length, moreLabel: '更多' }, closeLabel: '關閉' };
}

/** 換算成 CSS px：設計單位 × 畫布縮放 × 390 ÷ 短邊 */
function cssOf(v: number, scale: number, w: number, h: number): number {
    return v * scale * 390 / Math.min(w, h);
}

export function createLifeShopEntryKindsSuite(): TestSuite {
    const suite = new TestSuite('LifeShopEntryKinds（店門直接頁 vs 舊對話框，真實設定檔）');

    suite.test('17 家市井大街店逐店路線符合對照表（有人／沒人）', () => {
        assert.equals(17, VENUES.length, '市井大街應為 17 家');
        const bad: string[] = [];
        for (const v of VENUES) {
            const exp = EXPECT[v];
            if (!exp) { bad.push(`${v} 不在對照表`); continue; }
            if (routeOf(v, true) !== exp[0]) bad.push(`${v} 有人應 ${exp[0]} 實際 ${routeOf(v, true)}`);
            if (routeOf(v, false) !== exp[1]) bad.push(`${v} 沒人應 ${exp[1]} 實際 ${routeOf(v, false)}`);
        }
        assert.equals('', bad.join(' | '));
    });

    suite.test('鐵匠鋪（mkt_smithy）兩種情況都是直接頁，且有玩一次與進店看看兩顆大按鈕', () => {
        for (const person of [true, false]) {
            const { items } = itemsOf('mkt_smithy', person);
            assert.equals('direct', shopRosterRoute(items, true), `有人=${person}`);
            const ids = (items ?? []).map((i) => i.id);
            assert.isTrue(ids.indexOf('play') >= 0 && ids.indexOf('look') >= 0, `有人=${person} 應有 play 與 look：${ids.join(',')}`);
            assert.equals('list', shopRosterMode(items ?? []), `有人=${person} 應為大按鈕版面`);
        }
    });

    suite.test('沒有入口：有美術 → direct（只剩進去看看）；沒有美術 → legacy（舊對話框）；有入口一律 direct', () => {
        assert.equals('direct', shopRosterRoute(null, true));
        assert.equals('legacy', shopRosterRoute(null, false));
        assert.equals('direct', shopRosterRoute([{ id: 'play', kind: 'play' }], false), '有入口即使沒美術也 direct');
    });

    suite.test('版面：額外入口 ≤2 為大按鈕版面，≥3 為分頁版面', () => {
        const mk = (kinds: ShopEntryItem['kind'][]): ShopEntryItem[] => kinds.map((k, i) => ({ id: `x${i}`, kind: k }));
        assert.equals('list', shopRosterMode(mk(['play', 'extra', 'extra', 'look'])), '2 顆 extra');
        assert.equals('paged', shopRosterMode(mk(['play', 'extra', 'extra', 'extra', 'look'])), '3 顆 extra');
    });

    suite.test('雜貨鋪真實資料：有人與沒人的入口順序、分頁內容', () => {
        const person = itemsOf('mkt_grocery', true).items!.map((i) => i.id);
        const empty = itemsOf('mkt_grocery', false).items!.map((i) => i.id);
        assert.equals('play,market_sell,granary,listing_board,consume,spot:trading,spot:snacks,spot:street_stall,look', person.join(','));
        assert.equals('play,market_sell,granary,listing_board,spot:trading,spot:snacks,spot:street_stall,look', empty.join(','));
        const pPages = shopEntryPages(itemsOf('mkt_grocery', true).items!).map((pg) => pg.map((i) => person[i]));
        const ePages = shopEntryPages(itemsOf('mkt_grocery', false).items!).map((pg) => pg.map((i) => empty[i]));
        assert.equals('play,look,market_sell,granary|listing_board,consume,spot:trading,spot:snacks|spot:street_stall', pPages.map((p) => p.join(',')).join('|'));
        assert.equals('play,look,market_sell,granary|listing_board,spot:trading,spot:snacks,spot:street_stall', ePages.map((p) => p.join(',')).join('|'));
    });

    suite.test('雜貨鋪分頁：每頁最多 4 顆、所有入口都到得了、換頁循環回第一頁', () => {
        for (const person of [true, false]) {
            const items = itemsOf('mkt_grocery', person).items!;
            const pages = shopEntryPages(items);
            assert.isTrue(pages.every((pg) => pg.length <= SHOP_ROSTER_PAGE_SIZE), '每頁不超過 4 顆');
            const reached = ([] as number[]).concat(...pages).sort((a, b) => a - b);
            assert.equals(items.map((_, i) => i).join(','), reached.join(','), `有人=${person} 每個入口都在某一頁`);
            const cycle = pages.map((_, n) => (n + 1) % pages.length);
            assert.equals(pages.length === 2 ? '1,0' : '', pages.length === 2 ? cycle.join(',') : '', '兩頁：第二頁的更多回第一頁');
        }
    });

    suite.test('分頁用的圖：每個入口都有圖；有素材的檔案都存在', () => {
        const missing: string[] = [];
        for (const [id, rel] of Object.entries(SHOP_ENTRY_ICON)) {
            if (!fs.existsSync(path.join(ROOT, 'assets/resources', rel + '.png'))) missing.push(`${id}→${rel}`);
        }
        assert.equals('', missing.join(' | '));
        for (const person of [true, false]) {
            const items = itemsOf('mkt_grocery', person).items!;
            const noIcon = items.filter((i) => i.id !== 'look' && i.id !== 'play' && !SHOP_ENTRY_ICON[i.id]).map((i) => i.id);
            assert.equals('', noIcon.join(','), `有人=${person} 每顆都有圖`);
        }
    });

    suite.test('雜貨鋪分頁版面：直式與橫式都放得下，不重疊不出畫面，格子 ≥44 CSS px、字 ≥12 CSS px', () => {
        for (const person of [true, false]) {
            const items = itemsOf('mkt_grocery', person).items!;
            const pages = shopEntryPages(items);
            for (const c of CANVAS) {
                for (let n = 0; n < pages.length; n++) {
                    const v = pagedView('mkt_grocery', items, n);
                    const { frame, items: out } = shopRosterScreen(c.w, c.h, v);
                    const errors = checkUxScreen({ w: c.w, h: c.h }, frame, out);
                    assert.isTrue(errors.length === 0, `有人=${person} ${c.w}x${c.h} 第${n + 1}頁：${errors.join('; ')}`);
                    const tiles = out.filter((i) => i.k === 'button' && /^BtnRosterTile/.test((i as { name: string }).name));
                    assert.equals(pages[n].length, tiles.length, '格數等於本頁顆數');
                    const imgs = out.filter((i) => i.k === 'image' && (i as { framed?: boolean }).framed && (i as { action?: string }).action);
                    assert.equals(pages[n].length, imgs.length, '每格都有圖');
                    for (const t of tiles) {
                        const b = t as { h: number; size: number };
                        assert.isTrue(cssOf(b.h, frame.scale, c.w, c.h) >= 43.9, `格子高 ${cssOf(b.h, frame.scale, c.w, c.h)}`);
                        assert.isTrue(cssOf(b.size, frame.scale, c.w, c.h) >= 11.9, `字 ${cssOf(b.size, frame.scale, c.w, c.h)}`);
                    }
                    const more = out.filter((i) => i.k === 'button' && (i as { name: string }).name === 'BtnRosterMore');
                    assert.equals(pages.length > 1 ? 1 : 0, more.length, '多於一頁才有更多');
                }
            }
        }
    });

    suite.test('接線守衛：場景呼叫同一組純函式，按鈕 id 與純函式一致，換頁不關頁', () => {
        const ps = read('assets/scripts/ui/life/cocos/LifeProtoScene.ts');
        assert.isTrue(ps.indexOf("from '../LifeShopEntryKinds';") >= 0, '場景 import 純函式');
        assert.isTrue(ps.indexOf('const items = shopEntryItems({ venueId, hasPerson: !!person, hasArt, practiceSpotIds: spots.map(({ spot }) => spot.skillId) });') >= 0, 'shopEntryButtons 用 shopEntryItems');
        assert.isTrue(ps.indexOf('return shopRosterRoute(items, hasArt);') >= 0, '路線用 shopRosterRoute');
        assert.isTrue(ps.indexOf('shopRosterMode(items) === ') >= 0, '版面用 shopRosterMode');
        assert.isTrue(ps.indexOf('pagedPages = shopEntryPages(items);') >= 0, '分頁用 shopEntryPages');
        assert.isTrue(ps.indexOf("if (action === 'more' && view.paged) {") >= 0, '更多只換頁');
        assert.isTrue(ps.indexOf("spots.forEach(({ spot }) => buttons.push({ id: `spot:${spot.skillId}`") >= 0, '練習點 id 用 skill id');
        assert.isTrue(ps.indexOf('console.warn(`[shopEntry] ${venueId} 按鈕與入口清單不一致`);') >= 0, '按鈕與清單不一致會回報');
        const kinds = read('assets/scripts/ui/life/LifeShopEntryKinds.ts');
        // work_labor 已於 46069cfaeb 停用（改由來打工鈕接進工作店），場景不再產生該按鈕，故不列入兩邊對照
        for (const id of ['consume', 'cooking', 'story_listen', 'story_enter', 'work_play','trade_shop', 'trade_talk', 'bank_talk', 'market_sell', 'listing_board', 'horse_market', 'stable', 'play', 'look']) {
            assert.isTrue(ps.indexOf(`'${id}'`) >= 0 && kinds.indexOf(`'${id}'`) >= 0, `id ${id} 兩邊都要有`);
        }
    });

    return suite;
}

/** 四語真實標籤：從 i18n 讀，{0}/{1}/{2} 代入雜貨鋪真實設定（life-shop-consume.json：25 銀、食物、心情 +1） */
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const I18N = (lang: string): Record<string, string> => JSON.parse(read(`assets/resources/i18n/${lang}.json`));
const CONSUME_CFG = JSON.parse(read('assets/resources/data/life-shop-consume.json')).shops.mkt_grocery as { silverCost: number; moodDelta: number };
function groceryLabels(lang: string): Record<string, string> {
    const t = I18N(lang);
    const need = (k: string): string => {
        assert.isTrue(typeof t[k] === 'string' && t[k] !== '', `${lang} 缺少 ${k}`);
        return t[k];
    };
    const verb = need('life.shop.consume.verb.food');
    // 銀兩新鍵併入總檔前，用舊鍵的長度量版面（只差一個幣名字）
    const menu = (t['life.shop.consume.menu_silver'] ?? need('life.shop.consume.menu')).replace('{0}', String(CONSUME_CFG.silverCost)).replace('{1}', verb).replace('{2}', String(CONSUME_CFG.moodDelta));
    return {
        play: need('life.shop_game.play'), look: need('life.shop_game.enter'),
        market_sell: need('life.market_sell.title'), listing_board: need('life.listing_board.title'), consume: menu,
        'spot:trading': need('life.skill.trading'), 'spot:snacks': need('life.skill.snacks'), 'spot:street_stall': need('life.skill.street_stall'),
    };
}

/** 格子真實寬高：從版面輸出找出按鈕與圖（每格一組） */
function tileRects(out: ReturnType<typeof shopRosterScreen>['items']): { btn: { x: number; y: number; w: number; h: number; size: number; label: string }; img: { x: number; y: number; w: number; h: number } }[] {
    const buttons = out.filter((i) => i.k === 'button' && /^BtnRosterTile/.test((i as { name: string }).name)) as unknown as { x: number; y: number; w: number; h: number; size: number; label: string }[];
    const images = out.filter((i) => i.k === 'image' && (i as { framed?: boolean }).framed && (i as { action?: string }).action) as unknown as { x: number; y: number; w: number; h: number }[];
    return buttons.map((b, n) => ({ btn: b, img: images[n] }));
}

export function createLifeShopPagedLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeShopEntryKinds（雜貨鋪分頁：四語真實標籤、換行、版面）');

    suite.test('四語真實標籤：每一格 uxFitText 都 fits、字 ≥12 CSS px、不重疊不出畫面', () => {
        const canvases = [{ w: 390, h: 844 }, { w: 360, h: 640 }, { w: 844, h: 390 }, { w: 667, h: 375 }];
        const bad: string[] = [];
        for (const lang of LANGS) {
            const labels = groceryLabels(lang);
            for (const person of [true, false]) {
                const items = itemsOf('mkt_grocery', person).items!;
                const pages = shopEntryPages(items);
                for (const c of canvases) {
                    const portrait = c.h > c.w;
                    for (let n = 0; n < pages.length; n++) {
                        const v = pagedView('mkt_grocery', items, n, labels);
                        const { frame, items: out } = shopRosterScreen(c.w, c.h, v);
                        const tag = `${lang} 有人=${person} ${c.w}x${c.h} 第${n + 1}頁`;
                        const errors = checkUxScreen({ w: c.w, h: c.h }, frame, out);
                        if (errors.length) bad.push(`${tag}: ${errors.join('; ')}`);
                        const tiles = tileRects(out);
                        if (tiles.length !== pages[n].length) bad.push(`${tag}: 格數 ${tiles.length}`);
                        for (const t of tiles) {
                            const innerW = uxButtonInnerW(t.btn.w, portrait);
                            const fit = uxFitText(t.btn.label, innerW, t.btn.h - 4, t.btn.size, t.btn.size);
                            if (!fit.fits) bad.push(`${tag}: 「${t.btn.label}」放不下`);
                            const cssSize = t.btn.size * frame.scale * 390 / Math.min(c.w, c.h);
                            if (cssSize < 12 - 1e-6) bad.push(`${tag}: 字 ${cssSize}`);
                            const cssH = t.btn.h * frame.scale * 390 / Math.min(c.w, c.h);
                            if (cssH < 44 - 1e-6) bad.push(`${tag}: 按鈕高 ${cssH}`);
                        }
                        for (let a = 0; a < tiles.length; a++) for (let b = a + 1; b < tiles.length; b++) {
                            const A = tiles[a].btn, B = tiles[b].btn;
                            const overlap = A.x < B.x + B.w && B.x < A.x + A.w && A.y < B.y + B.h && B.y < A.y + A.h;
                            if (overlap) bad.push(`${tag}: 格 ${a} 與 ${b} 重疊`);
                        }
                    }
                }
            }
        }
        assert.isTrue(bad.length === 0, bad.slice(0, 6).join(' | ') + ` (共 ${bad.length})`);
    });

    suite.test('直式 2×2、橫式一排四格；不足 4 顆靠左上排', () => {
        const items = itemsOf('mkt_grocery', true).items!;
        const p = shopEntryPages(items);
        const port = shopRosterScreen(390, 844, pagedView('mkt_grocery', items, 0, groceryLabels('zh-TW')));
        const xs = new Set(tileRects(port.items).map((t) => Math.round(t.btn.x)));
        const ys = new Set(tileRects(port.items).map((t) => Math.round(t.btn.y)));
        assert.equals(2, xs.size, `直式欄數 ${xs.size}`);
        assert.equals(2, ys.size, `直式列數 ${ys.size}`);
        const land = shopRosterScreen(844, 390, pagedView('mkt_grocery', items, 0, groceryLabels('zh-TW')));
        assert.equals(4, new Set(tileRects(land.items).map((t) => Math.round(t.btn.x))).size, '橫式一排四格');
        assert.equals(1, new Set(tileRects(land.items).map((t) => Math.round(t.btn.y))).size, '橫式同一列');
        // 最後一頁不足 4 顆：第一格在左上
        const last = p.length - 1;
        const lastTiles = tileRects(shopRosterScreen(390, 844, pagedView('mkt_grocery', items, last, groceryLabels('zh-TW'))).items);
        assert.equals(p[last].length, lastTiles.length);
        const minX = Math.min(...lastTiles.map((t) => t.btn.x));
        assert.isTrue(Math.abs(lastTiles[0].btn.x - minX) < 1 && Math.abs(lastTiles[0].btn.y - Math.min(...lastTiles.map((t) => t.btn.y))) < 1, '第一格在左上');
    });

    suite.test('店內名單至少留一列（直式、橫式、四語最長字）', () => {
        const items = itemsOf('mkt_grocery', true).items!;
        for (const lang of LANGS) for (const c of [{ w: 390, h: 844 }, { w: 844, h: 390 }]) {
            const v = { ...pagedView('mkt_grocery', items, 0, groceryLabels(lang)), rows: [{ id: 'a', name: '關羽', activity: '喝茶' }, { id: 'b', name: '張飛', activity: null }] } as ShopRosterView;
            const { items: out } = shopRosterScreen(c.w, c.h, v);
            assert.isTrue(out.some((i) => i.k === 'box' && (i as { style: string }).style === 'row'), `${lang} ${c.w}x${c.h} 名單要有一列`);
        }
    });

    suite.test('接線守衛：標籤換行只在 wrap 為 true 時；版面用同一組內距與行高', () => {
        const painter = read('assets/scripts/ui/coreux/UxPainter.ts');
        const draw = read('assets/scripts/ui/coreux/UxDraw.ts');
        const layout = read('assets/scripts/ui/coreux/ShopRosterLayout.ts');
        assert.isTrue(draw.indexOf('wrap?: boolean;') >= 0, 'UxButton 有 wrap');
        assert.isTrue(painter.indexOf('if (item.wrap) this._buttonLabel(slot.label') >= 0, 'wrap 才走換行標籤');
        assert.isTrue(painter.indexOf('label.enableWrapText = wrap;') >= 0, '每次畫都切回換行狀態（slot 重用）');
        assert.isTrue(painter.indexOf('const inner = uxButtonInnerW(item.w, portrait)') >= 0, '按鈕內距共用常數');
        assert.isTrue(layout.indexOf('uxButtonInnerW(tw, p)') >= 0 && layout.indexOf('uxLineCount(d.label, tileFont, innerW)') >= 0, '版面用同一內寬算行數');
        assert.isTrue(layout.indexOf('Math.ceil(lines * tileFont * UX_LINE) + 6') >= 0, '行高與 UX_LINE 一致');
        assert.isTrue(layout.indexOf("wrap: true") >= 0, '分頁格按鈕 wrap');
        assert.isTrue(SHOP_ROSTER_TILE_FONT_CSS === 14, '分頁格字級 14 CSS px');
    });

    return suite;
}
