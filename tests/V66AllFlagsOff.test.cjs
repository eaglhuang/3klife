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

test('大廳：LobbyScene 的 v66 區塊全部包在 if (V66_TOP_RES_TAP) 內；移除後與 pkg/1230-a 逐字相同', () => {
    const rel = 'assets/scripts/ui/scenes/LobbyScene.ts';
    const head = headSource(rel);
    const pkg = pkgSource(rel);
    const guard = /        \/\/ v66 頂欄三格[^\n]*\n        if \(V66_TOP_RES_TAP\) \{[\s\S]*?mountV66TopRes\(binder\);\n        \}\n/;
    assert.ok(guard.test(head), '找不到 if (V66_TOP_RES_TAP) 區塊');
    const imports = "import { V66_TOP_RES_TAP, v66TopResTexts } from '../core/V66TopResTap';\nimport { mountV66TopRes } from '../core/V66TopResTapView';\n";
    assert.ok(head.includes(imports), 'v66 import 不如預期');
    const stripped = head.replace(guard, '').replace(imports, '');
    assert.strictEqual(stripped, pkg, '移除 v66 區塊後與 pkg/1230-a 不同');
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

test('大地圖：城卡按鈕（WorldMapPanel）只在 worldTableOn() 內建立；兩顆按鈕的建立點都在閘門後', () => {
    const src = headSource('assets/scripts/ui/world/WorldMapPanel.ts');
    const gate = src.indexOf('if (worldTableOn()) {\n            this._cardIntelBtn = mountUiButton');
    assert.ok(gate > 0, '打探按鈕不在 worldTableOn 區塊內');
    const granaryAt = src.indexOf('this._cardGranaryBtn = mountUiButton');
    assert.ok(granaryAt > gate, '買賣糧按鈕不在閘門內');
    const preGate = src.slice(0, gate);
    assert.ok(!/_cardIntelBtn\s*=|_cardGranaryBtn\s*=/.test(preGate), '按鈕在閘門前被建立');
    assert.ok(src.includes('const row = worldTableOn() ? CARD_BTN_ROW : 0;'), '城卡高度未受開關控制');
});

test('大地圖：WorldMapEntry 的 setIntelOpener 只在 worldTableOn() 下掛上；pkg 無此呼叫', () => {
    const src = headSource('assets/scripts/ui/world/WorldMapEntry.ts');
    const lines = src.split('\n').filter((l) => l.includes('setIntelOpener('));
    assert.strictEqual(lines.length, 1);
    assert.ok(lines[0].includes('worldTableOn()'));
    assert.ok(!pkgSource('assets/scripts/ui/world/WorldMapEntry.ts').includes('setIntelOpener('), 'pkg 不應有 setIntelOpener');
});

test('戰場：BattleScene 的視角鈕只在 _bigHeadViewGateOn() 為真時接上', () => {
    const src = headSource('assets/scripts/battle/views/BattleScene.ts');
    assert.ok(/if \(this\._bigHeadViewGateOn\(\)\) this\._attachBigHeadView\(\);/.test(src), '接上點沒有閘門');
    const gateBody = src.slice(src.indexOf('private _bigHeadViewGateOn(): boolean {'), src.indexOf('private _bigHeadViewGateOn(): boolean {') + 200);
    assert.ok(gateBody.includes('bigHeadViewEnabled('), '閘門未呼叫 bigHeadViewEnabled');
});

// ---- 缺口（無法靜態或現況不成立，誠實標示，不算通過）----

test.todo('缺口 1：worldTableOn 資料檔預設為 true（pkg/1230-a 亦然），城卡「打探／買賣糧」與糧倉入口實際預設會出現，與 pkg 行為不同；需決定是否另開獨立糧倉開關');
test.todo('缺口 2：LobbyHallScreenBinder 無條件呼叫 bindV66ResTapReceiver（僅接收端內閘門），無法靜態證明 services().event 在 pkg 路徑下等價');
test.todo('缺口 3：UI 掛載（cc 節點、版面 JSON 節點數、installCssTouchTarget）無法在純 node 測試實跑，只能靜態比對');
test.todo('缺口 4：戰場非視角鈕的其他新增（BigHead 裁切、PhonePortraitBoard.resetZoom、BattleJuice 等）未逐一比對 pkg，只驗視角鈕閘門');
