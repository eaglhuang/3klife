/**
 * SortieRecommendOwnedPool.test.ts — 一鍵推薦的出戰卡組只從「玩家擁有的可用卡＋新玩家預設四張」挑（與手動選卡同一個池）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { SortieSetupController } from '../assets/scripts/ui/core/SortieSetupController';
import { parsePreBattleWeights, type PreBattleWeights } from '../assets/scripts/core/systems/PreBattleRecommend';
import { TIGER_TALLY_PENDING_SKILL_IDS } from '../assets/scripts/core/config/TigerTallySpecTactics';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const officer = (id: string, name: string, extra: Partial<GeneralConfig> = {}): GeneralConfig => ({
    id, name, faction: 'player', age: 25, hp: 1000, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 50, ...extra,
} as GeneralConfig);

function loadWeights(): PreBattleWeights {
    const file = path.resolve(__dirname, '../assets/resources/data/prebattle-recommend-weights.json');
    return parsePreBattleWeights(JSON.parse(fs.readFileSync(file, 'utf8')));
}

interface CardFixture { cardId: string; name: string; unitType: string; rarity: string; battleSkillId?: string }

/** 預設四張（新玩家）：普通、可出陣 */
const DEFAULT_FOUR = ['d1', 'd2', 'd3', 'd4'];
/** 目錄內玩家沒有的高稀有卡（推薦若從全目錄挑，會挑到這些） */
const UNOWNED_MYTHIC = ['x1', 'x2', 'x3'];

function catalog(): CardFixture[] {
    return [
        { cardId: 'd1', name: '預設一', unitType: 'infantry', rarity: 'normal' },
        { cardId: 'd2', name: '預設二', unitType: 'cavalry', rarity: 'normal' },
        { cardId: 'd3', name: '預設三', unitType: 'archer', rarity: 'normal' },
        { cardId: 'd4', name: '預設四', unitType: 'infantry', rarity: 'normal' },
        { cardId: 'o1', name: '持有一', unitType: 'archer', rarity: 'normal' },
        { cardId: 'x1', name: '未持有甲', unitType: 'infantry', rarity: 'mythic' },
        { cardId: 'x2', name: '未持有乙', unitType: 'cavalry', rarity: 'mythic' },
        { cardId: 'x3', name: '未持有丙', unitType: 'archer', rarity: 'mythic' },
        { cardId: 'x4', name: '未持有丁', unitType: 'infantry', rarity: 'mythic' },
    ];
}

async function sessionWith(owned: Record<string, { templateId: string }>): Promise<GameSession> {
    const s = new GameSession(7);
    s.setRosterStore(new InMemoryRosterStore([
        officer('cao-cao', '曹操', { lea: 95 }),
        officer('xun-yu', '荀彧', { int: 95, pol: 90 }),
        officer('cao-ren', '曹仁', { lea: 85, pol: 50 }),
    ]));
    assert.isTrue(await s.setLeadGeneral('cao-cao'));
    return Object.create(s, { tallyCards: { get: () => owned } }) as GameSession;
}

async function recommendWith(owned: Record<string, { templateId: string }>, cards: CardFixture[]): Promise<string[]> {
    const sess = await sessionWith(owned);
    const ctrl = new SortieSetupController({
        session: sess,
        prebattle: { weights: loadWeights(), encounters: () => [], currentEncounterId: () => null, cards: () => cards as never },
    });
    const ok = await ctrl.recommend();
    assert.isTrue(ok);
    return [...sess.deck];
}

export function createSortieRecommendOwnedPoolSuite(): TestSuite {
    const suite = new TestSuite('SortieRecommendOwnedPool (一鍵推薦只從玩家池挑)');

    suite.test('(a) 推薦結果只含玩家擁有的可用卡或預設四張，不含未持有的高稀有卡', async () => {
        const owned = { u1: { templateId: 'o1' } };
        const deck = await recommendWith(owned, catalog());
        const allowed = new Set([...DEFAULT_FOUR, 'o1']);
        assert.isTrue(deck.length > 0);
        for (const id of deck) assert.isTrue(allowed.has(id));
        for (const id of UNOWNED_MYTHIC) assert.isFalse(deck.includes(id));
    });

    suite.test('(b) 玩家只有預設四張時，推薦仍回傳四張可用（教學首戰不空）', async () => {
        const deck = await recommendWith({}, catalog());
        assert.equals(4, deck.length);
        for (const id of deck) assert.isTrue(DEFAULT_FOUR.includes(id));
    });

    suite.test('(c) 持有的只有未開放殼卡時，推薦不會變成空卡組，退回預設四張', async () => {
        const cards = catalog().map((c) => (c.cardId === 'o1' ? { ...c, rarity: 'mythic', battleSkillId: TIGER_TALLY_PENDING_SKILL_IDS[0] } : c));
        const deck = await recommendWith({ u1: { templateId: 'o1' } }, cards);
        assert.isTrue(deck.length > 0);
        assert.equals(4, deck.length);
        for (const id of deck) assert.isTrue(DEFAULT_FOUR.includes(id));
    });

    return suite;
}
