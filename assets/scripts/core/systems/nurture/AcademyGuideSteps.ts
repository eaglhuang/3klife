/**
 * AcademyGuideSteps — 學府第一年導覽（引導官「阿米」）的步驟選擇與進度結構（純函式庫，不 import cc）。
 *
 * 規格來源：#2972 缺口 G18（阿米 12 回合導覽）；建議首次入學顯示、可略過。
 * 數值與文案全部在 assets/resources/data/academy-guide-steps.json（提案，尚未接入遊戲）。
 *
 * 本檔只做三件事：
 *  1. parseAcademyGuideSteps：驗證步驟資料（壞資料 fail-fast）。
 *  2. pickAcademyGuideStep：依回合與狀態決定現在要顯示哪一步（看過不重複、可略過、修業中打斷時不插話）。
 *  3. readAcademyGuideProgress：舊存檔沒有此欄位或格式壞掉時，回到乾淨的初始進度，不會讓讀檔失敗。
 *
 * 進度結構只存「看過的步驟 id」與「是否略過」，不存文案，方便之後改文案不影響存檔。
 */
import { ACADEMY_TOTAL_TURNS } from './AcademyTypes';
import guideStepsJson from '../../../../resources/data/academy-guide-steps.json';

export const ACADEMY_GUIDE_PROGRESS_VERSION = 1;
/** 導覽的最後一個回合（兩學年共 36 回合；第一學年 18 回合後仍有第二學年與結業的提示）。 */
export const ACADEMY_GUIDE_LAST_TURN = ACADEMY_TOTAL_TURNS;
/** 單次存檔最多記錄的已看步驟數（防髒資料撐大存檔）。 */
const MAX_SEEN_STEP_IDS = 64;
/** 玩家看得到的文字不得出現的字樣（規格：不出現「AI」「系統」）。 */
const FORBIDDEN_PLAYER_WORDS = ['AI', '系統'];

export interface AcademyGuideStepZhTW {
    readonly title: string;
    readonly body: string;
}

export interface AcademyGuideStep {
    readonly id: string;
    /** 從這個回合起可以顯示（之後回合若尚未看過，會補上）。 */
    readonly turn: number;
    readonly speaker: string;
    readonly titleKey: string;
    readonly bodyKey: string;
    readonly zhTW: AcademyGuideStepZhTW;
    /** 只有精力偏低時才顯示（例如「精力不夠了」）；沒填＝只看回合 */
    readonly requireLowEnergy: boolean;
}

export interface AcademyGuideProgress {
    readonly version: number;
    readonly seenStepIds: readonly string[];
    readonly skipped: boolean;
}

/** 決定顯示與否所需的遊戲狀態。 */
export interface AcademyGuideContext {
    readonly turn: number;
    /** 目前是否正有其他打斷彈窗（期中、弱冠、季事件、共鳴等）；有的話導覽不插話。 */
    readonly interruptPending: boolean;
    /** 是否已結業；結業後不再導覽。 */
    readonly graduated: boolean;
    /** 玩家這個回合已按過「知道了」的回合；同一回合不再接著彈下一步（被打斷後回來也不連彈） */
    readonly lastDismissTurn?: number;
    /** 目前精力是否偏低（宿主依實際精力算）；沒帶＝未知，要求低精力的步驟照回合顯示 */
    readonly lowEnergy?: boolean;
}

export function createAcademyGuideProgress(): AcademyGuideProgress {
    return { version: ACADEMY_GUIDE_PROGRESS_VERSION, seenStepIds: [], skipped: false };
}

/**
 * 驗證步驟資料。格式錯誤直接丟錯（與 AcademySkillPointLedger 一致，資料層 fail-fast）。
 * 回傳依回合、再依資料順序排序後的新陣列。
 */
