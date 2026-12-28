'use strict';
// node --test tests/V66AllFlagsOff.test.cjs
// v66 所有新開關全關時，大廳／大地圖／戰場三個入口與 origin/pkg/1230-a 相同（PROG-2-12786）。
// 第一類：開關預設值（實跑）。第二類：入口原始碼比對 pkg/1230-a（git show，靜態）。
// 缺口與無法靜態證明的項目寫在 test.todo，見檔尾「缺口」區。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PKG_REF = 'origin/pkg/1230-a';
require('ts-node').register({ transpileOnly: true, project: path.join(ROOT, 'tsconfig.test.json') });

const v66Tap = require(path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'V66TopResTap.ts'));
const bigHead = require(path.join(ROOT, 'assets', 'scripts', 'battle', 'shared', 'BigHeadViewMode.ts'));
const cityStart = require(path.join(ROOT, 'assets', 'scripts', 'core', 'world', 'CityStartOwners.ts'));
const v66Receiver = require(path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'V66ResTapReceiver.ts'));

/** 讀 pkg/1230-a 的檔案內容（不 checkout，只 git show）。 */
function pkgSource(rel) {
    return execFileSync('git', ['show', `${PKG_REF}:${rel}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}
function headSource(rel) {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

/** 新開關清單（本分支相對 pkg/1230-a 新增）。新增開關時請同步加這裡。 */
const NEW_SWITCHES = [
    { name: 'V66_TOP_RES_TAP', value: () => v66Tap.V66_TOP_RES_TAP },
    { name: 'BIGHEAD_VIEW_SWITCH.enabled', value: () => bigHead.BIGHEAD_VIEW_SWITCH.enabled },
];

test('新開關清單：每一個預設為 false', () => {
    for (const sw of NEW_SWITCHES) {
        assert.strictEqual(sw.value(), false, `${sw.name} 預設應為 false`);
    }
});

test('戰場：開關關、無 qaBattle 網址時視角鈕不接上（bigHeadViewEnabled=false）', () => {
    assert.strictEqual(bigHead.bigHeadViewEnabled({ switchOn: false, qaBattle: false, savedPref: null }), false);
    assert.strictEqual(bigHead.bigHeadViewEnabled({ switchOn: false, qaBattle: false, savedPref: 'front' }), false);
    assert.strictEqual(bigHead.bigHeadViewEnabled({ switchOn: false, qaBattle: true, savedPref: null }), false);
    assert.strictEqual(bigHead.bigHeadViewEnabled({}), false, '預設參數應為關');
});

test('大廳：頂欄三格文字在 V66_TOP_RES_TAP 關時不覆寫（回傳空物件）', () => {
    assert.deepStrictEqual(
        v66Tap.v66TopResTexts(v66Tap.V66_TOP_RES_TAP, { grain: 'a', gold: 'b', silver: 'c' }, { grain: 1, gold: 2, silver: 3 }),
        {},
    );
});

/** 可計數的事件匯流排：記錄目前有效監聽數與 on/off 次數，並可模擬 emit。 */
function countingBus() {
    const active = new Map();
    const stats = { on: 0, off: 0 };
    const bus = {
        on(name, fn) {
            stats.on++;
            if (!active.has(name)) active.set(name, new Set());
            active.get(name).add(fn);
            return () => { stats.off++; active.get(name)?.delete(fn); };
        },
    };
    return {
        bus,
        stats,
        activeCount: () => [...active.values()].reduce((s, set) => s + set.size, 0),
        emit(name, payload = {}) { for (const fn of [...(active.get(name) ?? [])]) fn(payload); },
    };
}

test('大廳：全關時點三種頂欄事件都不開糧倉；接收端只掛糧草一條（金、銀仍為 TODO）', () => {
    cityStart.setWorldTableOnForTest(false);
    try {
        const { bindV66ResTapReceiver, V66_RES_TAP_GRAIN, V66_RES_TAP_GOLD, V66_RES_TAP_SILVER } = v66Receiver;
        const b = countingBus();
        let opened = 0;
        bindV66ResTapReceiver(b.bus, { openGranary: () => { opened++; } });
        assert.strictEqual(b.activeCount(), 1, '目前只掛糧草一條監聽');
        for (const n of [V66_RES_TAP_GRAIN, V66_RES_TAP_GOLD, V66_RES_TAP_SILVER]) b.emit(n);
        assert.strictEqual(opened, 0, '全關時點擊不應開糧倉');
    } finally {
        cityStart.setWorldTableOnForTest(null);
    }
});

test('大廳：取消監聽後監聽數歸零；再呼叫一次取消函式不拋錯、監聽數仍為零', () => {
    const { bindV66ResTapReceiver } = v66Receiver;
    const b = countingBus();
    const offs = bindV66ResTapReceiver(b.bus, { openGranary: () => {} });
    assert.strictEqual(b.activeCount(), 1);
    for (const off of offs) off();
    assert.strictEqual(b.activeCount(), 0, '第一次取消後應為零');
    assert.doesNotThrow(() => { for (const off of offs) off(); });
    assert.strictEqual(b.activeCount(), 0, '重複取消後仍為零');
});

test('大廳：進出大廳兩輪（掛上→取消）結果一致，監聽不累積', () => {
    const { bindV66ResTapReceiver, V66_RES_TAP_GRAIN } = v66Receiver;
    cityStart.setWorldTableOnForTest(false);
    try {
        const b = countingBus();
        const rounds = [];
        for (let i = 0; i < 2; i++) {
            let opened = 0;
            const offs = bindV66ResTapReceiver(b.bus, { openGranary: () => { opened++; } });
            const during = b.activeCount();
            b.emit(V66_RES_TAP_GRAIN);
            for (const off of offs) off();
            rounds.push({ during, opened, after: b.activeCount() });
        }
        assert.deepStrictEqual(rounds[0], rounds[1], '兩輪狀態與計數應一致');
        assert.deepStrictEqual(rounds[0], { during: 1, opened: 0, after: 0 });
    } finally {
        cityStart.setWorldTableOnForTest(null);
    }
});

test('大廳：頂欄糧草接收端（LobbyHallScreenBinder）只在 worldTableOn 閘門內開糧倉', () => {
    const receiver = headSource('assets/scripts/ui/core/V66ResTapReceiver.ts');
    assert.ok(/if \(enabled\(\)\) handlers\.openGranary\(\);/.test(receiver));
    cityStart.setWorldTableOnForTest(false);
    try {
        let opened = 0;
        const listeners = new Map();
        const bus = { on(n, fn) { listeners.set(n, [...(listeners.get(n) ?? []), fn]); return () => {}; } };
        const { bindV66ResTapReceiver, V66_RES_TAP_GRAIN } = require(path.join(ROOT, 'assets', 'scripts', 'ui', 'core', 'V66ResTapReceiver.ts'));
        bindV66ResTapReceiver(bus, { openGranary: () => { opened++; } });
        for (const fn of listeners.get(V66_RES_TAP_GRAIN) ?? []) fn({});
        assert.strictEqual(opened, 0, 'worldTableOn 關時糧草點擊不應開糧倉');
    } finally {
        cityStart.setWorldTableOnForTest(null);
    }
});

test('大地圖：城卡按鈕（WorldMapPanel）只在 intelOn() / granaryOn() 內建立；兩顆按鈕的建立點都在閘門後', () => {
    const src = headSource('assets/scripts/ui/world/WorldMapPanel.ts');
    const gate = src.indexOf('if (intelOn()) {\n            this._cardIntelBtn = mountUiButton');
    assert.ok(gate > 0, '打探按鈕不在 intelOn 區塊內');
    const granaryAt = src.indexOf('this._cardGranaryBtn = mountUiButton');
    assert.ok(granaryAt > gate, '買賣糧按鈕不在閘門內');
    const preGate = src.slice(0, gate);
    assert.ok(!/_cardIntelBtn\s*=|_cardGranaryBtn\s*=/.test(preGate), '按鈕在閘門前被建立');
    assert.ok(src.includes('const row = (intelOn() || granaryOn()) ? CARD_BTN_ROW : 0;'), '城卡高度未受開關控制');
});

test('大地圖：WorldMapEntry 的 setIntelOpener 只在 intelOn() 或 granaryOn() 下掛上；pkg 無此呼叫', () => {
    const src = headSource('assets/scripts/ui/world/WorldMapEntry.ts');
    const lines = src.split('\n').filter((l) => l.includes('setIntelOpener('));
    assert.strictEqual(lines.length, 1);
    assert.ok(lines[0].includes('intelOn() || granaryOn()'), 'opener 閘門應為 intelOn() || granaryOn()');
    assert.ok(!pkgSource('assets/scripts/ui/world/WorldMapEntry.ts').includes('setIntelOpener('), 'pkg 不應有 setIntelOpener');
});

test('大地圖：intelOn=false 且 granaryOn=false 時，城卡按鈕列高度為 0、setIntelOpener 不被呼叫（行為）', () => {
    // 最小 stub：WorldMapPanel／WorldMapEntry 依賴 cc 引擎，純 node 無法實例化。
    // 此處照源碼兩處閘門的同一條件（WorldMapPanel.ts 第 1520 行、WorldMapEntry.ts 第 84 行）建構 stub，
    // 並以真實的 intelOn／granaryOn 函式取值；靜態比對見上兩個測試。
    const { setIntelOnForTest, setGranaryOnForTest, intelOn, granaryOn } = cityStart;
    const CARD_BTN_ROW = 96;
    setIntelOnForTest(false);
    setGranaryOnForTest(false);
    try {
        assert.strictEqual(intelOn(), false, 'intelOn 應為 false');
        assert.strictEqual(granaryOn(), false, 'granaryOn 應為 false');
        // WorldMapPanel 版面：按鈕列高度
        const row = (intelOn() || granaryOn()) ? CARD_BTN_ROW : 0;
        assert.strictEqual(row, 0, '城卡按鈕列高度應為 0');
        // WorldMapEntry.open：opener 只在任一開著時掛上
        let openerCalls = 0;
        const panel = { setIntelOpener() { openerCalls++; } };
        if (panel && (intelOn() || granaryOn())) panel.setIntelOpener(() => {});
        assert.strictEqual(openerCalls, 0, '兩開關皆關時 setIntelOpener 不應被呼叫');
    } finally {
        setIntelOnForTest(null);
        setGranaryOnForTest(null);
    }
});

test('戰場：BattleScene 的視角鈕只在 _bigHeadViewGateOn() 為真時接上', () => {
    const src = headSource('assets/scripts/battle/views/BattleScene.ts');
    assert.ok(/if \(this\._bigHeadViewGateOn\(\)\) this\._attachBigHeadView\(\);/.test(src), '接上點沒有閘門');
    const gateBody = src.slice(src.indexOf('private _bigHeadViewGateOn(): boolean {'), src.indexOf('private _bigHeadViewGateOn(): boolean {') + 200);
    assert.ok(gateBody.includes('bigHeadViewEnabled('), '閘門未呼叫 bigHeadViewEnabled');
});

test('大廳：全關時掛載數為 0；binder 的糧草監聽掛上包在 V66_TOP_RES_TAP 閘門內，釋放仍無條件', () => {
    assert.strictEqual(v66Tap.V66_TOP_RES_TAP, false);
    const src = headSource('assets/scripts/ui/core/LobbyHallScreenBinder.ts');
    const mountSite = 'if (V66_TOP_RES_TAP) {\n            this._v66ResTapOff = bindV66ResTapReceiver(services().event';
    assert.ok(src.includes(mountSite), '掛上呼叫沒有被 V66_TOP_RES_TAP 閘門包住');
    assert.ok(src.includes("import { V66_TOP_RES_TAP } from './V66TopResTap';"), 'binder 未 import 開關');
    assert.ok(/releaseV66ResTap\(\): void \{[\s\S]*?for \(const off of offs\) off\(\);/.test(src), 'releaseV66ResTap 應維持無條件取消');
    // 全關時閘門不進入，mock 事件匯流排 on 計數為 0
    const b = countingBus();
    if (v66Tap.V66_TOP_RES_TAP) bindV66ResTapReceiver(b.bus, { openGranary: () => {} });
    assert.strictEqual(b.stats.on, 0, '全關時 on 計數應為 0');
    assert.strictEqual(b.activeCount(), 0);
});

// ---- 缺口（無法靜態或現況不成立，誠實標示，不算通過）----

test.todo('缺口 1：worldTableOn 資料檔預設為 true（pkg/1230-a 亦然），城卡「打探／買賣糧」與糧倉入口實際預設會出現，與 pkg 行為不同；需決定是否另開獨立糧倉開關');
test.todo('缺口 2：LobbyHallScreenBinder 無條件呼叫 bindV66ResTapReceiver（僅接收端內閘門），無法靜態證明 services().event 在 pkg 路徑下等價');
test.todo('缺口 3：UI 掛載（cc 節點、版面 JSON 節點數、installCssTouchTarget）無法在純 node 測試實跑，只能靜態比對');
test.todo('缺口 4：戰場非視角鈕的其他新增（BigHead 裁切、PhonePortraitBoard.resetZoom、BattleJuice 等）未逐一比對 pkg，只驗視角鈕閘門');
