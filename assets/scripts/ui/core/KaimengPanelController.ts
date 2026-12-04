// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.1 資格、§6.2 到齡提醒與代安排、§6.3 開蒙問道與四拍開獎；PROG-2-10661（卡 B 畫面）
/**
 * KaimengPanelController — 到齡開蒙提醒與手動開蒙面板的流程（純邏輯，不依賴 cc）。
 *
 * - 到齡不自動開蒙：提醒列出所有到齡且未開蒙的子嗣；玩家可逐一「當場進入開蒙」，或「由引導官帶隊代辦」。
 * - 代辦只負責替玩家預挑一男一女與方針，仍需玩家按「開始開蒙」才會執行。
 * - 統一資格與扣束脩走 KaimengRiteService（previewKaimeng／performKaimeng），畫面不自行判定。
 * - 畫面只讀 view（texts／actives／enabled）；按鈕與文字 id 對應 ui-spec/layouts/kaimeng-reminder-main.json 與 kaimeng-panel-main.json。
 * - 玩家可見文字不含「血統」「AI」「系統」；引導官名字經 guideOfficerName() 取得。
 */
import {
    performKaimeng,
    previewKaimeng,
    type KaimengMentorProfile,
    type KaimengPairInput,
    type KaimengPerformResult,
    type KaimengSilverLedger,
} from '../../core/services/KaimengRiteService';
import type { ISaveSlicePort } from '../../core/shared-base/SharedBasePorts';
import { type CompatSymbol, type KaimengPolicy, type RosterMentorEntry } from '../../core/systems/RitualCeremonyModel';
import { guideOfficerName, kaimengDueChildren, type KaimengDueCandidate } from '../../core/systems/KaimengDueReminder';

export type KaimengScreen = 'reminder' | 'panel';

/** 畫面視圖：與 applyFlowView 相容（texts／actives／enabled）。 */
export interface KaimengView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface KaimengChildProfile {
    childId: string;
    surname: string;
    givenName: string;
    age: number;
    year: number;
    isRebornBody: boolean;
}

export interface KaimengPanelDeps {
    /** 全部子嗣（含未到齡），由呼叫端組裝 */
    children(): readonly KaimengDueCandidate[];
    /** 是否已開蒙（存檔 lineage 分區或培育 ritesDone 任一有紀錄） */
    isDone(childId: string): boolean;
    child(childId: string): KaimengChildProfile | null;
    /** 可選傳承師（依性別分組前的完整清單）與名冊可用狀態 */
    mentors(childId: string): { profiles: KaimengMentorProfile[]; roster: RosterMentorEntry[] };
    /** 相性符號；相性表未接線時回 null，開蒙按鈕不可用 */
    compatOf(male: KaimengMentorProfile, female: KaimengMentorProfile): CompatSymbol | null;
    saveSlice: ISaveSlicePort;
    ledger: KaimengSilverLedger;
    /** 開蒙成功後呼叫 NurtureService.recordKaimengDone */
    markDone(childId: string): void;
    show(screen: KaimengScreen, view: KaimengView): void;
    hide(): void;
    toast(message: string): void;
    /** i18n 取字（{0} 為參數）；引導官名字以參數傳入，來自 guide-officer.json */
    text(key: string, ...args: string[]): string;
}

/** 到齡提醒「由引導官帶隊代辦」按鈕的 i18n 鍵（assets/resources/i18n/*.json） */
export const KAIMENG_REMIND_DELEGATE_KEY = 'ui.kaimeng.remind.delegate';

export const KAIMENG_POLICY_ORDER: readonly KaimengPolicy[] = ['steady', 'risk', 'odd'];

const POLICY_LABEL: Readonly<Record<KaimengPolicy, string>> = { steady: '求穩', risk: '求險', odd: '求奇' };
const POLICY_HINT: Readonly<Record<KaimengPolicy, string>> = {
    steady: '穩紮穩打，保住師父原本火候，不致走樣。',
    risk: '險中求勝，有機會領悟更高境界；但若不成，會少學一門本事。',
    odd: '專攻一位師父的看家絕活，其餘順其自然。',
};

