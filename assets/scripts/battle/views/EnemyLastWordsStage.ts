// @spec-source → 戰後敵將台詞（使用者裁定 2026-12-04：劇情式呈現，不用一般武將小泡泡）；PROG-2-10679 第二輪；版面比例沿用 FirstDefeatReinforcementOverlay（PROG-2-10408）
/**
 * EnemyLastWordsStage — 戰後敵將說幾句的劇情式演出（View 層，只做演出，不改棋盤）。
 *
 * 版面：全畫面暗幕（HUD 也蓋住）＋畫面正中央大面板；左側敵將大立繪（武將立繪，不是小頭像），
 * 右側名字牌（右上角「跳過」）、大字台詞、底列「第幾句／總句數」與「點擊畫面繼續」。
 * 逐句顯示：點畫面下一句，最後一句點完或按跳過就收掉、把控制權還給戰鬥結算。
 *
 * 尺寸一律取可視範圍的相對比例，字級依高度換算（812×375 約 36px，明顯大於一般武將泡泡的 24px）；
 * 字級與面板寬高有上限，1920×1080 不會放大到撐爆。文字全由呼叫端以 i18n 翻好後傳入，本檔不含任何玩家可見字串。
 * 整棵節點掛在畫布最上層並改 UI_2D 層，演出期間擋觸控，避免玩家在演出中操作戰場。
 * 只建一次節點、演出後銷毀；立繪讀取失敗就不畫立繪，照樣說話（不補假圖）。
 */
import { tapGuard } from '../../core/systems/TapGuardCore';
import { BlockInputEvents, Color, Graphics, Label, Layers, Mask, Node, Sprite, UITransform, view, type SpriteFrame } from 'cc';
import { generalGenderOf, borrowGeneralBust, borrowGeneralPortrait, borrowGeneralChibi } from '../../ui/core/GeneralAvatarLoader';
import { borrowInto } from '../../ui/core/AvatarBorrows';
import { isFemaleGender } from '../../core/systems/GeneralArtPaths';

export interface EnemyLastWordsStagePresent {
    /** 說話的敵將 id（用來讀立繪） */
    readonly generalId: string;
    /** 名字牌上的名字（已是顯示名） */
    readonly name: string;
    /** 逐句台詞（已依語系取好文字） */
    readonly lines: readonly string[];
    /** 「跳過」按鈕文字（i18n） */
    readonly skipLabel: string;
    /** 底列提示文字（i18n，例如「點擊畫面繼續」） */
    readonly tapLabel: string;
}

/**
 * 依可視範圍算出版面尺寸（純函式，方便測試與調整）。
 * 面板寬取「寬 ×0.9」、「高 ×2.2」、1100 三者最小；高取「高 ×0.74」與 720 較小者。
 */
export function enemyLastWordsStageLayoutOf(width: number, height: number): {
    panelW: number; panelH: number; pad: number; fontSize: number; nameFontSize: number; hintFontSize: number;
    /** 半身像框寬高、中心 x（面板座標）；框底 = 面板底 */
    bustW: number; bustH: number; bustCX: number;
    /** 文字欄左緣（半身像右側起算，文字不被立繪遮住） */
    textLeft: number;
    /** 面板中心 y（畫布座標）與半身像框底 y（面板座標） */
    panelY: number; bustBottom: number;
} {
    if (height > width) return portraitLayoutOf(width, height);
    const panelW = Math.min(width * 0.94, height * 2.2, 1500);
    const panelH = Math.min(height * 0.74, 720);
    const pad = Math.min(panelW, panelH) * 0.05;
    const fontSize = Math.round(Math.min(56, Math.max(24, height * 0.095)));
    const bustH = height * BUST_HEIGHT_RATIO;
    const bustW = bustH * BUST_ASPECT;
    // 左緣可超出面板少許，但不超出畫面（留 1% 邊距）
    const bustCX = Math.max(
        -panelW / 2 + bustW / 2 - bustW * BUST_OVERSHOOT_LEFT,
        -width / 2 + bustW / 2 + width * 0.01,
    );
    const textLeft = bustCX + bustW / 2 + pad;
    return {
        panelW, panelH, pad, fontSize,
        nameFontSize: Math.round(fontSize * 0.72),
        hintFontSize: Math.max(14, Math.round(fontSize * 0.42)),
        bustW, bustH, bustCX, textLeft,
        panelY: 0, bustBottom: -panelH / 2,
    };
}

/**
 * 直式：半身像疊在面板正上方（整顆頭與上半身都在畫面內），台詞用滿面板寬。
 * 尺寸以寬度換算（高度很高，照高度算會讓立繪爆出畫面、文字欄變負寬）。
 */
