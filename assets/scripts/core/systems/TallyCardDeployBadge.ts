// @spec-source → 戰場UI規格 battle-ui-layout §2.2 卡片狀態（deployState／deployReasonCode）；PROG-2-10583
/**
 * TallyCardDeployBadge — 虎符卡出牌狀態角標判定（純邏輯，不依賴 cc）
 *
 * 規格 deployState：Ready／Selected／FoodShort／CapFull／Downgrade／SetActive／Locked。
 * 本檔只管「卡角要掛哪幾枚小標」；Selected 是拖曳互動態（DeployComposite 管），這裡不判。
 * 判定來源全是既有資料（DeployShortfall、套裝是否成立、鎖定原因），不改任何部署規則。
 *
 * Unity 對照：像把 Animator 的狀態參數整理成 UI 角標的 ViewModel，畫面端只負責畫。
 */
import type { DeployShortfall } from './SortieDeployScripts';

export type TallyDeployState = 'Ready' | 'FoodShort' | 'CapFull' | 'Downgrade' | 'SetActive' | 'Locked' | 'PlainTroops';
export type TallyDeployLockReason = 'SOURCE_PENDING' | 'TALLY_UNEQUIPPED' | 'AI_RESERVED';
export type TallyDeployReasonCode =
    'NONE' | 'FOOD_SHORT' | 'ELITE_CAP_FULL' | 'DOWNGRADE_TO_MILITIA' | TallyDeployLockReason | 'SET_ACTIVE';
export type TallyBadgeTone = 'danger' | 'warn' | 'info' | 'gold' | 'muted';

export interface TallyDeployBadgeTag {
    state: Exclude<TallyDeployState, 'Ready'>;
    /** i18n 鍵（四語系） */
    key: string;
    tone: TallyBadgeTone;
}

export interface TallyDeployBadgeInput {
    /** 該卡兵種目前的出牌缺口；沒有出征帳本時不傳 */
    shortfall?: DeployShortfall | null;
    /** 精銳名額已滿時是否改產普通小兵（規則未裁決，預設 false，見 PR 待裁決） */
    downgradeAllowed?: boolean;
    /** 這張卡所屬的虎符 Set 羈絆目前成立 */
    setActive?: boolean;
    /** 虎符未裝備／來源未結算／AI 保留 */
    lockReason?: TallyDeployLockReason | null;
}

export interface TallyDeployBadgeResult {
    /** 主狀態（優先序：Locked > CapFull／Downgrade > FoodShort > SetActive > Ready） */
    state: TallyDeployState;
    reasonCode: TallyDeployReasonCode;
    /** 要掛在卡角的小標，已依優先序排好；最多四枚的實際顯示張數由畫面端決定 */
    tags: TallyDeployBadgeTag[];
    /** 卡面是否灰態（Locked／FoodShort／CapFull 派不出去） */
    grayed: boolean;
}

const LOCK_KEYS: Record<TallyDeployLockReason, string> = {
    SOURCE_PENDING: 'ui.tally.state.locked.source_pending',
    TALLY_UNEQUIPPED: 'ui.tally.state.locked.unequipped',
    AI_RESERVED: 'ui.tally.state.locked.ai_reserved',
};

export function resolveTallyDeployBadges(input: TallyDeployBadgeInput): TallyDeployBadgeResult {
    const tags: TallyDeployBadgeTag[] = [];
    const sf = input.shortfall ?? null;
    let state = 'Ready' as TallyDeployState;
    let reasonCode: TallyDeployReasonCode = 'NONE';
    const primary = (s: TallyDeployState, r: TallyDeployReasonCode): void => {
        if (state === 'Ready') { state = s; reasonCode = r; }
    };

    // 軍勢不夠扣虎符價、改派普通兵：排第一枚，卡面一定看得到；不改主狀態、不灰卡
    if (sf?.plain) tags.push({ state: 'PlainTroops', key: 'ui.tally.state.plain_troops', tone: 'info' });

    if (input.lockReason) {
        tags.push({ state: 'Locked', key: LOCK_KEYS[input.lockReason], tone: 'muted' });
        primary('Locked', input.lockReason);
    }
    // 精銳名額滿：Cap Full 小標；規則允許降級時另掛降級去向（規格 CapFull／Downgrade）
    if (sf?.eliteCapFull) {
        tags.push({ state: 'CapFull', key: 'ui.tally.state.cap_full', tone: 'warn' });
        primary('CapFull', 'ELITE_CAP_FULL');
        if (input.downgradeAllowed) {
            tags.push({ state: 'Downgrade', key: 'ui.tally.state.downgrade', tone: 'warn' });
            state = 'Downgrade'; reasonCode = 'DOWNGRADE_TO_MILITIA';
        }
    }
    if (sf && (sf.kind === 'food' || sf.kind === 'both')) {
        tags.push({ state: 'FoodShort', key: 'ui.tally.state.food_short', tone: 'danger' });
        primary('FoodShort', 'FOOD_SHORT');
    }
    if (input.setActive) {
        tags.push({ state: 'SetActive', key: 'ui.tally.state.set_active', tone: 'gold' });
        primary('SetActive', 'SET_ACTIVE');
    }
    const blocked = !!input.lockReason || (!!sf && sf.kind !== 'ok');
    // 降級卡仍可操作（改派普通小兵），不灰；其餘派不出去的才灰
    const grayed = blocked && !(state === 'Downgrade');
    return { state, reasonCode, tags, grayed };
}

/**
 * 卡面是否灰（＝不可拖曳）的單一判定：卡列灰遮罩、編制頁灰、拖曳守門都走這裡。
 * 灰 = 停用（isDisabled）、殼戰法待補（pendingEffect），或 resolveTallyDeployBadges 判灰（鎖定、糧草不足、精銳滿且不降級）。
 */
export function isTallyCardGreyed(input: TallyDeployBadgeInput & { isDisabled?: boolean; pendingEffect?: boolean }): boolean {
    if (input.isDisabled || input.pendingEffect) return true;
    return resolveTallyDeployBadges(input).grayed;
}
