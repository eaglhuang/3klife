/** 裝備穿上就卸不下來（?gearBind=1）：開關預設關、關著照舊 */
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PLAYER_SAVE_KEY, PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerWalletCommands } from '../assets/scripts/core/api/localserver/WalletCommands';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { Faction } from '../assets/scripts/core/config/Constants';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { GEAR_DEFINITIONS } from '../assets/scripts/core/systems/GearDefinitions';
import { GEAR_BIND_TEXT, gearBindOn, gearBindRefundOf } from '../assets/scripts/core/systems/GearBind';
import { grantPrisonerGear } from '../assets/scripts/core/systems/PrisonerGear';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { GearSlotPickController } from '../assets/scripts/ui/core/GearSlotPickController';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { InventoryRecord } from '../assets/scripts/core/systems/InventoryProjection';

/** 主存檔再寫 n 次之後就中斷（模擬關掉遊戲） */
class CutStorage extends MemoryStorageAdapter {
    private _left = Infinity;
    public cutAfter(n: number): void { this._left = n; }
    public async set<T>(key: string, value: T): Promise<void> {
        if (key === PLAYER_SAVE_KEY && this._left-- <= 0) throw new Error('cut');
        await super.set(key, value);
    }
}

export const weaponOf = (rarity: string): string => GEAR_DEFINITIONS.find((d) => d.slot === 'WEAPON' && d.rarity === rarity)!.id;

export function gear(id: string, rarity = 'N', over: Record<string, unknown> = {}): InventoryRecord {
    return {
        Inventory_ID: id, Item_Type: 'OTHER', Slot_Type: 'GEAR', Bound_General_UID: null, Quantity: 1, Quality: rarity,
        Source_Type: 'TEST', Display_Bucket: 'GENERAL_BAG', Is_Displayed: true, Attributes: {}, Gear_ID: weaponOf(rarity),
        equippedBy: null, slotId: null, ...over,
    } as InventoryRecord;
}

export const general = (id: string, over: Record<string, unknown> = {}): GeneralConfig =>
    ({ id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, maxLifespan: 120, ...over } as unknown as GeneralConfig);

export function sessionWith(records: InventoryRecord[], roster: GeneralConfig[] = [general('g1'), general('g2')]): GameSession {
    const session = new GameSession(4);
    session.setRosterStore(new InMemoryRosterStore(roster));
    (session as unknown as { _inventoryRecords: InventoryRecord[] })._inventoryRecords = records;
    return session;
}

/** 開 ?gearBind=1 跑一段，跑完還原 */
/** 暫定 5%：找一個這個存檔會中的人 */
function luckyId(session: GameSession): string {
    for (let i = 0; i < 2000; i++) {
        const personId = `p${i}`;
        if (grantPrisonerGear([], { personId, saveId: session.clanUuid, expansions: 0, season: 1, releasedIds: [] })) return personId;
    }
    return '';
}

export async function withBind(run: () => unknown, search = '?gearBind=1'): Promise<void> {
    const before = Object.getOwnPropertyDescriptor(globalThis, 'location');
    Object.defineProperty(globalThis, 'location', { value: { search }, configurable: true, writable: true });
    setPreviewUrlSwitches(true);
    try { await run(); } finally {
        setPreviewUrlSwitches(false);
        if (before) Object.defineProperty(globalThis, 'location', before);
        else delete (globalThis as { location?: unknown }).location;
    }
}

