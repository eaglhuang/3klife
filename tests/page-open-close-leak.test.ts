import { TestSuite, assert } from './TestRunner';

/**
 * 頁面開關 20 次：節點數與還沒歸還的借圖不可增長。
 * 假引擎：真的跑各頁的開關流程、版面與 UxPainter，只數節點與借還次數；不代表真 Cocos 的記憶體。
 * 八個大廳子頁是憑判斷挑的（沒有使用次數資料）；戰場結算用 BattleResultPage。
 */
const CYCLES = 20;

export function createPageOpenCloseLeakSuite(): TestSuite {
    const suite = new TestSuite('page-open-close-leak');

    /** 共用假節點沒有樹的操作；本例期間補上，回傳還原函式 */
    function fakeTree(): () => void {
        const proto = require('cc').Node.prototype;
        const add: Record<string, PropertyDescriptor> = {
            isValid: { get(this: any) { return !this._dead; }, configurable: true },
            activeInHierarchy: { get(this: any) { return this.active; }, configurable: true },
            // 有些元件用 node.parent = x 掛載：要算進子節點，銷毀才傳得到
            parent: {
                get(this: any) { return this._parent ?? null; },
                set(this: any, p: any) {
                    const old = this._parent;
                    if (old) old.children.splice(old.children.indexOf(this), 1);
                    this._parent = p;
                    if (p?.children) p.children.push(this);
                },
                configurable: true,
            },
        };
        const methods: Record<string, unknown> = {
            addChild(this: any, c: any) { c.parent = this; },
            removeFromParent(this: any) { this.parent = null; },
            destroy(this: any) { if (this._dead) return; this.emit('node-destroyed'); for (const c of [...this.children]) c.destroy(); this.removeFromParent(); this._dead = true; },
            destroyAllChildren(this: any) { for (const c of [...this.children]) c.destroy(); },
            once(this: any, e: string, h: (a?: unknown) => void, t?: unknown) { const w = (a?: unknown) => { this.off(e, w, t); h.call(t ?? this, a); }; this.on(e, w, t); },
            setPosition() {}, setScale() {}, setSiblingIndex() {}, getSiblingIndex() { return 0; }, setRotationFromEuler() {},
        };
        for (const [name, value] of Object.entries(methods)) add[name] = { value, writable: true, configurable: true };
        const before = new Map(Object.keys(add).map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)]));
        Object.defineProperties(proto, add);
        const cc = require('cc');
        const patched: Array<[any, string, PropertyDescriptor | undefined]> = [];
        const addTo = (target: any, key: string, value: unknown) => {
            if (key in target) return;
            patched.push([target, key, undefined]);
            target[key] = value;
        };
        addTo(cc.Widget.prototype, 'updateAlignment', () => undefined);
        addTo(cc.UITransform.prototype, 'setAnchorPoint', () => undefined);
        addTo(cc.Color.prototype, 'fromHEX', function (this: unknown) { return this; });
        addTo(cc.Color.prototype, 'multiply', function (this: unknown) { return this; });
        addTo(cc.Color.prototype, 'clone', function (this: unknown) { return this; });
        addTo(cc.Button, 'Transition', { NONE: 0, COLOR: 1, SPRITE: 2, SCALE: 3 });
        addTo(cc.Button, 'EventType', { CLICK: 'click' });
        addTo(cc.Graphics, 'LineCap', { BUTT: 0, ROUND: 1, SQUARE: 2 });
        addTo(cc.Graphics, 'LineJoin', { BEVEL: 0, ROUND: 1, MITER: 2 });
        addTo(cc.Mask, 'Type', { GRAPHICS_RECT: 0, GRAPHICS_ELLIPSE: 1, GRAPHICS_STENCIL: 2, SPRITE_STENCIL: 3 });
        return () => {
            for (const [target, key] of patched) delete target[key];
            for (const [k, d] of before) { if (d) Object.defineProperty(proto, k, d); else delete proto[k]; }
        };
    }

    const count = (n: any): number => n.children.reduce((sum: number, c: any) => sum + count(c), 1);

    /** 數大圖快取的借還 */
    function watchBorrows(): { held: () => number; total: () => number; restore: () => void } {
        const cache = require('../assets/scripts/core/bigimage/BigImageLoaderCc').getBigImageCache();
        const real = cache.acquire;
        let held = 0, total = 0;
        cache.acquire = () => {
            let released = false;
            held += 1; total += 1;
            return { released: false, asset: null, displayAsset: null, release: () => { if (!released) { released = true; held -= 1; } } };
        };
        const res = require('../assets/scripts/core/managers/ServiceLoader').services().resource;
        const realLoad = res.loadSpriteFrame, realRelease = res.releaseSpriteFrame;
        res.loadSpriteFrame = (path: string) => {
            // 名將環圖集是刻意留著共用的快取（GeneralRingAvatar），不算借出
            if (path === 'ui/general-ring/general_ring_sheet') return Promise.resolve(null);
            held += 1; total += 1;
            return Promise.resolve({ isValid: true, originalSize: { width: 1, height: 1 }, rect: { width: 1, height: 1 } });
        };
        res.releaseSpriteFrame = () => { held -= 1; };
        return { held: () => held, total: () => total, restore: () => { cache.acquire = real; res.loadSpriteFrame = realLoad; res.releaseSpriteFrame = realRelease; } };
    }

    function leakTest(name: string, make: (parent: any) => { open: () => void; close: () => void }): void {
        suite.test(`${name} 開關 ${CYCLES} 次不增長`, async () => {
            const restoreTree = fakeTree();
            const borrows = watchBorrows();
            try {
                const { Node } = require('cc');
                const parent = new Node('parent');
                const page = make(parent);
                const sample = () => ({ nodes: count(parent), held: borrows.held() });
                const tick = () => new Promise((r) => setTimeout(r, 0));
                let opened = 0;
                const cycle = async () => { page.open(); await tick(); opened = count(parent); page.close(); await tick(); };
                await cycle();
                const first = sample();
                for (let i = 1; i < CYCLES; i++) await cycle();
                const last = sample();
                console.log(`[leak] ${name} 開著 ${opened} 節點；關後 ${first.nodes}→${last.nodes}；借圖累計 ${borrows.total()}、未還 ${first.held}→${last.held}`);
                assert.isTrue(opened > 1, `${name} 沒有畫出任何節點`);
                assert.isTrue(last.nodes - first.nodes <= 0, `節點 ${first.nodes} → ${last.nodes}`);
                assert.isTrue(last.held - first.held <= 0, `未歸還大圖 ${first.held} → ${last.held}`);
                assert.isTrue(last.held === 0, `關閉後仍借著 ${last.held} 張大圖`);
            } finally {
                borrows.restore();
                restoreTree();
            }
        });
    }

    const lookup = undefined;
    /** 沒給到的宿主方法一律回空 */
    const fakeHost = (over: Record<string, unknown>): any => new Proxy(over, { get: (t: any, k: string) => (k in t ? t[k] : k === 'lookup' ? undefined : () => []) });

    leakTest('更多選單', (parent) => {
        const { openMoreMenu } = require('../assets/scripts/ui/coreux/MoreMenuPage');
        return {
            open: () => openMoreMenu(parent, {
                source: () => ({ session: { wallet: { silverBalance: 0, gemBalance: 0 }, silverBalance: 0, gemBalance: 0, silverLedger: { silverBalance: () => 0 }, military: { cityTroops: 0 }, pendingTournamentRewards: () => [], tournamentStatus: () => ({ phase: 'idle', entriesLeftToday: 0, team: [] }), prison: { prisoners: [] }, offlineBattleSnapshots: [] }, nowMs: 0, prison: { visible: false, dot: false }, lockedOf: () => false, dotOf: () => false }),
                onPick: () => undefined,
            }),
            // 這頁只有按鈕會關：按它的第一顆鈕
            close: () => {
                const find = (n: any): any => (n._events.get('click')?.length ? n : n.children.map(find).find(Boolean));
                find(parent).emit('click');
            },
        };
    });

    leakTest('商城首頁', (parent) => {
        const { ShopHomePage } = require('../assets/scripts/ui/coreux/ShopHomePage');
        const page = new ShopHomePage(parent, { onOpen: () => undefined, onBack: () => undefined }, lookup);
        return { open: () => page.open(), close: () => page.close() };
    });

    leakTest('背包', (parent) => {
        const { BagPage } = require('../assets/scripts/ui/coreux/BagPage');
        const { normalizeInventory } = require('../assets/scripts/core/systems/PlayerInventory');
        const page = new BagPage(parent, { inventory: () => normalizeInventory(null), useItem: () => ({ ok: false }), now: () => 0, openWish: () => undefined, openShop: () => undefined });
        return { open: () => page.open(), close: () => page.close() };
    });

    leakTest('倉庫', (parent) => {
        const { WarehousePage } = require('../assets/scripts/ui/coreux/WarehousePage');
        const page = new WarehousePage(parent, { records: () => [], expansions: () => 0, gems: () => 0, expand: () => false, setLocked: () => false });
        return { open: () => page.open(), close: () => page.close() };
    });

    leakTest('招賢館', (parent) => {
        const { RecruitPage } = require('../assets/scripts/ui/coreux/RecruitPage');
        const page = new RecruitPage(parent, fakeHost({ officer: () => ({ tier: 5, exp: 99999 }), visitWaitMs: () => 0, candidates: () => [{ id: 'zhang-fei', name: '張飛' }, { id: 'guan-yu', name: '關羽' }], ownedIds: () => new Set(['zhang-fei']), heldIds: () => new Set(), gold: () => 0 }));
        return { open: () => page.open(), close: () => page.close() };
    });

    leakTest('設定', (parent) => {
        const { SettingsPage } = require('../assets/scripts/ui/coreux/SettingsPage');
        const page = new SettingsPage(parent, { version: '0', toggles: () => ({}), toggle: () => undefined, restartInfo: () => Promise.resolve({ canRestart: false, canRestore: false }), runRestart: async () => false, exportSave: async () => '' });
        return { open: () => page.open(), close: () => page.close() };
    });

    leakTest('日報', (parent) => {
        const { DailyDispatchPage } = require('../assets/scripts/ui/coreux/DailyDispatchPage');
        const page = new DailyDispatchPage(parent, { report: () => ({ newsRows: [{ index: 0, text: '張飛：今天練兵', speaker: { kind: 'general', id: 'zhang-fei' } }], getFlowView: () => ({ texts: {}, actives: {}, enabled: {} }) }), dispatchState: () => ({ jobs: [], active: [] }), nameOf: (id: string) => id, candidates: () => [], dispatch: () => false, claimRevenge: () => undefined });
        return { open: () => page.openDaily(), close: () => page.close() };
    });

    leakTest('名師圖鑑', (parent) => {
        const { AlbumPage } = require('../assets/scripts/ui/coreux/AlbumPage');
        const page = new AlbumPage(parent, { data: { cards: require('../assets/resources/data/instructor-cards.json'), aliases: require('../assets/resources/data/instructor-card-aliases.json'), artEntries: [], academyCards: [], mentorCards: [] }, source: { ownership: () => ({ owned: true, stars: 1 }), shards: () => 0 } });
        return { open: () => page.open(), close: () => page.close() };
    });

    leakTest('戰場結算', (parent) => {
        const { BattleResultPage } = require('../assets/scripts/ui/coreux/BattleResultPage');
        const page = new BattleResultPage(parent, { onRetry: () => undefined, onLobby: () => undefined });
        const input = { outcome: 'win', stars: 3, heroId: 'zhang-fei', talk: { name: '張飛', line: '贏了' }, exp: [], rewards: [], howToWin: [], whereLost: [], keep: [], report: { goals: [], highlight: null, stats: [], why: '' }, replayAllowed: true };
        return { open: () => page.open(input), close: () => page.close() };
    });

    return suite;
}
