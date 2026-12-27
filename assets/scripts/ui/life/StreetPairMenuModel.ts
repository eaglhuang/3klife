/**
 * StreetPairMenuModel.ts — 「點兩人 → 聊天／切磋／吵架／送禮」選單的純邏輯（無 Cocos 依賴，無中文字串）
 * 數值不在這裡算：選項對應的好感變化由 GameSession.applyFriendshipAction（友誼行為表）結算。
 * 文字 fallback 不放這裡（見 cocos/ 檔）。
 */

export type PairAction = 'chat' | 'spar' | 'quarrel' | 'gift' | 'propose';
export type PairRelationKind = 'stranger' | 'friend' | 'rival';

export interface PairRelationConfig {
    /** 好感 >= 此值 → friend（知己） */
    friendThreshold: number;
    /** 好感 <= 此值 → rival（宿敵）；暫定 -20（好感預設 0、範圍到 -100；待總 PM 最後裁定，可回退） */
    rivalThreshold: number;
}

export const PAIR_RELATION_DEFAULT_CONFIG: Readonly<PairRelationConfig> = Object.freeze({
    friendThreshold: 70,
    rivalThreshold: -20,
});

export interface PairMenuContext {
    hasGift: boolean;
}

/** 通用符號，不依賴字型 */
export const PAIR_ACTION_ICON: Readonly<Record<PairAction, string>> = Object.freeze({
    chat: '♥',
    spar: '⚔',
    quarrel: '✖',
    gift: '☺',
    propose: '♡',
});

/**
 * 選單選項對應的既有友誼行為（friendship-action-weights.json，經 GameSession.applyFriendshipAction 結算）。
 * 數值、每季上限與性格倍率全由該表決定，這裡不自訂；沒有現成行為的選項（gift）不列入，選單不顯示。
 */
export const PAIR_ACTION_FRIENDSHIP_ID: Readonly<Partial<Record<PairAction, string>>> = Object.freeze({
    chat: 'dialogue_choice_warm',
    spar: 'idle_proposal_pair',
    quarrel: 'dialogue_choice_harsh',
});

/**
 * 選單選項要套用的好感行為 id（經 GameSession.applyFriendshipAction 結算）。
 * 裁定：宿敵相遇只鬥嘴，不扣好感 → rival 的 quarrel 回 null（呼叫端不套用、不顯示數值）；
 * 其他關係與其他動作照 PAIR_ACTION_FRIENDSHIP_ID。沒有現成行為的動作（gift）也回 null。
 */
export function pairPickFriendshipId(act: PairAction, kind: PairRelationKind): string | null {
    if (act === 'quarrel' && kind === 'rival') return null;
    return PAIR_ACTION_FRIENDSHIP_ID[act] ?? null;
}

/**
 * 丟到人旁的選單額外給的項目（由呼叫端依既有條件算）。
 *  - gift：送禮（走 openStreetGift，不經好感行為表）；宿敵仍不給（availableActions 規則）
 *  - propose：提親（走 openProposal；呼叫端負責成年與提親條件）
 */
export interface PairOffers {
    gift: boolean;
    propose: boolean;
}

export const NO_PAIR_OFFERS: Readonly<PairOffers> = Object.freeze({ gift: false, propose: false });

/**
 * 實際要顯示的選項：availableActions 去掉沒有現成好感行為的項目（送禮除外，由 offers.gift 決定），
 * 再依 offers.propose 接上提親。不給 offers 時與舊版相同（沒有送禮、提親）。
 */
export function menuActions(kind: PairRelationKind, offers: Partial<PairOffers> = {}): PairAction[] {
    const base = availableActions(kind, { hasGift: !!offers.gift })
        .filter(a => a === 'gift' || PAIR_ACTION_FRIENDSHIP_ID[a] !== undefined);
    return offers.propose ? [...base, 'propose'] : base;
}

/** 依關係值回圖示類型（邊界值含在內：== friendThreshold 為 friend，== rivalThreshold 為 rival） */
export function relationKindOf(
    relationValue: number,
    cfg: Readonly<PairRelationConfig> = PAIR_RELATION_DEFAULT_CONFIG,
): PairRelationKind {
    if (relationValue >= cfg.friendThreshold) return 'friend';
    if (relationValue <= cfg.rivalThreshold) return 'rival';
    return 'stranger';
}

/** 選單可用項目（順序即選單順序）；無禮物時不給 gift */
export function availableActions(kind: PairRelationKind, ctx: PairMenuContext): PairAction[] {
    const actions: PairAction[] = kind === 'rival'
        ? ['quarrel', 'spar']
        : ['chat', 'spar', 'gift'];
    return ctx.hasGift ? actions : actions.filter(a => a !== 'gift');
}
