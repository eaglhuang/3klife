/**
 * CityUpgradeAnimation — 城市升級全螢幕頁（v66，取代原空殼 stub）。
 *
 * playUpgradeAnimation(from, to, gained, parent)：全螢幕 overlay，城牆由小變大，顯示階名與「多了什麼」，
 * 點一下跳到結束；結束 resolve 並銷毀 overlay。
 * parent 由呼叫端注入（例如 Canvas 或面板節點）；parent 為 null 時直接 resolve，不建立節點、不碰 cc.director。
 *
 * 規則：
 * - 不自己算數值：階名與獲得項目全部來自 performUpgrade 回傳（from／to／gained）。
 * - Graphics 底與 Label 分開節點（各自一個 Node）。
 * - 直式與橫式：以 view 可視尺寸重算；監聽 canvas-resize 時先銷毀舊 overlay、清空引用，再重建並重播。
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
): Promise<void> {
    const prev = activeSession;
    activeSession = null;
    if (prev) prev.finish();
    if (!parent) return Promise.resolve();
    return new Promise<void>((resolve) => {
        const s: UpgradeOverlaySession = new UpgradeOverlaySession(from, to, gained, parent, () => {
            if (activeSession === s) activeSession = null;
            resolve();
        });
        activeSession = s;
        s.start();
    });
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
    private parent: Node | null = null;
    private tweenTargets: Array<Node | UIOpacity> = [];
    private blockNode: Node | null = null;
    private nameNode: Node | null = null;
    private gainNode: Node | null = null;
    private done = false;

    constructor(
        private readonly from: CityScaleInfo,
        private readonly to: CityScaleInfo,
        private readonly gained: readonly string[],
        private readonly host: Node,
        private readonly onDone: () => void,
    ) {}

    start(): void {
        const parent = this.host;
        this.parent = parent;
        view.on('canvas-resize', this.onResize, this);
        this.build(parent);
        this.play();
    }

    /** 點一下跳到結束狀態並結束 */
    skip(): void {
        if (this.done) return;
        this.showFinal();
        this.finish();
    }

    /** 結束：停止動畫、銷毀節點、resolve（只會執行一次） */
    finish(): void {
        if (this.done) return;
        this.done = true;
        view.off('canvas-resize', this.onResize, this);
        this.destroyOverlay();
        this.onDone();
    }

    private onResize(): void {
        if (this.done || !this.parent) return;
        this.destroyOverlay();
        this.build(this.parent);
        this.play();
    }

    /** 停掉所有 tween、銷毀 overlay，並清空引用（重建前不可再用舊節點） */
    private destroyOverlay(): void {
        for (const t of this.tweenTargets) Tween.stopAllByTarget(t);
        this.tweenTargets = [];
        if (this.root) {
            Tween.stopAllByTarget(this.root);
            this.root.destroy();
        }
        this.releaseAssets();
        this.root = null;
        this.blockNode = null;
        this.nameNode = null;
        this.gainNode = null;
    }

    /** 本輪沒有載入貼圖；接美術圖時在此對每張貼圖 decRef */
    private releaseAssets(): void {}

    private build(parent: Node): void {
        const size = view.getVisibleSize();
        const w = size.width;
        const h = size.height;
        const minSide = Math.min(w, h);

        const root = makeNode(parent, 'CityUpgradeOverlay', w, h);
        root.setPosition(0, 0, 0);
        this.root = root;
        const rootOpacity = root.addComponent(UIOpacity);
        rootOpacity.opacity = 0;
        this.tweenTargets.push(rootOpacity);
        root.on(Node.EventType.TOUCH_END, () => this.skip(), this);

        // 底：Graphics 全螢幕半透明黑（獨立節點）
        const bg = makeNode(root, 'UpgradeBg', w, h);
        const bgG = bg.addComponent(Graphics);
        bgG.fillColor = COLOR_BG;
        bgG.rect(-w / 2, -h / 2, w, h);
        bgG.fill();

        // 城牆色塊：高度依目標規模，由小變大
        const tierIdx = Math.max(0, Math.min(COLOR_STONE.length - 1, this.to.tier));
        const blockW = minSide * 0.5;
        const blockH = blockW * (0.5 + 0.12 * tierIdx);
        const block = makeNode(root, 'UpgradeBlock', blockW, blockH);
        block.setPosition(0, h * 0.12, 0);
        block.setScale(0.3, 0.3, 1);
        const blockG = block.addComponent(Graphics);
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
        this.blockNode = block;
        this.tweenTargets.push(block);

        // 階名：Label 獨立節點
        const nameNode = makeNode(root, 'UpgradeName', w, 56);
        nameNode.setPosition(0, h * 0.12 + blockH / 2 + 60, 0);
        const nameLabel = nameNode.addComponent(Label);
        nameLabel.string = `${this.from.name} → ${this.to.name}`;
        nameLabel.fontSize = 36;
        nameLabel.lineHeight = 40;
        nameLabel.color = COLOR_GOLD;
        const nameOpacity = nameNode.addComponent(UIOpacity);
        nameOpacity.opacity = 0;
        this.nameNode = nameNode;
        this.tweenTargets.push(nameOpacity);

        // 多了什麼：Label 獨立節點（內容來自 performUpgrade 的 gained）
        const gainNode = makeNode(root, 'UpgradeGained', w * 0.8, 180);
        gainNode.setPosition(0, h * 0.12 - blockH / 2 - 120, 0);
        const gainLabel = gainNode.addComponent(Label);
        gainLabel.string = this.gainedText();
        gainLabel.fontSize = 24;
        gainLabel.lineHeight = 30;
        gainLabel.color = COLOR_WHITE;
        const gainOpacity = gainNode.addComponent(UIOpacity);
        gainOpacity.opacity = 0;
        this.gainNode = gainNode;
        this.tweenTargets.push(gainOpacity);

        // 提示：可跳過
        const hintNode = makeNode(root, 'UpgradeHint', w, 28);
        hintNode.setPosition(0, -h / 2 + 40, 0);
        const hintLabel = hintNode.addComponent(Label);
        hintLabel.string = tr('city.upgrade.skip', '點一下跳過');
        hintLabel.fontSize = 16;
        hintLabel.lineHeight = 20;
        hintLabel.color = COLOR_WHITE;
    }

    private gainedText(): string {
        const head = tr('city.upgrade.gained', '多了');
        if (this.gained.length === 0) return `${head}：${tr('city.upgrade.none', '（無新增）')}`;
        return `${head}：\n` + this.gained.map((g) => `・${g}`).join('\n');
    }

    /** 依時間軸播放：底淡入 → 城牆由小變大 → 階名與獲得項目淡入 → 停留後結束 */
    private play(): void {
        if (!this.root || !this.blockNode || !this.nameNode || !this.gainNode) return;
        const rootOpacity = this.root.getComponent(UIOpacity)!;
        const nameOpacity = this.nameNode.getComponent(UIOpacity)!;
        const gainOpacity = this.gainNode.getComponent(UIOpacity)!;
        const block = this.blockNode;

        tween(rootOpacity).to(T_FADE_IN, { opacity: 255 }).start();
        tween(block).delay(T_FADE_IN).to(T_GROW, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start();
        tween(nameOpacity).delay(T_FADE_IN + T_GROW).to(T_TEXT, { opacity: 255 }).start();
        tween(gainOpacity).delay(T_FADE_IN + T_GROW + T_TEXT).to(T_TEXT, { opacity: 255 }).start();
        tween(this.root)
            .delay(T_FADE_IN + T_GROW + T_TEXT * 2 + T_HOLD)
            .call(() => this.finish())
            .start();
    }

    /** 跳過時直接設到結束狀態（不播 tween） */
    private showFinal(): void {
        if (!this.root || !this.blockNode || !this.nameNode || !this.gainNode) return;
        this.root.getComponent(UIOpacity)!.opacity = 255;
        this.blockNode.setScale(1, 1, 1);
        this.nameNode.getComponent(UIOpacity)!.opacity = 255;
        this.gainNode.getComponent(UIOpacity)!.opacity = 255;
    }
}
