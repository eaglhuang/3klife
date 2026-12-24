/**
 * UIPaletteEntry.test.ts — 三風格色票入口（頁面 → A／B／C 對照、疊到 design tokens）
 */
import { assert, TestSuite } from './TestRunner';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
    findMissingPaletteFields, overlayPaletteTokens, parsePaletteFile, resolvePaletteForScreen, type PaletteFile,
} from '../assets/scripts/ui/core/UIPalette';

const cc = require('cc');
const { UISpecLoader } = require('../assets/scripts/ui/core/UISpecLoader');

function withResourceIndex<T>(known: string[] | null, run: () => Promise<T>): Promise<T> {
    const original = cc.resources.getInfoWithPath;
    if (known === null) delete cc.resources.getInfoWithPath;
    else cc.resources.getInfoWithPath = (path: string) => (known.includes(path) ? { path } : null);
    return run().finally(() => {
        if (original === undefined) delete cc.resources.getInfoWithPath;
        else cc.resources.getInfoWithPath = original;
    });
}

function fakeResourceManager(data: Record<string, unknown>) {
    return {
        loadJson: async (path: string) => {
            if (!(path in data)) throw new Error(`missing ${path}`);
            return data[path];
        },
    };
}

const shippedRaw: unknown = JSON.parse(
    readFileSync(join(__dirname, '../assets/resources/ui-spec/ui-palette.json'), 'utf8'),
);

function enabledFile(): PaletteFile {
    const parsed = parsePaletteFile({
        enabled: true,
        screens: { 'demo-shop-screen': 'B', 'demo-stats-screen': 'A', 'demo-bad-screen': 'D' },
        styles: {
            A: { 名稱: '青綠山水', 主色: ['#2f7a74 石綠'], 材質: '絹布', 底圖: null },
            B: { 名稱: '夜宴琉璃', 主色: ['#0b1233 深靛夜色'], 材質: '琉璃', 底圖: null },
        },
    });
    if (!parsed) throw new Error('fixture parse failed');
    return parsed;
}

export function createUIPaletteEntrySuite(): TestSuite {
    const suite = new TestSuite('UIPaletteEntry');

    suite.test('非物件輸入解析為 null；缺 enabled 視為未啟用', () => {
        assert.equals(null, parsePaletteFile(null));
        assert.equals(null, parsePaletteFile('ui-palette'));
        const parsed = parsePaletteFile({ screens: {}, styles: {} });
        assert.equals(false, parsed?.enabled ?? true);
    });

    suite.test('未啟用時任何畫面都不套色票（預設行為不變）', () => {
        const parsed = parsePaletteFile({ enabled: false, screens: { 'demo-shop-screen': 'B' }, styles: { B: { 名稱: '夜宴琉璃' } } });
        assert.equals(null, resolvePaletteForScreen(parsed, 'demo-shop-screen'));
        assert.equals(null, resolvePaletteForScreen(null, 'demo-shop-screen'));
    });

    suite.test('啟用後依頁面對照取得風格；無效代號與未對照的畫面回 null', () => {
        const file = enabledFile();
        const shop = resolvePaletteForScreen(file, 'demo-shop-screen');
        assert.equals('B', shop?.styleId ?? '');
        assert.equals('夜宴琉璃', shop?.style.名稱 ?? '');
        assert.equals(null, resolvePaletteForScreen(file, 'demo-bad-screen'));
        assert.equals(null, resolvePaletteForScreen(file, 'demo-unknown-screen'));
        assert.equals(null, resolvePaletteForScreen(file, 'constructor'));
    });

    suite.test('疊色票只加 palette 欄位，不修改 base 物件', () => {
        const base = { colors: { primary: '#B22222' } };
        const resolved = resolvePaletteForScreen(enabledFile(), 'demo-stats-screen');
        if (!resolved) throw new Error('expected A palette');
        const merged = overlayPaletteTokens(base, resolved);
        assert.equals('A', merged.palette.styleId);
        assert.equals('#B22222', merged.colors.primary);
        assert.equals(false, 'palette' in base);
    });

    suite.test('隨附的 ui-palette.json 未啟用、未對照任何畫面', () => {
        const file = parsePaletteFile(shippedRaw);
        assert.equals(false, file?.enabled ?? true);
        assert.equals(null, resolvePaletteForScreen(file, 'lobby-hall-screen'));
    });

    suite.test('缺欄位清單：三風格的底圖目前皆未給值（來源 tokens.json 沒有底圖）', () => {
        const file = parsePaletteFile(shippedRaw);
        if (!file) throw new Error('shipped palette must parse');
        assert.equals('A.底圖,B.底圖,C.底圖', findMissingPaletteFields(file).join(','));
    });

    suite.test('loader：啟用且對照時 loadDesignTokensForScreen 帶上 palette，全域 token 保留', async () => {
        const base = { colors: { primary: '#B22222' }, typography: {} };
        const rm = fakeResourceManager({
            'ui-spec/ui-design-tokens': base,
            'ui-spec/ui-palette': {
                enabled: true,
                screens: { 'demo-shop-screen': 'B' },
                styles: { B: { 名稱: '夜宴琉璃', 材質: '琉璃' } },
            },
        });
        const loader = new UISpecLoader(rm);
        const tokens: any = await withResourceIndex(['ui-spec/ui-palette'], () => loader.loadDesignTokensForScreen('demo-shop-screen'));
        assert.equals('B', tokens.palette.styleId);
        assert.equals('#B22222', tokens.colors.primary);
        assert.equals(false, 'palette' in base);
    });

    suite.test('loader：沒有色票檔或畫面未對照時回傳與全域 token 同一個物件', async () => {
        const base = { colors: { primary: '#B22222' } };
        const rm = fakeResourceManager({ 'ui-spec/ui-design-tokens': base });
        const loader = new UISpecLoader(rm);
        const tokens = await withResourceIndex([], () => loader.loadDesignTokensForScreen('demo-shop-screen'));
        assert.equals(true, tokens === base);
    });

    return suite;
}
