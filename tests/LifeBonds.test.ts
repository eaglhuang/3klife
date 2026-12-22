/**
 * LifeBonds.test.ts — 知己→結親→生子（PROG-2-12616）：門檻、子嗣候補名單、舊檔相容與存讀來回
 */
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import {
    becomeConfidants, dojoCandidatesOf, haveLifeChild, LIFE_BONDS_CONFIG, marryConfidants,
    normalizeLifeBonds, normalizeLifeChildren, setLifeBondsEnabled, type LifeBond, type LifeBondPerson,
} from '../assets/scripts/core/life/LifeBonds';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { validateSyncFullSaveKeys, validateSyncPatchValues } from '../server/schema/sync06-patch-whitelist';
import { TestSuite, assert } from './TestRunner';

const MIN = LIFE_BONDS_CONFIG.confidantMinFriendship;
const groom: LifeBondPerson = { id: 'g_a', age: 25, female: false };
const bride: LifeBondPerson = { id: 'g_b', age: 20, female: true };

function confidants(): LifeBond[] {
    const out = becomeConfidants([], bride, groom, MIN, 1);
    if (!out.ok) throw new Error(out.reason);
    return out.bonds;
}

function married(): LifeBond[] {
    const out = marryConfidants(confidants(), groom, bride, MIN, 2);
    if (!out.ok) throw new Error(out.reason);
    return out.bonds;
}

function reasonOf(out: { ok: boolean; reason?: string }): string | undefined {
    return out.ok ? undefined : out.reason;
}

export function createLifeBondsSuite(): TestSuite {
    const suite = new TestSuite('LifeBonds 知己／結親／生子');

    suite.test('好感達門檻才成知己；同一對與順序無關', () => {
        assert.equals(70, MIN);
        assert.equals('lowFriendship', reasonOf(becomeConfidants([], groom, bride, MIN - 1, 1)));
        assert.equals('invalidPair', reasonOf(becomeConfidants([], groom, groom, 100, 1)));
        assert.equals('alreadyConfidant', reasonOf(becomeConfidants(confidants(), groom, bride, MIN, 2)));
        assert.equals('g_a', confidants()[0].a);
    });

    suite.test('結親須先為知己、成年、一男一女、非近親、未婚、好感仍達標', () => {
        const bonds = confidants();
        assert.equals('notConfidant', reasonOf(marryConfidants([], groom, bride, MIN, 2)));
        assert.equals('underage', reasonOf(marryConfidants(bonds, groom, { ...bride, age: 17 }, MIN, 2)));
        assert.equals('underage', reasonOf(marryConfidants(bonds, groom, { ...bride, age: undefined }, MIN, 2)));
        assert.equals('sameGender', reasonOf(marryConfidants(bonds, groom, { ...bride, female: false }, MIN, 2)));
        assert.equals('kin', reasonOf(marryConfidants(bonds, groom, { ...bride, fatherId: groom.id }, MIN, 2)));
        assert.equals('unavailable', reasonOf(marryConfidants(bonds, groom, { ...bride, unavailable: true }, MIN, 2)));
        assert.equals('lowFriendship', reasonOf(marryConfidants(bonds, groom, bride, MIN - 1, 2)));
        const done = married();
        assert.equals('married', done[0].kind);
        assert.equals(1, done.length);
        assert.equals('alreadyMarried', reasonOf(marryConfidants(done, groom, bride, MIN, 3)));
    });

    suite.test('生子：等待季數、間隔、上限；子嗣只出現在道場候補名單', () => {
        const bonds = married();
        const wait = LIFE_BONDS_CONFIG.firstChildMinSeasonsMarried;
        assert.equals('notMarried', reasonOf(haveLifeChild(confidants(), [], 'g_a', 'g_b', 99)));
        assert.equals('tooSoon', reasonOf(haveLifeChild(bonds, [], 'g_a', 'g_b', 2 + wait - 1)));
        const first = haveLifeChild(bonds, [], 'g_b', 'g_a', 2 + wait);
        if (!first.ok) throw new Error(first.reason);
        assert.equals('tooSoon', reasonOf(haveLifeChild(bonds, first.children, 'g_a', 'g_b', 2 + wait)));
        const second = haveLifeChild(bonds, first.children, 'g_a', 'g_b', 2 + wait + LIFE_BONDS_CONFIG.childIntervalSeasons);
        if (!second.ok) throw new Error(second.reason);
        assert.equals('childCap', reasonOf(haveLifeChild(bonds, second.children, 'g_a', 'g_b', 999)));
        const list = dojoCandidatesOf(second.children);
        assert.equals(2, list.length);
        assert.isTrue(list[0].childId !== list[1].childId);
        assert.equals(2 + wait, list[0].bornSeasonIndex);
    });

    suite.test('讀檔整理：壞資料丟棄、同一對 married 優先、childId 去重', () => {
        assert.equals(0, normalizeLifeBonds(undefined).length);
        assert.equals(0, normalizeLifeChildren({}).length);
        const bonds = normalizeLifeBonds([null, { a: 'y', b: 'x', kind: 'married', seasonIndex: 3 }, { a: 'x', b: 'y', kind: 'confidant', seasonIndex: 4 }, { a: 'x', b: 'z', kind: 'bad', seasonIndex: 1 }]);
        assert.equals(JSON.stringify([{ a: 'x', b: 'y', kind: 'married', seasonIndex: 3 }]), JSON.stringify(bonds));
        const child = { parentA: 'x', parentB: 'y', childId: 'c1', seasonIndex: 8 };
        assert.equals(1, normalizeLifeChildren([child, child, { ...child, childId: '' }]).length);
    });

    return suite;
}

