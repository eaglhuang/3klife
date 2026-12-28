/**
 * CityUpgradeService.test.ts — 城市升級介面層（getCityScale／checkUpgrade／performUpgrade）的測試。
 * 本輪只寫不跑（派工單規定）。
 */
import { Label, Node, UITransform, view } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { setCityPagesOnForTest } from '../assets/scripts/core/economy/CityPagesFlag';
import { CityStatusPanel } from '../assets/scripts/ui/components/CityStatusPanel';
import {
    disposeUpgradeAnimation,
    playUpgradeAnimation,
    UPGRADE_TOTAL_MS,
    type UpgradeClock,
} from '../assets/scripts/ui/components/CityUpgradeAnimation';
import {
    checkUpgrade,
    createTestSource,
    getCityScale,
    performUpgrade,
    setDataSourceForTest,
} from '../assets/scripts/core/economy/CityUpgradeService';
import { buildFakeCityStatus, type CityStatusFake } from '../assets/scripts/core/economy/CityStatusFake';

/** 可升的中城：經驗足、商業達 70 */
function readyMid(): CityStatusFake {
    const base = buildFakeCityStatus('mid');
    return { ...base, expCurrent: 200, stats: { ...base.stats, commerce: 80, order: 71 } };
}

export function createCityUpgradeServiceSuite(): TestSuite {
    const suite = new TestSuite('CityUpgradeService');

    suite.test('flag 關：getCityScale／checkUpgrade／performUpgrade 皆回 flag-off，不改狀態', () => {
        setCityPagesOnForTest(false);
        setDataSourceForTest(null);
        try {
            const s = getCityScale('xiangyang');
            assert.isFalse(s.ok, 'getCityScale 應為 false');
            const c = checkUpgrade('xiangyang');
            assert.isFalse(c.ok, 'checkUpgrade 應為 false');
            const p = performUpgrade('xiangyang');
            assert.isFalse(p.ok, 'performUpgrade 應為 false');
            assert.equals('flag-off', p.ok ? '' : p.reason);
        } finally {
            setCityPagesOnForTest(null);
        }
    });

    suite.test('flag 開＋FakeSource：performUpgrade 與 getCityScale 回 fake-source-blocked', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(null);
        try {
            const p = performUpgrade('xiangyang');
            assert.equals(false, p.ok);
            assert.equals('fake-source-blocked', p.ok ? '' : p.reason);
            const s = getCityScale('xiangyang');
            assert.equals('fake-source-blocked', s.ok ? '' : s.reason);
        } finally {
            setCityPagesOnForTest(null);
        }
    });

    suite.test('flag 開＋FakeSource：checkUpgrade 同樣擋下（不讓假資料顯示「可升」）', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(null);
        try {
            const c = checkUpgrade('xiangyang');
            assert.equals(false, c.ok);
            assert.equals('fake-source-blocked', c.ok ? '' : c.reason);
        } finally {
            setCityPagesOnForTest(null);
        }
    });

    suite.test('checkUpgrade 條件不足：經驗 62／商業 55 時回 exp-short 與 cond-commerce', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(createTestSource(buildFakeCityStatus('mid')));
        try {
            const c = checkUpgrade('xiangyang');
            assert.equals(false, c.ok);
            if (!c.ok) {
                assert.isTrue(c.reasons.indexOf('exp-short') >= 0, '應含 exp-short');
                assert.isTrue(c.reasons.indexOf('cond-commerce') >= 0, '應含 cond-commerce');
            }
        } finally {
            setDataSourceForTest(null);
            setCityPagesOnForTest(null);
        }
    });

    suite.test('checkUpgrade 條件足：回 ok、下一階為大城、費用為 2000／800', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(createTestSource(readyMid()));
        try {
            const c = checkUpgrade('xiangyang');
            assert.equals(true, c.ok);
            if (c.ok) {
                assert.equals('large', c.next.scale);
                assert.equals(2000, c.cost.silver);
                assert.equals(800, c.cost.grain);
            }
        } finally {
            setDataSourceForTest(null);
            setCityPagesOnForTest(null);
        }
    });

    suite.test('performUpgrade 成功：回 before／after 與 gained，after 為大城', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(createTestSource(readyMid()));
        try {
            const p = performUpgrade('xiangyang');
            assert.equals(true, p.ok);
            if (p.ok) {
                assert.equals('mid', p.before.scale);
                assert.equals('large', p.after.scale);
                assert.equals(3, p.after.tier);
                assert.isTrue(p.gained.length > 0, 'gained 不應為空');
            }
        } finally {
            setDataSourceForTest(null);
            setCityPagesOnForTest(null);
        }
    });

    suite.test('performUpgrade 失敗不改狀態：條件不足時回 reasons，重讀仍為中城', () => {
        setCityPagesOnForTest(true);
        setDataSourceForTest(createTestSource(buildFakeCityStatus('mid')));
        try {
            const p = performUpgrade('xiangyang');
            assert.equals(false, p.ok);
            const again = getCityScale('xiangyang');
            assert.equals(true, again.ok);
            if (again.ok) assert.equals('mid', again.scale);
        } finally {
            setDataSourceForTest(null);
            setCityPagesOnForTest(null);
        }
    });

    // ───────── 以下為升級頁／面板接線測試（需在 cc DevMode 場景中執行） ─────────

    suite.test('面板・旗標關：升級鈕走原路徑（呼叫 handlers.onUpgrade、不建升級頁）', async () => {
        setCityPagesOnForTest(false);
        setDataSourceForTest(null);
        const parent = newParent();
        let called = 0;
        try {
            const panel = new CityStatusPanel(parent, readyMid(), { onUpgrade: () => { called++; } });
            tapUpgrade(panel);
            await flush();
            assert.equals(1, called, '旗標關應照舊呼叫 onUpgrade');
            assert.equals(0, liveOverlays().length, '旗標關不應播升級頁');
        } finally {
            parent.destroy();
            teardownAll();
        }
    });

    suite.test('面板・條件不足：不播、不改狀態，畫面列出未達成原因', async () => {
        setupReady(buildFakeCityStatus('mid'));
        const parent = newParent();
        let called = 0;
        try {
            const panel = new CityStatusPanel(parent, buildFakeCityStatus('mid'), { onUpgrade: () => { called++; } });
            tapUpgrade(panel);
            await flush();
            assert.equals(0, liveOverlays().length, '條件不足不應播升級頁');
            assert.equals(0, called, '條件不足不應呼叫 onUpgrade');
            const again = getCityScale('xiangyang');
            assert.equals('mid', again.ok ? again.scale : '', '條件不足不應改狀態，仍為中城');
            const lbl = panel.root.getChildByName('UpgradeReason')?.getComponent(Label);
            assert.isTrue(!!lbl && lbl.string.length > 0, '應顯示未達成原因文字（內容：差什麼）');
        } finally {
            parent.destroy();
            teardownAll();
        }
    });

    suite.test('面板・升級成功：先播升級頁，handlers.onUpgrade 等跳過或播完後才呼叫', async () => {
        setupReady(readyMid());
        const parent = newParent();
        let called = 0;
        try {
            const panel = new CityStatusPanel(parent, readyMid(), { onUpgrade: () => { called++; } });
            panel.setUpgradeHost(hostNode());
            tapUpgrade(panel);
            await flush();
            assert.equals(1, liveOverlays().length, '升級成功應播升級頁');
            assert.equals(0, called, '播放中不應先呼叫 onUpgrade');
            liveOverlays()[0].emit(Node.EventType.TOUCH_END);
            await flush();
            assert.equals(1, called, '跳過後才呼叫 onUpgrade');
        } finally {
            parent.destroy();
            teardownAll();
        }
    });

    suite.test('(d) 可跳過：點一下後 Promise 立刻 resolve、overlay 節點銷毀', async () => {
        setupReady(readyMid());
        try {
            const run = startAnim();
            const ov = liveOverlays()[0];
            assert.isTrue(ov !== undefined, '播放時應有 overlay');
            ov.emit(Node.EventType.TOUCH_END);
            await flush();
            assert.isTrue(run.isDone(), 'skip 後 Promise 應 resolve');
            assert.isFalse(isAlive(ov), 'overlay 應已銷毀');
            assert.equals(0, liveOverlays().length, '不應殘留 overlay');
        } finally {
            teardownAll();
        }
    });

    suite.test('(e) 直→橫→直連轉 5 次：原地重算、節點不換、尺寸跟著變', async () => {
        setupReady(readyMid());
        const v = view as unknown as ViewStub;
        const origSize = v.getVisibleSize.bind(view);
        const origOn = v.on;
        const origOff = v.off;
        const origEmit = v.emit;
        // mock 的 view 沒有事件匯流排：這裡換成最小替身，讓 canvas-resize 能送到升級頁
        const listeners: Array<{ cb: () => void; target: unknown }> = [];
        v.on = (_e, cb, target) => { listeners.push({ cb, target }); };
        v.off = (_e, cb) => {
            const i = listeners.findIndex((l) => l.cb === cb);
            if (i >= 0) listeners.splice(i, 1);
        };
        v.emit = () => { for (const l of [...listeners]) l.cb.call(l.target); };
        const portrait = { width: 750, height: 1334 };
        const landscape = { width: 1334, height: 750 };
        let sizeNow = portrait;
        v.getVisibleSize = () => sizeNow;
        try {
            const run = startAnim();
            const node = liveOverlays()[0];
            for (let i = 1; i <= 5; i++) {
                sizeNow = i % 2 === 1 ? landscape : portrait; // 第 1 次轉橫，第 2 次轉直，依此類推
                v.emit('canvas-resize');
                const live = liveOverlays();
                assert.equals(1, live.length, `第 ${i} 次後應只剩一個 overlay`);
                assert.isTrue(live[0] === node, `第 ${i} 次：應為同一節點（原地重算）`);
                assert.isTrue(isAlive(node), `第 ${i} 次：節點仍有效`);
                const ui = live[0].getComponent(UITransform)!;
                assert.equals(sizeNow.width, ui.width, `第 ${i} 次：寬應跟隨可視尺寸`);
                assert.equals(sizeNow.height, ui.height, `第 ${i} 次：高應跟隨可視尺寸`);
            }
            assert.isFalse(run.isDone(), 'resize 不應結束升級頁');
        } finally {
            v.getVisibleSize = origSize;
            v.on = origOn;
            v.off = origOff;
            v.emit = origEmit;
            teardownAll();
        }
    });

    suite.test('(f1) 離開頁面：disposeUpgradeAnimation 立刻結束並銷毀 overlay；重複呼叫無副作用', async () => {
        setupReady(readyMid());
        try {
            const run = startAnim();
            const ov = liveOverlays()[0];
            disposeUpgradeAnimation();
            await flush();
            assert.isTrue(run.isDone(), '離開後 Promise 應 resolve');
            assert.isFalse(isAlive(ov), '離開後 overlay 應已銷毀');
            disposeUpgradeAnimation();
            assert.equals(0, liveOverlays().length, '重複離開不應殘留');
        } finally {
            teardownAll();
        }
    });

    suite.test('(f2a) 自動結束：假時鐘推進到總時長前不結束，到點才結束並銷毀 overlay', async () => {
        setupReady(readyMid());
        const clock = new FakeClock();
        try {
            const run = startAnim(clock);
            const ov = liveOverlays()[0];
            clock.advance(UPGRADE_TOTAL_MS - 1);
            await flush();
            assert.isFalse(run.isDone(), '未到總時長前不應結束');
            clock.advance(1);
            await flush();
            assert.isTrue(run.isDone(), '到總時長應結束');
            assert.isFalse(isAlive(ov), '自動結束後 overlay 應已銷毀');
            assert.equals(1, run.endCount(), 'onEnd 應只呼叫一次');
        } finally {
            teardownAll();
        }
    });

    suite.test('(f2b) 自動結束後再推進時間：onEnd 仍只一次，計時已清空', async () => {
        setupReady(readyMid());
        const clock = new FakeClock();
        try {
            const run = startAnim(clock);
            clock.advance(UPGRADE_TOTAL_MS);
            await flush();
            clock.advance(10000);
            await flush();
            assert.equals(1, run.endCount(), '推進後 onEnd 仍只一次');
            assert.equals(0, clock.pendingCount(), '結束後不應殘留計時');
        } finally {
            teardownAll();
        }
    });

    suite.test('(f2c) 跳過後再推進時間：onEnd 只一次，自動結束計時已取消', async () => {
        setupReady(readyMid());
        const clock = new FakeClock();
        try {
            const run = startAnim(clock);
            const ov = liveOverlays()[0];
            clock.advance(400);
            ov.emit(Node.EventType.TOUCH_END);
            await flush();
            assert.equals(1, run.endCount(), '跳過後應結束一次');
            assert.equals(0, clock.pendingCount(), '跳過後計時應取消');
            clock.advance(UPGRADE_TOTAL_MS * 2);
            await flush();
            assert.equals(1, run.endCount(), '跳過後再推進，onEnd 仍只一次');
        } finally {
            teardownAll();
        }
    });

    suite.test('(f2d) 自動結束後再離頁或再點：不重複結束', async () => {
        setupReady(readyMid());
        const clock = new FakeClock();
        try {
            const run = startAnim(clock);
            const ov = liveOverlays()[0];
            clock.advance(UPGRADE_TOTAL_MS);
            await flush();
            disposeUpgradeAnimation();
            ov.emit(Node.EventType.TOUCH_END);
            await flush();
            assert.equals(1, run.endCount(), '自動結束後再離頁或點擊，onEnd 仍只一次');
        } finally {
            teardownAll();
        }
    });

    suite.skip('TODO：貼圖 decRef 次數與 incRef 相符（現況無貼圖、無 incRef 呼叫點；releaseAssets 為空函式，待接美術貼圖後補）', () => {});
    suite.skip('TODO：面板呼叫 playUpgradeAnimation 的參數為 performUpgrade 的 before／after（面板無注入點，無法 spy，現況未驗）', () => {});

    return suite;
}

