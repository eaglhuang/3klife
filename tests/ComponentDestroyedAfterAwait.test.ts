/**
 * 元件在 await／then 途中被銷毀（引擎幀末把元件欄位清成 null、字串清空），回來時不可丟例外。
 * 元件一律用 require 載入；假方法掛在原型上（銷毀只清元件自己的欄位）。
 */
import { assert, TestSuite } from './TestRunner';

type Bag = Record<string, any>;

function deferred(): { promise: Promise<any>; resolve(v?: unknown): void; reject(e: unknown): void } {
    let resolve!: (v?: unknown) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<any>((ok, no) => { resolve = ok; reject = no; });
    return { promise, resolve, reject };
}

const load = (name: string): any => require(`../assets/scripts/ui/components/${name}`)[name];

function make(name: string, fields: Bag, methods: Bag = {}): Bag {
    const stubs: PropertyDescriptorMap = {};
    for (const [key, value] of Object.entries(methods)) stubs[key] = { value, writable: true, configurable: true };
    const obj: Bag = Object.create(Object.create(load(name).prototype, stubs));
    const node = { isValid: true, active: true, name: 'n', parent: null, children: [] };
    for (const [key, value] of Object.entries({ isValid: true, node, ...fields })) {
        Object.defineProperty(obj, key, { value, writable: true, configurable: true, enumerable: true });
    }
    return obj;
}

function destroy(obj: Bag): void {
    for (const key of Object.keys(obj)) {
        if (typeof obj[key] === 'string') obj[key] = '';
        else if (typeof obj[key] === 'object' || typeof obj[key] === 'function') obj[key] = null;
    }
    obj.isValid = false;
}

/** 呼叫 → 停在 gate → 銷毀 → 放行；丟例外即失敗 */
async function killDuring(obj: Bag, gate: ReturnType<typeof deferred>, call: () => unknown, value?: unknown, fail = false): Promise<unknown> {
    const pending = call();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    destroy(obj);
    if (fail) gate.reject(new Error('load failed'));
    else gate.resolve(value);
    return await pending;
}

async function withPatched(target: any, patch: Bag, run: () => Promise<void>): Promise<void> {
    const old: Bag = {};
    for (const key of Object.keys(patch)) { old[key] = target[key]; target[key] = patch[key]; }
    try { await run(); } finally { for (const key of Object.keys(patch)) target[key] = old[key]; }
}

const services = (): any => require('../assets/scripts/core/managers/ServiceLoader').services();
const quiet = (): void => undefined;

