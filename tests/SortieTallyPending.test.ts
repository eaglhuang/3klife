/**
 * SortieTallyPending（r51）— 殼卡（battleSkill 標 pendingEffect、進戰場不能出陣）：
 * 推薦與一鍵最佳陣容不挑；手動選會被擋並跳說明；舊卡組裡的殼會被換掉；第一場教學戰卡組沒有殼。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { SortieSetupController, type SortieDeckCardInfo } from '../assets/scripts/ui/core/SortieSetupController';
import { parsePreBattleWeights, recommendPreBattleLoadout, type PreBattleTallyCandidate, type PreBattleWeights } from '../assets/scripts/core/systems/PreBattleRecommend';
import { buildBestSortieLineup, type SortieCounterTable, type SortieEnemyProfile, type SortieRosterRecord } from '../assets/scripts/core/systems/SortieBestLineup';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { isTallyCardPendingEffect } from '../assets/scripts/ui/shared/TallyPendingEffect';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const SHELL_SSR = 'tiger-tally-nan-man-yong-shi'; // 步兵 rare，殼（tally-nan-man-yong-shi，裁定追加、無被動）
const SHELL_CAV = 'tiger-tally-nan-man-bao-qi';    // 騎兵 rare，殼（tally-nan-man-bao-qi，裁定追加、無被動）
const USABLE_CAV = 'tiger-tally-cavalry-shock'; // 騎兵 normal，可用
const USABLE_CAV2 = 'tiger-tally-hu-bao';       // 騎兵 epic，可用

const TABLE: SortieCounterTable = { cavalry: 'shield', shield: 'archer', archer: 'infantry', infantry: 'pikeman', pikeman: 'cavalry' };
const ENEMY: SortieEnemyProfile = { unitShare: { cavalry: 0.8 }, skillTags: [] };

function loadWeights(): PreBattleWeights {
    const file = path.resolve(__dirname, '../assets/resources/data/prebattle-recommend-weights.json');
    return parsePreBattleWeights(JSON.parse(fs.readFileSync(file, 'utf8')));
}

const officer = (id: string, name: string, extra: Partial<GeneralConfig> = {}): GeneralConfig => ({
    id, name, faction: 'player', age: 25, hp: 1000, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 50, ...extra,
} as GeneralConfig);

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

/** 目錄卡（與編制頁 LobbySortieSetup 同一來源） */
function catalogCards(): SortieDeckCardInfo[] {
    return Array.from(buildTallyCardCatalog().values()).map((c) => ({ cardId: c.tacticId ?? '', name: c.unitName, unitType: c.unitType, rarity: c.rarity, battleSkillId: c.battleSkillId }));
}

const cand = (cardId: string, unitType: string, rarity: string, pendingEffect: boolean): PreBattleTallyCandidate => ({ cardId, unitType, rarity, pendingEffect });

function ownedView(s: GameSession, owned: string[]): GameSession {
    const map = Object.fromEntries(owned.map((id, i) => [`u${i}`, { templateId: id }]));
    return Object.create(s, { tallyCards: { get: () => map } }) as GameSession;
}

