// @spec-source → 俘虜處理系統（POW_Record、四選一處置）；PROG-2-12399「先選再按確定」新畫面
/**
 * PrisonerDisposalController — 戰後俘虜處置畫面（prisoner-disposal）的流程（純邏輯，不依賴 cc）
 *
 * 和舊的 PrisonerPopupController 差別只在操作方式：
 *   - 先點選一個處置（四選一），再按下方金色「確定」才真的執行；點選項不會立刻處置。
 *   - 開畫面預設選「勸降」（標「選這個」）；勸降失敗後選擇清空，不自動改選花錢那項，
 *     金鈕變成灰的「先選一個」，要玩家自己再挑。
 *   - 處置完顯示結果頁（加入／入獄／放走），再按「處置下一位」或「回大廳」。
 * 處置規則、機率、花費全部沿用 GameSession.resolvePrisoner／PrisonerOfWar，這裡不改任何數字。
 *
 * 所有 texts / actives / enabled 的 key 等於 prisoner-disposal-main(.portrait).json 的節點 id（測試會逐一比對）。
 * 文案走 i18n ID（ui.pow.disp.*），找不到譯文時用 fallback 中文。
 */
import { PRISONER_GIFT_AFFECTION } from '../../core/systems/PrisonerGift';
import { seasonFullGiftLine, seasonPartialGiftLine } from './SeasonGiftLines';
import { withSavesHeld } from '../../core/systems/SavesHeld';
import { rosterFactionDisplayName } from './FactionDisplay';
import { BEHEAD_BLOCK_TEXT, POW_FOUR_TUNING, powFourFlagged, rateAfterCaptiveGift, type BeheadBlock } from '../../core/systems/PowFour';
import { settleEpiphanyOffer } from './PrisonerEpiphanyAsk';
import { prisonerGiftFailLine, prisonerGiftLine, PRISONER_GIFT_GOLD, type PrisonerGiftResult } from '../../core/systems/PrisonerGift';
import type { MilitaryReserve } from '../../core/systems/MilitaryReserve';
import {
    powResultLine,
    prisonCapacityOf,
    type PendingPrisoner,
    type PowDecision,
    type PowResolution,
    type PrisonState,
} from '../../core/systems/PrisonerOfWar';
import { toPower } from '../../core/systems/StatLayers';

export type DisposalPhase = 'choose' | 'result';

export const DISPOSAL_OPTIONS: readonly PowDecision[] = ['persuade', 'recruit', 'imprison', 'release'];

/** ?powFour=1：四格依序是勸降、關押、斬首、放走（節點沿用原來四格） */
const POW_FOUR_OPTIONS: readonly PowDecision[] = ['persuade', 'imprison', 'behead', 'release'];

/** 節點 id 後綴：persuade → Persuade */
const cap = (d: PowDecision): string => d.charAt(0).toUpperCase() + d.slice(1);