function portraitLayoutOf(width: number, height: number): ReturnType<typeof enemyLastWordsStageLayoutOf> {
    const panelW = width * 0.94;
    const panelH = Math.min(height * 0.3, width * 0.62);
    const pad = panelW * 0.05;
    const fontSize = Math.round(width * 0.047);
    const bustH = Math.min(width * 0.85 / BUST_ASPECT, height * 0.9 - panelH);
    const bustW = bustH * BUST_ASPECT;
    return {
        panelW, panelH, pad, fontSize,
        nameFontSize: Math.round(fontSize * 0.85),
        hintFontSize: Math.round(fontSize * 0.7),
        bustW, bustH, bustCX: 0, textLeft: -panelW / 2 + pad,
        // 半身像＋面板整組垂直置中
        panelY: -bustH / 2, bustBottom: panelH / 2,
    };
}

const BACKDROP_ALPHA = 200;
const PANEL_FILL = new Color(28, 22, 16, 240);
const BORDER = new Color(214, 178, 96, 255);
const PLATE_FILL = new Color(92, 62, 24, 240);
const TEXT = new Color(250, 240, 214, 255);
const NAME = new Color(255, 214, 120, 255);
const HINT = new Color(210, 190, 150, 255);
const OUTLINE = new Color(20, 12, 6, 255);
/** 半身像原圖寬高比（720×800）；高度取畫面高的比例，底部對齊面板底、可超出面板上緣 */
const BUST_ASPECT = 0.9;
const BUST_HEIGHT_RATIO = 0.8;
/** 半身像往左超出面板左緣的比例（相對半身像寬），整張仍在畫面內 */
const BUST_OVERSHOOT_LEFT = 0.1;
const PANEL_RADIUS = 16;
/** 退回全身立繪時只露上方這個比例（頭頂貼齊框頂，下半身由遮罩裁掉） */
export const UPPER_BODY_RATIO = 0.6;
/** 演出中檢查可視範圍有沒有變（轉向） */
const RESIZE_CHECK_MS = 300;
/** 保底：一句超過這麼久沒點，自動換下一句（最後一句自動收掉），玩家不會卡在結算前 */
export const ENEMY_STAGE_IDLE_ADVANCE_SEC = 15;

function setLayerDeep(n: Node, layer: number): void {
    n.layer = layer;
    for (const c of n.children) setLayerDeep(c, layer);
}

function makeNode(name: string, parent: Node, w: number, h: number, x: number, y: number): Node {
    const n = new Node(name);
    n.addComponent(UITransform).setContentSize(w, h);
    n.setPosition(x, y, 0);
    parent.addChild(n);
    return n;
}

function makeLabel(node: Node, fontSize: number, color: Color, bold: boolean, align: number): Label {
    const label = node.addComponent(Label);
    label.fontSize = fontSize;
    label.lineHeight = Math.round(fontSize * 1.4);
    label.isBold = bold;
    label.color = color;
    label.horizontalAlign = align;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    label.enableOutline = true;
    label.outlineColor = OUTLINE;
    label.outlineWidth = 2;
    return label;
}

export class EnemyLastWordsStage {
    private root: Node | null = null;
    private portrait: Sprite | null = null;
    private portraitNode: Node | null = null;
    private clipNode: Node | null = null;
    private portraitBox = { w: 0, h: 0, x: 0, y: 0 };
    private nameLabel: Label | null = null;
    private textLabel: Label | null = null;
    private counterLabel: Label | null = null;
    private hintLabel: Label | null = null;
    private lines: string[] = [];
    private index = 0;
    private finished = false;
    private resolveFn: (() => void) | null = null;
    private idleTimer: ReturnType<typeof setTimeout> | null = null;
    private sizeTimer: ReturnType<typeof setInterval> | null = null;
    private builtSize = '';

    public constructor(private readonly parent: Node) {}

    /** 播完（或跳過）才 resolve；同一實例只播一次，之後再呼叫直接 resolve。 */
    public play(present: EnemyLastWordsStagePresent): Promise<void> {
        if (this.root || this.finished) return Promise.resolve();
        this.lines = present.lines.filter((line) => line.length > 0);
        if (this.lines.length === 0) {
            this.finished = true;
            return Promise.resolve();
        }
        this.build(present);
        this.showLine();
        this.armIdle();
        void this.loadPortrait(present.generalId);
        this.sizeTimer = setInterval(() => this.relayoutIfResized(present), RESIZE_CHECK_MS);
        return new Promise<void>((resolve) => { this.resolveFn = resolve; });
    }

    /** 演出中轉向：版面尺寸是建立當下算的，可視範圍變了就照新尺寸重建（停在同一句） */
    private relayoutIfResized(present: EnemyLastWordsStagePresent): void {
        const size = view.getVisibleSize();
        if (this.finished || !this.root?.isValid || `${size.width}x${size.height}` === this.builtSize) return;
        this.root.destroy();
        this.build(present);
        this.showLine();
        void this.loadPortrait(present.generalId);
    }

