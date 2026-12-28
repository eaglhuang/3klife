/**
 * IntelOnGranaryOn.test.ts — v66 第4、5條：打聽價格與城卡按鈕的開關（intelOn／granaryOn）。
 *
 * 4. intel-purchase 的新價（25／60／120）只在 intelOn 開著時生效；關著時與 pkg/1230-a 基準（50／150／400）完全一樣。
 * 5. 城卡打探鈕看 intelOn，買賣糧鈕看 granaryOn；worldTableOn 原值不動。
 * 開關預設都是關。城卡按鈕在 Cocos 面板內建立，node 測試讀不到，這裡用靜態斷言對照條件。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { granaryOn, intelOn, setGranaryOnForTest, setIntelOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { loadIntelPurchase } from '../assets/scripts/core/systems/IntelService';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

/** 基準（pkg/1230-a）：價格 50／150／400，準確度 0.6／0.85／1，無分欄 */
const BASELINE = '50,150,400';
const BASELINE_ACC = '0.6,0.85,1';
/** v66 新價 */
const V66 = '25,60,120';
const V66_ACC = '0,0.9,1';

function costs(): string {
    return loadIntelPurchase().tiers.map((t) => t.cost).join();
}

function accs(): string {
    return loadIntelPurchase().tiers.map((t) => t.accuracy).join();
}

function resetFlags(): void {
    setIntelOnForTest(null);
    setGranaryOnForTest(null);
}

export function createIntelOnGranaryOnSuite(): TestSuite {
    const suite = new TestSuite('IntelOnGranaryOn（v66 第4、5條：打聽價與城卡按鈕開關）');

    suite.test('開關預設都是關（資料檔與網址都沒開）', () => {
        resetFlags();
        try {
            assert.isFalse(intelOn());
            assert.isFalse(granaryOn());
        } finally { resetFlags(); }
    });

    suite.test('第4條：全關時價格與準確度與基準（pkg/1230-a）完全一樣', () => {
        resetFlags();
        try {
            assert.equals(BASELINE, costs());
            assert.equals(BASELINE_ACC, accs());
            assert.equals('direction,kinds,targets', loadIntelPurchase().tiers.map((t) => t.detail).join());
        } finally { resetFlags(); }
    });

    suite.test('第4條：只開 intelOn 時價格為 v66 新價（25／60／120）與新準確度', () => {
        resetFlags();
        try {
            setIntelOnForTest(true);
            setGranaryOnForTest(false);
            assert.equals(V66, costs());
            assert.equals(V66_ACC, accs());
        } finally { resetFlags(); }
    });

    suite.test('第4條：intelOn 關回去後價格又回到基準（快取不黏住）', () => {
        resetFlags();
        try {
            setIntelOnForTest(true);
            assert.equals(V66, costs());
            setIntelOnForTest(false);
            assert.equals(BASELINE, costs());
        } finally { resetFlags(); }
    });

    suite.test('第4條：granaryOn 不影響價格（只有 intelOn 管價格）', () => {
        resetFlags();
        try {
            setGranaryOnForTest(true);
            assert.equals(BASELINE, costs());
        } finally { resetFlags(); }
    });

    suite.test('第5條：只開 intelOn 時 intelOn 為真、granaryOn 為假', () => {
        resetFlags();
        try {
            setIntelOnForTest(true);
            setGranaryOnForTest(false);
            assert.isTrue(intelOn());
            assert.isFalse(granaryOn());
        } finally { resetFlags(); }
    });

    suite.test('第5條：只開 granaryOn 時 granaryOn 為真、intelOn 為假', () => {
        resetFlags();
        try {
            setIntelOnForTest(false);
            setGranaryOnForTest(true);
            assert.isFalse(intelOn());
            assert.isTrue(granaryOn());
        } finally { resetFlags(); }
    });

    suite.test('第5條（靜態）：城卡打探鈕只看 intelOn，買賣糧鈕只看 granaryOn', () => {
        const src = read('assets/scripts/ui/world/WorldMapPanel.ts');
        const intelBlock = src.slice(src.indexOf('if (intelOn()) {'), src.indexOf('if (granaryOn()) {'));
        const granaryBlock = src.slice(src.indexOf('if (granaryOn()) {'), src.indexOf('this._layoutCard(0);'));
        assert.isTrue(intelBlock.includes("id: 'worldMap.card.intel'"), 'intel-button-not-under-intelOn');
        assert.isFalse(intelBlock.includes('worldMap.card.granary'), 'granary-leaked-into-intel-block');
        assert.isTrue(granaryBlock.includes("id: 'worldMap.card.granary'"), 'granary-button-not-under-granaryOn');
        assert.isFalse(granaryBlock.includes('worldMap.card.intel'), 'intel-leaked-into-granary-block');
    });

    suite.test('第5條（靜態）：己方城給買賣糧、其餘給打探，按鈕列高度跟著兩個開關', () => {
        const src = read('assets/scripts/ui/world/WorldMapPanel.ts');
        assert.isTrue(src.includes('if (this._cardIntelBtn) this._cardIntelBtn.node.active = !mine;'), 'intel-visibility');
        assert.isTrue(src.includes('if (this._cardGranaryBtn) this._cardGranaryBtn.node.active = mine;'), 'granary-visibility');
        assert.isTrue(src.includes('const row = (intelOn() || granaryOn()) ? CARD_BTN_ROW : 0;'), 'row-not-gated');
    });

    suite.test('第5條（靜態）：WorldMapEntry 有任一開關就掛打探回呼；worldTableOn 本身沒被改', () => {
        const src = read('assets/scripts/ui/world/WorldMapEntry.ts');
        assert.isTrue(src.includes('if (panel && (intelOn() || granaryOn())) panel.setIntelOpener'), 'opener-gate');
        const data = JSON.parse(read('assets/resources/data/world-city-start-owner.v1.json'));
        assert.equals(true, data.worldTableOn);
        assert.equals(false, data.intelOn);
        assert.equals(false, data.granaryOn);
    });

    return suite;
}
