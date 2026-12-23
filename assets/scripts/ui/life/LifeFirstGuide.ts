/**
 * LifeFirstGuide — 第一次進生活圈的三步手勢引導（純邏輯，不依賴 cc；PROG-2-12640）。
 *
 * 三步：1 長按抓起武將 -> 2 拖到店家門口放下 -> 3 點武將看需求。
 *  - 玩家真的做到該動作（事件）才進下一步；事件不是目前步驟時忽略（不跳步、不倒退）。
 *  - 找不到武將或店家（availability）時，該步自動略過，不會卡住。
 *  - 可隨時略過；完成或略過後 done=true，之後不再出現。
 *  - 不與其他提示疊出：呼叫端傳入 BlockedContext，guideVisible() 判斷此刻能不能畫出來。
 * 存放：呼叫端注入 HintStorage（本機偏好，同 LifeFirstVisitHint；不進存檔）。
 * 文字只放 i18n key，中文後備在 cocos/LifeFirstGuideView.ts。
 */
import type { HintStorage } from './LifeFirstVisitHint';

export type GuideStepId = 'grab' | 'drop' | 'tap';

export interface GuideStep {
    id: GuideStepId;
    key: string;
    /** 這步需要畫面上有武將 */
    needsActor: boolean;
    /** 這步需要有店家可放 */
    needsVenue: boolean;
}

export const FIRST_GUIDE_STORAGE_KEY = 'life.first_guide.v1';
export const FIRST_GUIDE_SKIP_KEY = 'life.first_guide.skip';

export const FIRST_GUIDE_STEPS: readonly GuideStep[] = [
    { id: 'grab', key: 'life.first_guide.step_1', needsActor: true, needsVenue: false },
    { id: 'drop', key: 'life.first_guide.step_2', needsActor: true, needsVenue: true },
    { id: 'tap', key: 'life.first_guide.step_3', needsActor: true, needsVenue: false },
];

export interface FirstGuideState {
    done: boolean;
    /** 目前步驟索引 0..steps.length-1；done 時等於 steps.length 或原值 */
    step: number;
}

export const FRESH_FIRST_GUIDE: Readonly<FirstGuideState> = Object.freeze({ done: false, step: 0 });

/** 玩家做出的動作（由場景接線送入） */
export type GuideEvent = 'grabbed' | 'dropped_venue' | 'actor_opened';

const EVENT_OF_STEP: Record<GuideStepId, GuideEvent> = { grab: 'grabbed', drop: 'dropped_venue', tap: 'actor_opened' };

export interface GuideAvailability {
    hasActor: boolean;
    hasVenue: boolean;
}

export function normalizeFirstGuide(raw: unknown): FirstGuideState {
    if (raw === null || typeof raw !== 'object') return { ...FRESH_FIRST_GUIDE };
    const r = raw as Record<string, unknown>;
    const n = FIRST_GUIDE_STEPS.length;
    const rawStep = typeof r.step === 'number' && Number.isInteger(r.step) ? r.step : 0;
    const step = Math.min(Math.max(rawStep, 0), n);
    return { done: r.done === true || step >= n, step };
}

export function currentGuideStep(state: FirstGuideState): GuideStep | null {
    if (state.done || state.step < 0 || state.step >= FIRST_GUIDE_STEPS.length) return null;
    return FIRST_GUIDE_STEPS[state.step];
}

function advance(state: FirstGuideState): FirstGuideState {
    const step = state.step + 1;
    return { done: step >= FIRST_GUIDE_STEPS.length, step: Math.min(step, FIRST_GUIDE_STEPS.length) };
}

/** 玩家做到動作：只有「目前步驟要的那個動作」才前進一步 */
export function applyGuideEvent(state: FirstGuideState, event: GuideEvent): FirstGuideState {
    const cur = currentGuideStep(state);
    if (!cur || EVENT_OF_STEP[cur.id] !== event) return { ...state };
    return advance(state);
}

/** 按「略過」：直接結束，之後不再出現 */
export function skipFirstGuide(state: FirstGuideState): FirstGuideState {
    return { done: true, step: state.step };
}

/** 目前步驟需要的東西不存在就一路略過（最多走完全部步驟，不會卡住） */
export function resolveGuideAvailability(state: FirstGuideState, avail: GuideAvailability): FirstGuideState {
    let s = { ...state };
    for (let guard = 0; guard <= FIRST_GUIDE_STEPS.length; guard++) {
        const cur = currentGuideStep(s);
        if (!cur) return s;
        const missing = (cur.needsActor && !avail.hasActor) || (cur.needsVenue && !avail.hasVenue);
        if (!missing) return s;
        s = advance(s);
    }
    return s;
}

