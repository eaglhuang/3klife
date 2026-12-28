/** SaveCarryFields — player.save 三個選填欄位：新讀舊、舊版改過的新檔、卡片搬入與補回 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, unknownSaveFields, validatePlayerSaveSnapshot, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { isPristineSave, stampSaveFields } from '../assets/scripts/core/services/SaveCarryFields';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { unknownServerRoots } from '../assets/scripts/core/systems/SyncServerRoots';

const K = 'player.save';
const mentor = (uid: string, stars = 0) => ({ uid, name: uid, stars });
const spirit = (uid: string, bloodlineLevel = 0) => ({ uid, name: uid, bloodlineLevel, extra: { kept: true } });
const base = (): PlayerSaveSnapshot => new GameSession(1).createSnapshot();
const at = (snap: PlayerSaveSnapshot, n: number): PlayerSaveSnapshot => ({ ...snap, savedAt: `2026-01-0${n}T00:00:00.000Z` });
const open = () => {
    const store = new MemoryStorageAdapter();
    return { store, service: new PlayerSaveService(store) };
};
const uids = (list: unknown): string => (list as { uid: string }[] | null ?? []).map((c) => c.uid).join();

/** 有總容量上限的儲存（字元數） */
class Capped extends MemoryStorageAdapter {
    limit = Infinity;
    private readonly sizes = new Map<string, number>();
    used(): number { return [...this.sizes.values()].reduce((a, b) => a + b, 0); }
    private fit(entries: readonly (readonly [string, unknown])[]): void {
        const next = new Map(this.sizes);
        for (const [key, value] of entries) next.set(key, JSON.stringify(value).length);
        if ([...next.values()].reduce((a, b) => a + b, 0) > this.limit) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
        for (const [key, value] of entries) this.sizes.set(key, JSON.stringify(value).length);
    }
    public override async set<T>(key: string, value: T): Promise<void> { this.fit([[key, value]]); await super.set(key, value); }
    public override async delete(key: string): Promise<void> { this.sizes.delete(key); await super.delete(key); }
    public override async setIfMatches(key: string, match: (current: unknown) => boolean, entries: readonly (readonly [string, unknown])[]): Promise<boolean> {
        if (!match(await this.get(key))) return false;
        this.fit(entries);
        for (const [name, value] of entries) await super.set(name, value);
        return true;
    }
}
/** 指定鍵寫入時丟配額錯誤 */
class Failing extends MemoryStorageAdapter {
    fail: (key: string) => boolean = () => false;
    failOnce(target: string, also: (key: string) => boolean = () => false): void {
        let left = 1;
        this.fail = (key) => also(key) || (key === target && left-- > 0);
    }
    private check(key: string): void { if (this.fail(key)) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); }
    public override async set<T>(key: string, value: T): Promise<void> { this.check(key); await super.set(key, value); }
    public override async setIfMatches(key: string, match: (current: unknown) => boolean, entries: readonly (readonly [string, unknown])[]): Promise<boolean> {
        entries.forEach(([name]) => this.check(name));
        return super.setIfMatches(key, match, entries);
    }
}
/** 匯入的別局檔：帶著自己的卡 */
const foreign = (n: number): PlayerSaveSnapshot => ({ ...at(new GameSession(2).createSnapshot(), n), heirCards: { mentor: [mentor('B1')], spirit: [] } }) as unknown as PlayerSaveSnapshot;
async function tight(count: number) {
    const store = new Capped();
    const service = new PlayerSaveService(store);
    const snap = base();
    await store.set('mentor_cards', Array.from({ length: count }, (_, i) => ({ ...mentor(`m${i}`), pad: 'x'.repeat(4000) })));
    await service.save(at(snap, 1));
    await service.save(at(snap, 2));
    return { store, service, snap };
}

