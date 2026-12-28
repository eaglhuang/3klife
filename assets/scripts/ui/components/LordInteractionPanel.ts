// @spec-source → 天下大勢諸侯來訪；外觀 docs/ui-ux/ui-kit-interface.md (doc_other_4292)
import { _decorator, BlockInputEvents, Color, Component, Graphics, Label, Node, Tween, tween, UITransform, Vec3 } from 'cc';
import { generalIdFromKey } from '../../core/systems/GeneralArtPaths';
import type { FloatLine, InteractionView } from '../core/LordInteractionController';
import { LORD_PANEL_CSS, lordFloats, lordPanelLayout, type LordFloats } from '../core/LordInteractionLayout';
import { balancedLines } from '../core/OnboardingCardLogic';
import { currentScreenCssScale } from '../core/ReadableText';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { UI_KIT } from '../kit/UiKitLogic';
import { uiHostInsets, uiHostSize, uiInk, uiLabel, uiLifetime, uiMaterial, uiNode, uiPlace, uiWrite } from '../kit/UiKitNodes';
import { PageNodePool } from '../core/PageNodePool';
import { AvatarFrame } from './AvatarFrame';
import { MaterialPlate } from './MaterialPlate';

const { ccclass } = _decorator;

const FLOAT_GOOD = '#1F6B45';
const FLOAT_BAD = '#7A1F2E';
const FLOAT_SECONDS = 1.4;

/** 不靠編輯器：在 parent 底下程式建立面板 */
export function mountLordInteractionPanelRuntime(parent: Node): LordInteractionPanel {
    const root = uiNode(parent, 'LordInteractionPanelRuntime');
    // 壓暗底下並擋點擊；面板收起（root 非啟用）時不擋
    root.addComponent(BlockInputEvents);
    const panel = root.addComponent(LordInteractionPanel);
    // 宿主節點本身沒有螢幕大小，跟著它的父節點
    panel.build(parent.parent ?? parent);
    return panel;
}

/**
 * 諸侯來訪互動面板（天下大勢季度演出後彈出）。
 * - 只負責顯示 InteractionView 與轉發選項點擊；效果與排隊在 LordInteractionController。
 * - 有頭像走共用武將圖元件，沒有時用勢力色塊加姓氏字。
 */
@ccclass('LordInteractionPanel')
export class LordInteractionPanel extends Component {
    private _view: InteractionView | null = null;
    private _onChoose: ((choiceId: string) => void) | null = null;
    private _draw: () => void = () => undefined;
    private _buttons: UiButtonHandle[] = [];
    private _floats: ((count: number) => LordFloats) | null = null;
    /** 數值飄字走共用節點池：飄完歸還重用，面板收掉時整池銷毀 */
    private readonly _tags = new PageNodePool(() => this._makeTag());

