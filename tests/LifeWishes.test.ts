/**
 * LifeWishes.test.ts — 人生心願（線5）：推導、達成判定、已領旗標，與存讀來回
 * 覆蓋：固定種子同結果、無候選回 null、達成門檻、已領集合正規化、領取被擋（未達成／重複）、
 * 舊檔缺旗標讀回空、存讀保留旗標。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import {
    LIFE_WISHES_CONFIG, deriveWish, isWishDone, normalizeLifeWishClaimed, withLifeWishClaimed,
    isLifeWishClaimed, type LifeWish,
} from '../assets/scripts/core/life/LifeWishes';

const SEED = LIFE_WISHES_CONFIG.seed;
const SKILLS = ['skill_a', 'skill_b', 'skill_c'];
const FRIENDS = ['f_1', 'f_2', 'f_3'];
const SOCIAL = { str: 1, int: 1, lea: 1, pol: 1, cha: 99, luk: 1 };
const SCHOLAR = { str: 1, int: 99, lea: 1, pol: 1, cha: 1, luk: 1 };

function sessionOn(adapter: MemoryStorageAdapter, seed: number): GameSession {
    const s = new GameSession(seed);
    s.setSaveService(new PlayerSaveService(adapter));
    return s;
}

/** 找出一位武將 id，使其心願為指定類型（給 cha 最高→befriend，int 最高→learnSkill） */
function befriendWishOf(generalId: string): LifeWish {
    const w = deriveWish(generalId, SOCIAL, SEED, { skillIds: SKILLS, friendIds: FRIENDS });
    if (!w || w.kind !== 'befriend') throw new Error('fixture: expected befriend wish');
    return w;
}

export function createLifeWishesSuite(): TestSuite {
    const suite = new TestSuite('LifeWishes 人生心願 (線5)');

    suite.test('deriveWish 同一組輸入永遠同一結果（固定種子）', () => {
        const a = deriveWish('gen_x', SCHOLAR, SEED, { skillIds: SKILLS, friendIds: FRIENDS });
        const b = deriveWish('gen_x', { ...SCHOLAR }, SEED, { skillIds: [...SKILLS], friendIds: [...FRIENDS] });
        assert.isTrue(a !== null);
        assert.equals(JSON.stringify(a), JSON.stringify(b));
    });

    suite.test('deriveWish 屬性偏好：cha 最高→befriend，int 最高→learnSkill，目標來自候選', () => {
        const social = deriveWish('gen_y', SOCIAL, SEED, { skillIds: SKILLS, friendIds: FRIENDS })!;
        const scholar = deriveWish('gen_y', SCHOLAR, SEED, { skillIds: SKILLS, friendIds: FRIENDS })!;
        assert.equals('befriend', social.kind);
        assert.isTrue(FRIENDS.includes(social.targetId));
        assert.equals('learnSkill', scholar.kind);
        assert.isTrue(SKILLS.includes(scholar.targetId));
        assert.equals(LIFE_WISHES_CONFIG.icons.befriend, social.icon);
        assert.equals(LIFE_WISHES_CONFIG.icons.learnSkill, scholar.icon);
    });

    suite.test('deriveWish 無候選回 null；befriend 排除自己；缺一類候選改用另一類', () => {
        assert.isTrue(deriveWish('gen_z', SOCIAL, SEED, { skillIds: [], friendIds: [] }) === null);
        const onlySelf = deriveWish('gen_z', SOCIAL, SEED, { skillIds: SKILLS, friendIds: ['gen_z'] })!;
        assert.equals('learnSkill', onlySelf.kind);
        const noSkill = deriveWish('gen_z', SCHOLAR, SEED, { skillIds: [], friendIds: FRIENDS })!;
        assert.equals('befriend', noSkill.kind);
        assert.isTrue(FRIENDS.includes(noSkill.targetId));
    });

    suite.test('isWishDone：learnSkill 看技能等級、befriend 看好感，達門檻才成立', () => {
        const learn: LifeWish = { kind: 'learnSkill', targetId: 'skill_a', targetValue: 2, icon: '✎', rewardKey: 'k' };
        const befriend: LifeWish = { kind: 'befriend', targetId: 'f_1', targetValue: 60, icon: '☺', rewardKey: 'k' };
        const low = { skillLevel: () => 1, affinity: () => 59 };
        const hit = { skillLevel: () => 2, affinity: () => 60 };
        assert.isFalse(isWishDone(learn, low));
        assert.isTrue(isWishDone(learn, hit));
        assert.isFalse(isWishDone(befriend, low));
        assert.isTrue(isWishDone(befriend, hit));
    });

    suite.test('已領集合：normalize 丟掉非字串／空字串／重複；with 不改輸入', () => {
        assert.equals(0, normalizeLifeWishClaimed(undefined).length);
        assert.equals(0, normalizeLifeWishClaimed('gen_a').length);
        const n = normalizeLifeWishClaimed(['gen_a', 3, '', 'gen_a', 'gen_b']);
        assert.equals(JSON.stringify(['gen_a', 'gen_b']), JSON.stringify(n));
        const base = ['gen_a'];
        const next = withLifeWishClaimed(base, 'gen_b');
        assert.equals(1, base.length);
        assert.equals(2, next.length);
        assert.isTrue(isLifeWishClaimed(next, 'gen_b'));
        assert.equals(2, withLifeWishClaimed(next, 'gen_b').length);
    });

    suite.test('領取：未達成回 notDone；達成後領一次，重複領取被擋', async () => {
        const gen = 'gen_claim_1';
        const wish = befriendWishOf(gen);
        const friends = FRIENDS;
        const s = sessionOn(new MemoryStorageAdapter(), 21);
        s.startNewGame(21);
        const input = { stats: SOCIAL, friendIds: friends };
        const early = await s.claimLifeWish(gen, input);
        assert.isFalse(early.ok);
        assert.equals('notDone', early.reason);

        FriendshipService.getInstance().addPair(gen, wish.targetId, wish.targetValue, 'test');
        let gold = 0;
        const ok = await s.claimLifeWish(gen, input, (g) => { gold += g; });
        assert.isTrue(ok.ok);
        assert.equals(LIFE_WISHES_CONFIG.rewards.befriend.gold, gold);
        assert.isTrue(s.lifeWishClaimed.includes(gen));

        const again = await s.claimLifeWish(gen, input, (g) => { gold += g; });
        assert.isFalse(again.ok);
        assert.equals('alreadyClaimed', again.reason);
        assert.equals(LIFE_WISHES_CONFIG.rewards.befriend.gold, gold);
    });

    return suite;
}

