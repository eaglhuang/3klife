/**
 * WorldWiring.test.ts — 天下資料接上存檔與換季：整理壞資料、舊檔補法、開關關著不產生欄位、分片與白名單一致
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, unknownSaveFields, validatePlayerSaveSnapshot, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

import { createRivalWorld, normalizeRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setSavedWorldCities, setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { backfillWorldCities, runWorldLordSeason } from '../assets/scripts/core/world/WorldLordSeason';
import { clearedWorldSave, emptyWorldSave, normalizeWorldSaveFields, WORLD_SAVE_KEYS } from '../assets/scripts/core/world/WorldTruthSave';
import { WORLD_LIMITS } from '../assets/scripts/shared/lords/WorldTruth';
import { B_SLICE_OWNERSHIP, B_FIXED_SLICES, mergeBSave, splitBSave } from '../assets/scripts/shared/api/BSaveSlicer';
import { expandDeferredRoots, NEW_SAVE_ROOTS } from '../assets/scripts/core/systems/SyncDeltaDefer';
import { SYNC_PATCH_ROOT_KEYS, SYNC_ROOT_KEY_KINDS, validateSyncPatchPaths, validateSyncPatchValues } from '../server/schema/sync06-patch-whitelist';
import { applyJsonPatches } from '../server/src/sync';
import { DeltaPatchBuilder } from '../assets/scripts/core/services/DeltaPatchBuilder';

/** 大地圖總開關：只在呼叫期間掛上網址參數 */
async function withTable<T>(run: () => T | Promise<T>): Promise<T> {
    const g = globalThis as { location?: unknown };
    const before = g.location;
    g.location = { search: '?worldTableOn=1' };
    setPreviewUrlSwitches(true);
    try { return await run(); } finally { setPreviewUrlSwitches(false); g.location = before; setSavedWorldCities(null); }
}

/** 物件鍵順序不算差異（陣列順序算） */
const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v);
const same = (a: unknown, b: unknown, tag = ''): void => assert.equals(JSON.stringify(canon(a)), JSON.stringify(canon(b)), tag);
const worldPart = (s: object): Record<string, unknown> => Object.fromEntries(WORLD_SAVE_KEYS.filter((k) => k in s).map((k) => [k, (s as Record<string, unknown>)[k]]));

function session(): GameSession {
    const s = new GameSession(5);
    s.setRosterStore(new InMemoryRosterStore([]));
    s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    return s;
}

/** 走 n 季的天下（不經 GameSession） */
function seasons(n: number) {
    let out = runWorldLordSeason(createRivalWorld(), {}, 'sili', 1);
    for (let q = 2; q <= n; q++) out = runWorldLordSeason(out.world, out.saved, 'sili', q);
    return out;
}

