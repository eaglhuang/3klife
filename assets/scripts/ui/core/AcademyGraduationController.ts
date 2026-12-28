// @spec-source → MVP核心循環貫通與遊玩動線功能規格書.md (doc_spec_0308) Phase 2 畢業審定、CP-07；PROG-2-1956、PROG-2-11575
/**
 * AcademyGraduationController — 學府結業結算彈窗
 *
 * show() 呼叫宿主注入的 graduate（GameSession.graduateFromAcademy）寫回武將，成功就把評級、新戰法、新特質顯示在彈窗；
 * 查無武將或快照未結業時只提示、不開窗。掛載與提示都由宿主注入。
 *
 * 結業後的學識點（PROG-2-11575）：
 * - 帳本讀結算後快照的 knowledgeLedger（唯一來源，readSnapshotKnowledgeLedger），顯示剩餘點數與可買戰法。
 * - 可買清單先用 tacticBlockReason 擋掉奧義與已學會，價格與可買判斷走 previewSeasonBuyFromSnapshot，實扣走 buySeasonTacticFromSnapshot。
 * - 購買順序：算價 → 授予戰法（shop.grantTactic）→ 成功才扣點、存帳本、更新畫面；授予失敗不扣。
 * - 典禮文字：結業有走結算入口時，用 buildGraduationCeremonyModel 組出祈禱、評級、師恩、因子逐段文字。
 * 宿主沒給 shop 時完全不顯示買戰法區。
 */
