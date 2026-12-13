/**
 * FirstDefeatReinforcementOverlay — 新手首敗援兵的約 12 秒演出（PROG-2-10408）
 *
 * 只做演出，不改棋盤：全畫面暗幕＋三段文字（落荒 → 援軍趕到 → 反敗為勝），最後一段附失敗原因提示。
 * 尺寸一律取可視範圍的相對比例，字級依高度換算，1920×1080 與 812×375 都能排版。
 * 文字全部由呼叫端以 i18n 翻好後傳入；本檔不含玩家可見的字串。
 * 文字區落在頂部資源列與底排之間的安全帶（頂部 HUD 畫在演出之上，標題不可壓進去，PROG-2-10593）；
 * 演出期間另掛一塊透明擋觸控層蓋在 HUD 之上，避免玩家在演出中開設定、撤退或結束回合。
 * 點一下畫面即跳過（PROG-2-11708）：直接停在最後一段的結束狀態並收掉演出，劇情與旗標不變。
 */
import { BlockInputEvents, Color, Graphics, Label, Layers, Node, UITransform, view } from 'cc';

export interface FirstDefeatPresentCopy {
    readonly title: string;
    readonly narrDown: string;
    readonly narrArrive: string;
    readonly narrLine: string;
    /** 援兵名稱句，例如「張飛 率軍趕到！」 */
    readonly arrive: string;
    readonly narrFinal: string;
    readonly hintHeading: string;
    /** 失敗原因提示（最多 3 條，已依優先序排好） */
    readonly hints: readonly string[];
    /** 跳過提示字（呼叫端 i18n 翻好）；未給則不顯示提示字，仍可點擊跳過 */
    readonly skipLabel?: string;
}

/** 演出畫面上一段的三個文字欄位 */
export interface FirstDefeatStepText {
    readonly title: string;
    readonly line: string;
    readonly extra: string;
}

/** 各段停留秒數（合計約 12 秒）；與做法書分鏡對齊 */
export const FIRST_DEFEAT_SEGMENT_SEC = Object.freeze({ down: 2, arrive: 3, clash: 4, final: 3 });

/**
 * 演出分段表（純資料，不依賴引擎）：每段的開始秒數與文字。
 * 自然播完與點擊跳過共用同一份表，跳過時套用的就是最後一段的文字。
 */
export function firstDefeatSteps(copy: FirstDefeatPresentCopy): Array<{ sec: number; text: FirstDefeatStepText }> {
    const seg = FIRST_DEFEAT_SEGMENT_SEC;
    const finalExtra = copy.hints.length > 0 ? `${copy.hintHeading}\n${copy.hints.map((h) => `・${h}`).join('\n')}` : '';
    return [
        { sec: 0, text: { title: copy.title, line: copy.narrDown, extra: '' } },
        { sec: seg.down, text: { title: copy.title, line: copy.narrArrive, extra: copy.arrive } },
        { sec: seg.down + seg.arrive, text: { title: '', line: copy.narrLine, extra: '' } },
        { sec: seg.down + seg.arrive + seg.clash, text: { title: '', line: copy.narrFinal, extra: finalExtra } },
    ];
}

/** 字級與版面比例（相對可視高度） */
const LAYOUT = Object.freeze({
    // 標題中心在可視高度的 36% 處（自上算）：頂部資源列與血條在 23% 以內，原本 24% 會被血條壓住
    titleYRatio: 0.14,
    lineYRatio: 0.02,
    hintYRatio: -0.2,
    skipYRatio: -0.42,
    widthRatio: 0.8,
    titleFontRatio: 0.08,
    lineFontRatio: 0.055,
    hintFontRatio: 0.045,
    skipFontRatio: 0.035,
    backdropAlpha: 190,
});

function setLayerDeep(n: Node, layer: number): void {
    n.layer = layer;
    for (const c of n.children) setLayerDeep(c, layer);
}

export class FirstDefeatReinforcementOverlay {
    private node: Node | null = null;
    private blocker: Node | null = null;
    private titleLabel: Label | null = null;
    private lineLabel: Label | null = null;
    private hintLabel: Label | null = null;
    private skipLabel: Label | null = null;
    private closed = false;
    private copy: FirstDefeatPresentCopy | null = null;
    private timers: Array<ReturnType<typeof setTimeout>> = [];
    private resolveDone: (() => void) | null = null;

    public constructor(private readonly parent: Node) {}

