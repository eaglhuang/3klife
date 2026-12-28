// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.1 資格、§6.3 開蒙問道、§6.5 一男一女與缺人保底；PROG-2-11178
/**
 * KaimengFlowController — 開蒙禮彈窗（12 回合入學階段）的流程與 view-model（純邏輯，不依賴 cc）。
 *
 * 職責：
 *   - 玩家自行選定傳承師甲、傳承師乙、主傳承師側、問道方針；四項初始皆為空，未選齊不可確認（服務層不預設）。
 *   - 預覽走 previewKaimeng：守門結果、缺人延後、束脩、占用、方針效果；不寫存檔。
 *   - 確認才呼叫 performKaimeng 寫入 lineage 分區；已開蒙不可重複（服務層 ALREADY_DONE）。
 *
 * 所有節點 id（texts／actives／enabled 的 key）都等於 layouts/kaimeng-main.json 的節點 id，
 * tests/KaimengFlowController.test.ts 會逐一比對，避免版面與流程對不上。
 *
 * Unity 對照：MVP 裡的 Presenter。View（kaimeng-screen）只顯示，按鈕 onClick 只轉呼叫 Presenter。
 */
import {
    evaluateRosterGenderStatus,
    KAIMENG_RITUAL_CONFIG,
    type CompatSymbol,
    type KaimengPolicy,
    type KaimengRitualConfig,
    type RosterMentorEntry,
} from '../../core/systems/RitualCeremonyModel';
import {
    previewKaimeng,
    queryKaimengRecord,
    type KaimengMentorProfile,
    type KaimengPerformInput,
    type KaimengPreview,
} from '../../core/services/KaimengRiteService';
import { performKaimengWithFamilyArt } from '../../core/services/KaimengRiteWithArt';
import { noteEventCues } from '../../core/dialogue/GeneralLineService';
import {
    ACADEMY_OBSERVER_ID_PREFIX,
    KAIMENG_OBSERVER_ENABLED,
    isObserverId,
    observerSlotDue,
    syncDeferredClock,
} from '../../core/services/KaimengObserverClock';
import { normalizeLineageSlice, SHARED_BASE_SAVE_KEYS } from '../../core/shared-base/SharedBaseTypes';
import type { ISaveSlicePort } from '../../core/shared-base/SharedBasePorts';
import type { MentorHoldingsButtonBinding, MentorHoldingsHostLike } from './MentorHoldingsController';

/** 開蒙禮開放的回合（12 回合入學階段） */
export const KAIMENG_ROUND = 12;

/** 要開蒙的孩子（宿主組裝；本模組不讀遊戲狀態） */
export interface KaimengChildInfo {
    childId: string;
    /** 顯示用全名 */
    displayName: string;
    surname: string;
    givenName: string;
    age: number;
    year: number;
    round: number;
    isRebornBody?: boolean;
    compatSymbol: CompatSymbol;
}

export type KaimengSlot = 'A' | 'B';

/** 玩家的選擇；初始全為 null，程式不預設任何一項 */
export interface KaimengSelection {
    mentorAId: string | null;
    mentorBId: string | null;
    chosenSide: KaimengSlot | null;
    policy: KaimengPolicy | null;
}

export const EMPTY_KAIMENG_SELECTION: Readonly<KaimengSelection> = Object.freeze({
    mentorAId: null,
    mentorBId: null,
    chosenSide: null,
    policy: null,
});

export const KAIMENG_POLICY_ORDER: readonly KaimengPolicy[] = ['steady', 'risk', 'odd'];

/** 彈窗狀態：優先序 done > not-eligible > deferred > gate-blocked > pick > ready */
export type KaimengState = 'not-eligible' | 'done' | 'deferred' | 'gate-blocked' | 'pick' | 'ready';

export interface KaimengPopupView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface KaimengViewInput {
    child: Readonly<KaimengChildInfo>;
    candidates: readonly KaimengMentorProfile[];
    roster: readonly RosterMentorEntry[];
    saveSlice: ISaveSlicePort;
    selection: Readonly<KaimengSelection>;
    t: (key: string) => string;
    config?: KaimengRitualConfig;
}

export interface KaimengViewModel {
    state: KaimengState;
    canConfirm: boolean;
    preview: KaimengPreview | null;
    view: KaimengPopupView;
}

