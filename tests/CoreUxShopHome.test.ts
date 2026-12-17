import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { shopHomeView, SHOP_HOME_ICONS } from '../assets/scripts/ui/coreux/ShopHomeModel';
import { shopHomeScreen } from '../assets/scripts/ui/coreux/ShopHomeLayout';
import { SHOP_HOME_TEXT, shopHomeText } from '../assets/scripts/ui/coreux/ShopHomeText';
import { SHOP_HOME_SWITCH, openShopHome } from '../assets/scripts/ui/coreux/ShopHomeWire';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = shopHomeText();

export function createCoreUxShopHomeSuite(): TestSuite {
    const suite = new TestSuite('CoreUxShopHome（商城首頁 PROG-2-12464）');

    suite.test('四個大入口：商店、倉庫、背包、通行證，用現有圖示；開關預設關', () => {
        const v = shopHomeView({}, t);
        assert.equals('商會總覽', v.title);
        assert.equals('商店,倉庫,背包,通行證', v.entries.map((e) => e.label).join(','));
        assert.equals('shop,warehouse,itemBag,seasonPass', v.entries.map((e) => e.id).join(','));
        for (const e of v.entries) assert.equals(SHOP_HOME_ICONS[e.id], e.icon);
        assert.isFalse(SHOP_HOME_SWITCH.enabled);
        const root = path.join(__dirname, '..', 'assets', 'resources');
        for (const icon of Object.values(SHOP_HOME_ICONS)) assert.isTrue(fs.existsSync(path.join(root, icon + '.png')), icon);
    });

    suite.test('缺的不編：隱藏的不畫、沒圖用色塊、停用的不能點', () => {
        const v = shopHomeView({ hidden: ['seasonPass'], disabled: ['warehouse'], icons: { shop: '' } }, t);
        assert.equals(3, v.entries.length);
        const s = shopHomeScreen(390, 844, v, t);
        assert.isFalse(s.items.some((d) => d.k === 'button' && d.name === 'BtnShopHomeseasonPass'));
        assert.isTrue(s.items.some((d) => d.k === 'box' && d.style === 'paper'));
        const wh = s.items.find((d) => d.k === 'button' && d.name === 'BtnShopHomewarehouse') as { disabled?: boolean };
        assert.isTrue(!!wh.disabled);
    });

    suite.test('各尺寸版面檢查（含瀏海）：四格與三格', () => {
        const errors: string[] = [];
        for (const input of [{}, { hidden: ['seasonPass' as const] }, { icons: { shop: '', warehouse: '', itemBag: '', seasonPass: '' } }]) {
            const view = shopHomeView(input, t);
            for (const size of UX_TEST_SIZES) {
                const s = shopHomeScreen(size.w, size.h, view, t, size.insets);
                errors.push(...checkUxScreen(size, s.frame, s.items));
            }
        }
        assert.equals('', errors.slice(0, 10).join('\n'));
    });

    suite.test('直屏四格撐滿：格子下緣離安全區底不超過 24，圖示至少占格高三成', () => {
        const view = shopHomeView({}, t);
        for (const size of UX_TEST_SIZES.filter((z) => z.h > z.w)) {
            const s = shopHomeScreen(size.w, size.h, view, t, size.insets);
            const cells = s.items.filter((d) => d.k === 'button' && d.name.startsWith('BtnShopHome') && d.name !== 'BtnShopHomeBack');
            assert.equals(4, cells.length);
            const bottom = Math.max(...cells.map((c) => c.y + c.h));
            assert.isTrue(s.frame.safe.y + s.frame.safe.h - bottom <= 24, `${size.w}x${size.h}`);
            const icon = s.items.find((d) => d.k === 'image' && d.path === SHOP_HOME_ICONS.shop)!;
            assert.isTrue(icon.h >= cells[0].h * 0.3, `${size.w}x${size.h} 圖 ${icon.h} 格 ${cells[0].h}`);
        }
    });

    suite.test('文字表 ui.shopHome.* 與翻譯申請檔一致', () => {
        const req = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n-requests', 'PROG-2-12464.json'), 'utf8'));
        const entries: Record<string, string> = {};
        for (const r of req.requests) entries[r.key] = r.zhTW;
        const own = Object.keys(SHOP_HOME_TEXT).filter((k) => k.startsWith('ui.shopHome.'));
        assert.equals(own.length, Object.keys(entries).length);
        for (const k of own) assert.equals((SHOP_HOME_TEXT as Record<string, string>)[k], entries[k]);
    });

    suite.test('接線函式：開關關著回 false 且不呼叫任何開啟函式', () => {
        let called = 0;
        const fn = (): void => { called++; };
        const ok = openShopHome({} as never, { openers: { shop: fn, warehouse: fn, itemBag: fn, seasonPass: fn } });
        assert.isFalse(ok);
        assert.equals(0, called);
    });

    return suite;
}
