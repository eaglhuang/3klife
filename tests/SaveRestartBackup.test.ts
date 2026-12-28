/**
 * SaveRestartBackup.test.ts — 標題設定「重新開始／還原上一局」（PROG-2-12361）
 *
 * 清：備份驗過才清主檔／備份槽／旁路鍵／相關資料，音量等設定鍵不碰。
 * 還原：目前這局與備份對調，兩份都在。
 * 備份失敗：寫入丟錯（空間不足）或讀回對不上，舊檔一個字不動並回 BACKUP_FAILED。
 * 舊版存檔：缺新欄位的舊存檔備份後還原，補欄位升級，可正常讀回。
 */
import { TestSuite, assert } from './TestRunner';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import {
    PlayerSaveService,
    PLAYER_SAVE_COMPANION_KEYS,
    PLAYER_SAVE_KEY,
    PLAYER_SAVE_BACKUP_SUFFIX,
    PLAYER_SAVE_RESTART_SUFFIX,
    PLAYER_SAVE_SWAP_SUFFIX,
    createPlayerSaveSnapshot,
} from '../assets/scripts/core/services/PlayerSaveService';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { reloadApp, runRestartJob } from '../assets/scripts/core/services/SaveRestartRunner';
import { SAVE_RESTART_FALLBACK, composeBriefBody, failureKey, savedAtLabel } from '../assets/scripts/core/services/SaveRestartText';

function snapshotWith(stageId: string, generals: string[] = []) {
    const roster = generals.map((id) => ({ id, name: id })) as unknown as Parameters<typeof createPlayerSaveSnapshot>[1];
    return createPlayerSaveSnapshot(createInitialGameTimeState(), roster, new Date(0), undefined, [], null, 1, undefined, 0, undefined, 0, [stageId]);
}

/** 可注入失敗的後端：failSetOn 命中 key 前綴時 set 丟錯；corruptOn 命中時寫進去的內容被破壞 */
class FlakyAdapter extends MemoryStorageAdapter {
    public failSetOn: string | null = null;
    public corruptOn: string | null = null;
    async set<T>(key: string, value: T): Promise<void> {
        if (this.failSetOn && key.startsWith(this.failSetOn)) throw new Error('QuotaExceededError');
        if (this.corruptOn && key.startsWith(this.corruptOn)) { await super.set(key, { v: 1, savedAt: 0, snapshot: null, companions: {} }); return; }
        await super.set(key, value);
    }
}

/** 寫入說成功、實際少資料：dropSet 命中的鍵整個沒寫進去；stripCompanion 指定整局備份裡漏掉的附屬鍵 */
class LossyAdapter extends MemoryStorageAdapter {
    public dropSet: string | null = null;
    public stripIn: string | null = null;
    public stripCompanion: string | null = null;
    async set<T>(key: string, value: T): Promise<void> {
        if (this.dropSet === key) return;
        if (this.stripIn === key && this.stripCompanion) {
            const env = JSON.parse(JSON.stringify(value)) as { companions: Record<string, unknown> };
            delete env.companions[this.stripCompanion];
            await super.set(key, env);
            return;
        }
        await super.set(key, value);
    }
}

const RESTART_KEY = PLAYER_SAVE_KEY + PLAYER_SAVE_RESTART_SUFFIX;
const SWAP_KEY = PLAYER_SAVE_KEY + PLAYER_SAVE_SWAP_SUFFIX;

async function setCompanions(adapter: MemoryStorageAdapter, from: string): Promise<void> {
    for (const key of PLAYER_SAVE_COMPANION_KEYS) await adapter.set(key, { from, key });
}

async function companionsFrom(adapter: MemoryStorageAdapter): Promise<string> {
    const out: string[] = [];
    for (const key of PLAYER_SAVE_COMPANION_KEYS) out.push((await adapter.get<{ from: string }>(key))?.from ?? 'none');
    return Array.from(new Set(out)).join(',');
}

