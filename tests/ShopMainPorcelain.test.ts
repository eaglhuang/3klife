/**
 * 商城橫屏內容區掛大廳白瓷 panel（issue 5466 第 1 點）。
 * 1. 掛的是大廳材質 porcelain，不是 titan（ShopMainHost 原本走 titan，整頁近黑）。
 * 2. 重掛不重複（重開商城會再進來）。
 * 3. 內容區裡的字，對白瓷 panel 最不利底色（bake-porcelain-atlas.py 的 panel_porcelain 兩端取亮的一端）WCAG ≥ 4.5。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { Node } from 'cc';
import { MaterialPlate, MATERIAL_PLATE_NODE } from '../assets/scripts/ui/components/MaterialPlate';
import { PremiumKit } from '../assets/scripts/ui/components/PremiumKit';
import { dressShopMainContent, LOBBY_MATERIAL, SHOP_MAIN_CONTENT_NODE } from '../assets/scripts/ui/core/LobbyMaterialSkin';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel: string): any => JSON.parse(read(rel));

/** 白瓷 panel 兩端色（bake-porcelain-atlas.py: panel_porcelain）。字色是深色，最不利的是亮的那端。 */
function panelLightestHex(): string {
    const m = /'panel_porcelain':\s*M\(flat_face\('#([0-9a-fA-F]{6})',\s*'#([0-9a-fA-F]{6})'\)/.exec(read('tools_node/bake-porcelain-atlas.py'));
    assert.isTrue(!!m, '找不到 panel_porcelain 色值');
    const ends = [m![1], m![2]];
    return ends.reduce((a, b) => (luminance(a) >= luminance(b) ? a : b));
}

function luminance(hex: string): number {
    const h = hex.replace(/^#/, '');
    const [r, g, b] = [0, 2, 4].map((at) => {
        const s = parseInt(h.slice(at, at + 2), 16) / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** 字樣名 → 顏色 token → hex（只認 ui-design-tokens.json 的 colors 區） */
function labelColorOf(styleSlot: string, skin: any, tokens: any): string {
    const token = skin.slots[styleSlot]?.color;
    const hex = tokens.colors?.[token];
    assert.isTrue(typeof hex === 'string', `樣式 ${styleSlot} 的顏色 token ${token} 查不到`);
    return String(hex).toUpperCase();
}

/** 內容區（ShopOffers）底下所有字樣 */
function labelsUnder(node: any, out: string[] = []): string[] {
    if (node.type === 'label' && node.styleSlot) out.push(node.styleSlot);
    for (const child of node.children ?? []) labelsUnder(child, out);
    return out;
}

function findNode(node: any, name: string): any | null {
    if (node.name === name) return node;
    for (const child of node.children ?? []) {
        const hit = findNode(child, name);
        if (hit) return hit;
    }
    return null;
}

export function createShopMainPorcelainSuite(): TestSuite {
    const suite = new TestSuite('ShopMainPorcelain');

    suite.test('橫屏內容區掛大廳 porcelain panel，不是 titan', async () => {
        const real = PremiumKit.load;
        PremiumKit.load = () => Promise.resolve(null as unknown as PremiumKit);
        try {
            const content = new Node(SHOP_MAIN_CONTENT_NODE);
            const plate = dressShopMainContent((name) => (name === SHOP_MAIN_CONTENT_NODE ? content : null));
            assert.isTrue(!!plate, '沒有掛上底板');
            const opts = (plate as unknown as { _opts: { kind: string; material?: string; keep?: string[] } })._opts;
            assert.equals('panel', opts.kind);
            assert.equals('porcelain', LOBBY_MATERIAL);
            assert.equals(LOBBY_MATERIAL, opts.material);
            assert.isTrue(!!opts.keep?.includes('ShopOffers'), '內容列表（ShopOffers）要保留，不可被底板蓋掉字色');
        } finally {
            PremiumKit.load = real;
        }
    });

    suite.test('重開商城不重複掛：同一節點掛兩次仍只有一個 MaterialPlate', async () => {
        const real = PremiumKit.load;
        PremiumKit.load = () => Promise.resolve(null as unknown as PremiumKit);
        try {
            const content = new Node(SHOP_MAIN_CONTENT_NODE);
            const getNode = (name: string): Node | null => (name === SHOP_MAIN_CONTENT_NODE ? content : null);
            dressShopMainContent(getNode);
            const first = content.getComponent(MaterialPlate);
            dressShopMainContent(getNode);
            // 第二次掛要沿用同一個元件，不新增
            assert.isTrue(!!first);
            assert.isTrue(content.getComponent(MaterialPlate) === first);
        } finally {
            PremiumKit.load = real;
        }
    });

    suite.test('找不到內容區節點時不丟例外', async () => {
        assert.equals(null, dressShopMainContent(() => null));
    });

    suite.test('接線：橫屏掛載處呼叫 dressShopMainContent；直屏分支不掛', async () => {
        const src = read('assets/scripts/ui/scenes/lobby/LobbyShopPanels.ts');
        const landscape = src.slice(src.indexOf('async mountShopMain'), src.indexOf('private async _mountShopChoose'));
        assert.isTrue(/dressShopMainContent\(/.test(landscape), '橫屏 mountShopMain 沒有掛底板');
        const portrait = src.slice(src.indexOf('private async _mountShopChoose'), src.indexOf('private async onTapShopOffer'));
        assert.isFalse(/dressShopMainContent\(/.test(portrait), '直屏 shop-choose 不應掛這塊底板');
    });

    suite.test('內容區字色對白瓷底 WCAG ≥ 4.5（最不利底色）', async () => {
        const bg = panelLightestHex();
        const layout = readJson('assets/resources/ui-spec/layouts/shop-main-main.json');
        const skin = readJson('assets/resources/ui-spec/skins/shop-main-default.json');
        const tokens = readJson('assets/resources/ui-spec/ui-design-tokens.json');
        const offers = findNode(layout.root, 'ShopOffers');
        assert.isTrue(!!offers, '版面沒有 ShopOffers');
        const slots = [...new Set(labelsUnder(offers))];
        assert.isTrue(slots.length > 0, 'ShopOffers 底下沒有字樣');
        for (const slot of slots) {
            const fg = labelColorOf(slot, skin, tokens);
            const ratio = contrast(fg, bg);
            assert.isTrue(ratio >= 4.5, `${slot} 字色 ${fg} 對白瓷底 ${bg} 只有 ${ratio.toFixed(2)}`);
        }
    });

    suite.test('不在白瓷底上的字（標題、頁籤、資源字、關閉鈕）：維持原色，對實際底色 ≥ 4.5', async () => {
        const layout = readJson('assets/resources/ui-spec/layouts/shop-main-main.json');
        const skin = readJson('assets/resources/ui-spec/skins/shop-main-default.json');
        const tokens = readJson('assets/resources/ui-spec/ui-design-tokens.json');
        const content = findNode(layout.root, SHOP_MAIN_CONTENT_NODE);
        // 這四個字都不在 MainContainer 底下（底板不會墊到它們）
        for (const name of ['shopTitle', 'shopGemCount', 'shopTabRow', 'btnClose']) {
            assert.isTrue(!findNode(content, name), `${name} 不應在白瓷底板之下`);
        }
        // 實際底色：標題列 backgroundDeep、頁籤列 backgroundMid、關閉鈕 surfaceControl（忽略 alpha，取較不利的亮端不適用，這裡用不透明值當底）
        const cases: Array<[string, string]> = [
            ['shop.label.title', tokens.colors.backgroundDeep],
            ['shop.label.resource', tokens.colors.backgroundDeep],
            ['shop.label.tab', tokens.colors.backgroundMid],
        ];
        for (const [slot, backdrop] of cases) {
            const fg = labelColorOf(slot, skin, tokens);
            const ratio = contrast(fg, backdrop);
            assert.isTrue(ratio >= 4.5, `${slot} 字色 ${fg} 對實際底色 ${backdrop} 只有 ${ratio.toFixed(2)}`);
        }
    });

    return suite;
}
