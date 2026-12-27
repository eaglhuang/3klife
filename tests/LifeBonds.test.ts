/**
 * LifeBonds.test.ts — 知己→結親→生子（PROG-2-12616）：門檻、子嗣候補名單、舊檔相容與存讀來回
 */
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import {
    becomeConfidants, dojoCandidatesOf, haveLifeChild, isKnownKinPair, isLifeMourning, LIFE_BONDS_CONFIG, marryConfidants,
    normalizeLifeBonds, normalizeLifeChildren, setLifeBondsEnabled, settleLifeBirths, widowLifeBonds, type LifeBond, type LifeBondPerson,
} from '../assets/scripts/core/life/LifeBonds';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { validateSyncFullSaveKeys, validateSyncPatchValues } from '../server/schema/sync06-patch-whitelist';
import kinData from '../assets/resources/data/life-bonds-kin.json';
import generalsData from '../assets/resources/data/generals.json';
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

const alive = (): boolean => true;
const CFG = LIFE_BONDS_CONFIG;

export function createLifeBondsSettleSuite(): TestSuite {
    const suite = new TestSuite('LifeBonds 換季生子（PROG-2-12663）');

    suite.test('一次跳 10 季補齊：出生季＝到期季，首胎婚後 4 季、間隔 4 季、最多 2 個', () => {
        const out = settleLifeBirths(married(), [], 2 + 10, alive);
        assert.equals(2, out.births.length);
        assert.equals(2 + CFG.firstChildMinSeasonsMarried, out.births[0].seasonIndex);
        assert.equals(2 + CFG.firstChildMinSeasonsMarried + CFG.childIntervalSeasons, out.births[1].seasonIndex);
        assert.equals(2, out.children.length);
        const again = settleLifeBirths(married(), out.children, 2 + 20, alive);
        assert.equals(0, again.births.length, '已滿 2 個不再生');
    });

    suite.test('同一季重複結算不重複生；未到期不生', () => {
        const bonds = married();
        assert.equals(0, settleLifeBirths(bonds, [], 2 + CFG.firstChildMinSeasonsMarried - 1, alive).births.length);
        const first = settleLifeBirths(bonds, [], 2 + CFG.firstChildMinSeasonsMarried, alive);
        assert.equals(1, first.births.length);
        const same = settleLifeBirths(bonds, first.children, 2 + CFG.firstChildMinSeasonsMarried, alive);
        assert.equals(0, same.births.length);
        assert.equals(1, same.children.length);
    });

    suite.test('死亡、退役或不在名冊（isActive 為 false）不生；雙方任一位都算', () => {
        const bonds = married();
        assert.equals(0, settleLifeBirths(bonds, [], 50, (id) => id !== 'g_a').births.length);
        assert.equals(0, settleLifeBirths(bonds, [], 50, (id) => id !== 'g_b').births.length);
        assert.equals('unavailable', reasonOf(haveLifeChild(bonds, [], 'g_a', 'g_b', 50, undefined, (id) => id !== 'g_b')));
        assert.isTrue(haveLifeChild(bonds, [], 'g_a', 'g_b', 50, undefined, alive).ok);
    });

    suite.test('孫策與孫尚香不可結親；近親資料每筆有出處且 id 都在名冊', () => {
        assert.isTrue(isKnownKinPair('sun-ce', 'sun-shang-xiang'));
        assert.isTrue(isKnownKinPair('sun-shang-xiang', 'sun-quan'));
        assert.isTrue(isKnownKinPair('zhuge-liang', 'zhuge-ke'), '叔姪');
        assert.isTrue(isKnownKinPair('sun-jian', 'sun-lu-ban'), '祖孫');
        assert.isTrue(isKnownKinPair('sun-shang-xiang', 'sun-lu-ban'), '姑姪');
        assert.isFalse(isKnownKinPair('liu-bei', 'sun-shang-xiang'), '夫妻不算近親');
        const ce: LifeBondPerson = { id: 'sun-ce', age: 25, female: false };
        const xiang: LifeBondPerson = { id: 'sun-shang-xiang', age: 20, female: true };
        const bonds = becomeConfidants([], ce, xiang, MIN, 1);
        if (!bonds.ok) throw new Error(bonds.reason);
        assert.equals('kin', reasonOf(marryConfidants(bonds.bonds, ce, xiang, MIN, 2)));
        const ids = new Set<string>((generalsData as Array<{ id: string }>).map((g) => g.id));
        const data = kinData as { parentChild: Array<{ parent: string; child: string; source: string }>; extra: Array<{ a: string; b: string; source: string }> };
        data.parentChild.forEach((r) => { assert.isTrue(ids.has(r.parent) && ids.has(r.child) && !!r.source, `${r.parent}->${r.child}`); });
        data.extra.forEach((r) => { assert.isTrue(ids.has(r.a) && ids.has(r.b) && !!r.source, `${r.a}/${r.b}`); });
    });

    suite.test('GameSession：從沒進大街也會在換季生子，存檔只寫一次；旗標關閉時完全沒變化', async () => {
        const adapter = new MemoryStorageAdapter();
        let writes = 0;
        const rawSet = adapter.set.bind(adapter);
        (adapter as unknown as { set: (k: string, v: unknown) => Promise<void> }).set = async (k: string, v: unknown) => { writes++; await rawSet(k, v); };
        const s = new GameSession(51);
        s.setSaveService(new PlayerSaveService(adapter));
        s.startNewGame(51);
        const base = s.roster[0] as unknown as Record<string, unknown>;
        const mk = (id: string, gender: string): never => ({ ...base, id, gender, age: 25, status: 'Active', isMentorCard: false }) as never;
        const priv = s as unknown as { _roster: { replaceAll(list: unknown[]): void }; _lifeBonds: LifeBond[] };
        priv._roster.replaceAll([mk('g_a', '男'), mk('g_b', '女')]);
        const startSeason = s.gameTime.totalSeasonsElapsed;
        priv._lifeBonds = [{ a: 'g_a', b: 'g_b', kind: 'married', seasonIndex: startSeason }];
        // 旗標關閉：推到滿期也不生
        let offWrites = 0;
        for (let i = 0; i < CFG.firstChildMinSeasonsMarried; i++) { const w = writes; await s.advanceSeason(); offWrites = writes - w; }
        assert.equals(0, s.lifeDojoCandidates().length);
        assert.equals(0, s.lastLifeBondBirths.length);
        // 開啟後下一次換季補齊首胎（出生季＝到期季，不是現在）
        setLifeBondsEnabled(true);
        try {
            const before = writes;
            await s.advanceSeason();
            assert.equals(1, s.lifeDojoCandidates().length);
            assert.equals(1, s.lastLifeBondBirths.length);
            assert.equals(startSeason + CFG.firstChildMinSeasonsMarried, s.lastLifeBondBirths[0].seasonIndex);
            assert.equals(offWrites, writes - before, '生子不增加寫入次數（併入換季那一次存檔）');
            // 一方死亡後不再生
            priv._roster.replaceAll([mk('g_a', '男'), { ...(mk('g_b', '女') as unknown as Record<string, unknown>), status: 'dead' } as never]);
            for (let i = 0; i < CFG.childIntervalSeasons + 1; i++) await s.advanceSeason();
            assert.equals(1, s.lifeDojoCandidates().length);
        } finally { setLifeBondsEnabled(null); }
    });

    return suite;
}

