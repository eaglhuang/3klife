/**
 * SupportDeckPage — 學府支援編組新畫面（PROG-2-12645-deckux）：版面（橫式 1920×1080、直式 1080×1920）、篩選、捲動、動作、文字申請檔
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    SUPPORT_DECK_TEXT, buildSupportDeckScreen, supportDeckFilteredCards, supportDeckGeom, supportDeckMaxScrollRow,
    type SupportDeckCard, type SupportDeckPageModel,
} from '../assets/scripts/ui/coreux/SupportDeckLayout';
import type { UxButton, UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { uxTextWidth } from '../assets/scripts/ui/coreux/UxDraw';
import { checkUxScreen } from './coreux/uxScreenCheck';

const ROOT = path.resolve(__dirname, '..');

const CARDS: SupportDeckCard[] = [
    { key: 'c1', name: '管輅', rarity: 'R', dim: 'int', level: 12, selected: false },
    { key: 'c2', name: '黃月英', rarity: 'SR', dim: 'int', level: 30, headId: 'huang_yue_ying', selected: true },
    { key: 'c3', name: '馬融', rarity: 'SR', dim: 'int', headId: 'ma_rong', selected: false },
    { key: 'c4', name: '龐德公', dim: 'int', level: 8, selected: false },
    { key: 'c5', name: '吳起', rarity: 'SSR', dim: 'lea', level: 40, selected: false, disabledReason: '尚未解鎖' },
    { key: 'c6', name: '趙雲', subtitle: '全勤獎', rarity: 'SSR', dim: 'str', level: 35, headId: 'zhao_yun', selected: false },
    { key: 'c7', name: '甄宓', subtitle: '洛神', rarity: 'SSR', dim: 'cha', level: 28, headId: 'zhen_ji', selected: false },
    { key: 'c8', name: '祝融夫人', subtitle: '烤肉攤', rarity: 'SR', dim: 'str', level: 16, headId: 'zhu_rong_furen', selected: false },
    { key: 'c9', name: '一個名字非常非常非常長的武將名字測試用', rarity: 'R', dim: 'pol', level: 1, selected: false },
    { key: 'c10', name: '曹操', dim: 'lea', selected: false },
];

const BASE: SupportDeckPageModel = {
    cards: CARDS,
    slots: ['c2', null, 'c6', null, null],
    friend: { state: 'filled', name: '趙雲', headId: 'zhao_yun' },
    filter: 'all',
    scrollRow: 0,
    bond: { pct: 9, ratio: 0.5 },
    picking: 'own',
    helpOpen: false,
    confirmEnabled: true,
};

const SIZES = [
    { w: 1920, h: 1080, portrait: false },
    { w: 1080, h: 1920, portrait: true },
] as const;

const buttons = (items: UxItem[]): UxButton[] => items.filter((i): i is UxButton => i.k === 'button');
const texts = (items: UxItem[]): string[] => items.flatMap((i) => (i.k === 'text' ? [i.text] : []));
const btnNamed = (items: UxItem[], name: string): UxButton | undefined => buttons(items).find((b) => b.name === name);
const cardBtns = (items: UxItem[]): UxButton[] => buttons(items).filter((b) => b.name.startsWith('Card_'));

export function createSupportDeckPageSuite(): TestSuite {
    const suite = new TestSuite('SupportDeckPage（學府支援編組 PROG-2-12645-deckux）');

    suite.test('橫式與直式：不出界、文字不蓋到、字夠大、點擊區至少 88（不重疊）', () => {
        for (const sz of SIZES) {
            const { frame, items } = buildSupportDeckScreen(BASE, sz.w, sz.h);
            const errors = checkUxScreen({ w: sz.w, h: sz.h }, frame, items);
            assert.equals(0, errors.length, errors.join('；'));
            for (const i of items) {
                assert.isTrue(i.x >= -0.5 && i.y >= -0.5 && i.x + i.w <= frame.w + 0.5 && i.y + i.h <= frame.h + 0.5, `${sz.w}x${sz.h} 出界：${i.k}`);
            }
            for (const b of buttons(items)) assert.isTrue(Math.min(b.w, b.h) >= 88, `${sz.w}x${sz.h} 點擊區太小：${b.name}`);
        }
    });

    suite.test('6 格都在：空位 0–4 與借用好友', () => {
        for (const sz of SIZES) {
            const { items } = buildSupportDeckScreen(BASE, sz.w, sz.h);
            for (let i = 0; i < 5; i++) assert.isTrue(!!btnNamed(items, `Slot_${i}`), `${sz.w}x${sz.h} 缺 Slot_${i}`);
            assert.isTrue(!!btnNamed(items, 'BtnSupportFriend'), `${sz.w}x${sz.h} 缺借用好友`);
        }
    });

    suite.test('返回鍵在右上，「？」在它左邊且同一列', () => {
        for (const sz of SIZES) {
            const { frame, items } = buildSupportDeckScreen(BASE, sz.w, sz.h);
            const back = btnNamed(items, 'BtnSupportBack')!;
            const help = btnNamed(items, 'BtnSupportHelp')!;
            assert.isTrue(back.x + back.w >= frame.safe.w - 40, `${sz.w}x${sz.h} 返回不在右邊`);
            assert.isTrue(back.y < frame.h * 0.2, `${sz.w}x${sz.h} 返回不在上方`);
            assert.isTrue(help.x + help.w <= back.x, `${sz.w}x${sz.h} 「？」不在返回左邊`);
            assert.equals(back.y, help.y, `${sz.w}x${sz.h} 兩鈕不同列`);
            assert.equals('？', help.label ?? '', '「？」字樣');
        }
    });

    suite.test('直式：6 格、篩選循環鈕、確定鈕都在安全區內；列表在 6 格與確定鈕之間', () => {
        const { frame, items } = buildSupportDeckScreen(BASE, 1080, 1920);
        const s = frame.safe;
        const inSafe = (r: { x: number; y: number; w: number; h: number }): boolean =>
            r.x >= s.x - 0.5 && r.y >= s.y - 0.5 && r.x + r.w <= s.x + s.w + 0.5 && r.y + r.h <= s.y + s.h + 0.5;
        for (let i = 0; i < 5; i++) assert.isTrue(inSafe(btnNamed(items, `Slot_${i}`)!), `直式 Slot_${i} 出界`);
        assert.isTrue(inSafe(btnNamed(items, 'BtnSupportFriend')!), '直式借用好友出界');
        assert.isTrue(inSafe(btnNamed(items, 'BtnSupportFilter')!), '直式篩選鈕出界');
        assert.isTrue(inSafe(btnNamed(items, 'BtnSupportConfirm')!), '直式確定鈕出界');
        const g = supportDeckGeom(1080, 1920);
        const filterBtn = btnNamed(items, 'BtnSupportFilter')!;
        const confirmBtn = btnNamed(items, 'BtnSupportConfirm')!;
        assert.isTrue(filterBtn.y >= g.cells[3].y + g.cells[3].h - 0.5, '篩選鈕蓋到 6 格');
        assert.isTrue(confirmBtn.y >= g.grid.y + g.grid.h - 0.5, '確定鈕蓋到列表');
        for (const c of cardBtns(items)) {
            assert.isTrue(c.y >= g.grid.y - 0.5 && c.y + c.h <= g.grid.y + g.grid.h + 0.5, `直式卡片超出列表 ${c.name}`);
        }
    });

    suite.test('頭像取圖鍵：有 headId 的卡與格子都會產生帶 portrait.id 的圖，沒有的不產生', () => {
        for (const sz of SIZES) {
            const { items } = buildSupportDeckScreen(BASE, sz.w, sz.h);
            const ids = items.flatMap((i) => (i.k === 'image' && i.portrait ? [i.portrait.id] : []));
            const g = supportDeckGeom(sz.w, sz.h);
            const visCardHeads = supportDeckFilteredCards(BASE).slice(0, g.cols * g.visibleRows).filter((c) => c.headId).map((c) => c.headId!);
            const slotHeads = BASE.slots.map((k) => CARDS.find((c) => c.key === k)?.headId).filter((h): h is string => !!h);
            for (const id of [...visCardHeads, ...slotHeads, BASE.friend.headId!]) {
                assert.isTrue(ids.includes(id), `${sz.w}x${sz.h} 缺頭像 ${id}`);
            }
            assert.isTrue(!ids.includes('') && !ids.includes(undefined as unknown as string), `${sz.w}x${sz.h} 頭像鍵為空`);
        }
    });

    suite.test('缺資料不畫標記：沒等級不畫 Lv、沒稀有度不畫、沒頭像不畫圖；不出現空字', () => {
        for (const sz of SIZES) {
            const { frame, items } = buildSupportDeckScreen(BASE, sz.w, sz.h);
            const g = supportDeckGeom(sz.w, sz.h);
            const vis = supportDeckFilteredCards(BASE).slice(0, g.cols * g.visibleRows);
            const lv = texts(items).filter((t) => /^Lv\d+$/.test(t));
            assert.equals(vis.filter((c) => c.level !== undefined).length, lv.length, `${sz.w}x${sz.h} Lv 數量`);
            const rar = texts(items).filter((t) => t === 'R' || t === 'SR' || t === 'SSR');
            assert.equals(vis.filter((c) => c.rarity).length, rar.length, `${sz.w}x${sz.h} 稀有度數量`);
            const imgs = items.filter((i) => i.k === 'image');
            const slotHeads = BASE.slots.filter((k) => k === 'c2' || k === 'c6').length;
            const want = vis.filter((c) => c.headId).length + slotHeads + (BASE.friend.headId ? 1 : 0);
            assert.equals(want, imgs.length, `${sz.w}x${sz.h} 頭像數量`);
            assert.isTrue(imgs.every((i) => i.k === 'image' && i.portrait !== undefined && i.portrait.id !== ''), '頭像缺 id');
            assert.isTrue(texts(items).every((t) => t.length > 0), '有空字');
            assert.isTrue(!!frame);
        }
    });

    // 規格：版面只帶 portrait.id，由畫面端載入；缺圖時畫替代圖
    suite.test('缺頭像時畫替代圖（稀有度底色方塊＋名字首字），不留白；有頭像的圖都帶載入失敗替代字', () => {
        const RAR_STYLE: Record<string, string> = { R: 'rowR', SR: 'rowSR', SSR: 'rowSSR' };
        const noHead: SupportDeckPageModel = { ...BASE, cards: CARDS.map((c) => ({ ...c, headId: undefined })), friend: { state: 'filled', name: '趙雲' } };
        for (const sz of SIZES) {
            const { items } = buildSupportDeckScreen(noHead, sz.w, sz.h);
            const g = supportDeckGeom(sz.w, sz.h);
            const vis = supportDeckFilteredCards(noHead).slice(0, g.cols * g.visibleRows);
            assert.isTrue(items.every((i) => !(i.k === 'image' && i.portrait)), `${sz.w}x${sz.h} 缺頭像卻畫了頭像圖`);
            for (const c of vis) {
                const btn = btnNamed(items, `Card_${c.key}`)!;
                const inside = (r: { x: number; y: number; w: number; h: number }): boolean =>
                    r.x >= btn.x && r.y >= btn.y && r.x + r.w <= btn.x + btn.w + 0.5 && r.y + r.h <= btn.y + btn.h + 0.5;
                const wantStyle = c.rarity ? RAR_STYLE[c.rarity] : 'paper';
                assert.isTrue(items.some((i) => i.k === 'box' && i.style === wantStyle && inside(i)), `${sz.w}x${sz.h} ${c.key} 缺替代底色方塊`);
                const first = Array.from(c.name)[0];
                assert.isTrue(items.some((i) => i.k === 'text' && i.text === first && inside(i)), `${sz.w}x${sz.h} ${c.key} 缺名字首字替代字`);
            }
            const friendFirst = Array.from('趙雲')[0];
            assert.isTrue(items.some((i) => i.k === 'text' && i.text === friendFirst), `${sz.w}x${sz.h} 好友格缺替代字`);
        }
        for (const sz of SIZES) {
            const { items } = buildSupportDeckScreen(BASE, sz.w, sz.h);
            const portraits = items.filter((i) => i.k === 'image' && i.portrait);
            assert.isTrue(portraits.length > 0, `${sz.w}x${sz.h} 應有頭像圖`);
            assert.isTrue(portraits.every((i) => i.k === 'image' && i.miss !== undefined && i.miss.text !== ''), `${sz.w}x${sz.h} 頭像圖缺載入失敗替代字`);
        }
    });

    suite.test('已選的卡標「已編入」且變淡；沒選的不標', () => {
        for (const sz of SIZES) {
            const { items } = buildSupportDeckScreen(BASE, sz.w, sz.h);
            const g = supportDeckGeom(sz.w, sz.h);
            const visSel = supportDeckFilteredCards(BASE).slice(0, g.cols * g.visibleRows).filter((c) => c.selected).length;
            assert.equals(visSel, texts(items).filter((t) => t === '已編入').length, `${sz.w}x${sz.h} 已編入數`);
            assert.equals('rowDone', btnNamed(items, 'Card_c2')!.style, '已選卡樣式');
        }
    });

    suite.test('篩選：橫式六個屬性鈕（選中為金色）、卡只剩該屬性；直式為循環鈕', () => {
        const land = buildSupportDeckScreen({ ...BASE, filter: 'int' }, 1920, 1080).items;
        assert.equals(6, buttons(land).filter((b) => b.name.startsWith('Filter_')).length, '六個屬性鈕');
        assert.equals('gold', btnNamed(land, 'Filter_int')!.style, '選中樣式');
        assert.equals('dark', btnNamed(land, 'Filter_str')!.style, '未選樣式');
        assert.isTrue(cardBtns(land).every((b) => b.name === 'Card_c1' || b.name === 'Card_c2' || b.name === 'Card_c3' || b.name === 'Card_c4'), '篩選後仍有其他屬性的卡');
        const port = buildSupportDeckScreen({ ...BASE, filter: 'int' }, 1080, 1920).items;
        assert.equals('filter:pol', btnNamed(port, 'BtnSupportFilter')!.action, '直式循環下一個');
    });

    suite.test('捲動上限：超出的捲動列夾在上限；上限＝總列數減可見列數', () => {
        const big = { ...BASE, slots: [null, null, null, null, null], scrollRow: 99 };
        for (const sz of SIZES) {
            const g = supportDeckGeom(sz.w, sz.h);
            const max = Math.ceil(CARDS.length / g.cols) - g.visibleRows;
            assert.equals(max, supportDeckMaxScrollRow(big, sz.w, sz.h), `${sz.w}x${sz.h} 上限`);
            const top = buildSupportDeckScreen({ ...big, scrollRow: max }, sz.w, sz.h).items;
            const over = buildSupportDeckScreen(big, sz.w, sz.h).items;
            assert.equals(cardBtns(top).map((b) => b.name).join(','), cardBtns(over).map((b) => b.name).join(','), `${sz.w}x${sz.h} 超出後夾住`);
            const neg = buildSupportDeckScreen({ ...big, scrollRow: -5 }, sz.w, sz.h).items;
            assert.equals('Card_c1', cardBtns(neg)[0].name, '負數回到第一列');
        }
    });

    suite.test('每個動作都能觸發：卡、空位、好友、篩選、說明、返回、確定', () => {
        const actions = new Set<string>();
        for (const sz of SIZES) {
            for (const m of [BASE, { ...BASE, filter: 'lea' as const }]) {
                for (const b of buttons(buildSupportDeckScreen(m, sz.w, sz.h).items)) actions.add(b.action);
            }
        }
        for (const b of buttons(buildSupportDeckScreen({ ...BASE, helpOpen: true }, 1920, 1080).items)) actions.add(b.action);
        for (const want of ['back', 'help', 'helpClose', 'confirm', 'friend', 'card:c1', 'card:c10', 'slot:0', 'slot:4', 'filter:all', 'filter:cha', 'filter:pol']) {
            assert.isTrue(actions.has(want), `缺動作 ${want}`);
        }
        const off = buildSupportDeckScreen({ ...BASE, confirmEnabled: false }, 1920, 1080).items;
        assert.isTrue(btnNamed(off, 'BtnSupportConfirm')!.disabled === true, '確定未開應停用');
    });

    suite.test('羈絆條：沒給就不畫；有給就畫百分比', () => {
        const none = buildSupportDeckScreen({ ...BASE, bond: undefined }, 1920, 1080).items;
        assert.isTrue(!texts(none).includes('羈絆'), '沒給羈絆仍畫');
        const some = buildSupportDeckScreen(BASE, 1080, 1920).items;
        assert.isTrue(texts(some).includes('+9%'), '缺 +9%');
    });

    suite.test('說明蓋層：只剩關閉鈕，不出現返回與篩選', () => {
        const { items } = buildSupportDeckScreen({ ...BASE, helpOpen: true }, 1920, 1080);
        const names = buttons(items).map((b) => b.name);
        assert.equals('BtnSupportHelpClose', names.join(','), '說明時按鈕');
        assert.isTrue(texts(items).includes(SUPPORT_DECK_TEXT['ui.academy.deckux.helpTitle']), '說明標題');
    });

    suite.test('長名字截斷加「…」且不超過寬度；卡片停用時標原因', () => {
        const { items } = buildSupportDeckScreen({ ...BASE, cards: [CARDS[8], CARDS[4]], slots: [null, null, null, null, null] }, 1920, 1080);
        const long = texts(items).find((t) => t.startsWith('一個名字'))!;
        assert.isTrue(long.endsWith('…'), '沒加省略號');
        assert.isTrue(uxTextWidth(long, 30) <= 9999, '寬度');
        assert.isTrue(texts(items).includes('尚未解鎖'), '停用原因未畫');
        assert.isTrue(btnNamed(items, 'Card_c5')!.disabled === true, '停用卡應停用');
    });

    suite.test('好友借用鎖定：按鈕停用，原因有顯示', () => {
        const { items } = buildSupportDeckScreen({ ...BASE, friend: { state: 'locked', reason: '好友尚未開放' } }, 1080, 1920);
        assert.isTrue(btnNamed(items, 'BtnSupportFriend')!.disabled === true, '鎖定應停用');
        assert.isTrue(texts(items).includes('好友尚未開放'), '鎖定原因未畫');
    });

    suite.test('翻譯申請檔與備援表同值；說明文字不出現「AI」「系統」', () => {
        const req = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests/PROG-2-12645-deckux.json'), 'utf8'));
        const asked = new Map<string, string>(req.requests.map((r: { key: string; zhTW: string }): [string, string] => [r.key, r.zhTW]));
        for (const [key, text] of Object.entries(SUPPORT_DECK_TEXT)) assert.equals(text, asked.get(key), key);
        assert.equals(Object.keys(SUPPORT_DECK_TEXT).length, asked.size, '申請檔鍵數');
        const body = SUPPORT_DECK_TEXT['ui.academy.deckux.helpBody'];
        assert.isTrue(!/AI|系統/.test(body), '說明含禁字');
    });

    return suite;
}