/** 守門拒絕原因 → i18n 鍵（ui.kaimeng.*） */
const REASON_KEY: Readonly<Record<string, string>> = {
    YEARLY_LIMIT_REACHED: 'ui.kaimeng.gate.yearly_limit',
    SAME_MENTOR: 'ui.kaimeng.gate.same_mentor',
    SAME_GENDER_PAIR: 'ui.kaimeng.gate.same_gender_pair',
    FRIENDSHIP_TOO_LOW: 'ui.kaimeng.gate.friendship_low',
    ALREADY_DONE: 'ui.kaimeng.fail.already_done',
    TOO_YOUNG: 'ui.kaimeng.fail.too_young',
    MENTOR_YEARLY_LIMIT: 'ui.kaimeng.fail.teach_limit',
    SAVE_FAILED: 'ui.kaimeng.fail.save_failed',
    OBSERVER_NOT_CHOOSABLE: 'ui.kaimeng.fail.observer_side',
    OBSERVER_NOT_NEEDED: 'ui.kaimeng.fail.observer_side',
};

/** 翻譯表還沒收這幾個新鍵時的繁中後備字（i18n.t 查不到會回傳鍵名） */
const OBSERVER_TEXT: Readonly<Record<string, string>> = {
    'ui.kaimeng.observer_name': '學府先生',
    'ui.kaimeng.observer_note': '學府先生代為觀禮，沒有夥伴加成',
    'ui.kaimeng.fail.observer_side': '學府先生只能代為觀禮，不能選為拜師的一方',
};

function observerText(t: (key: string) => string, key: string): string {
    const text = t(key);
    return text === key ? OBSERVER_TEXT[key] ?? text : text;
}

function fill(template: string, args: readonly (string | number)[]): string {
    return template.replace(/\{(\d+)\}/g, (match, index: string) => (Number(index) < args.length ? String(args[Number(index)]) : match));
}

/** 這位孩子現在該不該開蒙：到達 12 回合且尚未開蒙（一生一次） */
export function kaimengDue(child: { childId: string; round: number }, saveSlice: ISaveSlicePort): boolean {
    return child.round >= KAIMENG_ROUND && queryKaimengRecord(saveSlice, child.childId) === undefined;
}

/** 依玩家選擇取出傳承師甲乙；任一未選或找不到就回傳 null。 */
export function resolveKaimengPair(
    candidates: readonly KaimengMentorProfile[],
    selection: Readonly<KaimengSelection>,
): { mentorA: KaimengMentorProfile; mentorB: KaimengMentorProfile } | null {
    if (!selection.mentorAId || !selection.mentorBId) return null;
    const mentorA = candidates.find((c) => c.id === selection.mentorAId);
    const mentorB = candidates.find((c) => c.id === selection.mentorBId);
    return mentorA && mentorB ? { mentorA, mentorB } : null;
}

/**
 * 依序切換候選：null（未選）→ 候選 1 → 候選 2 → … → null。
 * exclude 為另一位已選的傳承師，不列入循環，避免同一人兩格。
 */
export function nextKaimengMentorId(
    candidates: readonly KaimengMentorProfile[],
    current: string | null,
    delta: 1 | -1,
    exclude: string | null,
): string | null {
    const ring: (string | null)[] = [null, ...candidates.map((c) => c.id).filter((id) => id !== exclude)];
    const index = ring.indexOf(current);
    const start = index < 0 ? 0 : index;
    return ring[(start + delta + ring.length) % ring.length] ?? null;
}

/**
 * 學府先生觀禮補位：缺人延後滿一季、且只缺一種性別時，提供一位該性別的學府先生候選。
 * 他不給加成、不計次數、不占用；友誼以門檻值通過（免友誼門檻）。
 */