export function createGearBindSuite(): TestSuite {
    const suite = new TestSuite('裝備穿上不能脫');

    suite.test('開關：預設關，只認 gearBind=1', async () => {
        assert.isFalse(gearBindOn());
        assert.isTrue(gearBindOn('?a=1&gearBind=1'));
        assert.isFalse(gearBindOn('?gearBind=0'));
    });

    suite.test('開著拒絕卸下、物件庫不變；關著照舊可卸', async () => {
        const session = sessionWith([gear('a', 'N', { equippedBy: 'g1', slotId: 'WEAPON' })]);
        await withBind(() => {
            const result = session.unequipGear('g1', 'WEAPON');
            assert.equals('BOUND', result.ok ? 'OK' : result.reason);
            assert.equals('g1', session.inventoryRecords[0].equippedBy);
        });
        assert.isTrue(session.unequipGear('g1', 'WEAPON').ok);
    });

    suite.test('面板：開著沒有卸下鈕、原因講白話；別人身上的不能拿', () => {
        const records = [gear('a', 'N', { equippedBy: 'g1', slotId: 'WEAPON' })];
        for (const bound of [true, false]) {
            const pick = new GearSlotPickController({
                records: () => records, generalUid: () => 'g1', bound: () => bound,
                unequip: () => ({ ok: false, reason: 'BOUND' }),
            } as never);
            pick.open('WEAPON');
            assert.equals(!bound, pick.getFlowView().actives.btnGearUnequip);
            pick.unequip();
            assert.equals(GEAR_BIND_TEXT['ui.gear_bind.no_unequip'], pick.getFlowView().texts.gearPickMessage);
        }
        const other = sessionWith([gear('a', 'N', { equippedBy: 'g2', slotId: 'WEAPON' })]);
        const taken = other.equipGear('a', 'g1', 'WEAPON');
        assert.equals('OWNED_ELSEWHERE', taken.ok ? 'OK' : taken.reason);
    });

    const bamboo = (s: GameSession): number => (s as unknown as { _inventory: Record<string, number> })._inventory.ITEM_BAMBOO_SLIP ?? 0;
    const pair = (over: Record<string, unknown> = {}) => [gear('old', 'N', { equippedBy: 'g1', slotId: 'WEAPON', ...over }), gear('new', 'R')];

    suite.test('換裝：舊的當場分解；關著照舊回倉庫', async () => {
        const on = sessionWith(pair());
        await withBind(() => assert.isTrue(on.equipGear('new', 'g1', 'WEAPON').ok));
        assert.equals('new', on.inventoryRecords.map((r) => r.Inventory_ID).join());
        const off = sessionWith(pair());
        const before = bamboo(off);
        assert.isTrue(off.equipGear('new', 'g1', 'WEAPON').ok);
        assert.equals(2, off.inventoryRecords.length);
        assert.equals(before, bamboo(off));
    });

    suite.test('退還依稀有度：N 不退、R 以上退材料、只有最高級另退少量銀兩；手動分解同表', async () => {
        assert.equals(0, gearBindRefundOf('N').material + gearBindRefundOf('N').silver + gearBindRefundOf('UNSET').material);
        assert.isTrue(gearBindRefundOf('R').material > 0 && gearBindRefundOf('R').silver === 0);
        assert.isTrue(gearBindRefundOf('SR').material > 0 && gearBindRefundOf('SR').silver === 0);
        assert.isTrue(gearBindRefundOf('SSR').material > 0 && gearBindRefundOf('SSR').silver > 0);
        for (const rarity of ['N', 'R', 'SR']) {
            const session = sessionWith([gear('old', rarity, { equippedBy: 'g1', slotId: 'WEAPON' }), gear('new', 'R'), gear('spare', rarity)]);
            await withBind(() => {
                const want = gearBindRefundOf(rarity);
                const m0 = bamboo(session);
                assert.isTrue(session.equipGear('new', 'g1', 'WEAPON').ok);
                assert.equals(m0 + want.material, bamboo(session));
                assert.isTrue(session.decomposeGear('spare').ok);
                assert.equals(m0 + want.material + (want.material || 1), bamboo(session));
            });
        }
    });

    suite.test('銀兩：換裝與手動分解成功才付一次', () => {
        const paid: number[] = [];
        const records = [gear('old', 'SR', { equippedBy: 'g1', slotId: 'WEAPON' }), gear('new', 'R')];
        const pick = new GearSlotPickController({
            records: () => records, generalUid: () => 'g1', bound: () => true, refundOf: () => ({ material: 4, silver: 50 }),
            paySilver: (n: number) => paid.push(n), equip: () => ({ ok: true, records: [] }),
            decompose: () => ({ ok: true, material: { itemId: 'x', amount: 4 } }),
        } as never);
        pick.open('WEAPON');
        const index = pick.rows().findIndex((r) => r.gearUid === 'new');
        pick.choose(index);
        assert.equals(0, paid.length);
        pick.choose(index, pick.swapPlan(index)!);
        pick.open('WEAPON');
        pick.toggleManage();
        pick.choose(0);
        pick.decomposeSelected();
        assert.equals('50,50', paid.join());
    });

    suite.test('分解退銀兩和分解同一筆存檔：第二次寫檔中斷後讀回不少銀兩；連點兩次只付一次', async () => {
        const family = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/family-config.json'), 'utf8'));
        const refund = gearBindRefundOf('SSR');
        for (const way of ['swap', 'manual']) {
            await withBind(async () => {
                const storage = new CutStorage();
                const open = (): GameSession => {
                    const s = sessionWith([gear('old', 'SSR', way === 'swap' ? { equippedBy: 'g1', slotId: 'WEAPON' } : {}), gear('new', 'R')]);
                    s.configureFamily(family);
                    s.setSaveService(new PlayerSaveService(storage));
                    return s;
                };
                const session = open();
                await session.save();
                const api = new LocalApiAdapter({ now: () => 1 });
                registerWalletCommands(api, () => new SilverRoutedWallet(null, session.silverLedger));
                const silver0 = session.silverLedger.silverBalance();
                const bamboo0 = bamboo(session);
                const pick = new GearSlotPickController({
                    records: () => session.inventoryRecords, generalUid: () => 'g1', bound: () => true,
                    equip: (gearUid: string, generalUid: string, slot: 'WEAPON') => session.equipGear(gearUid, generalUid, slot),
                    decompose: (gearUid: string) => session.decomposeGear(gearUid),
                    refundOf: (gearUid: string) => session.gearRefundOf(gearUid),
                    paySilver: (amount: number) => api.cmd('wallet.earn', { currency: 'silver', amount, reason: 'GEAR_DECOMPOSE' }),
                    holdSaves: () => session.holdActionSaves(),
                } as never);
                pick.open('WEAPON');
                if (way === 'manual') { pick.toggleManage(); pick.choose(pick.rows().findIndex((r) => r.gearUid === 'old')); }
                const index = pick.rows().findIndex((r) => r.gearUid === 'new');
                const run = way === 'swap'
                    ? (plan => () => pick.choose(index, plan))(pick.swapPlan(index)!)
                    : () => pick.decomposeSelected();
                storage.cutAfter(1);
                run();
                run();
                await new Promise((r) => setTimeout(r, 20));
                const back = open();
                await back.load();
                assert.isFalse(back.inventoryRecords.some((r) => r.Inventory_ID === 'old'), way);
                assert.equals(bamboo0 + refund.material, bamboo(back), way);
                assert.equals(silver0 + refund.silver, back.silverLedger.silverBalance(), way);
            });
        }
    });

    suite.test('舊的鎖定：不換、不分解、講原因', async () => {
        const session = sessionWith(pair({ isLocked: true }));
        await withBind(() => {
            const result = session.equipGear('new', 'g1', 'WEAPON');
            assert.equals('OLD_LOCKED', result.ok ? 'OK' : result.reason);
        });
        assert.equals(2, session.inventoryRecords.length);
        assert.equals('g1', session.inventoryRecords[0].equippedBy);
    });

    suite.test('面板：沒帶確認不換；帶確認才換；確認內容對不上也不換', () => {
        let calls = 0;
        const records = pair();
        const pick = new GearSlotPickController({
            records: () => records, generalUid: () => 'g1', bound: () => true,
            equip: () => { calls++; return { ok: true, records: [] }; },
            refundOf: () => ({ material: 1, silver: 0 }),
        } as never);
        pick.open('WEAPON');
        const index = pick.rows().findIndex((r) => r.gearUid === 'new');
        const plan = pick.swapPlan(index)!;
        assert.equals('old', plan.oldUid);
        assert.isTrue(pick.choose(index) === null);
        assert.isTrue(pick.choose(index, { ...plan, oldUid: 'x' }) === null);
        assert.equals(0, calls);
        assert.isTrue(pick.swappedText(plan).includes('竹簡 1'));
        assert.isTrue(pick.choose(index, plan)!.ok);
        assert.equals(1, calls);
    });

    suite.test('死後裝備回倉庫：戰場斬首當場回；活著的人不動', async () => {
        const session = sessionWith([gear('a', 'R', { equippedBy: 'g1', slotId: 'WEAPON' }), gear('b', 'R', { equippedBy: 'g2', slotId: 'WEAPON' })]);
        const killed = { winner: Faction.Enemy, loser: Faction.Player, winnerGeneralId: 'foe', loserGeneralId: 'g1', killed: true, fled: false, tutorial: false };
        await withBind(() => session.recordBattle(['g1'], 'enemy-win', { duelOutcomes: [killed] }));
        const by = (id: string) => session.inventoryRecords.find((r) => r.Inventory_ID === id)!;
        assert.isTrue(by('a').equippedBy === null);
        assert.equals('g2', by('b').equippedBy);
    });

    suite.test('名冊上已死或不在的人：回收裝備（換季用的同一支）', () => {
        const session = sessionWith([gear('a', 'R', { equippedBy: 'dead', slotId: 'WEAPON' }), gear('b', 'R', { equippedBy: 'gone', slotId: 'WEAPON' }),
            gear('c', 'R', { equippedBy: 'g1', slotId: 'WEAPON' })], [general('g1'), general('dead', { status: 'dead' })]);
        (session as unknown as { _releaseGearOfInactiveGenerals(): void })._releaseGearOfInactiveGenerals();
        assert.equals(',,g1', session.inventoryRecords.map((r) => r.equippedBy ?? '').join());
    });

    suite.test('敵將裝備：只抓到、力竭被擒不給；單挑斬殺給；關著照舊', async () => {
        const capture = (id: string, cause: 'duel-slain' | 'troop') => ({
            capturedFaction: Faction.Enemy, capturedGeneralId: id, capturedTemplateId: null, captorGeneralId: null, captorTemplateId: null, cause, tutorial: false, turn: 1,
        });
        const drops = (s: GameSession) => s.inventoryRecords.filter((r) => r.Inventory_ID.startsWith('gear:prisoner:')).length;
        const session = sessionWith([]);
        const id = luckyId(session);
        await withBind(async () => {
            await session.capturePrisoner(general(id, { cha: 50, luk: 50, int: 50, pol: 50 }), undefined, true);
            await session.recordBattle([], 'player-win', { battleClaimId: 't', prisonerGear: true, generalCaptures: [capture(id, 'troop')] });
            assert.equals(0, drops(session));
            await session.recordBattle([], 'player-win', { battleClaimId: 'k', generalCaptures: [capture(id, 'duel-slain')] });
            await session.recordBattle([], 'player-win', { battleClaimId: 'k2', generalCaptures: [capture(id, 'duel-slain')] });
            assert.equals(1, drops(session));
            assert.equals(1, session.consumePrisonerGearNotices().filter((n) => n.slain).length);
        });
        const off = sessionWith([]);
        await off.recordBattle([], 'player-win', { battleClaimId: 'o', prisonerGear: true, generalCaptures: [capture(luckyId(off), 'troop')] });
        assert.equals(1, drops(off));
    });

    suite.test('斬首接口：關著回空；開著給一次回一句、不重給', async () => {
        const session = sessionWith([]);
        const args = { generalId: luckyId(session), nationId: 'n', season: 1, fame: 0, cause: 'beheaded' as const };
        assert.equals(0, session.grantSlainGeneralGear(args).length);
        assert.equals(0, session.inventoryRecords.length);
        await withBind(() => {
            const lines = session.grantSlainGeneralGear(args);
            assert.equals(1, lines.length);
            assert.isTrue(lines[0].startsWith('取得敗亡敵將的裝備'));
            assert.equals(0, session.grantSlainGeneralGear(args).length);
            assert.equals(1, session.inventoryRecords.length);
        });
    });

    suite.test('賞賜好感：卸不下所以刷不了；空格穿上給，換裝不重領', async () => {
        const rewards = (s: GameSession) => {
            const seen: string[] = [];
            const real = s.applyFriendshipAction.bind(s);
            s.applyFriendshipAction = (actionId: string, id: string) => { seen.push(actionId); return real(actionId, id); };
            return seen;
        };
        const on = sessionWith([gear('a', 'N'), gear('b', 'R'), gear('c', 'SR')]);
        const seen = rewards(on);
        await withBind(() => {
            on.equipGear('a', 'g1', 'WEAPON');
            on.unequipGear('g1', 'WEAPON');
            on.equipGear('a', 'g1', 'WEAPON');
            on.equipGear('b', 'g1', 'WEAPON');
            on.equipGear('c', 'g1', 'WEAPON');
        });
        assert.equals('reward_grant_equipment', seen.join());
        const off = sessionWith([gear('a', 'N'), gear('b', 'R')]);
        const offSeen = rewards(off);
        off.equipGear('a', 'g1', 'WEAPON');
        off.equipGear('b', 'g1', 'WEAPON');
        assert.equals(2, offSeen.length);
    });

    suite.test('斬首接裝備：倉庫多一件、同一人不再給；gearBind 關著不給', async () => {
        const run = async (search: string, after: (session: GameSession, foeId: string) => Promise<void>): Promise<void> => {
            await withBind(async () => {
                const session = new GameSession();
                session.setRosterStore(new InMemoryRosterStore([]));
                session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
                session.setRandomSource(() => 0.0);
                session.startNewGame(20261105);
                // 掉落按「存檔＋人」固定，找一個擲得中的人
                const foeId = Array.from({ length: 500 }, (_, i) => `foe${i}`).find((id) => grantPrisonerGear([], {
                    personId: id, saveId: session.clanUuid, expansions: 0, season: 0, releasedIds: [],
                }))!;
                assert.isTrue(!!foeId);
                const foe = { id: foeId, name: foeId, faction: 'enemy', age: 30, hp: 100, str: 60, int: 50, lea: 50, rarity: 'SR' } as never;
                session.setGeneralTemplates([foe]);
                await session.capturePrisoner(foe, undefined);
                try { await after(session, foeId); } finally { FriendshipService.getInstance().loadPairs({}); }
            }, search);
        };
        await run('?powFour=1&gearBind=1', async (session, foeId) => {
            const before = session.inventoryRecords.length;
            assert.isTrue((await session.resolvePrisoner(foeId, 'behead'))!.executed === true);
            assert.equals(before + 1, session.inventoryRecords.length);
            assert.equals(0, session.grantSlainGeneralGear({ generalId: foeId, nationId: '', season: 0, fame: 0, cause: 'beheaded' }).length);
            assert.equals(before + 1, session.inventoryRecords.length);
        });
        await run('?powFour=1', async (session, foeId) => {
            const before = session.inventoryRecords.length;
            assert.isTrue((await session.resolvePrisoner(foeId, 'behead'))!.executed === true);
            assert.equals(before, session.inventoryRecords.length);
        });
    });

    suite.test('翻譯申請檔和繁中後備一致', () => {
        const files = ['1228-gear-bind.json', 'PROG-gearbind-release.json'].map((f) => path.join(__dirname, '..', 'i18n-requests', f));
        const asked = new Map(files.flatMap((file) => (JSON.parse(fs.readFileSync(file, 'utf8')).requests as Array<{ key: string; zhTW: string }>).map((r) => [r.key, r.zhTW] as const)));
        for (const [key, zh] of Object.entries(GEAR_BIND_TEXT)) assert.equals(zh, asked.get(key));
    });

    return suite;
}