export interface PrisonerDisposalView {
    targetUid: string | null;
    phase: DisposalPhase;
    /** 目前選到的處置；沒選為 null */
    selected: PowDecision | null;
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface PrisonerDisposalDeps {
    /** 勸降成功後問要當武將還是教官；回 true＝改當了教官 */
    askInstructor?(targetUid: string, name: string): Promise<boolean>;
    session: {
        readonly prison: PrisonState;
        readonly military: MilitaryReserve;
        readonly territoryLevel?: number;
        resolvePrisoner(targetUid: string, decision: PowDecision, options?: { gold?: number; askEpiphany?: boolean }): Promise<(PowResolution & { epiphanyOffer?: { cost: number } }) | null>;
        giftPrisoner(targetUid: string, gold: number): Promise<PrisonerGiftResult | null>;
        /** 待處置俘虜的 id 同時在名冊：回 alive／dead，否則 null（只查） */
        pendingTwinStatus?(targetUid: string): 'alive' | 'dead' | null;
        /** 本季還能加多少好感（每季上限） */
        seasonFriendshipRoom?(targetUid: string): number;
        acceptReleaseEpiphany?(supplies: number): Promise<{ suppliesSpent: number } | null>;
        /** 以下三支只有 ?powFour=1 會用到 */
        beheadPreview?(targetUid: string): { name: string; block: BeheadBlock | null; fameLoss: number; relationLoss: number; nationName: string | undefined; haters: string[] } | null;
        giftCaptive?(targetUid: string, gold: number): Promise<{ ok: boolean; reason?: 'GOLD_SHORT' | 'MAXED'; goldSpent: number; rate: number } | null>;
    };
    /** 預設看網址 ?powFour=1 */
    powFour?: () => boolean;
    wallet: {
        gold(): number;
        spendGold(amount: number): boolean;
    };
    /** 放走後的頓悟小卡：回 true＝按「學」；沒給就維持舊行為（直接頓悟扣款） */
    askEpiphany?: (offer: { cost: number; gold: number }) => Promise<boolean>;
    onEpiphanyNothing?: () => void;
    /** i18n 查詢（key, fallback, ...args）；沒給就直接用 fallback */
    translate?: (key: string, fallback: string, ...args: (string | number)[]) => string;
}

interface OptionState {
    enabled: boolean;
    /** 不能選的原因（寫在選項小字）；可選時為 null */
    blockedKey: string | null;
}

export class PrisonerDisposalController {
    /** 已提示過「這次只會加 N」的對象 */
    private _partialAsked: string | null = null;
    private _targetUid: string | null = null;
    private _phase: DisposalPhase = 'choose';
    private _selected: PowDecision | null = null;
    private _speech = '';
    private _result: { resolution: PowResolution; line: string } | null = null;

    /** 處置或送禮進行中：連按不能接著處置到下一位 */
    private _busy = false;
    /** 頓悟詢問還沒回答：先不處置下一位，免得前一個詢問被蓋掉 */
    private _asking = false;
    private _epiphany: Promise<void> = Promise.resolve();

    /** 剛改當教官的那位（結果頁說明用） */
    private _tutorUid: string | null = null;

    constructor(private readonly _deps: PrisonerDisposalDeps) {}

    /** 放走後的頓悟詢問與扣款完成（沒有提議時立即完成） */
    whenEpiphanySettled(): Promise<void> { return this._epiphany; }

    pending(): PendingPrisoner[] {
        return this._deps.session.prison.pending;
    }

    hasPending(): boolean {
        return this.pending().length > 0;
    }

    get phase(): DisposalPhase { return this._phase; }
    get selected(): PowDecision | null { return this._selected; }
    get targetUid(): string | null { return this._resolve()?.record.targetUid ?? null; }
    /** 結果頁「看看他」要開的武將 id（只有加入麾下才有） */
    get joinedGeneralId(): string | null {
        return this._phase === 'result' && this._result?.resolution.joined ? this._result.resolution.record.targetUid : null;
    }

    open(): void {
        this._phase = 'choose';
        this._result = null;
        this._speech = '';
        this._selected = this._defaultSelection();
    }

    /** 上一位／下一位（只在選擇頁；換人後預設選項重算） */
    cycle(step = 1): void {
        const list = this.pending();
        if (this._busy || list.length < 2 || this._phase !== 'choose') return;
        const current = list.findIndex((p) => p.record.targetUid === this.targetUid);
        const base = current < 0 ? 0 : current;
        this._targetUid = list[(((base + step) % list.length) + list.length) % list.length].record.targetUid;
        this._speech = '';
        this._selected = this._defaultSelection();
    }

    private get _four(): boolean { return (this._deps.powFour ?? powFourFlagged)(); }

    /** 畫面第幾格代表哪個處置；slot 是節點沿用的原名 */
    private _actionOf(slot: PowDecision): PowDecision {
        return this._four ? POW_FOUR_OPTIONS[DISPOSAL_OPTIONS.indexOf(slot)] : slot;
    }

