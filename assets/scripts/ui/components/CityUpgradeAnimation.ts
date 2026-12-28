/**
 * CityUpgradeAnimation — 城市升級全螢幕頁（v66，取代原空殼 stub）。
 *
 * playUpgradeAnimation(from, to, gained, parent, clock?)：全螢幕 overlay，城牆由小變大，顯示階名與「多了什麼」，
 * 點一下跳到結束；播完自動結束。結束 resolve 並銷毀 overlay，只會結束一次。
 * parent 由呼叫端注入（大廳彈窗最上層節點，取得方式同其他全螢幕頁：this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node）；
 * parent 為 null 時直接 resolve，不建立節點、不碰 cc.director。
 * clock 可注入（預設真實時間）：測試用假時鐘推進到結束，不靠等待。
 *
 * 規則：
 * - 不自己算數值：階名與獲得項目全部來自 performUpgrade 回傳（from／to／gained）。
 * - Graphics 底與 Label 分開節點（各自一個 Node）。
 * - 直式與橫式：以 view 可視尺寸，轉向時由 relayout() 原地重算尺寸與位置（不重建節點、不重播）。
 * - 圖缺用暫代：本輪只用 Graphics 色塊（城牆色塊依規模高度）。沒有載入任何貼圖，所以離頁無貼圖要 decRef。
 *   之後接美術貼圖時，在 UpgradeOverlaySession.releaseAssets() 內對每張貼圖 decRef。
 * - 呼叫端只在 performUpgrade ok 之後才呼叫本函式。
 */
import { Color, Graphics, Label, Node, Tween, UIOpacity, UITransform, Vec3, tween, view } from 'cc';
import type { CityScaleInfo } from '../../core/economy/CityUpgradeService';
import { tr } from '../world/anim/WorldMapI18n';

/** 時間軸（秒） */
const T_FADE_IN = 0.3;
const T_GROW = 0.9;
const T_TEXT = 0.4;
const T_HOLD = 0.8;

/** 整段演出時長（毫秒）：播完自動結束用 */
export const UPGRADE_TOTAL_MS = Math.round((T_FADE_IN + T_GROW + T_TEXT * 2 + T_HOLD) * 1000);

/** 可注入的時鐘：now 取目前時間；schedule 在 ms 後呼叫 cb，回傳取消函式 */
export interface UpgradeClock {
    now(): number;
    schedule(ms: number, cb: () => void): () => void;
}

/** 預設時鐘：真實時間 */
const realClock: UpgradeClock = {
    now: () => Date.now(),
    schedule: (ms, cb) => {
        const id = setTimeout(cb, ms);
        return () => clearTimeout(id);
    },
};

const COLOR_BG = new Color(0, 0, 0, 215);
const COLOR_STONE = [
    new Color(150, 130, 110, 255),
    new Color(170, 150, 120, 255),
    new Color(190, 170, 130, 255),
    new Color(210, 185, 140, 255),
    new Color(230, 200, 120, 255),
];
const COLOR_WHITE = new Color(255, 255, 255, 255);
const COLOR_GOLD = new Color(255, 214, 120, 255);

let activeSession: UpgradeOverlaySession | null = null;

/** 全螢幕升級頁：外部只呼叫本函式。同時只會有一頁。 */
export function playUpgradeAnimation(
    from: CityScaleInfo,
    to: CityScaleInfo,
    gained: readonly string[] = [],
    parent: Node | null = null,
    clock: UpgradeClock = realClock,
): Promise<void> {
    const prev = activeSession;
    activeSession = null;
    if (prev) prev.finish();
    if (!parent) return Promise.resolve();
    return new Promise<void>((resolve) => {
        const s: UpgradeOverlaySession = new UpgradeOverlaySession(from, to, gained, parent, clock, () => {
            if (activeSession === s) activeSession = null;
            resolve();
        });
        activeSession = s;
        s.start();
    });
}

/** 轉向等外部事件：重算目前升級頁的尺寸與位置（沒有升級頁時不動作） */
export function relayoutUpgradeAnimation(): void {
    activeSession?.relayout();
}

/** 只給測試或離頁用：強制結束目前的升級頁（會 resolve）。 */
export function disposeUpgradeAnimation(): void {
    const s = activeSession;
    activeSession = null;
    if (s) s.finish();
}

function makeNode(parent: Node, name: string, w: number, h: number): Node {
    const n = new Node(name);
    n.addComponent(UITransform).setContentSize(w, h);
    parent.addChild(n);
    return n;
}