export function observerCandidateFor(input: Readonly<Pick<KaimengViewInput, 'child' | 'roster' | 'saveSlice' | 't' | 'config'>>): KaimengMentorProfile | null {
    if (!KAIMENG_OBSERVER_ENABLED) return null;
    const missing = evaluateRosterGenderStatus(input.roster).missingGenders;
    if (missing.length !== 1) return null;
    if (queryKaimengRecord(input.saveSlice, input.child.childId)) return null;
    const map = normalizeLineageSlice(input.saveSlice.read(SHARED_BASE_SAVE_KEYS.lineage)).kaimengDeferredSince;
    if (!observerSlotDue(map, input.child.childId, input.child.round)) return null;
    const config = input.config ?? KAIMENG_RITUAL_CONFIG;
    const gender = missing[0];
    return {
        id: ACADEMY_OBSERVER_ID_PREFIX + gender,
        name: observerText(input.t, 'ui.kaimeng.observer_name'),
        shimenId: '',
        shimenName: '',
        gender,
        friendLv: config.minFriendLv,
    };
}

/** 純 view-model：依資料與選擇算出狀態、預覽與版面文字（不寫存檔）。 */
export function kaimengViewModel(input: Readonly<KaimengViewInput>): KaimengViewModel {
    const { child, roster, saveSlice, selection, t } = input;
    const observer = observerCandidateFor(input);
    const candidates = observer ? [...input.candidates, observer] : input.candidates;
    const config = input.config ?? KAIMENG_RITUAL_CONFIG;
    const pair = resolveKaimengPair(candidates, selection);
    const missingGenders = evaluateRosterGenderStatus(roster).missingGenders;
    const genderName = (g: 'male' | 'female') => t(g === 'male' ? 'ui.kaimeng.gender_male' : 'ui.kaimeng.gender_female');

    let state: KaimengState;
    let preview: KaimengPreview | null = null;
    if (queryKaimengRecord(saveSlice, child.childId)) {
        state = 'done';
    } else if (child.round < KAIMENG_ROUND) {
        state = 'not-eligible';
    } else if (missingGenders.length > 0 && !observer) {
        state = 'deferred';
    } else if (pair) {
        preview = previewKaimeng(
            {
                childId: child.childId,
                year: child.year,
                mentorA: pair.mentorA,
                mentorB: pair.mentorB,
                roster,
                childAge: child.age,
                isRebornBody: child.isRebornBody,
            },
            saveSlice,
            config,
        );
        if (!preview.gate.ok) state = 'gate-blocked';
        else if (!selection.chosenSide || !selection.policy) state = 'pick';
        else state = 'ready';
    } else {
        state = 'pick';
    }

    let note = '';
    if (state === 'done') note = t('ui.kaimeng.state_done');
    else if (state === 'not-eligible') note = t('ui.kaimeng.state_not_eligible');
    else if (state === 'deferred') note = fill(t('ui.kaimeng.state_deferred'), [missingGenders.map(genderName).join(t('ui.kaimeng.gender_sep'))]);
    else if (state === 'gate-blocked' && preview && !preview.gate.ok) note = t(REASON_KEY[preview.gate.reason] ?? 'ui.kaimeng.fail.save_failed');
    else if (state === 'pick') note = t('ui.kaimeng.hint_pick');
    else if (state === 'ready') note = t('ui.kaimeng.state_ready');

    const interactive = state !== 'done' && state !== 'not-eligible';
    const mark = (on: boolean) => (on ? t('ui.kaimeng.selected_mark') : '');
    const mentorLabel = (slot: KaimengSlot, profile: KaimengMentorProfile | undefined) => {
        const name = profile ? profile.name + (profile.shimenName ? `（${profile.shimenName}）` : '') : t('ui.kaimeng.mentor_none');
        return fill(t('ui.kaimeng.mentor_slot'), [t(slot === 'A' ? 'ui.kaimeng.slot_a' : 'ui.kaimeng.slot_b'), name]);
    };
    const sideLabel = (slot: KaimengSlot) =>
        mark(selection.chosenSide === slot) + fill(t('ui.kaimeng.side'), [t(slot === 'A' ? 'ui.kaimeng.slot_a' : 'ui.kaimeng.slot_b')]);
    const policyLabel = (policy: KaimengPolicy) => mark(selection.policy === policy) + t('ui.kaimeng.policy.' + policy);

    const previewLines: string[] = [];
    if (pair && (isObserverId(pair.mentorA.id) || isObserverId(pair.mentorB.id))) {
        previewLines.push(observerText(t, 'ui.kaimeng.observer_note'));
    }
    if (!pair) {
        previewLines.push(t('ui.kaimeng.preview_empty'));
    } else if (preview) {
        const freeCount = (preview.feeFree.A ? 1 : 0) + (preview.feeFree.B ? 1 : 0);
        previewLines.push(fill(t('ui.kaimeng.preview_fee'), [preview.feeSilverDue, freeCount]));
        previewLines.push(fill(t('ui.kaimeng.preview_occupy'), [preview.mentorsToOccupy.length, preview.occupySeasons]));
    }
    if (selection.policy) {
        const fx = config.policies[selection.policy];
        previewLines.push(fill(t('ui.kaimeng.policy_effect'), [fx.starDropChanceMul, fx.jumpStarChanceMul, fx.rareAwakenMul, fx.focusMul, fx.pityPenaltyIfNoHit]));
    } else {
        previewLines.push(t('ui.kaimeng.policy_unset'));
    }

    const texts: Record<string, string> = {
        kaimengTitle: t('ui.kaimeng.title'),
        kaimengChildLine: fill(t('ui.kaimeng.child_line'), [child.displayName, child.age]),
        kaimengMentorALabel: mentorLabel('A', pair?.mentorA ?? candidates.find((c) => c.id === selection.mentorAId)),
        kaimengMentorBLabel: mentorLabel('B', pair?.mentorB ?? candidates.find((c) => c.id === selection.mentorBId)),
        kaimengSideALabel: sideLabel('A'),
        kaimengSideBLabel: sideLabel('B'),
        kaimengPolicySteadyLabel: policyLabel('steady'),
        kaimengPolicyRiskLabel: policyLabel('risk'),
        kaimengPolicyOddLabel: policyLabel('odd'),
        kaimengPreviewBody: previewLines.join('\n'),
        kaimengNote: note,
        kaimengConfirmLabel: t('ui.kaimeng.confirm'),
        kaimengCloseLabel: t('ui.kaimeng.close'),
    };
    const pairReady = pair !== null;
    const enabled: Record<string, boolean> = {
        btnKaimengMentorA: interactive,
        btnKaimengMentorB: interactive,
        btnKaimengSideA: interactive && pairReady,
        btnKaimengSideB: interactive && pairReady,
        btnKaimengPolicySteady: interactive,
        btnKaimengPolicyRisk: interactive,
        btnKaimengPolicyOdd: interactive,
        btnKaimengConfirm: state === 'ready',
        btnKaimengClose: true,
    };
    const actives: Record<string, boolean> = { kaimengPreviewBody: true, kaimengNote: note !== '' };
    return { state, canConfirm: state === 'ready', preview, view: { texts, actives, enabled } };
}