    private build(present: EnemyLastWordsStagePresent): void {
        const size = view.getVisibleSize();
        this.builtSize = `${size.width}x${size.height}`;
        const L = enemyLastWordsStageLayoutOf(size.width, size.height);
        const root = new Node('EnemyLastWordsStage');
        root.addComponent(UITransform).setContentSize(size.width, size.height);
        // 整片暗幕＋擋觸控：點任何地方都算「下一句」；掛在最上層，HUD 也被蓋住
        root.addComponent(BlockInputEvents);
        const backdrop = root.addComponent(Graphics);
        backdrop.fillColor = new Color(0, 0, 0, BACKDROP_ALPHA);
        backdrop.rect(-size.width / 2, -size.height / 2, size.width, size.height);
        backdrop.fill();

        const panel = makeNode('Panel', root, L.panelW, L.panelH, 0, L.panelY);
        const pg = panel.addComponent(Graphics);
        pg.fillColor = PANEL_FILL;
        pg.roundRect(-L.panelW / 2, -L.panelH / 2, L.panelW, L.panelH, PANEL_RADIUS);
        pg.fill();
        pg.strokeColor = BORDER;
        pg.lineWidth = 3;
        pg.roundRect(-L.panelW / 2, -L.panelH / 2, L.panelW, L.panelH, PANEL_RADIUS);
        pg.stroke();

        const { panelW: PW, panelH: PH, pad: P } = L;
        // 左欄：半身像框（底部對齊面板底，可超出面板上緣與左緣，但不出畫面）
        this.portraitBox = { w: L.bustW, h: L.bustH, x: L.bustCX - L.bustW / 2, y: L.bustBottom };
        // 右欄：名字列、台詞、底列（從半身像右側起算，不被立繪遮住）
        const colLeft = L.textLeft;
        const colRight = PW / 2 - P;
        const colW = colRight - colLeft;
        const nameH = L.nameFontSize * 1.6;
        const hintH = L.hintFontSize * 1.6;
        const nameCenterY = PH / 2 - P - nameH / 2;
        const hintCenterY = -PH / 2 + P + hintH / 2;
        const textTop = nameCenterY - nameH / 2 - P * 0.5;
        const textBottom = hintCenterY + hintH / 2 + P * 0.5;

        // 名字牌（金框底板＋名字）
        const plateW = Math.min(colW * 0.5, L.nameFontSize * 6);
        const plate = makeNode('NamePlate', panel, plateW, nameH, colLeft + plateW / 2, nameCenterY);
        const plateG = plate.addComponent(Graphics);
        plateG.fillColor = PLATE_FILL;
        plateG.roundRect(-plateW / 2, -nameH / 2, plateW, nameH, nameH * 0.3);
        plateG.fill();
        plateG.strokeColor = BORDER;
        plateG.lineWidth = 2;
        plateG.roundRect(-plateW / 2, -nameH / 2, plateW, nameH, nameH * 0.3);
        plateG.stroke();
        const nameNode = makeNode('Name', plate, plateW, nameH, 0, 0);
        this.nameLabel = makeLabel(nameNode, L.nameFontSize, NAME, true, Label.HorizontalAlign.CENTER);
        this.nameLabel.string = present.name;

        // 「跳過」：右上角，整列可點
        const skipW = L.nameFontSize * 4;
        const skipNode = makeNode('Skip', panel, skipW, nameH, colRight - skipW / 2, nameCenterY);
        const skipLabel = makeLabel(skipNode, L.hintFontSize + 2, HINT, false, Label.HorizontalAlign.RIGHT);
        skipLabel.string = present.skipLabel;
        skipNode.on(Node.EventType.TOUCH_END, () => this.close());

        // 台詞（大字）
        const textNode = makeNode('Text', panel, colW, textTop - textBottom, (colLeft + colRight) / 2, (textTop + textBottom) / 2);
        this.textLabel = makeLabel(textNode, L.fontSize, TEXT, false, Label.HorizontalAlign.LEFT);

        // 底列：左「第幾句／總句數」、右「點擊畫面繼續」
        const counterNode = makeNode('Counter', panel, colW * 0.3, hintH, colLeft + colW * 0.15, hintCenterY);
        this.counterLabel = makeLabel(counterNode, L.hintFontSize, HINT, false, Label.HorizontalAlign.LEFT);
        const tapNode = makeNode('Tap', panel, colW * 0.6, hintH, colRight - colW * 0.3, hintCenterY);
        this.hintLabel = makeLabel(tapNode, L.hintFontSize, HINT, false, Label.HorizontalAlign.RIGHT);
        this.hintLabel.string = present.tapLabel;

        // 立繪節點先建好，讀到圖才上貼圖與尺寸
        // 立繪框：遮罩與框同大（半身像恰好填滿，不被裁；退回全身立繪時只露上半身）
        const b = this.portraitBox;
        const clip = makeNode('PortraitClip', panel, b.w, b.h, b.x + b.w / 2, b.y + b.h / 2);
        clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        this.clipNode = clip;
        const portraitNode = makeNode('Portrait', clip, 1, 1, 0, 0);
        this.portrait = portraitNode.addComponent(Sprite);
        this.portrait.sizeMode = Sprite.SizeMode.CUSTOM;
        this.portraitNode = portraitNode;

        tapGuard.markRapid(root); // tap-to-advance dialogue
        root.on(Node.EventType.TOUCH_END, () => this.advance());
        setLayerDeep(root, Layers.Enum.UI_2D);
        // 掛在畫布最上層（HUD 之後加入才會蓋在其上）
        (this.parent.parent ?? this.parent).addChild(root);
        this.root = root;
    }

