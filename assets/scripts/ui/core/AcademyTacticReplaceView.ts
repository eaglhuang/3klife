// @spec-source → 學府戰法格滿換技能（12/11 裁決）；戰法格滿時讓玩家選換掉哪一個，或放棄
/**
 * AcademyTacticReplaceView — 戰法格滿時的換法畫面（獨立元件，純邏輯，不依賴 cc）。
 *
 * 做三件事：
 * 1. 上方顯示新戰法，下方列出目前已學的戰法；每列點選即代表「換掉它」。
 * 2. 另有一顆「放棄」鈕：不換，保留原本的戰法。
 * 3. 點選或放棄只回呼 onResolve(replaceTacticId | null)，不碰引擎、不改傳入的資料。
 *
 * 介面型別在本檔自行定義，不依賴引擎的 pendingReplace 型別（待接線端另行對應）。
 * 不接進 AcademyFlowController／AcademyFlowView，接線另派。
 * 所有函式都是純函式：不修改傳入的快照。
 */

/** 一個戰法的顯示資料；name 為語系鍵 */
export interface AcademyTacticReplaceEntry {
    readonly id: string;
    readonly nameKey: string;
}

/** 戰法格滿時的待決資料：候選新戰法＋目前戰法清單 */
export interface AcademyTacticReplacePending {
    readonly candidate: AcademyTacticReplaceEntry;
    readonly current: readonly AcademyTacticReplaceEntry[];
}

/** 語系查詢：傳入鍵，回傳文字；查不到時回傳原鍵 */
export type AcademyTacticReplaceTextLookup = (key: string) => string;

export const ACADEMY_TACTIC_REPLACE_KEYS = {
    title: 'ui.academy.tacticreplace.title',
    hint: 'ui.academy.tacticreplace.hint',
    newLabel: 'ui.academy.tacticreplace.newLabel',
    currentLabel: 'ui.academy.tacticreplace.currentLabel',
    giveUp: 'ui.academy.tacticreplace.giveUp',
} as const;

/** 語系檔還沒載入時的繁中後備字（與 zh-TW.json 同值，測試會對照） */
export const ACADEMY_TACTIC_REPLACE_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [ACADEMY_TACTIC_REPLACE_KEYS.title]: '戰法已滿，要換掉哪一個？',
    [ACADEMY_TACTIC_REPLACE_KEYS.hint]: '點選一個戰法換掉它，或選擇放棄，保留原本的戰法。',
    [ACADEMY_TACTIC_REPLACE_KEYS.newLabel]: '新戰法',
    [ACADEMY_TACTIC_REPLACE_KEYS.currentLabel]: '目前的戰法',
    [ACADEMY_TACTIC_REPLACE_KEYS.giveUp]: '放棄',
};

/** 弱冠禮特質格滿換特質：同一個畫面，換一組文字 */
export const ACADEMY_TRAIT_REPLACE_KEYS: Readonly<Record<keyof typeof ACADEMY_TACTIC_REPLACE_KEYS, string>> = {
    title: 'ui.academy.traitreplace.title',
    hint: 'ui.academy.traitreplace.hint',
    newLabel: 'ui.academy.traitreplace.newLabel',
    currentLabel: 'ui.academy.traitreplace.currentLabel',
    giveUp: 'ui.academy.traitreplace.giveUp',
};

export const ACADEMY_TRAIT_REPLACE_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [ACADEMY_TRAIT_REPLACE_KEYS.title]: '特質格已滿，要換掉哪一個？',
    [ACADEMY_TRAIT_REPLACE_KEYS.hint]: '點選一個特質換掉它，或保留原有特質，這次不承襲。',
    [ACADEMY_TRAIT_REPLACE_KEYS.newLabel]: '新特質',
    [ACADEMY_TRAIT_REPLACE_KEYS.currentLabel]: '目前的特質',
    [ACADEMY_TRAIT_REPLACE_KEYS.giveUp]: '保留原有',
};

