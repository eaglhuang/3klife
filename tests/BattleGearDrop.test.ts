/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * BattleGearDrop.test.ts — 打仗掉落裝備的接線（?gearDrop=1）
 *
 * 鎖住：開關預設關、關著時 recordBattle 不多任何東西、同一場只給一次、敗仗／教學戰／沒場次號不給、
 * 二選一只能留一件、第一件被動過就不換、倉庫滿照收。
 */
import { assert, TestSuite } from './TestRunner';
import { gearDropEnabled, grantBattleGear, isSeasonReplayGear, swapBattleGear } from '../assets/scripts/core/systems/BattleGearDrop';
import { GEAR_SOURCE_RULES } from '../assets/scripts/core/systems/GearAcquisition';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { InventoryRecord } from '../assets/scripts/core/systems/InventoryProjection';

const ALWAYS = { ...GEAR_SOURCE_RULES, battle: { ...GEAR_SOURCE_RULES.battle, chancePercent: 100 } };
const BATTLE = { claimId: 'battle-1', saveId: 'save', expansions: 0, season: 1 };

function filler(count: number): InventoryRecord[] {
    return Array.from({ length: count }, (_, i): InventoryRecord => ({
        Inventory_ID: `f${i}`, Item_Type: 'OTHER', Slot_Type: 'GEAR', Bound_General_UID: null, Quantity: 1,
        Quality: 'N', Source_Type: 'TASK', Display_Bucket: 'GENERAL_BAG', Is_Displayed: true, Attributes: {}, equippedBy: null,
    }));
}

const gears = (session: GameSession): InventoryRecord[] =>
    session.inventoryRecords.filter((r) => r.Inventory_ID.startsWith('gear:'));

/** 暫定掉落率 25%：找一個這個存檔會掉的場次號 */
async function winUntilDrop(session: GameSession, gearDrop: boolean): Promise<string> {
    for (let i = 1; i < 100; i++) {
        const id = `battle-${i}`;
        const record = await session.recordBattle([], 'player-win', { battleClaimId: id, gearDrop });
        if (record.gearOffer) return id;
    }
    return '';
}