export interface KaimengPopupDeps<H extends MentorHoldingsHostLike> {
    mountHost(bindings: MentorHoldingsButtonBinding[]): Promise<H>;
    apply(host: H, view: KaimengPopupView): void;
    t(key: string): string;
    /** 目前要開蒙的孩子（宿主決定，例如培育畫面選中的子嗣）；null 表示沒有可開蒙對象 */
    child(): KaimengChildInfo | null;
    /** 可選的傳承師（宿主由名冊組裝，已排除不可用者） */
    candidates(): readonly KaimengMentorProfile[];
    /** 名冊可用狀態（缺人判定用） */
    roster(): readonly RosterMentorEntry[];
    saveSlice: ISaveSlicePort;
    /** 束脩：目前銀兩與扣款（扣款走共通 API；餘額不足回 false 且不扣） */
    silver(): number;
    payFee(amount: number): Promise<boolean>;
    /** 寫入紀錄失敗時退還已扣的束脩；回 false 代表退款也失敗（宿主需記錄） */
    refundFee(amount: number): Promise<boolean>;
    /** 開蒙成功後存檔；失敗只回報，不中斷流程 */
    persist(): Promise<unknown>;
    holdActionSaves?(): () => Promise<void>;
    toast(message: string): void;
    /** 開蒙成功後通知宿主（例如刷新培育畫面） */
    onPerformed?(childId: string): void;
}

/** 開蒙禮彈窗：宿主在培育介面按下「開蒙禮」時 open()，玩家選完後 confirm()。 */
export class KaimengPopupController<H extends MentorHoldingsHostLike> {
    private _host: H | null = null;
    private _child: KaimengChildInfo | null = null;
    private _selection: KaimengSelection = { ...EMPTY_KAIMENG_SELECTION };
    private _busy = false;