const REASON_TEXT: Readonly<Record<string, string>> = {
    ALREADY_DONE: '這位孩子已經開過蒙，一生只能一次。',
    ROSTER_GENDER_MISSING: '名冊缺少一方性別，這一格暫時延後。',
    MENTOR_YEARLY_LIMIT: '這位傳承師今年已教滿次數。',
    YEARLY_LIMIT_REACHED: '今年開蒙次數已滿。',
    SAME_MENTOR: '兩位不能是同一人。',
    SAME_GENDER_PAIR: '兩位傳承師必須一男一女。',
    FRIENDSHIP_TOO_LOW: '友誼還不夠，未達門檻。',
    SILVER_LOW: '銀兩不足，無法支付束脩。',
    TOO_YOUNG: '年紀還不到，無法開蒙。',
    SAVE_FAILED: '存檔失敗，束脩已退還。',
};

export function kaimengReasonText(reason: string): string {
    return REASON_TEXT[reason] ?? '目前無法開蒙。';
}

const REMIND_SLOTS = 4;
const MENTOR_SLOTS = 3;

type Step = 'reminder' | 'panel' | 'beats' | 'closed';

export class KaimengPanelController {
    private _step: Step = 'closed';
    private _childId: string | null = null;
    private _male: number | null = null;
    private _female: number | null = null;
    private _joinSide: 'male' | 'female' = 'male';
    private _policy: KaimengPolicy = 'steady';
    private _suggested = false;
    private _status = '';
    private _beats: string[] = [];
    private _beatIdx = 0;

    constructor(private readonly _deps: KaimengPanelDeps) {}

    public get step(): Step {
        return this._step;
    }

    /** 到齡提醒：沒有到齡子嗣時不開窗。 */
    public openReminder(): boolean {
        if (this.dueList().length === 0) {
            this._step = 'closed';
            this._deps.hide();
            return false;
        }
        this._step = 'reminder';
        this._render();
        return true;
    }

    /** 當場進入某位子嗣的開蒙面板。 */
    public startChild(childId: string): void {
        if (!this.dueList().some((c) => c.childId === childId)) {
            this._deps.toast('這位孩子目前不需要開蒙。');
            return;
        }
        this._childId = childId;
        this._male = null;
        this._female = null;
        this._joinSide = 'male';
        this._policy = 'steady';
        this._suggested = false;
        this._status = '';
        this._step = 'panel';
        this._render();
    }

    public pickMentor(gender: 'male' | 'female', index: number): void {
        if (this._step !== 'panel') return;
        const list = this.mentorList(gender);
        if (index < 0 || index >= list.length) return;
        if (gender === 'male') this._male = index;
        else this._female = index;
        this._suggested = false;
        this._status = '';
        this._render();
    }

    public pickJoin(side: 'male' | 'female'): void {
        if (this._step !== 'panel') return;
        this._joinSide = side;
        this._render();
    }

    public pickPolicy(policy: KaimengPolicy): void {
        if (this._step !== 'panel') return;
        this._policy = policy;
        this._render();
    }

    /** 由引導官帶隊代辦：預挑各性別友誼最高的一位，方針維持求穩；仍需玩家按「開始開蒙」。 */
    public delegate(): void {
        if (this._step !== 'panel' || !this._childId) return;
        const males = this.mentorList('male');
        const females = this.mentorList('female');
        if (males.length === 0 || females.length === 0) {
            this._status = '沒有可以代辦的一男一女傳承師。';
            this._render();
            return;
        }
        this._male = this.bestIndex(males);
        this._female = this.bestIndex(females);
        this._policy = 'steady';
        this._suggested = true;
        this._status = `${guideOfficerName()}已幫忙挑好兩位，確認後再按開始。`;
        this._render();
    }

