// @spec-source → 傭兵系統（試用）文案表；WBS MERC-07；PROG-2-0471
/**
 * MercenaryPanelController — 傭兵面板的畫面流程（純邏輯，不依賴 cc）。
 *
 * 職責：
 *   - 列出目前的傭兵（最多 MERC_PANEL_MAX_ROWS 格），記住選中的一位（預設第一位）
 *   - 以 buildMercenaryPanelView 產生倒數、進度、名牌、確認與告別文字
 *   - 結義按鈕只在 bondEnabled 時可按；點數不足時只提示，不呼叫結義
 *   - 輸出扁平 FlowView，key 與 mercenary-panel-main.json 的節點 id 一一對應
 *
 * Unity 對照：Presenter。Button onClick 只呼叫 select() / bond()，畫面層拿 getFlowView() 一次刷新。
 */
import type { BondRarity } from '../../core/systems/MercenaryBondPermanent';
import type { BondPayPlan } from '../../core/systems/WineBanquet';
import { MercenaryState } from '../../core/systems/MercenaryBond';
import { buildMercenaryPanelView, MercenaryPanelView } from '../../core/systems/MercenaryPanelView';
import { femalePoolHireLabel } from '../../core/systems/FemalePoolRefresh';
import { oathText, oathWineText, OATH_TEXTS, OATH_WINE_TEXTS, type OathTextLookup } from '../../core/systems/MercenaryOath';
import { MERCENARY_UNDERAGE_KEY, MERCENARY_UNDERAGE_TEXT } from '../../core/systems/AdultGate';
import { buildMercenaryNameplateRows, MERC_PANEL_MAX_ROWS } from './MercenaryNameplateRows';

export { MERC_PANEL_MAX_ROWS };

export interface MercenaryPanelFlowView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

/** 原主欄：滅亡國殘部顯示舊國，其餘沿用暫定字（PROG-2-1848） */
export function fallenOwnerLabel(nationName: string | null): string {
    return nationName ? `${nationName}舊部` : '原主未定';
}

/**
 * 結義失敗時跳出原因（r45）：未成年、點數不足、名酒不足有現成文案就跳；其餘原因面板已有提示（不可結義／結義失敗），不另跳。
 * tr 沿用 i18n.tr(key, 原文)：有譯文用譯文，沒有用原文。
 */
export function announceBondFailure(reason: string | undefined, show: (message: string) => void, tr: (key: string, zhTWSource: string) => string): void {
    if (reason === 'underage') show(tr(MERCENARY_UNDERAGE_KEY, MERCENARY_UNDERAGE_TEXT));
    else if (reason === 'insufficient-points') show(tr('oath.noteNoPoints', OATH_TEXTS.noteNoPoints));
    else if (reason === 'insufficient-wine') show(tr('oath.noteNoWine', OATH_WINE_TEXTS.noteNoWine));
}

/** 呼叫端提供的武將顯示資料；原主與稀有度尚無正式來源時由呼叫端給預設值。 */
export interface MercenaryDisplayInfo {
    originalOwnerName: string;
    generalName: string;
    rarity: BondRarity;
}

export interface MercenaryPanelDeps {
    mercenaries: () => readonly MercenaryState[];
    info: (state: Readonly<MercenaryState>) => MercenaryDisplayInfo;
    bondPoints: () => number;
    /** 結義：回傳是否成功；失敗時由畫面提示。 */
    bond: (uid: string, allowWine: boolean) => Promise<boolean>;
    /** 名酒付款前：當家或對方未成年時回原因文字（不跳確認、不扣酒） */
    wineRefusal?: (generalId: string) => string | null;
    /** 付款方案與名酒顯示名；未提供時只看結義點數 */
    payment?: (state: Readonly<MercenaryState>) => { plan: BondPayPlan | null; wineName: string };
    /** 名酒付款前的確認窗：true＝確認 */
    confirmWine?: (body: string) => Promise<boolean>;
    /** 背包試用券數量；未提供時不顯示招募（PROG-2-1152） */
    trialTickets?: () => number;
    /** 用 1 張試用券招募試用傭兵：成功回傳武將名，失敗回傳 null */
    hire?: () => Promise<string | null>;
    /** 傭兵女將池本批人數與刷新倒數；未提供時不顯示女將招募（PROG-2-1790） */
    femalePool?: () => { count: number; remainingMs: number };
    /** 用 1 張試用券從女將池招募：成功回傳武將名，失敗回傳 null */
    hireFemale?: () => Promise<string | null>;
    /** 文案查詢（i18n）；沒給用 zh-TW 預設（PROG-2-10201） */
    lookup?: OathTextLookup;
    /** 已結義傭兵的義兄弟名字；沒有回傳 null */
    swornPartnerName?: (state: Readonly<MercenaryState>) => string | null;
}

