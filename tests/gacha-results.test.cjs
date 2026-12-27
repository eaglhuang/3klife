const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');
// 卡池規則、稀有度、文案都用真實模組；只有引擎、服務入口、開發浮層、紀錄與十連畫面用替身
process.env.TS_NODE_PROJECT = path.resolve(__dirname, '../tsconfig.test.json');
require('ts-node/register/transpile-only');
require('./register-cc-test-stub.js');
const { Button, Node } = require('cc');
Button.EventType = { CLICK: 'click' };
const sourcePath = path.join(__dirname, '../assets/scripts/ui/core/GachaFlowCoordinator.ts');
const sourceRequire = createRequire(sourcePath);
const source = fs.readFileSync(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
let devCalls = 0;
const tenPulls = [];
const readData = async name => JSON.parse(fs.readFileSync(path.join(__dirname, `../assets/resources/${name}.json`), 'utf8'));
const services = () => ({
    audio: { playUiSfx() {} }, resource: { loadJson: readData }, i18n: { tr: (_key, fallback) => fallback },
    session: { roster: [], starUpProgress: () => null },
});
new Function('require', 'module', 'exports', compiled)((name) => {
    if (name.includes('GachaDevOverlay')) return { showGachaResults: () => { devCalls++; }, showGachaHistory: () => {} };
    if (name.includes('UCUFLogger')) return { UCUFLogger: { warn() {} }, LogCategory: {} };
    if (name.endsWith('/ServiceLoader')) return { services };
    if (name.endsWith('/UiTenPull')) return { mountTenPull: (_parent, view, on) => {
        tenPulls.push({ view, on });
        return { node: new Node('UiTenPull'), update() {}, destroy() {} };
    } };
    return sourceRequire(name);
}, loaded, loaded.exports);
const { GachaFlowCoordinator } = loaded.exports;

// 直式專用節點（GachaPullResult_subtitle）不在這裡：測的是橫式結果頁。新節點名自 PROG-2-9032 起
const SCREEN_NODES = new Set(['GachaPullResult_back', 'GachaPullResult_repull']);
const shownCards = binder => Object.keys(binder.actives).filter(name => /^GachaPullResult_card_\d+$/.test(name) && binder.actives[name]);
function fixture(failScreen = false) {
    const calls = [], errors = [], owned = [], nodes = new Map(), showcased = [];
    tenPulls.length = 0;
    const binder = {
        texts: {}, actives: {}, setTexts(x) { Object.assign(this.texts, x); }, setActives(x) { Object.assign(this.actives, x); },
        getNode(name) {
            if (!SCREEN_NODES.has(name)) return null;
            if (!nodes.has(name)) nodes.set(name, {
                handler: null, getComponent() { return null; }, addComponent() { return {}; },
                off() { this.handler = null; }, on(_event, callback, owner) { this.handler = () => callback.call(owner); },
            });
            return nodes.get(name);
        },
    };
    const entry = (index) => ({ general: { id: 'hero-' + index, name: '武將' + index }, rarityTier: index === 1 ? 'mythic' : 'rare' });
    const service = {
        getCurrencyAmount(id) { return id === 'gems' ? 5000 : 0; },
        async performGoldSummon(count) { calls.push(['gold', count]); return [entry(0)]; },
        async performTicketSummon(count) { calls.push(['ticket', count]); return [entry(0)]; },
        async performLocalGacha(_pool, count, cost) { calls.push(['gems', count, cost]); return Array.from({ length: count }, (_, i) => entry(i)); },
        getWalletSnapshot() { return { gold: 500, gems: 100, tickets: 1 }; },
    };
    const host = { binder, node: new Node('host'), async restyleWithSlots() {}, async showScreen(id) { assert.ok(owned.length); if (failScreen) throw Error('resource failed'); assert.equal(id, 'gacha-pull-result'); } };
    let back = 0;
    const coordinator = new GachaFlowCoordinator({ gachaService: service, getHost: () => host,
        getGenerals: () => [], factionFilter: 'all', onAfterPullSuccess: r => { owned.push(r); },
        bannerLinesOf: id => { showcased.push(id); return []; },
        onShowError: e => errors.push(e), onBackToGacha: () => { back++; } });
    return { coordinator, binder, calls, errors, owned, nodes, showcased, back: () => back };
}

for (const [method, currency, text] of [['runGoldSummon', 'gold', '黃金'], ['runTicketSummon', 'ticket', '召喚券'], ['runLocalGacha', 'gems', '單抽']]) {
    test(`${currency} single result is formal and retries the same currency once`, async () => {
        const f = fixture(); await f.coordinator[method](1);
        assert.match(f.binder.texts.GachaPullResult_title, new RegExp(text));
        assert.deepEqual(shownCards(f.binder), ['GachaPullResult_card_0']);
        const retry = f.nodes.get('GachaPullResult_repull'); retry.handler(); retry.handler();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(f.calls.length, 2); assert.equal(f.calls[1][0], currency); assert.equal(f.calls[1][1], 1);
        f.nodes.get('GachaPullResult_back').handler(); assert.equal(f.back(), 1);
        assert.deepEqual(f.errors, []); assert.equal(devCalls, 0);
    });
}
test('ten pull keeps ten cards and selects the actual highest rarity', async () => {
    const f = fixture(); await f.coordinator.runLocalGacha(10);
    // 十連改用開獎分鏡元件（61e6f34e7）；最高稀有度的武將在分鏡結束時被展示
    assert.deepEqual(f.errors, []); assert.equal(tenPulls.length, 1);
    const { view, on } = tenPulls[0];
    assert.deepEqual(view.cards.map(card => card.name), Array.from({ length: 10 }, (_, i) => '武將' + i));
    on.onSettled(); await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.showcased, ['hero-1']);
    on.onAgain(); await new Promise(resolve => setImmediate(resolve));
    // 十連九折 1350（PROG-2-12540，e7a9955a7）
    assert.equal(f.calls.length, 2);
    assert.deepEqual(f.calls[1], ['gems', 10, 1350]);
});
test('screen failure does not lose the completed recruitment notification', async () => {
    const f = fixture(true); await f.coordinator.runTicketSummon();
    assert.equal(f.owned.length, 1); assert.match(f.errors[0], /召喚已完成.*結果畫面載入失敗/);
});
