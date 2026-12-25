/**
 * AcademyReplacePage — 換法／換特質視窗的全螢幕畫面宿主（UxPage）。
 * 掛在大廳節點上（不放進整頁縮放的舊宿主裡）；markWidePage 讓開著時轉手機，大廳跟著換設計尺寸，本頁重排。
 */
import { Node, screen, view } from 'cc';
import type { AcademyTacticReplaceViewState } from '../core/AcademyTacticReplaceView';
import { markWidePage } from '../core/SelfRedrawingScreens';
import { academyReplaceScreen } from './AcademyReplaceLayout';
import { UxPage } from './UxPage';

export class AcademyReplacePage {
    private _view: AcademyTacticReplaceViewState | null = null;
    private _press: (action: string) => void = () => undefined;
    private _page: UxPage | null = null;
    private _index = 0;
    /** 畫布停在舊設計尺寸時節點大小不變，但 CSS 換算倍率變了：跟著視窗尺寸重排 */
    private readonly _onResize = (): void => { if (this._view && this._page?.node.isValid) this._page.render(); };

    public render(parent: Node, data: AcademyTacticReplaceViewState, press: (action: string) => void, bringToFront: (node: Node) => void): void {
        if (data !== this._view) this._index = 0;
        this._view = data;
        this._press = press;
        if (!this._page || !this._page.node.isValid || this._page.node.parent !== parent) {
            if (this._page?.node.isValid) this._page.node.destroy();
            this._page = new UxPage(parent, 'AcademyReplacePage', (s) => {
                // view.getScaleX() 含 devicePixelRatio，除掉才是「1 設計單位＝幾個 CSS px」
                const cssPerDesign = view.getScaleX() / (screen.devicePixelRatio || 1);
                const screenOut = academyReplaceScreen(s.width, s.height, cssPerDesign, this._view!, this._index, s.insets);
                this._index = screenOut.page;
                return screenOut;
            }, (action) => this._onAction(action));
            markWidePage(this._page.node);
        }
        view.off('canvas-resize', this._onResize);
        view.on('canvas-resize', this._onResize);
        this._page.show();
        this._page.render();
        bringToFront(this._page.node);
    }

    public hide(): void {
        this._view = null;
        view.off('canvas-resize', this._onResize);
        if (this._page?.node.isValid) this._page.hide();
    }

    private _onAction(action: string): void {
        const turn = /^page:(-?1)$/.exec(action);
        if (!turn) { this._press(action); return; }
        this._index += Number(turn[1]);
        this._page?.render();
    }
}
