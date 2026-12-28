// @spec-source → 首年目標清單規格；PROG-2-10062
import { HOUSEHOLD_BREED_KEY } from '../../core/systems/AdultGate';
/**
 * Year1GoalsController — 首年目標的領獎結算與大廳進度條文字（純邏輯，不依賴 cc）
 *
 * 職責：把「已完成但還沒領」的目標逐項走 reward.claim 入帳，成功後標記已領、跳輕量 Toast；
 *       組出進度條要顯示的文字與「下一步」導向。
 * 不負責：節點與版面（Year1GoalsPanel / UCUF）、事件偵測（GameSession.reportYear1Goal）。
 * 領獎有兩層防重：存檔 claimed 清單 + reward.claim 的 grantKey；失敗不標記，下次結算會重試。
 */
import { firstYearSeasonFocus } from './FirstYearSeasonFocus';
import {
    buildYear1GoalsView,
    getYear1GoalTable,
    pendingYear1Consolation,
    pendingYear1Rewards,
    type Year1GoalDef,
    type Year1GoalsState,
    type Year1GoalTable,
} from '../../core/systems/Year1Goals';
import type { Year1ClaimOutcome, Year1RewardKind } from '../../core/systems/Year1GoalsReward';
import { buildYear1ProgressHint } from '../../core/systems/Year1ProgressHint';

export type Year1Translate = (key: string, ...args: string[]) => string;

export interface Year1GoalsSessionPort {
    readonly year1Goals: Year1GoalsState;
    /** 目前遊戲年份 */
    readonly currentYear: number;
    /** 有沒有培育畫面列得出來的子嗣；省略視為有 */
    readonly hasNurtureChild?: boolean;
    /** 當家成年（GameSession.isAdultHousehold）；false 時不提示結親、生子 */
    readonly isAdultHousehold?: boolean;
    markYear1GoalClaimed(goalId: string): Promise<void>;
    /** 目標獎勵不算「本年家族入帳」，不能墊高榜單分數 */
    excludeFromYearSilverIncome(amount: number): void;
    /** 壓住存檔到回傳的函式被呼叫：發獎、記已領、不計年收入要落在同一筆 */
    holdActionSaves?(): () => Promise<void>;
}

export interface Year1GoalsPorts {
    session: Year1GoalsSessionPort;
    claim: (goal: Year1GoalDef, kind: Year1RewardKind) => Promise<Year1ClaimOutcome>;
    t: Year1Translate;
    toast: (message: string) => void;
    table?: Year1GoalTable;
    /** 第一年新流程回傳目前季節（1～4），卡片改講「這一季的正事」；其他回 null */
    focusSeason?: () => number | null;
    /** 第一年本季公會雜差做過了沒：做過就沒工可打，提示不再提打工 */
    errandDone?: () => boolean;
}

/** 進度條要顯示的內容 */
export interface Year1GoalsPanelView {
    visible: boolean;
    progressText: string;
    /** 0～1：亮到正在做的那一段（第 3 步／共 6 步＝亮 3 段） */
    ratio: number;
    hintText: string;
    /** 下一步目標本身的字（不含「下一步：」前綴）；全數達成時為 null。直式兩行版用 */
    nextActionText?: string | null;
    /** 窄版（直式、手機橫拿）第二行改放的短句；沒有就用 nextActionText */
    compactText?: string;
    /** 「下一步」按鈕導向的 LobbyActionId；null＝沒有可導向的功能（按鈕隱藏） */
    nextAction: string | null;
    grandSlam: boolean;
}

export class Year1GoalsController {
    private _settling = false;
    private _again = false;
    public constructor(private readonly _ports: Year1GoalsPorts) {}

    /** 每次現取：第一年新流程的表跟著存檔與季節變 */
    private get _table(): Year1GoalTable {
        return this._ports.table ?? getYear1GoalTable();
    }