    /** 播放整段演出；回傳的 Promise 在最後一段結束或被點擊跳過時 resolve。重複呼叫只播一次。 */
    public play(copy: FirstDefeatPresentCopy): Promise<void> {
        if (this.closed) return Promise.resolve();
        this.closed = true;
        this.copy = copy;
        this.build(copy.skipLabel ?? '');
        const steps = firstDefeatSteps(copy);
        const total = FIRST_DEFEAT_SEGMENT_SEC.down + FIRST_DEFEAT_SEGMENT_SEC.arrive + FIRST_DEFEAT_SEGMENT_SEC.clash + FIRST_DEFEAT_SEGMENT_SEC.final;
        return new Promise<void>((resolve) => {
            this.resolveDone = resolve;
            for (const step of steps) {
                this.timers.push(setTimeout(() => {
                    if (this.node?.isValid) this.show(step.text);
                }, step.sec * 1000));
            }
            this.timers.push(setTimeout(() => this.skip(), total * 1000));
        });
    }

    /**
     * 點擊跳過：取消尚未觸發的計時，直接停在最後一段的文字，收掉演出並結束 Promise。
     * 回傳最後一段的文字（與自然播完時的畫面一致）；演出未進行中（未播或已結束）回傳 null，可重複呼叫。
     */
    public skip(): FirstDefeatStepText | null {
        const resolve = this.resolveDone;
        const copy = this.copy;
        if (!resolve || !copy) return null;
        this.resolveDone = null;
        for (const t of this.timers) clearTimeout(t);
        this.timers = [];
        const steps = firstDefeatSteps(copy);
        const finalText = steps[steps.length - 1].text;
        this.show(finalText);
        this.destroy();
        resolve();
        return finalText;
    }

    /** 立即收掉演出（例如場景離開）；Promise 仍會在計時結束時 resolve */
    public destroy(): void {
        if (this.node?.isValid) this.node.destroy();
        if (this.blocker?.isValid) this.blocker.destroy();
        this.node = null;
        this.blocker = null;
        this.titleLabel = null;
        this.lineLabel = null;
        this.hintLabel = null;
        this.skipLabel = null;
    }

    private build(skipText: string): void {
        const size = view.getVisibleSize();
        const node = new Node('FirstDefeatReinforcement');
        node.addComponent(UITransform).setContentSize(size.width, size.height);
        const bg = node.addComponent(Graphics);
        bg.fillColor = new Color(0, 0, 0, LAYOUT.backdropAlpha);
        bg.rect(-size.width / 2, -size.height / 2, size.width, size.height);
        bg.fill();
        this.titleLabel = this.makeLabel(node, size, LAYOUT.titleYRatio, LAYOUT.titleFontRatio, new Color(255, 214, 120, 255), true);
        this.lineLabel = this.makeLabel(node, size, LAYOUT.lineYRatio, LAYOUT.lineFontRatio, new Color(245, 240, 230, 255), false);
        this.hintLabel = this.makeLabel(node, size, LAYOUT.hintYRatio, LAYOUT.hintFontRatio, new Color(230, 200, 170, 255), false);
        this.skipLabel = this.makeLabel(node, size, LAYOUT.skipYRatio, LAYOUT.skipFontRatio, new Color(190, 180, 160, 255), false);
        this.skipLabel.string = skipText;
        // 戰場 UI 相機只畫 UI_2D 層；掛在場景根時預設層會被略過，整片演出不可見，這裡整棵改 UI_2D
        setLayerDeep(node, Layers.Enum.UI_2D);
        this.parent.addChild(node);
        this.node = node;
        // 擋觸控層：掛在畫布最上層（HUD 之後加入才會在其上），透明、全螢幕、吃掉所有觸控；點一下即跳過
        const blocker = new Node('FirstDefeatInputBlocker');
        blocker.addComponent(UITransform).setContentSize(size.width, size.height);
        blocker.addComponent(BlockInputEvents);
        blocker.layer = Layers.Enum.UI_2D;
        blocker.on(Node.EventType.TOUCH_END, () => this.skip());
        (this.parent.parent ?? this.parent).addChild(blocker);
        this.blocker = blocker;
    }

    private makeLabel(parent: Node, size: { width: number; height: number }, yRatio: number, fontRatio: number, color: Color, bold: boolean): Label {
        const n = new Node('Text');
        n.addComponent(UITransform).setContentSize(size.width * LAYOUT.widthRatio, size.height * 0.4);
        const label = n.addComponent(Label);
        label.fontSize = Math.max(16, Math.round(size.height * fontRatio));
        label.lineHeight = Math.round(label.fontSize * 1.35);
        label.isBold = bold;
        label.color = color;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        label.enableOutline = true;
        label.outlineColor = new Color(20, 12, 6, 255);
        label.outlineWidth = 2;
        n.setPosition(0, size.height * yRatio, 0);
        parent.addChild(n);
        return label;
    }

    private show(text: FirstDefeatStepText): void {
        if (this.titleLabel) this.titleLabel.string = text.title;
        if (this.lineLabel) this.lineLabel.string = text.line;
        if (this.hintLabel) this.hintLabel.string = text.extra;
    }
}
