/**
 * ShopChoose.test.ts — PROG-2-12405 商城新畫面（選一格、按買、再確認一次）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { ShopChooseController, shopChooseTranslator } from '../assets/scripts/ui/core/ShopChooseController';
import { ITEM_SHOP_OFFERS } from '../assets/scripts/core/systems/ItemShopPricing';

const SPEC = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec');

function rig(gems = 1500) {
    const st = { gems, bag: {} as Record<string, number>, spent: 0 };
    const c = new ShopChooseController({
        gems: () => st.gems,
        owned: (id) => st.bag[id] ?? 0,
        spendGems: (n) => { if (st.gems < n) return false; st.gems -= n; st.spent += n; return true; },
        grant: (id, q) => { st.bag[id] = (st.bag[id] ?? 0) + q; },
    });
    c.open();
    return { c, st };
}
function ids(file: string): Set<string> {
    const out = new Set<string>();
    const walk = (n: any): void => { if (n.id) out.add(n.id); (n.children ?? []).forEach(walk); };
    walk(JSON.parse(fs.readFileSync(path.join(SPEC, 'layouts', file), 'utf8')).root);
    return out;
}

export function createShopChooseSuite(): TestSuite {
    const suite = new TestSuite('ShopChoose (商城新畫面 PROG-2-12405)');

    suite.test('一頁列出全部商品，價格取自定價表；預設選第一格', () => {
        const v = rig().c.getView();
        ITEM_SHOP_OFFERS.forEach((o, i) => {
            assert.equals(`靈玉 ${o.price}`, v.texts[`shopTilePrice${i}`]);
            assert.isTrue(v.actives[`btnShopTile${i}`]);
        });
        assert.isTrue(v.actives.shopTileSel0 && !v.actives.shopTileSel1);
        assert.equals('買 1 個', v.texts.shopBuyLabel);
        assert.equals('精力 +50', v.texts.shopDetailEffect);
    });

    suite.test('點格子只是選中；按買跳確認；不買了不扣錢；買下來才扣錢發貨一次', async () => {
        const { c, st } = rig();
        assert.isTrue(c.select(1));
        assert.isTrue(c.askBuy());
        let v = c.getView();
        assert.isTrue(v.actives.shopConfirm);
        assert.equals('買 1 個高級補元散？', v.texts.shopConfirmTitle);
        assert.equals('花掉靈玉 25，買完剩 1475。', v.texts.shopConfirmText);
        assert.isTrue(!c.select(2), '確認中不能換格');
        c.cancel();
        assert.equals(1500, st.gems);
        c.askBuy();
        assert.isTrue(await c.confirmBuy());
        assert.equals(1475, st.gems);
        assert.equals(1, Object.values(st.bag)[0]);
        assert.isTrue(!(await c.confirmBuy()), '同一次確認不會重複成交');
        assert.isTrue(!c.getView().actives.shopConfirm);
    });

    suite.test('靈玉不夠：金鈕灰、寫還差多少、按買沒反應', async () => {
        const { c, st } = rig(60);
        c.select(5);
        const v = c.getView();
        assert.isTrue(!v.enabled.btnShopBuy);
        assert.equals('靈玉不夠', v.texts.shopBuyLabel);
        assert.equals('還差靈玉 40', v.texts.shopShortage);
        assert.isTrue(!c.askBuy());
        assert.equals(60, st.gems);
    });

    suite.test('版面：橫直兩版含每個節點 id（含確認視窗狀態）；畫面宣告直式；格子放得下', () => {
        const a = rig().c.getView();
        const r = rig(); r.c.askBuy();
        const views = [a, r.c.getView(), rig(10).c.getView()];
        for (const f of ['shop-choose-main.json', 'shop-choose-main.portrait.json']) {
            const have = ids(f);
            for (const v of views) for (const k of [...Object.keys(v.texts), ...Object.keys(v.actives), ...Object.keys(v.enabled)]) assert.isTrue(have.has(k), `${f} 缺節點 ${k}`);
        }
        const screen = JSON.parse(fs.readFileSync(path.join(SPEC, 'screens', 'shop-choose-screen.json'), 'utf8'));
        assert.equals('shop-choose-main.portrait', screen.layoutPortrait);
        const L = JSON.parse(fs.readFileSync(path.join(SPEC, 'layouts', 'shop-choose-main.json'), 'utf8'));
        const tile = (n: any): any => (n.id === 'btnShopTile2' ? n : (n.children ?? []).map(tile).find(Boolean));
        const t2 = tile(L.root);
        assert.isTrue(t2.widget.left + t2.width + 560 + 30 <= 1920, '三欄格子加說明欄不超出橫式寬度');
    });

    suite.test('分頁列四個；預設道具頁六格；切頁只換內容、選中歸零；確認中不能切', () => {
        const { c } = rig();
        c.select(3);
        let v = c.getView();
        assert.equals('傳承券,武將,道具,外觀', [0, 1, 2, 3].map((i) => v.texts[`shopTabLabel${i}`]).join(','));
        assert.isTrue(v.actives.shopTabSel2 && !v.actives.shopTabSel0);
        assert.isTrue(c.selectTab('general'));
        v = c.getView();
        assert.equals(0, c.selected);
        for (let i = 0; i < 6; i++) assert.isFalse(v.actives[`btnShopTile${i}`]);
        assert.isFalse(c.select(0));
        assert.isFalse(c.askBuy());
        assert.isTrue(c.selectTab('item'));
        c.askBuy();
        assert.isFalse(c.selectTab('voucher'));
        c.cancel();
        c.selectTab('voucher');
        c.open();
        assert.equals('item', c.tab);
    });

    suite.test('直式版面：格子與分頁不超出 1080 寬、不壓到說明欄；點擊高度至少 88', () => {
        const L = JSON.parse(fs.readFileSync(path.join(SPEC, 'layouts', 'shop-choose-main.portrait.json'), 'utf8'));
        const all: any[] = [];
        const walk = (n: any): void => { all.push(n); (n.children ?? []).forEach(walk); };
        walk(L.root);
        const byId = (id: string): any => all.find((n) => n.id === id);
        const detailTop = 1920 - byId('shopDetail').height;
        for (let i = 0; i < 6; i++) {
            const t = byId(`btnShopTile${i}`);
            assert.isTrue(t.widget.left + t.width <= 1080, `格子 ${i} 超出寬度`);
            assert.isTrue(t.widget.top + t.height <= detailTop, `格子 ${i} 壓到說明欄`);
        }
        for (let i = 0; i < 4; i++) {
            const b = byId(`btnShopTab${i}`);
            assert.isTrue(b.widget.left + b.width <= 1080 && b.height >= 88, `分頁 ${i} 太小或超出`);
        }
        assert.isTrue(byId('shopTabs').widget.top >= byId('shopHeader').height, '分頁列在標題列下面');
        assert.isTrue(byId('btnShopBuy').height >= 88);
    });
    suite.test('貨幣改名鍵還沒譯時：繁中顯示靈玉，其他語系沿用舊譯文', () => {
        const old: Record<string, string> = { 'shopChoose.price': 'Essence {0}' };
        const tr = (locale: string, table = old) => shopChooseTranslator({ t: (k) => table[k] ?? k, currentLocale: locale });
        assert.equals('靈玉 {0}', tr('zh-TW', { 'shopChoose.price': '精元 {0}' })('shopChoose.jade.price', '靈玉 {0}'));
        assert.equals('Essence {0}', tr('en')('shopChoose.jade.price', '靈玉 {0}'));
        assert.equals('Jade {0}', tr('en', { ...old, 'shopChoose.jade.price': 'Jade {0}' })('shopChoose.jade.price', '靈玉 {0}'));
        assert.equals('商城', tr('en')('ui.lobby.shop', '商城'));
    });
    return suite;
}