    public getView(): Year1GoalsPanelView {
        const { session, t } = this._ports;
        const built = buildYear1GoalsView(this._table, session.year1Goals, session.currentYear);
        const season = this._ports.focusSeason?.() ?? null;
        const focus = season === null ? null : firstYearSeasonFocus(this._table, session.year1Goals, season, session.currentYear > this._table.year);
        // 本季沒事可做：照原本順序預告下一件
        const picked = focus ? { ...built, next: focus } : built;
        // 當家未成年（或年齡不明）：結親、生子類的下一步跳過，改提示下一件
        const marriage = (g: NonNullable<typeof picked.next>): boolean => session.isAdultHousehold === false
            && (g.trigger.type === 'spouse' || (g.nextAction === 'nurture' && session.hasNurtureChild === false));
        const view = picked.next && marriage(picked.next)
            ? { ...picked, next: this._table.goals.find((g) => !session.year1Goals.completed.includes(g.id) && !marriage(g)
                && !(g.trigger.type === 'year-end-rank' && session.year1Goals.sprintRank !== null)) ?? null }
            : picked;
        const allDone = view.completedCount >= view.total;
        // 第一年本季的正事做完（也沒欠的）：不預告下季那件，現在做了不算
        const seasonDone = season !== null && !focus && !allDone && session.currentYear === this._table.year;
        // 文字與進度條用同一個數字：正在做第幾步（不再混用「已完成幾項」，PROG-2-12386）
        const hint = buildYear1ProgressHint(this._table, view);
        // 沒有子嗣時培育畫面是空頁：改帶去結親，卡片上的字跟著改，不叫玩家和還沒出生的孩子互動
        const needChild = view.next?.nextAction === 'nurture' && session.hasNurtureChild === false;
        // 新字還沒進翻譯總檔前用中文原文
        const pending = (key: string, zh: string, ...args: string[]): string => {
            const text = t(key, ...args);
            return text === key ? args.reduce((out, arg, i) => out.replace(`{${i}}`, arg), zh) : text;
        };
        let actionText: string | null = null;
        if (needChild) actionText = session.isAdultHousehold === false ? t(HOUSEHOLD_BREED_KEY) : pending('year1.goal.first_talk.no_child', '先結親生個孩子，再回來陪孩子');
        else if (view.next) actionText = t(view.next.actionKey);
        // 第 6 步要到歲末才判定：講清楚怎麼走到那裡（玩笑括號拿掉，這句才不會被直式版截掉）
        // 第一年新流程的句子本身已講「看這一年的結算」，不再接尾句
        if (actionText !== null && view.next?.trigger.type === 'year-end-rank' && view.next.actionKey !== 'year1.first.year_end.action_v2') {
            actionText = pending('year1.goal.top3_sprint.line', '{0}，推進到年底就會結算', stripTrailingJoke(actionText));
        }
        const worked = seasonDone && this._ports.errandDone?.() === true;
        if (seasonDone) actionText = worked
            ? pending('year1.first.season_done_worked', '這一季的正事做完了。還可以練手藝，或推進一季')
            : pending('year1.first.season_done', '這一季的正事做完了。還可以打工、練手藝，或推進一季');
        // 夏天做完：指去茶館聽說書（不另算步數；這時本季目標都完成了）
        const summer = seasonDone && season === 2;
        if (summer) actionText = pending('year1.first.summer_story', '這一季的正事做完了。可帶一位少年到茶館聽說書');
        // 冬天只剩歲末結算：提一句送年禮，鈕仍是推進一季
        const winter = season === 4 && focus?.trigger.type === 'year-end-rank' && session.currentYear === this._table.year;
        if (winter) actionText = pending('year1.first.winter_gift_v2', '到店裡做一件手藝，點少年選「送禮」，再推進一季');
        const compact = summer ? pending('year1.first.summer_story_short', '可帶少年到茶館聽說書')
            : winter ? pending('year1.first.winter_gift_short_v2', '送禮，再推進一季')
            : worked ? pending('year1.first.season_done_worked_short', '可練手藝，或推進一季')
            : seasonDone ? pending('year1.first.season_done_short', '可打工、練手藝，或推進一季') : undefined;
        const hintText = actionText !== null
            ? (seasonDone ? actionText : t('year1.panel.next', actionText))
            : t(allDone ? 'year1.panel.done' : 'year1.panel.wrapup');
        return {
            visible: view.visible,
            progressText: seasonDone
                ? pending('year1.first.season_done_title', '這一季的正事　已完成')
                : hint.key === 'year1.hint.step'
                ? !focus
                    ? t('year1.panel.step', String(hint.step), String(hint.total))
                    : pending('year1.first.season_step', '這一季的正事　第 {0}／{1} 步').replace('{0}', String(hint.step)).replace('{1}', String(hint.total))
                : t(hint.key === 'year1.hint.wrapup' ? 'year1.hint.wrapup' : 'year1.hint.done'),
            ratio: hint.total > 0 ? hint.step / hint.total : 0,
            hintText,
            nextActionText: actionText,
            compactText: compact,
            nextAction: summer ? 'street' : seasonDone ? null : needChild ? 'bonding' : view.next?.nextAction ?? null,
            grandSlam: view.grandSlam,
        };
    }

