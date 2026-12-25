import { _decorator, Color, Component, Label, Node, UITransform, Vec3, Widget } from 'cc';
import { year1BarFillWidth, year1PortraitLines, type Year1GoalsPanelView } from '../core/Year1GoalsController';
import { dressYear1Card } from '../core/LobbyMaterialSkin';
import { currentScreenCssScale } from '../core/ReadableText';
import { year1CardFit } from '../core/Year1CardFit';
import { peekOrientation } from '../core/OrientationManager';
import type { ThemeService } from '../core/ThemeService';
import type { PanelTranslate } from './BondingAndEpithetPanel';

const { ccclass, property } = _decorator;

/** 軌道寬度還沒排版出來時（Widget 尚未生效）的墊底寬度，依 year1-goals-main.json 的 760 寬面板推算 */
const FALLBACK_TRACK_WIDTH = 380;

/**
 * 大廳「首年目標　第 N 步／共 6 步」進度條（PROG-2-10062）
 * - 版面由 UCUF 畫面規格（year1-goals-screen）管理，節點由宿主依 id 綁進來；本元件只負責填文字、填色寬度與按鈕顯示。
 * - 顏色走 settle.text.heading / value 與 settle.button.gold token（經 setServices 注入 ThemeService；沒給就用墊底色）。
 * - 只重用既有節點、不建立新節點，省手機記憶體。
 */
@ccclass('Year1GoalsPanel')
export class Year1GoalsPanel extends Component {
    @property(Label)
    public progressLabel: Label | null = null;

    @property(Label)
    public hintLabel: Label | null = null;

    @property(Node)
    public barTrack: Node | null = null;

    @property(Node)
    public barFill: Node | null = null;

    @property(Node)
    public nextButton: Node | null = null;

    /** 橫版大廳的左右任務牆；目標牌夾在中間，不壓到牆上的標題 */
    public walls: (() => readonly [Node | null, Node | null]) | null = null;

    private _t: PanelTranslate = (key) => key;
    private _theme: ThemeService | null = null;
    private _last: Year1GoalsPanelView | null = null;

    public setServices(t: PanelTranslate, theme: ThemeService | null): void {
        this._t = t;
        this._theme = theme;
        this.applyThemeTokens();
        if (this._last) this.refresh(this._last);
    }

    protected onLoad(): void {
        this.applyThemeTokens();
    }

    public applyThemeTokens(): void {
        const token = (key: string, fallback: string): string => this._theme?.token<string>(key) ?? fallback;
        if (this.progressLabel) this.progressLabel.color = new Color().fromHEX(token('settle.text.heading', '#8A4B12'));
        if (this.hintLabel) this.hintLabel.color = new Color().fromHEX(token('settle.text.value', '#3B2410'));
    }

    /** 套用 view：文字、填色寬度、按鈕；沒有導向功能或該年已過就隱藏按鈕／整塊 */
    public refresh(view: Year1GoalsPanelView): void {
        this._last = view;
        this.node.active = view.visible;
        if (!view.visible) return;
        if (peekOrientation() === 'portrait') {
            // 直式：兩行（第一行小字「首年目標　第 1 步／共 6 步」、第二行只放目標），不放進度條與括號玩笑話
            const lines = year1PortraitLines(view);
            if (this.progressLabel) this.progressLabel.string = lines.first;
            if (this.hintLabel) this.hintLabel.string = lines.second;
            if (this.barTrack) this.barTrack.active = false;
            if (this.nextButton) this.nextButton.active = view.nextAction !== null;
            return;
        }
        if (this.nextButton) this.nextButton.active = view.nextAction !== null;
        const compact = this._fitLandscape();
        const lines = compact ? year1PortraitLines(view) : { first: view.progressText, second: view.hintText };
        if (this.progressLabel) this.progressLabel.string = lines.first;
        if (this.hintLabel) this.hintLabel.string = lines.second;
        if (this.barTrack) this.barTrack.active = !compact;
        if (!compact) this.applyBar(view.ratio);
    }