export function createSaveCarryFieldsSuite(): TestSuite {
    const suite = new TestSuite('SaveCarryFields (存檔三欄位)');

    suite.test('新讀舊：舊檔沒有欄位照讀；下次存檔補上，舊局不算新局', async () => {
        const { store, service } = open();
        await store.set(K, at(base(), 1));
        const old = await service.load();
        assert.equals(undefined, old?.progressSeq);
        assert.equals(undefined, old?.heirCards);
        await service.save(at(base(), 2), 7);
        const next = (await service.load()) as PlayerSaveSnapshot;
        assert.equals(7, next.progressSeq?.n);
        assert.equals(false, isPristineSave(next));
    });

    suite.test('新局：true；推進過就變 false 且不回頭；流水號遞增', async () => {
        const { service } = open();
        const snap = base();
        await service.save(at(snap, 1));
        await service.save(at(snap, 2));
        let got = (await service.load()) as PlayerSaveSnapshot;
        assert.equals(true, isPristineSave(got));
        assert.equals(2, got.progressSeq?.n);
        await service.save({ ...at(snap, 3), clearedStageIds: ['s1'] });
        await service.save(at(snap, 4));
        got = (await service.load()) as PlayerSaveSnapshot;
        assert.equals(false, isPristineSave(got));
        assert.equals(4, got.progressSeq?.n);
    });

    suite.test('舊版改寫過（欄位原樣帶回、savedAt 換新）：新局旗標不再採信', async () => {
        const { store, service } = open();
        await service.save(at(base(), 1));
        const written = await store.get<PlayerSaveSnapshot>(K) as PlayerSaveSnapshot;
        const touched = { ...written, savedAt: at(written, 5).savedAt };
        assert.equals(false, isPristineSave(touched));
        await store.set(K, touched);
        await service.save(at(base(), 6));
        assert.equals(false, isPristineSave((await service.load()) as PlayerSaveSnapshot));
    });

    suite.test('舊玩家的卡搬進欄位；本機原樣不動、重新開始不清', async () => {
        const { store, service } = open();
        await store.set('mentor_cards', [mentor('m1', 2)]);
        await store.set('spirit_cards', [spirit('s1')]);
        await service.save(base());
        const got = (await service.load()) as PlayerSaveSnapshot;
        assert.equals('m1', uids(got.heirCards?.mentor));
        assert.equals('s1', uids(got.heirCards?.spirit));
        assert.equals(false, isPristineSave(got), '有卡不算新局');
        await service.restartWithBackup();
        assert.equals('', uids(await store.get('mentor_cards')), '跟著舊局進整局備份');
        await new PlayerSaveService(store).restoreFromRestartBackup();
        assert.equals('m1', uids(await store.get('mentor_cards')));
    });

    suite.test('換裝置：讀檔把卡補回本機；本機有的保留、成長值取高', async () => {
        const from = open();
        await from.store.set('mentor_cards', [mentor('m1', 3)]);
        await from.store.set('spirit_cards', [spirit('s1', 2)]);
        await from.service.save(base());
        const to = open();
        await to.store.set(K, await from.store.get(K));
        await to.store.set('mentor_cards', [mentor('m2'), mentor('m1', 1)]);
        await to.service.load();
        const local = await to.store.get<{ uid: string; stars: number }[]>('mentor_cards') as { uid: string; stars: number }[];
        assert.equals('m2,m1', uids(local));
        assert.equals(3, local[1].stars);
        const cards = await to.store.get<{ extra: { kept: boolean } }[]>('spirit_cards') as { extra: { kept: boolean } }[];
        assert.equals(true, cards[0].extra.kept);
    });

    suite.test('本機清單不見時，下次存檔不把存檔裡的卡洗掉；已壓縮的遠祖不復活', async () => {
        const { store, service } = open();
        await store.set('mentor_cards', [mentor('m1')]);
        await store.set('spirit_cards', [spirit('s1'), spirit('s2')]);
        await service.save(base());
        await store.delete('mentor_cards');
        await store.set('spirit_cards', [spirit('s2')]);
        await store.set('compact_ancestors', [{ uid: 's1' }]);
        await service.save(base());
        const got = (await service.load()) as PlayerSaveSnapshot;
        assert.equals('m1', uids(got.heirCards?.mentor));
        assert.equals('s2', uids(got.heirCards?.spirit));
        assert.equals('s2', uids(await store.get('spirit_cards')));
    });

    suite.test('空間不足：拿掉卡片副本照樣存檔，本機卡不動', async () => {
        class Tight extends MemoryStorageAdapter {
            public override async set<T>(key: string, value: T): Promise<void> {
                if (key === K && (value as { heirCards?: unknown }).heirCards) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
                await super.set(key, value);
            }
        }
        const store = new Tight();
        await store.set('mentor_cards', [mentor('m1')]);
        const service = new PlayerSaveService(store);
        await service.save(at(base(), 3));
        assert.equals(at(base(), 3).savedAt, (await service.load())?.savedAt);
        assert.equals('m1', uids(await store.get('mentor_cards')));
    });

    suite.test('配額不足：先丟卡片副本，另存副本一份都不刪', async () => {
        const { store, service, snap } = await tight(0);
        await store.set('mentor_cards', Array.from({ length: 20 }, (_, i) => ({ ...mentor(`m${i}`), pad: 'x'.repeat(4000) })));
        const copy = { savedAt: 1, entries: { [K]: at(snap, 1) } };
        await store.set(`${K}.loadfail`, copy);
        await store.set(`${K}.prerestore`, copy);
        store.limit = store.used() + 3000;
        await service.save(at(snap, 3));
        assert.equals(at(snap, 3).savedAt, (await service.load())?.savedAt);
        assert.equals(true, !!(await store.get(`${K}.loadfail`)) && !!(await store.get(`${K}.prerestore`)));
        assert.equals(20, (await store.get<unknown[]>('mentor_cards'))?.length);
    });

    suite.test('配額不足：重新開始備份照樣成功，可還原、卡片回得來', async () => {
        const { store, service, snap } = await tight(20);
        await service.save(at(snap, 4));
        // 整局備份本來就要收一份本機卡（傳承鍵跟著舊局走），只多給這份與 3000 字元
        store.limit = store.used() + JSON.stringify(snap).length + JSON.stringify(await store.get('mentor_cards')).length + 3000;
        assert.equals(true, (await service.restartWithBackup(1)).ok);
        store.limit = Infinity;
        const after = new PlayerSaveService(store);
        assert.equals(true, (await after.restoreFromRestartBackup(2)).ok);
        const again = new PlayerSaveService(store);
        await again.save((await again.load()) as PlayerSaveSnapshot);
        assert.equals(20, (await again.load())?.heirCards?.mentor.length);
    });

    suite.test('備份槽與整局備份不帶卡片副本', async () => {
        const { store, service } = await tight(2);
        const bak = await store.get<PlayerSaveSnapshot>(`${K}.bak`);
        assert.equals(undefined, bak?.heirCards);
        await service.restartWithBackup(1);
        assert.equals(false, JSON.stringify(await store.get(`${K}.restart`)).includes('heirCards'));
    });

    suite.test('重新開始後第一次存檔：新局卡片為 0；還原上一局卡片回來', async () => {
        const { store, service } = open();
        await store.set('mentor_cards', [mentor('old')]);
        const old = base();
        await service.save(at(old, 1));
        await service.restartWithBackup(1);
        const next = new PlayerSaveService(store);
        await next.save(at(new GameSession(2).createSnapshot(), 2));
        const got = (await next.load()) as PlayerSaveSnapshot;
        assert.equals(undefined, got.heirCards);
        assert.equals(true, got.pristine);
        assert.equals('', uids(await store.get('mentor_cards')));
        assert.equals(true, (await next.restoreFromRestartBackup(3)).ok);
        const back = new PlayerSaveService(store);
        await back.save((await back.load()) as PlayerSaveSnapshot);
        assert.equals('old', uids((await back.load())?.heirCards?.mentor));
    });

    suite.test('主檔空、備份還在（備份帶著舊局卡）：新局不從備份帶回', async () => {
        const { store, service } = open();
        await store.set(`${K}.bak`, { ...at(base(), 1), heirCards: { mentor: [mentor('old')], spirit: [spirit('os')] } });
        await service.save(at(new GameSession(2).createSnapshot(), 2));
        assert.equals(undefined, (await service.load())?.heirCards);
    });

    suite.test('匯入別局：本機卡一張都不變；那局帶著自己的卡，回到自己局沒有外來卡', async () => {
        const { store, service } = open();
        const own = base();
        await store.set('mentor_cards', [mentor('mine')]);
        await service.save(at(own, 1));
        const other = { ...at(new GameSession(3).createSnapshot(), 2), heirCards: { mentor: [mentor('foreign'), mentor('mine', 9)], spirit: [] } } as unknown as PlayerSaveSnapshot;
        await service.save(other);
        const imported = (await service.load()) as PlayerSaveSnapshot;
        assert.equals('mine', uids(await store.get('mentor_cards')));
        assert.equals(0, (await store.get<{ stars: number }[]>('mentor_cards'))![0].stars);
        assert.equals('foreign,mine', uids(imported.heirCards?.mentor));
        await service.save(at(own, 3));
        const back = (await service.load()) as PlayerSaveSnapshot;
        assert.equals('mine', uids(back.heirCards?.mentor));
        assert.equals(0, (back.heirCards!.mentor[0] as { stars?: number }).stars);
        await service.save({ ...at(other, 4), heirCards: undefined });
        assert.equals('foreign,mine', uids((await service.load())?.heirCards?.mentor), '停放的卡不遺失');
    });

    suite.test('第 0 季加武將或用過神諭：不是新局', async () => {
        const snap = base();
        const changes: Partial<PlayerSaveSnapshot>[] = [
            { oracleCount: 1 }, { roster: [{ id: 'NEW1' }] as unknown as PlayerSaveSnapshot['roster'] }, { inventory: { ITEM_ORACLE: 2, ITEM_TRIAL_TICKET: 2 } },
        ];
        for (const change of changes) {
            const fresh = open();
            await fresh.service.save({ ...at(snap, 1), ...change });
            assert.equals(false, (await fresh.service.load())?.pristine, JSON.stringify(change));
            const later = open();
            await later.service.save(at(snap, 1));
            await later.service.save({ ...at(snap, 2), ...change });
            await later.service.save(at(snap, 3));
            assert.equals(false, (await later.service.load())?.pristine, JSON.stringify(change));
        }
    });

    suite.test('併將整份遷移失敗走 catch：舊代號的卡不重長', async () => {
        const store = new MemoryStorageAdapter();
        await store.set('mentor_cards', [mentor('mentor-fu-tong', 1)]);
        const previous = { ...at(base(), 1), heirCards: { mentor: [mentor('mentor-fu-shou', 2)], spirit: [] } } as unknown as Record<string, unknown>;
        Object.defineProperty(previous, 'lordDict', { enumerable: true, get: () => { throw new Error('bad'); } });
        const got = await stampSaveFields(store, { ...at(base(), 2), npcPlayerId: previous.npcPlayerId as string }, previous, undefined, false);
        assert.equals('mentor-fu-tong', uids((got as PlayerSaveSnapshot).heirCards?.mentor));
    });

    suite.test('雙份槽開啟：槽不帶卡片副本；重新開始後不從任何槽或備份帶回新局', async () => {
        const store = new Capped();
        await store.set('mentor_cards', [mentor('old')]);
        const service = new PlayerSaveService(store, K, true);
        for (const n of [1, 2, 3]) await service.save(at(base(), n));
        for (const key of [`${K}.bak`, `${K}.slot.a`, `${K}.slot.b`]) {
            assert.equals(true, !!(await store.get(key)), key);
            assert.equals(false, JSON.stringify(await store.get(key)).includes('heirCards'), key);
        }
        await service.restartWithBackup(1);
        const next = new PlayerSaveService(store, K, true);
        assert.equals(null, await next.load());
        await next.save(at(new GameSession(2).createSnapshot(), 4));
        assert.equals(undefined, (await next.load())?.heirCards);
        await store.delete(K);
        const recovered = new PlayerSaveService(store, K, true);
        assert.equals(undefined, (await recovered.load())?.heirCards);
    });

    suite.test('配額不足：停放區是唯一副本，不刪', async () => {
        const store = new Failing();
        const service = new PlayerSaveService(store);
        await store.set('mentor_cards', [mentor('A1')]);
        await service.save(at(base(), 1));
        await service.save(foreign(2));
        await service.load();
        assert.equals(true, JSON.stringify(await store.get('heir_cards_parked')).includes('B1'));
        store.failOnce(K);
        await service.save(at((await service.load()) as PlayerSaveSnapshot, 3));
        assert.equals(true, JSON.stringify(await store.get('heir_cards_parked')).includes('B1'));
    });

    suite.test('卡補不回本機：主檔裡那份是唯一副本，配額不足、重開、換局都不剝掉', async () => {
        const store = new Failing();
        const service = new PlayerSaveService(store);
        const has = async () => JSON.stringify(await store.get(K)).includes('B1');
        store.fail = (key) => key === 'mentor_cards';
        const file = foreign(1);
        await service.save(file);
        await service.load();
        store.failOnce(K, (key) => key === 'mentor_cards');
        await service.save(at((await service.load()) as PlayerSaveSnapshot, 2));
        assert.equals(true, await has(), '配額一次');
        assert.equals(false, (await service.restartWithBackup(1)).ok);
        assert.equals(true, await has(), '重開');
        await service.save(at(base(), 3)).catch(() => undefined);
        assert.equals(true, await has(), '換局存檔');
        store.fail = () => false;
        await service.load();
        assert.equals('B1', uids(await store.get('mentor_cards')));
    });

    suite.test('落後的分頁存檔被擋時，不把新局的卡標成舊局', async () => {
        const store = new MemoryStorageAdapter();
        const stale = new PlayerSaveService(store);
        const old = base();
        await stale.save(at(old, 1), 1);
        await stale.load();
        await new PlayerSaveService(store).restartWithBackup(1);
        await store.set('mentor_cards', [mentor('NEW')]);
        let blocked = false;
        await stale.save(at(old, 2), 2).catch(() => { blocked = true; });
        assert.equals(true, blocked);
        const next = new PlayerSaveService(store);
        await next.save(at(new GameSession(2).createSnapshot(), 3));
        assert.equals('NEW', uids((await next.load())?.heirCards?.mentor));
    });

    suite.test('舊檔缺 npcPlayerId、補號存檔失敗、下次換號：卡仍算這一局', async () => {
        const store = new Failing();
        const old = at(base(), 1) as unknown as Record<string, unknown>;
        delete old.npcPlayerId;
        await store.set(K, old);
        await store.set('mentor_cards', [mentor('m1')]);
        const service = new PlayerSaveService(store);
        await service.load();
        store.fail = (key) => key === K;
        await service.save({ ...at(base(), 2), npcPlayerId: 'npc-first' }).catch(() => undefined);
        store.fail = () => false;
        await service.save({ ...at(base(), 3), npcPlayerId: 'npc-second' });
        assert.equals('m1', uids((await service.load())?.heirCards?.mentor));
    });

    suite.test('三件合併：重新開始→存檔→關掉→開啟→還原上一局，每一步卡片、兩個槽、備份、unificationSeen 都對', async () => {
        const store = new MemoryStorageAdapter();
        const open = () => new PlayerSaveService(store, K, true);
        const snapA = { ...base(), npcPlayerId: 'g1', unificationSeen: true };
        const snapB = { ...new GameSession(2).createSnapshot(), npcPlayerId: 'g2' };
        await store.set('mentor_cards', [mentor('m1')]);
        await store.set('spirit_cards', [spirit('s1')]);
        /** 主檔那一局、主檔卡、看過結局、本機卡；備份與兩槽一律不帶卡片副本 */
        const state = async (step: string) => {
            const main = await store.get<PlayerSaveSnapshot>(K);
            for (const key of [`${K}.bak`, `${K}.slot.a`, `${K}.slot.b`, `${K}.restart`]) {
                assert.equals(false, JSON.stringify(await store.get(key)).includes('heirCards'), `${step} ${key}`);
            }
            const slots = [await store.get<{ payload: string }>(`${K}.slot.a`), await store.get<{ payload: string }>(`${K}.slot.b`)]
                .map((slot) => (slot ? (JSON.parse(slot.payload) as { save: PlayerSaveSnapshot }).save.npcPlayerId : '-')).join();
            return [main?.npcPlayerId ?? '-', uids(main?.heirCards?.mentor) + uids(main?.heirCards?.spirit), !!main?.unificationSeen,
                uids(await store.get('mentor_cards')) + uids(await store.get('spirit_cards')),
                (await store.get<PlayerSaveSnapshot>(`${K}.bak`))?.npcPlayerId ?? '-', slots].join('|');
        };
        const first = open();
        await first.save(at(snapA, 1));
        await first.save(at(snapA, 2));
        assert.equals('g1|m1s1|true|m1s1|g1|g1,g1', await state('重開前'));
        assert.equals(true, (await first.restartWithBackup(Date.parse('2026-01-03T00:00:00Z'))).ok);
        assert.equals('-||false||-|-,-', await state('重開'));
        const kept = await store.get<{ snapshot: PlayerSaveSnapshot; companions: Record<string, unknown> }>(`${K}.restart`);
        assert.equals('g1|true|m1|s1', `${kept!.snapshot.npcPlayerId}|${kept!.snapshot.unificationSeen}|${uids(kept!.companions.mentor_cards)}|${uids(kept!.companions.spirit_cards)}`);
        assert.equals(true, await first.isRetiredGame('g1'));
        const second = open();
        assert.equals(null, await second.load());
        await second.save(at(snapB, 4));
        assert.equals('g2||false||-|g2,-', await state('新局存檔'));
        const third = open();
        assert.equals('g2', (await third.load())?.npcPlayerId);
        assert.equals('g2||false||-|g2,-', await state('關掉再開'));
        assert.equals(true, (await third.restoreFromRestartBackup(Date.parse('2026-01-05T00:00:00Z'))).ok);
        assert.equals('g1||true|m1s1|g2|-,-', await state('還原'));
        assert.equals('g2|g1', `${(await third.retiredRecord()).retired.join()}|${(await third.retiredRecord()).revived.join()}`);
        const fourth = open();
        const restored = (await fourth.load()) as PlayerSaveSnapshot;
        await fourth.save(at(restored, 6));
        assert.equals('g1|m1s1|true|m1s1|g1|g1,-', await state('還原後存檔'));
    });

    suite.test('伺服器未改：三欄位不送 v64；型別錯的忽略、不讓讀檔失敗', () => {
        assert.equals('progressSeq,pristine,heirCards', unknownServerRoots({ progressSeq: 1, pristine: 1, heirCards: 1 }).join());
        const got = validatePlayerSaveSnapshot({ ...base(), progressSeq: 'x', pristine: 'y', heirCards: [] });
        assert.equals(undefined, got.progressSeq);
        assert.equals(undefined, got.pristine);
        assert.equals(undefined, got.heirCards);
        assert.equals('', Object.keys(unknownSaveFields({ progressSeq: 1, pristine: true, heirCards: {} })).join());
    });
    return suite;
}
