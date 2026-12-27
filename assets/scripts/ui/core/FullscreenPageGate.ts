/**
 * 全畫面頁（學府入學／修業）開啟時，大廳浮層與日報、季報要讓位，關閉後再回來。
 * 節點名單與判斷獨立成純函式，不依賴 cc，方便單元測試。
 *
 * 事故（12/09 整合截圖）：修業畫面開著時，首年目標面板與榮譽牆仍蓋在上方；
 * 從 qa 直入或修業入口進入時，三國日報與季報又先蓋住畫面。
 */

/** 會蓋住大廳、需要整頁顯示的宿主（學府入學、修業、內政、出征編制、轉蛋）；名稱與 LobbyScene 掛載時的節點名一致 */
export const FULLSCREEN_PAGE_NODE_NAMES: ReadonlySet<string> = new Set([
    'AcademyEnrollHost',
    'DomesticHost',
    'SortieSetupHost',
    'GachaHost',
    'NurtureFlowHost',
]);

/** 全畫面頁開啟時要暫時隱藏的大廳浮層（首年目標面板、榮譽牆全頁與入口；入口名同 LobbyEntryButtons 的 HONOR_WALL_ENTRY_NODE_NAME） */
export const LOBBY_OVERLAY_NODE_NAMES: readonly string[] = [
    'Year1GoalsHost',
    'HonorWallHost',
    'HonorWallEntry',
    'TodayThreeHost',
    'BtnMindMailbox', // 季報信箱入口：出征編制等整頁開著時不蓋住按鈕（issue #5091）
];

export interface NamedActiveNode {
    readonly name: string;
    readonly activeInHierarchy: boolean;
}

/** 任一全畫面頁節點在畫面上顯示中，就視為全畫面頁開啟 */
export function isFullscreenPageOpen(children: ReadonlyArray<NamedActiveNode>): boolean {
    return children.some((child) => FULLSCREEN_PAGE_NODE_NAMES.has(child.name) && child.activeInHierarchy);
}

/** 節點名是否為需要監看的全畫面頁宿主 */
export function isFullscreenPageNode(name: string): boolean {
    return FULLSCREEN_PAGE_NODE_NAMES.has(name);
}

/**
 * 其他會蓋在大廳上的面板與彈窗（PROG-2-12383）：開著時首年目標卡、今天三件事小卡收起，武將登場小劇場延後。
 * 與 FULLSCREEN_PAGE_NODE_NAMES 的差別：這些開著時不延後日報與季報。
 * 新增面板時要把宿主名加進這裡、FULLSCREEN_PAGE_NODE_NAMES 或 LOBBY_BASE_NODE_NAMES 其中之一（測試會擋漏登記）。
 */
export const LOBBY_PANEL_NODE_NAMES: ReadonlySet<string> = new Set([
    'AcademyEventHost', 'AcademyGraduationHost', 'AcademyInterruptHost', 'AcademyMidtermHost', 'AcademyProgressReviewHost', 'AcademySummerEventHost',
    'AcademySupportFormationHost', 'AcademyTacticReplaceHost', 'BattleReviewHost', 'BloodlineMirrorAscensionHost',
    'BloodlineMirrorAwakeningHost', 'BloodlineMirrorLoadingHost', 'BloodlineMirrorUnownedHost',
    'BloodlineVignetteHost', 'BondingProposalHost', 'BondingSetupHost', 'CharacterDs3Host', 'ChildGrowthPopupHost',
    'ClanShrineHost', 'DailyReportHost', 'DaughterRouteHost', 'DestinyPoolHost', 'DestinyShopHost',
    'DuplicatePullPopupHost', 'EliteTroopCodexComposite', 'ExtremeTaskHost', 'FactorFeedbackHost',
    'GeneralDetailComposite', 'GeneralDetailScreen', 'GeneralJournalHost', 'GeneralListPanel', 'GeneralVersionGalleryHost',
    'GovernorHallHost', 'GraduationRecordHost', 'HallBoardHost', 'HonorWallHost', 'InitialShowcaseHost',
    'ItemBagHost', 'JealousyPopupHost', 'JobChangeHost', 'JournalHubHost', 'KaimengHost', 'LineageMilestoneHost',
    'LobbyLeaderboardComposite', 'LobbyMissionDetailDialogComposite', 'LobbyRankingBoardHost',
    'MarriageProposalHost', 'MentorBorrowHost', 'MentorCardDetailHost', 'MentorHoldingsHost', 'MercenaryPanelHost',
    'MissionBoardScreen', 'MissionDetailScreen', 'MissionRunningScreen', // 任務榜、詳情、進行中（掛在大廳節點下，全螢幕時首年目標條收起）
    'OathHallHost', 'OnboardingTutorialHost', 'OpeningIntroHost', 'OpeningOfferHost', 'PrisonerPopupHost', 'QuickSortieHost',
    'RankUnlockPopupHost', 'RedFaceShowcaseHost', 'RelationGraphHost', 'RetireReviewHost',
    'RivalDiplomacyHost', 'SageOracleHost', 'SandtableTerritoryComposite', 'ScoutPanelHost', 'SeasonChronicleHost',
    'SeasonEventHost', 'SeasonStoryHost', 'SeasonPassHost', 'SeasonReportComposite', 'ShopMainHost', 'SpiritCardDetailHost',
    'SpiritCodexHost', 'SpiritFamilyOverviewHost', 'TournamentHost', 'UltimateCodexHost', 'WarehouseHost',
    'SettingsAboutModal', 'PortraitMenuHost', // 設定（含重新開始確認）與「更多」整頁：節點名不是 Page 結尾
    'WishAltarHost', 'WorldMapPanel', 'YearEndCeremonyHost', 'YearReportHost', 'YouthPickHost',
]);