    /** 開始開蒙：統一資格與銀兩檢查 → 扣束脩寫存檔 → 四拍開獎。 */
    public start(): void {
        if (this._step !== 'panel' || !this._childId) return;
        const child = this._deps.child(this._childId);
        const pair = this.currentPair();
        if (!child || !pair) {
            this._status = '請先選一男一女兩位傳承師。';
            this._render();
            return;
        }
        const preview = previewKaimeng(pair, this._deps.saveSlice, this._deps.ledger);
        if (!preview.eligibility.ok) {
            this._status = kaimengReasonText(preview.eligibility.reason);
            this._render();
            return;
        }
        if (!preview.silverEnough) {
            this._status = kaimengReasonText('SILVER_LOW');
            this._render();
            return;
        }
        const compat = this._deps.compatOf(pair.mentorA, pair.mentorB);
        if (!compat) {
            this._status = '相性尚未算出，暫時不能開蒙。';
            this._render();
            return;
        }
        const result: KaimengPerformResult = performKaimeng(
            {
                ...pair,
                childSurname: child.surname,
                childGivenName: child.givenName,
                chosenSide: this._joinSide === 'male' ? 'A' : 'B',
                policy: this._policy,
                compatSymbol: compat,
            },
            this._deps.saveSlice,
            this._deps.ledger,
        );
        if (!result.ok) {
            this._status = kaimengReasonText(result.reason);
            this._render();
            return;
        }
        this._deps.markDone(this._childId);
        const chosen = this._joinSide === 'male' ? pair.mentorA : pair.mentorB;
        this._beats = [
            `兩位傳承師登場：${pair.mentorA.name}與${pair.mentorB.name}，相性 ${compat}。`,
            `因子一個一個翻開，金邊跳星。方針：${POLICY_LABEL[this._policy]}。`,
            '潛力上限與稀有覺醒揭曉。',
            `${chosen.name}贈言，${chosen.shimenName ? `拜入${chosen.shimenName}` : '暫不入師門'}。命紋初段甦醒，靈獸名稱揭曉。`,
        ];
        this._beatIdx = 0;
        this._step = 'beats';
        this._render();
    }

    public nextBeat(): void {
        if (this._step !== 'beats') return;
        if (this._beatIdx < this._beats.length - 1) {
            this._beatIdx += 1;
            this._render();
            return;
        }
        this._finishRite();
    }

    /** 回到提醒（或在無到齡子嗣時關窗）。 */
    public back(): void {
        if (this._step === 'panel') {
            this.openReminder();
        }
    }

    public close(): void {
        this._step = 'closed';
        this._childId = null;
        this._deps.hide();
    }

    /** 目前畫面需要的視圖（測試與宿主可讀）。 */
    public view(): KaimengView | null {
        if (this._step === 'closed') return null;
        if (this._step === 'reminder') return this._reminderView();
        return this._panelView();
    }

    /** 到齡且未開蒙的子嗣。 */
    public dueList(): KaimengDueCandidate[] {
        return kaimengDueChildren(this._deps.children(), (id) => this._deps.isDone(id));
    }

    private _finishRite(): void {
        const remaining = this.dueList();
        this._childId = null;
        if (remaining.length > 0) {
            this._step = 'reminder';
            this._render();
            return;
        }
        this._step = 'closed';
        this._deps.hide();
        this._deps.toast('開蒙禮已完成。');
    }

    private mentorList(gender: 'male' | 'female'): KaimengMentorProfile[] {
        if (!this._childId) return [];
        const { profiles, roster } = this._deps.mentors(this._childId);
        const available = new Set(roster.filter((r) => r.available).map((r) => r.id));
        return profiles
            .filter((p) => p.gender === gender && available.has(p.id))
            .slice(0, MENTOR_SLOTS);
    }

    private bestIndex(list: KaimengMentorProfile[]): number {
        let best = 0;
        for (let i = 1; i < list.length; i += 1) {
            if (list[i].friendLv > list[best].friendLv) best = i;
        }
        return best;
    }

    private currentPair(): KaimengPairInput | null {
        if (!this._childId || this._male === null || this._female === null) return null;
        const child = this._deps.child(this._childId);
        if (!child) return null;
        const males = this.mentorList('male');
        const females = this.mentorList('female');
        const mentorA = males[this._male];
        const mentorB = females[this._female];
        if (!mentorA || !mentorB) return null;
        const { roster } = this._deps.mentors(this._childId);
        return {
            childId: child.childId,
            year: child.year,
            mentorA,
            mentorB,
            roster,
            isRebornBody: child.isRebornBody,
            childAge: child.age,
        };
    }

    private _render(): void {
        if (this._step === 'reminder') {
            this._deps.show('reminder', this._reminderView());
        } else if (this._step === 'panel' || this._step === 'beats') {
            this._deps.show('panel', this._panelView());
        }
    }

