// @spec-source → 見 docs/cross-reference-index.md
import { director, view } from "cc";
import { SceneLoadProgress } from '../../shared/SceneLoadProgress';
import { SceneName } from "../config/Constants";
import { uiScreenRetainCache } from '../../ui/core/CocosScreenRetainAdapter';
import { battleNeedsRotate, ROTATE_TEXT, showBattleRotateGate, type RotateText } from '../../ui/core/BattleRotateGate';
import { services } from './ServiceLoader';

export class SceneManager {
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
        // 戰場以橫式為佳：直拿時先蓋「請轉橫」整頁，轉橫後自動繼續；可選「照樣進去」（不強迫）或「先不去」
        if (targetSceneName === SceneName.Battle && this._holdForRotate(targetSceneName, data)) return;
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
        director.loadScene(SceneName.Loading, (error: Error | null) => { if (error) SceneLoadProgress.fail(); });
    }

    /** 玩家選過「照樣進去」就不再提示（到下次重開網頁為止） */
    private _rotateWaived = false;

    private _holdForRotate(targetSceneName: string, data: any): boolean {
        let frame: { width: number; height: number } | null = null;
        try { const f = view.getFrameSize(); frame = { width: f.width, height: f.height }; } catch { return false; }
        if (this._rotateWaived || !battleNeedsRotate(frame)) return false;
        const t = (key: string, fallback: string): string => {
            try { const v = services().i18n.t(key); return v && v !== key ? v : fallback; } catch { return fallback; }
        };
        const text: RotateText = {
            title: t('ui.battle.rotate.title', ROTATE_TEXT.title),
            body: t('ui.battle.rotate.body', ROTATE_TEXT.body),
            cancel: t('ui.battle.rotate.cancel', ROTATE_TEXT.cancel),
            proceed: t('ui.battle.rotate.proceed', ROTATE_TEXT.proceed),
        };
        showBattleRotateGate(
            text,
            () => this.switchScene(targetSceneName, data),
            undefined,
            () => { this._rotateWaived = true; this.switchScene(targetSceneName, data); },
        );
        return true;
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
