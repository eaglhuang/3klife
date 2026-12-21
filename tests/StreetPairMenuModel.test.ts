/**
 * StreetPairMenuModel.test.ts — 兩人互動選單純邏輯單元測試
 */
import { TestSuite, assert } from './TestRunner';
import {
    applyPairAction, availableActions, PAIR_RELATION_DEFAULT_CONFIG, relationKindOf,
} from '../assets/scripts/ui/life/StreetPairMenuModel';

const constRng = (v: number) => () => v;

export function createStreetPairMenuModelSuite(): TestSuite {
    const suite = new TestSuite('StreetPairMenuModel (線2 第一步)');

    suite.test('門檻：friend 邊界 +30 含在內，29 為 stranger', () => {
        assert.equals('friend', relationKindOf(30));
        assert.equals('friend', relationKindOf(100));
        assert.equals('stranger', relationKindOf(29));
    });

    suite.test('門檻：rival 邊界 -30 含在內，-29 為 stranger', () => {
        assert.equals('rival', relationKindOf(-30));
        assert.equals('rival', relationKindOf(-100));
        assert.equals('stranger', relationKindOf(-29));
    });

    suite.test('門檻：0 為 stranger；預設門檻為 ±30', () => {
        assert.equals('stranger', relationKindOf(0));
        assert.equals(30, PAIR_RELATION_DEFAULT_CONFIG.friendThreshold);
        assert.equals(-30, PAIR_RELATION_DEFAULT_CONFIG.rivalThreshold);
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