export function parseAcademyGuideSteps(raw: unknown): AcademyGuideStep[] {
    if (!raw || typeof raw !== 'object') throw new Error('AcademyGuideSteps: 資料必須是物件');
    const root = raw as Record<string, unknown>;
    const steps = root.steps;
    if (!Array.isArray(steps)) throw new Error('AcademyGuideSteps: steps 必須是陣列');

    const seen = new Set<string>();
    const result: AcademyGuideStep[] = steps.map((item, index) => {
        if (!item || typeof item !== 'object') throw new Error(`AcademyGuideSteps: steps[${index}] 不是物件`);
        const s = item as Record<string, unknown>;
        const id = requireNonEmptyString(s.id, `steps[${index}].id`);
        if (seen.has(id)) throw new Error(`AcademyGuideSteps: 步驟 id 重複 ${id}`);
        seen.add(id);

        const turn = s.turn;
        if (typeof turn !== 'number' || !Number.isInteger(turn) || turn < 1 || turn > ACADEMY_GUIDE_LAST_TURN) {
            throw new Error(`AcademyGuideSteps: ${id} 的 turn 必須是 1～${ACADEMY_GUIDE_LAST_TURN} 的整數`);
        }

        const zh = s.zhTW as Record<string, unknown> | undefined;
        if (!zh || typeof zh !== 'object') throw new Error(`AcademyGuideSteps: ${id} 缺 zhTW`);
        const title = requireNonEmptyString(zh.title, `${id}.zhTW.title`);
        const body = requireNonEmptyString(zh.body, `${id}.zhTW.body`);
        for (const word of FORBIDDEN_PLAYER_WORDS) {
            if (title.includes(word) || body.includes(word)) {
                throw new Error(`AcademyGuideSteps: ${id} 玩家文字含禁用字「${word}」`);
            }
        }

        return {
            id,
            turn,
            speaker: requireNonEmptyString(root.speaker ?? s.speaker, `${id}.speaker`),
            titleKey: requireNonEmptyString(s.titleKey, `${id}.titleKey`),
            bodyKey: requireNonEmptyString(s.bodyKey, `${id}.bodyKey`),
            zhTW: { title, body },
            requireLowEnergy: s.requireLowEnergy === true,
        };
    });

    // Array.prototype.sort 在 ES2019 起穩定，同回合保留資料順序。
    return result.sort((a, b) => a.turn - b.turn);
}

/**
 * 從存檔讀回導覽進度。缺欄位、非物件、型別錯誤一律回初始進度（舊存檔相容）。
 * 已看 id 只保留字串、去重、限制筆數；未知 version 只讀得懂的欄位並升為目前版本。
 */
export function readAcademyGuideProgress(raw: unknown): AcademyGuideProgress {
    if (!raw || typeof raw !== 'object') return createAcademyGuideProgress();
    const obj = raw as Record<string, unknown>;

    const ids: string[] = [];
    if (Array.isArray(obj.seenStepIds)) {
        for (const id of obj.seenStepIds) {
            if (typeof id !== 'string' || id.length === 0 || ids.includes(id)) continue;
            ids.push(id);
            if (ids.length >= MAX_SEEN_STEP_IDS) break;
        }
    }

    return {
        version: ACADEMY_GUIDE_PROGRESS_VERSION,
        seenStepIds: ids,
        skipped: obj.skipped === true,
    };
}

/**
 * 決定現在要顯示的導覽步驟；沒有就回 null。
 * 規則：已略過、已結業、或有其他打斷彈窗時不顯示；否則回傳回合已到達、且尚未看過的最早一步。
 * 一次只回一步，玩家看完再由呼叫端標記，下一次再呼叫才會拿到下一步。
 */
export function pickAcademyGuideStep(
    steps: readonly AcademyGuideStep[],
    progress: AcademyGuideProgress,
    context: AcademyGuideContext,
): AcademyGuideStep | null {
    if (progress.skipped) return null;
    if (context.graduated) return null;
    if (context.interruptPending) return null;
    if (context.lastDismissTurn === context.turn) return null;

    const seen = new Set(progress.seenStepIds);
    const candidates = steps
        .filter((step) => step.turn <= context.turn && !seen.has(step.id))
        // 「精力不夠了」這類步驟看實際精力，不再只看回合；精力夠的玩家不會被提醒一件沒發生的事
        .filter((step) => !step.requireLowEnergy || context.lowEnergy !== false)
        .sort((a, b) => a.turn - b.turn);
    return candidates.length > 0 ? candidates[0] : null;
}

/** 標記一步已看；已看過則回傳內容相同的新物件。不改傳入的物件。 */
export function markAcademyGuideStepSeen(progress: AcademyGuideProgress, stepId: string): AcademyGuideProgress {
    if (progress.seenStepIds.includes(stepId)) return { ...progress, seenStepIds: [...progress.seenStepIds] };
    const next = [...progress.seenStepIds, stepId].slice(-MAX_SEEN_STEP_IDS);
    return { ...progress, seenStepIds: next };
}

/** 玩家按「略過導覽」：之後所有步驟都不再顯示。 */
export function skipAcademyGuide(progress: AcademyGuideProgress): AcademyGuideProgress {
    return { ...progress, skipped: true, seenStepIds: [...progress.seenStepIds] };
}

/** 步驟是否都已處理完（看過或已略過）。 */
export function isAcademyGuideFinished(steps: readonly AcademyGuideStep[], progress: AcademyGuideProgress): boolean {
    if (progress.skipped) return true;
    const seen = new Set(progress.seenStepIds);
    return steps.every((step) => seen.has(step.id));
}

/** 內建步驟（由 academy-guide-steps.json 載入並驗證）。 */
export const ACADEMY_GUIDE_STEPS: readonly AcademyGuideStep[] = parseAcademyGuideSteps(guideStepsJson);

function requireNonEmptyString(value: unknown, field: string): string {
    if (typeof value !== 'string' || value.trim().length === 0) {
        throw new Error(`AcademyGuideSteps: ${field} 必須是非空字串`);
    }
    return value;
}