    /** 斬首確認窗的文字；選的不是斬首回 null */
    beheadConfirm(): { title: string; body: string; confirm: string; cancel: string } | null {
        const current = this._resolve();
        if (this._selected !== 'behead' || !current) return null;
        const info = this._deps.session.beheadPreview?.(current.record.targetUid);
        if (!info) return null;
        const lines = [this._t('prisonerDisposal.behead.forever', '{0}會死，不能反悔。', info.name), this._t('prisonerDisposal.behead.fame', '名聲 −{0}', info.fameLoss)];
        if (info.relationLoss > 0) lines.push(this._t('prisonerDisposal.behead.relation', '和{0}交情 −{1}', info.nationName ?? '', info.relationLoss));
        if (info.haters.length > 0) {
            const shown = info.haters.slice(0, POW_FOUR_TUNING.grudgeNamesShown).join('、');
            lines.push(info.haters.length > POW_FOUR_TUNING.grudgeNamesShown
                ? this._t('prisonerDisposal.behead.haters_more', '會和你結仇：{0}等 {1} 人', shown, info.haters.length)
                : this._t('prisonerDisposal.behead.haters', '會和你結仇：{0}', shown));
        }
        return {
            title: this._t('prisonerDisposal.behead.title', '斬了{0}？', info.name),
            body: lines.join('\n'),
            confirm: this._t('prisonerDisposal.behead.yes', '斬首'),
            cancel: this._t('prisonerDisposal.behead.no', '再想想'),
        };
    }

    /** 點選一個處置；不能選的（錢不夠、監獄滿、勸降已失敗）忽略。只改選擇，不執行。 */
    select(slot: PowDecision): boolean {
        const decision = this._actionOf(slot);
        if (this._busy || this._phase !== 'choose') return false;
        const current = this._resolve();
        if (!current || !this._optionState(current, decision).enabled) return false;
        this._selected = decision;
        return true;
    }

    /**
     * 按「確定」：執行目前選到的處置。沒選回 null、不動作。
     * 勸降失敗：留在選擇頁、選擇清空（不代選花錢那項），說「寧死不降」。
     * 其他失敗（錢不夠等）：留在選擇頁、保留選擇，說明原因。
     * 成功：進結果頁。
     */
    async confirm(): Promise<PowResolution | null> {
        if (this._busy || this._asking) return null;
        this._busy = true;
        try {
            return await this._confirm();
        } finally {
            this._busy = false;
        }
    }

    private async _confirm(): Promise<PowResolution | null> {
        const current = this._resolve();
        if (this._phase !== 'choose' || !current || !this._selected) return null;
        const decision = this._selected;
        if (!this._optionState(current, decision).enabled) return null;
        // 效果和扣款寫在同一筆
        const twin = this._deps.session.pendingTwinStatus?.(current.record.targetUid) ?? null;
        const resolution = await withSavesHeld(this._deps.session, async () => {
            const done = await this._deps.session.resolvePrisoner(current.record.targetUid, decision, { gold: this._deps.wallet.gold(), askEpiphany: !!this._deps.askEpiphany });
            if (done && done.goldSpent > 0) this._deps.wallet.spendGold(done.goldSpent);
            return done;
        });
        if (!resolution) {
            this._twinNotice(twin, current.record.targetUid);
            return null;
        }
        this._tutorUid = resolution.joined && await this._deps.askInstructor?.(resolution.record.targetUid, resolution.record.targetName) ? resolution.record.targetUid : null;
        const line = powResultLine(resolution);
        if (resolution.ok) {
            this._phase = 'result';
            this._result = { resolution, line };
            this._selected = null;
            this._speech = line;
        } else {
            this._speech = line;
            this._selected = resolution.reasons.includes('PERSUADE_FAILED') ? null : decision;
        }
        // 先出放走結果再問要不要學：這裡不等玩家回答，否則整頁停在原畫面像卡死
        this._asking = !!resolution.epiphanyOffer;
        this._epiphany = settleEpiphanyOffer(this._deps, resolution.epiphanyOffer)
            .then(() => undefined, (error) => { console.warn('[PrisonerDisposal] 頓悟結算失敗', error); })
            .then(() => { this._asking = false; });
        return resolution;
    }

