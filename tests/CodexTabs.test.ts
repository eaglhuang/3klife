/**
 * CodexTabs.test.ts — 寶物圖鑑的信物、裝備、名產分頁（BAG-08）
 *
 * 鎖住：三頁的亮燈只讀現有紀錄；取得方式查得到才寫；直橫手機內容不超框、放不下就翻頁；
 * 開關沒開時大廳不給分頁資料。
 */
import * as fs from 'fs';
import * as path from 'path';
import { Label, Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { buildGearCodex, buildGoodsCodex } from '../assets/scripts/core/systems/CodexCollections';
import { GEAR_DEFINITIONS } from '../assets/scripts/core/systems/GearDefinitions';
import { buildTreasureCodex } from '../assets/scripts/core/systems/TreasureCodex';
import { productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import { codexLayout, type CodexBox } from '../assets/scripts/ui/coreux/CodexTabsLayout';
import { CODEX_TABS_ZH, codexTabs, type CodexExtras } from '../assets/scripts/ui/coreux/CodexTabsText';
import { keepsakeFactsOf } from '../assets/scripts/ui/coreux/KeepsakeShelf';
import { openTreasureCodex } from '../assets/scripts/ui/coreux/TreasureCodexPopup';
import { uxTextWidth } from '../assets/scripts/ui/coreux/UxDraw';
import { uiPopupLayout } from '../assets/scripts/ui/kit/UiKitLogic';
import { bagHostOf, type LobbyStorageContext } from '../assets/scripts/ui/scenes/lobby/LobbyStorageModel';
import { withNodes } from './UiKit.test';

const json = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
const ZH: Record<string, string> = json('assets/resources/i18n/zh-TW.json');
const lookup = (key: string, ...args: string[]) => (ZH[key] ?? key).replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');

const NO_FACTS = { anyWin: false, sworn: false, grade: null, outing: false, worked: false, traded: false };
const emptyExtras = (): CodexExtras => ({ keepsake: NO_FACTS, gear: buildGearCodex([]), goods: buildGoodsCodex([], {}) });
const tabsOf = (extras: CodexExtras) => codexTabs(buildTreasureCodex([], {}), extras, lookup);
const tabOf = (extras: CodexExtras, id: string) => tabsOf(extras).find((t) => t.id === id)!;

export function createCodexTabsSuite(): TestSuite {
    const suite = new TestSuite('CodexTabs (圖鑑分頁 BAG-08)');

    suite.test('分頁：寶物、信物 7、名產（城市特產）；裝備頁裁定前不顯示', () => {
        const extras = emptyExtras();
        assert.equals('寶物,信物,名產', tabsOf(extras).map((t) => t.label).join());
        assert.equals('信物圖鑑（0／7）', tabOf(extras, 'keepsake').title);
        assert.equals(`名產圖鑑（0／${extras.goods.length}）`, tabOf(extras, 'goods').title);
        assert.isTrue(extras.goods.length >= 16);
    });

    suite.test('信物：沒拿到寫出條件，符合紀錄就亮', () => {
        const text = tabOf(emptyExtras(), 'keepsake').blocks.join('\n');
        assert.isTrue(text.includes('未得 ◇ 金蘭譜：有人結義'));
        const got = tabOf({ ...emptyExtras(), keepsake: { ...NO_FACTS, sworn: true } }, 'keepsake');
        assert.equals('信物圖鑑（1／7）', got.title);
        assert.equals(false, keepsakeFactsOf(new GameSession(1)).sworn);
    });

    suite.test('裝備：資料只看目前持有、占位品項不列（畫面暫不顯示）', () => {
        const gear = buildGearCodex([{ Gear_ID: 'GEAR_WEAPON_STEEL_SPEAR', Quantity: 1 }, { Gear_ID: null, Quantity: 1 }]);
        assert.equals(GEAR_DEFINITIONS.filter((d) => d.rarity !== 'UNSET').length, gear.length);
        assert.equals(1, gear.filter((e) => e.owned > 0).length);
        assert.isTrue(tabOf({ ...emptyExtras(), gear }, 'gear') === undefined);
    });

    suite.test('信物：收藏裡寫過的件，紀錄沒了仍算已得', () => {
        const got = tabOf({ ...emptyExtras(), collected: ['sworn_book'] }, 'keepsake');
        assert.equals('信物圖鑑（1／7）', got.title);
        assert.isTrue(got.blocks.join('\n').includes('◆ 金蘭譜'));
    });

    suite.test('名產：持有或紀錄有過就亮；沒拿到寫練習與市集看板', () => {
        const id = productItemIdOf('good_smithing');
        const before = tabOf(emptyExtras(), 'goods').blocks[0];
        assert.isTrue(before.startsWith('◇ 精鐵軍械'), before);
        assert.isTrue(before.includes('產地：洛陽') && before.includes('練「鍛造」，成功或打平得 1 件') && before.includes('市集看板'), before);
        const used = buildGoodsCodex([{ itemId: id, amount: 2, source: 'EVENT' }], {});
        const after = tabOf({ ...emptyExtras(), goods: used }, 'goods').blocks[0];
        assert.isTrue(after.startsWith('◆ 精鐵軍械：手上有 0 個\n紀錄內取得過 2 個'), after);
        assert.isFalse(after.includes('取得方式'));
        assert.isTrue(buildGoodsCodex([], { [id]: 3 })[0].obtained);
    });

    suite.test('直橫手機：分頁鈕、翻頁鈕、內文都在框內不重疊，每一行都排得進去', () => {
        const extras: CodexExtras = { keepsake: NO_FACTS, gear: buildGearCodex([]), goods: buildGoodsCodex([], {}) };
        const view = { key: 'x', size: 'full', title: { literal: 't' }, buttons: [{ id: 'x.close', role: 'primary', text: { literal: 'c' } }], close: { corner: true, mask: false }, back: false } as const;
        for (const [w, h] of [[390, 844], [844, 390], [360, 800], [667, 375]]) {
            const box = uiPopupLayout({ width: w, height: h }, { left: 0, right: 0, top: 0, bottom: 0 }, 1, { ...view, buttons: [...view.buttons] }).content;
            for (const tab of codexTabs(buildTreasureCodex([], {}), extras, lookup)) {
                const at = `${w}x${h} ${tab.id}`;
                const first = codexLayout(box.w, box.h, 1, 3, tab.blocks);
                const fixed: CodexBox[] = [...first.tabs, first.prev, first.label, first.next, ...first.columns];
                for (const r of fixed) {
                    assert.isTrue(Math.abs(r.x) + r.w / 2 <= box.w / 2 + 0.5 && Math.abs(r.y) + r.h / 2 <= box.h / 2 + 0.5, `${at} 出框`);
                }
                fixed.forEach((a, i) => fixed.slice(i + 1).forEach((b) => assert.isFalse(
                    Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 1, `${at} 重疊`)));
                for (const b of [...first.tabs, first.prev, first.next]) assert.isTrue(b.w >= 44 && b.h >= 44, `${at} 按鈕太小`);
                let shown = '';
                for (let p = 0; p < first.pages.length; p++) {
                    first.pages[p].forEach((words, i) => {
                        const lines = words.split('\n');
                        assert.isTrue(lines.length * first.lineHeight <= first.columns[i].h, `${at} 第 ${p + 1} 頁超高`);
                        for (const line of lines) assert.isTrue(uxTextWidth(line, 17) <= first.columns[i].w, `${at} 超寬 ${line}`);
                        shown += words;
                    });
                }
                const strip = (s: string) => s.replace(/\s/g, '');
                assert.equals(strip(tab.blocks.join('')), strip(shown), `${at} 有字漏掉`);
                if (tab.id === 'goods') assert.isTrue(first.pages.length > 1, `${at} 名產應翻頁`);
                assert.equals(first.pages.length - 1, codexLayout(box.w, box.h, 1, 3, tab.blocks, 99).page);
            }
        }
    });

    suite.test('彈窗：按分頁換內容、下一頁翻頁、關掉一起收', () => withNodes(() => {
        const host = new Node('root');
        host.addComponent(UITransform).setContentSize(390, 844);
        const popup = openTreasureCodex(host, buildTreasureCodex([], {}), lookup, emptyExtras());
        const find = (node: Node, name: string): Node | null => node.name === name && node.isValid ? node
            : node.children.reduce<Node | null>((hit, c) => hit ?? find(c, name), null);
        const tap = (name: string) => {
            const node = find(popup.node, `UiButton:${name}`)!;
            node.emit(Node.EventType.TOUCH_START);
            node.emit(Node.EventType.TOUCH_END);
        };
        const body = () => find(popup.node, 'Text0')!.getComponent(Label)!.string;
        assert.isTrue(body().includes('傳家寶物'));
        tap('codex.tab.goods');
        assert.isTrue(find(popup.node, 'Title')!.getComponent(Label)!.string.startsWith('名產圖鑑'));
        const first = body();
        tap('codex.prev');
        assert.equals(first, body());
        tap('codex.next');
        assert.isFalse(first === body());
        tap('codex.tab.keepsake');
        assert.isTrue(body().includes('金蘭譜'));
        popup.destroy();
        assert.isFalse(popup.node.isValid);
    }));

    suite.test('大廳：沒開旗標不給分頁資料', () => {
        const session = new GameSession(1);
        const host = bagHostOf({ session: () => session, lookup } as unknown as LobbyStorageContext);
        assert.isTrue(host.codexExtras === undefined);
    });

    suite.test('翻譯申請檔與備援表同值', () => {
        const asked = new Map<string, string>(json('i18n-requests/dc-55-codex-tabs.json').requests.map((r: { key: string; zhTW: string }): [string, string] => [r.key, r.zhTW]));
        for (const [key, text] of Object.entries(CODEX_TABS_ZH)) assert.equals(text, asked.get(key) ?? ZH[key], key);
    });

    return suite;
}
