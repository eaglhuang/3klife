/**
 * LifeWalkSheetFigure.ts — 生活圈（玩家大街）武將走路格圖的轉接
 *
 *  - 有走路格圖的武將：隱藏 QHeadView 的 head（全身圖／圓頭都不畫），在同一層掛 WalkSheetView；影子保留在 root 下。
 *  - 走路時換 walk、停下換 idle；朝向跟著水平移動方向（向左翻子節點，不動根節點）。
 *  - 位置由 root 決定（root 原點＝腳底），格圖的腳底錨點對齊 root 原點，所以腳會貼到影子上。
 *  - destroy 後 head 還原（池裡的 QHeadView 下次可以走一般全身圖）；重複呼叫無效。
 *  - 貼圖不歸這裡管：由呼叫端在離開場景時 releaseWalkSheetTextures()。
 */
import { Node, Texture2D } from 'cc';
import type { QHeadView } from '../../../shared/presentation/anim/cocos/QAnimCocosView';
import { WalkSheetView } from '../../../shared/presentation/anim/cocos/WalkSheetView';
import type { WalkClipName, WalkSheetConfig } from '../../../shared/presentation/anim/WalkSheetModel';

/** 移動判定門檻（像素）：每幀位移小於這個值視為停著 */
const MOVE_EPS = 0.01;
/** 影子原圖半寬（與 QHeadView 的影子比例一致） */
const SHADOW_HALF_W = 26;

export class LifeWalkSheetFigure {
    private readonly head: Node;
    private readonly shadow: Node;
    private view: WalkSheetView | null;
    private motion: WalkClipName = 'idle';
    private facing: 1 | -1 = 1;
    private lastX = NaN;
    private lastY = NaN;
    private destroyed = false;

    private constructor(view: QHeadView, sheet: WalkSheetView) {
        this.head = view.head;
        this.shadow = view.shadow;
        this.view = sheet;
        this.head.active = false;
    }

    /**
     * 掛上格圖：在 view.root 下建 WalkSheetView（與 head 同層），隱藏 head。
     * tex 必須已載好（loadWalkSheetTexture 的結果）；bodyH＝目前顯示身高（像素）。
     */
    static attach(view: QHeadView, tex: Texture2D, cfg: WalkSheetConfig, bodyH: number): LifeWalkSheetFigure {
        const sheet = new WalkSheetView(view.root, tex, cfg, bodyH);
        return new LifeWalkSheetFigure(view, sheet);
    }

    /** 目前動作（idle／walk）；銷毀後保持最後的值 */
    get currentMotion(): WalkClipName { return this.motion; }

    /** 目前朝向（1＝右、-1＝左） */
    get currentFacing(): 1 | -1 { return this.facing; }

    get isDestroyed(): boolean { return this.destroyed; }

    /** 換動作；同一動作不重設 */
    setMotion(name: WalkClipName): void {
        if (this.destroyed || name === this.motion) return;
        this.motion = name;
        this.view?.setMotion(name);
    }

    /** 朝向；只在改變時動作 */
    setFacing(dir: 1 | -1): void {
        if (this.destroyed || dir === this.facing) return;
        this.facing = dir;
        this.view?.setFacing(dir);
    }

    /**
     * 每幀呼叫（在位置已更新之後）：依位移決定 walk／idle 與朝向，同步身高與影子，再推動格圖。
     * 位移由本類別自己記上一幀的位置，所以不論是走、被拖、被帶路，只要位置在動就會 walk。
     */
    follow(x: number, y: number, bodyH: number, dt: number): void {
        if (this.destroyed) return;
        const dx = Number.isFinite(this.lastX) ? x - this.lastX : 0;
        const dy = Number.isFinite(this.lastY) ? y - this.lastY : 0;
        this.lastX = x;
        this.lastY = y;
        const moving = Math.hypot(dx, dy) > MOVE_EPS;
        this.setMotion(moving ? 'walk' : 'idle');
        if (Math.abs(dx) > MOVE_EPS) this.setFacing(dx < 0 ? -1 : 1);
        this.setBodyHeight(bodyH);
        // 影子跟身高走；QHeadView.apply 每幀會覆寫影子縮放，所以這裡要在它之後設
        if (bodyH > 0) {
            const k = (bodyH * 0.24) / SHADOW_HALF_W;
            this.shadow.setScale(k, k, 1);
        }
        this.view?.tick(dt);
    }

    /** 顯示身高（像素）；0 或負數忽略 */
    setBodyHeight(px: number): void {
        if (this.destroyed || !(px > 0)) return;
        this.view?.setBodyHeight(px);
    }

    /** 每幀推進（不移動時也可用） */
    tick(dt: number): void {
        if (this.destroyed) return;
        this.view?.tick(dt);
    }

    /** 拆掉格圖、還原 head。可重複呼叫；節點已銷毀時只做能做的部分 */
    destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        const sheet = this.view;
        this.view = null;
        if (sheet) sheet.destroy();
        if (this.head.isValid !== false) this.head.active = true; // 節點已銷毀時不碰
    }
}
