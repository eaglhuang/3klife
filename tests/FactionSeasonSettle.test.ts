/**
 * FactionSeasonSettle 單元測試（包 23 M2，P23-F03，PROG-2-10632）
 *
 * 驗證：步驟固定順序、M2 步驟執行與 M4 空操作、季數經 ISeasonClockPort 取得、
 * 態度衰減一季、事件抽選與冷卻、覆寫步驟、結束時發出 faction.seasonSettled。
 */
import { assert, TestSuite } from './TestRunner';
import {
    FACTION_SEASON_M2_STEPS,
    FACTION_SEASON_STEP_ORDER,
    settleFactionSeason,
    type FactionSeasonStep,
} from '../assets/scripts/core/faction/FactionSeasonSettle';
import { decayAttitude, createNeutralAttitude } from '../assets/scripts/core/faction/FactionRelationModel';
import type { FactionEventDef } from '../assets/scripts/core/faction/FactionEventPool';
import { FunctionSeasonClockPort, LocalSharedBaseEventBus } from '../assets/scripts/core/shared-base/SharedBaseLocalAdapters';
import type { FactionAttitude } from '../assets/scripts/core/shared-base/SharedBaseTypes';

function attitude(partial: Partial<FactionAttitude>): FactionAttitude {
    return { ...createNeutralAttitude(), ...partial } as FactionAttitude;
}

function personEvent(id: string, cooldown = 0): FactionEventDef {
    return {
        id,
        layer: 'person',
        triggers: [{ axis: 'hostility', min: 0 }],
        weight: 1,
        cooldownSeasons: cooldown,
        effects: [],
        choices: [],
    };
}

function makePorts(season: number, year: number) {
    const bus = new LocalSharedBaseEventBus();
    return { clock: new FunctionSeasonClockPort(() => season, () => year), events: bus, bus };
}

export function createFactionSeasonSettleSuite(): TestSuite {
    const suite = new TestSuite('FactionSeasonSettle (每季結算骨架 PROG-2-10632)');

    suite.test('步驟順序固定為八步，M2 只含事件觸發與戰爭推進', () => {
        assert.equals(
            'eventTrigger,warAdvance,diplomacy,strategy,disaster,story,gazette,map',
            FACTION_SEASON_STEP_ORDER.join(','),
        );
        assert.equals('eventTrigger,warAdvance', FACTION_SEASON_M2_STEPS.join(','));
    });

    suite.test('預設執行：M2 兩步執行，其餘六步為 M4 空操作', () => {
        const { clock, events } = makePorts(4, 1200);
        const result = settleFactionSeason({ clock, events }, { factions: {} });
        assert.equals(FACTION_SEASON_M2_STEPS.join(','), result.ranSteps.join(','));
        assert.equals(
            'diplomacy,strategy,disaster,story,gazette,map',
            result.skippedSteps.join(','),
        );
    });

    suite.test('季與年由 ISeasonClockPort 取得（不另造時鐘）', () => {
        const { clock, events } = makePorts(7, 1203);
        const result = settleFactionSeason({ clock, events }, { factions: {} });
        assert.equals(7, result.season);
        assert.equals(1203, result.year);
    });

    suite.test('事件觸發：每季所有勢力態度衰減一季（同 F01 decayAttitude）', () => {
        const { clock, events } = makePorts(1, 1);
        const start = attitude({ affinity: 50, hostility: 30, gratitude: 20, suspicion: 10 });
        const result = settleFactionSeason({ clock, events }, { factions: { wei: start } });
        assert.equals(JSON.stringify(decayAttitude(start, 1)), JSON.stringify(result.factions.wei));
    });

    suite.test('事件抽選：有事件池與 rng 時為勢力抽出事件；無池則不抽', () => {
        const { clock, events } = makePorts(3, 1);
        const factions = { shu: attitude({ hostility: 10 }) };
        const withPool = settleFactionSeason(
            { clock, events },
            { factions },
            { eventPool: [personEvent('ev_a')], rng: () => 0 },
        );
        assert.equals('ev_a', withPool.drawnEvents.shu ?? '', '應抽中 ev_a');

        const noPool = settleFactionSeason({ clock, events }, { factions });
        assert.equals(0, Object.keys(noPool.drawnEvents).length, '無池不抽');
    });

    suite.test('事件抽選遵守冷卻：冷卻中的事件不被抽中', () => {
        const { clock, events } = makePorts(7, 1);
        const factions = { shu: attitude({ hostility: 10 }) };
        const result = settleFactionSeason(
            { clock, events, },
            { factions, lastFiredSeasons: { shu: { ev_a: 6 } } },
            { eventPool: [personEvent('ev_a', 5)], rng: () => 0 },
        );
        assert.equals(0, Object.keys(result.drawnEvents).length, '冷卻中不抽');
    });

    suite.test('覆寫步驟：自訂 handler 依固定順序執行（含 M4 步驟）', () => {
        const { clock, events } = makePorts(1, 1);
        const order: FactionSeasonStep[] = [];
        const handlers: Partial<Record<FactionSeasonStep, (ctx: any) => any>> = {};
        for (const step of FACTION_SEASON_STEP_ORDER) {
            handlers[step] = (ctx) => {
                order.push(step);
                return ctx;
            };
        }
        const result = settleFactionSeason({ clock, events }, { factions: {} }, {}, handlers);
        assert.equals(FACTION_SEASON_STEP_ORDER.join(','), order.join(','), '執行順序與定義相同');
        assert.equals(FACTION_SEASON_STEP_ORDER.length, result.ranSteps.length);
        assert.equals(0, result.skippedSteps.length);
    });

    suite.test('結束時發出一次 faction.seasonSettled（含季與年）', () => {
        const { clock, events, bus } = makePorts(9, 1205);
        const received: Array<{ season: number; year: number }> = [];
        bus.on('faction.seasonSettled', (e) => {
            received.push({ season: e.season, year: e.year });
        });
        settleFactionSeason({ clock, events }, { factions: {} });
        assert.equals(1, received.length, '只發一次');
        assert.equals(9, received[0].season);
        assert.equals(1205, received[0].year);
    });

    return suite;
}
