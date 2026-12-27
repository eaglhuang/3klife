// @spec-source → 選地區、選出身新畫面（總 PM 2026-12-17 審過 core-ux6 第 1～5 頁）
/**
 * OriginPickPage — 開局「先選地區、再選出身」三步畫面。選好後只回傳結果，存檔與發禮物由 OriginRegionOpening 負責。
 * 沒有「跳過」：一進來已經選好一州一種，連按確認即可。
 *
 * Unity 對照：像角色建立精靈的 Page，Presenter 是傳進來的 onDone。
 */
import type { Node } from 'cc';
import { OriginPickState, type OriginRegionResult } from '../../core/systems/OriginRegionPick';
import { PLAYER_ORIGIN_DEFS, type PlayerOriginDef } from '../../core/systems/PlayerOriginPick';
import { originPickScreen } from './OriginPickLayout';
import { originPickText, type OriginPickT } from './OriginPickText';
import type { UxFrame, UxItem } from './UxDraw';
import { UxPage, type UxPageSize } from './UxPage';
import type { UxLookup } from './UxText';

export class OriginPickPage {
    public readonly node: Node;
    public readonly state = new OriginPickState();
    private readonly _page: UxPage;
    private readonly _t: OriginPickT;

    constructor(
        parent: Node,
        private readonly _onDone: (result: OriginRegionResult) => void,
        lookup?: UxLookup,
        private readonly _defs: readonly PlayerOriginDef[] = PLAYER_ORIGIN_DEFS,
        name = 'OriginPickPage',
        birthReady?: (key: string) => boolean,
    ) {
        this._t = originPickText(lookup, birthReady);
        this._page = new UxPage(parent, name, (size) => this._draw(size), (action) => this._act(action));
        this.node = this._page.node;
    }

    public get isOpen(): boolean { return this.node.active; }

    public open(): void {
        this._page.show();
        this._page.render();
    }

    public close(): void {
        this._page.hide();
    }

    private _draw({ width, height, insets }: UxPageSize): { frame: UxFrame; items: UxItem[] } {
        const { stage, regionId, originId } = this.state;
        return originPickScreen(width, height, { stage, regionId, originId }, this._t, this._defs, insets);
    }

    /** 按鈕動作：region:<州>、region:step:±1、origin:<出身>、next、reselect、no、yes */
    public act(action: string): void { this._act(action); }

    private _act(action: string): void {
        const s = this.state;
        if (action.startsWith('region:step:')) s.stepRegion(Number(action.slice(12)));
        else if (action.startsWith('region:')) s.selectRegion(action.slice(7));
        else if (action.startsWith('origin:')) s.selectOrigin(action.slice(7));
        else if (action === 'next') {
            // 出身步按下一步就定案（12/26 開場減點擊）；改主意用左上「重選」回上一步
            if (s.stage === 'origin') { this._act('yes'); return; }
            s.next();
        }
        else if (action === 'reselect' || action === 'no') s.back();
        else if (action === 'yes') {
            const result = s.result();
            if (!result) return;
            this.close();
            this._onDone(result);
            return;
        }
        this._page.render();
    }
}