    /** 結果頁按「處置下一位」：還有待處置回 true 並回到選擇頁；沒有了回 false（呼叫端關畫面回大廳） */
    next(): boolean {
        this._result = null;
        this._phase = 'choose';
        this._speech = '';
        this._targetUid = null;
        this._selected = this._defaultSelection();
        return this.hasPending();
    }

    /** 對女俘虜送禮（沿用舊流程；黃金由這裡從錢包扣） */
    async gift(): Promise<PrisonerGiftResult | null> {
        if (this._busy) return null;
        this._busy = true;
        try {
            return await this._gift();
        } finally {
            this._busy = false;
        }
    }

    private async _gift(): Promise<PrisonerGiftResult | null> {
        const current = this._resolve();
        if (!current || this._phase !== 'choose') return null;
        // 女俘虜照舊送禮（好感＋成功率）；其他人是四選一版的勸降禮
        if (this._four && (current.target as { gender?: string }).gender !== '女') return this._giftCaptive(current);
        const room = this._deps.session.seasonFriendshipRoom?.(current.record.targetUid) ?? PRISONER_GIFT_AFFECTION;
        if (room > 0 && room < PRISONER_GIFT_AFFECTION && this._partialAsked !== current.record.targetUid) {
            this._partialAsked = current.record.targetUid;
            this._speech = seasonPartialGiftLine(room);
            return null;
        }
        this._partialAsked = null;
        const twin = this._deps.session.pendingTwinStatus?.(current.record.targetUid) ?? null;
        const result = await withSavesHeld(this._deps.session, async () => {
            const done = await this._deps.session.giftPrisoner(current.record.targetUid, this._deps.wallet.gold());
            if (done?.ok) this._deps.wallet.spendGold(done.goldSpent);
            return done;
        });
        if (!result) {
            this._twinNotice(twin, current.record.targetUid);
            return null;
        }
        if (result.ok) {
            this._speech = prisonerGiftLine(current.record.targetName, result.affectionGained);
        } else {
            this._speech = result.reason === 'SEASON_FULL' ? seasonFullGiftLine() : result.reason === 'GOLD_SHORT' ? this._t('prisonerDisposal.blocked.gold', '黃金不足') : prisonerGiftFailLine(current.record.targetName);
        }
        return result;
    }

    private async _giftCaptive(current: PendingPrisoner): Promise<null> {
        const twin = this._deps.session.pendingTwinStatus?.(current.record.targetUid) ?? null;
        const done = await withSavesHeld(this._deps.session, async () => {
            const res = await this._deps.session.giftCaptive?.(current.record.targetUid, this._deps.wallet.gold());
            if (res?.ok) this._deps.wallet.spendGold(res.goldSpent);
            return res ?? null;
        });
        if (!done) this._twinNotice(twin, current.record.targetUid);
        if (done) {
            this._speech = done.ok ? this._t('prisonerDisposal.gift.done', '收下了。勸降成功率 {0}%', done.rate)
                : done.reason === 'GOLD_SHORT' ? this._t('prisonerDisposal.blocked.gold', '黃金不足')
                    : this._t('prisonerDisposal.gift.maxed', '再送也沒有用了');
        }
        // 不是送禮給女俘虜，畫面層不必道謝
        return null;
    }

