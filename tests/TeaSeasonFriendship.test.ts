/**
 * TeaSeasonFriendship.test.ts — 泡茶每季第一杯好感（+3，在場武將各一次，走每季 20 上限）
 * 另證明：傭兵好感（MercenaryAffection，每日 +10，上限 60）不進每季 20 上限。
 */
import { TestSuite, assert } from './TestRunner';
import { withFreshSingletons } from './CostCrashRig';
import * as fs from 'fs';
import * as path from 'path';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { MercenarySaveBundle } from '../assets/scripts/core/systems/MercenarySaveModel';
import type { LifeStreetDaySave } from '../assets/scripts/core/life/LifeStreetDay';
import type { TeaBrewConfig } from '../assets/scripts/core/systems/life/TeaBrewing';
import { recordTeaBrew, teaSeasonFriendship, TEA_BREW_REASON, type TeaBrewSessionPort } from '../assets/scripts/ui/life/TeaBrewWiring';

const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/life/tea-brewing.json'), 'utf8')) as TeaBrewConfig;

/** 記憶體版泡茶存取埠：次數依季分開存，與 lifeStreetDay 行為相同 */
function memoryPort(startSeason = 0) {
    const store: Record<number, Record<string, Record<string, number>>> = {};
    const state = { season: startSeason };
    const port: TeaBrewSessionPort = {
        season: () => state.season,
        lifeStreetDay: (s: number) => ({ visits: (store[s] ??= {}) } as unknown as LifeStreetDaySave),
        recordLifeStreetVisit: (s: number, id: string, venue: string, count: number) => {
            ((store[s] ??= {})[id] ??= {})[venue] = count;
        },
    };
    return { port, state };
}

/** 記下每次 add 的呼叫，回傳值照實加（不夾）*/
function recorder() {
    const calls: Array<{ id: string; delta: number; reason: string }> = [];
    const add = (id: string, delta: number, reason: string) => { calls.push({ id, delta, reason }); return delta; };
    return { calls, add };
}

export function createTeaSeasonFriendshipSuite(): TestSuite {
    const suite = new TestSuite('TeaSeasonFriendship 泡茶每季第一杯好感');

    suite.test('設定值：每季 3，且不分好壞（評等不進獎勵計算）', () => {
        assert.equals(3, CFG.seasonFriendship ?? -1);
    });

    suite.test('本季第一杯：在場每位武將各 +3，理由 tea_brew', () => {
        const { port } = memoryPort(0);
        const r = recorder();
        const out = teaSeasonFriendship(port, CFG, ['g1', 'g2'], r.add);
        recordTeaBrew(port, CFG, CFG.rewards.ok);
        assert.equals('granted', out);
        assert.equals(2, r.calls.length);
        assert.equals('g1', r.calls[0].id);
        assert.equals(3, r.calls[0].delta);
        assert.equals(TEA_BREW_REASON, r.calls[0].reason);
        assert.equals('g2', r.calls[1].id);
    });

    suite.test('同一季第二杯不再加，回 used，次數照記', () => {
        const { port } = memoryPort(0);
        const r = recorder();
        teaSeasonFriendship(port, CFG, ['g1'], r.add);
        recordTeaBrew(port, CFG, CFG.rewards.good);
        const second = teaSeasonFriendship(port, CFG, ['g1'], r.add);
        recordTeaBrew(port, CFG, CFG.rewards.bad);
        assert.equals('used', second);
        assert.equals(1, r.calls.length);
        assert.equals(2, port.lifeStreetDay(0).visits['__tea_brew']!['mkt_teahouse']);
    });

    suite.test('換季後同一位武將又能拿一次', () => {
        const { port, state } = memoryPort(0);
        const r = recorder();
        teaSeasonFriendship(port, CFG, ['g1'], r.add);
        recordTeaBrew(port, CFG, CFG.rewards.ok);
        state.season = 1;
        assert.equals('granted', teaSeasonFriendship(port, CFG, ['g1'], r.add));
        assert.equals(2, r.calls.length);
    });

    suite.test('店裡沒人：不加也不算用掉，同季之後有人在再給，給過才回 used', () => {
        const { port } = memoryPort(0);
        const r = recorder();
        assert.equals('no-guest', teaSeasonFriendship(port, CFG, [], r.add));
        recordTeaBrew(port, CFG, CFG.rewards.ok);
        assert.equals(0, r.calls.length);
        assert.equals('granted', teaSeasonFriendship(port, CFG, ['g1'], r.add));
        assert.equals(1, r.calls.length);
        assert.equals('used', teaSeasonFriendship(port, CFG, ['g1'], r.add));
    });

    suite.test('經 FriendshipService：每季 20 上限夾住，超出部分不加', () => withFreshSingletons(async () => {
        const session = new GameSession(1);
        FriendshipService.getInstance().add('g1', 19, 't');
        const { port } = memoryPort(0);
        const add = (id: string, delta: number, reason: string) => FriendshipService.getInstance().add(id, delta, reason);
        assert.equals('granted', teaSeasonFriendship(port, CFG, ['g1', 'g2'], add));
        assert.equals(20, FriendshipService.getInstance().get('g1'));
        assert.equals(0, session.seasonFriendshipRoom('g1'));
        assert.equals(3, FriendshipService.getInstance().get('g2'));
        assert.equals(17, session.seasonFriendshipRoom('g2'));
    }));

    suite.test('經 FriendshipService：同季第二杯不動好感', () => withFreshSingletons(async () => {
        const session = new GameSession(1);
        const { port } = memoryPort(0);
        const add = (id: string, delta: number, reason: string) => FriendshipService.getInstance().add(id, delta, reason);
        teaSeasonFriendship(port, CFG, ['g1'], add);
        recordTeaBrew(port, CFG, CFG.rewards.ok);
        teaSeasonFriendship(port, CFG, ['g1'], add);
        assert.equals(3, FriendshipService.getInstance().get('g1'));
        assert.equals(17, session.seasonFriendshipRoom('g1'));
    }));

    suite.test('傭兵好感不進每季 20 上限：每日 +10 推到 60，好感與本季額度都不動', () => withFreshSingletons(async () => {
        const session = new GameSession(1);
        const bundle: MercenarySaveBundle = {
            mercenaries: [{ uid: 'merc-1', daysLeft: 6, bond: 0, status: 'Trial', generalId: 'gen-1', affection: 0 }],
            upkeep: [{ uid: 'merc-1', status: 'Active', unpaidDays: 0, frozenDaysLeft: 0 }],
            cooldowns: [],
        };
        session.setMercenaries(bundle);
        for (let day = 0; day < 6; day++) await session.advanceMercenaryDay();
        assert.equals(60, session.mercenaries.mercenaries[0].affection!);
        assert.equals(0, FriendshipService.getInstance().get('gen-1'));
        assert.equals(20, session.seasonFriendshipRoom('gen-1'));
        // 反證：同一位武將的一般好感仍照上限走
        FriendshipService.getInstance().add('gen-1', 25, 't');
        assert.equals(20, FriendshipService.getInstance().get('gen-1'));
        assert.equals(0, session.seasonFriendshipRoom('gen-1'));
    }));

    return suite;
}
