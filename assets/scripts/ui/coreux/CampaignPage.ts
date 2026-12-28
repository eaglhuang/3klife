// @spec-source → 征伐新畫面（PROG-2-12424）
/**
 * CampaignPage — 征伐：選要打誰，出征或宣戰都先問一次，打完看結果。錢包、存檔、亂數由 host 提供。
 *
 * Unity 對照：像一個 RuntimePanel，Presenter 是宿主傳進來的回呼。
 */
import type { Node } from 'cc';
import { LogCategory, UCUFLogger } from '../core/UCUFLogger';
import { uiString } from '../kit/UiKitNodes';
import { campaignBoard, campaignResultScreen } from './CampaignLayout';
import { activeCampaign, goToWar, sortie, sortieBlock, warBlock, type CampaignDeps, type CampaignPick, type CampaignResult } from './CampaignModel';
import { rivalNation } from './DiplomacyModel';
import { scrollTo, signed, type RivalLeader } from './RivalBoard';
import { RivalListDrag } from './RivalListDrag';
import { rivalText, type RivalT } from './RivalText';
import type { UxFrame, UxItem } from './UxDraw';
import { UxPage, type UxPageSize } from './UxPage';
import type { UxLookup } from './UxText';

export interface CampaignHost extends CampaignDeps {
    /** 勢力現任君主 */
    leader: (nationId: string) => RivalLeader;
    /** 這一頁關掉後打開外交，停在同一位諸侯 */
    openDiplomacy: (nationId: string) => void;
    /** 親自指揮：可不可以、按下去開編制（沒開成回 false）。沒給＝只有自動結算 */
    canCommand?: (nationId: string) => boolean;
    command?: (nationId: string) => Promise<boolean>;
    lookup?: UxLookup;
    /** 天下征戰開局表開著時的各勢力城數 */
    cityCounts?: () => Readonly<Record<string, number>> | undefined;
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
}

export const CAMPAIGN_CONFIRM_DELAY_MS = 500;

export class CampaignPage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private readonly _t: RivalT;
    private readonly _drag: RivalListDrag;
    private _selected = '';
    private _wanted: CampaignPick | null = null;
    private _confirming = false;
    private _note = '';
    private _result: CampaignResult | null = null;
    private _busy = false;
    /** 確認窗剛開的 0.5 秒不收「確定」 */
    private _confirmOpenedAt = 0;
    private readonly _now: () => number = Date.now;

    constructor(parent: Node, private readonly _host: CampaignHost, name = 'CampaignPage') {
        this._t = rivalText(_host.lookup);
        this._page = new UxPage(parent, name, (size) => this._draw(size), (action) => { this._act(action); });
        this.node = this._page.node;
        this._drag = new RivalListDrag(this.node, () => this._page.render());
    }

    public get isOpen(): boolean { return this.node.active; }

    public open(nationId?: string): void {
        this._selected = nationId ?? (this._selected || this._host.world().nations[0].id);
        this._drag.scroll = scrollTo(this._host.world().nations, this._selected);
        this._wanted = null;
        this._confirming = false;
        this._note = '';
        this._result = null;
        this._page.show();
        this._host.bringToFront?.(this.node);
        this._page.render();
    }

    public close(): void {
        if (!this.isOpen) return;
        this._page.hide();
        this._host.onClosed?.();
    }

    private _draw({ width, height, insets }: UxPageSize): { frame: UxFrame; items: UxItem[] } {
        const { _host: host, _t: t } = this;
        if (this._result) {
            this._drag.setArea(null, 1);
            return campaignResultScreen(width, height, this._result, host.leader(this._result.nationId), t, insets, !!host.cityCounts?.());
        }
        const board = campaignBoard(width, height, {
            nations: host.world().nations, cityCounts: host.cityCounts?.(), leader: host.leader, selected: this._selected, scroll: this._drag.scroll, gold: host.gold(),
            squad: host.squad(), left: host.sortiesLeft(), wanted: this._wanted, confirming: this._confirming, note: this._note, briefing: host.briefing?.(this._selected),
            enemyFactor: host.enemyFactor?.(this._selected),
            command: this._confirming && host.canCommand?.(this._selected) === true,
        }, t, insets);
        // 確認窗開著時，後面的頭像列不能捲
        this._drag.setArea(this._confirming ? null : board.list, board.frame.scale);
        return board;
    }

    private _pick(): CampaignPick | null {
        const { _host: host } = this;
        const nation = rivalNation(host.world(), this._selected);
        return nation ? activeCampaign(this._wanted, sortieBlock(nation, host.squad().length, host.sortiesLeft()), warBlock(nation)) : null;
    }

    private _act(action: string): void {
        if (this._busy || this._drag.dragged) return;
        const [kind, value] = action.split(':');
        if (this._confirming) {
            // 確認窗開著時，後面的按鈕不算數
            if (kind !== 'yes' && kind !== 'no' && kind !== 'alt') return;
            if (kind !== 'no' && this._now() - this._confirmOpenedAt < CAMPAIGN_CONFIRM_DELAY_MS) return;
            const pick = this._pick();
            this._confirming = false;
            if (kind === 'alt' && pick === 'sortie') {
                void this._run(() => this._command());
                return;
            }
            if (kind === 'yes' && pick) {
                void this._run(() => pick === 'war' ? this._war() : this._sortie());
                return;
            }
        } else if (kind === 'back') {
            if (!this._result) { this.close(); return; }
            this._result = null;
        } else if (kind === 'tab') {
            if (value !== 'diplomacy') return;
            this.close();
            this._host.openDiplomacy(this._selected);
            return;
        } else if (kind === 'nation') {
            this._selected = value;
            this._wanted = null;
            this._note = '';
        } else if (kind === 'pick') {
            this._wanted = value as CampaignPick;
            this._note = '';
        } else if (kind === 'main') {
            this._confirming = this._pick() !== null;
            this._confirmOpenedAt = this._now();
        }
        this._page.render();
    }

    /** 存檔完成前不收第二次點擊，免得一次出征算兩場 */
    private async _run(step: () => Promise<void>): Promise<void> {
        this._busy = true;
        try {
            await step();
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[CampaignPage] 征伐沒做成', error);
            this._note = uiString({ key: 'ui.save.retry_failed', zhTW: '存檔沒有成功，之後自動存檔時會再試一次' });
        } finally {
            this._busy = false;
            if (this.isOpen) this._page.render();
        }
    }

    private async _sortie(): Promise<void> {
        this._result = await sortie(this._host, this._selected);
        this._wanted = null;
        this._note = '';
    }

    private async _command(): Promise<void> {
        const opened = await this._host.command?.(this._selected);
        this._wanted = null;
        this._note = opened === false ? this._t('ui.rival.ux.sortie_command_none') : '';
    }

    private async _war(): Promise<void> {
        const relation = await goToWar(this._host, this._selected);
        this._wanted = null;
        this._note = relation === null ? '' : this._t('ui.rival.ux.war_done', this._host.leader(this._selected).name, signed(relation));
    }
}