    getView(): PrisonerDisposalView {
        const list = this.pending();
        const current = this._resolve();
        const prison = this._deps.session.prison;
        const military = this._deps.session.military;
        const slots = prisonCapacityOf(this._deps.session.territoryLevel ?? 1);
        const resultRecord = this._result?.resolution.record ?? null;
        const shown = current?.record ?? resultRecord;
        const position = current ? list.findIndex((p) => p.record.targetUid === current.record.targetUid) + 1 : 0;

        const texts: Record<string, string> = {
            dispTitle: this._t('prisonerDisposal.title', '戰後俘虜'),
            btnDispBackLabel: this._t('prisonerDisposal.back', '‹ 回大廳'),
            dispGold: this._t('prisonerDisposal.gold', '黃金 {0}', this._deps.wallet.gold()),
            dispTroops: this._t('prisonerDisposal.troops', '兵源 {0}', military.cityTroops),
            dispPager: list.length > 0 ? this._t('prisonerDisposal.pager', '第 {0} 位，共 {1} 位', Math.max(1, position), list.length) : '',
            dispPrison: this._t('prisonerDisposal.prison', '監獄 {0}／{1}', prison.prisoners.length, slots),
            dispEmptyHint: this._t('prisonerDisposal.empty', '目前沒有待處置的俘虜。'),
            dispName: shown?.targetName ?? '',
            dispMeta: '',
            dispSpeech: this._speech,
            btnDispGiftLabel: this._t('prisonerDisposal.gift', '送禮（{0} 金）', PRISONER_GIFT_GOLD),
            btnDispSecondaryLabel: '',
            btnDispPrimaryLabel: '',
            dispResultTitle: '',
            dispResultText: '',
        };
        const actives: Record<string, boolean> = {
            dispChoosePanel: false,
            dispResultPanel: false,
            dispEmptyHint: !current && !this._result,
            btnDispGift: false,
            btnDispSecondary: true,
        };
        const enabled: Record<string, boolean> = {
            btnDispBack: true,
            btnDispGift: false,
            btnDispSecondary: false,
            btnDispPrimary: false,
        };
        for (const d of DISPOSAL_OPTIONS) {
            texts[`opt${cap(d)}Title`] = '';
            texts[`opt${cap(d)}Sub`] = '';
            actives[`opt${cap(d)}Badge`] = false;
            actives[`opt${cap(d)}Sel`] = false;
            enabled[`btnOpt${cap(d)}`] = false;
        }

        if (this._phase === 'result' && this._result) {
            const res = this._result.resolution;
            actives.dispResultPanel = true;
            texts.dispResultTitle = this._resultTitle(res);
            texts.dispResultText = this._resultText(res);
            const more = this.hasPending();
            texts.btnDispPrimaryLabel = more ? this._t('prisonerDisposal.next_one', '處置下一位') : this._t('prisonerDisposal.done', '回大廳');
            enabled.btnDispPrimary = true;
            actives.btnDispSecondary = res.joined;
            enabled.btnDispSecondary = res.joined;
            texts.btnDispSecondaryLabel = this._t('prisonerDisposal.view', '看看{0}', res.record.targetName);
            return { targetUid: res.record.targetUid, phase: 'result', selected: null, texts, actives, enabled };
        }

        if (!current) {
            return { targetUid: null, phase: 'choose', selected: null, texts, actives, enabled };
        }

        const record = current.record;
        const target = current.target as { faction?: string; str?: number; lea?: number; gender?: string };
        texts.dispMeta = [target.faction ? rosterFactionDisplayName(target.faction) : '', typeof target.str === 'number' ? this._t('prisonerDisposal.str', '武力 {0}', toPower(target.str)) : '', typeof target.lea === 'number' ? this._t('prisonerDisposal.lea', '統率 {0}', toPower(target.lea)) : ''].filter(Boolean).join('  ');
        actives.dispChoosePanel = true;
        if (!this._speech) texts.dispSpeech = this._t('prisonerDisposal.ask', '這一仗抓到{0}。要怎麼處置？', record.targetName);

        const subs: Record<PowDecision, string> = {
            persuade: this._t('prisonerDisposal.sub.persuade', '成功 {0}%　失敗就不能再勸', record.options.persuadeRate),
            recruit: this._t('prisonerDisposal.sub.recruit', '黃金 {0}、城市兵源 {1}', record.options.recruitCost.gold, record.options.recruitCost.troops),
            imprison: this._t('prisonerDisposal.sub.imprison', '每季情報 {0}、資源 {1}', record.options.prisonYield.intel, record.options.prisonYield.resource),
            release: this._t('prisonerDisposal.sub.release', '名聲 +{0}', record.options.releaseFame),
            behead: POW_FOUR_TUNING.beheadGrudge
                ? this._t('prisonerDisposal.sub.behead', '名聲下降、親友結仇')
                : this._t('prisonerDisposal.sub.behead_nogrudge', '名聲與邦交下降'),
        };
        const titles: Record<PowDecision, string> = {
            persuade: this._t('prisonerDisposal.opt.persuade', '勸降'),
            recruit: this._t('prisonerDisposal.opt.recruit', '花錢招募'),
            imprison: this._t('prisonerDisposal.opt.imprison', '關進監獄'),
            release: this._t('prisonerDisposal.opt.release', '放走'),
            behead: this._t('prisonerDisposal.opt.behead', '斬首'),
        };
        const confirmLabels: Record<PowDecision, string> = {
            persuade: this._t('prisonerDisposal.go.persuade', '就勸降'),
            recruit: this._t('prisonerDisposal.go.recruit', '就花錢招募'),
            imprison: this._t('prisonerDisposal.go.imprison', '就關進監獄'),
            release: this._t('prisonerDisposal.go.release', '就放走'),
            behead: this._t('prisonerDisposal.go.behead', '就斬首'),
        };
        for (const slot of DISPOSAL_OPTIONS) {
            const action = this._actionOf(slot);
            const st = this._optionState(current, action);
            const d = slot;
            texts[`opt${cap(d)}Title`] = titles[action];
            texts[`opt${cap(d)}Sub`] = st.blockedKey ? this._blockedText(st.blockedKey) : subs[action];
            enabled[`btnOpt${cap(d)}`] = st.enabled;
            const on = this._selected === action;
            actives[`opt${cap(d)}Sel`] = on;
            actives[`opt${cap(d)}Badge`] = on;
        }
        texts.optPersuadeBadge = texts.optRecruitBadge = texts.optImprisonBadge = texts.optReleaseBadge = this._t('prisonerDisposal.badge', '選這個');
        texts.btnDispSecondaryLabel = this._t('prisonerDisposal.next', '下一位 ›');
        enabled.btnDispSecondary = list.length > 1;
        actives.btnDispSecondary = list.length > 1;
        texts.btnDispPrimaryLabel = this._selected ? confirmLabels[this._selected] : this._t('prisonerDisposal.pick_one', '先選一個');
        enabled.btnDispPrimary = this._selected !== null;
        // 只有女俘虜有禮可送；勸降失敗後翻臉，不能再送
        actives.btnDispGift = target.gender === '女';
        enabled.btnDispGift = actives.btnDispGift && record.decision === null && this._deps.wallet.gold() >= PRISONER_GIFT_GOLD;
        if (this._four && target.gender !== '女') {
            const price = POW_FOUR_TUNING.giftGold[record.rarity];
            texts.btnDispGiftLabel = this._t('prisonerDisposal.gift', '送禮（{0} 金）', price);
            actives.btnDispGift = record.decision === null;
            enabled.btnDispGift = actives.btnDispGift && this._deps.wallet.gold() >= price && rateAfterCaptiveGift(record.options.persuadeRate) > record.options.persuadeRate;
        }
        return { targetUid: record.targetUid, phase: 'choose', selected: this._selected, texts, actives, enabled };
    }

