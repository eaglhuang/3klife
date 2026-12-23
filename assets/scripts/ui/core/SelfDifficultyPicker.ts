/**
 * SelfDifficultyPicker（純邏輯，不依賴 cc）：出征後「選擇難度」小窗的選項、畫面文字與狀態。
 *
 * - 只在「親自指揮」進戰場的出征路徑出現；極速決戰、教學戰、沒有關卡的戰鬥都不出現。
 * - 功能開關 SELF_DIFFICULTY_ENABLED 關閉時，shouldOpenSelfDifficultyPicker 一律回 false，出征流程不變。
 * - 「上次選的」只存在記憶體（同一次遊戲有效），不寫存檔。
 * - 「待帶進戰場的難度」取出後即清空，避免之後的戰鬥誤帶。
 *
 * Unity 對照：一個選單 Presenter 的 Model；按鈕 Click 把結果丟給宿主，宿主只在開戰時讀一次。
 */
import {
    SELF_DIFFICULTY_ENABLED,
    SELF_DIFFICULTY_IDS,
    selfDifficultyRewardMul,
    type SelfDifficulty,
} from '../../core/systems/SelfDifficulty';

/** 小窗標題（i18n 鍵缺字時的中文後備） */
export const SELF_DIFFICULTY_TITLE_KEY = 'ui.self_difficulty.title';
export const SELF_DIFFICULTY_TITLE_FALLBACK = '選擇難度';
export const SELF_DIFFICULTY_BACK_KEY = 'ui.self_difficulty.back';
export const SELF_DIFFICULTY_BACK_FALLBACK = '返回';
export const SELF_DIFFICULTY_REWARD_KEY = 'ui.self_difficulty.reward';
export const SELF_DIFFICULTY_REWARD_FALLBACK = '獎勵';

interface SelfDifficultyMeta {
    /** 按鈕節點 id（版面 JSON 的 id） */
    readonly buttonId: string;
    /** 難度名稱文字節點 id */
    readonly nameTextId: string;
    /** 強度記號文字節點 id */
    readonly starsTextId: string;
    /** 獎勵倍數文字節點 id */
    readonly rewardTextId: string;
    /** i18n 鍵 */
    readonly nameKey: string;
    /** 中文後備名稱 */
    readonly nameFallback: string;
    /** 強度記號數 1～4 */
    readonly strength: number;
}

/** 四個難度的版面與文字對照；順序即按鈕 2×2 的排列（左上、右上、左下、右下） */
export const SELF_DIFFICULTY_META: Readonly<Record<SelfDifficulty, SelfDifficultyMeta>> = Object.freeze({
    easy: { buttonId: 'btnDiffEasy', nameTextId: 'diffEasyName', starsTextId: 'diffEasyStars', rewardTextId: 'diffEasyReward', nameKey: 'ui.self_difficulty.easy', nameFallback: '簡易', strength: 1 },
    normal: { buttonId: 'btnDiffNormal', nameTextId: 'diffNormalName', starsTextId: 'diffNormalStars', rewardTextId: 'diffNormalReward', nameKey: 'ui.self_difficulty.normal', nameFallback: '普通', strength: 2 },
    hard: { buttonId: 'btnDiffHard', nameTextId: 'diffHardName', starsTextId: 'diffHardStars', rewardTextId: 'diffHardReward', nameKey: 'ui.self_difficulty.hard', nameFallback: '困難', strength: 3 },
    nightmare: { buttonId: 'btnDiffNightmare', nameTextId: 'diffNightmareName', starsTextId: 'diffNightmareStars', rewardTextId: 'diffNightmareReward', nameKey: 'ui.self_difficulty.nightmare', nameFallback: '噩夢', strength: 4 },
});

export interface SelfDifficultyOption {
    readonly id: SelfDifficulty;
    readonly buttonId: string;
    readonly name: string;
    /** 1～4 個強度記號 */
    readonly stars: string;
    /** 「獎勵 ×0.7」等 */
    readonly reward: string;
    /** 是否為同一次遊戲中上次選的（高亮用） */
    readonly highlighted: boolean;
}

/** 翻譯查找函式：回傳 key 本身或空字串代表缺字 */
export type SelfDifficultyLookup = (key: string) => string;

function textOr(lookup: SelfDifficultyLookup | undefined, key: string, fallback: string): string {
    if (!lookup) return fallback;
    const text = lookup(key);
    return !text || text === key ? fallback : text;
}

/** 倍數顯示：0.7／1／1.3／1.6（JS 數字字串即可，不補 .0） */
export function formatSelfDifficultyMul(mul: number): string {
    return `×${String(mul)}`;
}

