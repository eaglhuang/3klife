/**
 * LobbyScene constants and local types (split step 1, PROG-2 LobbyScene split design).
 * Pure data moved verbatim from LobbyScene.ts; no behavior.
 */
import type { GeneralConfig } from '../../../core/models/GeneralUnit';
import { PORTRAIT_FRAME_SPEC, PortraitFrameSpec } from '../../core/PortraitFrameFit';

/** 限定池 id（gacha-config／limited-pool-schedule 對應，PROG-2-9024） */
export const LIMITED_POOL_ID = 'limited-pool';

/** 開場走完、大廳還在掛載時的整備提示（PROG-2-2223） */
export const LOBBY_LOADING_HINT_TEXT = '幕府大堂整備中，請稍候……';
export const LOBBY_BACKGROUND_LOAD_PHASE = '背景載入其餘介面';
/** 直接開面板的入口 → 背景排程項目 id（PROG-2-9196）：入口被呼叫時若該面板還沒建好，先補建再開 */
export const LOBBY_OPENER_MOUNT_IDS: ReadonlyArray<readonly [string, string]> = [
    ['_openClanShrine', 'ClanShrine'], ['_openSeasonPass', 'SeasonPass'], ['_openWarehouse', 'Warehouse'],
    ['_openJournalHub', 'JournalHub'], ['_openBattleReview', 'BattleReview'], ['_openTournament', 'Tournament'],
    ['_openWishAltar', 'WishAltar'], ['_openExtremeTask', 'ExtremeTask'], ['_openRelationGraph', 'RelationGraph'],
    ['_openJobChange', 'JobChange'], ['_openRecruitHall', 'RecruitHall'], ['_openRivalDiplomacy', 'RivalDiplomacy'],
    ['_openDomestic', 'Domestic'], ['_openBondingSetup', 'BondingSetup'], ['_openBondingProposal', 'BondingProposal'], ['_openJealousyPopup', 'JealousyPopup'], ['_openDestinyShop', 'DestinyShop'],
    ['_openRetireReview', 'RetireReview'], ['_openUltimateCodex', 'UltimateCodex'], ['_openSpiritCodex', 'SpiritCodex'],
    ['_openSageOracle', 'SageOracle'], ['_openSortieSetup', 'SortieSetup'], ['_openEliteTroopCodex', 'EliteTroopCodex'], ['_openAcademyFlow', 'AcademyFlow'],
];
export const LOBBY_LOADING_HINT_FONT_SIZE = 36;
export const LOBBY_LOADING_HINT_SIZE = { width: 900, height: 80 };

/** 命紋靈獸摘要的暫定位置（PROVISIONAL：畫面沒有預留節點，程式掛在 CharacterDs3Host 下，待 Codex 實機微調） */
/** 六角圖暫定位置與半徑：畫面沒有預留節點，由程式掛在 CharacterDs3Host 下（PROVISIONAL，座標待 Codex 實機微調） */
export const FACTOR_HEX_NODE_NAME = 'FactorHexGraphic';
export const FACTOR_HEX_RADIUS = 120;
// 血統樹「本代」右側的空位
export const FACTOR_HEX_POSITION = { x: 90, y: -260 };