/** 讓 setTimeout(0) 排空微任務與 then 回呼 */
const flush = (): Promise<void> => new Promise<void>((r) => setTimeout(r, 0));

/** 假時鐘：測試用 advance 推進；到期的計時依時間順序同步觸發 */
class FakeClock implements UpgradeClock {
    private t = 0;
    private timers: Array<{ due: number; cb: () => void; cancelled: boolean }> = [];

    now(): number {
        return this.t;
    }

    schedule(ms: number, cb: () => void): () => void {
        const timer = { due: this.t + ms, cb, cancelled: false };
        this.timers.push(timer);
        return () => { timer.cancelled = true; };
    }

    advance(ms: number): void {
        const end = this.t + ms;
        for (;;) {
            const next = this.timers
                .filter((x) => !x.cancelled && x.due <= end)
                .sort((a, b) => a.due - b.due)[0];
            if (!next) break;
            this.t = next.due;
            this.timers.splice(this.timers.indexOf(next), 1);
            next.cb();
        }
        this.t = end;
    }

    /** 尚未取消、尚未觸發的計時數 */
    pendingCount(): number {
        return this.timers.filter((x) => !x.cancelled).length;
    }
}

/** view 替身的型別（mock 的 view 沒有 on／off／emit，測試需要時自行補上） */
type ViewStub = {
    getVisibleSize: () => { width: number; height: number };
    on: (event: string, cb: () => void, target?: unknown) => void;
    off: (event: string, cb: () => void, target?: unknown) => void;
    emit: (event: string) => void;
};

