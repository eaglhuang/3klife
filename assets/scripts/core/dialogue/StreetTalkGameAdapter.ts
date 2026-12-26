// @spec-source → 大街環形選單規格（12/26）第二節：關係從現有資料判定
/**
 * StreetTalkGameAdapter — 把 GameSession／FriendshipService 接成 StreetTalkService 的關係來源（只讀）。
 * - 夫妻＝家族名冊 kind 'spouse'；自己的孩子＝親生或收養（家臣之子不算）。
 * - 結拜：現有盟約（swornPacts）只在武將之間，沒有「玩家與武將結拜」的資料，這裡不判。
 */
import type { StreetKinship, StreetRelationFacts } from './StreetTalkService';

export interface StreetTalkSessionView {
    readonly familyHost: { readonly service: { members(): ReadonlyArray<{ personId: string; kind: string }> } };
    isAdultGeneral(generalId: string): boolean;
}

export function createStreetRelationSource(
    session: StreetTalkSessionView, friendshipOf: (generalId: string) => number,
): (generalId: string) => StreetRelationFacts {
    return (generalId) => {
        const member = session.familyHost.service.members().find((m) => m.personId === generalId);
        const kinship: StreetKinship = member?.kind === 'spouse' ? 'spouse' : member?.kind === 'biological' || member?.kind === 'adopted' ? 'child' : null;
        return { friendship: friendshipOf(generalId), kinship, adult: session.isAdultGeneral(generalId) };
    };
}
