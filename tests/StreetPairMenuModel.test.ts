/**
 * StreetPairMenuModel.test.ts — 兩人互動選單純邏輯單元測試
 * 數值由友誼行為表結算（GameSession.applyFriendshipAction），這裡不再測自算的 delta。
 */
import { TestSuite, assert } from './TestRunner';
import {
    availableActions, menuActions, PAIR_ACTION_FRIENDSHIP_ID, PAIR_ACTION_ICON, PAIR_RELATION_DEFAULT_CONFIG, pairPickFriendshipId, relationKindOf,
} from '../assets/scripts/ui/life/StreetPairMenuModel';
import weightsJson from '../assets/resources/data/friendship-action-weights.json';

export function createStreetPairMenuModelSuite(): TestSuite {
    const suite = new TestSuite('StreetPairMenuModel (線2 第一步)');

    suite.test('門檻：friend 邊界 70 含在內，69 不是', () => {
        assert.equals('friend', relationKindOf(70));
        assert.equals('friend', relationKindOf(100));
        assert.equals('stranger', relationKindOf(69));
    });

    suite.test('門檻：rival 邊界 -20 含在內，-19 不是；好感 0＝普通', () => {
        assert.equals('rival', relationKindOf(-20));
        assert.equals('rival', relationKindOf(-100));
        assert.equals('stranger', relationKindOf(-19));
        assert.equals('stranger', relationKindOf(0));
    });

    suite.test('好感預設 0 的新武將是普通關係，選單有聊天', () => {
        assert.equals('stranger', relationKindOf(0));
        assert.isTrue(menuActions(relationKindOf(0)).indexOf('chat') >= 0);
    });

    suite.test('門檻：預設 70／-20（暫定，待總 PM 最後裁定）', () => {
        assert.equals(70, PAIR_RELATION_DEFAULT_CONFIG.friendThreshold);
        assert.equals(-20, PAIR_RELATION_DEFAULT_CONFIG.rivalThreshold);
    });

    suite.test('門檻：可注入自訂 cfg', () => {
        const cfg = { friendThreshold: 10, rivalThreshold: -10 };
        assert.equals('friend', relationKindOf(10, cfg));
        assert.equals('rival', relationKindOf(-10, cfg));
        assert.equals('stranger', relationKindOf(9, cfg));
    });

    suite.test('選單：stranger 有聊天／切磋／送禮（有禮物）', () => {
        assert.equals('chat,spar,gift', availableActions('stranger', { hasGift: true }).join(','));
    });

    suite.test('選單：friend 有聊天／切磋／送禮（有禮物）', () => {
        assert.equals('chat,spar,gift', availableActions('friend', { hasGift: true }).join(','));
    });

    suite.test('選單：rival 只有吵架／切磋', () => {
        assert.equals('quarrel,spar', availableActions('rival', { hasGift: true }).join(','));
        assert.equals('quarrel,spar', availableActions('rival', { hasGift: false }).join(','));
    });

    suite.test('選單：無禮物時任何關係都不給 gift', () => {
        for (const kind of ['stranger', 'friend', 'rival'] as const) {
            assert.isFalse(availableActions(kind, { hasGift: false }).includes('gift'), kind);
        }
        assert.equals('chat,spar', availableActions('stranger', { hasGift: false }).join(','));
        assert.equals('chat,spar', availableActions('friend', { hasGift: false }).join(','));
    });

    suite.test('選單：實際顯示項目不含沒有現成好感行為的送禮', () => {
        assert.equals('chat,spar', menuActions('stranger').join(','));
        assert.equals('chat,spar', menuActions('friend').join(','));
        assert.equals('quarrel,spar', menuActions('rival').join(','));
        assert.isTrue(PAIR_ACTION_FRIENDSHIP_ID.gift === undefined);
    });

    suite.test('選單：每個顯示項目都對應友誼行為表內的 id', () => {
        const ids = (weightsJson as unknown as { actions: { actionId: string }[] }).actions.map(a => a.actionId);
        for (const k of ['stranger', 'friend', 'rival'] as const) {
            for (const a of menuActions(k)) assert.isTrue(ids.includes(PAIR_ACTION_FRIENDSHIP_ID[a] as string), a);
        }
    });

    suite.test('圖示：每個選項都有通用符號（不依字型）', () => {
        assert.equals('♥', PAIR_ACTION_ICON.chat);
        assert.equals('⚔', PAIR_ACTION_ICON.spar);
        assert.equals('✖', PAIR_ACTION_ICON.quarrel);
        assert.equals('☺', PAIR_ACTION_ICON.gift);
    });

    suite.test('丟到人旁：給送禮時 stranger／friend 選單含 gift，順序在切磋之後', () => {
        assert.equals('chat,spar,gift', menuActions('stranger', { gift: true }).join(','));
        assert.equals('chat,spar,gift', menuActions('friend', { gift: true }).join(','));
    });

    suite.test('丟到人旁：宿敵不給送禮（沿用 availableActions 規則）', () => {
        assert.equals('quarrel,spar', menuActions('rival', { gift: true }).join(','));
    });

    suite.test('丟到人旁：給提親時接在最後；不給就沒有', () => {
        assert.equals('chat,spar,gift,propose', menuActions('stranger', { gift: true, propose: true }).join(','));
        assert.equals('chat,spar,propose', menuActions('stranger', { propose: true }).join(','));
        assert.isFalse(menuActions('stranger', { gift: true, propose: false }).includes('propose'));
    });

    suite.test('丟到人旁：不給 offers 時與舊版相同（沒有送禮、提親）', () => {
        assert.equals('chat,spar', menuActions('stranger').join(','));
        assert.equals('chat,spar', menuActions('stranger', {}).join(','));
    });

    suite.test('圖示：提親有通用符號', () => {
        assert.equals('♡', PAIR_ACTION_ICON.propose);
    });

    suite.test('鬥嘴：宿敵相遇的 quarrel 不套用好感（回 null）', () => {
        assert.isTrue(pairPickFriendshipId('quarrel', 'rival') === null);
    });

    suite.test('鬥嘴：非宿敵的 quarrel 仍是 dialogue_choice_harsh', () => {
        assert.equals('dialogue_choice_harsh', pairPickFriendshipId('quarrel', 'stranger') as string);
        assert.equals('dialogue_choice_harsh', pairPickFriendshipId('quarrel', 'friend') as string);
    });

    suite.test('鬥嘴：宿敵的 spar 與其他動作不變', () => {
        assert.equals('idle_proposal_pair', pairPickFriendshipId('spar', 'rival') as string);
        assert.equals('idle_proposal_pair', pairPickFriendshipId('spar', 'stranger') as string);
        assert.equals('dialogue_choice_warm', pairPickFriendshipId('chat', 'stranger') as string);
        assert.equals('dialogue_choice_warm', pairPickFriendshipId('chat', 'friend') as string);
        assert.isTrue(pairPickFriendshipId('gift', 'friend') === null);
    });

    return suite;
}
