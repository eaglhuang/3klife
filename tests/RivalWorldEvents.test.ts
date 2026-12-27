/**
 * RivalWorldEvents.test.ts — 季事件總線（外交＋軍事，PROG-2-10480，provisional）
 *
 * 純邏輯：佇列順序與 seq、drain 清空、上限、戰鬥事件分解。
 * 整合：玩家路徑（結盟、出征經 GameSession）與他國 AI 路徑（季結算來犯）都進同一佇列；
 *      WorldEventsQueued 事件與 drain 結果一致；外交控制器回呼正確。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore, GAME_SESSION_EVENTS, type WorldEventsQueuedPayload } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { NATION_DEFS, autoResolveBattle, createRivalWorld, type AutoBattleResult, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import {
    WORLD_EVENT_GROUP, WORLD_EVENT_QUEUE_CAP, battleWorldEvents, createWorldEventQueue, drainWorldEvents,
    enqueueWorldEvents, type WorldEventInput,
} from '../assets/scripts/core/systems/RivalWorldEvents';
import { RivalDiplomacyController } from '../assets/scripts/ui/core/RivalDiplomacyController';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { sys } from 'cc';

function input(kind: WorldEventInput['kind'], message = kind, source: WorldEventInput['source'] = 'player'): WorldEventInput {
    return { season: 1, kind, source, nationId: 'wei', message };
}

function battle(win: boolean, territoryGained = false): AutoBattleResult {
    return {
        win, world: createRivalWorld(), playerStrength: 100, enemyStrength: 50, enemyLosses: 10,
        goldReward: 0, territoryGained, lines: [],
    };
}

function build(): GameSession {
    const s = new GameSession(23);
    s.setRosterStore(new InMemoryRosterStore([]));
    s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    s.setAutoSave(false);
    return s;
}

export function createRivalWorldEventsSuite(): TestSuite {
    const suite = new TestSuite('RivalWorldEvents (季事件總線 PROG-2-10480)');

    suite.test('事件種類歸屬：外交四種、軍事六種，全部有群組', () => {
        const diplomacy = ['alliance', 'war', 'truce', 'marriage'] as const;
        const military = ['attack', 'campaign', 'siege', 'victory', 'defeat', 'occupy'] as const;
        for (const k of diplomacy) assert.equals('diplomacy', WORLD_EVENT_GROUP[k], `${k} 屬外交`);
        for (const k of military) assert.equals('military', WORLD_EVENT_GROUP[k], `${k} 屬軍事`);
    });

    suite.test('enqueue 依輸入順序補 seq 與群組；空輸入回傳同一佇列物件', () => {
        const q0 = createWorldEventQueue();
        assert.equals(1, q0.nextSeq, '初始 seq 從 1 開始');
        assert.isTrue(enqueueWorldEvents(q0, []) === q0, '空輸入不換物件');
        const q1 = enqueueWorldEvents(q0, [input('alliance'), input('campaign')]);
        assert.equals(2, q1.events.length, '兩筆');
        assert.equals(1, q1.events[0].seq, '第一筆 seq=1');
        assert.equals(2, q1.events[1].seq, '第二筆 seq=2');
        assert.equals('diplomacy', q1.events[0].group, '結盟歸外交');
        assert.equals('military', q1.events[1].group, '出征歸軍事');
        assert.equals(3, q1.nextSeq, 'nextSeq 前進');
    });

    suite.test('drain 取出全部並清空；之後 seq 不回頭', () => {
        const q = enqueueWorldEvents(createWorldEventQueue(), [input('war'), input('victory')]);
        const drained = drainWorldEvents(q);
        assert.equals(['war', 'victory'].join(','), drained.events.map((e) => e.kind).join(','), '取出順序');
        assert.equals(0, drained.queue.events.length, '佇列已清空');
        const after = enqueueWorldEvents(drained.queue, [input('defeat')]);
        assert.equals(3, after.events[0].seq, 'seq 接續，不重用');
    });

    suite.test('超過上限丟最舊的，seq 仍連續', () => {
        let q = createWorldEventQueue();
        q = enqueueWorldEvents(q, Array.from({ length: WORLD_EVENT_QUEUE_CAP + 5 }, () => input('attack')));
        assert.equals(WORLD_EVENT_QUEUE_CAP, q.events.length, '長度封頂');
        assert.equals(6, q.events[0].seq, '最舊 5 筆被丟');
        assert.equals(WORLD_EVENT_QUEUE_CAP + 5, q.events[q.events.length - 1].seq, '最新一筆保留');
    });

    suite.test('玩家出征攻城勝、占領：campaign→siege→victory→occupy', () => {
        const events = battleWorldEvents({ season: 4, source: 'player', nationId: 'wei', nationName: '魏', battle: battle(true, true), targetTerritories: 2 });
        assert.equals('campaign,siege,victory,occupy', events.map((e) => e.kind).join(','), '順序');
        assert.isTrue(events.every((e) => e.season === 4), '季序號一致');
        assert.isTrue(events[2].playerWon === true, '勝');
        assert.isTrue(events[3].source === 'player', '占領以我方為主體');
    });

    suite.test('玩家出征敗、目標無領地：不攻城、不占領', () => {
        const events = battleWorldEvents({ season: 4, source: 'player', nationId: 'wei', nationName: '魏', battle: battle(false), targetTerritories: 0 });
        assert.equals('campaign,defeat', events.map((e) => e.kind).join(','), '順序');
        assert.isTrue(events[1].playerWon === false, '敗');
    });

    suite.test('他國來犯：attack 開頭，無攻城；勝負以我方視角', () => {
        const events = battleWorldEvents({ season: 5, source: 'ai', nationId: 'wu', nationName: '吳', battle: battle(true), targetTerritories: 3 });
        assert.equals('attack,victory', events.map((e) => e.kind).join(','), '來犯不攻城');
        assert.isTrue(events.every((e) => e.source === 'ai' || e.kind === 'victory'), '來犯來源為 ai');
    });

    suite.test('玩家路徑（GameSession）：結盟、出征進同一佇列，順序正確，drain 後清空', () => {
        services().initialize();
        sys.localStorage.removeItem('CLIENT_DEVICE_ID');
        const s = build();
        s.startNewGame(31);
        const emitted: WorldEventsQueuedPayload[] = [];
        s.setEventEmitter({ emit: (name, payload) => { if (name === GAME_SESSION_EVENTS.WorldEventsQueued) emitted.push(payload as WorldEventsQueuedPayload); } });
        const id = s.rivals.nations[0].id;
        s.recordRivalDiplomacy('alliance', id, '結盟');
        const result = autoResolveBattle(s.rivals, id, [{ name: '甲', str: 90, int: 60, lea: 90 }], () => 0.5);
        s.recordRivalCampaign([], id, result);
        const drained = s.drainWorldEvents();
        assert.equals('alliance', drained[0].kind, '結盟先進');
        assert.equals('campaign', drained[1].kind, '出征次之');
        assert.isTrue(drained.every((e) => e.source === 'player'), '玩家路徑來源為 player');
        assert.isTrue(drained[drained.length - 1].kind === 'victory' || drained[drained.length - 1].kind === 'occupy' || drained[drained.length - 1].kind === 'defeat', '最後是勝敗或占領');
        assert.equals(0, s.drainWorldEvents().length, '再 drain 為空');
        assert.equals(2, emitted.length, '每次推入都發 WorldEventsQueued');
        assert.equals(drained.length, emitted[0].events.length + emitted[1].events.length, 'emit 總數與 drain 一致');
    });

    suite.test('他國 AI 路徑（季結算）：來犯事件進佇列，每筆 attack 後緊接同國勝負', async () => {
        // 舊來攻路徑只在大地圖關著時運作（開著改走新路，見 GameSession._tickRivals）
        setWorldTableOnForTest(false);
        try {
        services().initialize();
        const s = build();
        s.setRandomSource(() => 0);
        s.startNewGame(31);
        // 測試用世界：所有勢力交戰、兵多糧足，使出征分數過門檻（規則本身不改，只是讓季結算必然來犯）
        const hostile: RivalWorld = {
            nations: s.rivals.nations.map((n) => ({ ...n, atWar: true, relation: -100, allied: false, troops: 50000, resources: { food: 99999, gold: 0, fame: 0, intel: 100 } })),
        };
        await s.setRivals(hostile);
        await s.advanceSeason();
        const drained = s.drainWorldEvents();
        const attacks = drained.filter((e) => e.kind === 'attack');
        assert.isTrue(attacks.length > 0, '交戰勢力應有來犯');
        assert.isTrue(drained.every((e) => e.source === 'ai' || e.kind === 'occupy'), 'AI 路徑來源為 ai（占領除外）');
        for (let i = 0; i < drained.length; i++) {
            if (drained[i].kind !== 'attack') continue;
            assert.equals(drained[i].nationId, drained[i + 1].nationId, '來犯後接同國勝負');
            assert.isTrue(drained[i + 1].kind === 'victory' || drained[i + 1].kind === 'defeat', '來犯後是勝或敗');
        }
        } finally {
            setWorldTableOnForTest(null);
        }
    });

    suite.test('外交控制器：結盟與宣戰成功才回呼 recordDiplomacy；失敗不回呼', async () => {
        const calls: Array<[string, string]> = [];
        const ally = NATION_DEFS.find((d) => d.profile !== 'WARLORD' && d.profile !== 'RAIDER')!;
        const world = createRivalWorld();
        const warm: RivalWorld = { nations: world.nations.map((n) => (n.id === ally.id ? { ...n, relation: 60 } : n)) };
        let current = warm;
        const rival = new RivalDiplomacyController({
            world: () => current,
            setWorld: async (w) => { current = w; },
            squad: () => [],
            gold: () => 0,
            spendGold: () => true,
            grantGold: () => undefined,
            random: () => 0, // 擲中即答應（AllianceTreaty 機率 0.42）
            recordDiplomacy: (kind, nationId) => { calls.push([kind, nationId]); },
        });
        rival.select(NATION_DEFS.indexOf(ally));
        await rival.alliance();
        assert.equals(`alliance:${ally.id}`, calls.map((c) => c.join(':')).join(','), '結盟成功回呼');
        await rival.alliance();
        assert.equals(1, calls.length, '已結盟再按不回呼');
        await rival.war();
        assert.equals(`alliance:${ally.id},war:${ally.id}`, calls.map((c) => c.join(':')).join(','), '宣戰成功回呼');
    });

    return suite;
}
