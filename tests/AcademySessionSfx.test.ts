/**
 * AcademySessionSfx.test.ts — 修業頁自己播訓練音效（原由舊宿主播）
 * 用替身記錄播放的音效鍵：成功、大成功（彩圈）、失敗；重畫、跳過不重播；進頁舊結果不播。
 */
import './register-cc-test-stub';
import { TestSuite, assert } from './TestRunner';
import { assetManager, Node } from 'cc';
import { AcademySessionSfx } from '../assets/scripts/ui/coreux/AcademySessionSfx';
import { openAcademySessionPage, type AcademySessionPageHost } from '../assets/scripts/ui/coreux/AcademySessionPage';
import type { IAcademyTrainFx } from '../assets/scripts/core/systems/nurture/AcademyCoursePlacement';

const fxOf = (turn: number, over: Partial<IAcademyTrainFx> = {}): IAcademyTrainFx =>
    ({ turn, stat: 'str', failed: false, rainbow: false, rainbowCount: 0, setback: false, bondChanges: [], ...over }) as unknown as IAcademyTrainFx;

function recorder() {
    const played: string[] = [];
    return {
        played,
        audio: { hasClip: () => true, registerClip: () => undefined, playSfx: (name: string, volume?: number) => { played.push(`${name}@${volume}`); } },
    };
}

/** 重畫一次：UxPage 換成只呼叫版面函式的替身 */
function openPage(initial: IAcademyTrainFx | null) {
    const r = recorder();
    const state = { last: initial, draw: (): void => undefined, press: (_a: string): void => undefined };
    const host: AcademySessionPageHost = {
        load: () => ({ seasonNo: 1, currentWeek: 1, mentorName: null, dialogue: '', canTrain: true, canRest: true }),
        lookup: () => undefined,
        onAct: () => undefined,
        onLeave: () => undefined,
        lastTrain: () => state.last,
        audio: r.audio,
    };
    openAcademySessionPage(new Node('root'), host, true, ((_p: unknown, _n: string, draw: (size: unknown) => unknown, press: (a: string) => void) => {
        const node = new Node('AcademySessionPage');
        state.draw = () => { draw({ width: 1920, height: 1080, portrait: false, insets: { left: 0, right: 0, top: 0, bottom: 0 } }); };
        state.press = press;
        return { node, show: () => undefined, hide: () => undefined, render: state.draw };
    }) as never);
    return { ...r, state };
}

export function createAcademySessionSfxSuite(): TestSuite {
    const suite = new TestSuite('AcademySessionSfx (修業頁訓練音效)');

    suite.test('三種結果各自的音效鍵與音量：成功、大成功（彩圈）、失敗', () => {
        const r = recorder();
        const sfx = new AcademySessionSfx(r.audio, null);
        sfx.sync(fxOf(1));
        assert.equals('buff@0.7', r.played.join());
        r.played.length = 0;
        sfx.sync(fxOf(2, { rainbow: true, rainbowCount: 2 }));
        assert.equals('ult_c_burst@1,tactic_heal_sparkle@1', r.played.join());
        r.played.length = 0;
        sfx.sync(fxOf(3, { failed: true, rainbow: true }));
        assert.equals('hurt@0.7', r.played.join());
    });

    suite.test('同一結果重畫不重播；休息清空不出聲，之後新訓練照播；進頁的舊結果不播', () => {
        const r = recorder();
        const sfx = new AcademySessionSfx(r.audio, fxOf(4));
        sfx.sync(fxOf(4));
        assert.equals('', r.played.join());
        sfx.sync(null);
        sfx.sync(fxOf(5));
        sfx.sync(fxOf(5));
        assert.equals('buff@0.7', r.played.join());
    });

    suite.test('修業頁：結果到了播一次；之後重畫、按跳過或加速類動作都不重播', () => {
        const p = openPage(fxOf(2));
        p.state.draw();
        assert.equals('', p.played.join());
        p.state.last = fxOf(3);
        p.state.draw();
        p.state.draw();
        p.state.press('noop');
        p.state.press('help');
        p.state.press('help');
        assert.equals('buff@0.7', p.played.join());
    });

    suite.test('預載只取演出用的 4 個 clip；載入中重畫不重複請求，失敗後可再試', () => {
        const manager = assetManager as unknown as { loadBundle?: unknown };
        const original = manager.loadBundle;
        const names: string[] = [];
        const callbacks: ((err: unknown, bundle: unknown) => void)[] = [];
        manager.loadBundle = (_n: string, cb: (err: unknown, bundle: unknown) => void) => { callbacks.push(cb); };
        try {
            const sfx = new AcademySessionSfx({ hasClip: () => false, registerClip: (name) => { names.push(name); }, playSfx: () => undefined }, null);
            sfx.sync(null);
            sfx.sync(null);
            assert.equals(1, callbacks.length);
            callbacks[0](new Error('x'), null);
            sfx.sync(null);
            assert.equals(2, callbacks.length);
            callbacks[1](null, { load: (p: string, _t: unknown, done: (e: unknown, c: unknown) => void) => done(null, { p }) });
            assert.equals('ult_c_burst,tactic_heal_sparkle,buff,hurt', names.join());
        } finally {
            manager.loadBundle = original;
        }
    });

    return suite;
}
