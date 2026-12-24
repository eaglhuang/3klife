/**
 * LifeFirstGuideView — 第一次進生活圈三步引導的小泡泡（只負責畫面；邏輯在 ../LifeFirstGuide.ts）。
 *
 *  - 一行短句＋「1/3」步序＋右側「略過」；泡泡本體不吃觸控（手勢要直接作用在武將與店家上），只有略過鈕可點。
 *  - 位置由 firstGuideRect 依父節點內容尺寸（原點左下）算出，直式橫式都在畫面內。
 *  - 狀態由場景餵事件：notify(event)；availability 由場景每秒檢查一次傳入。
 */
import { Color, Graphics, Label, Node } from 'cc';
import type { HintStorage } from '../LifeFirstVisitHint';
import {
    FIRST_GUIDE_SKIP_KEY, FIRST_GUIDE_STEPS, applyGuideEvent, currentGuideStep, firstGuideFontSize, firstGuideIconRect, firstGuideRect, firstGuideSkipRect,
    guideVisible, loadFirstGuide, resolveGuideAvailability, saveFirstGuide, skipFirstGuide,
} from '../LifeFirstGuide';
import type { FirstGuideState, GuideAvailability, GuideBlockedContext, GuideEvent } from '../LifeFirstGuide';
import type { GuideRect, GuideStepId } from '../LifeFirstGuide';
import { streetTopBarH } from '../LifePortraitLayout';
import { fitButtonLabel, fitLabel, hexToColor, makeBox, makeLabel, newUiNode, onTapButton, placeBox } from './LifeUiKit';

/** 中文後備字（缺譯時用；四語表由翻譯管理員併入） */
export const FIRST_GUIDE_FALLBACK: Readonly<Record<string, string>> = {
    'life.first_guide.step_1': '長按武將，把他抓起來',
    'life.first_guide.step_2': '拖到店家門口，放開',
    'life.first_guide.step_3': '點一下武將，看他要什麼',
    [FIRST_GUIDE_SKIP_KEY]: '略過',
};

export class LifeFirstGuideView {
    private readonly _root: Node;
    private readonly _text: Label;
    private readonly _skip: Label;
    private readonly _bubble: Node;
    private readonly _skipNode: Node;
    private readonly _icon: Graphics;
    private _earlyTap = false;
    private _rect: GuideRect = { x: 0, y: 0, w: 0, h: 0 };
    private _iconSize = 0;
    private _state: FirstGuideState;

    public constructor(
        parent: Node,
        private readonly _tr: (key: string, fallback: string) => string,
        private readonly _storage: HintStorage | null,
    ) {
        this._state = loadFirstGuide(_storage);
        this._root = newUiNode('LifeFirstGuide', parent);
        this._bubble = makeBox(this._root, 'Bubble', hexToColor('FFF6E0', 225));
        const iconNode = newUiNode('Icon', this._bubble);
        this._icon = iconNode.addComponent(Graphics);
        this._text = makeLabel(this._bubble, 'Text', 24, new Color(60, 40, 20, 255), 'left');
        this._text.enableWrapText = true; // 長語系換行，不靠縮小
        this._skipNode = makeBox(this._root, 'SkipBtn', hexToColor('EADBC0', 255));
        onTapButton(this._skipNode, () => this._skipAll());
        this._skip = makeLabel(this._skipNode, 'SkipText', 20, new Color(110, 80, 50, 255), 'center');
        this._refresh();
        this._root.active = false;
    }

    public get done(): boolean { return this._state.done; }
    public get state(): Readonly<FirstGuideState> { return this._state; }
    public get visible(): boolean { return this._root.active; }
    /** 泡泡佔的矩形（父節點左下為原點）；別的按鈕要避開它 */
    public get bubbleRect(): GuideRect { return this._rect; }

    public layout(parentW: number, parentH: number): void {
        const r = firstGuideRect(parentW, parentH, streetTopBarH(parentW, parentH) / parentH);
        this._rect = r;
        const ic = firstGuideIconRect(r);
        const font = firstGuideFontSize(parentW, parentH);
        this._text.fontSize = font;
        this._text.lineHeight = Math.round(font * 1.2);
        this._icon.node.setPosition(ic.x - r.x + ic.w / 2, ic.y - r.y + ic.h / 2, 0);
        this._iconSize = ic.w;
        this._drawIcon();
        placeBox(this._root, -parentW / 2, -parentH / 2, parentW, parentH);
        placeBox(this._bubble, r.x, r.y, r.w, r.h);
        const s = firstGuideSkipRect(r);
        placeBox(this._skipNode, s.x, s.y, s.w, s.h);
        const padX = r.h * 0.2 + ic.w;
        fitLabel(this._text, r.w - s.w - 12 - padX + 2 * padX, r.h, padX);
        fitButtonLabel(this._skip, s.w, s.h, 20);
        this._skip.fontSize = Math.max(this._skip.fontSize, font);
        this._skip.lineHeight = Math.round(this._skip.fontSize * 1.2);
    }

