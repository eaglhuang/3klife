/** 季末演出「和你有關」（排序、收攏摘要、易主不漏城）。 */
import { assert, TestSuite } from '../TestRunner';
import { buildParade, PARADE_TEXTS, type ParadeInput } from '../../assets/scripts/core/world/SeasonParade';
import { aboutYouOf, summarizeKinds, type AboutYouContext } from '../../assets/scripts/core/world/ParadeAboutYou';
import { createCaptureTracker } from '../../assets/scripts/core/world/SeasonShowCityCapture';
import type { GradedEvent } from '../../assets/scripts/core/world/SeasonShowTypes';

function ev(id: string, kind: string, cityId: string, actors: string[], grade: GradedEvent['grade'] = 'B', mag = 1): GradedEvent {
    return { event: { id, kind, cityId, actorIds: actors, magnitude: mag }, grade, ruleId: 't' };
}
const CTX: AboutYouContext = { playerLordId: 'player', playerCityIds: ['p1'], allyIds: ['wu'], rivalIds: ['wei'] };
function input(events: GradedEvent[], about: AboutYouContext | null = CTX): ParadeInput {
    return {
        events,
        pos: () => ({ x: 0, y: 0 }),
        cityOwner: new Map([['p1', 'player'], ['c1', 'shu'], ['c2', 'shu'], ['c3', 'shu'], ['c4', 'shu']]),
        cityName: (id) => id,
        lordName: (l) => l,
        text: (k) => PARADE_TEXTS[k] ?? k,
        ...(about ? { aboutYou: about } : {}),
    };
}
const stepIds = (p: ReturnType<typeof buildParade>): string[] => p.steps.reduce<number[]>((a, s) => a.concat(s), []).map((i) => p.items[i].eventId);

export function createParadeAboutYouSuite(): TestSuite {
    const suite = new TestSuite('ParadeAboutYou');

    suite.test('判定：玩家城、玩家勢力、盟友、宿敵、無關', () => {
        assert.equals('you', aboutYouOf(ev('1', 'war', 'p1', ['shu']).event, CTX));
        assert.equals('you', aboutYouOf(ev('2', 'war', 'c1', ['player']).event, CTX));
        assert.equals('ally', aboutYouOf(ev('3', 'war', 'c1', ['wu', 'shu']).event, CTX));
        assert.equals('rival', aboutYouOf(ev('4', 'war', 'c1', ['shu', 'wei']).event, CTX));
        assert.equals('ally', aboutYouOf(ev('5', 'war', 'x', ['shu']).event, CTX, () => 'wu'));
        assert.equals(null, aboutYouOf(ev('6', 'war', 'c1', ['shu']).event, CTX));
    });

    suite.test('沒給 aboutYou：結果和以前完全相同（無 collapsed／summary）', () => {
        const evs = [ev('1', 'war', 'c1', ['shu']), ev('2', 'alliance', 'c2', ['wu', 'wei'])];
        const a = buildParade(input(evs, null), {});
        assert.equals(undefined, a.collapsed);
        assert.equals(undefined, a.summary);
        assert.equals(2, a.steps.length);
    });

    suite.test('相關事件逐一演（你>盟友／宿敵），其餘收一行摘要，清單仍列全部', () => {
        const evs = [
            ev('a', 'war', 'c1', ['shu']), ev('b', 'gift', 'c2', ['shu', 'x']), ev('c', 'gift', 'c3', ['x', 'shu']),
            ev('d', 'alliance', 'c4', ['y', 'z']), ev('e', 'war', 'c1', ['wu']), ev('f', 'war', 'p1', ['shu']),
            ev('g', 'war', 'c2', ['wei']),
        ];
        const p = buildParade(input(evs), {});
        assert.equals(7, p.items.length);
        const shown = stepIds(p);
        assert.equals('f', shown[0]);
        assert.equals(['e', 'f', 'g'].join(), shown.slice().sort().join());
        assert.equals(4, (p.collapsed ?? []).length);
        assert.equals('其餘諸侯：交戰 1、結盟 1、送禮 2', p.summary);
        assert.equals(7, p.groups.reduce((n, g) => n + g.indexes.length, 0));
    });

    suite.test('都和玩家無關：保留最重要的 3 筆，其餘收攏，不變空演出；排序可重現', () => {
        const evs = [ev('a', 'war', 'c1', ['shu'], 'C'), ev('b', 'war', 'c1', ['x'], 'A', 5), ev('c', 'war', 'c2', ['y'], 'A', 2),
            ev('d', 'gift', 'c3', ['z'], 'B'), ev('e', 'trade', 'c4', ['q'], 'B')];
        const p = buildParade(input(evs), {});
        assert.equals(3, stepIds(p).length);
        assert.isTrue(stepIds(p).indexOf('b') >= 0 && stepIds(p).indexOf('c') >= 0);
        assert.equals(2, (p.collapsed ?? []).length);
        const again = buildParade(input(evs.slice().reverse()), {});
        assert.equals(stepIds(p).join(), stepIds(again).join());
    });

    suite.test('被收攏的易主事件：每筆都在 steps 或 collapsed，補派後每城都更新', () => {
        const evs = [
            ev('k1', 'city_captured', 'c1', ['shu', 'x']), ev('k2', 'defection', 'c2', ['shu', 'y']),
            ev('k3', 'city_captured', 'c3', ['wu', 'x']), ev('k4', 'city_captured', 'p1', ['x', 'player']),
            ev('k5', 'city_captured', 'c4', ['z', 'shu']), ev('k6', 'war', 'c1', ['wei']),
        ];
        const p = buildParade(input(evs), {});
        const covered = new Set<string>(stepIds(p).concat((p.collapsed ?? []).map((i) => p.items[i].eventId)));
        for (const g of evs) assert.isTrue(covered.has(g.event.id), `漏掉 ${g.event.id}`);
        assert.isTrue((p.collapsed ?? []).length > 0);
        // 模擬演出層：播到的步驟 take，清單出現時補收攏的，最後 takeRest 應為空
        const tracker = createCaptureTracker(new Map(evs.map((g) => [g.event.id, g])));
        const cities = new Set<string>();
        for (const i of p.steps.reduce<number[]>((a, s) => a.concat(s), [])) { const c = tracker.take(p.items[i].eventId); if (c) cities.add(c.cityId); }
        for (const i of p.collapsed ?? []) { const c = tracker.take(p.items[i].eventId); if (c) cities.add(c.cityId); }
        assert.equals(0, tracker.takeRest().length);
        assert.equals(['c1', 'c2', 'c3', 'c4', 'p1'].join(), Array.from(cities).sort().join());
    });

    suite.test('摘要：固定順序與計數；沒有事件為空字串', () => {
        const t = (k: string): string => PARADE_TEXTS[k] ?? k;
        assert.equals('其餘諸侯：交戰 2、送禮 1', summarizeKinds(['gift', 'war', 'city_captured'], t));
        assert.equals('', summarizeKinds([], t));
    });

    return suite;
}
