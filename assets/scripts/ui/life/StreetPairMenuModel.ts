/**
 * StreetPairMenuModel.ts — 「點兩人 → 聊天／切磋／吵架／送禮」選單的純邏輯（無 Cocos 依賴，無中文字串）
 * 文字 fallback 不放這裡；這裡只給 lineKey，由呼叫端查 i18n。
 */

export type PairAction = 'chat' | 'spar' | 'quarrel' | 'gift';
export type PairRelationKind = 'stranger' | 'friend' | 'rival';

export interface PairRelationConfig {
    /** relationValue >= 此值 → friend */
    friendThreshold: number;
    /** relationValue <= 此值 → rival */
    rivalThreshold: number;
}

export const PAIR_RELATION_DEFAULT_CONFIG: Readonly<PairRelationConfig> = Object.freeze({
    friendThreshold: 30,
    rivalThreshold: -30,
});

export interface PairMenuContext {
    hasGift: boolean;
}

export interface PairActionResult {
    delta: number;
    lineKey: string;
    icon: string;
}

/** 通用符號，不依賴字型 */
export const PAIR_ACTION_ICON: Readonly<Record<PairAction, string>> = Object.freeze({
    chat: '♥',
    spar: '⚔',
    quarrel: '✖',
    gift: '☺',
});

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

/**
 * 套用互動的關係變化量。rng 回傳 [0, 1)。
 * chat +3、gift +8、quarrel -6；spar 基本 +2，rng < 0.5 時為 -1。
 * 本函式不做夾限（clamp），是否超出範圍由呼叫端決定。
 */
export function applyPairAction(
    action: PairAction,
    _relationValue: number,
    rng: () => number,
): PairActionResult {
    let delta: number;
    switch (action) {
        case 'chat':
            delta = 3;
            break;
        case 'gift':
            delta = 8;
            break;
        case 'quarrel':
            delta = -6;
            break;
        case 'spar':
            delta = rng() < 0.5 ? -1 : 2;
            break;
    }
    return { delta, lineKey: `life.pair.${action}`, icon: PAIR_ACTION_ICON[action] };
}
