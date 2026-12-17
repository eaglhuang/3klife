// @spec-source → 商城首頁新版型（PROG-2-12464）
/** ShopHomePage — 商城首頁；點入口只回報 id，由宿主開對應畫面。開關預設關、不接線。 */
import type { Node } from 'cc';
import { shopHomeView, type ShopHomeId, type ShopHomeInput } from './ShopHomeModel';
import { shopHomeScreen } from './ShopHomeLayout';
import { shopHomeText } from './ShopHomeText';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export class ShopHomePage {
    private readonly _page: UxPage;
    private _input: ShopHomeInput = {};

    constructor(parent: Node, private readonly _h: { onOpen(id: ShopHomeId): void; onBack(): void }, lookup?: UxLookup) {
        const t = shopHomeText(lookup);
        this._page = new UxPage(parent, 'ShopHomePage', ({ width, height, insets }) => shopHomeScreen(width, height, shopHomeView(this._input, t), t, insets), (a) => this.act(a));
    }

    public get node(): Node { return this._page.node; }
    public open(input: ShopHomeInput = {}): void { this._input = input; this._page.show(); this._page.render(); }
    public close(): void { this._page.hide(); }

    public act(action: string): void {
        if (action === 'back') { this._h.onBack(); return; }
        if (!action.startsWith('open:')) return;
        const id = action.slice(5) as ShopHomeId;
        if (this._input.disabled?.includes(id) || this._input.hidden?.includes(id)) return;
        this._h.onOpen(id);
    }
}
