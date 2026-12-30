/**
 * AllyAidWorld — 把勢力世界整理成盟軍求援面板要的盟友清單（純邏輯，不依賴 cc）
 *
 * 規格：doc_spec_1596 §4.3、§5.8（名冊挑人）、§14.6-D（出征編制右上邀請入口）。
 * 盟友＝已結盟（allied）且未滅亡的勢力；名冊取逐將名冊（officerRoster），總戰力用五項基礎數值加總；
 * 個性沿用 lord-personality.json（askHelpTraitsOf，缺值 50）。
 */
import type { NationState } from '../RivalNations';
import { askHelpTraitsOf } from '../AllyAidAskHelp';
import type { AidOfficer } from '../AllyAidDecision';
import type { AllyAidRequestAlly } from './AllyAidRequestPanel';
import { TroopType } from '../../../shared/CommonEnums';

/** 逐將名冊 → 求援挑人用名冊（power＝基礎數值加總；blocked 預設 false，占用由呼叫端另行標記） */
export function allyOfficersOf(nation: Pick<NationState, 'officerRoster'>, blockedIds: ReadonlySet<string> = new Set()): AidOfficer[] {
    return (nation.officerRoster?.officers ?? []).map((o) => ({
        generalId: o.generalId,
        power: Object.values(o.baseStats).reduce((sum, v) => sum + (v ?? 0), 0),
        blocked: blockedIds.has(o.generalId),
    }));
}

/** 目前所有可邀請的盟友（已結盟、未滅亡） */
export function buildAllyAidAllies(
    nations: readonly NationState[],
    nameOf: (nationId: string) => string,
    blockedIds: ReadonlySet<string> = new Set(),
): AllyAidRequestAlly[] {
    return nations
        .filter((n) => n.allied && !n.fallen)
        .map((n) => ({
            nationId: n.id,
            name: nameOf(n.id),
            nation: {
                nationId: n.id,
                relation: n.relation,
                personality: askHelpTraitsOf(n.id),
                troops: n.troops,
                busyAtWar: n.atWar,
                recentLoss: false,
                pestersThisSeason: 0,
                officers: allyOfficersOf(n, blockedIds),
            },
        }));
}

/** 回覆的兵種字串 → 戰場兵種；認不得就用步兵 */
export function allyTroopTypeOf(raw: string | undefined): TroopType {
    const hit = (Object.values(TroopType) as string[]).find((v) => v === raw?.toLowerCase());
    return (hit as TroopType | undefined) ?? TroopType.Infantry;
}

/** 戰後結算的勝負事實（總 PM 12/12 定案）：贏＝立功、severity 0；輸＝不立功、severity 0.5 */
export function allyAidResultFacts(result: 'win' | 'lose' | 'cancelled'): { merit: boolean; severity: number } {
    return result === 'win' ? { merit: true, severity: 0 } : { merit: false, severity: result === 'lose' ? 0.5 : 0 };
}
