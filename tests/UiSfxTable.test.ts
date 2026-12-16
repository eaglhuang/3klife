/**
 * UiSfxTable.test.ts — 非戰場音效表：key 留空靜默、未知 key 不丟例外、稀有度對應（非戰場音效掛點）
 */
import { assert, TestSuite } from './TestRunner';
import { installUiClickSfx } from '../assets/scripts/core/systems/UiClickSfx';
import { wrapMethodOnce, createIntervalGate, UI_CLICK_MIN_INTERVAL_MS, bestGachaRevealSfxKey, gachaRevealSfxKey, parseUiSfxTable, resolveUiSfx, UI_SFX_TABLE } from '../assets/scripts/core/systems/UiSfxTable';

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

    function makeFakeButtonProto() {
        const calls = { original: 0, sfx: 0, onCalls: 0 };
        const proto: Record<string, unknown> = {
            _onTouchEnded(this: unknown) { calls.original++; return 'orig'; },
            on() { calls.onCalls++; },
        };
        return { proto, calls };
    }
    function makeFakeAudio(throwOnPlay = false) {
        const played: string[] = [];
        return {
            played,
            audio: { playUiSfx(key: string) { if (throwOnPlay) throw new Error('boom'); played.push(key); } } as unknown as Parameters<typeof installUiClickSfx>[0],
        };
    }
    const pressed = { _pressed: true, interactable: true, enabledInHierarchy: true };

    suite.test('UI 點擊：只包 Button 原型方法，不在任何節點上呼叫 on', () => {
        const { proto, calls } = makeFakeButtonProto();
        const { audio } = makeFakeAudio();
        installUiClickSfx(audio, proto, () => 0);
        assert.equals(0, calls.onCalls);
    });

    suite.test('UI 點擊：重複安裝只包一次', () => {
        const { proto, calls } = makeFakeButtonProto();
        const { audio, played } = makeFakeAudio();
        installUiClickSfx(audio, proto, () => 0);
        installUiClickSfx(audio, proto, () => 0);
        (proto._onTouchEnded as (this: unknown) => unknown).call(pressed);
        assert.equals(1, calls.original);
        assert.equals(1, played.length);
    });

    suite.test('UI 點擊：停用或未按下的按鈕不播音效，但原回呼照跑', () => {
        const { proto, calls } = makeFakeButtonProto();
        const { audio, played } = makeFakeAudio();
        installUiClickSfx(audio, proto, () => 0);
        const fn = proto._onTouchEnded as (this: unknown) => unknown;
        fn.call({ ...pressed, enabledInHierarchy: false });
        fn.call({ ...pressed, interactable: false });
        fn.call({ ...pressed, _pressed: false });
        assert.equals(3, calls.original);
        assert.equals(0, played.length);
    });

    suite.test('UI 點擊：音效丟例外時按鈕回呼仍執行且回傳值不變', () => {
        const { proto, calls } = makeFakeButtonProto();
        const { audio } = makeFakeAudio(true);
        installUiClickSfx(audio, proto, () => 0);
        const result = (proto._onTouchEnded as (this: unknown) => unknown).call(pressed);
        assert.equals(1, calls.original);
        assert.equals('orig', result);
    });

    suite.test('UI 點擊：80ms 內連點只響一次', () => {
        const { proto } = makeFakeButtonProto();
        const { audio, played } = makeFakeAudio();
        let t = 1000;
        installUiClickSfx(audio, proto, () => t);
        const fn = proto._onTouchEnded as (this: unknown) => unknown;
        fn.call(pressed);
        t = 1050; fn.call(pressed);
        t = 1100; fn.call(pressed);
        assert.equals(2, played.length);
    });

    suite.test('wrapMethodOnce：目標沒有該方法時不包', () => {
        assert.equals(false, wrapMethodOnce({}, '_onTouchEnded', () => true, () => undefined));
    });

    return suite;
}