    /** 先載半身像；沒有就退回全身立繪（只露上半身）；兩者都沒有就不畫立繪，照樣說話 */
    private async loadPortrait(generalId: string): Promise<void> {
        const node = this.portraitNode;
        if (!node) return;
        const bust: SpriteFrame | null = await borrowInto(node, () => borrowGeneralBust(generalId)).catch(() => null);
        if (bust) {
            this.applyPortrait(bust, false);
            return;
        }
        const full: SpriteFrame | null = await borrowInto(node, () => borrowGeneralPortrait(generalId)).catch(() => null);
        if (full) { this.applyPortrait(full, true); return; }
        // 女將沒有半身也沒有立繪：用本人 Q 版
        const female = isFemaleGender(await generalGenderOf(generalId).catch((): undefined => undefined));
        const chibi = female ? await borrowInto(node, () => borrowGeneralChibi(generalId)).catch(() => null) : null;
        if (chibi) this.applyPortrait(chibi, false);
    }

    private applyPortrait(frame: SpriteFrame, upperOnly: boolean): void {
        const node = this.portraitNode;
        if (this.finished || !node?.isValid || !this.portrait || !this.root) return;
        const ut = node.getComponent(UITransform);
        if (!ut) return;
        const b = this.portraitBox;
        const ow = frame.originalSize.width || 1;
        const oh = frame.originalSize.height || 1;
        if (upperOnly) {
            // 退回版：可見高度 = 框高 ÷ UPPER_BODY_RATIO，頭頂貼齊框頂，下半身被遮罩裁掉
            const scale = b.h / (oh * UPPER_BODY_RATIO);
            ut.setContentSize(ow * scale, oh * scale);
            ut.setAnchorPoint(0.5, 1);
            node.setPosition(0, b.h / 2, 0);
        } else {
            // 半身像：整張等比縮進框內，底部對齊
            const scale = Math.min(b.w / ow, b.h / oh);
            ut.setContentSize(ow * scale, oh * scale);
            ut.setAnchorPoint(0.5, 0);
            node.setPosition(0, -b.h / 2, 0);
        }
        this.portrait.spriteFrame = frame;
    }

    private showLine(): void {
        if (this.textLabel) this.textLabel.string = this.lines[this.index] ?? '';
        if (this.counterLabel) this.counterLabel.string = `${this.index + 1} / ${this.lines.length}`;
    }

    private advance(): void {
        if (this.finished) return;
        this.index += 1;
        if (this.index >= this.lines.length) {
            this.close();
            return;
        }
        this.showLine();
        this.armIdle();
    }

    private armIdle(): void {
        if (this.idleTimer) clearTimeout(this.idleTimer);
        this.idleTimer = setTimeout(() => this.advance(), ENEMY_STAGE_IDLE_ADVANCE_SEC * 1000);
    }

    /** 離開戰場時強制收掉：清閒置計時器、銷毀節點並 resolve（不留尚未觸發的計時器）。 */
    public dispose(): void {
        this.close();
    }

    /** 收掉演出（講完、或跳過）：銷毀節點並 resolve。重複呼叫無效。 */
    private close(): void {
        if (this.finished) return;
        this.finished = true;
        if (this.idleTimer) clearTimeout(this.idleTimer);
        this.idleTimer = null;
        if (this.sizeTimer) clearInterval(this.sizeTimer);
        this.sizeTimer = null;
        if (this.root?.isValid) this.root.destroy();
        this.root = null;
        this.portrait = null;
        this.portraitNode = null;
        this.clipNode = null;
        this.nameLabel = null;
        this.textLabel = null;
        this.counterLabel = null;
        this.hintLabel = null;
        const done = this.resolveFn;
        this.resolveFn = null;
        done?.();
    }
}
