/**
 * LayoutPortraitPaths.test.ts — 所有 screen 的 layoutPortrait 都必須指到存在且可解析的版面檔。
 * 路徑寫錯（例如少了 .layout）時載入會失敗、整個畫面空白，這類錯誤在單元測試就該擋下。
 */
import { readdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { applyNodeOverrides, pickNodeOverrides } from '../assets/scripts/ui/core/OrientationRegions';

const SPEC_DIR = join(__dirname, '../assets/resources/ui-spec');

export function createLayoutPortraitPathsSuite(): TestSuite {
    const suite = new TestSuite('LayoutPortraitPaths');
    const screensDir = join(SPEC_DIR, 'screens');
    const withPortrait: Array<{ file: string; layoutId: string }> = [];
    for (const f of readdirSync(screensDir)) {
        if (!f.endsWith('.json')) continue;
        const json = JSON.parse(readFileSync(join(screensDir, f), 'utf8')) as { layoutPortrait?: string };
        if (typeof json.layoutPortrait === 'string') withPortrait.push({ file: f, layoutId: json.layoutPortrait });
    }

    suite.test('至少有一個畫面宣告 layoutPortrait', () => {
        assert.isTrue(withPortrait.length > 0);
    });

    for (const { file, layoutId } of withPortrait) {
        suite.test(`${file} 的 layoutPortrait「${layoutId}」指到存在且可解析的版面檔`, () => {
            const path = join(SPEC_DIR, 'layouts', `${layoutId}.json`);
            assert.isTrue(existsSync(path), `找不到 layouts/${layoutId}.json`);
            const layout = JSON.parse(readFileSync(path, 'utf8')) as { root?: unknown };
            assert.isTrue(typeof layout === 'object' && layout !== null);
            assert.isTrue(layout.root !== undefined, `layouts/${layoutId}.json 缺 root`);
        });
    }
    const readSpec = (path: string): any => JSON.parse(readFileSync(join(SPEC_DIR, path), 'utf8'));
    const portraitRoot = (screenId: string): any => {
        const screen = readSpec(`screens/${screenId}.json`);
        const root = readSpec(`layouts/${screen.layoutPortrait ?? screen.layout}.json`).root;
        const overrides = pickNodeOverrides(screen, 'portrait') as Record<string, Record<string, unknown>> | null;
        return overrides ? applyNodeOverrides(root, overrides) : root;
    };
    const flat = (n: any): any[] => [n, ...[...(n.children ?? []), ...(n.itemTemplate ? [n.itemTemplate] : [])].flatMap(flat)];

    // 名冊返回鈕已改由共用元件 mountBackButton 掛在右上，版面 json 不再有 BtnBack
    suite.test('general-list-screen 直屏版面沒有 BtnBack', () => {
        assert.equals(false, flat(portraitRoot('general-list-screen')).some((n) => n.name === 'BtnBack'));
    });
    for (const [screenId, back, side, label] of [['relation-graph-screen', 'BtnClose', 'left', '左上']]) {
        suite.test(`${screenId} 直屏：返回鈕在${label}、按鈕至少 122、字至少 33`, () => {
            const nodes = flat(portraitRoot(screenId));
            const btn = nodes.find((n) => n.name === back);
            assert.equals(`{"top":24,"${side}":24}`, JSON.stringify(btn.widget));
            const bad = nodes.filter((n) => (n.type === 'label' && !(n.fontSize >= 33)) || (n.type === 'button' && !(n.width >= 122 && n.height >= 122)));
            assert.equals('', bad.map((n) => n.name).join(','));
        });
    }

    suite.test('武將名冊直屏每張卡片都有頭像、名字、稀有度、等級，且放得進 1032 寬', () => {
        const row = flat(portraitRoot('general-list-screen')).find((n) => n.name === 'DataList').itemTemplate;
        for (const name of ['AvatarBox', 'Name', 'Rarity', 'Level']) assert.isTrue(row.children.some((c: any) => c.name === name), name);
        // 卡底鋪滿整張卡，不算內容
        for (const c of row.children.filter((n: any) => n.name !== 'CardPlate')) assert.isTrue(c.widget.left + c.width <= 1012 && c.widget.top + c.height <= row.height, c.name);
    });

    for (const screenId of ['clan-shrine-screen', 'honor-wall-panel-screen', 'wish-altar-screen']) {
        suite.test(`${screenId} 直屏：字至少 34、按鈕至少 120 高`, () => {
            const nodes = flat(portraitRoot(screenId));
            const badLabels = nodes.filter((n) => n.type === 'label' && !(n.fontSize >= 34)).map((n) => n.name);
            const badButtons = nodes.filter((n) => n.type === 'button' && !(n.height >= 120)).map((n) => n.name);
            assert.equals('', [...badLabels, ...badButtons].join(','));
        });
    }
    return suite;
}