export class MercenaryPanelController {
    private _selectedUid: string | null = null;
    private _notice: string | null = null;

    constructor(private readonly _deps: MercenaryPanelDeps) {}

    private _t(key: Parameters<typeof oathText>[1], ...args: Array<string | number>): string {
        return oathText(this._deps.lookup, key, ...args);
    }

    /** 空狀態「怎樣才會有」句：先查 i18n 鍵，沒有用 zh-TW 備援 */
    private _hint(key: string, zhTW: string): string {
        const found = this._deps.lookup?.(key);
        return found && found !== key ? found : zhTW;
    }

    private _wine(key: Parameters<typeof oathWineText>[1], ...args: Array<string | number>): string {
        return oathWineText(this._deps.lookup, key, ...args);
    }

    /** 傭兵列（最多 6 格）。 */
    public rows(): MercenaryState[] {
        return this._deps.mercenaries().slice(0, MERC_PANEL_MAX_ROWS);
    }

    /** 目前選中的傭兵；沒選過或已不在列中時回退為第一位。 */
    /** 目前選取傭兵的武將名；沒有傭兵時為 null */
    public selectedGeneralName(): string | null {
        const state = this.selected();
        return state ? this._deps.info(state).generalName : null;
    }

    public selected(): MercenaryState | null {
        const rows = this.rows();
        return rows.find(row => row.uid === this._selectedUid) ?? rows[0] ?? null;
    }

    /** 名牌點擊時呼叫：依 uid 選取；不在列中時回傳 false 且不變動。 */
    public selectUid(uid: string): boolean {
        const row = this.rows().find(item => item.uid === uid);
        if (!row) return false;
        this._selectedUid = row.uid;
        this._notice = null;
        return true;
    }

    /** 點列時呼叫；索引超出列時忽略。 */
    public select(index: number): void {
        const row = this.rows()[index];
        if (row) {
            this._selectedUid = row.uid;
            this._notice = null;
        }
    }

    /** 面板文字與按鈕狀態；沒有傭兵時回傳 null。 */
    public view(): MercenaryPanelView | null {
        const state = this.selected();
        if (!state) return null;
        const info = this._deps.info(state);
        const pay = this._deps.payment?.(state);
        return buildMercenaryPanelView(state, {
            payment: pay?.plan,
            wineName: pay?.wineName,
            originalOwnerName: info.originalOwnerName,
            generalName: info.generalName,
            bondPoints: this._deps.bondPoints(),
            rarity: info.rarity,
            lookup: this._deps.lookup,
            swornPartnerName: this._deps.swornPartnerName?.(state) ?? null,
        });
    }

    /** 試用招募：成功後選中新傭兵並提示；無券或無可招武將時只設提示 */
    public hireTrial(): Promise<boolean> {
        return this._hireWith(this._deps.hire, this._t('noteNoCandidate'));
    }

    /** 從女將池招募；規則與試用招募相同 */
    public hireFemale(): Promise<boolean> {
        return this._hireWith(this._deps.hireFemale, this._t('noteFemaleEmpty'));
    }

    private async _hireWith(hire: (() => Promise<string | null>) | undefined, emptyNotice: string): Promise<boolean> {
        if (!hire || (this._deps.trialTickets?.() ?? 0) <= 0) {
            this._notice = this._t('noteNoTicket');
            return false;
        }
        const name = await hire();
        if (!name) {
            this._notice = emptyNotice;
            return false;
        }
        const rows = this.rows();
        this._selectedUid = rows[rows.length - 1]?.uid ?? this._selectedUid;
        this._notice = this._t('noteHired', name);
        return true;
    }

    private _bonding = false;

