// @spec-source → MVP核心循環貫通與遊玩動線功能規格書.md (doc_spec_0308) Phase 2 畢業審定、CP-07；PROG-2-1956
// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3、§4 P0 第 1 列（期末加點，PM 暫定 12/07）
/**
 * AcademyGraduationController — 學府結業結算彈窗＋期末加點區塊
 *
 * show() 呼叫宿主注入的 graduate（GameSession.graduateFromAcademy）寫回武將，成功就把評級、
 * 新戰法、新特質顯示在彈窗；查無武將或快照未結業時只提示、不開窗。掛載與提示都由宿主注入。
 *
 * 期末加點：宿主若注入 seasonEnd，彈窗下方會列出可用學識點購買的戰法（最多 SEASON_END_BUY_SLOTS 列）。
 * 價格與可買判斷全部沿用 AcademySeasonEndViewModel／AcademyGraduationPurchase 的計價，提示折扣來自 AcademyHintSource。
 * 加點存取優先用結業結果帶回的 seasonEnd（GameSession：授予戰法、扣點、存檔），沒有才用宿主注入的。
 * 本控制器只計價與把結果交給 commit，不寫存檔。
 */
import {
    ACADEMY_TACTIC_TIER_TABLE,
    planGraduationTactics,
    purchaseTactic,
} from '../../core/systems/nurture/AcademyGraduationPurchase';
import type { SeasonEndCommit, SeasonEndDeps, SeasonEndHostState } from '../../core/systems/nurture/AcademyGraduateLedger';
import type { AcademyGraduationResult } from '../../core/systems/nurture/AcademyGraduation';
import { hintLevelFor } from '../../core/systems/nurture/AcademyHintSource';
import { hintDiscountPct, type AcademySkillPointLedger } from '../../core/systems/nurture/AcademySkillPointLedger';
import { buildSeasonEndViewModel, type SeasonEndRow, type SeasonEndViewModel } from '../../core/systems/nurture/AcademySeasonEndViewModel';
import type { AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import {
    academyGraduationFailedText,
    academyGraduationText,
    academyGraduationTexts,
    type AcademyGraduationTextLookup,
    type AcademyGraduationViewDeps,
} from './AcademyGraduationView';
import type { MentorHoldingsButtonBinding, MentorHoldingsHostLike } from './MentorHoldingsController';

/** 期末加點列數（對應版面 academy-graduation-result-main.json 的 academyBuyRow0～3） */
export const SEASON_END_BUY_SLOTS = 4;

/** 期末加點區塊的版面節點 id（與 academy-graduation-result-main.json 對應） */
const SEASON_END_NODE_IDS: readonly string[] = [
    'academyBuyTitle',
    'academyBuyBalance',
    'academyBuyEmpty',
    ...Array.from({ length: SEASON_END_BUY_SLOTS }, (_, slot) => `academyBuyRow${slot}`),
];

export type { SeasonEndCommit, SeasonEndDeps, SeasonEndHostState };

export type SeasonEndPurchaseOutcome =
    | { ok: true; price: number; tacticId: string }
    | { ok: false; reason: 'not-listed' | 'insufficient' | 'season-cap' | 'secret' | 'learned' | 'invalid' | 'busy' };

export interface AcademyGraduationDeps<H extends MentorHoldingsHostLike> {
    mountHost(bindings: MentorHoldingsButtonBinding[]): Promise<H>;
    /** 即 GameSession.graduateFromAcademy；查無武將回傳 null，快照未結業會拋錯 */
    graduate(generalId: string, snapshot: Readonly<AcademyStateSnapshot>): Promise<AcademyGraduationResult | null>;
    /** 檢視文字的名稱與語系查表 */
    view(): AcademyGraduationViewDeps;
    toast(message: string): void;
    /** 期末加點狀態；未注入時彈窗只顯示結算，不顯示加點區塊 */
    seasonEnd?: SeasonEndDeps;
}

export class AcademyGraduationController<H extends MentorHoldingsHostLike> {
    private _host: H | null = null;
    /** 目前畫面上各列對應的戰法（依 slot 順序） */
    private _seasonRows: SeasonEndRow[] = [];
    /** 本次彈窗用的期末加點存取 */
    private _seasonEnd: SeasonEndDeps | undefined;
    /** 有一筆購買還在授予中，期間不收下一筆 */
    private _buying = false;

    constructor(private readonly _deps: AcademyGraduationDeps<H>) {
        this._seasonEnd = _deps.seasonEnd;
    }

    public async mount(): Promise<void> {
        const buyBindings: MentorHoldingsButtonBinding[] = Array.from({ length: SEASON_END_BUY_SLOTS }, (_, slot) => ({
            buttonId: `btnAcademyBuy${slot}`,
            handler: () => { void this.purchaseSlot(slot); },
        }));
        this._host = await this._deps.mountHost([
            { buttonId: 'btnAcademyGradClose', handler: () => this.setOpen(false) },
            ...buyBindings,
        ]);
        this.setOpen(false);
    }

    public get host(): H | null {
        return this._host;
    }

    public setOpen(open: boolean): void {
        if (this._host) this._host.node.active = open;
    }

    /** 結業並顯示結算；成功回傳結果，失敗回傳 null（名冊不變） */
    public async show(generalId: string, snapshot: Readonly<AcademyStateSnapshot>): Promise<AcademyGraduationResult | null> {
        let result: AcademyGraduationResult | null = null;
        try {
            result = await this._deps.graduate(generalId, snapshot);
        } catch {
            result = null;
        }
        if (!result) {
            this._deps.toast(academyGraduationFailedText(this._lookup()));
            return null;
        }
        this._seasonEnd = result.seasonEnd ?? this._deps.seasonEnd;
        const view = this._deps.view();
        const generalName = view.generalName ?? result.general.name;
        this._host?.binder?.setTexts({ ...academyGraduationTexts(result, { ...view, generalName }) });
        this.refreshSeasonEnd();
        this.setOpen(true);
        return result;
    }

    /** 依目前宿主狀態組出期末加點列（純計算，不改狀態）；未注入 seasonEnd 回 null */
    public buildSeasonEnd(): SeasonEndViewModel | null {
        const deps = this._seasonEnd;
        if (!deps) return null;
        const state = deps.state();
        const plan = planGraduationTactics(state.poolIds, new Set(state.learnedIds), ACADEMY_TACTIC_TIER_TABLE);
        const candidates = plan.purchasable.map((offer) => ({
            id: offer.id,
            tier: offer.tier,
            hintLevel: hintLevelFor(state.hintCounts, offer.id),
        }));
        return buildSeasonEndViewModel({
            ledger: state.ledger,
            purchasesThisSeason: state.purchasesThisSeason,
            spentThisSeason: state.spentThisSeason,
            candidates,
            secretIds: ACADEMY_TACTIC_TIER_TABLE.secretTacticIds,
            learnedIds: state.learnedIds,
        });
    }

    /** 重算並寫入期末加點區塊的文字與列的顯示狀態 */
    public refreshSeasonEnd(): void {
        const binder = this._host?.binder;
        if (!binder) return;
        const lookup = this._lookup();
        const vm = this.buildSeasonEnd();
        const texts: Record<string, string> = {};
        const actives: Record<string, boolean> = {};
        if (!vm || !this._seasonEnd) {
            // 未注入期末加點：整段隱藏，彈窗只剩結算內容
            this._seasonRows = [];
            for (const id of SEASON_END_NODE_IDS) actives[id] = false;
            binder.setActives(actives);
            return;
        }
        const hintCounts = this._seasonEnd.state().hintCounts;
        this._seasonRows = vm.rows.slice(0, SEASON_END_BUY_SLOTS);
        texts.academyBuyTitle = academyGraduationText(lookup, 'ui.academy.season_end.title');
        texts.academyBuyBalance = academyGraduationText(lookup, 'ui.academy.season_end.balance', vm.balance);
        actives.academyBuyTitle = true;
        actives.academyBuyBalance = true;
        for (let slot = 0; slot < SEASON_END_BUY_SLOTS; slot++) {
            const row = this._seasonRows[slot];
            actives[`academyBuyRow${slot}`] = !!row;
            if (!row) {
                texts[`academyBuyLabel${slot}`] = '';
                texts[`academyBuyBtnLabel${slot}`] = '';
                continue;
            }
            const hint = hintLevelFor(hintCounts, row.id);
            texts[`academyBuyLabel${slot}`] = this._tacticName(row.id);
            texts[`academyBuyBtnLabel${slot}`] = this._buttonText(row, hint);
        }
        texts.academyBuyEmpty = this._seasonRows.length === 0 ? academyGraduationText(lookup, 'ui.academy.season_end.none') : '';
        actives.academyBuyEmpty = this._seasonRows.length === 0;
        binder.setTexts(texts);
        binder.setActives(actives);
    }

    /** 購買指定列（slot）的戰法；成功後寫回宿主並刷新畫面 */
    public async purchaseSlot(slot: number): Promise<SeasonEndPurchaseOutcome> {
        const row = this._seasonRows[slot];
        if (!row) return this._finish({ ok: false, reason: 'not-listed' });
        return this.purchaseTactic(row.id);
    }

    /** 以學識點購買一個戰法（Lv1）。計價與判斷沿用 purchaseTactic；失敗時宿主狀態不變。 */
    public async purchaseTactic(tacticId: string): Promise<SeasonEndPurchaseOutcome> {
        if (this._buying) return { ok: false, reason: 'busy' };
        const deps = this._seasonEnd;
        if (!deps) return this._finish({ ok: false, reason: 'not-listed' });
        const vm = this.buildSeasonEnd();
        const row = vm?.rows.find((r) => r.id === tacticId);
        if (!row) return this._finish({ ok: false, reason: 'not-listed' });
        if (row.blockedReason === 'secret' || row.blockedReason === 'learned') {
            return this._finish({ ok: false, reason: row.blockedReason });
        }
        const state = deps.state();
        const paid = purchaseTactic(state.ledger, row.tier, {
            purchasesThisSeason: state.purchasesThisSeason,
            spentThisSeason: state.spentThisSeason,
            hintLevel: hintLevelFor(state.hintCounts, tacticId),
        });
        if (!paid.ok) {
            return this._finish({ ok: false, reason: paid.reason === 'invalid-amount' ? 'invalid' : paid.reason });
        }
        this._buying = true;
        let done: boolean | void = false;
        try {
            done = await deps.commit({
                tacticId,
                price: paid.price,
                ledger: paid.ledger,
                purchasesThisSeason: state.purchasesThisSeason + 1,
                spentThisSeason: state.spentThisSeason + paid.price,
            });
        } catch {
            done = false;
        } finally {
            this._buying = false;
        }
        if (done === false) return this._finish({ ok: false, reason: 'invalid' });
        return this._finish({ ok: true, price: paid.price, tacticId });
    }

    private _buttonText(row: SeasonEndRow, hint: number): string {
        const lookup = this._lookup();
        switch (row.blockedReason) {
            case 'none':
                return hint > 0
                    ? academyGraduationText(lookup, 'ui.academy.season_end.buy_discount', row.price, hintDiscountPct(hint))
                    : academyGraduationText(lookup, 'ui.academy.season_end.buy', row.price);
            case 'secret': return academyGraduationText(lookup, 'ui.academy.season_end.blocked_secret');
            case 'learned': return academyGraduationText(lookup, 'ui.academy.season_end.blocked_learned');
            case 'insufficient': return academyGraduationText(lookup, 'ui.academy.season_end.blocked_insufficient');
            case 'season-cap': return academyGraduationText(lookup, 'ui.academy.season_end.blocked_season_cap');
            default: return academyGraduationText(lookup, 'ui.academy.season_end.blocked_invalid');
        }
    }

    /** 語系查表；宿主未給時退回以 key 本身作為文字（再由 view 補 zh-TW 預設） */
    private _lookup(): AcademyGraduationTextLookup {
        return this._deps.view().lookup ?? ((key: string) => key);
    }

    /** 戰法顯示名：先查語系鍵 ui.academy.hint_tactic.<id>（四語系），查無才退回宿主的技能名 */
    private _tacticName(id: string): string {
        const key = `ui.academy.hint_tactic.${id}`;
        const localized = this._lookup()(key);
        if (localized !== key) return localized;
        return this._deps.view().tacticName?.(id) ?? id;
    }

    private _finish(outcome: SeasonEndPurchaseOutcome): SeasonEndPurchaseOutcome {
        const lookup = this._lookup();
        const name = outcome.ok ? this._tacticName(outcome.tacticId) : '';
        if (outcome.ok) {
            this._deps.toast(academyGraduationText(lookup, 'ui.academy.season_end.bought', name, outcome.price));
        } else {
            const reasonText = this._reasonText(outcome.reason === 'busy' ? 'invalid' : outcome.reason);
            this._deps.toast(academyGraduationText(lookup, 'ui.academy.season_end.buy_failed', reasonText));
        }
        this.refreshSeasonEnd();
        return outcome;
    }

    private _reasonText(reason: Exclude<Extract<SeasonEndPurchaseOutcome, { ok: false }>['reason'], 'busy'>): string {
        const lookup = this._lookup();
        const key = reason === 'not-listed' ? 'ui.academy.season_end.none' : `ui.academy.season_end.blocked_${reason === 'season-cap' ? 'season_cap' : reason}`;
        return academyGraduationText(lookup, key);
    }
}