    public build(screen: Node): void {
        const root = this.node;
        const mask = root.getComponent(Graphics) ?? root.addComponent(Graphics);
        const panel = uiNode(root, 'Panel');
        const title = uiLabel(root, 'Title');
        const swatch = uiNode(root, 'Surname').addComponent(Graphics);
        const surname = uiLabel(swatch.node, 'Text');
        const avatar = new AvatarFrame(root, 1, 'Avatar');
        const name = uiLabel(root, 'LordName');
        const body = uiLabel(root, 'Body');
        const speech = uiNode(root, 'Opening');
        const opening = uiLabel(speech, 'Text');

        this._draw = (): void => {
            const view = this._view;
            const size = uiHostSize(screen);
            if (!view || !root.isValid || size.width <= 0) return;
            const css = currentScreenCssScale();
            const px = (value: number): number => value / Math.max(0.01, css);
            const material = uiMaterial(root);
            const box = lordPanelLayout(size, uiHostInsets(screen), css, view);
            uiPlace(root, { x: 0, y: 0, w: size.width, h: size.height });
            mask.clear();
            mask.fillColor = new Color(0, 0, 0, 150);
            mask.rect(-size.width / 2, -size.height / 2, size.width, size.height);
            mask.fill();
            uiPlace(panel, box.panel);
            this._floats = (count) => lordFloats(size, uiHostInsets(screen), css, box, count);
            MaterialPlate.attach(panel, { kind: 'panel', material });
            uiWrite(title, view.title, box.title, LORD_PANEL_CSS.titleFont);
            uiWrite(name, view.lordName, box.name, UI_KIT.bodyFont);
            const lines = (text: string, width: number): string => balancedLines(text, width, Math.ceil(px(UI_KIT.bodyFont)));
            uiWrite(body, lines(view.body, box.body.w), box.body, UI_KIT.bodyFont, true);
            uiPlace(speech, box.speech);
            MaterialPlate.attach(speech, { kind: 'bubble', material });
            const inner = { x: 0, y: 0, w: box.speech.w - px(LORD_PANEL_CSS.bubblePad * 2), h: box.speech.h - px(LORD_PANEL_CSS.bubblePad) };
            uiWrite(opening, lines(view.opening, inner.w), inner, UI_KIT.bodyFont, true);
            for (const label of [title, name, body, opening]) uiInk(label, material, label === title || label === name);

            const portrait = view.portrait;
            avatar.node.active = portrait.kind === 'avatar';
            swatch.node.active = portrait.kind === 'color';
            avatar.node.setPosition(box.face.x, box.face.y, 0);
            avatar.resize(box.face.w);
            uiPlace(swatch.node, box.face);
            if (portrait.kind === 'avatar') avatar.render({ generalId: generalIdFromKey(portrait.path) });
            else {
                swatch.clear();
                swatch.fillColor = new Color(portrait.color);
                swatch.circle(0, 0, box.face.w / 2);
                swatch.fill();
                uiWrite(surname, portrait.surname, { x: 0, y: 0, w: box.face.w, h: box.face.h }, 24);
                surname.color = Color.WHITE;
                surname.isBold = true;
            }
            this._buttons.forEach((button, i) => button.place(box.buttons[i].x, box.buttons[i].y, box.buttons[i].w, box.buttons[i].h));
        };
        uiLifetime(screen, root, this._draw, () => { for (const button of this._buttons) button.destroy(); this._tags.clear(); });
    }

    public bindChoose(handler: (choiceId: string) => void): void {
        this._onChoose = handler;
    }

    public render(view: InteractionView): void {
        this._view = view;
        for (const button of this._buttons) button.destroy();
        this._buttons = view.options.map((option, i) => mountUiButton(
            this.node,
            { id: `lordVisit.option${i}`, role: view.options.length === 1 ? 'primary' : 'secondary', text: { literal: option.label } },
            () => this._onChoose?.(option.id),
        ));
        this._draw();
    }

    /** 選完後顯示諸侯的反應台詞（沿用開場台詞欄）；沒有台詞就不動。 */
    public showReaction(text: string | null): void {
        if (!this._view || !text) return;
        this._view = { ...this._view, opening: text };
        this._draw();
    }

    /** 選完後把數值變化依序往上飄出；lines 為空就不動作。 */
    public showFloatLines(lines: readonly FloatLine[]): void {
        const spots = this._floats?.(lines.length);
        if (!spots || lines.length === 0) return;
        if (spots.row) for (const button of this._buttons) button.node.active = false;
        const px = (value: number): number => value / Math.max(0.01, currentScreenCssScale());
        lines.forEach((line, index) => {
            const tag = this._tags.acquire(this.node);
            tag.name = `float_${index}`;
            const box = spots.tags[index];
            uiPlace(tag, box);
            const plate = tag.getComponent(Graphics)!;
            plate.clear();
            plate.fillColor = new Color().fromHEX(line.positive ? FLOAT_GOOD : FLOAT_BAD);
            plate.roundRect(-box.w / 2, -box.h / 2, box.w, box.h, box.h / 2);
            plate.fill();
            const label = tag.getChildByName('Text')!.getComponent(Label)!;
            uiWrite(label, line.text, { x: 0, y: 0, w: box.w - px(20), h: box.h }, UI_KIT.bodyFont);
            label.color = Color.WHITE;
            label.isBold = true;
            tween(tag).by(FLOAT_SECONDS, { position: new Vec3(0, spots.row ? 0 : px(40), 0) }).call(() => this._tags.release(tag)).start();
        });
    }

    private _makeTag(): Node {
        const tag = new Node('float');
        tag.layer = this.node.layer;
        tag.addComponent(UITransform);
        tag.addComponent(Graphics);
        uiLabel(tag, 'Text');
        tag.once(Node.EventType.NODE_DESTROYED, () => Tween.stopAllByTarget(tag));
        return tag;
    }
}
