/**
 * BattleDeadButtons.test.ts — 戰場按鈕按了要有回應（DC-57）
 * Unity 對照：Button.onClick 的每個分支都要有畫面結果，不可靜默 return。
 */
import { assert, TestSuite } from './TestRunner';
import { EVENT_NAMES } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Module = require('module');
const originalLoad = Module._load;
Module._load = function (request: string, parent: unknown, isMain: boolean) {
    if (request === 'cc/env') return { EDITOR: false, PREVIEW: false };
    return originalLoad.call(this, request, parent, isMain);
};
/* eslint-disable @typescript-eslint/no-require-imports */
const { Node, Button } = require('cc');
Button.EventType ??= { CLICK: 'click' };
const { BattleUIBridge, createBattleSceneContext } = require('../assets/scripts/battle/views/BattleUIBridge');
const { BattleLogComposite } = require('../assets/scripts/ui/components/BattleLogComposite');
const { GeneralQuickViewComposite } = require('../assets/scripts/ui/components/GeneralQuickViewComposite');
const confirmModule = require('../assets/scripts/ui/components/ConfirmModal');
/* eslint-enable @typescript-eslint/no-require-imports */
type ModalOptions = { buttons: Array<{ label: string; onClick?: () => void }> };

const noop = () => undefined;
const flush = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };

function toastProbe() {
    const toasts: string[] = [];
    const off = services().event.on(EVENT_NAMES.ShowToast, (data: { text: string }) => { toasts.push(data.text); });
    return { toasts, off };
}

/** 結算窗掛在 Canvas 下；視窗只記參數（共用測試替身沒有完整節點樹） */
function rig(handlers: Record<string, unknown> = {}) {
    services().initialize();
    const ctx = createBattleSceneContext();
    const popupNode = new Node('Popup');
    popupNode.parent = Object.assign(new Node('Canvas'), { isValid: true });
    ctx.resultPopup = { node: popupNode, showResult: noop };
    const toasts: string[] = [];
    ctx.deployRuntime = { node: new Node('Deploy'), showToast: (text: string) => { toasts.push(text); } };
    const bridge = new BattleUIBridge(ctx, {});
    let backs = 0;
    const modals: ModalOptions[] = [];
    const original = confirmModule.showConfirmModal;
    confirmModule.showConfirmModal = (_host: unknown, options: ModalOptions) => { modals.push(options); return new Node('Modal'); };
    bridge.subscribeEvents({
        onEndTurn: noop, onPlayerDeployed: noop, onTactics: noop, onGeneralDuelRequest: noop,
        onReplay: noop, onBack: () => { backs += 1; }, ...handlers,
    });
    const done = () => { bridge.unsubscribeEvents(); confirmModule.showConfirmModal = original; };
    return { ctx, popupNode, toasts, modals, done, backs: () => backs };
}

export function createBattleDeadButtonsSuite(): TestSuite {
    const suite = new TestSuite('BattleDeadButtons');

    suite.test('再打一場開不起來：跳視窗並能回首頁', async () => {
        const failed = Promise.reject(new Error('load'));
        failed.catch(noop); // 舊碼沒接住時只讓這條紅，不要整包中斷
        const r = rig({ onReplay: () => failed });
        try {
            r.popupNode.emit('replay');
            await flush();
            assert.equals(1, r.modals.length);
            r.modals[0].buttons[0].onClick!();
            assert.equals(1, r.backs());
        } finally { r.done(); }
    });

    suite.test('再打一場正常開戰：不跳視窗', async () => {
        const r = rig({ onReplay: () => Promise.resolve(true) });
        try {
            r.popupNode.emit('replay');
            await flush();
            assert.equals(0, r.modals.length);
        } finally { r.done(); }
    });

    suite.test('免費重打沒開始：結算窗保留並跳提示', async () => {
        const r = rig();
        try {
            let started: boolean | null = null;
            r.popupNode.emit('amiRetry', (ok: boolean) => { started = ok; });
            await flush();
            assert.equals(false, started);
            assert.equals(1, r.modals.length);
        } finally { r.done(); }
    });

    suite.test('沒開代打按跳過演出：說明原因', () => {
        const r = rig();
        try {
            r.ctx.ctrl = { state: { battleEndAnnounced: false } };
            services().event.emit(EVENT_NAMES.AutoBattleSkipRequested, undefined);
            assert.equals(1, r.toasts.length);
        } finally { r.done(); }
    });

    suite.test('敵方行動中按奧義：說明原因', () => {
        const r = rig();
        try {
            r.ctx.ctrl = { state: {} };
            r.ctx.isAdvancingTurn = true;
            services().event.emit(EVENT_NAMES.UltimateSkillSelected, { skillId: 'x' });
            assert.equals(1, r.toasts.length);
        } finally { r.done(); }
    });

    suite.test('頂欄設定鈕載入失敗：有提示', async () => {
        services().initialize();
        const probe = toastProbe();
        try {
            const log = Object.create(BattleLogComposite.prototype);
            const failed = Promise.reject(new Error('load'));
            failed.catch(noop);
            log._ensureSettings = () => ({ show: () => failed });
            log._onSettingClick();
            await flush();
            assert.equals(1, probe.toasts.length);
        } finally { probe.off(); }
    });

    suite.test('主將快覽沒載起來：點頭像有提示並重載', async () => {
        services().initialize();
        const probe = toastProbe();
        try {
            const view = new GeneralQuickViewComposite();
            let mounts = 0;
            view.mount = () => { mounts += 1; return Promise.reject(new Error('load')); };
            await view.ensureMounted();
            view.show({ generalId: 'p' });
            await flush();
            assert.equals(1, probe.toasts.length);
            assert.equals(2, mounts);
            view._unsubs.forEach((off: () => void) => off());
        } finally { probe.off(); }
    });

    return suite;
}
