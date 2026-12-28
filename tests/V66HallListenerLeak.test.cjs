'use strict';
// node --test tests/V66HallListenerLeak.test.cjs
// v66 頂欄資源點擊（PROG-2-12786）：進出大廳多次後監聽數不增加；離開大廳時圖集有釋放。
// 注意：本檔只是寫好的測試碼，尚未執行（使用者打包中，CPU 滿載）。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
require('ts-node').register({ transpileOnly: true, project: path.join(ROOT, 'tsconfig.test.json') });
const recv = require(path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'V66ResTapReceiver.ts'));

const SCRIPTS = path.join(ROOT, 'assets', 'scripts', 'ui');
const read = (rel) => fs.readFileSync(path.join(SCRIPTS, rel), 'utf8');

/** mock 事件匯流排：計數目前掛著的監聽數；取消函式只生效一次。 */
function makeMockBus() {
    const live = new Map(); // name -> Set<fn>
    let count = 0;
    return {
        on(name, fn) {
            if (!live.has(name)) live.set(name, new Set());
            live.get(name).add(fn);
            count++;
            let done = false;
            return () => {
                if (done) return;
                done = true;
                if (live.get(name)?.delete(fn)) count--;
            };
        },
        count: () => count,
        emit(name, payload) {
            for (const fn of [...(live.get(name) ?? [])]) fn(payload);
        },
    };
}

/** 模擬一次「進大廳 → 掛監聽 → 離開大廳 → 取消監聽」。 */
function enterAndLeaveHall(bus, openCalls) {
    const offs = recv.bindV66ResTapReceiver(bus, { openGranary: () => openCalls.n++ }, () => true);
    // 對應 LobbyHallScreenBinder.releaseV66ResTap：逐一呼叫後清空
    for (const off of offs) off();
}

test('進出大廳 20 次後，監聽數回到基準（0），不增加', () => {
    const bus = makeMockBus();
    const openCalls = { n: 0 };
    const baseline = bus.count();
    for (let i = 0; i < 20; i++) {
        enterAndLeaveHall(bus, openCalls);
        assert.strictEqual(bus.count(), baseline, `第 ${i + 1} 次進出後監聽數應回到基準`);
    }
    assert.strictEqual(bus.count(), baseline);
});

test('控制組：不取消時每次進大廳都會多一組監聽（證明計數器有效）', () => {
    const bus = makeMockBus();
    const openCalls = { n: 0 };
    for (let i = 0; i < 20; i++) recv.bindV66ResTapReceiver(bus, { openGranary: () => openCalls.n++ }, () => true);
    assert.strictEqual(bus.count(), 20);
});

test('取消後事件不再觸發糧倉開啟', () => {
    const bus = makeMockBus();
    const openCalls = { n: 0 };
    const offs = recv.bindV66ResTapReceiver(bus, { openGranary: () => openCalls.n++ }, () => true);
    bus.emit(recv.V66_RES_TAP_GRAIN, {});
    assert.strictEqual(openCalls.n, 1);
    for (const off of offs) off();
    bus.emit(recv.V66_RES_TAP_GRAIN, {});
    assert.strictEqual(openCalls.n, 1, '取消後不應再開糧倉');
});

test('取消函式重複呼叫不會把計數扣成負數', () => {
    const bus = makeMockBus();
    const offs = recv.bindV66ResTapReceiver(bus, { openGranary: () => {} }, () => true);
    for (const off of offs) { off(); off(); }
    assert.strictEqual(bus.count(), 0);
});

test('圖集釋放：離開大廳時呼叫 releaseByTag(V66_FLOW_ATLAS_TAG)，且不 destroy 共用圖', () => {
    const src = read('core/V66TopResTapView.ts');
    const m = src.match(/export function releaseV66TopResAtlas\(\): void \{([\s\S]*?)\n\}/);
    assert.ok(m, '應有 releaseV66TopResAtlas 匯出函式');
    assert.match(m[1], /releaseByTag\(V66_FLOW_ATLAS_TAG\)/);
    assert.doesNotMatch(m[1], /destroy/);
});

test('離開大廳流程有呼叫監聽釋放與圖集釋放（LobbyScene 對得上）', () => {
    const scene = read('scenes/LobbyScene.ts');
    assert.match(scene, /this\._lobbyHall\?\.releaseV66ResTap\(\);/);
    assert.match(scene, /releaseV66TopResAtlas\(\);/);
    assert.match(scene, /import \{ mountV66TopRes, releaseV66TopResAtlas \} from '\.\.\/core\/V66TopResTapView';/);
});

test('LobbyHallScreenBinder 提供 releaseV66ResTap 並逐一呼叫取消函式', () => {
    const src = read('core/LobbyHallScreenBinder.ts');
    const m = src.match(/releaseV66ResTap\(\): void \{([\s\S]*?)\n    \}/);
    assert.ok(m, '應有 releaseV66ResTap 方法');
    assert.match(m[1], /for \(const off of offs\) off\(\);/);
    assert.match(m[1], /this\._v66ResTapOff = null;/);
});
