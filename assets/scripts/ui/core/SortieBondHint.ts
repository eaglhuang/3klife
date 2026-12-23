import { bestBondPairOf, bondRosterOf, isBondMoraleBattle } from '../../core/systems/BondMoraleBonus';

/** 編組畫面「羈絆士氣」提示總開關（總PM 之後要開再改成 true）；預設關閉＝完全不顯示 */
export const BOND_MORALE_HINT_ENABLED = false;

export const BOND_HINT_LINE_KEY = 'sortie.bondMorale.line';
export const BOND_HINT_PAIR_KEY = 'sortie.bondMorale.pair';
export const BOND_HINT_INEFFECTIVE_KEY = 'sortie.bondMorale.ineffective';
export const BOND_HINT_INEFFECTIVE_ZH = '此戰場不生效';

export interface SortieBondHint {
    visible: boolean;
    /** 不生效戰場：整行灰掉，不顯示 +N */
    grayed: boolean;
    bonus: number;
    /** 好感最高那一對的武將 id（點開小面板用）；沒有時 null */
    pair: [string, string] | null;
    lineKey: string;
    ineffectiveKey: string | null;
}

const HIDDEN: SortieBondHint = { visible: false, grayed: false, bonus: 0, pair: null, lineKey: BOND_HINT_LINE_KEY, ineffectiveKey: null };

/** 與 BattleSceneLoader.configureBondMorale 同一名單（主將＋副將＋軍師）、同一個純函式算加成 */
export function sortieBondHintOf(
    enabled: boolean,
    battleKind: string | null | undefined,
    commanderId: string | null | undefined,
    deputyId: string | null | undefined,
    strategistId: string | null | undefined,
    pairValue: (a: string, b: string) => number,
): SortieBondHint {
    if (!enabled) return HIDDEN;
    const best = bestBondPairOf(bondRosterOf(commanderId, deputyId, strategistId), pairValue);
    if (best.bonus <= 0) return HIDDEN;
    if (!isBondMoraleBattle(battleKind)) {
        return { visible: true, grayed: true, bonus: 0, pair: best.pair, lineKey: BOND_HINT_LINE_KEY, ineffectiveKey: BOND_HINT_INEFFECTIVE_KEY };
    }
    return { visible: true, grayed: false, bonus: best.bonus, pair: best.pair, lineKey: BOND_HINT_LINE_KEY, ineffectiveKey: null };
}