export function createBattleGearDropSuite(): TestSuite {
    const suite = new TestSuite('打仗掉落裝備');

    suite.test('開關：只有預覽版加 gearDrop=1 才開', () => {
        assert.isTrue(gearDropEnabled(true, '?a=1&gearDrop=1'));
        for (const [preview, search] of [[false, '?gearDrop=1'], [true, ''], [true, '?gearDrop=0'], [true, undefined]] as const) {
            assert.isFalse(gearDropEnabled(preview, search));
        }
    });

    suite.test('沒帶 gearDrop：打再多場都沒有裝備、也沒有候選', async () => {
        const session = new GameSession();
        assert.equals(await winUntilDrop(session, false), '');
        assert.equals(gears(session).length, 0);
        assert.isFalse(session.claimBattleGearSecond());
    });

    suite.test('同一場重複結算只給一次', async () => {
        const session = new GameSession();
        const id = await winUntilDrop(session, true);
        assert.isTrue(!!id);
        const before = JSON.stringify(gears(session));
        const again = await session.recordBattle([], 'player-win', { battleClaimId: id, gearDrop: true });
        assert.isTrue(again.gearOffer === undefined);
        assert.equals(JSON.stringify(gears(session)), before);
        assert.equals(gears(session).length, 1);
    });

    suite.test('敗仗、平手、教學戰、沒場次號、場外結算都不給', async () => {
        const session = new GameSession();
        for (let i = 1; i < 60; i++) {
            await session.recordBattle([], 'enemy-win', { battleClaimId: `lose-${i}`, gearDrop: true });
            await session.recordBattle([], 'draw', { battleClaimId: `draw-${i}`, gearDrop: true });
            await session.recordBattle([], 'player-win', { battleClaimId: `teach-${i}`, gearDrop: true, teachingSpirit: {} as never }).catch(() => undefined);
            await session.recordBattle([], 'player-win', { gearDrop: true });
            await session.recordBattle([], 'player-win', { battleClaimId: `off-${i}`, gearDrop: true, offBoard: true });
        }
        assert.equals(gears(session).length, 0);
    });

    suite.test('二選一：改拿第二件後仍只有一件，且只能換一次', async () => {
        const session = new GameSession();
        const id = await winUntilDrop(session, true);
        const first = gears(session)[0];
        assert.isTrue(session.claimBattleGearSecond());
        assert.equals(gears(session).length, 1);
        assert.isTrue(gears(session)[0].Gear_ID !== first.Gear_ID);
        assert.equals(gears(session)[0].Inventory_ID, `gear:battle:${id}`);
        assert.isFalse(session.claimBattleGearSecond());
        assert.equals(gears(session).length, 1);
    });

    suite.test('第一件已經穿上、鎖住或不在倉庫就不換', () => {
        const granted = grantBattleGear([], BATTLE, ALWAYS)!;
        const [held] = granted.records;
        assert.isTrue(swapBattleGear([], granted.pending, ALWAYS) === null);
        assert.isTrue(swapBattleGear([{ ...held, equippedBy: 'g1' }], granted.pending, ALWAYS) === null);
        assert.isTrue(swapBattleGear([{ ...held, Attributes: { ...held.Attributes, locked: true } }], granted.pending, ALWAYS) === null);
        assert.equals(swapBattleGear([held], granted.pending, ALWAYS)!.length, 1);
    });

    suite.test('倉庫滿照收，換第二件也不多一件', () => {
        const full = filler(50);
        const granted = grantBattleGear(full, BATTLE, ALWAYS)!;
        assert.isTrue(granted.pending.overflow);
        assert.equals(granted.records.length, 51);
        const swapped = swapBattleGear(granted.records, granted.pending, ALWAYS)!;
        assert.equals(swapped.length, 51);
        assert.equals(swapped[50].Gear_ID, granted.pending.candidates[1].Gear_ID);
        assert.isTrue(grantBattleGear(swapped, BATTLE, ALWAYS) === null);
    });

    suite.test('重打舊關：每季最多 3 件；首次過關與沒有關卡的出征照掉；換季重算；重開後額度不變', async () => {
        const storage = new MemoryStorageAdapter();
        const session = new GameSession();
        session.setSaveService(new PlayerSaveService(storage));
        const season = session.gameTime.totalSeasonsElapsed;
        let n = 0;
        const win = async (s: GameSession, stageId?: string) => (await s.recordBattle([], 'player-win', { battleClaimId: `battle-${++n}`, gearDrop: true, stageId })).gearOffer;
        const winTimes = async (s: GameSession, stageId: string | undefined, times: number) => { for (let i = 0; i < times; i++) await win(s, stageId); };
        // 首次過關：每個新關卡都不受限
        for (let i = 0; i < 80; i++) await win(session, `stage-${i}`);
        const firstClears = gears(session).length;
        assert.isTrue(firstClears > 3, String(firstClears));
        assert.equals(0, gears(session).filter((r) => isSeasonReplayGear(r, season)).length);
        await winTimes(session, 'stage-1', 80);
        const replays = () => gears(session).filter((r) => isSeasonReplayGear(r, season));
        assert.equals(3, replays().length);
        // 分解不了，額度不會被洗回來
        const kept = replays()[0];
        const refused = session.decomposeGear(kept.Inventory_ID);
        assert.isTrue(refused.ok === false && refused.reason === 'SEASON_KEEP');
        assert.isTrue(session.decomposeGear(gears(session).find((r) => !isSeasonReplayGear(r, season))!.Inventory_ID).ok);
        // 沒有關卡編號（親自指揮）照掉
        const before = gears(session).length;
        await winTimes(session, undefined, 40);
        assert.isTrue(gears(session).length > before);
        assert.equals(3, replays().length);
        await session.save();
        const back = new GameSession();
        back.setSaveService(new PlayerSaveService(storage));
        await back.load();
        const held = gears(back).length;
        await winTimes(back, 'stage-2', 40);
        assert.equals(held, gears(back).length);
        // 下一季：可分解、額度重算
        (back as any)._clock.advanceSeason();
        assert.isTrue(back.decomposeGear(kept.Inventory_ID).ok);
        await winTimes(back, 'stage-2', 80);
        assert.equals(3, gears(back).filter((r) => isSeasonReplayGear(r, season + 1)).length);
    });

    suite.test('重打的那一件改選第二件，仍算在本季額度裡', () => {
        const granted = grantBattleGear([], { ...BATTLE, replay: true }, ALWAYS)!;
        const swapped = swapBattleGear(granted.records, granted.pending, ALWAYS)!;
        assert.isTrue(isSeasonReplayGear(swapped[0], BATTLE.season));
        assert.equals(granted.pending.candidates[0].Gear_ID, grantBattleGear([], BATTLE, ALWAYS)!.pending.candidates[0].Gear_ID, '記號不影響掉什麼');
    });

    return suite;
}