export function createLifeWishesSaveSuite(): TestSuite {
    const suite = new TestSuite('LifeWishes 已領旗標存讀 (線5)');

    suite.test('舊檔缺旗標讀入為空；新局不寫 lifeWishClaimed 欄位', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = sessionOn(adapter, 31);
        s.startNewGame(31);
        await s.save();
        const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.equals(undefined, raw.lifeWishClaimed);
        const r = sessionOn(adapter, 31);
        r.startNewGame(32);
        assert.isTrue(await r.load());
        assert.equals(0, r.lifeWishClaimed.length);
    });

    suite.test('存讀保留已領旗標（領取後存檔，新 session 讀回仍為已領）', async () => {
        const adapter = new MemoryStorageAdapter();
        const gen = 'gen_save_1';
        const wish = befriendWishOf(gen);
        const s = sessionOn(adapter, 33);
        s.startNewGame(33);
        FriendshipService.getInstance().addPair(gen, wish.targetId, wish.targetValue, 'test');
        const res = await s.claimLifeWish(gen, { stats: SOCIAL, friendIds: FRIENDS });
        assert.isTrue(res.ok);
        await s.save();
        const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.equals(JSON.stringify([gen]), JSON.stringify(raw.lifeWishClaimed));

        const r = sessionOn(adapter, 33);
        assert.isTrue(await r.load());
        assert.equals(JSON.stringify([gen]), JSON.stringify(r.lifeWishClaimed));
        const again = await r.claimLifeWish(gen, { stats: SOCIAL, friendIds: FRIENDS });
        assert.isFalse(again.ok);
        assert.equals('alreadyClaimed', again.reason);
    });

    return suite;
}