    // ── 內部 ──────────────────────────────────────────────

    private _defaultSelection(): PowDecision | null {
        const current = this._resolve();
        return current && this._optionState(current, 'persuade').enabled ? 'persuade' : null;
    }

    private _optionState(p: PendingPrisoner, decision: PowDecision): OptionState {
        const record = p.record;
        const prison = this._deps.session.prison;
        const military = this._deps.session.military;
        const slots = prisonCapacityOf(this._deps.session.territoryLevel ?? 1);
        const persuadeFailed = record.decision === 'persuade';
        const open = record.decision === null || persuadeFailed;
        if (decision === 'behead') {
            const block = this._deps.session.beheadPreview?.(record.targetUid)?.block;
            return block === null && open ? { enabled: true, blockedKey: null } : { enabled: false, blockedKey: block ?? null };
        }
        if (decision === 'persuade') {
            return persuadeFailed ? { enabled: false, blockedKey: 'persuade' } : { enabled: record.decision === null, blockedKey: null };
        }
        if (!open) return { enabled: false, blockedKey: null };
        if (decision === 'recruit') {
            if (this._deps.wallet.gold() < record.options.recruitCost.gold) return { enabled: false, blockedKey: 'gold' };
            if (military.cityTroops < record.options.recruitCost.troops) return { enabled: false, blockedKey: 'troops' };
        }
        if (decision === 'imprison' && prison.prisoners.length >= slots) return { enabled: false, blockedKey: 'full' };
        return { enabled: true, blockedKey: null };
    }