class UpgradeOverlaySession {
    private root: Node | null = null;
    private tweenTargets: Array<Node | UIOpacity> = [];
    private bgNode: Node | null = null;
    private blockNode: Node | null = null;
    private nameNode: Node | null = null;
    private gainNode: Node | null = null;
    private hintNode: Node | null = null;
    private cancelTimer: (() => void) | null = null;
    private done = false;

    constructor(
        private readonly from: CityScaleInfo,
        private readonly to: CityScaleInfo,
        private readonly gained: readonly string[],
        private readonly host: Node,
        private readonly clock: UpgradeClock,
        private readonly onDone: () => void,
    ) {}

    start(): void {
        view.on('canvas-resize', this.onResize, this);
        this.build();
        this.cancelTimer = this.clock.schedule(UPGRADE_TOTAL_MS, () => {
            this.cancelTimer = null;
            this.finish();
        });
        this.play();
    }

    /** 點一下跳到結束狀態並結束 */
    skip(): void {
        if (this.done) return;
        this.showFinal();
        this.finish();
    }

    /** 結束：取消自動結束計時、停止動畫、銷毀節點、resolve（只會執行一次） */
    finish(): void {
        if (this.done) return;
        this.done = true;
        if (this.cancelTimer) {
            this.cancelTimer();
            this.cancelTimer = null;
        }
        view.off('canvas-resize', this.onResize, this);
        this.destroyOverlay();
        this.onDone();
    }

    /** 轉向：原地重算尺寸與位置，不重建節點、不重播。已銷毀的節點會略過。 */
    relayout(): void {
        if (this.done || !this.root || !this.root.isValid) return;
        this.layout();
    }

    private onResize(): void {
        this.relayout();
    }

    /** 停掉所有 tween、銷毀 overlay，並清空引用 */
    private destroyOverlay(): void {
        for (const t of this.tweenTargets) Tween.stopAllByTarget(t);
        this.tweenTargets = [];
        if (this.root) {
            Tween.stopAllByTarget(this.root);
            if (this.root.isValid) this.root.destroy();
        }
        this.releaseAssets();
        this.root = null;
        this.bgNode = null;
        this.blockNode = null;
        this.nameNode = null;
        this.gainNode = null;
        this.hintNode = null;
    }

    /** 本輪沒有載入貼圖；接美術圖時在此對每張貼圖 decRef */
    private releaseAssets(): void {}

    /** 建立所有節點（只做一次）；尺寸與位置交給 layout() */
    private build(): void {
        const root = makeNode(this.host, 'CityUpgradeOverlay', 0, 0);
        this.root = root;
        const rootOpacity = root.addComponent(UIOpacity);
        rootOpacity.opacity = 0;
        this.tweenTargets.push(rootOpacity);
        root.on(Node.EventType.TOUCH_END, () => this.skip(), this);

        // 底：Graphics 全螢幕半透明黑（獨立節點）
        this.bgNode = makeNode(root, 'UpgradeBg', 0, 0);
        this.bgNode.addComponent(Graphics);

        // 城牆色塊（獨立節點）
        this.blockNode = makeNode(root, 'UpgradeBlock', 0, 0);
        this.blockNode.addComponent(Graphics);
        this.blockNode.setScale(0.3, 0.3, 1);
        this.tweenTargets.push(this.blockNode);

        // 階名：Label 獨立節點
        this.nameNode = makeNode(root, 'UpgradeName', 0, 56);
        const nameLabel = this.nameNode.addComponent(Label);
        nameLabel.string = `${this.from.name} → ${this.to.name}`;
        nameLabel.fontSize = 36;
        nameLabel.lineHeight = 40;
        nameLabel.color = COLOR_GOLD;
        const nameOpacity = this.nameNode.addComponent(UIOpacity);
        nameOpacity.opacity = 0;
        this.tweenTargets.push(nameOpacity);

        // 多了什麼：Label 獨立節點（內容來自 performUpgrade 的 gained）
        this.gainNode = makeNode(root, 'UpgradeGained', 0, 180);
        const gainLabel = this.gainNode.addComponent(Label);
        gainLabel.string = this.gainedText();
        gainLabel.fontSize = 24;
        gainLabel.lineHeight = 30;
        gainLabel.color = COLOR_WHITE;
        const gainOpacity = this.gainNode.addComponent(UIOpacity);
        gainOpacity.opacity = 0;
        this.tweenTargets.push(gainOpacity);

        // 提示：可跳過
        this.hintNode = makeNode(root, 'UpgradeHint', 0, 28);
        const hintLabel = this.hintNode.addComponent(Label);
        hintLabel.string = tr('city.upgrade.skip', '點一下跳過');
        hintLabel.fontSize = 16;
        hintLabel.lineHeight = 20;
        hintLabel.color = COLOR_WHITE;

        this.layout();
    }

