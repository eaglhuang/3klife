// @spec-source → 大街環形選單規格（12/26）第二節：關係從現有資料判定
/**
 * StreetTalkGameAdapter — 把 GameSession／FriendshipService 接成 StreetTalkService 的關係來源（只讀）。
 * - 夫妻＝家族名冊 kind 'spouse'；自己的孩子＝親生或收養（家臣之子不算）。
 * - 結拜：現有盟約（swornPacts）只在武將之間，沒有「玩家與武將結拜」的資料，這裡不判。
 */
import { createGameDialogueStateSource, type DialogueSessionView } from './GameDialogueStateSource';
import type { DialogueEventLog, DialogueStateSource } from './DialogueContextBuilder';
import type { FriendshipService } from '../services/FriendshipService';
import { personalityTypeOf } from '../mind/MindRules';
import { STREET_SEASONS, type StreetEnvironment, type StreetKinship, type StreetRelationFacts } from './StreetTalkService';

export interface StreetTalkSessionView {
    readonly familyHost: { readonly service: { members(): ReadonlyArray<{ personId: string; kind: string }> } };
    isAdultGeneral(generalId: string): boolean;
    isAdultHousehold(): boolean;
}

export function createStreetRelationSource(
    session: StreetTalkSessionView, friendshipOf: (generalId: string) => number,
): (generalId: string) => StreetRelationFacts {
    return (generalId) => {
        const member = session.familyHost.service.members().find((m) => m.personId === generalId);
        const kinship: StreetKinship = member?.kind === 'spouse' ? 'spouse' : member?.kind === 'biological' || member?.kind === 'adopted' ? 'child' : null;
        return { friendship: friendshipOf(generalId), kinship, adult: session.isAdultHousehold() && session.isAdultGeneral(generalId) };
    };
}

/** 季節取遊戲曆（1～4＝春夏秋冬）；時段取裝置鐘點（遊戲內沒有時段） */
export function createStreetEnvironmentSource(
    session: { readonly gameTime: { readonly currentSeason: number } }, hourOf: () => number = () => new Date().getHours(),
): () => StreetEnvironment {
    return () => {
        const hour = hourOf();
        const period = hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 17 ? 'noon' : hour >= 17 && hour < 21 ? 'evening' : 'night';
        return { season: STREET_SEASONS[session.gameTime.currentSeason - 1], period };
    };
}

export interface StreetDialogueSessionView extends DialogueSessionView {
    /** generals.json 的原型（他國訪客不在名冊） */
    adultTemplateOf(generalId: string): { id: string; gender?: string; age?: number } | undefined;
}

/**
 * 大街用的狀態來源：名冊內照 createGameDialogueStateSource；不在名冊的訪客用 generals 原型推性格與性別年齡，
 * 心情固定 NORMAL（沒有心智紀錄）、交情讀玩家友誼。
 */
export function createStreetDialogueStateSource(
    session: StreetDialogueSessionView, friendship: () => FriendshipService, log: DialogueEventLog,
): DialogueStateSource {
    const base = createGameDialogueStateSource(session, friendship, log);
    const visitor = (id: string) => (session.roster.some((g) => g.id === id) ? undefined : session.adultTemplateOf(id));
    return {
        ...base,
        personalityOf: (id) => {
            const t = visitor(id);
            return t ? personalityTypeOf(t as unknown as Parameters<typeof personalityTypeOf>[0]) : base.personalityOf(id);
        },
        voiceOf: (id) => {
            const t = visitor(id);
            return t ? { gender: t.gender, age: t.age } : base.voiceOf?.(id);
        },
        mindMoodOf: (id) => (visitor(id) ? 'NORMAL' : base.mindMoodOf(id)),
        friendshipOf: (id, target) => (visitor(id) && target.kind === 'player' ? friendship().get(id) : base.friendshipOf(id, target)),
    };
}
