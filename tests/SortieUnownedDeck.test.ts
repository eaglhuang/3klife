/**
 * SortieUnownedDeck（r56 N3）— 卡組裡「選卡視窗看不到的卡」（玩家沒持有、又不在預設候選內）
 * 進編制頁時要移出；空位照補卡規則補；新玩家預設四張不被誤清。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { SortieSetupController, type SortieDeckCardInfo } from '../assets/scripts/ui/core/SortieSetupController';
import { parsePreBattleWeights, type PreBattleWeights } from '../assets/scripts/core/systems/PreBattleRecommend';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { isTallyCardPendingEffect } from '../assets/scripts/ui/shared/TallyPendingEffect';
import { PLAYER_DECK_MAX_SIZE } from '../assets/scripts/core/services/PlayerDeckRules';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function loadWeights(): PreBattleWeights {
    const file = path.resolve(__dirname, '../assets/resources/data/prebattle-recommend-weights.json');
    return parsePreBattleWeights(JSON.parse(fs.readFileSync(file, 'utf8')));
}

const officer = (id: string, name: string, extra: Partial<GeneralConfig> = {}): GeneralConfig => ({
    id, name, faction: 'player', age: 25, hp: 1000, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 50, ...extra,
} as unknown as GeneralConfig);

async function session(): Promise<GameSession> {
    const s = new GameSession(7);
    s.setRosterStore(new InMemoryRosterStore([
        officer('cao-cao', '曹操', { lea: 95 }),
        officer('xun-yu', '荀彧', { int: 95, pol: 90 }),
        officer('cao-ren', '曹仁', { lea: 85, pol: 50 }),
    ]));
    assert.isTrue(await s.setLeadGeneral('cao-cao'));
    return s;
}

function catalogCards(): SortieDeckCardInfo[] {
    return Array.from(buildTallyCardCatalog().values()).map((c) => ({ cardId: c.tacticId ?? '', name: c.unitName, unitType: c.unitType, rarity: c.rarity, battleSkillId: c.battleSkillId }));
}

function ownedView(s: GameSession, owned: string[]): GameSession {
    const map = Object.fromEntries(owned.map((id, i) => [`u${i}`, { templateId: id }]));
    return Object.create(s, { tallyCards: { get: () => map } }) as GameSession;
}

/** 選卡視窗的候選池（與 SortieSetupController._deckPool 同一判定：預設前四張 ∪ 持有） */
function visiblePool(cards: SortieDeckCardInfo[], owned: string[]): Set<string> {
    return new Set([...cards.slice(0, PLAYER_DECK_MAX_SIZE).map((c) => c.cardId), ...owned]);
}

export function createSortieUnownedDeckSuite(): TestSuite {
    const suite = new TestSuite('SortieUnownedDeck（未持有且選卡視窗看不到的卡，進編制頁移出）');
    const weights = loadWeights();

    suite.test('T1 舊檔卡組帶 2 張未持有：進頁後沒有未持有卡、卡組每張都在候選池、張數補滿', async () => {
        const s = await session();
        const cards = catalogCards();
        const nonDefault = cards.slice(PLAYER_DECK_MAX_SIZE).filter((c) => !isTallyCardPendingEffect({ battleSkillId: c.battleSkillId })).map((c) => c.cardId);
        // 持有：非預設的前 4 張可用卡；未持有：候選池外的另外 2 張
        const owned = nonDefault.slice(0, 4);
        const unowned = nonDefault.slice(4, 6);
        assert.equals(2, unowned.length, '目錄要有足夠的候選外卡');
        const usable = owned[0];
        await s.setDeck([unowned[0], unowned[1], usable], cards.map((c) => c.cardId));
        const sess = ownedView(s, owned);
        const ctrl = new SortieSetupController({ session: sess as never, prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards } });
        ctrl.open();
        const pool = visiblePool(cards, owned);
        assert.isFalse(sess.deck.some((id) => unowned.includes(id)), '未持有卡要被移出');
        assert.isTrue(sess.deck.every((id) => pool.has(id)), '卡組每張都在候選池內');
        assert.equals(PLAYER_DECK_MAX_SIZE, sess.deck.length, '空位要補滿');
        assert.isTrue(sess.deck.includes(usable), '持有的可用卡要留著');
        assert.isTrue(ctrl.deckSlotCards().every((c) => c !== null), '四個槽都有卡');
    });

    suite.test('T2 全持有：進頁後卡組不變', async () => {
        const s = await session();
        const cards = catalogCards();
        const defaults = cards.slice(0, PLAYER_DECK_MAX_SIZE).map((c) => c.cardId);
        const nonDefault = cards.slice(PLAYER_DECK_MAX_SIZE).filter((c) => !isTallyCardPendingEffect({ battleSkillId: c.battleSkillId })).map((c) => c.cardId);
        const deck = [nonDefault[0], nonDefault[1], defaults[0], defaults[1]];
        await s.setDeck(deck, cards.map((c) => c.cardId));
        const sess = ownedView(s, [...deck, nonDefault[2]]);
        const ctrl = new SortieSetupController({ session: sess as never, prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards } });
        ctrl.open();
        assert.equals(deck.join(','), sess.deck.join(','));
    });

    suite.test('T3 新玩家第一戰：進頁後四張預設保留，卡組不變', async () => {
        const s = await session();
        const cards = catalogCards();
        const defaults = cards.slice(0, PLAYER_DECK_MAX_SIZE).map((c) => c.cardId);
        await s.setDeck(defaults, cards.map((c) => c.cardId));
        const sess = ownedView(s, []);
        const ctrl = new SortieSetupController({ session: sess as never, prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards } });
        ctrl.open();
        assert.equals(defaults.join(','), sess.deck.join(','));
    });

    return suite;
}