export function createComponentDestroyedAfterAwaitSuite(): TestSuite {
    const suite = new TestSuite('ComponentDestroyedAfterAwait');
    /** 每案：一個 gate、一個假元件、在 gate 上銷毀 */
    const one = (title: string, name: string, method: string, o: {
        fields?: Bag; methods?: (gate: Promise<any>) => Bag; args?: unknown[]; value?: unknown; fail?: boolean;
    }) => suite.test(title, async () => {
        const gate = deferred();
        const obj = make(name, o.fields ?? {}, o.methods?.(gate.promise) ?? {});
        await killDuring(obj, gate, () => obj[method](...(o.args ?? [])), o.value, o.fail);
    });

    suite.test('PremiumFrame：等高光材質時銷毀', async () => {
        const cc = require('cc');
        const kitClass = require('../assets/scripts/ui/components/PremiumKit').PremiumKit;
        const gate = deferred();
        const sprite = { isValid: false, node: { getComponent: () => ({ setContentSize: quiet }), setScale: quiet } };
        const kit = {
            manifest: { kit: { frames: { gold: { skin: 'a', texture: 'b' } }, texturePxPerCssPx: 2 } },
            frame: async () => null, sheen: () => gate.promise, border: () => [1],
        };
        const kitModule = require('../assets/scripts/ui/components/PremiumKit');
        const frame = make('PremiumFrame', { _style: 'gold', _renderSeq: 0, node: { getComponent: () => ({ width: 1, height: 1 }) } });
        await withPatched(kitClass, { load: async () => kit }, () => withPatched(kitModule, { premiumSprite: () => sprite }, async () => {
            cc.Sprite.Type = cc.Sprite.Type ?? { SLICED: 1 };
            await killDuring(frame, gate, () => frame.refresh(), null);
        }));
    });

    suite.test('PremiumButton：等皮膚時銷毀', async () => {
        const kitClass = require('../assets/scripts/ui/components/PremiumKit').PremiumKit;
        const gate = deferred();
        const kit = { manifest: { kit: { buttons: { primary: {} } } }, buttonSkin: () => gate.promise };
        const button = make('PremiumButton', { _opts: { kind: 'primary' }, _renderSeq: 0 });
        await withPatched(kitClass, { load: async () => kit }, async () => {
            await killDuring(button, gate, () => button.refresh(), null);
        });
    });

    one('BattleScenePanel：等教學版面時銷毀', 'BattleScenePanel', '_showOperationGuide', {
        fields: { _guideHost: { node: { isValid: true } }, _guideMount: null },
        methods: (gate) => ({ _loadCoachConfig: () => gate }), args: [{}],
    });

    suite.test('BattleHUDComposite：等戰法立繪時銷毀', async () => {
        const gate = deferred();
        const hud = make('BattleHUDComposite', { _battleArt: { getGeneralId: () => 'g', loadTacticFlash: () => gate.promise } });
        await killDuring(hud, gate, () => hud.playTacticFlash({ side: 'player' }, {}), null);
    });

    for (const mounted of [false, true]) {
        suite.test(`ResultPopupComposite.show：${mounted ? '等色票' : '掛載失敗後等色票'}時銷毀`, async () => {
            const gate = deferred();
            const cc = require('cc');
            cc.Widget = cc.Widget ?? class {};
            const popup = make('ResultPopupComposite', {
                _isMounted: mounted, _mounting: mounted ? null : Promise.resolve(), _binder: null,
                node: { getComponent: () => ({ setContentSize: quiet, contentSize: { width: 1, height: 1 } }), addComponent: () => ({}), getChildByName: () => null },
            });
            const layout = require('../assets/scripts/ui/core/WidgetStretch');
            const zOrder = require('../assets/scripts/ui/core/NodeBringToFront');
            await withPatched(zOrder, { bringNodeToFront: quiet }, () => withPatched(layout, { stretchWidgetToParent: quiet }, () =>
                withPatched(services(), { specLoader: { getThemeService: () => gate.promise } }, async () => {
                    await killDuring(popup, gate, () => popup.show({ description: '', title: '' }), null);
                })));
        });
    }

    for (const fail of [false, true]) {
        suite.test(`ResultPopupComposite 轉向重建：${fail ? '失敗' : '完成'}回呼時銷毀`, async () => {
            const gate = deferred();
            const next = { node: { isValid: true } as any };
            const logic = require('../assets/scripts/ui/components/ResultFitSize');
            const real = new (load('ResultPopupComposite'))();
            Object.assign(real, {
                isValid: true, node: { isValid: true }, _victoryPanel: { node: { active: true } }, _victoryView: {},
                _victoryRebuilding: false, _visible: true, _victoryBuiltSize: null,
                _createVictoryPanel: () => next, _visibleSize: () => ({ w: 1, h: 2 }), _fillVictoryPanel: () => gate.promise,
            });
            const fn = real._rebuildVictoryPanelIfResized;
            const rejected: unknown[] = [];
            const onRejected = (e: unknown): void => { rejected.push(e); };
            process.on('unhandledRejection', onRejected);
            try {
                await withPatched(logic, { victoryPanelNeedsRebuild: () => true }, async () => {
                    fn();
                    destroy(real);
                    next.node = null;
                    if (fail) gate.reject(new Error('load failed')); else gate.resolve();
                    await new Promise((done) => setTimeout(done, 0));
                });
            } finally {
                process.off('unhandledRejection', onRejected);
            }
            assert.equals(0, rejected.length, String(rejected[0]));
        });
    }

    suite.test('ResultPopupComposite：勝利版面掛載失敗回呼時銷毀', async () => {
        const gate = deferred();
        const panel = { node: { active: false } };
        let fellBack = false;
        const popup = make('ResultPopupComposite', { _victoryPanel: panel, _victoryBuiltSize: null }, {
            _visibleSize: () => ({ w: 1, h: 2 }), _fillVictoryPanel: () => gate.promise, _setClassicVisible: () => { fellBack = true; },
        });
        const logic = require('../assets/scripts/ui/components/ResultFitSize');
        await withPatched(logic, { victoryPanelNeedsRebuild: () => false }, async () => {
            popup._showVictoryPanel({});
            fellBack = false;
            destroy(popup);
            gate.reject(new Error('load failed'));
            await new Promise((done) => setTimeout(done, 0));
        });
        assert.isFalse(fellBack, 'destroyed popup must not restyle its children');
    });

    suite.test('ResultPopupComposite.playAwakeningFreeze：定格途中銷毀', async () => {
        const gate = deferred();
        const popup = make('ResultPopupComposite', { _visible: true });
        const freeze = require('../assets/scripts/ui/core/TitleFreezeOverlay');
        await withPatched(freeze, { playTitleFreeze: () => gate.promise }, async () => {
            await killDuring(popup, gate, () => popup.playAwakeningFreeze(['a', 'b'], {}));
        });
    });

    for (const name of ['ActionCommandComposite', 'BattleLogComposite']) {
        suite.test(`${name}.mount：掛載途中銷毀導致失敗`, async () => {
            const gate = deferred();
            const panel = require('../assets/scripts/ui/core/CompositePanel').CompositePanel;
            const obj = make(name, { _isMounted: false, _readyWaiters: [] }, { _subscribeEvents: quiet });
            await withPatched(panel.prototype, { mount: () => gate.promise }, async () => {
                await killDuring(obj, gate, () => obj.mount(), undefined, true);
            });
        });
    }

    for (const fail of [false, true]) {
        one(`BattleHUD._initialize：建畫面途中銷毀（${fail ? '失敗' : '完成'}）`, 'BattleHUD', '_initialize', {
            fields: { _initialized: false, _readyWaiters: [], _pendingRefreshArgs: null },
            methods: (gate) => ({ buildScreen: () => gate }), fail,
        });
    }
    suite.test('BattleHUD：規格載入途中銷毀（_initialize）與 onLoad 不再訂閱', async () => {
        const gate = deferred();
        let subscribed = 0;
        const hud = make('BattleHUD', { _initialized: false }, { _initialize: () => gate.promise, _subscribeEvents: () => { subscribed++; } });
        await withPatched(services(), { initialize: quiet }, async () => { await killDuring(hud, gate, () => hud.onLoad()); });
        assert.equals(0, subscribed);
    });

    one('ResultPopup.showResult：初始化途中銷毀', 'ResultPopup', 'showResult', {
        fields: { _initialized: false, _binder: null },
        methods: (gate) => ({ _initialize: () => gate, _switchCardSkin: async () => { throw new Error('touched a destroyed popup'); } }),
        args: ['player-win'],
    });
    one('ResultPopup.showResult：換卡面途中銷毀', 'ResultPopup', 'showResult', {
        fields: { _initialized: true, _binder: null }, methods: (gate) => ({ _switchCardSkin: () => gate }), args: ['player-win'],
    });

    suite.test('ToastMessage：建畫面途中銷毀', async () => {
        const gate = deferred();
        const toast = make('ToastMessage', { _isBuilt: false }, { buildScreen: () => gate.promise });
        const loader = { loadLayout: async () => ({}), loadSkin: async () => ({}), loadI18n: async () => ({}), loadDesignTokens: async () => ({}) };
        await withPatched(services(), { specLoader: loader, i18n: { currentLocale: 'zh-TW' } }, async () => {
            await killDuring(toast, gate, () => toast._present({ message: 'm', duration: 1 }));
        });
    });

    suite.test('GeneralPortraitPanel：建畫面途中銷毀', async () => {
        const gate = deferred();
        const panel = make('GeneralPortraitPanel', { _isBuilt: false }, { buildScreen: () => gate.promise, _populateUI: quiet });
        const loader = { loadLayout: async () => ({}), loadSkin: async () => ({}), loadI18n: async () => ({}), loadDesignTokens: async () => ({}) };
        await withPatched(services(), { specLoader: loader, i18n: { currentLocale: 'zh-TW' } }, async () => {
            await killDuring(panel, gate, () => panel.show({}));
        });
    });

    one('GeneralPortraitComposite：載立繪途中銷毀', 'GeneralPortraitComposite', 'show', {
        fields: { _isMounted: true }, methods: (gate) => ({ _loadAndDisplayPortrait: () => gate }), args: ['p'],
    });

    const detail = (ds3: boolean) => ({
        _isDs3Active: () => ds3, _overviewOf: () => ({}), _applyDs3PortraitChrome: quiet,
    });
    suite.test('GeneralDetail.show（DS3）：切分頁途中銷毀', async () => {
        const gate = deferred();
        const panel = make('GeneralDetailComposite', { _isMounted: true, _chrome: { resolveEntryTab: () => 'Overview' } },
            { ...detail(true), _switchToDs3Tab: () => gate.promise, _applyDs3PortraitChrome: () => { throw new Error('touched a destroyed panel'); } });
        const cc = require('cc');
        cc.BlockInputEvents = cc.BlockInputEvents ?? class {};
        panel.node.getComponent = () => ({});
        await killDuring(panel, gate, () => panel.show({ id: 'g' }));
    });
    suite.test('GeneralDetail.show（舊版）：載背景途中銷毀', async () => {
        const gate = deferred();
        const panel = make('GeneralDetailComposite', {
            _isMounted: true, _chrome: { resetBackground: quiet, resolveEntryTab: () => 'Overview', loadBackground: () => gate.promise },
        }, detail(false));
        panel.node.getComponent = () => ({});
        await killDuring(panel, gate, () => panel.show({ id: 'g' }));
    });
    one('GeneralDetail._switchToDs3Tab：切分頁途中銷毀', 'GeneralDetailComposite', '_switchToDs3Tab', {
        methods: (gate) => ({
            _bindDs3TabChild: quiet, switchTab: () => gate,
            _syncDs3TabVisualState: () => { throw new Error('touched a destroyed panel'); },
        }),
        args: ['Equip', null],
    });
    one('GeneralDetail.showEquipSlotForPortrait：切分頁途中銷毀', 'GeneralDetailComposite', 'showEquipSlotForPortrait', {
        methods: (gate) => ({
            _isDs3Active: () => true, _switchToDs3Tab: () => gate,
            _resolveDs3ContentSlotHost: () => { throw new Error('touched a destroyed panel'); },
        }),
    });

    const listQuiet = { _syncNpcDialogueDevToolbarVisibility: quiet, _ensureRetirementToolbar: quiet, playEnterTransition: quiet };
    suite.test('GeneralList.show：鋪清單途中銷毀', async () => {
        const gate = deferred();
        const portrait = require('../assets/scripts/ui/core/OrientationManager').peekOrientation() === 'portrait';
        const list = make('GeneralListComposite', { _isMounted: true, _portrait: portrait, _allGenerals: [], _retirementFlow: { cancel: quiet } },
            { ...listQuiet, _applyOpaquePanelBg: quiet, _repopulate: () => gate.promise });
        Object.assign(list.node, { getComponent: () => ({}), addComponent: () => ({}), getSiblingIndex: () => 0, setSiblingIndex: quiet });
        const cc = require('cc');
        cc.BlockInputEvents = cc.BlockInputEvents ?? class {};
        await withPatched(services(), { sync: { getMemorySaveId: () => 's' } }, async () => {
            await killDuring(list, gate, () => list.show([]));
        });
    });
    suite.test('GeneralList._remount：鋪清單途中銷毀', async () => {
        const gate = deferred();
        const list = make('GeneralListComposite', { _portrait: false }, {
            ...listQuiet, scrollRow: () => 0, _mountScreen: async () => undefined, _repopulate: () => gate.promise,
            scrollToRow: () => { throw new Error('touched a destroyed list'); },
        });
        await killDuring(list, gate, () => list._remount());
    });
    suite.test('GeneralList._repopulate：populateList 途中銷毀', async () => {
        const gate = deferred();
        const list = make('GeneralListComposite', {
            _allGenerals: [], _filterMode: 'all', _sortKey: 'name', _sortAsc: true, _avatarRows: [], _renderedRowsByGeneralId: new Map(),
        }, {
            populateList: () => gate.promise, _mainPath: () => '', _sortedList: () => [],
            _syncContentWidth: () => { throw new Error('touched a destroyed list'); },
        });
        list.node.getChildByPath = () => null;
        await killDuring(list, gate, () => list._repopulate());
    });
    for (const stage of ['retire', 'repopulate']) {
        suite.test(`GeneralList._retireSelected：${stage} 途中銷毀`, async () => {
            const gate = deferred();
            let toolbar = 0;
            const list = make('GeneralListComposite', {
                _allGenerals: [], _retirementFlow: { selected: null, retire: () => stage === 'retire' ? gate.promise : Promise.resolve('retired') },
            }, { _refreshRetirementToolbar: () => { toolbar++; }, _repopulate: () => gate.promise });
            await withPatched(services(), { session: { roster: [] } }, async () => {
                await killDuring(list, gate, () => list._retireSelected(), 'retired');
            });
            assert.equals(1, toolbar);
        });
    }
    one('GeneralList 對話煙霧測試：選將途中銷毀', 'GeneralListComposite', 'previewNpcDialogueDevSmoke', {
        fields: { _allGenerals: [{ id: 'g' }], _npcDialogueKeywords: [], _npcDialogueDevControls: true },
        methods: (gate) => ({ _selectNpcDialogueGeneral: () => gate, show: async () => undefined }), args: ['g', false],
    });

    const elite = (title: string, method: string, o: Parameters<typeof one>[3]) =>
        one(`EliteTroopCodex.${title}`, 'EliteTroopCodexComposite', method, o);
    const touched = (): never => { throw new Error('touched a destroyed codex'); };
    elite('show：讀內容途中銷毀', 'show', {
        fields: { _isMounted: true, _defaultSelectedIndex: 0 },
        methods: (gate) => ({ _loadContent: () => gate, _clampIndex: () => 0, _renderCodex: touched, playEnterTransition: quiet }),
    });
    elite('_refreshCodex：讀內容途中銷毀', '_refreshCodex', {
        fields: { _isRendering: false, _spriteFrameCache: new Map(), _codexArtFrames: new Map() },
        methods: (gate) => ({ _loadContent: () => gate, _renderCodex: touched }),
    });
    const rendering = { _isRendering: false, _renderSerial: 0, _binder: {}, _entries: [{}], _rowNodes: [], _selectedIndex: 0 };
    const renderStubs = {
        _mainPath: () => '', _requireNodeByPath: () => ({ removeAllChildren: quiet }), _clampIndex: () => 0,
        _preloadEntrySprites: async () => undefined, populateList: async () => undefined,
        _syncSelectionVisuals: quiet, _applySelectedEntry: async () => undefined, _updateSummaryLabels: quiet,
    };
    elite('_renderCodex：預載圖途中銷毀', '_renderCodex', {
        fields: rendering, methods: (gate) => ({ ...renderStubs, _preloadEntrySprites: () => gate, populateList: touched }), args: [0],
    });
    elite('_renderCodex：鋪列表途中銷毀', '_renderCodex', {
        fields: rendering, methods: (gate) => ({ ...renderStubs, populateList: () => gate, _clampIndex: touched }), args: [0],
    });
    elite('_renderCodex：套右欄途中銷毀', '_renderCodex', {
        fields: rendering, methods: (gate) => ({ ...renderStubs, _applySelectedEntry: () => gate, _updateSummaryLabels: touched }), args: [0],
    });
    const cc = require('cc');
    cc.Button = cc.Button ?? class {};
    cc.Button.Transition = cc.Button.Transition ?? { NONE: 0 };
    cc.Button.EventType = cc.Button.EventType ?? { CLICK: 'click' };
    elite('_bindRow：載列圖途中銷毀', '_bindRow', {
        fields: { _renderSerial: 0, _selectedIndex: 0 },
        methods: (gate) => ({
            _setRowLabel: quiet, _setRowSelection: quiet, _resolveGroupShortLabel: () => '', _assignRowSprite: () => gate, _assignRowTypeBadge: touched,
        }),
        args: [{}, { getComponent: () => ({ node: { on: quiet, off: quiet } }) }, 0, 0],
    });
    elite('_assignRowSprite：載圖途中銷毀', '_assignRowSprite', {
        methods: (gate) => ({ _getNodeSprite: () => ({}), _loadCodexArtSpriteFrame: () => gate, _loadSpriteFrame: touched }),
        args: [{}, 'a', 'b', 'c', false],
    });
    elite('_applySelectedArt：載圖途中銷毀', '_applySelectedArt', {
        methods: (gate) => ({
            _requireNodeByPath: () => ({ getComponent: () => ({}) }), _loadCodexArtSpriteFrame: () => gate, _loadSpriteFrame: touched,
        }),
        args: ['a', 'b', 'c', false],
    });
    elite('_applySelectedEntry：載圖途中銷毀', '_applySelectedEntry', {
        methods: (gate) => ({
            _setMainLabel: quiet, _resolveGroupShortLabel: () => '', _applySelectedArt: () => gate, _applySelectedTypeBadge: touched,
        }),
        args: [{ index: 1 }],
    });
    suite.test('EliteTroopCodex._loadSpriteFrame：載圖途中銷毀', async () => {
        const gate = deferred();
        const codex = make('EliteTroopCodexComposite', { _spriteFrameCache: new Map() }, { _normalizeKey: (p: string) => p });
        await withPatched(services(), { resource: { loadSpriteFrame: () => gate.promise } }, async () => {
            await killDuring(codex, gate, () => codex._loadSpriteFrame('a'), null);
        });
    });
    for (const fail of [false, true]) {
        elite(`_loadCodexArtSpriteFrame：載原圖途中銷毀（${fail ? '失敗' : '完成'}）`, '_loadCodexArtSpriteFrame', {
            fields: { _spriteFrameCache: new Map() },
            methods: (gate) => ({
                _normalizeKey: (p: string) => p, _isCodexArtPath: () => true,
                _loadCodexArtSpriteFrameFromImage: () => gate, _loadSpriteFrame: touched,
            }),
            args: ['a'], value: null, fail,
        });
    }

    const missionShow = {
        _setDropdownVisible: quiet, _resolveRuntimeState: () => ({}), _applyRuntimeSnapshot: quiet, _playEnterTransition: quiet,
    };
    for (const stage of ['theme', 'content']) {
        suite.test(`LobbyMissionDetail.show：${stage} 途中銷毀`, async () => {
            const gate = deferred();
            const dialog = make('LobbyMissionDetailDialogComposite', { _isMounted: true, _screen: null }, {
                ...missionShow,
                _ensureContentAssets: stage === 'content' ? () => gate.promise : () => { throw new Error('touched a destroyed dialog'); },
            });
            const theme = stage === 'theme' ? () => gate.promise : async () => null;
            await withPatched(services(), { specLoader: { getThemeService: theme } }, async () => {
                await killDuring(dialog, gate, () => dialog.show(), null);
            });
        });
    }
    suite.test('LobbyMissionDetail._ensureContentAssets：讀內容途中銷毀', async () => {
        const gate = deferred();
        const dialog = make('LobbyMissionDetailDialogComposite', { _contentSource: null, _contentSchema: null, _contentBinder: {} });
        await withPatched(services(), { resource: { loadJson: () => gate.promise } }, async () => {
            await killDuring(dialog, gate, () => dialog._ensureContentAssets(), {});
        });
    });
    for (const stage of ['confirm', 'rescout']) {
        suite.test(`LobbyMissionDetail._emitAction：${stage} 途中銷毀`, async () => {
            const gate = deferred();
            const logic = require('../assets/scripts/ui/core/HallExecuteConfirm');
            const states = require('../assets/scripts/ui/core/HallDetailActionStates');
            const emitAction = load('LobbyMissionDetailDialogComposite').prototype._emitAction;
            const dialog = make('LobbyMissionDetailDialogComposite', {
                _onIntelConfirmRequested: stage === 'confirm' ? () => gate.promise : async () => 'rescout',
            }, {
                _buildSnapshot: () => ({}),
                _emitAction(this: Bag, action: string) { return action === 're-scout' ? gate.promise : emitAction.call(this, action); },
                _emitActionNow: () => { throw new Error('touched a destroyed dialog'); },
            });
            await withPatched(states, { resolveDetailActionStates: () => ({ states: { execute: { enabled: true } } }) }, () => withPatched(logic, {
                resolveExecutePress: () => 'ask-intel-confirm',
                applyIntelConfirmChoice: () => ({ shouldExecute: true, shouldRescout: stage === 'rescout', intelRevealPercent: 1 }),
            }, async () => {
                await killDuring(dialog, gate, () => dialog._emitAction('execute'), stage === 'confirm' ? 'execute-now' : true);
            }));
        });
    }

    suite.test('TigerTally：載主題框圖後欄位已清空', async () => {
        const gate = deferred();
        const tally = make('TigerTallyComposite', { _cardLoadSeq: [1] }, {
            _slotSprite: () => ({ node: {} }), _buildArtCandidates: () => [], _loadSpriteFrameWithFallback: () => gate.promise,
        });
        await killDuring(tally, gate, () => tally._applyCardArt(1, {}, {}, 1), {});
    });
    suite.test('TigerTally：載圖途中銷毀，不再記警告', async () => {
        const gate = deferred();
        const tally = make('TigerTallyComposite', { _warnedFallbacks: new Set() });
        await withPatched(services(), { resource: { loadSpriteFrame: () => gate.promise } }, async () => {
            await killDuring(tally, gate, () => tally._loadSpriteFrameWithFallback('k', [], 'f'), null);
        });
    });
    one('TigerTallyDetail：載立繪途中銷毀', 'TigerTallyDetailComposite', '_applyArt', {
        fields: { _artImage: { node: {} } },
        methods: (gate) => ({ _buildArtCandidates: () => [], _loadSpriteFrameWithFallback: () => gate }), args: [{}], value: null,
    });

    one('UIScreenPreviewHost.applySkinVariant：換樣式途中銷毀', 'UIScreenPreviewHost', 'applySkinVariant', {
        fields: { _layoutRoot: { name: 'root' }, _binder: { getNode: () => ({}) }, skinResolver: { registerSlots: () => undefined } },
        methods: (gate) => ({ _restyleSkinLayers: () => gate, _touchedOf: () => new Set(['root']) }),
        args: ['v', {}],
    });

    return suite;
}