export function createSortieTallyPendingSuite(): TestSuite {
    const suite = new TestSuite('SortieTallyPending（殼卡不進推薦、不能手選、舊卡組換掉）');
    const weights = loadWeights();

    suite.test('殼卡判定沿用 battleSkill 的 pendingEffect：目錄內殼與可用卡分得開', () => {
        const byId = buildTallyCardCatalog();
        assert.isTrue(isTallyCardPendingEffect({ battleSkillId: byId.get(SHELL_SSR)!.battleSkillId }));
        assert.isFalse(isTallyCardPendingEffect({ battleSkillId: byId.get(USABLE_CAV)!.battleSkillId }));
    });

    suite.test('推薦：擁有殼 SSR＋可用 R 同兵種時，挑的是可用卡', () => {
        const tallies = [cand('shell-ssr', 'cavalry', 'SSR', true), cand(USABLE_CAV, 'cavalry', 'R', false), cand(USABLE_CAV2, 'cavalry', 'R', false)];
        const roster = { commanders: [{ id: 'c', str: 60, int: 60, lea: 60, pol: 60 }], strategists: [], deputies: [], tallies };
        const rec = recommendPreBattleLoadout(roster, weights);
        assert.isTrue(rec.tallyCards.length > 0);
        assert.isFalse(rec.tallyCards.some((p) => p.cardId === 'shell-ssr'), '殼 SSR 不該被挑');
    });

    suite.test('推薦：可用卡不足時留空，不塞殼', () => {
        const tallies = [cand('shell-ssr', 'cavalry', 'SSR', true), cand('shell-sr', 'infantry', 'SR', true), cand(USABLE_CAV, 'cavalry', 'R', false)];
        const roster = { commanders: [{ id: 'c', str: 60, int: 60, lea: 60, pol: 60 }], strategists: [], deputies: [], tallies };
        const rec = recommendPreBattleLoadout(roster, weights);
        assert.equals(1, rec.tallyCards.length);
        assert.equals(USABLE_CAV, rec.tallyCards[0].cardId);
        assert.equals(weights.tally.deckSize - 1, rec.tallyShortfall);
    });

    suite.test('一鍵最佳陣容：殼卡不進卡組，可用不足時 shortfall 留空', () => {
        const roster: SortieRosterRecord[] = [{ id: 'c', str: 60, int: 60, lea: 60, pol: 60, units: [], skillTags: [], isNew: false, deployCheck: { eligible: true, reasons: [] } }];
        const tallies = [cand('shell-ssr', 'cavalry', 'SSR', true), cand(USABLE_CAV, 'cavalry', 'R', false)];
        const res = buildBestSortieLineup({ roster, tallies, enemy: ENEMY, counterTable: TABLE }, weights);
        assert.isTrue(res.ok);
        assert.isFalse(res.tallyCards.some((t) => t.cardId === 'shell-ssr'));
        assert.equals(1, res.tallyCards.length);
        assert.equals(weights.tally.deckSize - 1, res.tallyShortfall);
    });

    suite.test('手動選殼：被擋、卡組不變、跳說明', async () => {
        const s = await session();
        const ctrl = new SortieSetupController({
            session: ownedView(s, [SHELL_SSR]) as never,
            prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => catalogCards() },
        });
        const outcome = await ctrl.toggleDeckPick(SHELL_SSR);
        assert.equals('pending', outcome);
        assert.equals(0, s.deck.length);
        assert.isTrue(ctrl.getView().texts.sortieNotice.includes('還沒開放'));
    });

    suite.test('手動選可用卡照常加入', async () => {
        const s = await session();
        await s.setDeck([USABLE_CAV], catalogCards().map((c) => c.cardId));
        const sess = ownedView(s, [SHELL_SSR, USABLE_CAV2]);
        const ctrl = new SortieSetupController({
            session: sess as never,
            prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => catalogCards() },
        });
        assert.equals('added', await ctrl.toggleDeckPick(USABLE_CAV2));
        assert.isTrue(sess.deck.includes(USABLE_CAV2));
    });

    suite.test('舊存檔卡組含殼：進編制頁時換掉，空位由推薦補上，殼不留在卡組', async () => {
        const s = await session();
        const cards = catalogCards();
        await s.setDeck([SHELL_SSR, SHELL_CAV, USABLE_CAV], cards.map((c) => c.cardId));
        const sess = ownedView(s, [SHELL_SSR, SHELL_CAV, USABLE_CAV]);
        const ctrl = new SortieSetupController({
            session: sess as never,
            prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards },
        });
        ctrl.open();
        assert.isFalse(sess.deck.some((id) => id === SHELL_SSR || id === SHELL_CAV));
        assert.isTrue(sess.deck.includes(USABLE_CAV));
        assert.equals(4, sess.deck.length);
    });

    suite.test('第一場教學戰：進頁推薦與預設卡組都沒有殼', async () => {
        const s = await session();
        const cards = catalogCards();
        const ctrl = new SortieSetupController({
            session: s,
            prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards },
        });
        assert.isTrue(await ctrl.recommend());
        assert.isTrue(s.deck.length > 0);
        assert.isTrue(s.deck.every((id) => !isTallyCardPendingEffect({ battleSkillId: cards.find((c) => c.cardId === id)?.battleSkillId })));
        const fresh = await session();
        const fallback = new SortieSetupController({ session: fresh, prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards } });
        assert.isTrue(fallback.deckSlotCards().every((c) => c !== null && !isTallyCardPendingEffect({ battleSkillId: c.battleSkillId })));
    });

    const WALL = 'tiger-tally-infantry-wall';   // 步兵 rare，可用（預設 4 張之一）
    const SHIELD = 'tiger-tally-shield-line';    // 盾兵 legendary，可用（預設 4 張之一）
    const ARCHER = 'tiger-tally-archer-volley';  // 弓兵 mythic，可用（預設 4 張之一）
    const BAI_MA = 'tiger-tally-bai-ma';         // 騎兵 epic，可用，不在預設 4 張內

    suite.test('補位只用玩家持有的：持有的可用卡夠四張時，不會從全目錄塞進未持有的卡', async () => {
        const s = await session();
        const cards = catalogCards();
        const owned = [SHELL_SSR, USABLE_CAV, USABLE_CAV2, WALL, BAI_MA];
        await s.setDeck([SHELL_SSR, USABLE_CAV], cards.map((c) => c.cardId));
        const sess = ownedView(s, owned);
        const ctrl = new SortieSetupController({ session: sess as never, prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards } });
        ctrl.open();
        assert.equals(4, sess.deck.length);
        assert.isTrue(sess.deck.includes(USABLE_CAV), '原本可用的卡要留著');
        assert.isTrue(sess.deck.every((id) => [USABLE_CAV, USABLE_CAV2, WALL, BAI_MA].includes(id)), '補的卡都要是持有且可用的');
        assert.isFalse(sess.deck.includes(SHELL_SSR), '殼不留在卡組');
    });

    suite.test('補位持有不足四張：先補持有的，不夠才用新玩家預設補，且預設不含未開放卡', async () => {
        const s = await session();
        const cards = catalogCards();
        await s.setDeck([SHELL_SSR], cards.map((c) => c.cardId));
        const sess = ownedView(s, [SHELL_SSR, USABLE_CAV2]);
        const ctrl = new SortieSetupController({ session: sess as never, prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards } });
        ctrl.open();
        assert.equals(4, sess.deck.length);
        assert.isTrue(sess.deck.includes(USABLE_CAV2), '持有的可用卡要先補進來');
        assert.equals([USABLE_CAV, WALL, SHIELD, USABLE_CAV2].slice().sort().join(','), sess.deck.slice().sort().join(','));
        assert.isTrue(sess.deck.every((id) => !isTallyCardPendingEffect({ battleSkillId: cards.find((c) => c.cardId === id)?.battleSkillId })));
    });

    suite.test('完全沒持有兵符：補位結果等於新玩家的預設卡組（deckSlotCards 空卡組那一組）', async () => {
        const s = await session();
        const cards = catalogCards();
        await s.setDeck([SHELL_SSR, SHELL_CAV], cards.map((c) => c.cardId));
        const sess = ownedView(s, []);
        const ctrl = new SortieSetupController({ session: sess as never, prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards } });
        ctrl.open();
        const fresh = new SortieSetupController({ session: await session(), prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards } });
        const expected = fresh.deckSlotCards().map((c) => c?.cardId ?? '');
        assert.equals(expected.join(','), sess.deck.join(','));
        assert.equals([USABLE_CAV, WALL, SHIELD, ARCHER].join(','), sess.deck.join(','));
    });

    suite.test('原卡組可用的卡保留且順序不變：殼拿掉後，剩下的照原順序排在前面', async () => {
        const s = await session();
        const cards = catalogCards();
        await s.setDeck([USABLE_CAV2, SHELL_CAV, USABLE_CAV, SHELL_SSR], cards.map((c) => c.cardId));
        const sess = ownedView(s, [USABLE_CAV2, USABLE_CAV, SHELL_CAV, SHELL_SSR, WALL]);
        const ctrl = new SortieSetupController({ session: sess as never, prebattle: { weights, encounters: () => [], currentEncounterId: () => null, cards: () => cards } });
        ctrl.open();
        assert.equals(4, sess.deck.length);
        assert.equals([USABLE_CAV2, USABLE_CAV].join(','), sess.deck.slice(0, 2).join(','));
        assert.isTrue(sess.deck.includes(WALL), '持有的 WALL 補進來');
        assert.isFalse(sess.deck.some((id) => id === SHELL_CAV || id === SHELL_SSR));
    });

    return suite;
}
