/**
 * StreetDeadButtons.test.ts — 大街「按了沒反應」清查（dc-58）
 * 店舖進入頁的行動鈕要有回應；大廳找人／人生檔案被街上流程擋住要說一聲；進大街失敗要拆掉半成品並提示。
 */
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

/* eslint-disable @typescript-eslint/no-explicit-any */
// 用 require：直接 import 會把整棵大街畫面拉進 tsconfig.test 的型別檢查（cc 型別殼不齊）
const { LifeProtoScene } = require('../assets/scripts/ui/life/cocos/LifeProtoScene');
const { LifeStreetEntryButton } = require('../assets/scripts/ui/life/cocos/LifeStreetEntry');
const sceneProto = LifeProtoScene.prototype as any;

async function toastsDuring(run: () => unknown): Promise<string[]> {
    const event = services().event as any;
    const own = Object.prototype.hasOwnProperty.call(event, 'emit');
    const orig = event.emit;
    const out: string[] = [];
    event.emit = (name: string, payload: { message?: string }) => { if (name === 'SHOW_TOAST') out.push(String(payload?.message)); };
    try { await run(); } finally { if (own) event.emit = orig; else delete event.emit; }
    return out;
}

/** 只帶方法會用到的欄位；其餘走原型 */
function fakeScene(extra: Record<string, unknown>): any {
    return Object.assign(Object.create(sceneProto), { t: (k: string) => k }, extra);
}

export function createStreetDeadButtonsSuite(): TestSuite {
    const suite = new TestSuite('StreetDeadButtons 大街按鈕都有回應');

    suite.test('店舖進入頁：行動鈕（打造兵器、買傷藥…）給提示且頁面留著；離開才關', async () => {
        let closed = 0;
        const page = { hide: () => { closed++; }, node: { destroy: () => { closed++; } } };
        const scene = fakeScene({});
        const toasts = await toastsDuring(() => scene.onShopEntryAction('action:0', page));
        assert.equals(1, toasts.length);
        assert.equals('尚未開張', toasts[0]);
        assert.equals(0, closed);
        assert.equals(0, (await toastsDuring(() => scene.onShopEntryAction('leave', page))).length);
        assert.equals(2, closed);
    });

    suite.test('大廳找人：街上流程進行中開不了，要說原因', async () => {
        const scene = fakeScene({ built: true, opts: { visit: {} }, findBlocked: () => true });
        let ok = true;
        const toasts = await toastsDuring(() => { ok = scene.openFindPerson(); });
        assert.isFalse(ok);
        assert.equals(1, toasts.length);
    });

    suite.test('大廳開人生檔案：被擋住也要說原因', async () => {
        const scene = fakeScene({ built: true, findBlocked: () => true });
        let ok = true;
        const toasts = await toastsDuring(() => { ok = scene.openLifeProfile('zhang-fei'); });
        assert.isFalse(ok);
        assert.equals(1, toasts.length);
    });

    suite.test('進大街失敗：半成品拆掉、入口可再按、有提示', async () => {
        let destroyed = 0;
        let asked = 0;
        const canvas = {
            // 第一次是「是否已經開著」，之後回傳半成品
            getChildByName: () => (asked++ === 0 ? null : { destroy: () => { destroyed++; } }),
            get isValid(): boolean { throw new Error('boom'); },
        };
        const button = Object.assign(Object.create(LifeStreetEntryButton.prototype as any), { opened: false, canvas, node: { active: true } });
        const warn = console.warn;
        console.warn = () => undefined;
        let toasts: string[] = [];
        try { toasts = await toastsDuring(() => button.openStreet()); } finally { console.warn = warn; }
        assert.equals(1, destroyed);
        assert.isFalse(button.opened);
        assert.equals(1, toasts.length);
    });

    return suite;
}
