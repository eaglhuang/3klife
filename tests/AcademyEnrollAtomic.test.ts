// @spec-source → 入學途中關遊戲：「扣了入學令」和「有修業紀錄」要同進同退
/** 做法：扣令後、寫紀錄前插一次別處的存檔，記下每一筆寫檔，逐筆當成「就在這裡被關掉」來讀。 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { sessionAcademyRig } from './AcademyApiRig';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { supportCardAsMentorCard } from '../assets/scripts/core/systems/SupportCardMentorBridge';
import { AcademyFlowController, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';
import { ADMISSION_TOKEN_ID } from '../assets/scripts/shared/item/ItemConfig';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const CHILD = { id: 'kid', name: '少主', age: 16, gender: 'M', fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30, vitality: 100, maxVitality: 100 } as unknown as GeneralConfig;

interface Host { node: { active: boolean } }
interface Disk { tokens: number; record: boolean }

async function rig(opts: { hold?: boolean; failWrite?: boolean; throwAfterSave?: boolean } = {}) {
    const store = new PlayerSaveService(new MemoryStorageAdapter());
    const bundle = createLocalApi(store, { now: () => 1_000 });
    const roster = new InMemoryRosterStore([{ ...CHILD }]);
    const session = new GameSession();
    session.setRosterStore(roster);
    const disk: Disk[] = [];
    const snapshots: PlayerSaveSnapshot[] = [];
    const original = store.save.bind(store);
    store.save = async (snapshot, rev) => {
        await original(snapshot, rev);
        snapshots.push(JSON.parse(JSON.stringify(snapshot)));
        const s = snapshot as unknown as { inventory?: Record<string, number>; academy?: unknown };
        disk.push({ tokens: s.inventory?.[ADMISSION_TOKEN_ID] ?? 0, record: !!s.academy });
    };
    session.setSaveService(store);
    session.setRandomSource(() => 0.4);
    bundle.setWallet({ balance: () => 0, spend: () => true, credit: () => undefined } as unknown as WalletAuthority);
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    const academy = sessionAcademyRig(session, bundle);
    await bundle.api.cmd('item.grant', { itemId: ADMISSION_TOKEN_ID, qty: 2, source: 'SYSTEM' });
    await session.save();
    disk.length = 0;
    snapshots.length = 0;

    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/academy-support-cards.json'), 'utf8'));
    const card = supportCardAsMentorCard(raw.cards.find((c: { cardId: string }) => c.cardId === 'SUP_SIMA_HUI'), 0);
    const api = academy.api;
    const accept = api.acceptTask.bind(api);
    // 扣令之後、紀錄寫入之前，別的地方剛好要求存檔
    api.acceptTask = async (childId, key) => {
        const qid = await accept(childId, key);
        await session.save();
        academy.fail.on = !!opts.failWrite;
        return qid;
    };
    const deps: AcademyFlowDeps<Host> = {
        mountEnrollHost: async () => ({ node: { active: true } }),
        renderSession: () => undefined,
        apply: () => undefined,
        bringToFront: () => undefined,
        lookup: () => (key: string) => key,
        toast: () => undefined,
        roster: () => session.roster as never,
        nurtureBlockReasons: () => [],
        loadMentorCards: async () => [card],
        lockedMentorIds: () => [],
        tokensLeft: () => session.itemCount(ADMISSION_TOKEN_ID),
        consumeToken: async () => !isApiFail(await bundle.api.cmd('item.consume', { itemId: ADMISSION_TOKEN_ID, qty: 1, sink: 'ENROLL' })),
        refundToken: async () => { await bundle.api.cmd('item.grant', { itemId: ADMISSION_TOKEN_ID, qty: 1, source: 'REFUND' }); },
        holdActionSaves: opts.hold === false ? undefined : (o) => session.holdActionSaves(o),
        clanUuid: () => session.clanUuid,
        clanPrestigeTier: () => 0,
        admissionTurn: () => 0,
        api,
        isActive: () => session.isAcademyActive,
        onChanged: () => { if (opts.throwAfterSave) throw new Error('ui'); },
    };
    const ctrl = new AcademyFlowController<Host>(deps);
    await ctrl.mount();
    await ctrl.openFromMenu();
    let rosterWrites = 0;
    const replace = roster.replaceAll.bind(roster);
    roster.replaceAll = (g) => { rosterWrites += 1; replace(g); };
    return { session, ctrl, disk, snapshots, rosterWrites: () => rosterWrites };
}

/** 半套＝「沒扣令卻有紀錄」或「扣了令卻沒紀錄」 */
const halves = (disk: Disk[]): string => JSON.stringify(disk.filter((d) => (d.tokens === 2) === d.record));

export function createAcademyEnrollAtomicSuite(): TestSuite {
    const suite = new TestSuite('AcademyEnrollAtomic 入學扣令與修業紀錄同一筆落盤');

    suite.test('重現（不壓存檔）：中途那筆＝令少 1、無紀錄；讀回後重按再扣一次', async () => {
        const r = await rig({ hold: false });
        assert.isTrue(await r.ctrl.enroll());
        assert.equals(1, r.disk[0].tokens);
        assert.isFalse(r.disk[0].record);
        const store = new PlayerSaveService(new MemoryStorageAdapter());
        await store.save(r.snapshots[0]);
        const again = new GameSession();
        again.setRosterStore(new InMemoryRosterStore([{ ...CHILD }]));
        again.setSaveService(store);
        await again.load();
        assert.isFalse(again.isAcademyActive);
        const bundle = createLocalApi(store, { now: () => 2_000 });
        bundle.setItemAuthority(again.itemAuthority());
        await bundle.api.cmd('item.consume', { itemId: ADMISSION_TOKEN_ID, qty: 1, sink: 'ENROLL' });
        assert.equals(0, again.itemCount(ADMISSION_TOKEN_ID));
    });

    suite.test('任何一筆寫檔都不是半套；入學不寫名冊', async () => {
        const r = await rig();
        assert.isTrue(await r.ctrl.enroll());
        assert.isTrue(r.disk.length > 0);
        assert.equals('[]', halves(r.disk));
        assert.equals(0, r.rosterWrites());
        assert.equals(1, r.disk[r.disk.length - 1].tokens);
    });

    suite.test('寫紀錄失敗：照樣回報失敗、令退回、磁碟沒有半套；放開後照常存檔', async () => {
        const r = await rig({ failWrite: true });
        assert.isFalse(await r.ctrl.enroll());
        assert.equals('[]', halves(r.disk));
        assert.equals(2, r.session.itemCount(ADMISSION_TOKEN_ID));
        const before = r.disk.length;
        await r.session.save();
        assert.equals(before + 1, r.disk.length);
    });

    suite.test('紀錄落盤後畫面出錯：不退令（不會有紀錄卻沒扣令）', async () => {
        const r = await rig({ throwAfterSave: true });
        assert.isTrue(await r.ctrl.enroll());
        await r.session.save();
        assert.equals('[]', halves(r.disk));
        assert.equals(1, r.session.itemCount(ADMISSION_TOKEN_ID));
    });

    return suite;
}
