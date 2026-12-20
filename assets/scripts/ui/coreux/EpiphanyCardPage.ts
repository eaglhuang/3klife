// @spec-source → 放走俘虜頓悟改成先問再扣（PROG-2-12450）
/** EpiphanyCardPage — 放走俘虜後的頓悟小卡；ask() 回 true＝按「學」、false＝按「先不要」。 */
import type { Node } from 'cc';
import { epiphanyCardScreen, type EpiphanyCardView } from './EpiphanyCardLayout';
import { epiphanyCardText } from './EpiphanyCardText';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export class EpiphanyCardPage {
    private readonly _page: UxPage;
    private _view: EpiphanyCardView = { cost: 0, gold: 0 };
    private _resolve: ((learn: boolean) => void) | null = null;

    constructor(parent: Node, lookup?: UxLookup) {
        const t = epiphanyCardText(lookup);
        this._page = new UxPage(parent, 'EpiphanyCardPage', ({ width, height, insets }) => epiphanyCardScreen(width, height, this._view, t, insets), (action) => this.act(action));
    }

    /** 小卡的節點，宿主用來把它拉到最前 */
    public get node(): Node { return this._page.node; }

    public ask(view: EpiphanyCardView): Promise<boolean> {
        this._resolve?.(false);
        this._view = view;
        this._page.show();
        this._page.render();
        return new Promise((resolve) => { this._resolve = resolve; });
    }

    public act(action: string): void {
        if (action !== 'yes' && action !== 'no') return;
        const done = this._resolve;
        this._resolve = null;
        this._page.hide();
        done?.(action === 'yes');
    }
}