import { academyGradeOf, midtermMissRatingDeduction, type AcademyGraduationResult } from '../../core/systems/nurture/AcademyGraduation';
import type { AcademyGradRating } from '../coreux/AcademyGradResultModel';
import type { AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import { buildAcademyGradResultView } from '../coreux/AcademyGradResultModel';
import type { AcademyGradView } from '../coreux/AcademyGradLayout';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { buildGraduationCeremonyModel } from '../../core/systems/nurture/AcademyCeremonyViewModel';
import { buildGraduationSettleInput, type AcademyGraduationWireResult } from '../../core/systems/nurture/AcademyGraduationWire';
import { settleAcademyGraduation } from '../../core/systems/nurture/AcademyGraduationSettle';
import { withKnowledgeLedgerFromSnapshot } from '../../core/systems/nurture/AcademyFinalAllocApply';
import { tacticBlockReason } from '../../core/systems/nurture/AcademyGraduationPurchase';
import { readSnapshotKnowledgeLedger, type AcademyKnowledgeLedger } from '../../core/systems/nurture/AcademyKnowledgeLedger';
import type { SeasonEndCandidate } from '../../core/systems/nurture/AcademySeasonEndViewModel';
import { buySeasonTacticFromSnapshot, previewSeasonBuyFromSnapshot, type SeasonBuySnapshot } from '../../core/systems/nurture/AcademySkillBuyEntry';
import {
    ACADEMY_GRADUATION_SHOP_ROWS,
    academyCeremonyText,
    academyGraduationFailedText,
    academyGraduationShopView,
    academyGraduationTexts,
    academyShopBuyFailedText,
    academyShopGrantFailedText,
    type AcademyGraduationViewDeps,
} from './AcademyGraduationView';
import type { MentorHoldingsButtonBinding, MentorHoldingsHostLike } from './MentorHoldingsController';
import { readTeacherGratitude } from '../../core/systems/nurture/AcademyTeacherGratitude';
import { academyFestivalNameOf } from '../coreux/AcademyFestivalLayout';

/**
 * 監考一行的教官名：取結業師恩教官（羈絆最高者；目前沒有「教最多次」的計數）。
 * 查不到名字或沒有師恩就回空字串，畫面不畫這一行；只是演出，不影響分數。
 */
export function academyProctorTextOf(result: Readonly<AcademyGraduationResult>, lookup: (key: string) => string): string {
    const gratitude = readTeacherGratitude(result.general.academyTeacherGratitude);
    if (!gratitude) return '';
    const name = academyFestivalNameOf(gratitude.mentorId, '') || academyFestivalNameOf(gratitude.mentorId.replace(/_/g, '-'), '');
    if (!name) return '';
    const template = lookup('academy.grad.proctor');
    return (template && template !== 'academy.grad.proctor' ? template : '監考：{0}').replace('{0}', name);
}

/** 結業後買戰法的宿主接口；不注入就不顯示買戰法區 */
export interface AcademyGraduationShopDeps {
    /** 可買的候選戰法（id、檔位、提示級數）；奧義與已學會由控制器擋 */
    candidates(): readonly SeasonEndCandidate[];
    /** 授予戰法（即 skill.grant）；回 false 代表沒學成，不扣點 */
    grantTactic(generalId: string, tacticId: string): Promise<boolean>;
    /** 扣點後把新帳本存起來 */
    saveLedger?(generalId: string, ledger: AcademyKnowledgeLedger): Promise<void> | void;
}

export interface AcademyGraduationDeps<H extends MentorHoldingsHostLike> {
    mountHost(bindings: MentorHoldingsButtonBinding[]): Promise<H>;
    /** 即 GameSession.graduateFromAcademy；查無武將回傳 null，快照未結業會拋錯 */
    graduate(generalId: string, snapshot: Readonly<AcademyStateSnapshot>): Promise<AcademyGraduationWireResult | null>;
    /** 檢視文字的名稱與語系查表 */
    view(): AcademyGraduationViewDeps;
    toast(message: string): void;
    shop?: AcademyGraduationShopDeps;
    /** 串接入口（PROG-2-11605）：結業成功開窗後交給結業畫面串接器（AcademyGraduationSequence）；不注入就不演 */
    onSequence?(result: AcademyGraduationWireResult, snapshot: Readonly<AcademyStateSnapshot>): void;
    /** 期末加點（PROG-2-12508）：結業寫回後、開結算窗前呼叫；回傳套好加點的武將（已存檔），null 代表沒改 */
    finalAlloc?(result: AcademyGraduationWireResult): Promise<GeneralConfig | null>;
    /** 直式手機版結業頁：view 為 null 代表收起；橫屏與旗標關由宿主那端不畫。press 收 close／buy:N */
    mobilePage?(view: AcademyGradView | null, press: (action: string) => void): void;
}

/**
 * 評級輸入：用結業實際評級的快照（有結算快照就用它，與 settle 同一份）算分與等級；
 * 等級對不上 result.grade、或快照缺五維，回 null（不畫進度）。
 */
function ratingInputOf(result: Readonly<AcademyGraduationWireResult>, snapshot: Readonly<AcademyStateSnapshot>): AcademyGradRating | null {
    try {
        const source = result.snapshot ?? snapshot;
        const deduction = midtermMissRatingDeduction(source.midtermMissed);
        if (!source.stats) return null;
        if (academyGradeOf(source.stats, deduction) !== result.grade) return null;
        return { stats: source.stats, deduction };
    } catch {
        return null;
    }
}

export class AcademyGraduationController<H extends MentorHoldingsHostLike> {
    private _host: H | null = null;
    private _generalId = '';
    private _ledger: AcademyKnowledgeLedger | null = null;
    private _learned: string[] = [];
    private _facilityLevel: number | undefined;
    private _purchases = 0;
    private _rowIds: string[] = [];
    private _buying = false;
    private _open = false;
    private _result: AcademyGraduationWireResult | null = null;
    /** 評級輸入（五維＋期中扣分）：與結業等級同一份快照算出；對不上就不給，畫面不畫進度 */
    private _rating: AcademyGradRating | null = null;
    /** 目前寫進彈窗的字與顯示狀態；手機版結業頁用同一份 */
    private _texts: Record<string, string> = {};
    private _actives: Record<string, boolean> = {};

    constructor(private readonly _deps: AcademyGraduationDeps<H>) {}

    public async mount(): Promise<void> {
        const bindings: MentorHoldingsButtonBinding[] = [
            { buttonId: 'btnAcademyGradClose', handler: () => this.setOpen(false) },
        ];
        for (let i = 0; i < ACADEMY_GRADUATION_SHOP_ROWS; i++) {
            bindings.push({ buttonId: `btnAcademyGradBuy${i}`, handler: () => { void this.buyRow(i); } });
        }
        this._host = await this._deps.mountHost(bindings);
        this.setOpen(false);
    }

    public get host(): H | null {
        return this._host;
    }

    public setOpen(open: boolean): void {
        if (this._host) this._host.node.active = open;
        this._open = open;
        this.refreshPage();
    }

    /** 回顧卡文字（由宿主算好後寫入） */
    public setRecap(text: string): void {
        this._setTexts({ academyGradRecap: text });
        this.refreshPage();
    }

    /** 重畫手機版結業頁（宿主把彈窗抬到最上層後要再呼叫一次） */
    public refreshPage(): void {
        if (!this._deps.mobilePage) return;
        const view = this._open && this._result
            ? buildAcademyGradResultView(this._result, this._texts, this._actives, this._deps.view().lookup, this._rating)
            : null;
        this._deps.mobilePage(view, (action) => {
            if (action === 'close') { this.setOpen(false); return; }
            // 「回去練習」：去向還沒定（見派工），目前不做事
            if (action === 'practice') return;
            const buy = /^buy:(\d+)$/.exec(action);
            if (buy) void this.buyRow(Number(buy[1]));
        });
    }

    private _setTexts(texts: Record<string, string>): void {
        Object.assign(this._texts, texts);
        this._host?.binder?.setTexts(texts);
    }

    /** 結業並顯示結算；成功回傳結果，失敗回傳 null（名冊不變） */
    public async show(generalId: string, snapshot: Readonly<AcademyStateSnapshot>): Promise<AcademyGraduationResult | null> {
        let result: AcademyGraduationWireResult | null = null;
        try {
            result = await this._deps.graduate(generalId, snapshot);
        } catch {
            result = null;
        }
        if (!result) {
            this._deps.toast(academyGraduationFailedText(this._deps.view().lookup));
            return null;
        }
        if (this._deps.finalAlloc) {
            try {
                // 帳本要等結業商店買完才寫進武將；期末加點先把結算後快照的學識點帶進來，才有剩餘點數可分（PROG-2-12520）
                const seeded = { ...result, general: withKnowledgeLedgerFromSnapshot(result.general, result.snapshot ?? snapshot) };
                const updated = await this._deps.finalAlloc(seeded);
                if (updated) result = { ...result, general: updated };
            } catch {
                // 期末加點失敗不擋結業結算
            }
        }
        const view = this._deps.view();
        const generalName = view.generalName ?? result.general.name;
        this._result = result;
        this._rating = ratingInputOf(result, snapshot);
        this._texts = {};
        this._actives = {};
        this._setTexts({ ...academyGraduationTexts(result, { ...view, generalName }) });
        const proctor = academyProctorTextOf(result, view.lookup ?? ((key: string) => key));
        if (proctor) this._setTexts({ academyGradProctor: proctor });
        this._showCeremony(result, snapshot);
        this._startShop(generalId, result, snapshot);
        this.setOpen(true);
        this._deps.onSequence?.(result, snapshot);
        return result;
    }

    /** 典禮文字：只有走結算入口的結業才有；用同一份輸入重算（結算可重入，結果與第一次相同） */
    private _showCeremony(result: AcademyGraduationWireResult, snapshot: Readonly<AcademyStateSnapshot>): void {
        if (!result.snapshot || !result.steps) return;
        try {
            const settled = settleAcademyGraduation(result.general, result.snapshot, buildGraduationSettleInput(snapshot));
            const text = academyCeremonyText(buildGraduationCeremonyModel(settled), this._deps.view().lookup);
            this._setTexts({ academyGradCeremony: text });
        } catch {
            // 典禮是加分顯示，算不出來不擋結業結算
        }
    }

    private _startShop(generalId: string, result: AcademyGraduationWireResult, input: Readonly<AcademyStateSnapshot>): void {
        if (!this._deps.shop) return;
        const source = result.snapshot ?? input;
        this._generalId = generalId;
        // 名冊已存過剩餘點數（買過戰法）就以它為準，重進畫面不回彈
        this._ledger = result.general.academyKnowledgeLedger ?? readSnapshotKnowledgeLedger(source);
        this._learned = Array.from(new Set([...(source.learnedTactics ?? []), ...(result.general.learnedTactics ?? []), ...result.newTactics]));
        this._facilityLevel = source.facilityLevel;
        this._purchases = 0;
        this._refreshShop();
    }

    private _snapshotNow(): SeasonBuySnapshot {
        return { knowledgeLedger: this._ledger, learnedTactics: this._learned, facilityLevel: this._facilityLevel, academyPointsMigrated: true };
    }

    private _refreshShop(): void {
        const shop = this._deps.shop;
        if (!shop || !this._ledger) return;
        const learned = new Set(this._learned);
        const candidates = shop.candidates().filter((c) => tacticBlockReason(c.id, { learnedIds: learned }) === null);
        const rows = previewSeasonBuyFromSnapshot(this._snapshotNow(), null, () => null, {
            purchasesThisSeason: this._purchases,
            candidates,
            secretIds: [],
        });
        const model = {
            balance: this._ledger.balance,
            rows: rows.slice(0, ACADEMY_GRADUATION_SHOP_ROWS),
        };
        this._rowIds = model.rows.map((r) => r.id);
        const { texts, actives } = academyGraduationShopView(model, this._deps.view());
        this._setTexts(texts);
        Object.assign(this._actives, actives);
        this._host?.binder?.setActives(actives);
        this.refreshPage();
    }

    /** 買第 index 列的戰法：算價 → 授予 → 成功才扣點存帳本 → 更新畫面 */
    public async buyRow(index: number): Promise<boolean> {
        const shop = this._deps.shop;
        const id = this._rowIds[index];
        if (!shop || !this._ledger || !id || this._buying) return false;
        const candidate = shop.candidates().find((c) => c.id === id);
        if (!candidate) return false;
        const lookup = this._deps.view().lookup;
        const quote = buySeasonTacticFromSnapshot(this._snapshotNow(), candidate, null, () => null, {
            purchasesThisSeason: this._purchases,
        });
        if (!quote.ok) {
            this._deps.toast(academyShopBuyFailedText(lookup));
            return false;
        }
        this._buying = true;
        try {
            let granted = false;
            try {
                granted = await shop.grantTactic(this._generalId, id);
            } catch {
                granted = false;
            }
            if (!granted) {
                this._deps.toast(academyShopGrantFailedText(lookup));
                return false;
            }
            this._ledger = quote.knowledgeLedger;
            this._learned = [...this._learned, id];
            this._purchases += 1;
            await shop.saveLedger?.(this._generalId, this._ledger);
            this._refreshShop();
            return true;
        } finally {
            this._buying = false;
        }
    }
}
