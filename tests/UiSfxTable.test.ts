/**
 * UiSfxTable.test.ts — 非戰場音效表：key 留空靜默、未知 key 不丟例外、稀有度對應（非戰場音效掛點）
 */
import { assert, TestSuite } from './TestRunner';
import { createIntervalGate, UI_CLICK_MIN_INTERVAL_MS, bestGachaRevealSfxKey, gachaRevealSfxKey, parseUiSfxTable, resolveUiSfx, UI_SFX_TABLE } from '../assets/scripts/core/systems/UiSfxTable';

export function createUiSfxTableSuite(): TestSuite {
    const suite = new TestSuite('UiSfxTable (非戰場音效表 key 留空靜默)');

    suite.test('設定檔含全套非戰場 key', () => {
        const keys = ['ui.click', 'gacha.reveal.r', 'gacha.reveal.sr', 'gacha.reveal.ssr', 'item.acquire', 'shop.buy',
            'salary.pay', 'season.change', 'nurture.practice.success', 'nurture.practice.fail', 'nurture.level.up'];
        for (const key of keys) assert.equals(true, key in UI_SFX_TABLE, `缺 key: ${key}`);
    });

    suite.test('clip 留空＝靜默（resolve 回 null，不丟例外）', () => {
        assert.equals(null, resolveUiSfx('nurture.practice.fail'));
        assert.equals(null, resolveUiSfx('x', parseUiSfxTable({ sfx: { x: { clip: '  ', volume: 1 } } })));
    });

    suite.test('未知 key 回 null 不丟例外', () => {
        assert.equals(null, resolveUiSfx('no.such.key'));
        assert.equals(null, resolveUiSfx(''));
    });

    suite.test('有 clip 的 key 回傳 clip 與音量', () => {
        const entry = resolveUiSfx('gacha.reveal.ssr');
        assert.equals('boom', entry?.clip ?? '');
        assert.equals(0.45, entry?.volume ?? -1);
    });

    suite.test('解析容錯：壞條目忽略、音量夾在 0~1、缺欄位給預設', () => {
        const table = parseUiSfxTable({ sfx: { a: { clip: ' x ', volume: 3 }, b: null, c: 'bad', d: { volume: 'no' } } });
        assert.equals('x', table.a.clip);
        assert.equals(1, table.a.volume);
        assert.equals(undefined, table.b);
        assert.equals(undefined, table.c);
        assert.equals('', table.d.clip);
        assert.equals(1, table.d.volume);
        assert.equals(0, Object.keys(parseUiSfxTable(null)).length);
    });

    suite.test('gacha 稀有度對應：SSR / SR / R，未知視為 R', () => {
        assert.equals('gacha.reveal.ssr', gachaRevealSfxKey('SSR'));
        assert.equals('gacha.reveal.sr', gachaRevealSfxKey('sr'));
        assert.equals('gacha.reveal.r', gachaRevealSfxKey('R'));
        assert.equals('gacha.reveal.r', gachaRevealSfxKey(undefined));
    });

    suite.test('十連只取最高稀有度一次', () => {
        assert.equals('gacha.reveal.sr', bestGachaRevealSfxKey(['R', 'SR', 'R']));
        assert.equals('gacha.reveal.ssr', bestGachaRevealSfxKey(['R', 'SSR', 'SR']));
        assert.equals('gacha.reveal.r', bestGachaRevealSfxKey([]));
    });

    suite.test('連點節流：80ms 內第二次不通過，之後放行', () => {
        const gate = createIntervalGate(UI_CLICK_MIN_INTERVAL_MS);
        assert.equals(true, gate(1000));
        assert.equals(false, gate(1040));
        assert.equals(false, gate(1079));
        assert.equals(true, gate(1080));
        assert.equals(false, gate(1100));
    });

    return suite;
}
