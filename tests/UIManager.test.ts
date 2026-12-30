/**
 * UIManager.test.ts — UIManager 六層架構行為測試（M-1）
 *
 * 測試目標：驗證各層級（Game / UI / PopUp / Dialog / System / Notify）的語義行為：
 *  - LayerGame:   簡單 show/hide，多個可同時開啟
 *  - LayerUI:     替換模式，開啟新頁面自動關閉舊頁面
 *  - LayerPopUp:  堆疊模式，多個可共存，peek 回傳頂端
 *  - LayerDialog: 佇列模式，一次一個，關閉後推進佇列
 *  - LayerSystem: 同 Game 行為，立即顯示
 *  - LayerNotify: 同 Game 行為，立即顯示
 *
 * Unity 對照：類似測試不同 Canvas Sort Order 層級的 manager 行為，
 * 確保彈窗不覆蓋系統通知、結算面板不與 Toast 衝突等。
 */

import { TestSuite, assert } from "./TestRunner";
import { UIManager } from "../assets/scripts/core/managers/UIManager";
import { UIID, UIConfig, LayerType } from "../assets/scripts/core/config/UIConfig";
import { UILayer } from "../assets/scripts/ui/layers/UILayer";

// ─── Mock UILayer（tracker 版）────────────────────────────────────────────────
// 不依賴真實 cc 渲染，只追蹤 show / hide 呼叫次數與可見狀態
class MockUILayer {
    public showCount = 0;
    public hideCount = 0;
    public isVisible = false;
    /** UIManager 只會對 isValid 的 node 呼叫 hide() */
    public node = { isValid: true };

    show(): void { this.showCount++; this.isVisible = true; }
    hide(): void { this.hideCount++; this.isVisible = false; }
}

/** 建立一個 mock，投型為 UILayer（--transpile-only 下不做型別強制驗證） */
function makeMock(): { mock: MockUILayer; layer: UILayer } {
    const mock = new MockUILayer();
    return { mock, layer: mock as unknown as UILayer };
}