    /** 橫版：寬度縮進兩面牆之間；手機橫拿改兩行精簡版。回傳是否為精簡版 */
    private _fitLandscape(): boolean {
        const card = this.progressLabel?.node.parent ?? null;
        const size = card?.getComponent(UITransform);
        if (!card || !size) return false;
        const fit = year1CardFit(this._wallSpace(card), currentScreenCssScale());
        size.width = fit.width;
        if (fit.compact) {
            size.height = fit.height;
            const lineY = fit.lineHeight / 2 + 2;
            this._placeLine(this.progressLabel, fit, lineY);
            this._placeLine(this.hintLabel, fit, -lineY);
            const button = this.nextButton;
            const buttonSize = button?.getComponent(UITransform);
            if (button && buttonSize) {
                release(button);
                buttonSize.setContentSize(fit.buttonWidth, fit.buttonHeight);
                button.setPosition(fit.width / 2 - fit.padX - fit.buttonWidth / 2, 0, 0);
                const label = button.getComponentInChildren(Label);
                if (label) { label.fontSize = fit.font; label.lineHeight = fit.lineHeight; label.node.getComponent(UITransform)?.setContentSize(fit.buttonWidth - 16, fit.lineHeight); }
            }
        }
        card.getComponent(Widget)?.updateAlignment();
        // 改過大小要重新套材質，不然舊的棕色底會照新大小重畫出來
        if (fit.compact) dressYear1Card(card, this.nextButton, fit.buttonArtHeight);
        return fit.compact;
    }

    private _placeLine(label: Label | null, fit: { width: number; padX: number; textWidth: number; font: number; lineHeight: number }, y: number): void {
        if (!label) return;
        release(label.node);
        label.fontSize = fit.font;
        label.lineHeight = fit.lineHeight;
        label.horizontalAlign = Label.HorizontalAlign.LEFT;
        const size = label.node.getComponent(UITransform)!;
        size.setContentSize(fit.textWidth, fit.lineHeight);
        label.node.setPosition(-fit.width / 2 + fit.padX + fit.textWidth * size.anchorX, y, 0);
    }

    /** 兩面牆之間的寬度（牌的父節點座標）；以畫面中線算對稱寬度，任一面還沒出現就回 null */
    private _wallSpace(card: Node): number | null {
        const parent = card.parent?.getComponent(UITransform);
        const [left, right] = this.walls?.() ?? [null, null];
        const a = left?.activeInHierarchy ? left.getComponent(UITransform) : null;
        const b = right?.activeInHierarchy ? right.getComponent(UITransform) : null;
        if (!parent || !a || !b) return null;
        const leftEdge = parent.convertToNodeSpaceAR(a.convertToWorldSpaceAR(new Vec3(a.width * (1 - a.anchorX), 0, 0))).x;
        const rightEdge = parent.convertToNodeSpaceAR(b.convertToWorldSpaceAR(new Vec3(-b.width * b.anchorX, 0, 0))).x;
        return Math.min(-leftEdge, rightEdge) * 2;
    }

    /** 軌道寬度取實際排版後的 UITransform；填色貼左，寬度＝軌道×完成比例 */
    public applyBar(ratio: number): void {
        const fill = this.barFill;
        if (!fill) return;
        const trackWidth = this.barTrack?.getComponent(UITransform)?.width || FALLBACK_TRACK_WIDTH;
        const width = year1BarFillWidth(trackWidth, ratio);
        fill.active = width > 0;
        const transform = fill.getComponent(UITransform);
        if (transform && width > 0) transform.width = width;
    }
}

/** 版面檔的對齊元件會蓋掉這裡算的位置 */
function release(node: Node): void {
    const widget = node.getComponent(Widget);
    if (widget) widget.enabled = false;
}
