// @spec-source → 外交新畫面（PROG-2-12424）
/**
 * DiplomacyPage — 外交：有使者先見使者，再選諸侯送禮或結盟。錢包、存檔、亂數由 host 提供。
 *
 * Unity 對照：像一個 RuntimePanel，Presenter 是宿主傳進來的回呼。
 */
import type { Node } from 'cc';
import { allianceTreatyTuning } from '../../core/systems/diplomacy/AllianceTreaty';
import { formatThousands as num } from '../../core/systems/FoodLabelText';
import { LogCategory, UCUFLogger } from '../core/UCUFLogger';
import { alliedScene, diplomacyBoard, envoyScene } from './DiplomacyLayout';
import { answerEnvoy, askAlliance, envoyView, FOOD_TRADE_AMOUNT, FOOD_TRADE_ROUTE, foodTradeCost, giveGift, rivalNation, type AllianceFormed, type DiplomacyDeps, type DiplomacyPick, type EnvoyView } from './DiplomacyModel';
import { LORDS_DIPLOMACY_SWITCH, lordsDiplomacyScreen, lordsPageOf, lordsPages, type LordsAsk } from './LordsDiplomacyLayout';
import { lordsDiplomacyText, type LordsDiplomacyT } from './LordsDiplomacyText';
import { scrollTo, signed, type RivalLeader } from './RivalBoard';
import { RivalListDrag } from './RivalListDrag';
import { rivalText, type RivalT } from './RivalText';
import type { UxFrame, UxItem } from './UxDraw';
import { UxPage, type UxPageSize } from './UxPage';
import type { UxLookup } from './UxText';

export interface DiplomacyHost extends DiplomacyDeps {
    /** 勢力現任君主 */
    leader: (nationId: string) => RivalLeader;
    /** 這一頁關掉後打開征伐，停在同一位諸侯 */
    openCampaign: (nationId: string) => void;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
}