export function createLifeBondsWidowSuite(): TestSuite {
    const suite = new TestSuite('LifeBonds 喪偶再婚（使用者 12/22：隔 4 季）');
    const next: LifeBondPerson = { id: 'g_c', age: 30, female: false };

    /** g_a、g_b 第 2 季成婚，g_a 第 10 季過世；g_b 與 g_c 已是知己 */
    function widowed(): LifeBond[] {
        const both = becomeConfidants(married(), bride, next, MIN, 3);
        if (!both.ok) throw new Error(both.reason);
        return Array.from(widowLifeBonds(both.bonds, (id) => id === 'g_a', 10));
    }

    suite.test('過世當季起算 4 季：第 3 季還不行，第 4 季可以再婚', () => {
        assert.equals(4, CFG.remarryWaitSeasons);
        const bonds = widowed();
        assert.equals('mourning', reasonOf(marryConfidants(bonds, bride, next, MIN, 10)));
        assert.equals('mourning', reasonOf(marryConfidants(bonds, next, bride, MIN, 13)));
        const again = marryConfidants(bonds, bride, next, MIN, 14);
        if (!again.ok) throw new Error(again.reason);
        assert.equals(1, again.bonds.filter((b) => b.kind === 'married').length);
        assert.equals(1, again.bonds.filter((b) => b.kind === 'widowed').length, '前一段紀錄保留');
    });

    suite.test('重複登記不會把過世季往後推；配偶都在世或只是知己不受影響', () => {
        const bonds = widowed();
        assert.isTrue(widowLifeBonds(bonds, (id) => id === 'g_a', 12) === bonds);
        assert.isTrue(isLifeMourning(bonds, 'g_b', 13));
        assert.isFalse(isLifeMourning(bonds, 'g_b', 14));
        assert.isFalse(isLifeMourning(bonds, 'g_c', 10));
        const friends = confidants();
        assert.isTrue(widowLifeBonds(friends, () => true, 5) === friends);
        const alivePair = married();
        assert.isTrue(widowLifeBonds(alivePair, () => false, 5) === alivePair);
    });

    suite.test('喪偶後不再與亡者生子；讀檔保留喪偶紀錄', () => {
        const bonds = widowed();
        assert.equals(0, settleLifeBirths(bonds, [], 50, alive).births.length);
        assert.equals(JSON.stringify(bonds), JSON.stringify(normalizeLifeBonds(JSON.parse(JSON.stringify(bonds)))));
    });

    suite.test('GameSession：換季老死、移出名冊後仍記得過世季；存讀檔後滿 4 季才能再婚', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = new GameSession(61);
        s.setSaveService(new PlayerSaveService(adapter));
        s.startNewGame(61);
        const base = s.roster[0] as unknown as Record<string, unknown>;
        const mk = (id: string, gender: string, age: number): never => ({ ...base, id, templateId: id, gender, age, status: 'Active', isMentorCard: false }) as never;
        type Priv = { _roster: { getAll(): Array<{ id: string }>; replaceAll(list: unknown[]): void }; _lifeBonds: LifeBond[]; pairAffinity(a: string, b: string): number };
        const priv = s as unknown as Priv;
        priv._roster.replaceAll([mk('g_a', '男', 500), mk('g_b', '女', 25), mk('g_c', '男', 25)]);
        (s as unknown as { _leadGeneralId: string })._leadGeneralId = 'g_c'; // 成年當家
        priv._lifeBonds = [
            { a: 'g_a', b: 'g_b', kind: 'married', seasonIndex: 0 },
            { a: 'g_b', b: 'g_c', kind: 'confidant', seasonIndex: 0 },
        ];
        setLifeBondsEnabled(true);
        try {
            await s.advanceSeason();
            const died = s.gameTime.totalSeasonsElapsed;
            assert.equals('widowed', s.lifeBonds[0].kind);
            assert.equals(died, s.lifeBonds[0].seasonIndex);
            assert.isTrue(s.isLifeBondMarried('g_b'), '等待期內玩家也不能提親');
            await s.save();
            const r = new GameSession(62);
            r.setSaveService(new PlayerSaveService(adapter));
            assert.isTrue(await r.load());
            const rp = r as unknown as Priv;
            rp.pairAffinity = () => 100;
            rp._roster.replaceAll(rp._roster.getAll().filter((g) => g.id !== 'g_a'));
            for (let i = 0; i < CFG.remarryWaitSeasons - 1; i++) await r.advanceSeason();
            assert.equals('mourning', r.marryLifeConfidants('g_b', 'g_c').reason);
            await r.advanceSeason();
            assert.equals(died, r.lifeBonds[0].seasonIndex);
            assert.isFalse(r.isLifeBondMarried('g_b'));
            assert.isTrue(r.marryLifeConfidants('g_b', 'g_c').ok);
        } finally { setLifeBondsEnabled(null); }
    });

    suite.test('GameSession：陣亡（戰後結算路徑）也會記下過世季', () => {
        const s = new GameSession(63);
        s.startNewGame(63);
        const before = [{ id: 'g_a', templateId: 'g_a', name: '甲', faction: 'player', age: 30, status: 'Active' }];
        const id = before[0].id;
        const priv = s as unknown as { _lifeBonds: LifeBond[]; _settleDeaths(b: unknown, a: unknown, season: number): void };
        priv._lifeBonds = [{ a: id, b: 'zz', kind: 'married', seasonIndex: 0 }];
        priv._settleDeaths(before, before.map((g) => ({ ...g, status: 'dead' })), 7);
        assert.equals(JSON.stringify([{ a: id, b: 'zz', kind: 'widowed', seasonIndex: 7 }]), JSON.stringify(s.lifeBonds));
    });

    return suite;
}