    /** 依目前可視尺寸設定各節點的大小、位置與色塊外形（原地更新） */
    private layout(): void {
        const root = this.alive(this.root);
        if (!root) return;
        const size = view.getVisibleSize();
        const w = size.width;
        const h = size.height;
        const minSide = Math.min(w, h);

        root.getComponent(UITransform)?.setContentSize(w, h);
        root.setPosition(0, 0, 0);

        const bg = this.alive(this.bgNode);
        if (bg) {
            bg.getComponent(UITransform)?.setContentSize(w, h);
            const bgG = bg.getComponent(Graphics);
            if (bgG) {
                bgG.clear();
                bgG.fillColor = COLOR_BG;
                bgG.rect(-w / 2, -h / 2, w, h);
                bgG.fill();
            }
        }

        // 城牆色塊：高度依目標規模
        const tierIdx = Math.max(0, Math.min(COLOR_STONE.length - 1, this.to.tier));
        const blockW = minSide * 0.5;
        const blockH = blockW * (0.5 + 0.12 * tierIdx);
        const block = this.alive(this.blockNode);
        if (block) {
            block.getComponent(UITransform)?.setContentSize(blockW, blockH);
            block.setPosition(0, h * 0.12, 0);
            const blockG = block.getComponent(Graphics);
            if (blockG) {
                blockG.clear();
                blockG.fillColor = COLOR_STONE[tierIdx];
                blockG.rect(-blockW / 2, -blockH / 2, blockW, blockH);
                blockG.fill();
                const merlon = blockW / 10;
                blockG.fillColor = COLOR_WHITE;
                for (let i = 0; i < 5; i++) {
                    const x = -blockW / 2 + merlon + i * 2 * merlon;
                    blockG.rect(x, blockH / 2, merlon, merlon * 0.8);
                }
                blockG.fill();
            }
        }

        const name = this.alive(this.nameNode);
        if (name) {
            name.getComponent(UITransform)?.setContentSize(w, 56);
            name.setPosition(0, h * 0.12 + blockH / 2 + 60, 0);
        }

        const gain = this.alive(this.gainNode);
        if (gain) {
            gain.getComponent(UITransform)?.setContentSize(w * 0.8, 180);
            gain.setPosition(0, h * 0.12 - blockH / 2 - 120, 0);
        }

        const hint = this.alive(this.hintNode);
        if (hint) {
            hint.getComponent(UITransform)?.setContentSize(w, 28);
            hint.setPosition(0, -h / 2 + 40, 0);
        }
    }

    /** 節點仍有效才回傳，否則 null（不引用已銷毀節點） */
    private alive(n: Node | null): Node | null {
        return n && n.isValid ? n : null;
    }

    private gainedText(): string {
        const head = tr('city.upgrade.gained', '多了');
        if (this.gained.length === 0) return `${head}：${tr('city.upgrade.none', '（無新增）')}`;
        return `${head}：\n` + this.gained.map((g) => `・${g}`).join('\n');
    }

    /** 依時間軸播放：底淡入 → 城牆由小變大 → 階名與獲得項目淡入；結束由時鐘負責 */
    private play(): void {
        const root = this.alive(this.root);
        const block = this.alive(this.blockNode);
        const nameN = this.alive(this.nameNode);
        const gainN = this.alive(this.gainNode);
        if (!root || !block || !nameN || !gainN) return;
        const rootOpacity = root.getComponent(UIOpacity)!;
        const nameOpacity = nameN.getComponent(UIOpacity)!;
        const gainOpacity = gainN.getComponent(UIOpacity)!;

        tween(rootOpacity).to(T_FADE_IN, { opacity: 255 }).start();
        tween(block).delay(T_FADE_IN).to(T_GROW, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start();
        tween(nameOpacity).delay(T_FADE_IN + T_GROW).to(T_TEXT, { opacity: 255 }).start();
        tween(gainOpacity).delay(T_FADE_IN + T_GROW + T_TEXT).to(T_TEXT, { opacity: 255 }).start();
    }

    /** 跳過時直接設到結束狀態（不播 tween） */
    private showFinal(): void {
        const root = this.alive(this.root);
        const block = this.alive(this.blockNode);
        const nameN = this.alive(this.nameNode);
        const gainN = this.alive(this.gainNode);
        if (!root || !block || !nameN || !gainN) return;
        root.getComponent(UIOpacity)!.opacity = 255;
        block.setScale(1, 1, 1);
        nameN.getComponent(UIOpacity)!.opacity = 255;
        gainN.getComponent(UIOpacity)!.opacity = 255;
    }
}
