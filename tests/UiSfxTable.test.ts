/**
 * UiSfxTable.test.ts — 非戰場音效表：key 留空靜默、未知 key 不丟例外、稀有度對應（非戰場音效掛點）
 */
import { assert, TestSuite } from './TestRunner';
import { installUiClickSfx } from '../assets/scripts/core/systems/UiClickSfx';
import { createClipLoadTracker, createUiSfxPlayer, uiSfxClipNames, wrapMethodOnce, createIntervalGate, UI_CLICK_MIN_INTERVAL_MS, bestGachaRevealSfxKey, gachaRevealSfxKey, parseUiSfxTable, resolveUiSfx, UI_SFX_TABLE } from '../assets/scripts/core/systems/UiSfxTable';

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

    suite.test('一次點擊只響一次：子類別覆寫後呼叫父類別，父類別的包裝只響一次', () => {
        const { proto } = makeFakeButtonProto();
        const { audio, played } = makeFakeAudio();
        installUiClickSfx(audio, proto, () => 0);
        const child: Record<string, unknown> = Object.create(proto);
        child._onTouchEnded = function (this: unknown) {
            return (proto._onTouchEnded as (this: unknown) => unknown).call(this);
        };
        (child._onTouchEnded as (this: unknown) => unknown).call({ ...pressed });
        assert.equals(1, played.length, '子類別＋父類別呼叫，只能響一聲');
    });

    suite.test('停用中的按鈕不響（enabledInHierarchy=false 或 interactable=false）', () => {
        const { proto, calls } = makeFakeButtonProto();
        const { audio, played } = makeFakeAudio();
        installUiClickSfx(audio, proto, () => 0);
        (proto._onTouchEnded as (this: unknown) => unknown).call({ ...pressed, enabledInHierarchy: false });
        (proto._onTouchEnded as (this: unknown) => unknown).call({ ...pressed, interactable: false });
        assert.equals(0, played.length, '停用不響');
        assert.equals(2, calls.original, '原回呼仍照跑');
    });

    suite.test('拖曳離開按鈕後放手不響（移出時 _pressed 已清掉）', () => {
        const { proto, calls } = makeFakeButtonProto();
        const { audio, played } = makeFakeAudio();
        installUiClickSfx(audio, proto, () => 0);
        // 模擬 Button 的 touch-move：移出範圍即取消按下，放手時 _pressed 為 false
        const dragged = { ...pressed, _pressed: false };
        (proto._onTouchEnded as (this: unknown) => unknown).call(dragged);
        assert.equals(0, played.length, '拖出去放手不響');
        assert.equals(1, calls.original, '原回呼仍照跑');
    });

    suite.test('掃描：專案內覆寫 _onTouchEnded 的檔案都必須接回父類別（否則紅燈）', () => {
        // 僅在 Node 測試環境執行（run-cli）；以函式內 require 避免 Cocos 打包時載入 Node 內建模組
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as typeof import('fs');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const path = require('path') as typeof import('path');
        const root = path.resolve(__dirname, '..', 'assets', 'scripts');
        const exempt = new Set(['UiClickSfx.ts', 'UiSfxTable.ts']);
        const offenders: string[] = [];
        const walk = (dir: string): void => {
            for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, ent.name);
                if (ent.isDirectory()) { walk(full); continue; }
                if (!ent.name.endsWith('.ts') || exempt.has(ent.name)) continue;
                const text = fs.readFileSync(full, 'utf8');
                const overrides = /\b_onTouchEnded\s*(\([^)]*\)\s*\{|=\s*function)/.test(text);
                if (!overrides) continue;
                const chains = /_onTouchEnded\.call\(|super\._onTouchEnded/.test(text);
                if (!chains) offenders.push(path.relative(root, full));
            }
        };
        walk(root);
        assert.equals(0, offenders.length, '覆寫 _onTouchEnded 卻沒接回父類別（點擊音效接不到）：' + offenders.join(', '));
    });

    suite.test('按需載入：未登記的 clip 先觸發載入、當次不響；載好後再點才響', () => {
        const clips = new Map<string, string>();
        const loads: string[] = [];
        const played: string[] = [];
        let pendingDone: Record<string, (clip: unknown) => void> = {};
        const tracker = createClipLoadTracker(
            (name) => clips.has(name),
            (name, done) => { loads.push(name); pendingDone[name] = done; },
            (name, clip) => clips.set(name, String(clip)),
        );
        let t = 0;
        const play = createUiSfxPlayer({
            hasClip: (name) => clips.has(name),
            ensure: (names) => tracker.ensure(names),
            play: (clip) => played.push(clip),
            now: () => t,
        });
        play('ui.click');
        assert.equals(0, played.length);
        assert.equals(1, loads.length);
        assert.equals('sfx_hit_wood', loads[0]);
        // 載入尚未完成時再點：不重複載入
        t = 200; play('ui.click');
        assert.equals(1, loads.length);
        assert.equals(0, played.length);
        pendingDone['sfx_hit_wood']('clip-obj');
        t = 400; play('ui.click');
        assert.equals(1, played.length);
        assert.equals('sfx_hit_wood', played[0]);
    });

    suite.test('按需載入：載入失敗靜默，之後再點會重試', () => {
        const loads: string[] = [];
        const tracker = createClipLoadTracker(
            () => false,
            (name, done) => { loads.push(name); done(null); },
            () => undefined,
        );
        tracker.ensure(['boom']);
        assert.equals(0, tracker.pendingCount());
        tracker.ensure(['boom']);
        assert.equals(2, loads.length);
    });

    suite.test('按需載入：載入丟例外不外洩，pending 清掉', () => {
        const tracker = createClipLoadTracker(
            () => false,
            () => { throw new Error('bundle missing'); },
            () => undefined,
        );
        tracker.ensure(['buff']);
        assert.equals(0, tracker.pendingCount());
    });

    suite.test('同一 clip 同時只載一次（多個 key 共用）', () => {
        const loads: string[] = [];
        const tracker = createClipLoadTracker(
            () => false,
            (name) => { loads.push(name); },
            () => undefined,
        );
        tracker.ensure(['buff', 'buff', 'buff']);
        assert.equals(1, loads.length);
    });

    suite.test('預載名單取自設定表，去重且不含留空 clip', () => {
        const names = uiSfxClipNames();
        assert.equals(true, names.indexOf('sfx_hit_wood') >= 0);
        assert.equals(true, names.indexOf('') < 0);
        const dup = new Set(names).size;
        assert.equals(names.length, dup);
    });

    suite.test('UI 音效播放：80ms 內同 key 只響一次', () => {
        const played: string[] = [];
        let t = 0;
        const play = createUiSfxPlayer({
            hasClip: () => true,
            ensure: () => undefined,
            play: (clip) => played.push(clip),
            now: () => t,
        });
        t = 0; play('ui.click');
        t = 30; play('ui.click');
        t = 100; play('ui.click');
        assert.equals(2, played.length);
    });

    return suite;
}
