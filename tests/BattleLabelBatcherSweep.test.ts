/**
 * BattleLabelBatcherSweep.test.ts — 戰場標籤合批掃描只在節點結構變動時進行（PROG-2-11314）
 */
import { assert, TestSuite } from './TestRunner';
import { Label, Node } from 'cc';
import { BattleLabelBatcher } from '../assets/scripts/battle/views/BattleLabelBatcher';

// 測試替身的 Label 沒有 CacheMode 列舉：用引擎的數值（NONE=0、BITMAP=1）
const CACHE_NONE = 0;
const CACHE_BITMAP = 1;
const CHILD_ADDED = 'child-added';
const COMPONENT_ADDED = 'component-added';
const ACTIVE_CHANGED = 'active-in-hierarchy-changed';
const SWEEP_TICK = 0.5;

interface LabelLike {
    cacheMode: number;
    fontSize: number;
}

function ensureCacheModeEnum(): void {
    const L = Label as unknown as { CacheMode?: Record<string, number> };
    if (!L.CacheMode) L.CacheMode = { NONE: CACHE_NONE, BITMAP: CACHE_BITMAP, CHAR: 2 };
}

function setActive(node: Node, active: boolean): void {
    Object.defineProperty(node, 'active', { value: active, writable: true, configurable: true, enumerable: true });
}

/** 掛上子節點並照引擎行為發出 child-added */
function attach(parent: Node, child: Node): void {
    child.parent = parent;
    if (!parent.children.includes(child)) parent.children.push(child);
    parent.emit(CHILD_ADDED, child);
}

function addLabel(node: Node, fontSize = 20): LabelLike {
    const label = node.addComponent(Label) as unknown as LabelLike;
    label.cacheMode = CACHE_NONE;
    label.fontSize = fontSize;
    return label;
}

function makeBatcher(root: Node): BattleLabelBatcher {
    const comp = new BattleLabelBatcher();
    comp.node = root;
    return comp;
}

export function createBattleLabelBatcherSweepSuite(): TestSuite {
    const suite = new TestSuite('BattleLabelBatcherSweep (戰場標籤合批只在結構變動時掃描 PROG-2-11314)');
    ensureCacheModeEnum();

    suite.test('初次掃描：小字標籤改 BITMAP，大字（>=40）維持 NONE', () => {
        const canvas = new Node('Canvas');
        const panel = new Node('Panel');
        const banner = new Node('Banner');
        attach(canvas, panel);
        attach(canvas, banner);
        const small = addLabel(panel, 20);
        const big = addLabel(banner, 48);
        makeBatcher(canvas).update(SWEEP_TICK);
        assert.equals(CACHE_BITMAP, small.cacheMode);
        assert.equals(CACHE_NONE, big.cacheMode);
    });

    suite.test('沒有結構變動時不重掃（未通知的標籤不會被每次遍歷撿到）', () => {
        const canvas = new Node('Canvas');
        const panel = new Node('Panel');
        attach(canvas, panel);
        addLabel(panel, 20);
        const batcher = makeBatcher(canvas);
        batcher.update(SWEEP_TICK);
        const later = addLabel(panel, 20);
        batcher.update(SWEEP_TICK);
        batcher.update(SWEEP_TICK);
        assert.equals(CACHE_NONE, later.cacheMode);
    });

    suite.test('新增子節點（child-added）後下一個檢查點會掃到新標籤', () => {
        const canvas = new Node('Canvas');
        const panel = new Node('Panel');
        attach(canvas, panel);
        const batcher = makeBatcher(canvas);
        batcher.update(SWEEP_TICK);
        const child = new Node('NewLabel');
        const label = addLabel(child, 20);
        attach(panel, child);
        batcher.update(SWEEP_TICK);
        assert.equals(CACHE_BITMAP, label.cacheMode);
    });

    suite.test('新增元件（component-added）後會重掃既有節點上的新標籤', () => {
        const canvas = new Node('Canvas');
        const panel = new Node('Panel');
        attach(canvas, panel);
        const batcher = makeBatcher(canvas);
        batcher.update(SWEEP_TICK);
        const label = addLabel(panel, 20);
        panel.emit(COMPONENT_ADDED, label);
        batcher.update(SWEEP_TICK);
        assert.equals(CACHE_BITMAP, label.cacheMode);
    });

    suite.test('檢查間隔未滿 0.5 秒不掃，即使已標髒', () => {
        const canvas = new Node('Canvas');
        const panel = new Node('Panel');
        attach(canvas, panel);
        const batcher = makeBatcher(canvas);
        batcher.update(SWEEP_TICK);
        const child = new Node('Late');
        const label = addLabel(child, 20);
        attach(panel, child);
        batcher.update(0.2);
        assert.equals(CACHE_NONE, label.cacheMode);
        batcher.update(0.3);
        assert.equals(CACHE_BITMAP, label.cacheMode);
    });

    suite.test('UnitOverlayRoot 不掃；其子節點的新增不會觸發重掃', () => {
        const canvas = new Node('Canvas');
        const overlay = new Node('UnitOverlayRoot');
        attach(canvas, overlay);
        const batcher = makeBatcher(canvas);
        batcher.update(SWEEP_TICK);
        const child = new Node('Floating');
        const label = addLabel(child, 20);
        attach(overlay, child);
        batcher.update(SWEEP_TICK);
        assert.equals(CACHE_NONE, label.cacheMode);
    });

    suite.test('未啟用的面板在啟用事件（active-in-hierarchy-changed）後才掃', () => {
        const canvas = new Node('Canvas');
        const panel = new Node('Panel');
        attach(canvas, panel);
        setActive(panel, false);
        const label = addLabel(panel, 20);
        const batcher = makeBatcher(canvas);
        batcher.update(SWEEP_TICK);
        assert.equals(CACHE_NONE, label.cacheMode);
        setActive(panel, true);
        panel.emit(ACTIVE_CHANGED, panel);
        batcher.update(SWEEP_TICK);
        assert.equals(CACHE_BITMAP, label.cacheMode);
    });

    return suite;
}