/** 畫面節點內容（與 AcademyFlowViewState 同形，節點 id 由版面檔對應） */
export interface AcademyTacticReplaceViewState {
    readonly texts: Record<string, string>;
    readonly actives: Record<string, boolean>;
    readonly enabled: Record<string, boolean>;
}

/** 目前戰法列的最大顯示數（版面預留格數）；超過的列不顯示 */
export const ACADEMY_TACTIC_REPLACE_MAX_ROWS = 8;

/** 畫面規格：ui-spec/screens/academy-tactic-replace-screen.json（版面 academy-tactic-replace-main、skin academy-tactic-replace-default） */
export const ACADEMY_TACTIC_REPLACE_SCREEN_ID = 'academy-tactic-replace-screen';

function textOf(lookup: AcademyTacticReplaceTextLookup, key: string): string {
    const localized = lookup(key);
    return localized === key ? (ACADEMY_TACTIC_REPLACE_FALLBACK_ZH_TW[key] ?? ACADEMY_TRAIT_REPLACE_FALLBACK_ZH_TW[key] ?? key) : localized;
}

/** 把待決資料轉成畫面節點內容：標題、提示、新戰法名、目前戰法列、放棄鈕 */
export function academyTacticReplaceView(
    pending: Readonly<AcademyTacticReplacePending>,
    lookup: AcademyTacticReplaceTextLookup,
    kind: 'tactic' | 'trait' = 'tactic',
): AcademyTacticReplaceViewState {
    const keys = kind === 'trait' ? ACADEMY_TRAIT_REPLACE_KEYS : ACADEMY_TACTIC_REPLACE_KEYS;
    const texts: Record<string, string> = {
        tacticReplaceTitle: textOf(lookup, keys.title),
        tacticReplaceHint: textOf(lookup, keys.hint),
        tacticReplaceNewLabel: textOf(lookup, keys.newLabel),
        tacticReplaceNewName: textOf(lookup, pending.candidate.nameKey),
        tacticReplaceCurrentLabel: textOf(lookup, keys.currentLabel),
        tacticReplaceGiveUpLabel: textOf(lookup, keys.giveUp),
    };
    const actives: Record<string, boolean> = {};
    const enabled: Record<string, boolean> = { tacticReplaceGiveUp: true };

    for (let i = 0; i < ACADEMY_TACTIC_REPLACE_MAX_ROWS; i++) {
        const entry = pending.current[i];
        const present = entry !== undefined;
        texts[`tacticReplaceItemName${i}`] = present ? textOf(lookup, entry.nameKey) : '';
        actives[`tacticReplaceItem${i}`] = present;
        enabled[`tacticReplaceItem${i}`] = present;
    }
    return { texts, actives, enabled };
}

/**
 * 玩家的選擇只會回呼一次。
 * - pick(id)：id 必須在目前戰法清單內，回呼 onResolve(id) 並回傳 true。
 * - pick(null) 或 giveUp()：回呼 onResolve(null) 並回傳 true。
 * - id 不在清單內、或已經回呼過：不回呼，回傳 false。
 */
export interface AcademyTacticReplaceController {
    pick(replaceTacticId: string): boolean;
    giveUp(): boolean;
    readonly resolved: boolean;
}

export function createAcademyTacticReplaceController(
    pending: Readonly<AcademyTacticReplacePending>,
    onResolve: (replaceTacticId: string | null) => void,
): AcademyTacticReplaceController {
    let resolved = false;
    const finish = (value: string | null): boolean => {
        if (resolved) return false;
        resolved = true;
        onResolve(value);
        return true;
    };
    return {
        pick(replaceTacticId: string): boolean {
            if (resolved) return false;
            const hit = pending.current.find((e) => e.id === replaceTacticId);
            if (hit === undefined) return false;
            return finish(hit.id);
        },
        giveUp(): boolean {
            return finish(null);
        },
        get resolved(): boolean {
            return resolved;
        },
    };
}
