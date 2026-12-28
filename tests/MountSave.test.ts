/**
 * MountSave.test.ts — 坐騎與放走名聲已領的存讀：來回、同馬不重複、一人一匹、回馬廄、開關關著不寫鍵。
 */
import { assert, TestSuite } from './TestRunner';
import { Faction } from '../assets/scripts/core/config/Constants';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { buildMountSlot } from '../assets/scripts/core/systems/mount/MountSlotView';
import { saveExtraWriteFields } from '../assets/scripts/core/storage/SaveExtraFields';
import {
    acceptMount, mountRecordsOf, mountStateOfRecords, openingMountState, riddenMountOf, rollMountOffer, setMountState,
    STABLE_HOLDER, type MountState,
} from '../assets/scripts/core/systems/mount/MountStable';

export function createMountSaveSuite(): TestSuite {
    const suite = new TestSuite('坐騎存檔欄位');
    const row = (id: string, k: string, h: string, s: number) => ({ id, k, h, s });

    suite.test('格式來回；取得季序保留；長鍵不超過欄位上限且不重取', () => {
        const state: MountState = { list: [...openingMountState().list, row('h:city:luoyang', 'common_1', STABLE_HOLDER, 7)] };
        const records = mountRecordsOf(state);
        const written = saveExtraWriteFields({ mounts: records }).mounts!;
        assert.equals(JSON.stringify(records), JSON.stringify(written));
        assert.equals(JSON.stringify(state), JSON.stringify(mountStateOfRecords(written).state));
        const chance = { source: 'caravan' as const, key: 'x'.repeat(32), seed: 1, season: 3 };
        let offered = null as ReturnType<typeof rollMountOffer>;
        for (let seed = 0; !offered && seed < 200; seed++) offered = rollMountOffer({ list: [] }, { ...chance, seed });
        const back = mountStateOfRecords(saveExtraWriteFields({ mounts: mountRecordsOf(acceptMount({ list: [] }, offered!)) }).mounts!).state;
        assert.equals(1, back.list.length);
        for (let seed = 0; seed < 200; seed++) assert.equals(null, rollMountOffer(back, { ...chance, seed }));
    });

    suite.test('同一匹只寫一筆、同一人只掛一匹；認不得的紀錄保留', () => {
        const records = mountRecordsOf({
            list: [row('h:a', 'mount_chitu', 'a', 0), row('h:b', 'mount_chitu', 'b', 0), row('h:c', 'common_1', 'A', 0), row('h:c', 'common_2', 'c', 0)],
        });
        assert.equals(2, records.length);
        assert.equals(undefined, records[1].h);
        assert.equals(1, mountStateOfRecords([{ id: 'future_horse~0x', y: 1 }]).rest.length);
    });

    const lead = { id: 'zhang-fei', name: 'zhang-fei', faction: 'player', hp: 100, maxHp: 100 } as never;
    const mate = { id: 'guan-yu', name: 'guan-yu', faction: 'player', hp: 100, maxHp: 100 } as never;
    const withSearch = async (search: string, run: () => Promise<void>): Promise<void> => {
        const g = globalThis as unknown as { location?: unknown };
        const before = g.location;
        g.location = { search };
        setPreviewUrlSwitches(true);
        try { await run(); } finally { setPreviewUrlSwitches(false); g.location = before; setMountState(null); }
    };
    const memory = () => new MemoryStorageAdapter();
    const open = async (storage: MemoryStorageAdapter, load: boolean) => {
        const s = new GameSession(3);
        const store = new InMemoryRosterStore([lead, mate]);
        s.setRosterStore(store);
        s.setSaveService(new PlayerSaveService(storage));
        if (load) await s.load();
        return { s, store };
    };

    suite.test('取得、配馬、換馬存讀回得來；離隊、死亡、被俘回馬廄', async () => {
        await withSearch('?mount=1', async () => {
            for (const how of ['leave', 'dead', 'captive']) {
                setMountState(null);
                const storage = memory();
                const { s } = await open(storage, false);
                assert.isTrue(await s.acceptMountOffer({ row: row('h:city:a', 'common_1', STABLE_HOLDER, 5) }));
                assert.isTrue(await s.acceptMountOffer({ row: row('h:city:b', 'common_2', STABLE_HOLDER, 6) }));
                await s.assignMountTo('h:city:a', 'guan-yu');
                await s.assignMountTo('h:city:b', 'guan-yu');
                await s.save();
                setMountState(null);
                const back = await open(storage, true);
                const rows = () => back.s.mountState!.list.filter((r) => r.id.startsWith('h:city:'));
                assert.equals(`${STABLE_HOLDER},guan-yu`, rows().map((r) => r.h).join());
                const all = back.s.roster.slice();
                if (how === 'leave') back.store.replaceAll(all.filter((g) => g.id !== 'guan-yu'));
                else back.store.replaceAll(all.map((g) => (g.id !== 'guan-yu' ? g : how === 'dead' ? { ...g, status: 'dead' } : { ...g, captivity: { byFactionId: 'wei', sinceSeason: 0 } })) as never);
                assert.equals(`${STABLE_HOLDER},${STABLE_HOLDER}`, rows().map((r) => r.h).join(), how);
                assert.equals(how === 'dead', back.s.isSaveExtraPersonDead('guan_yu'));
                assert.equals('mount_chitu', riddenMountOf(back.s.mountState!, 'lu-bu')!.k, '敵將的馬不動');
            }
        });
    });

    suite.test('斬首騎馬敵將：馬歸馬廄、跳得馬卡、只給一次、讀檔一致；開關關著不動', async () => {
        const foe = { id: 'ma-chao', name: 'ma-chao', gender: '男', age: 25, faction: 'wei', hp: 100, maxHp: 100, cha: 60, luk: 30 } as never;
        for (const where of ['pending', 'jail', 'off']) {
            await withSearch(where === 'off' ? '?powFour=1' : '?powFour=1&mount=1', async () => {
                setMountState(null);
                const storage = memory();
                const { s } = await open(storage, false);
                s.startNewGame(11);
                await s.capturePrisoner(foe);
                if (where === 'jail') {
                    await s.resolvePrisoner('ma-chao', 'imprison');
                    assert.isTrue((await s.beheadImprisoned('ma-chao')) !== null);
                } else assert.isTrue((await s.resolvePrisoner('ma-chao', 'behead')) !== null);
                if (where === 'off') {
                    assert.equals(null, s.mountState);
                    return;
                }
                const holder = (x: GameSession) => x.mountState!.list.find((r) => r.k === 'mount_susuang')!.h;
                assert.equals(STABLE_HOLDER, holder(s));
                const card = s.peekMountNotice(false)!;
                assert.equals('got,slain,mount_susuang', card.kind === 'got' ? `${card.kind},${card.source},${card.k}` : card.kind);
                s.dropMountNotice(card);
                assert.equals(null, await s.beheadImprisoned('ma-chao'));
                assert.equals(undefined, s.peekMountNotice(false));
                await s.save();
                setMountState(null);
                const back = await open(storage, true);
                assert.equals(STABLE_HOLDER, holder(back.s));
                assert.equals(undefined, back.s.peekMountNotice(false));
            });
        }
    });

    suite.test('陣上單挑斬殺敵將：勝仗牽回一次；敗仗、力竭被擒、我方被擒不給', async () => {
        await withSearch('?mount=1', async () => {
            setMountState(null);
            const { s } = await open(memory(), false);
            const duel = (cause: string, capturedFaction = 'enemy') => [{ capturedFaction: capturedFaction === 'enemy' ? Faction.Enemy : Faction.Player, capturedGeneralId: 'ma-chao', capturedTemplateId: null, captorGeneralId: null, captorTemplateId: null, cause: cause as 'troop', tutorial: false, turn: 1 }];
            const holder = () => s.mountState!.list.find((r) => r.k === 'mount_susuang')!.h;
            await s.recordBattle([], 'enemy-win', { battleClaimId: 'a', generalCaptures: duel('duel-slain') });
            await s.recordBattle([], 'draw', { battleClaimId: 'a2', generalCaptures: duel('duel-slain') });
            await s.recordBattle([], 'player-win', { battleClaimId: 'b', generalCaptures: duel('troop') });
            await s.recordBattle([], 'player-win', { battleClaimId: 'c', generalCaptures: duel('duel-slain', 'player') });
            assert.equals('ma-chao', holder());
            await s.recordBattle([], 'player-win', { battleClaimId: 'd', generalCaptures: duel('duel-slain') });
            assert.equals(STABLE_HOLDER, holder());
            s.dropMountNotice(s.peekMountNotice(false)!);
            await s.recordBattle([], 'player-win', { battleClaimId: 'e', generalCaptures: duel('duel-slain') });
            assert.equals(undefined, s.peekMountNotice(false));
        });
    });

    suite.test('斬殺敵將時我方已有同名坐騎：敵馬隨原主消失、不提示、讀檔不回來', async () => {
        await withSearch('?mount=1', async () => {
            setMountState(null);
            const storage = memory();
            const { s } = await open(storage, false);
            const mine = row('h:city:a', 'common_1', STABLE_HOLDER, 5);
            const enemy = (id: string, h: string) => row(id, 'common_1', h, 6);
            setMountState({ list: [mine, enemy('h:city:b', 'ma-chao')] });
            const duel = (id: string) => ({ capturedFaction: Faction.Enemy, capturedGeneralId: id, capturedTemplateId: null, captorGeneralId: null, captorTemplateId: null, cause: 'duel-slain' as const, tutorial: false, turn: 1 });
            await s.recordBattle([], 'player-win', { battleClaimId: 'a', generalCaptures: [duel('ma-chao')] });
            assert.equals('h:city:a', s.mountState!.list.map((r) => r.id).join());
            assert.equals(undefined, s.peekMountNotice(false));
            await s.save();
            setMountState(null);
            assert.equals('h:city:a', (await open(storage, true)).s.mountState!.list.map((r) => r.id).join());
            // 同一場兩名敵將騎同名馬、我方沒有：只得一匹
            setMountState({ list: [enemy('h:city:b', 'ma-chao'), enemy('h:city:c', 'lu-bu')] });
            await s.recordBattle([], 'player-win', { battleClaimId: 'b', generalCaptures: [duel('ma-chao'), duel('lu-bu')] });
            assert.equals(`h:city:b:${STABLE_HOLDER}`, s.mountState!.list.map((r) => `${r.id}:${r.h}`).join());
            s.dropMountNotice(s.peekMountNotice(false)!);
            assert.equals(undefined, s.peekMountNotice(false));
        });
    });

    suite.test('開關關著期間離隊的人，再開讀檔時馬回廄；開局持有人的不動', async () => {
        const storage = memory();
        await withSearch('?mount=1', async () => {
            const { s } = await open(storage, false);
            assert.isTrue(await s.acceptMountOffer({ row: row('h:city:a', 'common_1', STABLE_HOLDER, 5) }));
            await s.assignMountTo('h:city:a', 'guan-yu');
        });
        await withSearch('', async () => {
            const { s, store } = await open(storage, true);
            store.replaceAll(s.roster.filter((g) => g.id !== 'guan-yu'));
            await s.save();
        });
        await withSearch('?mount=1', async () => {
            const { s } = await open(storage, true);
            assert.equals(STABLE_HOLDER, s.mountState!.list.find((r) => r.id === 'h:city:a')!.h);
            assert.equals('mount_chitu', riddenMountOf(s.mountState!, 'lu-bu')!.k);
        });
    });

    suite.test('坐騎欄：自家可選馬廄與自家人的馬，敵將的不列；別人只看名字', async () => {
        await withSearch('?mount=1', async () => {
            const { s } = await open(memory(), false);
            await s.acceptMountOffer({ row: row('h:city:a', 'common_1', STABLE_HOLDER, 5) });
            await s.acceptMountOffer({ row: row('h:city:b', 'common_2', STABLE_HOLDER, 6) });
            await s.assignMountTo('h:city:b', 'guan-yu');
            const slot = buildMountSlot(s, { id: 'zhang-fei' })!;
            assert.equals('h:city:a,h:city:b', slot.choices.map((c) => c.rowId).join());
            assert.equals(',guan-yu', slot.choices.map((c) => c.riderName ?? '').join());
            assert.equals(null, slot.current);
            assert.equals('common_2', buildMountSlot(s, { id: 'guan-yu' })!.current!.def.k);
            const foe = buildMountSlot(s, { id: 'lu-bu' })!;
            assert.equals('false,mount_chitu,0', `${foe.own},${foe.current!.def.k},${foe.choices.length}`);
        });
        await withSearch('', async () => {
            const { s } = await open(memory(), false);
            assert.equals(null, buildMountSlot(s, { id: 'zhang-fei' }));
        });
    });

    suite.test('開關關著：不寫鍵；檔裡原有的欄位原樣帶回', async () => {
        await withSearch('', async () => {
            const storage = memory();
            const { s } = await open(storage, false);
            const snap = await s.save() as unknown as Record<string, unknown>;
            assert.isTrue(!('mounts' in snap) && !('prisonerFameClaimed' in snap));
            assert.equals(null, s.mountState);
            const kept = [{ id: 'common_1~0city:a', y: 1, h: 'nobody' }];
            (s as unknown as { _saveExtra: object })._saveExtra = { mounts: kept };
            await s.save();
            const back = await open(storage, true);
            assert.equals(JSON.stringify(kept), JSON.stringify((await back.s.save() as unknown as { mounts: unknown }).mounts));
        });
    });

    suite.test('放走名聲已領記進存檔，放走名單清掉後仍不重給；開關關著不寫', async () => {
        const target = { id: 'cao-ren', name: 'cao-ren', faction: 'enemy', hp: 100, maxHp: 100, rarityTier: 'ssr' } as never;
        for (const search of ['?personalSortie=1', '']) {
            await withSearch(search, async () => {
                const storage = memory();
                const { s } = await open(storage, false);
                const fame = (await s.capturePrisoner(target))!.options.releaseFame;
                assert.isTrue(fame > 0);
                await s.resolvePrisoner('cao-ren', 'release');
                (s as unknown as { _prison: { released: unknown[] } })._prison.released = [];
                const snap = await s.save() as unknown as { prisonerFameClaimed?: string[] };
                assert.equals(search ? 'cao-ren' : undefined, snap.prisonerFameClaimed?.join());
                const back = await open(storage, true);
                assert.equals(search ? 0 : fame, (await back.s.capturePrisoner(target))!.options.releaseFame);
            });
        }
    });

    suite.test('同一次開著開新局：上一局的坐騎不帶過去', async () => {
        await withSearch('?mount=1', async () => {
            const { s } = await open(memory(), false);
            assert.isTrue(await s.acceptMountOffer({ row: row('h:city:a', 'common_1', STABLE_HOLDER, 5) }));
            s.startNewGame(7);
            assert.isFalse(s.mountState!.list.some((r) => r.id === 'h:city:a'));
        });
    });

    return suite;
}