    private _blockedText(key: string): string {
        switch (key) {
            case 'ruler': case 'minor': case 'age_unknown': return this._t(`prisonerDisposal.blocked.${key}`, BEHEAD_BLOCK_TEXT[key as BeheadBlock]);
            case 'persuade': return this._t('prisonerDisposal.blocked.persuade', '不肯投降，不能再勸了');
            case 'gold': return this._t('prisonerDisposal.blocked.gold', '黃金不足');
            case 'troops': return this._t('prisonerDisposal.blocked.troops', '城市兵源不足');
            default: return this._t('prisonerDisposal.blocked.full', '監獄已滿');
        }
    }

    private _resultTitle(res: PowResolution): string {
        const name = res.record.targetName;
        if (res.joined) return this._t('prisonerDisposal.res.joined', '{0}加入了', name);
        if (res.imprisoned) return this._t('prisonerDisposal.res.imprisoned', '{0}關進監獄了', name);
        if (res.executed) return this._t('prisonerDisposal.res.beheaded', '{0}已斬首', name);
        return this._t('prisonerDisposal.res.released', '{0}走了', name);
    }

    private _resultText(res: PowResolution): string {
        if (res.joined && this._tutorUid === res.record.targetUid) return this._t('prisonerDisposal.res.tutor_sub', '改當教官，到學府教書，不上陣。');
        if (res.joined) return this._t('prisonerDisposal.res.joined_sub', '已經放進武將名冊，可以出征。');
        if (res.imprisoned) return this._t('prisonerDisposal.res.imprisoned_sub', '每季會帶來情報和資源。');
        if (res.executed) return [POW_FOUR_TUNING.beheadGrudge
            ? this._t('prisonerDisposal.res.beheaded_sub', '他的親友從此恨你。')
            : this._t('prisonerDisposal.res.beheaded_sub_nogrudge', '名聲與邦交下降了。'), ...((res as { gearLines?: string[] }).gearLines ?? [])].join('\n');
        return this._t('prisonerDisposal.res.released_sub', '名聲 +{0}。', res.fameGained);
    }

    /** 同 id 被註銷牢籍（session 回 null）時，給一句提示；只在真的已從清單移除時才講 */
    private _twinNotice(twin: 'alive' | 'dead' | null, uid: string): void {
        if (!twin || this.pending().some((p) => p.record.targetUid === uid)) return;
        this._speech = twin === 'alive'
            ? this._t('prisoner.twin.alive', '此人已在你的名冊中，不補償。')
            : this._t('prisoner.twin.dead', '此人已在你的名冊中，且已陣亡，不補償。');
    }

    private _t(key: string, fallback: string, ...args: (string | number)[]): string {
        const base = this._deps.translate ? this._deps.translate(key, fallback, ...args) : fallback;
        return base.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
    }

    private _resolve(): PendingPrisoner | null {
        const list = this.pending();
        if (list.length === 0) return null;
        const found = list.find((p) => p.record.targetUid === this._targetUid);
        if (found) return found;
        this._targetUid = list[0].record.targetUid;
        return list[0];
    }
}
