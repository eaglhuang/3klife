/**
 * AcademyBorrowedDeck.test.ts — 學府入學卡組：把借用卡合併進可選清單（教官系統（支援卡）§L-4）headless 測試
 *
 * Unity 對照：EditMode 測試，逐條驗轉接函式的合併規則（每局上限、羈絆降級、去重、不改輸入）與卡組輸出格式。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    DEFAULT_ACADEMY_BORROW_RULES,
    buildBorrowedSupportCard,
    normalizeAcademyBorrowRules,
    type AcademyBorrowRules,
    type BorrowableGeneralSnapshot,
    type BorrowedSupportCard,
} from '../assets/scripts/core/systems/nurture/AcademyBorrowedSupport';
import {
    ACADEMY_BORROWED_DECK_MAX_PER_RUN,
    buildAcademyEnrollDeck,
    defaultAcademyEnrollSelection,
    mergeBorrowedIntoOptions,
    type AcademyOwnSupportOption,
} from '../assets/scripts/core/systems/nurture/AcademyBorrowedDeck';

const RULES_PATH = path.join(__dirname, '..', 'assets', 'resources', 'data', 'academy-borrow-rules.json');
const JSON_RULES: AcademyBorrowRules = normalizeAcademyBorrowRules(JSON.parse(fs.readFileSync(RULES_PATH, 'utf8')));

const OWN: AcademyOwnSupportOption[] = [
    { uid: 'mentor-GEN_A', displayName: '甲', bond: 4 },
    { uid: 'mentor-GEN_B', displayName: '乙', bond: 2 },
    { uid: 'mentor-GEN_C', displayName: '丙', bond: 1 },
];

function borrowed(ownerId: string, generalId: string, bond: number, turn = 0): BorrowedSupportCard {
    const snap: BorrowableGeneralSnapshot = { ownerId, generalId, displayName: `借-${generalId}`, bond, hintTactics: ['T1'] };
    return buildBorrowedSupportCard(snap, JSON_RULES, turn);
}

export function createAcademyBorrowedDeckSuite(): TestSuite {
    const suite = new TestSuite('AcademyBorrowedDeck');

    suite.test('無借用卡時清單只有自有卡，借用卡為空', () => {
        const list = mergeBorrowedIntoOptions(OWN, [], JSON_RULES);
        assert.equals(3, list.options.length);
        assert.equals(0, list.borrowedCards.length);
        assert.equals(0, list.droppedBorrowedKeys.length);
        assert.isFalse(list.options.some((o) => o.borrowed));
    });

    suite.test('借用卡合併進清單：排在自有卡之後，標記 borrowed，key 為 cardKey', () => {
        const card = borrowed('P_FRIEND', 'GEN_ZHAO', 2);
        const list = mergeBorrowedIntoOptions(OWN, [card], JSON_RULES);
        assert.equals(4, list.options.length);
        const last = list.options[3];
        assert.equals(card.cardKey, last.key);
        assert.isTrue(last.borrowed);
        assert.equals('借-GEN_ZHAO', last.displayName);
        assert.equals(1, list.borrowedCards.length);
        assert.isFalse(list.options[0].borrowed);
    });

    suite.test('每局最多借 1 張：傳入 3 張不同借用卡只保留第一張，其餘列入 dropped', () => {
        assert.equals(1, ACADEMY_BORROWED_DECK_MAX_PER_RUN);
        const cards = [borrowed('P_1', 'G1', 1), borrowed('P_2', 'G2', 1), borrowed('P_3', 'G3', 1)];
        const list = mergeBorrowedIntoOptions(OWN, cards, JSON_RULES);
        assert.equals(1, list.borrowedCards.length);
        assert.equals(cards[0].cardKey, list.borrowedCards[0].cardKey);
        assert.equals(2, list.droppedBorrowedKeys.length);
        assert.equals(cards[1].cardKey, list.droppedBorrowedKeys[0]);
        assert.equals(cards[2].cardKey, list.droppedBorrowedKeys[1]);
    });

    suite.test('maxPerRun 為 0 時借用卡全部不進清單', () => {
        const list = mergeBorrowedIntoOptions(OWN, [borrowed('P_1', 'G1', 1)], JSON_RULES, 0);
        assert.equals(0, list.borrowedCards.length);
        assert.equals(3, list.options.length);
        assert.equals(1, list.droppedBorrowedKeys.length);
    });

    suite.test('羈絆上限依規則檔 bondCap 降級：高於上限者截到上限，未超過者不變', () => {
        const rules = normalizeAcademyBorrowRules({ bondCap: 3 });
        const high = mergeBorrowedIntoOptions(OWN, [buildBorrowedSupportCard({ ownerId: 'P_X', generalId: 'G_HI', displayName: 'h', bond: 9 }, rules, 0)], rules);
        assert.equals(3, high.borrowedCards[0].bond);
        assert.equals(3, high.options[3].bond);
        const low = mergeBorrowedIntoOptions(OWN, [buildBorrowedSupportCard({ ownerId: 'P_X', generalId: 'G_LO', displayName: 'l', bond: 2 }, rules, 0)], rules);
        assert.equals(2, low.borrowedCards[0].bond);
    });

    suite.test('羈絆上限為 0 時借來的卡羈絆為 0（即使原值更高）', () => {
        const zero: AcademyBorrowRules = { ...DEFAULT_ACADEMY_BORROW_RULES, bondCap: 0 };
        const card = buildBorrowedSupportCard({ ownerId: 'P_X', generalId: 'G_Z', displayName: 'z', bond: 5 }, zero, 0);
        const list = mergeBorrowedIntoOptions(OWN, [card], zero);
        assert.equals(0, list.borrowedCards[0].bond);
    });

    suite.test('不合法的借用卡（schema 錯、缺 ownerId）被略過，不算進上限', () => {
        const bad = { ...borrowed('P_BAD', 'G_BAD', 1), schema: 'wrong' } as unknown as BorrowedSupportCard;
        const noOwner = { ...borrowed('', 'G_NO', 1) } as BorrowedSupportCard;
        const good = borrowed('P_GOOD', 'G_GOOD', 1);
        const list = mergeBorrowedIntoOptions(OWN, [bad, noOwner, good], JSON_RULES);
        assert.equals(1, list.borrowedCards.length);
        assert.equals(good.cardKey, list.borrowedCards[0].cardKey);
    });

    suite.test('同一 cardKey 的重複借用卡只保留一張；自有卡空 uid 與重複 uid 去除', () => {
        const card = borrowed('P_1', 'G1', 1);
        const list = mergeBorrowedIntoOptions(
            [...OWN, { uid: '', displayName: '空', bond: 9 }, { uid: 'mentor-GEN_A', displayName: '重複', bond: 9 }],
            [card, card],
            JSON_RULES,
        );
        assert.equals(4, list.options.length);
        assert.equals(1, list.borrowedCards.length);
        assert.equals('甲', list.options[0].displayName);
    });

    suite.test('卡組輸出：自有 5 格依序放入，無效或重複的 uid 留空，超出 5 格的不放入', () => {
        const list = mergeBorrowedIntoOptions(OWN, [], JSON_RULES);
        const deck = buildAcademyEnrollDeck(list, {
            ownUids: ['mentor-GEN_B', 'mentor-GEN_B', 'mentor-NOPE', 'mentor-GEN_A', 'mentor-GEN_C', 'mentor-GEN_A'],
            borrowedKey: null,
        });
        assert.equals(5, deck.ownDeck.length);
        assert.equals('mentor-GEN_B', deck.ownDeck[0]);
        assert.equals(null, deck.ownDeck[1]);
        assert.equals(null, deck.ownDeck[2]);
        assert.equals('mentor-GEN_A', deck.ownDeck[3]);
        assert.equals('mentor-GEN_C', deck.ownDeck[4]);
        assert.equals(null, deck.borrowedCard);
        assert.equals('academy.enrollDeck.v1', deck.schema);
    });

    suite.test('借用卡選進第 6 格；borrowedKey 指向自有卡或不存在者，第 6 格為空', () => {
        const card = borrowed('P_1', 'G1', 2);
        const list = mergeBorrowedIntoOptions(OWN, [card], JSON_RULES);
        const picked = buildAcademyEnrollDeck(list, { ownUids: ['mentor-GEN_A'], borrowedKey: card.cardKey });
        assert.equals(card.cardKey, picked.borrowedCard?.cardKey);
        assert.equals('mentor-GEN_A', picked.ownDeck[0]);

        const toOwn = buildAcademyEnrollDeck(list, { ownUids: [], borrowedKey: 'mentor-GEN_A' });
        assert.equals(null, toOwn.borrowedCard);
        const missing = buildAcademyEnrollDeck(list, { ownUids: [], borrowedKey: 'borrowed:X:Y' });
        assert.equals(null, missing.borrowedCard);
    });

    suite.test('預設選擇：自有卡依清單順序取前 5 位，第 6 格不自動借用', () => {
        const card = borrowed('P_1', 'G1', 2);
        const list = mergeBorrowedIntoOptions(OWN, [card], JSON_RULES);
        const sel = defaultAcademyEnrollSelection(list);
        assert.equals(null, sel.borrowedKey);
        assert.equals('mentor-GEN_A', sel.ownUids[0]);
        assert.equals('mentor-GEN_C', sel.ownUids[2]);
        assert.equals(null, sel.ownUids[3]);
    });

    suite.test('不改輸入：自有清單、借用卡與選擇結構合併前後內容一致', () => {
        const own = OWN.map((o) => ({ ...o }));
        const cards = [borrowed('P_1', 'G1', 9), borrowed('P_2', 'G2', 1)];
        const ownBefore = JSON.stringify(own);
        const cardsBefore = JSON.stringify(cards);
        const list = mergeBorrowedIntoOptions(own, cards, JSON_RULES);
        buildAcademyEnrollDeck(list, { ownUids: ['mentor-GEN_A'], borrowedKey: cards[0].cardKey });
        assert.equals(ownBefore, JSON.stringify(own));
        assert.equals(cardsBefore, JSON.stringify(cards));
    });

    return suite;
}