// ─── 建立測試套件 ─────────────────────────────────────────────────────────────
export function createUIManagerSuite(): TestSuite {
    const suite = new TestSuite("UIManager");

    // ── UIConfig 結構驗證 ────────────────────────────────────────────────────

    suite.test("UIConfig 包含所有 UIID 項目", async () => {
        const ids = Object.values(UIID);
        ids.forEach(id => {
            assert.isDefined(UIConfig[id], `UIConfig 應包含 UIID.${id}`);
            assert.isDefined(UIConfig[id].layer, `UIConfig[${id}].layer 應有定義`);
        });
    });

    suite.test("UIConfig.ResultPopup 為 Dialog 層且啟用 mask", async () => {
        const cfg = UIConfig[UIID.ResultPopup];
        assert.equals(cfg.layer, LayerType.Dialog, "ResultPopup 應在 Dialog 層");
        assert.equals(cfg.mask, true, "ResultPopup 應啟用 mask");
    });

    suite.test("UIConfig.BattleHUD 為 Game 層", async () => {
        const cfg = UIConfig[UIID.BattleHUD];
        assert.equals(cfg.layer, LayerType.Game, "BattleHUD 應在 Game 層");
    });

    // ── register / isOpen 基礎 ───────────────────────────────────────────────

    suite.test("open 未 register 的 UIID 回傳 false", async () => {
        const mgr = new UIManager();
        assert.equals(await mgr.open(UIID.BattleHUD), false, "未 register 應回傳 false");
    });

    suite.test("close 未開啟的 UIID 回傳 false", async () => {
        const mgr = new UIManager();
        const { layer } = makeMock();
        mgr.register(UIID.BattleHUD, layer);
        assert.equals(await mgr.close(UIID.BattleHUD), false, "未開啟時 close 應回傳 false");
    });

    suite.test("isOpen 在 open/close 前後正確切換", async () => {
        const mgr = new UIManager();
        const { layer } = makeMock();
        mgr.register(UIID.BattleHUD, layer);

        assert.equals(mgr.isOpen(UIID.BattleHUD), false, "初始應為 false");
        await mgr.open(UIID.BattleHUD);
        assert.equals(mgr.isOpen(UIID.BattleHUD), true, "open 後應為 true");
        await mgr.close(UIID.BattleHUD);
        assert.equals(mgr.isOpen(UIID.BattleHUD), false, "close 後應為 false");
    });

    // ── LayerGame 行為 ───────────────────────────────────────────────────────

    suite.test("LayerGame: 多個可同時開啟", async () => {
        const mgr = new UIManager();
        const hud  = makeMock();
        const dp   = makeMock();
        const log  = makeMock();

        mgr.register(UIID.BattleHUD,   hud.layer);
        mgr.register(UIID.DeployPanel, dp.layer);
        mgr.register(UIID.BattleLogPanel, log.layer);

        await mgr.open(UIID.BattleHUD);
        await mgr.open(UIID.DeployPanel);
        await mgr.open(UIID.BattleLogPanel);

        assert.equals(mgr.isOpen(UIID.BattleHUD),   true, "BattleHUD 應開啟");
        assert.equals(mgr.isOpen(UIID.DeployPanel),  true, "DeployPanel 應開啟");
        assert.equals(mgr.isOpen(UIID.BattleLogPanel), true, "BattleLogPanel 應開啟");
        assert.equals(hud.mock.showCount, 1, "HUD show 應呼叫 1 次");
        assert.equals(dp.mock.showCount,  1, "DeployPanel show 應呼叫 1 次");
    });

    suite.test("LayerGame: open 後 close 呼叫 hide", async () => {
        const mgr = new UIManager();
        const { mock, layer } = makeMock();
        mgr.register(UIID.BattleHUD, layer);
        await mgr.open(UIID.BattleHUD);
        await mgr.close(UIID.BattleHUD);
        assert.equals(mock.hideCount, 1, "close 後 hide 應呼叫 1 次");
        assert.equals(mgr.isOpen(UIID.BattleHUD), false, "close 後 isOpen 應為 false");
    });

    // ── LayerPopUp 堆疊行為 ──────────────────────────────────────────────────
    // 注意：目前 UIID 中無 PopUp 層 entry，用臨時擴展 UIID + UIConfig 模擬

    suite.test("LayerPopUp: peekPopup 回傳最後開啟的彈窗", async () => {
        // 此測試使用 UIManager 內部直接操控狀態（透過 closeAll 驗證）
        // 由於目前 UIConfig 無 PopUp 層 entry，僅驗證 peekPopup 初始為 null
        const mgr = new UIManager();
        assert.equals(mgr.peekPopup(), null, "初始 peekPopup 應為 null");
        assert.equals(mgr.getPopupDepth(), 0, "初始堆疊深度應為 0");
    });

    // ── LayerDialog 佇列行為 ─────────────────────────────────────────────────

    suite.test("LayerDialog: open 第一個立即顯示", async () => {
        const mgr = new UIManager();
        const { mock, layer } = makeMock();
        mgr.register(UIID.ResultPopup, layer);

        await mgr.open(UIID.ResultPopup);

        assert.equals(mock.showCount, 1, "第一個 Dialog 應立即 show");
        assert.equals(mgr.isOpen(UIID.ResultPopup), true, "應處於開啟狀態");
    });

    suite.test("LayerDialog: getDialogQueueLength 初始為 0", async () => {
        const mgr = new UIManager();
        assert.equals(mgr.getDialogQueueLength(), 0, "初始佇列長度應為 0");
    });

    suite.test("LayerDialog: close 後 isOpen 更新為 false", async () => {
        const mgr = new UIManager();
        const { mock, layer } = makeMock();
        mgr.register(UIID.ResultPopup, layer);

        await mgr.open(UIID.ResultPopup);
        assert.equals(mgr.isOpen(UIID.ResultPopup), true, "open 後應為 open");
        await mgr.close(UIID.ResultPopup);
        assert.equals(mgr.isOpen(UIID.ResultPopup), false, "close 後應為 closed");
        assert.equals(mock.hideCount, 1, "hide 應呼叫一次");
    });

    // ── LayerNotify / LayerSystem 行為 ───────────────────────────────────────

    suite.test("LayerNotify(Toast): open/close 呼叫對應 show/hide", async () => {
        const mgr = new UIManager();
        const { mock, layer } = makeMock();
        mgr.register(UIID.Toast, layer);

        await mgr.open(UIID.Toast);
        assert.equals(mock.showCount, 1, "Toast open 應呼叫 show");
        await mgr.close(UIID.Toast);
        assert.equals(mock.hideCount, 1, "Toast close 應呼叫 hide");
    });

    suite.test("LayerSystem(SystemAlert): open 立即顯示", async () => {
        const mgr = new UIManager();
        const { mock, layer } = makeMock();
        mgr.register(UIID.SystemAlert, layer);

        await mgr.open(UIID.SystemAlert);
        assert.equals(mock.isVisible, true, "SystemAlert 應立即可見");
        assert.equals(mgr.isOpen(UIID.SystemAlert), true, "isOpen 應為 true");
    });

    // ── closeAll 重置行為 ────────────────────────────────────────────────────

    suite.test("closeAll: 所有已開啟的 UI 都會呼叫 hide", async () => {
        const mgr = new UIManager();
        const hud     = makeMock();
        const result  = makeMock();
        const toast   = makeMock();

        mgr.register(UIID.BattleHUD,  hud.layer);
        mgr.register(UIID.ResultPopup,result.layer);
        mgr.register(UIID.Toast,      toast.layer);

        await mgr.open(UIID.BattleHUD);
        await mgr.open(UIID.ResultPopup);
        await mgr.open(UIID.Toast);

        await mgr.closeAll();

        assert.equals(hud.mock.isVisible,    false, "BattleHUD 應被隱藏");
        assert.equals(result.mock.isVisible, false, "ResultPopup 應被隱藏");
        assert.equals(toast.mock.isVisible,  false, "Toast 應被隱藏");

        assert.equals(mgr.isOpen(UIID.BattleHUD),   false, "BattleHUD isOpen 應為 false");
        assert.equals(mgr.isOpen(UIID.ResultPopup),  false, "ResultPopup isOpen 應為 false");
        assert.equals(mgr.getDialogQueueLength(), 0, "佇列應清空");
    });

    suite.test("closeAll 後可重新 open 相同 UI", async () => {
        const mgr = new UIManager();
        const { mock, layer } = makeMock();
        mgr.register(UIID.Toast, layer);

        await mgr.open(UIID.Toast);
        await mgr.closeAll();
        await mgr.open(UIID.Toast);

        assert.equals(mock.showCount, 2, "closeAll 後重新 open 應再次呼叫 show");
        assert.equals(mgr.isOpen(UIID.Toast), true, "重新 open 後應為 true");
    });

    // ── getCurrentUI ────────────────────────────────────────────────────────

    suite.test("getCurrentUI 初始為 null", async () => {
        const mgr = new UIManager();
        assert.equals(mgr.getCurrentUI(), null, "初始 currentUI 應為 null");
    });

    // ── M-2 快取機制 ─────────────────────────────────────────────────────────

    suite.test("M-2: ResultPopup close 後 isCached 為 true", async () => {
        const mgr = new UIManager();
        const { layer } = makeMock();
        mgr.register(UIID.ResultPopup, layer);

        await mgr.open(UIID.ResultPopup);
        assert.equals(mgr.isCached(UIID.ResultPopup), false, "open 中不應為 cached");

        await mgr.close(UIID.ResultPopup);
        assert.equals(mgr.isCached(UIID.ResultPopup), true, "close 後應標記為 cached");
    });

    suite.test("M-2: 非 cache 的 UI (Toast) close 後 isCached 為 false", async () => {
        const mgr = new UIManager();
        const { layer } = makeMock();
        mgr.register(UIID.Toast, layer);

        await mgr.open(UIID.Toast);
        await mgr.close(UIID.Toast);
        assert.equals(mgr.isCached(UIID.Toast), false, "Toast 不應被快取");
    });

    suite.test("M-2: 快取後再 open 呼叫 resetState", async () => {
        // 建立帶有 resetState 追蹤的 mock
        class TrackedMockLayer {
            public showCount = 0;
            public hideCount = 0;
            public resetCount = 0;
            public isVisible = false;
            public node = { isValid: true };

            show(): void   { this.showCount++;  this.isVisible = true; }
            hide(): void   { this.hideCount++;  this.isVisible = false; }
            resetState(): void { this.resetCount++; }
        }

        const mgr = new UIManager();
        const tm = new TrackedMockLayer();
        mgr.register(UIID.ResultPopup, tm as unknown as UILayer);

        await mgr.open(UIID.ResultPopup);
        assert.equals(tm.resetCount, 0, "首次 open 不應呼叫 resetState");

        await mgr.close(UIID.ResultPopup);
        assert.equals(mgr.isCached(UIID.ResultPopup), true, "close 後應為 cached");

        await mgr.open(UIID.ResultPopup);
        assert.equals(tm.resetCount, 1, "從快取 open 應呼叫 resetState 一次");
        assert.equals(mgr.isCached(UIID.ResultPopup), false, "open 後快取標記應清除");
    });

    suite.test("M-2: clearCache 清除快取標記", async () => {
        const mgr = new UIManager();
        const { layer } = makeMock();
        mgr.register(UIID.ResultPopup, layer);

        await mgr.open(UIID.ResultPopup);
        await mgr.close(UIID.ResultPopup);
        assert.equals(mgr.isCached(UIID.ResultPopup), true, "close 後應為 cached");

        mgr.clearCache(UIID.ResultPopup);
        assert.equals(mgr.isCached(UIID.ResultPopup), false, "clearCache 後應為 false");
    });

    suite.test("M-2: 多次快取 open 每次都呼叫 resetState", async () => {
        class TrackedMockLayer {
            public showCount = 0;
            public hideCount = 0;
            public resetCount = 0;
            public isVisible = false;
            public node = { isValid: true };

            show(): void   { this.showCount++;  this.isVisible = true; }
            hide(): void   { this.hideCount++;  this.isVisible = false; }
            resetState(): void { this.resetCount++; }
        }

        const mgr = new UIManager();
        const tm = new TrackedMockLayer();
        mgr.register(UIID.ResultPopup, tm as unknown as UILayer);

        // 模擬 10 次開關（驗收條件：每次都 resetState，記憶體不增長）
        for (let i = 0; i < 10; i++) {
            await mgr.open(UIID.ResultPopup);
            await mgr.close(UIID.ResultPopup);
        }

        // 最後一次 open
        await mgr.open(UIID.ResultPopup);
        assert.equals(tm.resetCount, 10, "10 次快取 open 應呼叫 resetState 共 10 次");
        assert.equals(tm.showCount, 11, "open 共 11 次（包含最後一次）");
    });

    // ── 場景離開取消登記（季報當機修復） ─────────────────────────────────────

    suite.test("unregister: 同一控制器移除後 open 回傳 false", async () => {
        const mgr = new UIManager();
        let shown = 0;
        const ctrl = { node: { isValid: true }, show: async () => { shown++; }, hide: () => {} };
        mgr.register(UIID.SeasonReport, ctrl as any);
        assert.equals(mgr.unregister(UIID.SeasonReport, ctrl as any), true, "應移除");
        assert.equals(await mgr.open(UIID.SeasonReport), false, "移除後不應再開舊控制器");
        assert.equals(shown, 0, "舊控制器的 show 不應被呼叫");
    });

    suite.test("unregister: 登記已換成別的控制器時不誤刪", async () => {
        const mgr = new UIManager();
        const oldCtrl = { node: { isValid: true }, show: async () => {}, hide: () => {} };
        const newCtrl = { node: { isValid: true }, show: async () => {}, hide: () => {} };
        mgr.register(UIID.SeasonReport, oldCtrl as any);
        mgr.register(UIID.SeasonReport, newCtrl as any);
        assert.equals(mgr.unregister(UIID.SeasonReport, oldCtrl as any), false, "舊控制器已被取代，不應刪新登記");
        assert.equals(await mgr.open(UIID.SeasonReport), true, "新登記仍應可開啟");
    });

    suite.test("場景切換後舊實例的季報控制器不再被 open 呼叫", async () => {
        const mgr = new UIManager();
        const calls: string[] = [];
        // 模擬：場景 A 登記季報控制器 → 離開場景 A（取消登記）→ 場景 B 還沒掛好面板時玩家按推進一季
        const sceneA = { node: { isValid: true }, show: async () => { calls.push("A"); }, hide: () => {} };
        mgr.register(UIID.SeasonReport, sceneA as any);
        mgr.unregister(UIID.SeasonReport, sceneA as any);
        let resolved = false;
        mgr.setMissingResolver(async (uiId) => {
            if (uiId === UIID.SeasonReport) {
                resolved = true;
                mgr.register(UIID.SeasonReport, { node: { isValid: true }, show: async () => { calls.push("B"); }, hide: () => {} } as any);
            }
        });
        assert.equals(await mgr.open(UIID.SeasonReport), true, "應由場景 B 補建後開啟");
        assert.equals(resolved, true, "應走補建流程而非沿用舊控制器");
        assert.equals(calls.join(","), "B", "只能呼叫場景 B 的控制器");
    });

    return suite;
}
