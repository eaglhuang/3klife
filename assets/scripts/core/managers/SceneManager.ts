// @spec-source → 見 docs/cross-reference-index.md
import { director } from "cc";
import { SceneLoadProgress } from '../../shared/SceneLoadProgress';
import { coverDeadline } from '../../shared/CoverDeadline';
import { SceneName } from "../config/Constants";
import { tapGuard } from '../systems/TapGuardCore';
import { uiScreenRetainCache } from '../../ui/core/CocosScreenRetainAdapter';

export class SceneManager {
    /** 由 ServiceLoader 掛上 */
    public canLeave: (() => boolean) | null = null;
    private targetScene: string = "";
    private sceneData: any = null;
    private beforeSwitchListeners: Array<(targetSceneName: string) => void> = [];

    /**
     * 登記「離開目前場景前」要做的事（同步執行，在 director.loadScene 之前），例如把 UI 停放到 UIScreenRetainCache。
     * 回傳取消登記的函式；場景元件請在 onDestroy 取消。單一監聽者丟例外不影響其他監聽者與換場。
     */
    public onBeforeSwitch(listener: (targetSceneName: string) => void): () => void {
        this.beforeSwitchListeners.push(listener);
        return () => {
            const index = this.beforeSwitchListeners.indexOf(listener);
            if (index >= 0) this.beforeSwitchListeners.splice(index, 1);
        };
    }

    /**
     * 切換場景：A -> LoadingScene -> B
     * 呼叫此函式將進入共用的輕量中繼場景（LoadingScene），藉此安全釋放前場景記憶體
     */
    public switchScene(targetSceneName: string, data?: any): void {
        // 戰果還沒記好：任何離場路徑都不放行（擋住畫面的提示由結算端開）
        if (this.canLeave && !this.canLeave()) { console.warn('[SceneManager] 戰果還沒記好，不切換場景'); return; }
        this.targetScene = targetSceneName;
        this.sceneData = data;
        this.boardRenderer = null; // 場景切換時清除舊場景的 boardRenderer 參照
        for (const listener of [...this.beforeSwitchListeners]) {
            try { listener(targetSceneName); } catch (error) { console.warn('[SceneManager] onBeforeSwitch 監聽者失敗', error); }
        }
        // 去戰鬥以外的場景（登入、換檔、回大廳）一律作廢停放的大廳介面：戰場→登入時沒有大廳實例可自行清，
        // 不清的話停放的大廳 UI 樹會一直佔手機記憶體，直到下次進大廳才被覆蓋。
        if (targetSceneName !== SceneName.Battle) {
            try { uiScreenRetainCache().invalidatePrefix('lobby/'); } catch (error) { console.warn('[SceneManager] 作廢大廳停放介面失敗', error); }
        }
        if (targetSceneName === SceneName.Lobby || targetSceneName === SceneName.Battle) {
            SceneLoadProgress.begin('正在準備載入場景');
        } else SceneLoadProgress.complete();
        tapGuard.holdScene(); // released on the next scene launch
        coverDeadline.arm(); // 解除：LoadingScene 換場成功，或戰場揭開畫面
        director.loadScene(SceneName.Loading, (error: Error | null) => { if (error) SceneLoadProgress.fail(); });
    }

    /**
     * 取得切換目標與夾帶的資料，供 LoadingScene 讀取
     */
    public getTargetScene(): { name: string, data: any } {
        return { name: this.targetScene, data: this.sceneData };
    }

    /**
     * 直接設定下一場景（不觸發 LoadingScene 橋接），供 QA preview 工作流使用
     */
    public setNextScene(name: string, data?: any): void {
        this.targetScene = name;
        this.sceneData = data ?? null;
    }

    // ─── View Bridge ────────────────────────────────────────────────────────
    private boardRenderer: any = null;

    /**
     * 註冊當前場景的 BoardRenderer（由 BattleScene.start 呼叫）
     */
    public registerBoardRenderer(renderer: any): void {
        this.boardRenderer = renderer;
    }

    /**
     * 取得當前場景的 BoardRenderer
     */
    public getBoardRenderer(): any {
        return this.boardRenderer;
    }
}
