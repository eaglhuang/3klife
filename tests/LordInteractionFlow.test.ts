/**
 * LordInteractionFlow.test.ts — 季報接線：只排玩家事件、選項套用玩家資源、台詞依諸侯與種類取句、
 * 選完後依序進下一件並收起面板。
 */
import { assert, TestSuite } from './TestRunner';
import { playerDeltaOf, type InteractionView, type LordProfile } from '../assets/scripts/ui/core/LordInteractionController';
import {
    LordInteractionFlow,
    lordLineIdOf,
    toLordInteractionEvent,
    type LordInteractionViewPort,
} from '../assets/scripts/ui/core/LordInteractionFlow';
import type { SeasonWorldReport, WorldStageEvent } from '../assets/scripts/core/systems/WorldStageTypes';
import type { RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { applyNationDeltaToWorld, applyPlayerDeltaTo } from '../assets/scripts/ui/core/LordInteractionResources';

const wei: LordProfile = {
    factionId: 'wei',
    surname: '曹',
    displayName: '曹操',
    factionColor: '#1565c0',
    traits: { aggression: 20, cunning: 80, honor: 20 },
};

/** 季報事件（引擎型別的最小假資料；欄位不全處用 unknown 轉型，只測接線）。 */
const tradeEvent = (): WorldStageEvent => ({
    id: 'ws-1-0-trade',
    season: 1,
    kind: 'trade',
    nationId: 'wei',
    targetNationId: 'player',
    headlineKey: 'worldStage.fixture.trade.headline',
    involvesPlayer: true,
    effects: [{ factionId: 'player', stat: 'food', delta: -50 }],
    playerChoices: [
        {
            id: 'buy',
            labelKey: 'worldStage.choice.buy',
            effects: [
                { factionId: 'player', stat: 'gold', delta: -300 },
                { factionId: 'wei', stat: 'relation', delta: 10 },
            ],
        },
        { id: 'decline', labelKey: 'worldStage.choice.decline', effects: [] },
    ],
} as unknown as WorldStageEvent);

const npcEvent = (): WorldStageEvent => ({
    id: 'ws-1-1-npc',
    season: 1,
    kind: 'domestic',
    nationId: 'shu',
    headlineKey: 'worldStage.fixture.npc.headline',
    involvesPlayer: false,
    effects: [],
} as unknown as WorldStageEvent);

const giftEvent = (): WorldStageEvent => ({
    id: 'ws-1-2-gift',
    season: 1,
    kind: 'gift',
    nationId: 'shu',
    targetNationId: 'player',
    headlineKey: 'worldStage.fixture.gift.headline',
    involvesPlayer: true,
    effects: [],
    playerChoices: [{ id: 'accept', labelKey: 'worldStage.choice.accept', effects: [] }],
} as unknown as WorldStageEvent);

function harness(fail: { effect?: boolean; play?: boolean } = {}) {
    const views: InteractionView[] = [];
    const reactions: (string | null)[] = [];
    const floats: number[] = [];
    let hidden = 0;
    const chosen: string[] = [];
    const deltas: Record<string, number>[] = [];
    const nationCalls: { factionId: string; stat: string; delta: number }[] = [];
    const scheduled: (() => void)[] = [];
    let onChoose: ((id: string) => void) | null = null;
    const port: LordInteractionViewPort = {
        show: (view, handler) => { views.push(view); onChoose = handler; },
        showReaction: (text) => { reactions.push(text); if (fail.play) throw new Error('play'); },
        showFloatLines: (lines) => { floats.push(lines.length); },
        hide: () => { hidden++; },
    };
    const flow = new LordInteractionFlow({
        table: { player: { gold: 1000, food: 500 } },
        nameOf: (id) => (id === 'wei' ? '曹操' : id),
        profileOf: () => wei,
        t: (key) => key,
        pickLine: (lordId, kind, phase) => `${lordId}:${kind}:${phase}`,
        applyPlayerDelta: (delta) => { deltas.push(delta); if (fail.effect) throw new Error('effect'); },
        applyNationDelta: (factionId, stat, delta) => { nationCalls.push({ factionId, stat, delta }); },
        view: port,
        schedule: (fn) => { scheduled.push(fn); },
        onChosen: (id) => { chosen.push(id); },
    });
    const runScheduled = (): void => {
        const fn = scheduled.shift();
        if (fn) fn();
    };
    return {
        flow, chosen, views, reactions, floats, deltas, nationCalls, scheduled, runScheduled,
        hiddenCount: () => hidden,
        choose: (id: string) => { if (onChoose) onChoose(id); },
    };
}

export function createLordInteractionFlowSuite(): TestSuite {
    const suite = new TestSuite('LordInteractionFlow (季報接線)');

    suite.test('playerDeltaOf：只取玩家效果並依 stat 加總，非玩家與零差額略過', () => {
        const delta = playerDeltaOf([
            { factionId: 'player', stat: 'gold', delta: -300 },
            { factionId: 'player', stat: 'gold', delta: -20 },
            { factionId: 'wei', stat: 'relation', delta: 10 },
            { factionId: 'player', stat: 'food', delta: 0 },
        ]);
        assert.equals(-320, delta.gold);
        assert.isFalse('food' in delta);
        assert.isFalse('relation' in delta);
    });

    suite.test('季報轉互動事件：nationId 對應發動方，選項與事件效果保留', () => {
        const ev = toLordInteractionEvent(tradeEvent());
        assert.equals('wei', ev.actorFactionId);
        assert.equals('player', ev.targetFactionId);
        assert.equals(1, ev.effects?.length ?? 0);
        assert.equals(2, ev.playerChoices?.length ?? 0);
        assert.equals(-300, ev.playerChoices?.[0].effects[0].delta);
    });

    suite.test('諸侯 id 對應：NATION id 轉台詞檔的人名；南蠻原樣（台詞退 generic）', () => {
        assert.equals('cao_cao', lordLineIdOf('wei'));
        assert.equals('liu_bei', lordLineIdOf('shu'));
        assert.equals('nanman', lordLineIdOf('nanman'));
    });

    suite.test('季報排隊：只收玩家事件，立刻顯示第一件，開場台詞取自諸侯與種類', () => {
        const h = harness();
        const report: SeasonWorldReport = { season: 1, events: [npcEvent(), tradeEvent(), giftEvent()] };
        assert.equals(2, h.flow.onSeasonReport(report));
        assert.equals(1, h.views.length);
        assert.equals('cao_cao:trade:opening', h.views[0].opening);
        assert.equals(2, h.views[0].options.length);
    });

    suite.test('沒有玩家事件的季報：不排、不顯示', () => {
        const h = harness();
        assert.equals(0, h.flow.onSeasonReport({ season: 1, events: [npcEvent()] }));
        assert.equals(0, h.views.length);
        assert.isFalse(h.flow.isActive);
    });

    suite.test('選項套用：玩家資源差額含事件效果與選項效果；台詞依好壞選項取句', () => {
        const h = harness();
        h.flow.onSeasonReport({ season: 1, events: [tradeEvent()] });
        h.choose('buy');
        assert.equals(-300, h.deltas[0].gold);
        assert.equals(-50, h.deltas[0].food);
        // buy：金錢 −300（負）、關係 +10（正）→ 加總 0 為好選項
        assert.equals('cao_cao:trade:accept', h.reactions[0] ?? '');
        // 飄字：事件的糧草 −50、所選的金錢 −300、與曹操關係 +10
        assert.equals(3, h.floats[0]);
    });

    suite.test('流程前進：選完排定下一件；全部處理完後收起面板', () => {
        const h = harness();
        h.flow.onSeasonReport({ season: 1, events: [tradeEvent(), giftEvent()] });
        h.choose('decline');
        assert.equals(1, h.scheduled.length);
        h.runScheduled();
        assert.equals(2, h.views.length);
        assert.equals(0, h.hiddenCount());
        h.choose('accept');
        h.runScheduled();
        assert.isFalse(h.flow.isActive);
        assert.equals(1, h.hiddenCount());
        assert.equals(2, h.deltas.length);
    });

    suite.test('停留期間連按不算數：下一件沒看到不能先被回掉', () => {
        const h = harness();
        h.flow.onSeasonReport({ season: 1, events: [tradeEvent(), tradeEvent()] });
        h.choose('decline');
        h.choose('buy');
        assert.equals(1, h.deltas.length);
        assert.equals(1, h.flow.remaining);
        h.runScheduled();
        h.choose('decline');
        assert.equals(2, h.deltas.length);
    });

    for (const [name, fail] of [['效果', { effect: true }], ['播放', { play: true }]] as const) {
        suite.test(`${name}丟例外：記警告、效果不重套，仍走到下一件`, () => {
            const h = harness(fail);
            h.flow.onSeasonReport({ season: 1, events: [tradeEvent(), giftEvent()] });
            const warn = console.warn;
            let warned = 0;
            console.warn = () => { warned++; };
            try {
                h.choose('buy');
            } finally {
                console.warn = warn;
            }
            h.runScheduled();
            assert.equals(1, warned);
            assert.equals(1, h.deltas.length);
            assert.equals(1, h.nationCalls.length);
            assert.equals('ws-1-0-trade', h.chosen.join());
            assert.equals(1, h.floats.length);
            assert.equals(2, h.views.length);
        });
    }

    suite.test('每選一件回報一次該事件 id；選錯的選項 id 不回報', () => {
        const h = harness();
        h.flow.onSeasonReport({ season: 1, events: [tradeEvent(), giftEvent()] });
        h.choose('no-such');
        h.choose('decline');
        h.runScheduled();
        h.choose('accept');
        assert.equals('ws-1-0-trade,ws-1-2-gift', h.chosen.join());
    });

    suite.test('進行中再收到季報：只加入佇列，不另外開一個面板', () => {
        const h = harness();
        h.flow.onSeasonReport({ season: 1, events: [tradeEvent()] });
        assert.equals(1, h.flow.onSeasonReport({ season: 2, events: [giftEvent()] }));
        assert.equals(1, h.views.length);
        h.choose('decline');
        h.runScheduled();
        assert.equals(2, h.views.length);
    });

    suite.test('選項寫回諸侯：buy 的關係 +10 交給 applyNationDelta；玩家效果不進諸侯寫回', () => {
        const h = harness();
        h.flow.onSeasonReport({ season: 1, events: [tradeEvent()] });
        h.choose('buy');
        assert.isTrue(h.nationCalls.some((c) => c.factionId === 'wei' && c.stat === 'relation' && c.delta === 10));
        assert.isFalse(h.nationCalls.some((c) => c.factionId === 'player'));
    });

    suite.test('玩家資源套用：金錢不足時只扣到 0；糧草增減；其他 stat 不動', () => {
        const calls: string[] = [];
        let gold = 200;
        applyPlayerDeltaTo({ gold: -300, food: -50, wood: 9 }, {
            goldOwned: () => gold,
            grantGold: (n) => { calls.push(`grant${n}`); },
            spendGold: (n) => { calls.push(`spend${n}`); gold -= n; return true; },
            adjustFood: (d) => { calls.push(`food${d}`); },
        });
        assert.equals('spend200', calls[0]);
        assert.equals('food-50', calls[1]);
        assert.equals(2, calls.length);
        applyPlayerDeltaTo({ gold: 500 }, {
            goldOwned: () => 0,
            grantGold: (n) => { calls.push(`grant${n}`); },
            spendGold: () => true,
            adjustFood: () => { calls.push('food'); },
        });
        assert.equals('grant500', calls[2]);
        assert.equals(3, calls.length);
    });

    suite.test('諸侯邦交寫回：只改 relation、夾在 −100～100、不改原物件；找不到勢力時原樣回傳', () => {
        const world = { nations: [{ id: 'wei', relation: 95 }, { id: 'shu', relation: -20 }] } as unknown as RivalWorld;
        const next = applyNationDeltaToWorld(world, 'wei', 'relation', 10);
        const nextNations = next.nations as unknown as { id: string; relation: number }[];
        assert.equals(100, nextNations[0].relation);
        assert.equals(-20, nextNations[1].relation);
        assert.equals(95, (world.nations as unknown as { relation: number }[])[0].relation);
        assert.equals(world, applyNationDeltaToWorld(world, 'nobody', 'relation', 10));
        assert.equals(world, applyNationDeltaToWorld(world, 'wei', 'gold', 10));
    });

    return suite;
}
