// @spec-source → 新手開場規格書.md §18.3（3 段式引導）；MVP遊戲驗證規格書.md §E #11；PROG-2-0229（WBS MVP-11 接線）
/**
 * OnboardingFlowController — 新手 3 段式引導的顯示與觸發（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 首次進大廳且引導未完成時顯示；目前段落的文字與進度（1 / 3）
 *   - 只出一張卡（最後一段）；按「開始遊戲」一次把剩下的段落依序確認完、存檔、關閉（12/26 開場減點擊）
 *
 * 不負責開場流程本身（先做什麼、何時開獎）：那是 OPEN-01 開場流程控制器的範圍。
 *
 * Unity 對照：Presenter。畫面只讀 getFlowView()，按鈕只呼叫 Next()。
 */
import { currentOnboardingSegment, isOnboardingComplete, ONBOARDING_SEGMENTS, OnboardingResult, OnboardingState } from '../../core/systems/OnboardingTutorial';
import type { FlowViewState } from './NurtureFlowViewApplier';

export interface OnboardingDeps {
    /** 開場先完成宿命選將；未提供時維持既有存檔的顯示行為。 */
    /** 是否第一年模式的存檔（未注入視為一般模式） */
    firstYear?: () => boolean;
    ready?: () => boolean;
    /** 目前引導進度（存檔內容） */
    state: () => OnboardingState;
    /** 正式環境接 GameSession.acknowledgeOnboarding */
    acknowledge: (segmentId: 'fate' | 'growth' | 'legacy') => Promise<OnboardingResult>;
    /** 文字翻譯（正式環境接 services().i18n.t）；未提供或缺鍵時回退繁中原文。 */
    t?: (key: string) => string;
}

/**
 * 唯一那張引導卡用哪一段（分支點）。一般模式：出征，開場後第一件要做的事。
 * 第一年模式春夏沒有關卡可打，不可叫玩家按出征：先維持原本的最後一段，專屬引導在 first-year-spring-1228b 做。
 */
export function onboardingCardStep(firstYear: boolean): number {
    return firstYear ? ONBOARDING_SEGMENTS.length - 1 : ONBOARDING_SEGMENTS.findIndex((segment) => segment.id === 'growth');
}

/** label／text 為繁中後備；畫面實際文字走 labelKey／textKey（ui.onboarding.*，四語系）。 */
export const ONBOARDING_ACTIONS = {
    fate: {
        target: 'ResourceBar',
        labelKey: 'ui.onboarding.fate.label',
        textKey: 'ui.onboarding.fate.action',
        label: '資源列',
        text: '資源列：金是黃金，用於日常養成；銀兩是家族私房錢，養家與子嗣開銷用；玉是玉璧，用於召喚與購物；糧供出征部署；兵是城池可用兵力。數量以畫面即時顯示為準。',
    },
    growth: {
        target: 'btnCatSortie',
        labelKey: 'ui.onboarding.growth.label',
        textKey: 'ui.onboarding.growth.action',
        label: '出征',
        text: '下方「出征」開啟出征選單；先看戰前偵查與推薦對策，再選戰鬥。首次請選需要棋盤操作的戰鬥，學習部署、推進與奧義。',
    },
    legacy: {
        target: 'btnCatGenerals',
        labelKey: 'ui.onboarding.legacy.label',
        textKey: 'ui.onboarding.legacy.action',
        label: '武將',
        text: '下方「武將」查看名冊；選主將後可看「技」的戰法與「命」的血統。完成本頁後，從「出征」開始第一戰。',
    },
} as const;

export class OnboardingFlowController {
    constructor(private readonly _deps: OnboardingDeps) {}

    /** 首次進入且尚未看完才顯示 */
    public shouldShow(): boolean {
        return (this._deps.ready?.() ?? true) && !isOnboardingComplete(this._deps.state());
    }

    /** 按開始：剩下的段落依序確認完（存檔格式不變）。已完成或任一步失敗回傳 null。 */
    public async next(): Promise<OnboardingResult | null> {
        if (!this.shouldShow()) return null;
        let last: OnboardingResult | null = null;
        for (let segment = currentOnboardingSegment(this._deps.state()); segment; segment = currentOnboardingSegment(this._deps.state())) {
            const result = await this._deps.acknowledge(segment.id);
            if (!result.ok) return null;
            last = result;
            if (result.completed) break;
        }
        return last;
    }

    /** 翻譯鍵缺席或未注入時回退繁中原文 */
    private tr(key: string, fallback: string): string {
        const value = this._deps.t?.(key);
        return value && value !== key ? value : fallback;
    }

    /** 扁平 view：key 與 onboarding-tutorial-main.json 的節點 id 一一對應 */
    public getFlowView(): FlowViewState {
        const open = currentOnboardingSegment(this._deps.state()) !== null;
        const segment = open ? ONBOARDING_SEGMENTS[onboardingCardStep(this._deps.firstYear?.() === true)] : null;
        const action = segment ? ONBOARDING_ACTIONS[segment.id] : null;
        return {
            texts: {
                tutorialText: segment ? this.tr(segment.key, segment.text) : '',
                tutorialAction: action ? this.tr(action.textKey, action.text) : '',
                tutorialPointer: action ? `▲ ${this.tr(action.labelKey, action.label)}` : '',
                tutorialStep: '',
                btnNextTutorialLabel: this.tr('ui.onboarding.got_it', '知道了'),
            },
            actives: {
                tutorialCard: segment !== null,
            },
            enabled: {
                btnNextTutorial: segment !== null,
            },
        };
    }
}