    constructor(private readonly _deps: KaimengPopupDeps<H>) {}

    public async mount(): Promise<void> {
        this._host = await this._deps.mountHost([
            { buttonId: 'btnKaimengMentorA', handler: () => { this.cycleMentor('A', 1); } },
            { buttonId: 'btnKaimengMentorB', handler: () => { this.cycleMentor('B', 1); } },
            { buttonId: 'btnKaimengSideA', handler: () => { this.chooseSide('A'); } },
            { buttonId: 'btnKaimengSideB', handler: () => { this.chooseSide('B'); } },
            { buttonId: 'btnKaimengPolicySteady', handler: () => { this.choosePolicy('steady'); } },
            { buttonId: 'btnKaimengPolicyRisk', handler: () => { this.choosePolicy('risk'); } },
            { buttonId: 'btnKaimengPolicyOdd', handler: () => { this.choosePolicy('odd'); } },
            { buttonId: 'btnKaimengConfirm', handler: () => { void this.confirm(); } },
            { buttonId: 'btnKaimengClose', handler: () => { this.close(); } },
        ]);
        if (this._host) this._host.node.active = false;
    }

    public get host(): H | null {
        return this._host;
    }

    public get selection(): Readonly<KaimengSelection> {
        return this._selection;
    }

    /** 開窗：每次開窗都從空白選擇開始，不保留上次選的傳承師或方針。沒有對象時不開。 */
    public open(): boolean {
        if (!this._host) return false;
        this._child = this._deps.child();
        this._selection = { ...EMPTY_KAIMENG_SELECTION };
        if (!this._child) {
            this._host.node.active = false;
            return false;
        }
        this._syncDeferralClock(this._child);
        this._refresh();
        return true;
    }

    public close(): void {
        if (this._host) this._host.node.active = false;
    }

    public cycleMentor(slot: KaimengSlot, delta: 1 | -1): void {
        if (!this._canEdit()) return;
        const sel = this._selection;
        if (slot === 'A') {
            sel.mentorAId = nextKaimengMentorId(this._candidatesNow(), sel.mentorAId, delta, sel.mentorBId);
        } else {
            sel.mentorBId = nextKaimengMentorId(this._candidatesNow(), sel.mentorBId, delta, sel.mentorAId);
        }
        this._refresh();
    }

    public chooseSide(slot: KaimengSlot): void {
        if (!this._canEdit()) return;
        this._selection.chosenSide = slot;
        this._refresh();
    }

    public choosePolicy(policy: KaimengPolicy): void {
        if (!this._canEdit()) return;
        this._selection.policy = policy;
        this._refresh();
    }