export function createLifeBondsSaveSuite(): TestSuite {
    const suite = new TestSuite('LifeBonds 存檔相容');

    suite.test('舊檔缺欄位讀入為空；沒有資料時不寫欄位', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = new GameSession(41);
        s.setSaveService(new PlayerSaveService(adapter));
        s.startNewGame(41);
        await s.save();
        const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.equals(undefined, raw.lifeBonds);
        assert.equals(undefined, raw.lifeChildren);
        const r = new GameSession(42);
        r.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await r.load());
        assert.equals(0, r.lifeBonds.length);
        assert.equals(0, r.lifeDojoCandidates().length);
    });

    suite.test('有資料的存檔讀回再存仍保留', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = new GameSession(43);
        s.setSaveService(new PlayerSaveService(adapter));
        s.startNewGame(43);
        await s.save();
        const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        raw.lifeBonds = married();
        raw.lifeChildren = [{ parentA: 'g_a', parentB: 'g_b', childId: 'c1', seasonIndex: 8 }];
        await adapter.set(PLAYER_SAVE_KEY, raw);
        const r = new GameSession(44);
        r.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await r.load());
        assert.equals(1, r.lifeDojoCandidates().length);
        await r.save();
        const again = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.equals(JSON.stringify(raw.lifeBonds), JSON.stringify(again.lifeBonds));
        assert.equals(JSON.stringify(raw.lifeChildren), JSON.stringify(again.lifeChildren));
    });

    suite.test('名冊外的人物不成立', () => {
        const s = new GameSession(45);
        s.startNewGame(45);
        setLifeBondsEnabled(true);
        try { assert.equals('notInRoster', s.becomeLifeConfidants('nobody_a', 'nobody_b').reason); } finally { setLifeBondsEnabled(null); }
    });

    suite.test('同步白名單接受兩個欄位且型別為陣列', () => {
        assert.isTrue(validateSyncFullSaveKeys({ lifeBonds: [], lifeChildren: [] }) === null);
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/lifeBonds', value: married() }, { op: 'add', path: '/lifeChildren/-', value: {} }]) === null);
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/lifeChildren', value: {} }]) !== null);
    });

    return suite;
}