    /** 新手滿貫（首年目標完成數達門檻）；典禮第 3 幕加賀詞用，只在資料指定的年份成立 */
    public isGrandSlam(year: number): boolean {
        return year === this._table.year && buildYear1GoalsView(this._table, this._ports.session.year1Goals, year).grandSlam;
    }

    /**
     * 結算：把待領的目標獎勵與衝刺安慰獎逐項入帳。重入時不並行，而是排一輪補跑，不漏掉期間新完成的目標。
     * 回傳本次新入帳的銀兩合計。
     */
    public async settle(): Promise<number> {
        if (this._settling) {
            this._again = true;
            return 0;
        }
        this._settling = true;
        let total = 0;
        try {
            do {
                this._again = false;
                total += await this._settleOnce();
            } while (this._again);
        } finally {
            this._settling = false;
        }
        return total;
    }

    private async _settleOnce(): Promise<number> {
        const { session } = this._ports;
        let total = 0;
        for (const goal of pendingYear1Rewards(this._table, session.year1Goals)) {
            total += await this._claimOne(goal, 'reward');
        }
        const consolation = pendingYear1Consolation(this._table, session.year1Goals);
        if (consolation) total += await this._claimOne(consolation, 'consolation');
        return total;
    }

    private async _claimOne(goal: Year1GoalDef, kind: Year1RewardKind): Promise<number> {
        const { session, claim, toast } = this._ports;
        const release = session.holdActionSaves?.();
        let outcome: Year1ClaimOutcome;
        try {
            outcome = await claim(goal, kind);
            if (!outcome.ok) return 0;
            if (outcome.silver > 0) session.excludeFromYearSilverIncome(outcome.silver);
            await session.markYear1GoalClaimed(goal.id);
        } finally {
            await release?.();
        }
        if (!outcome.replayed) toast(this._toastText(goal, kind, outcome.silver));
        return outcome.silver;
    }

    private _toastText(goal: Year1GoalDef, kind: Year1RewardKind, silver: number): string {
        const { t } = this._ports;
        if (kind === 'consolation') {
            return `${t(goal.consolationToastKey ?? 'year1.goal.top3_sprint.consolation')}${t('year1.toast.reward', String(silver))}`;
        }
        const parts = [`${t(goal.toastKey)}${silver > 0 ? t('year1.toast.reward', String(silver)) : ''}`];
        const title = goal.reward.titleId ? this._table.titles.find((item) => item.id === goal.reward.titleId) : undefined;
        if (title) parts.push(t('year1.toast.title', t(title.nameKey)));
        if (goal.reward.childFavor) parts.push(t('year1.toast.favor', String(goal.reward.childFavor)));
        return parts.join('　');
    }
}

/** 進度條填色寬度：ratio 夾在 0～1，取整數像素；0 代表不顯示填色 */
export function year1BarFillWidth(trackWidth: number, ratio: number): number {
    if (!Number.isFinite(trackWidth) || trackWidth <= 0 || !Number.isFinite(ratio)) return 0;
    return Math.round(trackWidth * Math.min(1, Math.max(0, ratio)));
}

/** 去掉結尾的括號玩笑話：「打贏第一場戰鬥（別怕，對面比你還緊張！）」→「打贏第一場戰鬥」 */
export function stripTrailingJoke(text: string): string {
    return text.replace(/\s*[（(][^（）()]*[）)]\s*$/, '').trim();
}

export interface Year1PortraitLines { first: string; second: string }

/**
 * 直式首年目標兩行：第一行「首年目標　第 1 步／共 6 步」，第二行只放目標本身（括號玩笑話直式不放）。
 * 全數達成時沒有下一步目標：第一行只放進度，第二行放原提示字。
 */
export function year1PortraitLines(view: Pick<Year1GoalsPanelView, 'progressText' | 'hintText' | 'nextActionText' | 'compactText'>): Year1PortraitLines {
    return { first: view.progressText, second: stripTrailingJoke(view.compactText ?? view.nextActionText ?? view.hintText) };
}