/** 大廳本體與常駐元件：不算面板，開著時目標卡照常顯示 */
export const LOBBY_BASE_NODE_NAMES: ReadonlySet<string> = new Set([
    'LobbyHallHost', 'LobbyMainHost', 'CityHubHost', 'LeadSelectHost', 'DeckSelectHost',
    'NetworkStatusHost', 'Year1GoalsHost', 'TodayThreeHost',
    // 諸侯來訪宿主常駐啟用（排程掛在上面），開關的是它底下的面板，不能拿宿主判斷是否開著
    'LordInteractionHost',
]);

/** 節點是否為會蓋住大廳的面板（含全畫面頁） */
export function isLobbyPanelNode(name: string): boolean {
    return name === STREET_PAGE_NODE || FULLSCREEN_PAGE_NODE_NAMES.has(name) || LOBBY_PANEL_NODE_NAMES.has(name) || isUxPageNodeName(name);
}

/**
 * coreux 新畫面（UxPage 撐滿畫面）節點名都以 Page 或 Panel 結尾（BagPage、WarehousePage、DiplomacyPage、MindMailboxPanel…），
 * 新增時不用再登記名單；開著就算整頁開啟（第 12 版修錯 5：目標條浮在背包、倉庫、外交頁上面）。
 */
export function isUxPageNodeName(name: string): boolean {
    return /(Page|Pages)$/.test(name) || name === 'MindMailboxPanel';
}

/** 任一面板（含全畫面頁）顯示中：首年目標卡要收起、小劇場要延後 */
export function isLobbyPanelOpen(children: ReadonlyArray<NamedActiveNode>): boolean {
    return children.some((child) => isLobbyPanelNode(child.name) && child.activeInHierarchy);
}

/*
 * 大廳子頁：開著時大廳整個藏起（底欄、引導、浮層），新彈窗排隊到回大廳，關掉就還原。
 * 新頁要用：節點名以 Page／Pages 結尾、掛在大廳節點或 Canvas 下就自動生效；
 * 其他名字的整頁宿主加進 FULLSCREEN_PAGE_NODE_NAMES。
 */
/** 名字以 Page 結尾、其實是蓋在大廳上的窗：日報（當子頁會自己把自己關掉）、頓悟小卡 */
const PAGE_NAMED_POPUPS: ReadonlySet<string> = new Set(['DailyDispatchPage', 'EpiphanyCardPage']);

/** 大街整層（LifeStreetEntry 掛的節點名），關閉時整個銷毀 */
const STREET_PAGE_NODE = 'StreetLayer';

export function isLobbySubpageNode(name: string): boolean {
    return !PAGE_NAMED_POPUPS.has(name) && (name === STREET_PAGE_NODE || FULLSCREEN_PAGE_NODE_NAMES.has(name) || /(Page|Pages)$/.test(name));
}

export function isLobbySubpageOpen(children: ReadonlyArray<NamedActiveNode>): boolean {
    return children.some((child) => child.activeInHierarchy && isLobbySubpageNode(child.name));
}

/** 這些子頁自己會出獎勵與劇情卡（內政快進還會等卡片看完），不擋彈窗 */
const POPUPS_PASS: ReadonlySet<string> = new Set(['DomesticHost']);

export function holdsLobbyPopups(children: ReadonlyArray<NamedActiveNode>): boolean {
    return children.some((child) => child.activeInHierarchy && isLobbySubpageNode(child.name) && !POPUPS_PASS.has(child.name));
}

/** 提示也先收著的子頁（培育、入學）；其他子頁靠提示回報操作結果，照常出 */
const TOASTS_HELD: ReadonlySet<string> = new Set(['AcademyEnrollHost', 'NurtureFlowHost', 'NurtureHubPage']);

export function holdsLobbyToasts(children: ReadonlyArray<NamedActiveNode>): boolean {
    // 修業頁自己管提示（演出時收、平常要看得到操作回饋），開著時大廳這邊放手
    if (children.some((child) => child.activeInHierarchy && child.name === 'AcademySessionPage')) return false;
    return children.some((child) => child.activeInHierarchy && TOASTS_HELD.has(child.name));
}
