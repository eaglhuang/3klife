/**
 * ShopChoose.test.ts — PROG-2-12405 商城新畫面（選一格、按買、再確認一次）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { ShopChooseController } from '../assets/scripts/ui/core/ShopChooseController';
import { ITEM_SHOP_OFFERS } from '../assets/scripts/core/systems/ItemShopPricing';
import { SHOP_PORTRAIT_ON, normalizeShopState } from '../assets/scripts/shared/shop/ShopRules';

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

    suite.test('分頁列四個（傳承券／武將／道具／外觀）；預設道具頁顯示六格；切頁只換內容、選中歸零', async () => {
        const { c, st } = rig();
        c.select(3);
        let v = c.getView();
        assert.equals('傳承券,武將,道具,外觀', [0, 1, 2, 3].map((i) => v.texts[`shopTabLabel${i}`]).join(','));
        assert.isTrue(v.actives.shopTabSel2 && !v.actives.shopTabSel0);
        assert.isTrue(v.actives.btnShopTile0, '預設道具頁第一格有商品');
        assert.equals(3, c.selected);
        assert.isTrue(c.selectTab('general'), '切到武將頁');
        v = c.getView();
        assert.equals(0, c.selected, '切頁後選中歸零');
        assert.isTrue(v.actives.shopTabSel1 && !v.actives.shopTabSel2);
        for (let i = 0; i < 6; i++) assert.isFalse(v.actives[`btnShopTile${i}`], `武將頁第 ${i} 格無商品`);
        assert.isFalse(c.select(0), '無商品的分頁選不到格子');
        assert.isFalse(c.askBuy());
        assert.isTrue(c.selectTab('item'));
        assert.isTrue(c.getView().actives.btnShopTile0);
        assert.isFalse(c.selectTab('nope' as any), '不認識的分頁不切');
        assert.equals(1500, st.gems);
    });

    suite.test('確認中或扣款中不能切分頁；open() 回到預設道具頁', () => {
        const { c } = rig();
        c.askBuy();
        assert.isFalse(c.selectTab('voucher'), '確認視窗中不切頁');
        c.cancel();
        assert.isTrue(c.selectTab('voucher'));
        c.open();
        assert.equals('item', c.tab);
    });

    suite.test('右上靈玉顯示「靈玉：{n}」千分位；價格數值不變', () => {
        assert.equals('靈玉：1,500', rig(1500).c.getView().texts.shopGem);
        assert.equals('靈玉：1,280', rig(1280).c.getView().texts.shopGem);
        assert.equals('靈玉：0', rig(0).c.getView().texts.shopGem);
        assert.equals('靈玉：12,345,678', rig(12345678).c.getView().texts.shopGem);
        assert.equals(25, ITEM_SHOP_OFFERS[1].price);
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

    suite.test('商城直屏旗標預設關；存檔讀回缺值或壞值一律回空狀態', () => {
        assert.isTrue(SHOP_PORTRAIT_ON === false, 'SHOP_PORTRAIT_ON 預設必須為 false');
        assert.equals(0, Object.keys(normalizeShopState(undefined).bought).length);
        const s = normalizeShopState({ bought: { 'a/b': 2, bad: -1, nan: NaN, str: 'x' }, stock: null });
        assert.equals(2, s.bought['a/b']);
        assert.isTrue(!('bad' in s.bought) && !('nan' in s.bought) && !('str' in s.bought), '非負有限數以外不保留');
        assert.equals(0, Object.keys(s.stock).length);
    });
    return suite;
}