    /** 確認開蒙：只有 view-model 判定 ready 才會寫入；失敗以提示說明原因。 */
    public async confirm(): Promise<void> {
        if (this._busy || !this._host?.node.active) return;
        const vm = this._viewModel();
        const child = this._child;
        if (!vm || !child || !vm.canConfirm) return;
        const pair = resolveKaimengPair(this._candidatesNow(), this._selection);
        const { chosenSide, policy } = this._selection;
        if (!pair || !chosenSide || !policy) return;
        // 學府先生只補位、不能當「選擇的那位」：先擋下，不扣款
        const observerSide: KaimengSlot | undefined = isObserverId(pair.mentorA.id) ? 'A' : isObserverId(pair.mentorB.id) ? 'B' : undefined;
        if (observerSide && chosenSide === observerSide) {
            this._deps.toast(observerText(this._deps.t, 'ui.kaimeng.fail.observer_side'));
            return;
        }

        const fee = vm.preview?.feeSilverDue ?? 0;
        if (fee > this._deps.silver()) {
            this._deps.toast(this._deps.t('ui.kaimeng.fail.silver_low'));
            return;
        }

        this._busy = true;
        try {
            const input: KaimengPerformInput = {
                childId: child.childId,
                year: child.year,
                mentorA: pair.mentorA,
                mentorB: pair.mentorB,
                roster: this._deps.roster(),
                childAge: child.age,
                isRebornBody: child.isRebornBody,
                childSurname: child.surname,
                childGivenName: child.givenName,
                chosenSide,
                policy,
                compatSymbol: child.compatSymbol,
                observerSide,
            };
            // 扣款到寫紀錄中間有等待：整段壓住存檔，放行後才照舊確認存檔、報成功
            const release = this._deps.holdActionSaves?.();
            try {
                // 先扣款、後寫紀錄：權威端拒絕扣款時不寫入；寫入失敗則退款
                const fee = vm.preview?.feeSilverDue ?? 0;
                if (fee > 0 && !(await this._deps.payFee(fee))) {
                    this._deps.toast(this._deps.t('ui.kaimeng.fail.silver_low'));
                    this._refresh();
                    return;
                }
                const result = performKaimengWithFamilyArt(input, this._deps.saveSlice);
                if (!result.ok) {
                    if (fee > 0) await this._deps.refundFee(fee);
                    const message = result.reason === 'ROSTER_GENDER_MISSING'
                        ? fill(this._deps.t('ui.kaimeng.state_deferred'), [(result.missingGenders ?? []).map((g) => this._deps.t(g === 'male' ? 'ui.kaimeng.gender_male' : 'ui.kaimeng.gender_female')).join(this._deps.t('ui.kaimeng.gender_sep'))])
                        : observerText(this._deps.t, REASON_KEY[result.reason] ?? 'ui.kaimeng.fail.save_failed');
                    this._deps.toast(message);
                    this._refresh();
                    return;
                }
            } finally {
                await release?.();
            }
            await this._deps.persist();
            this._deps.toast(fill(this._deps.t('ui.kaimeng.toast_done'), [child.displayName]));
            // 收徒：孩子拜入的那位師父開口（?eventLines=1）
            noteEventCues(() => [{ kind: 'apprentice', speakers: [(chosenSide === 'A' ? input.mentorA : input.mentorB).id] }]);
            this._deps.onPerformed?.(child.childId);
            this.close();
        } finally {
            this._busy = false;
        }
    }

    private _canEdit(): boolean {
        const state = this._viewModel()?.state;
        return !!this._host?.node.active && state !== undefined && state !== 'done' && state !== 'not-eligible';
    }

    /** 目前可選的人：名冊候選，缺人滿一季時加上學府先生 */
    private _candidatesNow(): readonly KaimengMentorProfile[] {
        const base = this._deps.candidates();
        if (!this._child) return base;
        const observer = observerCandidateFor({
            child: this._child,
            roster: this._deps.roster(),
            saveSlice: this._deps.saveSlice,
            t: this._deps.t,
        });
        return observer ? [...base, observer] : base;
    }

    /**
     * 開窗時只同步延後起算時間（不寫開蒙紀錄、不扣款）。
     * 已有起點不重設；補到人就清除；舊存檔沒有欄位時從當回合開始計。
     */
    private _syncDeferralClock(child: KaimengChildInfo): void {
        if (!KAIMENG_OBSERVER_ENABLED) return;
        if (queryKaimengRecord(this._deps.saveSlice, child.childId) || child.round < KAIMENG_ROUND) return;
        const slice = normalizeLineageSlice(this._deps.saveSlice.read(SHARED_BASE_SAVE_KEYS.lineage));
        const deferred = evaluateRosterGenderStatus(this._deps.roster()).missingGenders.length > 0;
        const before = slice.kaimengDeferredSince ?? {};
        const after = syncDeferredClock(before, child.childId, deferred, child.round);
        if (JSON.stringify(before) === JSON.stringify(after)) return;
        this._deps.saveSlice.write(SHARED_BASE_SAVE_KEYS.lineage, { ...slice, kaimengDeferredSince: after });
    }

    private _viewModel(): KaimengViewModel | null {
        if (!this._child) return null;
        return kaimengViewModel({
            child: this._child,
            candidates: this._deps.candidates(),
            roster: this._deps.roster(),
            saveSlice: this._deps.saveSlice,
            selection: this._selection,
            t: this._deps.t,
        });
    }

    private _refresh(): void {
        const host = this._host;
        const vm = this._viewModel();
        if (!host || !vm) return;
        this._deps.apply(host, vm.view);
        host.node.active = true;
    }
}