export function createSaveRestartBackupSuite(): TestSuite {
    const suite = new TestSuite('SaveRestartBackup (重新開始／還原上一局 PROG-2-12361)');

    /** 傳承相關儲存（教官卡、英靈卡、歸檔）寫在快照外；重新開始不清掉的話，新局會讀到上一局的人 */
    const LINEAGE_KEYS = ['mentor_cards', 'spirit_cards', 'generals_archive_l5', 'compact_ancestors', 'pending_delete_queue',
        'branch_summaries', 'compaction_log', 'breeding_quota_records', 'battle_logs_recent', 'battle_logs_quarterly'];

    suite.test('重新開始清掉教官卡／英靈卡等傳承資料；還原上一局拿得回來', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        await service.save(snapshotWith('s1', ['a']), 1);
        for (const key of LINEAGE_KEYS) await adapter.set(key, [{ from: 'old', key }]);
        assert.isTrue((await service.restartWithBackup()).ok);
        for (const key of LINEAGE_KEYS) assert.equals(null, await adapter.get(key));
        const next = new PlayerSaveService(adapter);
        await next.save(snapshotWith('n1', ['b']), 1);
        assert.isTrue((await next.restoreFromRestartBackup()).ok);
        for (const key of LINEAGE_KEYS) assert.equals('old', (await adapter.get<{ from: string }[]>(key))?.[0].from);
    });

    const archived = async (adapter: MemoryStorageAdapter): Promise<string> =>
        JSON.stringify((await adapter.get<unknown>(`${PLAYER_SAVE_KEY}.lineage-archive`)) ?? null);
    /** 任何地方（現行鍵、歸檔、備份槽、另存副本）還找得到這張卡 */
    const somewhere = async (adapter: MemoryStorageAdapter, card: string): Promise<boolean> => {
        const keys = ['mentor_cards', ...['.lineage-archive', '.restart', '.restart.swap', '.loadfail', '.loadfail.prev', '.loadfail.best', '.prerestore'].map((s) => PLAYER_SAVE_KEY + s)];
        for (const key of keys) if (JSON.stringify((await adapter.get<unknown>(key)) ?? null).includes(`"${card}"`)) return true;
        return false;
    };
    const game = async (adapter: MemoryStorageAdapter, stage: string, card: string): Promise<PlayerSaveService> => {
        const service = new PlayerSaveService(adapter);
        await service.save(snapshotWith(stage, [stage]), 1);
        await adapter.set('mentor_cards', [card]);
        return service;
    };
    /** 歸檔鍵寫不進去 */
    class NoArchive extends MemoryStorageAdapter {
        public full = false;
        override async set<T>(key: string, value: T): Promise<void> {
            if (this.full && key.endsWith('.lineage-archive')) throw new Error('QuotaExceededError');
            await super.set(key, value);
        }
    }

    suite.test('連續重開兩次：第一局的卡進歸檔，新局看不到', async () => {
        const adapter = new MemoryStorageAdapter();
        assert.isTrue((await (await game(adapter, 'g1', 'c1')).restartWithBackup()).ok);
        assert.isTrue((await (await game(adapter, 'g2', 'c2')).restartWithBackup()).ok);
        assert.equals(null, await adapter.get('mentor_cards'));
        assert.isTrue((await archived(adapter)).includes('"c1"'));
    });

    suite.test('讀檔失敗按放棄：卡移出現行鍵、進歸檔', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = await game(adapter, 'g1', 'c1');
        await adapter.set(PLAYER_SAVE_KEY, { bad: 1 });
        assert.isTrue(await service.abandonUnreadableSave());
        assert.equals(null, await adapter.get('mentor_cards'));
        assert.isTrue((await archived(adapter)).includes('"c1"'));
    });

    suite.test('放棄時歸檔寫不進去：卡留在現行鍵', async () => {
        const adapter = new NoArchive();
        const service = await game(adapter, 'g1', 'c1');
        await adapter.set(PLAYER_SAVE_KEY, { bad: 1 });
        adapter.full = true;
        assert.isTrue(await service.abandonUnreadableSave());
        assert.equals('c1', (await adapter.get<string[]>('mentor_cards'))?.[0]);
    });

    suite.test('第二次重開時歸檔寫不進去：回 BACKUP_FAILED，兩局的卡都在', async () => {
        const adapter = new NoArchive();
        await (await game(adapter, 'g1', 'c1')).restartWithBackup();
        const second = await game(adapter, 'g2', 'c2');
        adapter.full = true;
        assert.isFalse((await second.restartWithBackup()).ok);
        assert.equals('c2', (await adapter.get<string[]>('mentor_cards'))?.[0]);
        assert.isTrue(await somewhere(adapter, 'c1'));
    });

    suite.test('寫備份失敗：卡原地不動', async () => {
        const adapter = new FlakyAdapter();
        const service = await game(adapter, 'g1', 'c1');
        adapter.failSetOn = RESTART_KEY;
        assert.isFalse((await service.restartWithBackup()).ok);
        assert.equals('c1', (await adapter.get<string[]>('mentor_cards'))?.[0]);
    });

    suite.test('還原上一局來回兩次，再重開：卡都找得到', async () => {
        const adapter = new MemoryStorageAdapter();
        await (await game(adapter, 'g1', 'c1')).restartWithBackup();
        let service = await game(adapter, 'g2', 'c2');
        for (const expect of ['c1', 'c2', 'c1']) {
            assert.isTrue((await service.restoreFromRestartBackup()).ok);
            assert.equals(expect, (await adapter.get<string[]>('mentor_cards'))?.[0]);
            service = new PlayerSaveService(adapter);
        }
        assert.isTrue((await service.restartWithBackup()).ok);
        for (const card of ['c1', 'c2']) assert.isTrue(await somewhere(adapter, card));
    });

    suite.test('主檔讀不出時還原上一局：現行的卡不被蓋掉就消失', async () => {
        const adapter = new MemoryStorageAdapter();
        await (await game(adapter, 'g1', 'c1')).restartWithBackup();
        const service = await game(adapter, 'g2', 'c2');
        await adapter.set(PLAYER_SAVE_KEY, { bad: 1 });
        await adapter.delete(PLAYER_SAVE_KEY + PLAYER_SAVE_BACKUP_SUFFIX);
        assert.isTrue((await service.restoreFromRestartBackup()).ok);
        assert.isTrue((await archived(adapter)).includes('"c2"'));
    });

    suite.test('空間不足清另存副本：副本裡的卡先歸檔；歸檔寫不進去就保留卡', async () => {
        for (const full of [false, true]) {
            const adapter = new NoArchive();
            const service = await game(adapter, 'g1', 'live');
            await adapter.set(PLAYER_SAVE_KEY + '.prerestore', { v: 1, savedAt: 1, entries: { 'player.save': { big: 'x' }, mentor_cards: ['c9'] } });
            adapter.full = full;
            const write = adapter.setIfMatches.bind(adapter);
            let failed = false;
            adapter.setIfMatches = async (guard, matches, entries) => {
                if (!failed) { failed = true; throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); }
                return write(guard, matches, entries);
            };
            await service.save(snapshotWith('g1b'), 2);
            assert.isTrue(await somewhere(adapter, 'c9'));
        }
    });

    suite.test('舊版整局備份沒收傳承資料：還原成功且不刪掉現有的教官卡／英靈卡', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        await service.save(snapshotWith('s1', ['a']), 1);
        assert.isTrue((await service.restartWithBackup()).ok);
        const env = (await adapter.get<{ companions: Record<string, unknown> }>(RESTART_KEY))!;
        for (const key of LINEAGE_KEYS) delete env.companions[key];
        await adapter.set(RESTART_KEY, env);
        const next = new PlayerSaveService(adapter);
        await next.save(snapshotWith('n1', ['b']), 1);
        for (const key of LINEAGE_KEYS) await adapter.set(key, [{ from: 'kept', key }]);
        assert.isTrue((await next.restoreFromRestartBackup()).ok);
        for (const key of LINEAGE_KEYS) assert.equals('kept', (await adapter.get<{ from: string }[]>(key))?.[0].from);
    });

    suite.test('重新開始：備份驗過後清掉主檔（版本戳進號）、相關資料；設定鍵保留；沒有存檔回 NO_SAVE', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        assert.equals('NO_SAVE', (await service.restartWithBackup()) .ok === false ? 'NO_SAVE' : 'x');
        await service.save(snapshotWith('s1', ['a', 'b']), 5);
        await service.save(snapshotWith('s2', ['a', 'b', 'c']), 6); // 產生 .bak
        await adapter.set('rollup_history', { n: 1 });
        await adapter.set('sync.meta', { seq: 9 });
        await adapter.set('settings.audio', { volume: 0.3 });
        const brief = await service.describeCurrent();
        assert.equals(3, brief?.generals ?? 0);
        const res = await service.restartWithBackup(1000);
        assert.isTrue(res.ok);
        assert.equals(null, await adapter.get(PLAYER_SAVE_KEY));
        assert.equals(null, await adapter.get(PLAYER_SAVE_KEY + PLAYER_SAVE_BACKUP_SUFFIX));
        assert.equals(7, await adapter.get(PLAYER_SAVE_KEY + '.rev'), '版本戳只增不減：清檔進一號');
        assert.equals(null, await adapter.get('rollup_history'));
        assert.equals(null, await adapter.get('sync.meta'));
        assert.equals(0.3, ((await adapter.get<{ volume: number }>('settings.audio')) ?? { volume: 0 }).volume);
        assert.equals(null, await service.load());
        const kept = await service.describeRestartBackup();
        assert.equals(3, kept?.generals ?? 0);
        assert.equals(1000, kept?.savedAt ?? 0);
    });

    suite.test('還原上一局：目前這局與備份對調，兩份都在，相關資料一起換回', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        await service.save(snapshotWith('old', ['a', 'b', 'c']));
        await adapter.set('rollup_history', { from: 'old' });
        await service.restartWithBackup(1000);
        await service.save(snapshotWith('new', ['x']));
        await adapter.set('rollup_history', { from: 'new' });
        const res = await service.restoreFromRestartBackup(2000);
        assert.isTrue(res.ok);
        const nowMain = await service.load();
        assert.equals(3, nowMain?.roster.length ?? 0);
        assert.equals(JSON.stringify({ from: 'old' }), JSON.stringify(await adapter.get('rollup_history')));
        const swapped = await service.describeRestartBackup();
        assert.equals(1, swapped?.generals ?? 0);
        assert.equals(2000, swapped?.savedAt ?? 0);
        assert.equals(null, await adapter.get(PLAYER_SAVE_KEY + PLAYER_SAVE_SWAP_SUFFIX));
        // 再還原一次＝換回新的那局
        assert.isTrue((await service.restoreFromRestartBackup(3000)).ok);
        assert.equals(1, (await service.load())?.roster.length ?? 0);
        assert.equals(JSON.stringify({ from: 'new' }), JSON.stringify(await adapter.get('rollup_history')));
    });

    suite.test('還原：目前沒有存檔時直接讀回備份；沒有備份回 NO_BACKUP；備份壞掉回 BACKUP_INVALID 且不動目前這局', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        assert.equals('NO_BACKUP', (await service.restoreFromRestartBackup() as { reason: string }).reason);
        await service.save(snapshotWith('keep', ['a']));
        await service.restartWithBackup(1);
        assert.isTrue((await service.restoreFromRestartBackup(2)).ok);
        assert.equals(1, (await service.load())?.roster.length ?? 0);
        await service.save(snapshotWith('cur', ['a', 'b']));
        await adapter.set(PLAYER_SAVE_KEY + PLAYER_SAVE_RESTART_SUFFIX, { v: 1, savedAt: 1, snapshot: { broken: true }, companions: {} });
        const res = await service.restoreFromRestartBackup(3);
        assert.equals('BACKUP_INVALID', (res as { reason: string }).reason);
        assert.equals(2, (await service.load())?.roster.length ?? 0);
    });

    suite.test('備份寫入失敗（空間不足）：停下，舊檔完全沒動', async () => {
        const adapter = new FlakyAdapter();
        const service = new PlayerSaveService(adapter);
        await service.save(snapshotWith('s1', ['a', 'b']), 3);
        await adapter.set('sync.meta', { seq: 1 });
        const before = JSON.stringify(await adapter.get(PLAYER_SAVE_KEY));
        adapter.failSetOn = PLAYER_SAVE_KEY + PLAYER_SAVE_RESTART_SUFFIX;
        const res = await service.restartWithBackup(1);
        assert.equals('BACKUP_FAILED', (res as { reason: string }).reason);
        assert.equals(before, JSON.stringify(await adapter.get(PLAYER_SAVE_KEY)));
        assert.equals(3, await service.loadRev());
        assert.equals(JSON.stringify({ seq: 1 }), JSON.stringify(await adapter.get('sync.meta')));
    });

    suite.test('備份讀回對不上：同樣停下不清', async () => {
        const adapter = new FlakyAdapter();
        const service = new PlayerSaveService(adapter);
        await service.save(snapshotWith('s1', ['a']));
        adapter.corruptOn = PLAYER_SAVE_KEY + PLAYER_SAVE_RESTART_SUFFIX;
        const res = await service.restartWithBackup(1);
        assert.equals('BACKUP_FAILED', (res as { reason: string }).reason);
        assert.equals(1, (await service.load())?.roster.length ?? 0);
    });

    suite.test('還原中途失敗（暫存鍵寫不進）：目前這局不動', async () => {
        const adapter = new FlakyAdapter();
        const service = new PlayerSaveService(adapter);
        await service.save(snapshotWith('old', ['a', 'b']));
        await service.restartWithBackup(1);
        await service.save(snapshotWith('new', ['x']));
        adapter.failSetOn = PLAYER_SAVE_KEY + PLAYER_SAVE_SWAP_SUFFIX;
        const res = await service.restoreFromRestartBackup(2);
        assert.equals('RESTORE_FAILED', (res as { reason: string }).reason);
        assert.equals(1, (await service.load())?.roster.length ?? 0);
        assert.equals(2, (await service.describeRestartBackup())?.generals ?? 0);
    });

    suite.test('還原最後一步（備份槽）寫不進：回報失敗，原本這局、相關資料、上一局備份都還在（PROG-2-12444）', async () => {
        for (const mode of ['failSetOn', 'corruptOn'] as const) {
            const adapter = new FlakyAdapter();
            const service = new PlayerSaveService(adapter);
            await service.save(snapshotWith('old', ['a', 'b']));
            await adapter.set('rollup_history', { from: 'old' });
            await service.restartWithBackup(1);
            await service.save(snapshotWith('new', ['x']));
            await adapter.set('rollup_history', { from: 'new' });
            adapter[mode] = PLAYER_SAVE_KEY + PLAYER_SAVE_RESTART_SUFFIX;
            const res = await service.restoreFromRestartBackup(2);
            assert.isFalse(res.ok, `${mode} 不可回報成功`);
            assert.equals('RESTORE_FAILED', (res as { reason: string }).reason);
            assert.equals(1, (await service.load())?.roster.length ?? 0, `${mode} 原本這局要還在主檔`);
            assert.equals(JSON.stringify({ from: 'new' }), JSON.stringify(await adapter.get('rollup_history')));
            if (mode === 'failSetOn') {
                // 槽沒被動到：上一局備份仍可還原，空間恢復後再按一次就成功
                assert.equals(2, (await service.describeRestartBackup())?.generals ?? 0);
                assert.equals(null, await adapter.get(PLAYER_SAVE_KEY + PLAYER_SAVE_SWAP_SUFFIX));
                adapter.failSetOn = null;
                assert.isTrue((await service.restoreFromRestartBackup(3)).ok);
                assert.equals(2, (await service.load())?.roster.length ?? 0);
                assert.equals(1, (await service.describeRestartBackup())?.generals ?? 0);
            } else {
                // 槽被寫壞又補不回去：中繼鍵要留著，不能刪
                assert.isTrue((await adapter.get(PLAYER_SAVE_KEY + PLAYER_SAVE_SWAP_SUFFIX)) !== null);
            }
        }
    });

    suite.test('還原換到一半相關資料寫不進：換回原本這局再回報失敗（PROG-2-12444）', async () => {
        const adapter = new FlakyAdapter();
        const service = new PlayerSaveService(adapter);
        await service.save(snapshotWith('old', ['a', 'b']));
        await adapter.set('rollup_history', { from: 'old' });
        await service.restartWithBackup(1);
        await service.save(snapshotWith('new', ['x']));
        adapter.failSetOn = 'rollup_history';
        const res = await service.restoreFromRestartBackup(2);
        assert.equals('RESTORE_FAILED', (res as { reason: string }).reason);
        assert.equals(1, (await service.load())?.roster.length ?? 0);
        assert.equals(2, (await service.describeRestartBackup())?.generals ?? 0);
    });

    suite.test('重新開始：備份說寫成功卻漏了任一附屬資料，停下且舊檔不動（PROG-2-12452）', async () => {
        for (const key of PLAYER_SAVE_COMPANION_KEYS) {
            const adapter = new LossyAdapter();
            const service = new PlayerSaveService(adapter);
            await service.save(snapshotWith('s1', ['a', 'b']));
            await setCompanions(adapter, 'cur');
            adapter.stripIn = RESTART_KEY;
            adapter.stripCompanion = key;
            const res = await service.restartWithBackup(1);
            assert.equals('BACKUP_FAILED', (res as { reason?: string }).reason ?? 'ok', key);
            assert.equals(2, (await service.load())?.roster.length ?? 0);
            assert.equals('cur', await companionsFrom(adapter));
        }
    });

    suite.test('還原：中繼鍵或備份槽說寫成功卻漏了附屬資料，回報失敗、原本這局完整（PROG-2-12452）', async () => {
        for (const slot of [SWAP_KEY, RESTART_KEY]) {
            for (const key of PLAYER_SAVE_COMPANION_KEYS) {
                const adapter = new LossyAdapter();
                const service = new PlayerSaveService(adapter);
                await service.save(snapshotWith('old', ['a', 'b']));
                await setCompanions(adapter, 'old');
                assert.isTrue((await service.restartWithBackup(1)).ok);
                await service.save(snapshotWith('new', ['x']));
                await setCompanions(adapter, 'new');
                adapter.stripIn = slot;
                adapter.stripCompanion = key;
                const res = await service.restoreFromRestartBackup(2);
                assert.equals('RESTORE_FAILED', (res as { reason?: string }).reason ?? 'ok', `${slot} ${key}`);
                assert.equals(1, (await service.load())?.roster.length ?? 0);
                assert.equals('new', await companionsFrom(adapter), `${slot} ${key}`);
                if (slot === RESTART_KEY) assert.isTrue((await adapter.get(SWAP_KEY)) !== null, '備份槽補不回去時中繼鍵要留著');
            }
        }
    });

    suite.test('還原：任一附屬鍵說寫成功卻沒寫進去，不可新舊混在一起，換回原本這局（PROG-2-12452）', async () => {
        for (const key of PLAYER_SAVE_COMPANION_KEYS) {
            const adapter = new LossyAdapter();
            const service = new PlayerSaveService(adapter);
            await service.save(snapshotWith('old', ['a', 'b']));
            await setCompanions(adapter, 'old');
            assert.isTrue((await service.restartWithBackup(1)).ok);
            await service.save(snapshotWith('new', ['x']));
            await setCompanions(adapter, 'new');
            adapter.dropSet = key;
            const res = await service.restoreFromRestartBackup(2);
            assert.equals('RESTORE_FAILED', (res as { reason?: string }).reason ?? 'ok', key);
            assert.equals(1, (await service.load())?.roster.length ?? 0);
            assert.equals('new', await companionsFrom(adapter), key);
            assert.equals(2, (await service.describeRestartBackup())?.generals ?? 0, '上一局備份還在');
            adapter.dropSet = null;
            assert.isTrue((await service.restoreFromRestartBackup(3)).ok, '恢復正常後再按一次就成功');
            assert.equals(2, (await service.load())?.roster.length ?? 0);
            assert.equals('old', await companionsFrom(adapter));
        }
    });

    suite.test('目前沒有存檔時還原少了附屬鍵：回報失敗、不留半套的主檔，備份可再還原（PROG-2-12452）', async () => {
        const adapter = new LossyAdapter();
        const service = new PlayerSaveService(adapter);
        await service.save(snapshotWith('old', ['a', 'b']));
        await setCompanions(adapter, 'old');
        assert.isTrue((await service.restartWithBackup(1)).ok);
        adapter.dropSet = 'rollup_history';
        const res = await service.restoreFromRestartBackup(2);
        assert.equals('RESTORE_FAILED', (res as { reason?: string }).reason ?? 'ok');
        assert.equals(null, await service.load());
        assert.equals('none', await companionsFrom(adapter));
        adapter.dropSet = null;
        assert.isTrue((await service.restoreFromRestartBackup(3)).ok);
        assert.equals('old', await companionsFrom(adapter));
    });

    suite.test('舊版存檔：缺新欄位的舊檔備份後還原，補欄位升級、可正常讀回', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        const modern = snapshotWith('legacy', ['a', 'b']) as unknown as Record<string, unknown>;
        // 舊版：只留早期欄位（拿掉可選的後加欄位），validate 會補上預設值
        const legacy: Record<string, unknown> = { schemaVersion: modern.schemaVersion, savedAt: modern.savedAt, gameTime: modern.gameTime, roster: modern.roster };
        await adapter.set(PLAYER_SAVE_KEY, legacy);
        assert.isTrue((await service.describeCurrent()) !== null, '舊檔本身要能讀');
        assert.isTrue((await service.restartWithBackup(1)).ok);
        assert.equals(null, await adapter.get(PLAYER_SAVE_KEY));
        assert.isTrue((await service.restoreFromRestartBackup(2)).ok);
        const back = await service.load();
        assert.equals(2, back?.roster.length ?? 0);
    });

    suite.test('確認視窗文字：重新開始三行；還原寫清年季與武將數、備份時間；每個失敗原因都有字', () => {
        const cur = { year: 3, season: 2, generals: 41, savedAt: null };
        const bak = { year: 1, season: 4, generals: 12, savedAt: new Date(2026, 11, 16, 9, 5).getTime() };
        const restart = composeBriefBody(SAVE_RESTART_FALLBACK['save.restart.confirm.brief'], cur, null);
        assert.equals(3, restart.split('\n').length, '重新開始說明三行以內');
        assert.isTrue(restart.includes('備份') && restart.includes('還原上一局'));
        const restore = composeBriefBody(SAVE_RESTART_FALLBACK['save.restore.confirm.body'], cur, bak);
        assert.isTrue(restore.includes('第1年第4季') && restore.includes('武將12位') && restore.includes('12/16 09:05'));
        assert.equals('', savedAtLabel(null));
        for (const kind of ['restart', 'restore'] as const) {
            for (const r of ['NO_SAVE', 'BACKUP_FAILED', 'CLEAR_FAILED', 'NO_BACKUP', 'BACKUP_INVALID', 'RESTORE_FAILED'] as const) {
                assert.isTrue(!!SAVE_RESTART_FALLBACK[failureKey(kind, r)], `${kind}/${r} 要有文字`);
            }
        }
    });

    suite.test('大廳按重新開始：遊戲還在跑，等過自動存檔時間再讀存檔，沒被舊狀態寫回；失敗才恢復自動存檔', async () => {
        const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
        const make = async (): Promise<{ adapter: MemoryStorageAdapter; service: PlayerSaveService; session: GameSession; api: ReturnType<typeof createLocalApi>['api'] }> => {
            const adapter = new MemoryStorageAdapter();
            const service = new PlayerSaveService(adapter);
            const session = new GameSession();
            session.setRosterStore(new InMemoryRosterStore([]));
            session.setSaveService(service);
            await session.save(); // 遊戲跑著、已有存檔
            const bundle = createLocalApi(service, { now: () => 1_000 });
            bundle.setSaveRestartHost(service);
            return { adapter, service, session, api: bundle.api };
        };
        // 對照組：不關自動存檔，清檔後的下一個自動存檔事件會把舊狀態寫回（證明這個測試抓得到問題）
        const control = await make();
        assert.isTrue((await control.service.restartWithBackup(1)).ok);
        await control.session.markOpeningLetterSeen();
        await wait(60);
        assert.isTrue((await control.service.load()) !== null, '對照組：沒關自動存檔就會被寫回');
        // 實際流程
        const run = await make();
        const res = await runRestartJob('restart', run.api, run.session);
        assert.isTrue(res.ok);
        await run.session.markOpeningLetterSeen(); // 清檔後仍有遊戲事件觸發自動存檔
        await wait(60);
        assert.equals(null, await run.service.load());
        assert.equals(null, await run.adapter.get(PLAYER_SAVE_KEY));
        // 失敗（沒有存檔）時要把自動存檔打開
        const emptyService = new PlayerSaveService(new MemoryStorageAdapter());
        const emptyBundle = createLocalApi(emptyService, { now: () => 1_000 });
        emptyBundle.setSaveRestartHost(emptyService);
        const flags: boolean[] = [];
        const failed = await runRestartJob('restart', emptyBundle.api, { setAutoSave: (v) => { flags.push(v); } });
        assert.equals('NO_SAVE', (failed as { reason: string }).reason);
        assert.equals('false,true', flags.join(','));
    });

    suite.test('save.restartInfo／restart／restore 命令：查簡述、清檔、還原；宿主沒綁定時回失敗', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        const bundle = createLocalApi(service, { now: () => 1_000 });
        const api = bundle.api;
        const unbound = await api.query('save.restartInfo', {});
        assert.isFalse(unbound.ok);
        bundle.setSaveRestartHost(service);
        const none = await api.query<{ current: unknown; backup: unknown }>('save.restartInfo', {});
        assert.isTrue(none.ok);
        if (none.ok) { assert.equals(null, none.result.current); assert.equals(null, none.result.backup); }
        const noSave = await api.cmd('save.restart', {});
        assert.isFalse(noSave.ok);
        if (!noSave.ok) assert.equals('NO_SAVE', noSave.message);
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setSaveService(service);
        await session.save();
        const info = await api.query<{ current: { year: number } | null; backup: unknown }>('save.restartInfo', {});
        assert.isTrue(info.ok && info.result.current !== null && info.result.backup === null);
        assert.isTrue((await api.cmd('save.restart', {})).ok);
        assert.equals(null, await service.load());
        const info2 = await api.query<{ current: unknown; backup: unknown }>('save.restartInfo', {});
        assert.isTrue(info2.ok && info2.result.current === null && info2.result.backup !== null);
        assert.isTrue((await api.cmd('save.restore', {})).ok);
        assert.isTrue((await service.load()) !== null);
    });

    suite.test('換存檔後重新載入：網頁整頁重載，沒有 location 才用引擎重啟', () => {
        const calls: string[] = [];
        reloadApp({ reload: () => calls.push('page') }, () => calls.push('engine'));
        reloadApp(undefined, () => calls.push('engine'));
        assert.equals('page,engine', calls.join(','));
    });

    return suite;
}
