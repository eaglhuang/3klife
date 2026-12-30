// @spec-source → 出征編制頁新版型（PROG-2-12459）
/** DeployFormationPage — 出征編制頁；選武將、一鍵最佳、出征、返回都交給宿主，頁面只回報動作。開關預設關、不接線。 */
import type { Node } from 'cc';
import { deployFormationView, type DeployFormationInput } from './DeployFormationModel';
import { deployFormationScreen } from './DeployFormationLayout';
import { deployFormationText, type DeployFormationT } from './DeployFormationText';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export interface DeployFormationHandlers { onPick(slot: number): void; onBest(): void; onGo(): void; onBack(): void }

export class DeployFormationPage {
    private readonly _page: UxPage;
    private readonly _t: DeployFormationT;
    private _input: DeployFormationInput | null = null;

    constructor(parent: Node, private readonly _handlers: DeployFormationHandlers, lookup?: UxLookup) {
        this._t = deployFormationText(lookup);
        this._page = new UxPage(parent, 'DeployFormationPage', ({ width, height, insets }) => deployFormationScreen(width, height, deployFormationView(this._input!, this._t), this._t, insets), (a) => this.act(a));
    }

    public get node(): Node { return this._page.node; }
    public open(input: DeployFormationInput): void { this.update(input); this._page.show(); this._page.render(); }
    public update(input: DeployFormationInput): void { this._input = input; if (this._page.node.active) this._page.render(); }
    public close(): void { this._page.hide(); }

    public act(action: string): void {
        if (!this._input) return;
        if (action.startsWith('pick:')) this._handlers.onPick(Number(action.slice(5)));
        else if (action === 'best' && this._input.bestAvailable) this._handlers.onBest();
        else if (action === 'go' && this._input.canSortie) this._handlers.onGo();
        else if (action === 'back') this._handlers.onBack();
    }
}