export class DiplomacyPage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private readonly _t: RivalT;
    private readonly _lordsT: LordsDiplomacyT;
    private readonly _drag: RivalListDrag;
    private _selected = '';
    private _wanted: DiplomacyPick | null = null;
    private _note = '';
    private _allied: AllianceFormed | null = null;
    /** 諸侯外交新版型：目前第幾頁、正在確認哪件事 */
    private _lordsPage = 0;
    private _ask: LordsAsk | null = null;
    /** 使者先放著；下次打開外交再問 */
    private _envoyLater = false;
    private _busy = false;

    constructor(parent: Node, private readonly _host: DiplomacyHost, name = 'DiplomacyPage') {
        this._t = rivalText(_host.lookup);
        this._lordsT = lordsDiplomacyText(_host.lookup);
        this._page = new UxPage(parent, name, (size) => this._draw(size), (action) => { this._act(action); });
        this.node = this._page.node;
        this._drag = new RivalListDrag(this.node, () => this._page.render());
    }

    public get isOpen(): boolean { return this.node.active; }

    public open(nationId?: string): void {
        this._selected = nationId ?? (this._selected || this._host.world().nations[0].id);
        this._drag.scroll = scrollTo(this._host.world().nations, this._selected);
        this._wanted = null;
        this._note = '';
        this._allied = null;
        this._envoyLater = false;
        this._ask = null;
        this._lordsPage = lordsPageOf(this._host.world().nations, this._selected);
        this._page.show();
        this._host.bringToFront?.(this.node);
        this._page.render();
    }

    public close(): void {
        if (!this.isOpen) return;
        this._page.hide();
        this._host.onClosed?.();
    }

    private _envoy(): EnvoyView | null {
        return this._envoyLater ? null : envoyView(this._host.world(), this._host.food());
    }

    private _draw({ width, height, insets }: UxPageSize): { frame: UxFrame; items: UxItem[] } {
        const { _host: host, _t: t } = this;
        const envoy = this._allied ? null : this._envoy();
        if (this._allied || envoy) this._drag.setArea(null, 1);
        if (this._allied) return alliedScene(width, height, this._allied, host.leader(this._allied.nationId), t, insets);
        if (envoy) return envoyScene(width, height, envoy, host.leader(envoy.nationId), { gold: host.gold(), food: host.food() }, t, insets);
        if (LORDS_DIPLOMACY_SWITCH.enabled) {
            this._drag.setArea(null, 1);
            return lordsDiplomacyScreen(width, height, {
                nations: host.world().nations, leader: host.leader, selected: this._selected, page: this._lordsPage,
                gold: host.gold(), food: host.food(), season: host.season(), note: this._note, ask: this._ask,
            }, this._lordsT, t, insets);
        }
        const board = diplomacyBoard(width, height, {
            nations: host.world().nations, leader: host.leader, selected: this._selected, scroll: this._drag.scroll,
            gold: host.gold(), season: host.season(), wanted: this._wanted, note: this._note,
        }, t, insets);
        this._drag.setArea(board.list, board.frame.scale);
        return board;
    }

    private _act(action: string): void {
        if (this._busy || this._drag.dragged) return;
        const [kind, value] = action.split(':');
        if (this._ask) { this._answerAsk(this._ask, kind); return; }
        switch (kind) {
            case 'back':
                if (this._allied) this._allied = null;
                else if (this._envoy()) this._envoyLater = true;
                else { this.close(); return; }
                break;
            case 'yes':
            case 'no': {
                const envoy = this._envoy();
                if (envoy) void this._run(() => this._answer(envoy, kind === 'yes'));
                return;
            }
            case 'tab':
                if (value !== 'campaign') return;
                this.close();
                this._host.openCampaign(this._selected);
                return;
            case 'ask':
                this._ask = value as LordsAsk;
                break;
            case 'page':
                this._lordsPage = Math.max(0, Math.min(lordsPages(this._host.world().nations) - 1, this._lordsPage + Number(value)));
                break;
            case 'nation':
                this._selected = value;
                this._wanted = null;
                this._note = '';
                break;
            case 'pick':
                this._wanted = value as DiplomacyPick;
                this._note = '';
                break;
            case 'main':
                void this._run(() => value === 'alliance' ? this._alliance() : this._gift());
                return;
        }
        this._page.render();
    }

    /** 確認小窗開著時只收「再想想」與確定 */
    private _answerAsk(ask: LordsAsk, kind: string): void {
        if (kind !== 'yes' && kind !== 'no') return;
        this._ask = null;
        if (kind === 'no') { this._page.render(); return; }
        void this._run(() => ask === 'alliance' ? this._alliance() : ask === 'gift' ? this._gift() : this._trade());
    }

    private async _trade(): Promise<void> {
        const id = this._selected;
        const nation = rivalNation(this._host.world(), id);
        if (!nation || !this._host.trade) return;
        const cost = foodTradeCost(nation);
        const { ok } = await this._host.trade(id, FOOD_TRADE_ROUTE, FOOD_TRADE_AMOUNT);
        this._note = ok ? this._lordsT('ui.lordsDiplo.traded', num(cost), num(FOOD_TRADE_AMOUNT)) : this._lordsT('ui.lordsDiplo.trade_failed');
    }

    /** 存檔完成前不收第二次點擊，免得同一份禮扣兩次錢 */
    private async _run(step: () => Promise<void>): Promise<void> {
        this._busy = true;
        try {
            await step();
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[DiplomacyPage] 外交沒做成', error);
        } finally {
            this._busy = false;
            if (this.isOpen) this._page.render();
        }
    }

    private async _gift(): Promise<void> {
        const id = this._selected;
        const relation = await giveGift(this._host, id);
        this._wanted = null;
        this._note = relation === null ? '' : this._t('ui.rival.ux.gift_done', this._host.leader(id).name, signed(relation));
    }

    private async _alliance(): Promise<void> {
        const id = this._selected;
        const result = await askAlliance(this._host, id);
        this._wanted = null;
        this._note = result === 'refused' ? this._t('ui.rival.ux.alliance_no', this._host.leader(id).name, String(allianceTreatyTuning().refuseBlockSeasons)) : '';
        this._allied = result === 'refused' ? null : result;
    }

    private async _answer(envoy: EnvoyView, accept: boolean): Promise<void> {
        const { ok, formed } = await answerEnvoy(this._host, envoy, accept);
        if (!ok) return;
        const { name } = this._host.leader(envoy.nationId);
        this._selected = envoy.nationId;
        this._drag.scroll = scrollTo(this._host.world().nations, this._selected);
        this._lordsPage = lordsPageOf(this._host.world().nations, this._selected);
        this._allied = formed;
        if (formed) this._note = '';
        else if (!envoy.trade) this._note = this._t('ui.rival.ux.ally_refused', name);
        else if (accept) this._note = this._t('ui.rival.ux.traded', name, num(envoy.trade.giveGold));
        else this._note = this._t('ui.rival.ux.trade_refused', name, signed(envoy.refused));
    }
}
