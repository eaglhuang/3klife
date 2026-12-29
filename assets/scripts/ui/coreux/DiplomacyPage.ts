// @spec-source → 外交新畫面（PROG-2-12424）
/**
 * DiplomacyPage — 外交：有使者先見使者，再選諸侯送禮或結盟。錢包、存檔、亂數由 host 提供。
 *
 * Unity 對照：像一個 RuntimePanel，Presenter 是宿主傳進來的回呼。
 */
import { featureIntroLabel, featureIntroOpened } from '../shared/FeatureIntroUi';
import type { Label, Node } from 'cc';
import { nationDef } from '../../core/systems/RivalNations';
import type { IntelShopPort } from './IntelPurchaseModel';
import { uiInk, uiLabel, uiMaterial, uiString, uiWrite } from '../kit/UiKitNodes';
import { UI_KIT } from '../kit/UiKitLogic';
import { mountUiPopup } from '../kit/UiPopup';
import { openIntelShop } from './IntelShopPopups';
import { allianceTreatyTuning } from '../../core/systems/diplomacy/AllianceTreaty';
import { formatThousands as num } from '../../core/systems/FoodLabelText';
import { LogCategory, UCUFLogger } from '../core/UCUFLogger';
import { alliedScene, diplomacyBoard, envoyScene, letterPopup, openingNote } from './DiplomacyLayout';
import { allyHintNation, answerEnvoy, askAlliance, besiegedByNation, envoyView, giveGift, giveGiftWithLetter, letterOffer, type AllianceFormed, type DiplomacyDeps, type DiplomacyPick, type EnvoyView, type LetterOffer } from './DiplomacyModel';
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
    /** 天下征戰開局表開著時的各勢力城數 */
    cityCounts?: () => Readonly<Record<string, number>> | undefined;
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
    /** 打聽消息；沒給就沒有按鈕 */
    intel?: IntelShopPort;
    /** 情報結果的「準備防守」 */
    prepareDefense?: () => void;
    /** 打聽到的動向：標在勢力頭像上 */
    echoes?: () => Readonly<Record<string, 'hostile' | 'friendly'>>;
}

export class DiplomacyPage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private readonly _t: RivalT;
    private readonly _drag: RivalListDrag;
    private _selected = '';
    private _wanted: DiplomacyPick | null = null;
    private _note = '';
    private _allied: AllianceFormed | null = null;
    /** 使者先放著；下次打開外交再問 */
    private _envoyLater = false;
    private _busy = false;

    constructor(parent: Node, private readonly _host: DiplomacyHost, name = 'DiplomacyPage') {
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
        const hint = allyHintNation(this._host.world(), this._host.season());
        this._note = openingNote(hint, this._selected, besiegedByNation(this._host), (id) => this._host.leader(id).name, this._t);
        this._allied = null;
        this._envoyLater = false;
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
        const board = diplomacyBoard(width, height, {
            nations: host.world().nations, cityCounts: host.cityCounts?.(), leader: host.leader, selected: this._selected, scroll: this._drag.scroll,
            gold: host.gold(), season: host.season(), wanted: this._wanted, note: this._note, marks: this._marks(), besieged: besiegedByNation(host), intel: host.intel ? featureIntroLabel('intel', uiString({ key: 'ui.rival.ux.intel', zhTW: '打聽消息' })) : undefined,
        }, t, insets);
        this._drag.setArea(board.list, board.frame.scale);
        return board;
    }

    private _marks(): Record<string, string> | undefined {
        const echoes = this._host.echoes?.();
        if (!echoes) return undefined;
        return Object.fromEntries(Object.entries(echoes).map(([id, tone]) => [id, uiString(tone === 'hostile'
            ? { key: 'ui.intel.mark_hostile', zhTW: '有敵意' } : { key: 'ui.intel.mark_friendly', zhTW: '想交好' })]));
    }

    private _act(action: string): void {
        if (this._busy || this._drag.dragged) return;
        const [kind, value] = action.split(':');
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
            case 'nation':
                this._selected = value;
                this._wanted = null;
                this._note = '';
                break;
            case 'pick':
                this._wanted = value as DiplomacyPick;
                this._note = '';
                break;
            case 'intel':
                featureIntroOpened('intel');
                void this._run(() => this._askAround(), false);
                return;
            case 'main':
                void this._run(() => value === 'alliance' ? this._alliance() : this._gift());
                return;
        }
        this._page.render();
    }

    /** 存檔完成前不收第二次點擊，免得同一份禮扣兩次錢 */
    private async _run(step: () => Promise<void>, saves = true): Promise<void> {
        this._busy = true;
        try {
            await step();
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[DiplomacyPage] 外交沒做成', error);
            if (saves) this._note = uiString({ key: 'ui.save.retry_failed', zhTW: '存檔沒有成功，之後自動存檔時會再試一次' });
        } finally {
            this._busy = false;
            if (this.isOpen) this._page.render();
        }
    }

    private async _askAround(): Promise<void> {
        const port = this._host.intel;
        if (!port) return;
        const nations = this._host.world().nations;
        await openIntelShop(this.node, port, {
            nationId: this._selected, leaderName: this._host.leader(this._selected).name, nations,
            names: Object.fromEntries(nations.map((n) => [n.id, nationDef(n.id)?.name ?? n.id])),
        }, {
            ...(this._host.prepareDefense ? { defend: () => { this.close(); this._host.prepareDefense?.(); } } : {}),
            diplomacy: () => { this._wanted = 'gift'; this._note = ''; },
        });
    }

    private async _gift(): Promise<void> {
        const id = this._selected;
        const offer = letterOffer(this._host, id);
        const choice = offer ? await this._askLetter(id, offer) : 'plain';
        if (!choice) return;
        const relation = await (choice === 'attach' ? giveGiftWithLetter(this._host, id) : giveGift(this._host, id));
        this._wanted = null;
        this._note = relation === null ? '' : this._t('ui.rival.ux.gift_done', this._host.leader(id).name, signed(relation));
    }

    /** 關掉回 null（什麼都不做）；第一下就收窗，之後的點擊無效 */
    private _askLetter(id: string, offer: LetterOffer): Promise<'plain' | 'attach' | null> {
        const { view, body } = letterPopup(this._host.leader(id).name, offer, this._t);
        return new Promise((resolve) => {
            let label: Label | null = null;
            const write = (width: number, height: number): void => {
                if (!label) return;
                uiWrite(label, body, { x: 0, y: 0, w: width, h: height }, UI_KIT.bodyFont, true);
                uiInk(label, uiMaterial(label.node), false);
            };
            const popup = mountUiPopup(this.node, view, (event) => {
                if (event.type === 'relayout') { write(event.width, event.height); return; }
                const choice = event.type !== 'press' ? null : event.id === 'letter.attach' ? 'attach' : 'plain';
                if (event.type !== 'press' && event.type !== 'close') return;
                if (choice === 'attach' && offer.block) return;
                popup.destroy();
                resolve(choice);
            });
            label = uiLabel(popup.content, 'Body');
            write(popup.contentSize().width, popup.contentSize().height);
        });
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
        this._allied = formed;
        if (formed) this._note = '';
        else if (!envoy.trade) this._note = this._t('ui.rival.ux.ally_refused', name);
        else if (accept) this._note = this._t('ui.rival.ux.traded', name, num(envoy.trade.giveGold));
        else this._note = this._t('ui.rival.ux.trade_refused', name, signed(envoy.refused));
    }
}
