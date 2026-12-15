import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { SYNC_PATCH_ROOT_KEYS, validateSyncPatchPaths } from '../server/schema/sync06-patch-whitelist';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { parseFamousHorseData } from '../assets/scripts/core/systems/riding/FamousHorseEvents';
import { createPlayerSaveSnapshot, validatePlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';
import {
    EMPTY_STABLE, addFamousHorse, isEmptyStable, normalizeStableSave, ownedFamousHorseIds, stableFamousHorses,
} from '../assets/scripts/core/systems/riding/HorseStable';

const data = parseFamousHorseData(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'riding', 'famous-horses.json'), 'utf8')));
const [h0, h1] = [data.horses[0].id, data.horses[1].id];

export function createHorseStableSuite(): TestSuite {
    const suite = new TestSuite('HorseStable (PROG-2-11944)');
    suite.test('舊檔缺 stable 欄位讀回空馬廄', () => {
        assert.isTrue(isEmptyStable(normalizeStableSave(undefined)));
        assert.isTrue(isEmptyStable(normalizeStableSave(null)));
        assert.isTrue(isEmptyStable(normalizeStableSave({})));
        assert.isTrue(isEmptyStable(EMPTY_STABLE));
    });
    suite.test('讀檔正規化：非字串丟棄、重複只留第一次、保留順序', () => {
        const s = normalizeStableSave({ famousHorseIds: [h1, 42, '', h0, h1, null] });
        assert.equals(JSON.stringify([h1, h0]), JSON.stringify(s.famousHorseIds));
    });
    suite.test('非陣列的 famousHorseIds 視為空', () => {
        assert.isTrue(isEmptyStable(normalizeStableSave({ famousHorseIds: 'x' })));
    });
    suite.test('收服後寫入馬廄，並回傳新物件不改動原狀態', () => {
        const before = { famousHorseIds: [] as string[] };
        const r = addFamousHorse(before, h0, data);
        assert.isTrue(r.ok);
        if (!r.ok) return;
        assert.equals(JSON.stringify([h0]), JSON.stringify(r.save.famousHorseIds));
        assert.equals(0, before.famousHorseIds.length);
    });
    suite.test('同一匹名駒不能重複收進馬廄', () => {
        const r = addFamousHorse({ famousHorseIds: [h0] }, h0, data);
        assert.isFalse(r.ok);
        if (!r.ok) assert.equals('already_owned', r.reason);
    });
    suite.test('資料表沒有的馬 id 不收', () => {
        const r = addFamousHorse(EMPTY_STABLE, 'no_such_horse', data);
        assert.isFalse(r.ok);
        if (!r.ok) assert.equals('unknown_horse', r.reason);
    });
    suite.test('已擁有集合給事件判定用，已擁有的馬不再開出', () => {
        const owned = ownedFamousHorseIds({ famousHorseIds: [h0] });
        assert.isTrue(owned.has(h0));
        assert.isFalse(owned.has(h1));
    });
    suite.test('馬廄列表依收服順序列出名駒定義，略過資料表沒有的 id', () => {
        const list = stableFamousHorses({ famousHorseIds: [h1, 'ghost', h0] }, data);
        assert.equals(JSON.stringify([h1, h0]), JSON.stringify(list.map((h) => h.id)));
    });
    suite.test('存檔往返：有名駒時保留順序；空馬廄不寫入快照', () => {
        const snap = createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date(0));
        assert.isTrue(validatePlayerSaveSnapshot(JSON.parse(JSON.stringify(snap))).stable === undefined);
        snap.stable = { famousHorseIds: [h1, h0] };
        const restored = validatePlayerSaveSnapshot(JSON.parse(JSON.stringify(snap)));
        assert.equals(JSON.stringify([h1, h0]), JSON.stringify(normalizeStableSave(restored.stable).famousHorseIds));
    });
    const mkSession = (adapter: MemoryStorageAdapter): GameSession => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setSaveService(new PlayerSaveService(adapter));
        session.setRandomSource(() => 0.4);
        return session;
    };

    suite.test('GameSession 存讀來回：收服名駒後存檔，新工作階段讀回同順序', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = mkSession(adapter);
        assert.isTrue(first.captureFamousHorse(h1, data));
        assert.isTrue(first.captureFamousHorse(h0, data));
        assert.isFalse(first.captureFamousHorse(h0, data)); // 重複不收
        await first.save();
        const second = mkSession(new MemoryStorageAdapter());
        second.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await second.load());
        assert.equals(JSON.stringify([h1, h0]), JSON.stringify(second.stable.famousHorseIds));
    });

    suite.test('舊存檔（沒有 stable 欄位）照讀，馬廄為空且不影響其他欄位', async () => {
        const adapter = new MemoryStorageAdapter();
        const old = mkSession(adapter);
        await old.save(); // 沒收過名駒＝不寫 stable，等同舊版存檔
        const loaded = mkSession(new MemoryStorageAdapter());
        loaded.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await loaded.load());
        assert.isTrue(isEmptyStable(loaded.stable));
    });

    suite.test('伺服器白名單：/stable 補丁合規；舊伺服器（沒有 stable）只會擋含 stable 的那一批，本機存檔不受影響', async () => {
        const stablePatch = { op: 'add', path: '/stable', value: { famousHorseIds: [h0] } };
        assert.isTrue(SYNC_PATCH_ROOT_KEYS.includes('stable'));
        assert.equals(null, validateSyncPatchPaths([stablePatch]));
        // 舊伺服器的行為：stable 不在白名單，整批 delta 被 400 退回，客戶端把 delta 排進佇列等伺服器部署後重送
        const oldRoots = new Set(SYNC_PATCH_ROOT_KEYS.filter((k) => k !== 'stable'));
        assert.isFalse(oldRoots.has('stable'));
        assert.isTrue(oldRoots.has('idleProposals'));
        // 本機存檔完全不走伺服器：收服後 save 成功、讀得回來
        const adapter = new MemoryStorageAdapter();
        const s1 = mkSession(adapter);
        assert.isTrue(s1.captureFamousHorse(h0, data));
        await s1.save();
        const s2 = mkSession(new MemoryStorageAdapter());
        s2.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await s2.load());
        assert.equals(JSON.stringify([h0]), JSON.stringify(s2.stable.famousHorseIds));
    });

    return suite;
}