/** 測試用宿主節點：由測試自建、不依賴 cc.director／cc.find */
let testHost: Node | null = null;
function hostNode(): Node {
    if (!testHost) testHost = new Node('CityUpgradeTestHost');
    return testHost;
}

/** 節點是否仍存活（未銷毀且仍掛在樹上） */
function isAlive(n: Node): boolean {
    return n.isValid && n.parent !== null;
}

/** 目前有效（未銷毀）的升級頁 overlay（面板會把 overlay 掛在面板父節點下，所以整棵子樹都找） */
function liveOverlays(): Node[] {
    const out: Node[] = [];
    const visit = (n: Node): void => {
        for (const c of n.children) {
            if (c.name === 'CityUpgradeOverlay' && isAlive(c)) out.push(c);
            visit(c);
        }
    };
    visit(hostNode());
    return out;
}

function newParent(): Node {
    const p = new Node('CityStatusTestParent');
    hostNode().addChild(p);
    return p;
}

/** 面板的升級鈕（onUpgradeTap 為 private，測試用強制存取） */
function tapUpgrade(panel: CityStatusPanel): void {
    (panel as unknown as { onUpgradeTap(): void }).onUpgradeTap();
}

function setupReady(status: CityStatusFake): void {
    setCityPagesOnForTest(true);
    setDataSourceForTest(createTestSource(status));
}

function teardownAll(): void {
    setDataSourceForTest(null);
    setCityPagesOnForTest(null);
    disposeUpgradeAnimation();
}

/** 以可升條件跑一次 performUpgrade，再把結果送進升級頁（預設用假時鐘，不等真實時間） */
function startAnim(clock: UpgradeClock = new FakeClock()): { isDone: () => boolean; endCount: () => number; clock: UpgradeClock } {
    const p = performUpgrade('xiangyang');
    if (!p.ok) throw new Error(`測試前提失敗：performUpgrade 應 ok，實得 ${p.reason}`);
    let done = false;
    let ends = 0;
    void playUpgradeAnimation(p.before, p.after, p.gained, hostNode(), clock).then(() => { done = true; ends++; });
    return { isDone: () => done, endCount: () => ends, clock };
}