/** 圖鑑入口的暫定位置（PROVISIONAL：畫面沒有預留節點，程式掛在 CharacterDs3Host 下，待 Codex 實機微調） */
export const GALLERY_ENTRY_NODE_NAME = 'GeneralVersionGalleryEntry';
export const CHARACTER_DS3_SIDE_ACTION_INDEX = { journal: 0, soulInject: 1, gallery: 2, totalTp: 3, expertView: 4, volunteer: 5, jobChange: 6, gift: 7 };
/** 傳承頁（血脈）只留專家鈕在動作欄：移到最下格（gift 格，傳承頁本來就收起），不壓左側第一排的前輩格（12/25 實機） */
export const EXPERT_VIEW_BLOODLINE_INDEX = CHARACTER_DS3_SIDE_ACTION_INDEX.gift;
/** 專家鈕在動作欄的格位：傳承頁用最下格，其他分頁維持第 4 格 */
export function expertViewSlotIndex(onBloodline: boolean): number {
    return onBloodline ? EXPERT_VIEW_BLOODLINE_INDEX : CHARACTER_DS3_SIDE_ACTION_INDEX.expertView;
}
export const GIFT_ENTRY_NODE_NAME = 'btnGeneralGift';
export const JOB_CHANGE_ENTRY_NODE_NAME = 'btnGeneralJobChange';
export const VOLUNTEER_TASK_NODE_NAME = 'btnVolunteerTask';
/** 晉升導流頭頂「！」的樣式名（hall-stage-decor.json 的 markStyles） */
export const PROMOTION_MARK_STYLE = 'promotion';
export const JOURNAL_PEEK_NODE_NAME = 'JournalPeekBubble';
export const EXPERT_VIEW_NODE_NAME = 'btnExpertView';
export const EXPERT_VIEW_ON_LINE = '專家視圖已開啟：直接顯示完整族譜與數值，功能解鎖不變。';
export const EXPERT_VIEW_OFF_LINE = '專家視圖已關閉：依家族階段逐步揭露。';
export const TOTAL_TP_NODE_NAME = 'totalTpLabel';

export type GeneralDetailRuntimeTab = 'Overview' | 'Stats' | 'Tactics' | 'Bloodline' | 'Equip' | 'Aptitude';
export type GeneralDetailEntrySmokeSource = 'ucuf-nav';

export const CHARACTER_DS3_PREVIEW_TAB_BUTTONS: Record<GeneralDetailRuntimeTab, string> = {
    Overview: 'CharacterDs3Main_button_4',
    Stats: 'CharacterDs3Main_button_5',
    Bloodline: 'CharacterDs3Main_button_6',
    Tactics: 'CharacterDs3Main_button_7',
    Equip: 'CharacterDs3Main_button_8',
    Aptitude: 'CharacterDs3Main_button_9',
};

export const CHARACTER_DS3_PREVIEW_TAB_FRAGMENTS: Record<GeneralDetailRuntimeTab, string> = {
    Overview: 'fragments/layouts/character-ds3-overview-content',
    Stats: 'fragments/layouts/character-ds3-stats-content',
    Tactics: 'fragments/layouts/character-ds3-tactics-content',
    Bloodline: 'fragments/layouts/character-ds3-bloodline-content',
    Equip: 'fragments/layouts/character-ds3-equip-content',
    Aptitude: 'fragments/layouts/character-ds3-aptitude-content',
};

export const CHARACTER_DS3_PREVIEW_TAB_ORDER: GeneralDetailRuntimeTab[] = [
    'Overview',
    'Stats',
    'Bloodline',
    'Tactics',
    'Equip',
    'Aptitude',
];

export const CHARACTER_DS3_PREVIEW_SLOT_CANDIDATES = [
    'ContentSlot',
    'CharacterDs3Main_div_8',
] as const;

export interface GeneralListOpenPayload {
    generals: GeneralConfig[];
    onSelectGeneral: (config: GeneralConfig) => void | Promise<void>;
    options?: {
        factionFilter?: 'all' | 'player' | 'enemy';
        npcDialogueDevControls?: boolean;
        npcDialogueSaveId?: string;
        pickerMode?: boolean;
    };
}


export interface ScreenButtonBinding {
    buttonId: string;
    handler: () => void;
}

export interface GachaPoolConfigLike {
    poolId: string;
    poolType: string;
    candidateIds?: string[];
}


/** 重複卡彈窗左側立繪框（436×610） */
export const DUPLICATE_HERO_PORTRAIT_SPEC: PortraitFrameSpec = { ...PORTRAIT_FRAME_SPEC, frameWidth: 436, frameHeight: 610, faceHeight: 54, eyeFromTop: 110 };