    private _reminderView(): KaimengView {
        const due = this.dueList();
        const guide = guideOfficerName();
        const texts: Record<string, string> = {
            reminderTitle: '到齡開蒙提醒',
            reminderBody: due.length > 0 ? '以下孩子已到開蒙年紀，還沒有舉行開蒙禮。' : '目前沒有需要開蒙的孩子。',
            reminderMore: due.length > REMIND_SLOTS ? `另有 ${due.length - REMIND_SLOTS} 位，處理完再回來。` : '',
            remindDelegateLabel: this._deps.text(KAIMENG_REMIND_DELEGATE_KEY, guide),
            remindCloseLabel: '稍後再說',
        };
        const actives: Record<string, boolean> = {
            btnRemindDelegate: due.length > 0,
            reminderMore: due.length > REMIND_SLOTS,
        };
        const enabled: Record<string, boolean> = { btnRemindDelegate: due.length > 0 };
        for (let i = 0; i < REMIND_SLOTS; i += 1) {
            const c = due[i];
            texts[`remindLabel${i}`] = c ? (c.isRebornBody ? `${c.name}（再育體）` : `${c.name}（${c.age}歲）`) : '';
            actives[`btnRemind${i}`] = Boolean(c);
            enabled[`btnRemind${i}`] = Boolean(c);
        }
        return { texts, actives, enabled };
    }

    private _panelView(): KaimengView {
        const child = this._childId ? this._deps.child(this._childId) : null;
        const guide = guideOfficerName();
        const beatMode = this._step === 'beats';
        const males = this.mentorList('male');
        const females = this.mentorList('female');
        const pair = this.currentPair();
        const preview = pair ? previewKaimeng(pair, this._deps.saveSlice, this._deps.ledger) : null;
        const compat = pair ? this._deps.compatOf(pair.mentorA, pair.mentorB) : null;

        const texts: Record<string, string> = {
            kaimengPanelTitle: '開蒙禮',
            kaimengChildLabel: child ? `${child.surname}${child.givenName}` : '',
            kaimengGuideLabel: this._suggested ? `${guide}幫忙挑的` : `${guide}會在一旁幫忙`,
            kaimengMaleHeader: '男傳承師',
            kaimengFemaleHeader: '女傳承師',
            kaimengCompatLabel: pair ? (compat ? `相性 ${compat}` : '相性尚未算出') : '請先選一男一女',
            kaimengFeeLabel: preview ? `束脩 ${preview.feeSilverDue} 銀兩` : '',
            joinMaleLabel: '拜入男傳承師門下',
            joinFemaleLabel: '拜入女傳承師門下',
            policySteadyLabel: POLICY_LABEL.steady,
            policyRiskLabel: POLICY_LABEL.risk,
            policyOddLabel: POLICY_LABEL.odd,
            kaimengPolicyHint: POLICY_HINT[this._policy],
            riteDelegateLabel: `${guide}代辦`,
            riteStartLabel: '開始開蒙',
            riteBackLabel: '回到提醒',
            kaimengStatus: this._status,
            kaimengBeatLabel: beatMode ? this._beats[this._beatIdx] ?? '' : '',
            beatNextLabel: beatMode && this._beatIdx >= this._beats.length - 1 ? '完成' : '下一拍',
        };
        const actives: Record<string, boolean> = {
            kaimengBeatLabel: beatMode,
            btnBeatNext: beatMode,
            btnJoinMale: !beatMode,
            btnJoinFemale: !beatMode,
            btnPolicySteady: !beatMode,
            btnPolicyRisk: !beatMode,
            btnPolicyOdd: !beatMode,
            btnRiteDelegate: !beatMode,
            btnRiteStart: !beatMode,
            btnRiteBack: !beatMode,
        };
        const enabled: Record<string, boolean> = {
            btnBeatNext: beatMode,
            btnRiteStart: !beatMode && pair !== null && compat !== null,
            btnRiteDelegate: !beatMode && males.length > 0 && females.length > 0,
        };
        for (let i = 0; i < MENTOR_SLOTS; i += 1) {
            const m = males[i];
            const f = females[i];
            texts[`maleLabel${i}`] = m ? `${m.name}・${m.shimenName}` : '';
            texts[`femaleLabel${i}`] = f ? `${f.name}・${f.shimenName}` : '';
            actives[`btnMale${i}`] = !beatMode && Boolean(m);
            actives[`btnFemale${i}`] = !beatMode && Boolean(f);
            enabled[`btnMale${i}`] = Boolean(m);
            enabled[`btnFemale${i}`] = Boolean(f);
        }
        return { texts, actives, enabled };
    }
}
