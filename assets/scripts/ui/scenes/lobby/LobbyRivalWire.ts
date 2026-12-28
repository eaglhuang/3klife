// @spec-source → 外交、征伐、太守府新畫面接大廳（PROG-2-12441）
/** LobbyRivalWire — 開外交、征伐、太守府三組新頁；三頁互相切換時停在同一位諸侯。取代舊 rival-diplomacy-screen 與 governor-hall-screen。 */
import { offerAllyCall } from '../../coreux/AllyCallPopup';
import { nationDef } from '../../../core/systems/RivalNations';
import { CampaignPage } from '../../coreux/CampaignPage';
import { DiplomacyPage } from '../../coreux/DiplomacyPage';
import { GovernorHallPage } from '../../coreux/GovernorHallPage';
import { campaignHostOf, diplomacyHostOf, governorHostOf, type LobbyRivalContext } from './LobbyRivalModel';

export class LobbyRivalWire {
    private _diplomacy: DiplomacyPage | null = null;
    private _campaign: CampaignPage | null = null;
    private _governor: GovernorHallPage | null = null;

    constructor(private readonly _ctx: LobbyRivalContext) {}

    public openDiplomacy(nationId?: string): void {
        if (!this._diplomacy?.node.isValid) this._diplomacy = new DiplomacyPage(this._ctx.node, diplomacyHostOf(this._ctx, (id) => this.openCampaign(id)));
        this._diplomacy.open(nationId);
        offerAllyCall(this._diplomacy.node, this._ctx.session().rivals.nations, (id) => nationDef(id)?.name ?? id, this._ctx.lookup, (page, enemyId) => {
            if (page === 'diplomacy') { this.openDiplomacy(enemyId); return; }
            this._diplomacy?.close();
            this.openCampaign(enemyId);
        });
    }

    public openCampaign(nationId?: string): void {
        if (!this._campaign?.node.isValid) this._campaign = new CampaignPage(this._ctx.node, campaignHostOf(this._ctx, (id) => this.openDiplomacy(id)));
        this._campaign.open(nationId);
    }

    public openGovernor(): void {
        if (!this._governor?.node.isValid) {
            this._governor = new GovernorHallPage(this._ctx.node, governorHostOf(this._ctx, () => this.openCampaign()));
        }
        this._governor.open();
    }

    /** 外交、征伐、太守府任何一頁開著 */
    public isOpen(): boolean { return !!(this._diplomacy?.isOpen || this._campaign?.isOpen || this._governor?.isOpen); }

    public closeAll(): void { this._diplomacy?.close(); this._campaign?.close(); this._governor?.close(); }
}