/** 此刻有哪些東西擋住（任一為真就先不畫引導；進度不變） */
export interface GuideBlockedContext {
    /** 街景首訪流程 */
    streetFirstVisit: boolean;
    /** 既有的 4 步第一次提示還在顯示 */
    firstHintVisible: boolean;
    /** 開場信、說明卡、街頭小事、說話頁等任何全螢幕／置中視窗 */
    overlayOpen: boolean;
    /** 正抓著武將（引導泡泡不可遮到操作） */
    dragging: boolean;
}

export function guideVisible(state: FirstGuideState, blocked: GuideBlockedContext): boolean {
    if (currentGuideStep(state) === null) return false;
    return !(blocked.streetFirstVisit || blocked.firstHintVisible || blocked.overlayOpen || blocked.dragging);
}

/**
 * 街景首訪是否還在進行中（帶路或尋找中）：進行中引導不可疊出來；
 * 首訪完成（done）後才接著出現；沒有開始首訪（locked）或沒有首訪資料（null）則不擋。
 */
export function streetFirstVisitBlocksGuide(phase: string | null): boolean {
    return phase === 'escort' || phase === 'searching';
}

export function loadFirstGuide(storage: HintStorage | null): FirstGuideState {
    if (!storage) return { ...FRESH_FIRST_GUIDE };
    try {
        return normalizeFirstGuide(JSON.parse(storage.getItem(FIRST_GUIDE_STORAGE_KEY) ?? 'null'));
    } catch {
        return { ...FRESH_FIRST_GUIDE };
    }
}

export function saveFirstGuide(storage: HintStorage | null, state: FirstGuideState): void {
    if (!storage) return;
    try {
        storage.setItem(FIRST_GUIDE_STORAGE_KEY, JSON.stringify({ done: state.done, step: state.step }));
    } catch {
        // 本機偏好寫不進去（隱私模式等）：本次照常，下次再出現
    }
}

export interface GuideRect { x: number; y: number; w: number; h: number }

/** 頂欄高度占畫面高的比例（同 cocos/LifeStreetTopBar 的 STREET_TOP_BAR_REL；此檔不依賴 cc，數值由接線傳入） */
export const FIRST_GUIDE_TOP_BAR_REL = 0.117;

/**
 * 泡泡左下角座標與寬高（父節點內容尺寸，原點左下）。
 * 放在頂欄正下方（避開頂欄），直式寬 90%、橫式寬 62%，高至少 44px；永遠在 [0,W]x[0,H] 內。
 */
export function firstGuideRect(parentW: number, parentH: number, topBarRel: number = FIRST_GUIDE_TOP_BAR_REL): GuideRect {
    const portrait = parentH > parentW;
    const w = Math.min(parentW * (portrait ? 0.9 : 0.62), parentW);
    const h = Math.min(Math.max(parentH * (portrait ? 0.085 : 0.12), 44), parentH);
    const x = Math.min(Math.max((parentW - w) / 2, 0), parentW - w);
    const gap = parentH * 0.015;
    const y = Math.max(parentH - parentH * topBarRel - gap - h, 0);
    return { x, y, w, h };
}

/** 泡泡文字字級（畫布單位）：至少 15 CSS px（畫布短邊當 390 CSS px），小畫布不低於 24 */
export function firstGuideFontSize(parentW: number, parentH: number): number {
    return Math.max(24, Math.ceil(15 * Math.max(1, Math.min(parentW, parentH) / 390)));
}

/** 手勢圖示區：泡泡左側的正方形（邊長 = 泡泡高的 80%） */
export function firstGuideIconRect(b: GuideRect): GuideRect {
    const s = b.h * 0.8;
    return { x: b.x + b.h * 0.1, y: b.y + (b.h - s) / 2, w: s, h: s };
}

/** 略過鈕：泡泡右側，高度 80%（不低於 44px，但不超出泡泡） */
export function firstGuideSkipRect(b: GuideRect): GuideRect {
    const w = b.w * 0.22;
    const h = Math.min(Math.max(b.h * 0.8, 44), b.h);
    return { x: b.x + b.w - w - 8, y: b.y + (b.h - h) / 2, w, h };
}
