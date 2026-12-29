// @spec-source → 出征前與戰後彈窗的材質套用（金鈦寶藍）
/**
 * BattlePopupMaterialPlan — 三個戰鬥類彈窗哪些節點套哪種材質（純資料，不依賴 cc）。
 * keep 是套底板時要原樣保留的子節點名：按鈕另外套自己的材質、語意色字、選取框、立繪。
 */
import type { MaterialKind } from './MaterialPlateLogic';

export interface PopupPlate {
    /** 版面節點 id */
    id: string;
    /** 套在這個節點的父節點上（卡片本身沒有 id 時用） */
    parent?: boolean;
    kind: MaterialKind;
    keep?: readonly string[];
    /** Text to the right of this button; it takes the button's place while the button is hidden */
    noteId?: string;
    /** Labels under this plate that get our own line breaks */
    lines?: readonly string[];
}

/** Gap between a button and the text beside it */
export const POPUP_NOTE_GAP = 24;

/** Left margin of the text beside a button */
export function popupNoteLeft(buttonLeft: number, buttonWidth: number, buttonShown: boolean): number {
    return buttonShown ? buttonLeft + buttonWidth + POPUP_NOTE_GAP : buttonLeft;
}

const button = (id: string, kind: 'main' | 'sub'): PopupPlate => ({ id, kind });

export const QUICK_SORTIE_PLATES: readonly PopupPlate[] = [
    { id: 'quickSortieTitle', parent: true, kind: 'panel', keep: ['QuickSortieCommand', 'QuickSortieQuick', 'QuickSortieCancel', 'QuickSortieReportClose'] },
    button('btnCommandBattle', 'main'),
    button('btnQuickBattle', 'sub'),
    button('btnSortieCancel', 'sub'),
    button('btnQuickReportClose', 'main'),
];

/** Scout labels whose lines are broken by our own rules: no opening bracket at the end of a line */
export const SCOUT_LINES: readonly string[] = [
    'scoutLoadoutMissing', 'scoutLoadoutRisk', 'scoutLoadoutHelp', 'scoutAutofillNote',
];

export const SCOUT_PLATES: readonly PopupPlate[] = [
    {
        id: 'scoutCard', kind: 'panel', lines: SCOUT_LINES,
        keep: ['BtnScoutCancel', 'BtnScoutSortie', 'BtnScoutQuick', 'BtnScoutAutofill', 'ScoutLoadoutReady', 'ScoutLoadoutMissing', 'ScoutLoadoutRisk', 'ScoutTroopWarn', 'ScoutNoIntelFoot'],
    },
    button('btnScoutSortie', 'main'),
    button('btnScoutCancel', 'sub'),
    button('btnScoutQuick', 'sub'),
    { ...button('btnScoutAutofill', 'sub'), noteId: 'scoutAutofillNote' },
];

const option = (name: 'Persuade' | 'Recruit' | 'Imprison' | 'Release'): PopupPlate =>
    ({ id: `btnOpt${name}`, kind: 'panel', keep: [`Opt${name}Sel`, `Opt${name}Badge`] });

export const PRISONER_PLATES: readonly PopupPlate[] = [
    { id: 'dispHeader', kind: 'plate', keep: ['BtnDispBack'] },
    button('btnDispBack', 'sub'),
    { id: 'dispPortraitFrame', kind: 'panel', keep: ['DispPortraitMask'] },
    option('Persuade'),
    option('Recruit'),
    option('Imprison'),
    option('Release'),
    { id: 'dispResultPanel', kind: 'panel' },
    button('btnDispGift', 'sub'),
    button('btnDispSecondary', 'sub'),
    button('btnDispPrimary', 'main'),
];
