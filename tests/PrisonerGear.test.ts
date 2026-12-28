/**
 * PrisonerGear.test.ts — 抓到人繳獲裝備（?prisonerGear=1）
 *
 * 鎖住：開關預設關、關著時抓人與結算不多任何東西、同一人只一次、重複結算不重給、放走過的不再擲、倉庫滿照收。
 */
import { assert, TestSuite } from './TestRunner';
import { grantPrisonerGear, prisonerGearEnabled } from '../assets/scripts/core/systems/PrisonerGear';
import { GEAR_SOURCE_RULES } from '../assets/scripts/core/systems/GearAcquisition';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { Faction } from '../assets/scripts/core/config/Constants';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { GeneralCaptureRecord } from '../assets/scripts/core/systems/GeneralCaptivity';
import type { InventoryRecord } from '../assets/scripts/core/systems/InventoryProjection';

const { BattleUIBridge, createBattleSceneContext } = require('../assets/scripts/battle/views/BattleUIBridge');

const ALWAYS = { ...GEAR_SOURCE_RULES, prisoner: { ...GEAR_SOURCE_RULES.prisoner, chancePercent: 100 } };
const CAPTURE = { personId: 'foe', saveId: 'save', expansions: 0, season: 1, releasedIds: [] as string[] };

const person = (id: string): GeneralConfig => ({ id, name: id, cha: 50, luk: 50, int: 50, pol: 50 } as unknown as GeneralConfig);
const gears = (session: GameSession): InventoryRecord[] =>
    session.inventoryRecords.filter((r) => r.Inventory_ID.startsWith('gear:prisoner:'));
const duel = (id: string, capturedFaction = Faction.Enemy): GeneralCaptureRecord => ({
    capturedFaction, capturedGeneralId: id, capturedTemplateId: null, captorGeneralId: null, captorTemplateId: null,
    cause: 'duel-slain', tutorial: false, turn: 1,
});

/** 暫定 5%：找一個這個存檔會中的人 */
function luckyId(session: GameSession): string {
    for (let i = 0; i < 2000; i++) {
        if (grantPrisonerGear([], { ...CAPTURE, personId: `p${i}`, saveId: session.clanUuid })) return `p${i}`;
    }
    return '';
}

export function createPrisonerGearSuite(): TestSuite {
    const suite = new TestSuite('俘虜繳獲裝備');

    suite.test('開關：只有預覽版加 prisonerGear=1 才開', () => {
        assert.isTrue(prisonerGearEnabled(true, '?a=1&prisonerGear=1'));
        for (const [preview, search] of [[false, '?prisonerGear=1'], [true, ''], [true, '?prisonerGear=0'], [true, undefined]] as const) {
            assert.isFalse(prisonerGearEnabled(preview, search));
        }
    });

    suite.test('同一人只一次、放走過的不擲、倉庫滿照收', () => {
        const first = grantPrisonerGear([], CAPTURE, ALWAYS)!;
        assert.equals(first.records[0].Inventory_ID, 'gear:prisoner:foe');
        assert.equals(first.records[0].Quality, 'SR');
        assert.isTrue(grantPrisonerGear(first.records, CAPTURE, ALWAYS) === null);
        assert.isTrue(grantPrisonerGear([], { ...CAPTURE, releasedIds: ['foe'] }, ALWAYS) === null);
        const full = Array.from({ length: 50 }, (_, i) => ({ ...first.records[0], Inventory_ID: `f${i}` }));
        const over = grantPrisonerGear(full, CAPTURE, ALWAYS)!;
        assert.isTrue(over.notice.overflow);
        assert.equals(over.records.length, 51);
    });

    suite.test('俘虜入帳：開著給一次、重抓不重給；關著不多任何東西', async () => {
        const off = new GameSession();
        const id = luckyId(off);
        assert.isTrue(!!id);
        assert.isTrue(!!(await off.capturePrisoner(person(id))));
        assert.equals(gears(off).length, 0);
        assert.equals(off.consumePrisonerGearNotices().length, 0);

        const on = new GameSession();
        const lucky = luckyId(on);
        await on.capturePrisoner(person(lucky), undefined, true);
        assert.equals(gears(on).length, 1);
        assert.equals(on.consumePrisonerGearNotices().length, 1);
        assert.isTrue((await on.capturePrisoner(person(lucky), undefined, true)) === null);
        await on.recordBattle([], 'player-win', { battleClaimId: 'b1', prisonerGear: true, generalCaptures: [duel(lucky)] });
        assert.equals(gears(on).length, 1);
        assert.equals(on.consumePrisonerGearNotices().length, 0);
    });

    suite.test('單挑擒：勝仗給一次、重複結算不重給；敗仗、我方被擒、沒場次號、關著都不給', async () => {
        const session = new GameSession();
        const id = luckyId(session);
        const captures = { generalCaptures: [duel(id)] };
        await session.recordBattle([], 'player-win', { battleClaimId: 'off', ...captures });
        await session.recordBattle([], 'enemy-win', { battleClaimId: 'lose', prisonerGear: true, ...captures });
        await session.recordBattle([], 'player-win', { prisonerGear: true, ...captures });
        await session.recordBattle([], 'player-win', { battleClaimId: 'own', prisonerGear: true, generalCaptures: [duel(id, Faction.Player)] });
        assert.equals(gears(session).length, 0);
        await session.recordBattle([], 'player-win', { battleClaimId: 'b1', prisonerGear: true, ...captures });
        await session.recordBattle([], 'player-win', { battleClaimId: 'b1', prisonerGear: true, ...captures });
        await session.recordBattle([], 'player-win', { battleClaimId: 'b2', prisonerGear: true, ...captures });
        assert.equals(gears(session).length, 1);
        assert.equals(session.consumePrisonerGearNotices().length, 1);
    });

    suite.test('戰場上繳獲的話同時寫進戰報與結算窗；沒有通知就什麼都不加', () => {
        const session = services().session as unknown as { consumePrisonerGearNotices: () => unknown[] };
        const real = session.consumePrisonerGearNotices;
        const ctx = createBattleSceneContext();
        const details: string[] = [];
        ctx.resultPopup = { appendDetails: (lines: string[]) => details.push(...lines) };
        const bridge = new BattleUIBridge(ctx, {});
        // 測試替身的 Color 沒有 fromHEX，提示條上色要用
        const color = require('cc').Color.prototype as { fromHEX?: () => unknown };
        const realHex = color.fromHEX;
        color.fromHEX = function (this: unknown) { return this; };
        const log: string[] = [];
        bridge['appendLog'] = (line: string) => log.push(line);
        try {
            session.consumePrisonerGearNotices = () => [{ gearId: 'no-such-gear', overflow: false }];
            bridge['_tellPrisonerGear']();
            session.consumePrisonerGearNotices = () => [];
            bridge['_tellPrisonerGear']();
        } finally { session.consumePrisonerGearNotices = real; color.fromHEX = realHex; }
        assert.equals(1, log.length);
        assert.equals(log.join(), details.join());
    });

    return suite;
}