    /** 玩家做到的動作（任何時候都記，就算泡泡此刻被讓位藏起來） */
    public notify(event: GuideEvent): void {
        // 玩家在前面的第一次提示期間已點過武將：到「點武將」那步時直接算完成，不重複教
        if (event === 'actor_opened' && currentGuideStep(this._state)?.id !== 'tap') this._earlyTap = true;
        this._commit(applyGuideEvent(this._state, event));
    }

    /** 每秒左右呼叫：缺武將／店家的步驟自動略過，並依是否被擋住顯示或隱藏 */
    public tick(avail: GuideAvailability, blocked: GuideBlockedContext): void {
        if (this._state.done) return;
        this._commit(resolveGuideAvailability(this._state, avail));
        if (this._earlyTap && currentGuideStep(this._state)?.id === 'tap') this._commit(applyGuideEvent(this._state, 'actor_opened'));
        this._root.active = guideVisible(this._state, blocked);
    }

    private _skipAll(): void {
        this._commit(skipFirstGuide(this._state));
    }

    private _commit(next: FirstGuideState): void {
        if (next.done === this._state.done && next.step === this._state.step) return;
        this._state = next;
        saveFirstGuide(this._storage, next);
        this._refresh();
    }

    private _refresh(): void {
        const step = currentGuideStep(this._state);
        if (step === null) { this._root.active = false; return; }
        const idx = FIRST_GUIDE_STEPS.findIndex((x) => x.id === step.id) + 1;
        this._text.string = `${idx}/${FIRST_GUIDE_STEPS.length}  ${this._tr(step.key, FIRST_GUIDE_FALLBACK[step.key] ?? step.key)}`;
        this._drawIcon();
        this._skip.string = this._tr(FIRST_GUIDE_SKIP_KEY, FIRST_GUIDE_FALLBACK[FIRST_GUIDE_SKIP_KEY]);
    }

    /** 用 Graphics 畫手勢圖示：1 手指按住、2 手指拖向房子、3 手指點一下（不需圖檔） */
    private _drawIcon(): void {
        const step = currentGuideStep(this._state);
        const g = this._icon;
        g.clear();
        const u = this._iconSize / 10;
        if (!step || u <= 0) return;
        const ink = new Color(70, 45, 25, 255);
        const accent = new Color(220, 70, 50, 255);
        const id: GuideStepId = step.id;
        g.fillColor = ink;
        g.strokeColor = ink;
        g.lineWidth = Math.max(1.5, u * 0.5);
        // 食指：圓角柱＋指尖圓（以圖示中心為原點）
        const finger = (fx: number, fy: number): void => {
            g.roundRect(fx - u * 0.9, fy - u * 4, u * 1.8, u * 4, u * 0.9);
            g.fill();
            g.circle(fx, fy, u * 1.1);
            g.fill();
        };
        if (id === 'grab') {
            finger(-u * 1.5, u * 1.5);
            g.fillColor = accent;
            g.circle(u * 2.8, -u * 2.5, u * 1.6); // 按住的圓點
            g.fill();
        } else if (id === 'drop') {
            finger(-u * 3, u * 1.5);
            g.strokeColor = accent;
            g.moveTo(-u * 1.2, -u * 0.5);
            g.lineTo(u * 1.8, -u * 0.5);
            g.moveTo(u * 0.6, u * 0.7);
            g.lineTo(u * 1.8, -u * 0.5);
            g.lineTo(u * 0.6, -u * 1.7);
            g.stroke();
            g.fillColor = accent; // 店家小屋
            g.rect(u * 2.4, -u * 3.2, u * 2.4, u * 2);
            g.fill();
            g.moveTo(u * 2.0, -u * 1.2);
            g.lineTo(u * 3.6, u * 0.4);
            g.lineTo(u * 5.2, -u * 1.2);
            g.close();
            g.fill();
        } else {
            finger(0, u * 0.5);
            g.strokeColor = accent;
            g.circle(0, u * 0.5, u * 2.4);
            g.stroke();
            g.circle(0, u * 0.5, u * 3.8);
            g.stroke();
        }
    }
}
