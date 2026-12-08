// @spec-source → 同僚／對手閒聊（PROG-2-11283）；大廳相鄰武將開口（PROG-2-11304）
/**
 * LobbyPairTalkPlanner.test.ts — 大廳兩位武將相鄰時互相說一句的純邏輯
 *
 * 測：相鄰距離判定、同一對冷卻、全場間隔、兩人都要有對話資料才觸發、talk 失敗不記冷卻、設定檔解析。
 * Unity 對照：對 NPC 閒聊排程器的觸發條件與冷卻做單元測試。
 */
import { DEFAULT_HALL_PAIR_TALK, HallPairTalkConfig, HallPairTalkPlanner, PairTalkPlan, PairTalkSpot, parseHallPairTalkConfig } from '../assets/scripts/shared/lobby/pairTalkPlanner';
import { TestSuite, assert } from './TestRunner';

const CFG: HallPairTalkConfig = {
    checkSec: 1,
    chancePerCheck: 1,
    nearDistance: 150,
    pairCooldownSec: 100,
    globalGapSec: 10,
    replyDelaySec: 2,
};

function makePlanner(opts: { cfg?: Partial<HallPairTalkConfig>; hasPair?: (a: string, b: string) => boolean; talkOk?: boolean; rolls?: number[] } = {}) {
    const talked: PairTalkPlan[] = [];
    const rolls = opts.rolls ?? [];
    let i = 0;
    const planner = new HallPairTalkPlanner({ ...CFG, ...opts.cfg }, {
        // 沒指定骰子序列時一律回 0（機率永遠過、選第一個）
        random: () => (i < rolls.length ? rolls[i++] : 0),
        hasPair: opts.hasPair ?? (() => true),
        talk: (plan) => {
            talked.push(plan);
            return opts.talkOk ?? true;
        },
    });
    return { planner, talked };
}

const NEAR: PairTalkSpot[] = [
    { id: 'a', x: 100, y: 100 },
    { id: 'b', x: 200, y: 100 }, // 距離 100，在 150 之內
];
const FAR: PairTalkSpot[] = [
    { id: 'a', x: 100, y: 100 },
    { id: 'b', x: 400, y: 100 }, // 距離 300，超出
];

export function createLobbyPairTalkPlannerSuite(): TestSuite {
    const suite = new TestSuite('LobbyPairTalkPlanner (大廳相鄰武將互相開口 PROG-2-11304)');

    suite.test('距離判定：腳底距離在 nearDistance 內才相鄰；超出不說', () => {
        const near = makePlanner();
        assert.isTrue(near.planner.tick(1, NEAR) !== null);

        const far = makePlanner();
        assert.isTrue(far.planner.tick(1, FAR) === null);
        assert.equals(0, far.talked.length);
    });

    suite.test('距離判定：剛好等於 nearDistance 也算相鄰', () => {
        const edge: PairTalkSpot[] = [
            { id: 'a', x: 0, y: 0 },
            { id: 'b', x: 150, y: 0 },
        ];
        const { planner } = makePlanner();
        assert.isTrue(planner.tick(1, edge) !== null);
    });

    suite.test('未到檢查時間不找；checkSec 到了才找', () => {
        const { planner, talked } = makePlanner({ cfg: { checkSec: 4 } });
        assert.isTrue(planner.tick(1, NEAR) === null);
        assert.isTrue(planner.tick(1, NEAR) === null);
        assert.isTrue(planner.tick(1, NEAR) === null);
        assert.isTrue(planner.tick(1, NEAR) !== null);
        assert.equals(1, talked.length);
    });

    suite.test('兩人都要有對話資料才觸發；只有一人或沒有資料都不說', () => {
        const none = makePlanner({ hasPair: () => false });
        assert.isTrue(none.planner.tick(1, NEAR) === null);
        assert.equals(0, none.talked.length);

        const onlyOther = makePlanner({ hasPair: (x, y) => x === 'a' && y === 'c' });
        assert.isTrue(onlyOther.planner.tick(1, NEAR) === null);
        assert.equals(0, onlyOther.talked.length);
    });

    suite.test('同一對冷卻：說過後 pairCooldownSec 內不再說同一對，過了才可以', () => {
        const { planner, talked } = makePlanner({ cfg: { pairCooldownSec: 20, globalGapSec: 0 } });
        assert.isTrue(planner.tick(1, NEAR) !== null);
        for (let i = 0; i < 19; i++) planner.tick(1, NEAR);
        assert.equals(1, talked.length);
        assert.isTrue(planner.tick(1, NEAR) !== null);
        assert.equals(2, talked.length);
    });

    suite.test('全場間隔：任一對說過後 globalGapSec 內，誰都不說', () => {
        const trio: PairTalkSpot[] = [
            { id: 'a', x: 0, y: 0 },
            { id: 'b', x: 50, y: 0 },
            { id: 'c', x: 60, y: 0 },
        ];
        const { planner, talked } = makePlanner({ cfg: { globalGapSec: 5, pairCooldownSec: 0 } });
        assert.isTrue(planner.tick(1, trio) !== null);
        for (let i = 0; i < 4; i++) assert.isTrue(planner.tick(1, trio) === null);
        assert.equals(1, talked.length);
        assert.isTrue(planner.tick(1, trio) !== null);
        assert.equals(2, talked.length);
    });

    suite.test('機率未過（擲骰 ≥ chancePerCheck）就不說，也不記冷卻', () => {
        const { planner, talked } = makePlanner({ cfg: { chancePerCheck: 0.5 }, rolls: [0.9, 0, 0] });
        assert.isTrue(planner.tick(1, NEAR) === null);
        assert.equals(0, talked.length);
        // 下一次檢查骰子過了，應該能說（冷卻沒有因為沒說成而被記下）
        assert.isTrue(planner.tick(1, NEAR) !== null);
    });

    suite.test('talk 回 false（頭像沒就緒）不記冷卻，下一次相鄰時還能說', () => {
        let ok = false;
        const planner = new HallPairTalkPlanner({ ...CFG, globalGapSec: 0 }, {
            random: () => 0,
            hasPair: () => true,
            talk: () => ok,
        });
        assert.isTrue(planner.tick(1, NEAR) === null);
        ok = true;
        assert.isTrue(planner.tick(1, NEAR) !== null);
    });

    suite.test('甲乙順序會隨機對調，但兩人一定都在計畫裡', () => {
        const swapped = makePlanner({ rolls: [0, 0, 0.1] }); // 第三次擲 <0.5 → 甲乙對調
        const plan = swapped.planner.tick(1, NEAR);
        assert.isTrue(plan !== null);
        if (!plan) return;
        assert.equals('b', plan.first);
        assert.equals('a', plan.second);
    });

    suite.test('設定檔解析：缺欄位用預設值；機率超出 0~1 與負秒數都退回預設', () => {
        const d = parseHallPairTalkConfig(undefined);
        assert.equals(DEFAULT_HALL_PAIR_TALK.checkSec, d.checkSec);
        assert.equals(DEFAULT_HALL_PAIR_TALK.chancePerCheck, d.chancePerCheck);

        const p = parseHallPairTalkConfig({ chancePerCheck: 7, pairCooldownSec: -1, nearDistance: 90 });
        assert.equals(DEFAULT_HALL_PAIR_TALK.chancePerCheck, p.chancePerCheck);
        assert.equals(DEFAULT_HALL_PAIR_TALK.pairCooldownSec, p.pairCooldownSec);
        assert.equals(90, p.nearDistance);
    });

    return suite;
}