/** 四個選項（固定順序）；last 是同一次遊戲中上次選的難度，會被標為 highlighted */
export function selfDifficultyOptions(last: SelfDifficulty | null = null, lookup?: SelfDifficultyLookup): SelfDifficultyOption[] {
    return SELF_DIFFICULTY_IDS.map((id) => {
        const meta = SELF_DIFFICULTY_META[id];
        return {
            id,
            buttonId: meta.buttonId,
            name: textOr(lookup, meta.nameKey, meta.nameFallback),
            stars: '★'.repeat(meta.strength),
            reward: `${textOr(lookup, SELF_DIFFICULTY_REWARD_KEY, SELF_DIFFICULTY_REWARD_FALLBACK)} ${formatSelfDifficultyMul(selfDifficultyRewardMul(id))}`,
            highlighted: id === last,
        };
    });
}

/** 版面文字與按鈕狀態（與 QuickSortieController 同形：texts／actives／enabled，以節點 id 為鍵） */
export interface SelfDifficultyPickerView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export function selfDifficultyPickerView(last: SelfDifficulty | null = null, lookup?: SelfDifficultyLookup): SelfDifficultyPickerView {
    const options = selfDifficultyOptions(last, lookup);
    const texts: Record<string, string> = {
        selfDifficultyTitle: textOr(lookup, SELF_DIFFICULTY_TITLE_KEY, SELF_DIFFICULTY_TITLE_FALLBACK),
        difficultyBackLabel: textOr(lookup, SELF_DIFFICULTY_BACK_KEY, SELF_DIFFICULTY_BACK_FALLBACK),
    };
    const actives: Record<string, boolean> = {};
    const enabled: Record<string, boolean> = { btnDifficultyBack: true };
    for (const option of options) {
        const meta = SELF_DIFFICULTY_META[option.id];
        texts[meta.nameTextId] = option.name;
        texts[meta.starsTextId] = option.stars;
        texts[meta.rewardTextId] = option.reward;
        actives[option.buttonId] = option.highlighted;
        enabled[option.buttonId] = true;
    }
    actives.btnDifficultyBack = true;
    return { texts, actives, enabled };
}

export interface SelfDifficultyGateInput {
    /** 功能開關（預設讀 SELF_DIFFICULTY_ENABLED） */
    readonly enabled?: boolean;
    /** 是否為「親自指揮」進戰場的出征路徑（極速決戰、其他入口都不是） */
    readonly sortieCommandPath: boolean;
    /** 是否為教學戰（教學戰不出現） */
    readonly tutorial: boolean;
    /** 是否有開戰關卡（沒有關卡就照舊直接進戰場） */
    readonly hasEncounter: boolean;
}

/** 這次出征要不要先彈出難度小窗。功能關閉、或不是親自指揮的出征路徑一律 false */
export function shouldOpenSelfDifficultyPicker(input: SelfDifficultyGateInput): boolean {
    const enabled = input.enabled ?? SELF_DIFFICULTY_ENABLED;
    if (!enabled) return false;
    return input.sortieCommandPath && !input.tutorial && input.hasEncounter;
}

/** 自選難度的記憶：待帶進戰場（一次性）與上次選的（只用來高亮） */
export interface SelfDifficultyMemory {
    /** 上次選的難度；從沒選過為 null */
    last(): SelfDifficulty | null;
    /** 記下玩家這次選的難度（會更新 last） */
    pick(difficulty: SelfDifficulty): void;
    /** 準備帶進下一場戰鬥的難度（開戰時取一次） */
    setPending(difficulty: SelfDifficulty): void;
    /** 取出待帶進戰場的難度並清空；沒有待帶的回傳 null */
    takePending(): SelfDifficulty | null;
    /** 清空待帶的難度（例如按返回不出征） */
    clearPending(): void;
}

export function createSelfDifficultyMemory(): SelfDifficultyMemory {
    let last: SelfDifficulty | null = null;
    let pending: SelfDifficulty | null = null;
    return {
        last: () => last,
        pick: (difficulty) => { last = difficulty; },
        setPending: (difficulty) => { pending = difficulty; },
        takePending: () => {
            const value = pending;
            pending = null;
            return value;
        },
        clearPending: () => { pending = null; },
    };
}

/**
 * 開戰參數的展開片段：有待帶的自選難度才回傳 { selfDifficulty }，否則回傳空物件（會取出並清空待帶難度），
 * 讓沒選難度（含功能關閉）的戰鬥參數完全不出現這個欄位。
 */
export function selfDifficultyEntryParams(memory: SelfDifficultyMemory): { selfDifficulty?: SelfDifficulty } {
    const difficulty = memory.takePending();
    return difficulty ? { selfDifficulty: difficulty } : {};
}