export function createWorldWiringSuite(): TestSuite {
    const suite = new TestSuite('WorldWiring（天下資料接存檔與換季）');

    suite.test('舊檔補城：61 城都有列，各家守軍不超過總兵，補兩次一樣', () => {
        const nations = createRivalWorld().nations;
        const cities = backfillWorldCities('sili', nations);
        assert.equals(61, Object.keys(cities).length);
        for (const n of nations) {
            const used = Object.values(cities).filter((c) => c.ownerId === n.id).reduce((a, c) => a + c.garrison, 0);
            assert.isTrue(used <= n.troops, `${n.id} ${used}>${n.troops}`);
        }
        same(cities, backfillWorldCities('sili', nations));
    });

    suite.test('走二十季：同樣輸入同樣結果；寫出再整理回來逐欄相同', () => {
        const a = seasons(20);
        same(a.saved, seasons(20).saved, '決定性');
        same(a.saved, normalizeWorldSaveFields(JSON.parse(JSON.stringify(a.saved))), '整理後不走樣');
        assert.isTrue(!!a.saved.worldCities && !!a.saved.worldPacts && !!a.saved.worldLordPlans);
        for (const n of a.world.nations) assert.isTrue(n.troops >= 0 && (n.resources?.gold ?? 0) >= 0 && (n.resources?.food ?? 0) >= 0, n.id);
    });

    suite.test('壞資料不丟例外：型別錯、缺 id、未知列舉、超上限、危險鍵名', () => {
        same({}, normalizeWorldSaveFields({ worldCities: 1, worldWars: {}, worldPacts: 'x', worldLordPlans: [], worldOfficers: null, worldRulers: false, pendingAcademyYearSeasons: -2 }));
        const bad = normalizeWorldSaveFields(JSON.parse('{"worldCities":{"__proto__":{"ownerId":"wei","garrison":1},"a":{"ownerId":"wei","garrison":-5},"b":{"ownerId":"wei","garrison":1.5}},'
            + '"worldWars":[{"warId":"w"},null],"worldOfficers":{"x":{"status":"sleeping"}},"worldPacts":[{"a":"wu","b":"shu","relation":1}],"pendingAcademyYearSeasons":9}'));
        same({ worldCities: { a: { ownerId: 'wei', garrison: 0 } }, worldWars: [], worldPacts: [], worldOfficers: {}, pendingAcademyYearSeasons: 4 }, bad);
        const war = (i: number) => ({ warId: `w${i}`, attackerId: 'wei', defenderId: 'wu', cityId: 'c', startSeason: 0, attackerTroops: 1, endSeason: i, outcome: 'peace' });
        const many = normalizeWorldSaveFields({ worldWars: [...Array.from({ length: 80 }, (_, i) => war(i)), { ...war(99), endSeason: undefined, outcome: undefined }] });
        assert.equals(WORLD_LIMITS.wars, many.worldWars!.length);
        assert.equals('w99', many.worldWars![0].warId);
        assert.equals(79, many.worldWars![1].endSeason!);
    });

    suite.test('分片與白名單：七欄各一片、切開再合併相同，上傳清單與型別一致', () => {
        const fields = { ...seasons(12).saved, pendingAcademyYearSeasons: 2 };
        const snapshot = { schemaVersion: 1, ...fields } as Record<string, unknown>;
        const { slices } = splitBSave(snapshot);
        same(worldPart(snapshot), worldPart(mergeBSave({}, slices)));
        for (const key of WORLD_SAVE_KEYS) {
            const own = Object.entries(B_FIXED_SLICES).filter(([, f]) => f.includes(key));
            assert.isTrue(own.length === 1 && own[0][1].length === 1 && B_SLICE_OWNERSHIP[own[0][0]] === 'mirror', key);
            assert.isTrue(SYNC_PATCH_ROOT_KEYS.includes(key) && !!SYNC_ROOT_KEY_KINDS[key], key);
        }
    });

    suite.test('空值原樣保留；缺欄不生出欄位', () => {
        const empty = emptyWorldSave();
        same(empty, normalizeWorldSaveFields(empty));
        same({}, normalizeWorldSaveFields({}));
        same({ worldPacts: [], pendingAcademyYearSeasons: 0 }, clearedWorldSave({ worldPacts: [{ a: 'a', b: 'b', relation: 0, alliedUntil: 0, truceUntil: 0, grudgeA: 0, grudgeB: 0 }], pendingAcademyYearSeasons: 0 }));
    });

    suite.test('開關開著但還沒換季：七欄都寫出空值', async () => {
        const s = session();
        const written = await withTable(async () => worldPart(s.createSnapshot()));
        same(worldPart(emptyWorldSave() as unknown as Record<string, unknown>), written);
    });

    suite.test('守軍：六成平均分，餘數照城 id 從第一座補 1', () => {
        const world = createRivalWorld();
        const cities = backfillWorldCities('sili', world.nations);
        for (const n of world.nations) {
            const mine = Object.keys(cities).filter((id) => cities[id].ownerId === n.id).sort();
            if (mine.length === 0) continue;
            const g = mine.map((id) => cities[id].garrison);
            assert.equals(Math.floor((n.troops * 6) / 10), g.reduce((a, b) => a + b, 0), n.id);
            assert.isTrue(g.every((v, i) => i === 0 || g[i - 1] >= v) && g[0] - g[g.length - 1] <= 1, `${n.id} ${g.join()}`);
        }
    });

    suite.test('他國勢力自己一片', () => {
        assert.equals('rivals', B_FIXED_SLICES.rivals.join());
        assert.equals('mirror', B_SLICE_OWNERSHIP.rivals);
    });

    suite.test('舊版保留與讀檔整理：不認得的照抄、認得的整理過', () => {
        setWorldTableOnForTest(false); // 關著才成立：開著時世界欄位會被整理保留
        try {
            assert.equals(0, Object.keys(unknownSaveFields(seasons(3).saved)).length);
            const base = JSON.parse(JSON.stringify(session().createSnapshot())) as PlayerSaveSnapshot;
            const out = validatePlayerSaveSnapshot({ ...base, worldCities: { a: { ownerId: 'wei', garrison: 3 } }, worldWars: 'bad' } as never);
            same({ worldCities: { a: { ownerId: 'wei', garrison: 3 } } }, worldPart(out));
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('毀約冷卻存檔再讀仍在', () => {
        const world = createRivalWorld();
        const nations = world.nations.map((n) => (n.id === 'wu' ? { ...n, rejoinBlockedUntil: 9 } : n));
        assert.equals(9, normalizeRivalWorld(JSON.parse(JSON.stringify({ nations }))).nations.find((n) => n.id === 'wu')!.rejoinBlockedUntil!);
    });

    suite.test('領地數照城表；玩家滅掉的勢力仗作罷；糧金不超過上限', () => {
        const world = createRivalWorld();
        const first = runWorldLordSeason(world, {}, 'sili', 1);
        for (const n of first.world.nations) {
            const held = Object.values(first.saved.worldCities!).filter((c) => c.ownerId === n.id).length;
            assert.equals(held, n.territories);
        }
        const war = { warId: 'w', attackerId: 'wei', defenderId: 'wu', cityId: 'x', startSeason: 1, attackerTroops: 900, officerIds: ['cao-ren'], allies: [], rounds: [] };
        const rich = world.nations.map((n) => (n.id === 'wei' ? { ...n, fallen: true, territories: 0 } : { ...n, resources: { ...n.resources!, food: 10000, gold: 999999 } }));
        const out = runWorldLordSeason({ nations: rich }, { worldWars: [war], worldOfficers: { 'cao-ren': { status: 'marching' } } }, 'sili', 2);
        assert.equals('lordFell', out.saved.worldWars!.find((w) => w.warId === 'w')!.outcome!);
        assert.isTrue(out.saved.worldOfficers?.['cao-ren'] === undefined);
        assert.isTrue(Object.values(out.saved.worldCities!).every((c) => c.ownerId !== 'wei'));
        same(normalizeRivalWorld(out.world).nations.map((n) => n.resources), out.world.nations.map((n) => n.resources), '上限');
    });

    suite.test('差異上傳：七欄型別對得上；陣列縮短與清空經白名單驗證、伺服器依序套用後相同', () => {
        const kinds = { worldCities: 'object', worldWars: 'array', worldPacts: 'array', worldLordPlans: 'object', worldOfficers: 'object', worldRulers: 'object', pendingAcademyYearSeasons: 'number' };
        for (const [key, kind] of Object.entries(kinds)) assert.equals(kind, SYNC_ROOT_KEY_KINDS[key], key);
        const full = seasons(12).saved;
        assert.isTrue((full.worldWars?.length ?? 0) >= 3, '要有夠多戰事才測得到縮短');
        const next = [
            { ...full, worldWars: full.worldWars!.slice(3), worldPacts: [] },
            { ...full, worldCities: {}, worldWars: [], worldPacts: [], worldLordPlans: {}, worldOfficers: {}, worldRulers: {}, pendingAcademyYearSeasons: 0 },
        ];
        for (const current of next) {
            const base = JSON.parse(JSON.stringify({ ...full, pendingAcademyYearSeasons: 3 }));
            const want = JSON.parse(JSON.stringify(current));
            const patches = DeltaPatchBuilder.build(base, want) as Parameters<typeof applyJsonPatches>[1];
            assert.isTrue(validateSyncPatchPaths(patches) === null, String(validateSyncPatchPaths(patches)));
            assert.isTrue(validateSyncPatchValues(patches) === null, String(validateSyncPatchValues(patches)));
            same(want, applyJsonPatches(base, patches), '伺服器套用');
        }
    });

    suite.test('舊伺服器拒收：七欄都在新欄位清單，天下六欄整組延後', () => {
        for (const key of WORLD_SAVE_KEYS) assert.isTrue(NEW_SAVE_ROOTS.includes(key), key);
        const held = expandDeferredRoots(['worldWars']);
        assert.isTrue(WORLD_SAVE_KEYS.every((k) => k === 'pendingAcademyYearSeasons' || held.includes(k)), held.join(','));
    });

    suite.test('諸侯戰報：換季留下真正發生的事，戰事查得到；開關關著是空的', () => withTable(() => {
        const s = session();
        const inner = s as unknown as { _tickWorldLords(w: ReturnType<typeof createRivalWorld>): ReturnType<typeof createRivalWorld> };
        let world = createRivalWorld();
        let battles = 0;
        for (let q = 0; q < 20; q++) {
            world = inner._tickWorldLords(world);
            for (const e of s.peekLordWorldEvents()) {
                if (e.kind !== 'battle') continue;
                battles++;
                assert.isTrue(!!e.targetLordId && !!e.cityId && s.peekLordWorldWar(e.warId!)!.rounds.length > 0);
            }
        }
        assert.isTrue(battles > 0, '諸侯互打要有戰鬥事件');
        setWorldTableOnForTest(false); // 開關關著：不產生戰報
        try { assert.equals(0, s.peekLordWorldEvents().length); } finally { setWorldTableOnForTest(null); }
    }));

    suite.test('諸侯打滅的勢力有滅國通知與天下消息', async () => {
        const s = session();
        const before = createRivalWorld();
        const after = { nations: before.nations.map((n) => (n.id === 'wu' ? { ...n, fallen: true, territories: 0 } : n)) };
        const inner = s as unknown as { _announceLordFalls(a: typeof before, b: typeof before): void; _rivalNotices: string[] };
        inner._announceLordFalls(before, after);
        assert.equals(1, inner._rivalNotices.length);
        assert.equals('wu', s.peekWorldEvents().filter((e) => e.kind === 'occupy')[0].nationId);
        inner._announceLordFalls(after, after);
        assert.equals(1, inner._rivalNotices.length, '已滅的不重報');
    });

    suite.test('換季：開關關著不產生欄位；開著會寫、讀回相同；再關掉原樣保留', async () => {
        const off = session();
        setWorldTableOnForTest(false);
        try {
            await off.advanceSeason();
            same({}, worldPart(off.createSnapshot()));
        } finally { setWorldTableOnForTest(null); }
        const on = session();
        const written = await withTable(async () => {
            for (let i = 0; i < 3; i++) await on.advanceSeason();
            return worldPart(on.createSnapshot());
        });
        assert.isTrue('worldCities' in written && 'worldRulers' in written);
        await withTable(() => on.save());
        assert.isTrue(await on.load());
        same(written, worldPart(on.createSnapshot()), '讀回');
        setWorldTableOnForTest(false);
        try { await on.advanceSeason(); } finally { setWorldTableOnForTest(null); }
        same(written, worldPart(on.createSnapshot()), '開關關著不更新');
        setWorldTableOnForTest(false); // 關著才會是空的；開著新局會放入開局城主
        try {
            on.startNewGame(1);
            same({}, worldPart(on.createSnapshot()), '開新局清掉');
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('戰事指向城主表上沒有的城（壞資料）：換季不丟例外，那場仗作罷', () => {
        const saved = normalizeWorldSaveFields({ worldWars: [{ warId: 'x', attackerId: 'wei', defenderId: 'wu', cityId: 'nope', startSeason: 0, attackerTroops: 10, officerIds: [], allies: [], rounds: [] }] });
        const out = runWorldLordSeason(createRivalWorld(), saved, 'sili', 1);
        assert.equals('withdrawn', out.saved.worldWars!.find((w) => w.warId === 'x')!.outcome!);
    });

    return suite;
}