    /** 結義選中的傭兵；按鈕不可用時只設提示，不呼叫 bond。回傳 null＝這一下什麼都沒做（上一次還沒做完、或確認窗按取消）。 */
    public async bondSelected(): Promise<boolean | null> {
        const state = this.selected();
        const view = this.view();
        if (!state || !view) return false;
        if (!view.bondEnabled) {
            this._notice = view.wineShort ? this._wine('noteNoWine') : this._t(view.insufficientPoints ? 'noteNoPoints' : 'noteNotReady');
            return false;
        }
        // 上一次還沒做完：這一下什麼都不做，免得跳「無法結義」
        if (this._bonding) return null;
        const refusal = view.wine ? this._deps.wineRefusal?.(state.generalId ?? '') ?? null : null;
        if (refusal) { this._notice = refusal; return null; }
        this._bonding = true;
        try {
            if (view.wine && !(await this._deps.confirmWine?.(view.wine.confirmText))) return null;
            // 沒跳過確認就不准用酒：期間點數若變少，寧可失敗也不默默扣酒
            const ok = await this._deps.bond(state.uid, view.wine !== null);
            this._notice = ok ? null : this._t('noteBondFailed');
            return ok;
        } finally {
            this._bonding = false;
        }
    }

    /** 扁平 FlowView：key 與 mercenary-panel-main.json 的節點 id 對應。 */
    public getFlowView(): MercenaryPanelFlowView {
        const rows = this.rows();
        const selected = this.selected();
        const view = this.view();
        const femalePool = this._deps.femalePool?.();
        const texts: Record<string, string> = {
            mercPanelTitle: this._t('panelTitle'),
            mercEmptyLabel: rows.length === 0 ? `${this._t('empty')}\n${this._hint('oath.empty_hint', '試用招募：年滿 18 歲、持有試用券即可招募。')}` : '',
            mercCountdown: view?.countdownText ?? '',
            mercBond: view ? `${view.bondText}　${view.illustrationText}` : '',
            mercAffection: view?.affectionText ?? '',
            mercPoints: view?.pointsText ?? '',
            mercNametag: view?.nametagText ?? '',
            mercConditions: view?.conditionsText ?? '',
            mercSworn: view?.swornText ?? '',
            mercConfirm: view?.confirmText ?? '',
            mercFarewell: view?.farewellText ?? '',
            mercNotice: this._notice ?? (view?.wine && view.insufficientPoints ? this._wine('noteUseWine')
                : view?.wineShort ? this._wine('noteNoWine')
                    : view?.insufficientPoints ? this._t('noteNoPoints') : ''),
            btnMercBondLabel: view?.wine ? this._wine('bondButtonWine', view.wine.qty) : view ? this._t('bondButton', view.bondPointCost) : this._t('bondButtonIdle'),
            btnCloseLabel: this._t('close'),
            btnMercHireLabel: this._t('hireButton', this._deps.trialTickets?.() ?? 0),
            btnMercHireFemaleLabel: femalePool ? femalePoolHireLabel(femalePool.count, femalePool.remainingMs) : '',
        };
        const actives: Record<string, boolean> = {
            mercEmptyLabel: rows.length === 0,
            mercDetail: selected !== null,
            mercConfirm: view?.confirmText != null,
            mercFarewell: view?.farewellText != null,
            mercConditions: (view?.conditionsText ?? '') !== '',
            mercSworn: (view?.swornText ?? '') !== '',
            mercNotice: texts.mercNotice !== '',
            btnMercHire: this._deps.hire !== undefined,
            btnMercHireFemale: femalePool !== undefined,
        };
        const enabled: Record<string, boolean> = {
            btnClose: true,
            btnMercBond: view?.bondEnabled ?? false,
            btnMercHire: (this._deps.trialTickets?.() ?? 0) > 0 && rows.length < MERC_PANEL_MAX_ROWS,
            btnMercHireFemale: (femalePool?.count ?? 0) > 0 && (this._deps.trialTickets?.() ?? 0) > 0 && rows.length < MERC_PANEL_MAX_ROWS,
        };
        const nameplates = buildMercenaryNameplateRows(rows, this._deps.info);
        for (let i = 0; i < MERC_PANEL_MAX_ROWS; i++) {
            const plate = nameplates[i];
            actives[`mercRow${i}`] = plate !== undefined;
            texts[`mercRow${i}Name`] = plate?.nameText ?? '';
            texts[`mercRow${i}Meta`] = plate?.metaText ?? '';
            texts[`btnMercRow${i}Label`] = plate && plate.uid === selected?.uid ? this._t('selecting') : this._t('select');
            enabled[`btnMercRow${i}`] = plate !== undefined;
        }
        return { texts, actives, enabled };
    }
}
