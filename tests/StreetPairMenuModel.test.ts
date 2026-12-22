/**
 * StreetPairMenuModel.test.ts — 兩人互動選單純邏輯單元測試
 */
import { TestSuite, assert } from './TestRunner';
import {
    applyPairAction, availableActions, menuActions, PAIR_ACTION_FRIENDSHIP_ID, PAIR_RELATION_DEFAULT_CONFIG, relationKindOf,
} from '../assets/scripts/ui/life/StreetPairMenuModel';
import weightsJson from '../assets/resources/data/friendship-action-weights.json';

const constRng = (v: number) => () => v;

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

    suite.test('delta：chat +3', () => {
        assert.equals(3, applyPairAction('chat', 0, constRng(0)).delta);
    });

    suite.test('delta：gift +8', () => {
        assert.equals(8, applyPairAction('gift', 0, constRng(0)).delta);
    });

    suite.test('delta：quarrel -6', () => {
        assert.equals(-6, applyPairAction('quarrel', 0, constRng(0)).delta);
    });

    suite.test('delta：spar rng < 0.5 為 -1', () => {
        assert.equals(-1, applyPairAction('spar', 0, constRng(0)).delta);
        assert.equals(-1, applyPairAction('spar', 0, constRng(0.49)).delta);
    });

    suite.test('delta：spar rng >= 0.5 為 +2（邊界 0.5 含在 +2）', () => {
        assert.equals(2, applyPairAction('spar', 0, constRng(0.5)).delta);
        assert.equals(2, applyPairAction('spar', 0, constRng(0.999)).delta);
    });

    suite.test('delta 不依 relationValue 變動（夾限由呼叫端負責）', () => {
        assert.equals(3, applyPairAction('chat', 100, constRng(0)).delta);
        assert.equals(3, applyPairAction('chat', -100, constRng(0)).delta);
    });

    suite.test('回傳：lineKey 與 icon 對應每個 action', () => {
        const chat = applyPairAction('chat', 0, constRng(0));
        assert.equals('life.pair.chat', chat.lineKey);
        assert.equals('♥', chat.icon);
        assert.equals('⚔', applyPairAction('spar', 0, constRng(0)).icon);
        assert.equals('✖', applyPairAction('quarrel', 0, constRng(0)).icon);
        assert.equals('☺', applyPairAction('gift', 0, constRng(0)).icon);
        assert.equals('life.pair.quarrel', applyPairAction('quarrel', 0, constRng(0)).lineKey);
    });

    return suite;
}
