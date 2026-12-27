/**
 * 天下戰事大地圖演出：事件→分鏡步驟、攻下／失敗／圍城／無戰事、缺資料不演、下一季不重演行軍、玩家打下城、地盤歸屬。
 * 假資料只放在這支測試裡，正式碼不得引用。
 */
import { assert, TestSuite } from '../TestRunner';
import type { LordWorldEvent } from '../../assets/scripts/shared/lords/WorldRules';
import type { WorldWar } from '../../assets/scripts/shared/lords/WorldTruth';
import {
    WarTimeline, asWarSource, buildWarPlan, listRows, mergeWarEvents, ownersBefore, planSteps, sceneSteps, type WarSource,
} from '../../assets/scripts/core/world/WorldWarShow';
import {
    FILL_ALPHA, NO_CITY, TERR_H, TERR_W, computeTerritory, inkPixels, paintTerritory, spreadInk, territoryOwners,
} from '../../assets/scripts/core/world/WorldTerritory';

const names = {
    lordName: (id: string): string | undefined => (({ a: '甲家', b: '乙家', player: '我軍' }) as Record<string, string>)[id],
    cityName: (id: string): string | undefined => (({ c1: '城一', c2: '城二', c3: '城三', c4: '城四', c5: '城五', c6: '城六', c7: '城七' }) as Record<string, string>)[id],
};
const cityIds = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'];

function ev(kind: LordWorldEvent['kind'], city: string, extra: Partial<LordWorldEvent> = {}): LordWorldEvent {
    return { season: 4, kind, lordId: 'a', targetLordId: 'b', cityId: city, warId: `w-${city}`, ...extra };
}
function source(events: LordWorldEvent[], wars: Record<string, Partial<WorldWar>> = {}): WarSource {
    return { peekLordWorldEvents: () => events, peekLordWorldWar: (id) => wars[id] as WorldWar | undefined };
}
const captured = (c: string): LordWorldEvent[] => [ev('warDeclared', c), ev('battle', c), ev('cityCaptured', c), ev('warEnded', c, { outcome: 'captured' })];
const plan = (events: LordWorldEvent[], wars: Record<string, Partial<WorldWar>> = {}) => buildWarPlan(source(events, wars), names, cityIds, 4);
/** origin：事件上帶出兵城 c7（資料端補上後的樣子） */
const phases = (events: LordWorldEvent[], origin = true): string => {
    const p = plan(origin ? events.map((e) => ({ ...e, fromCityId: 'c7' })) : events)!;
    return planSteps(p, false).map((s) => s.phase).join();
};

export function createWorldWarShowSuite(): TestSuite {
    const suite = new TestSuite('WorldWarShow（天下戰事大地圖演出）');

    suite.test('攻下：行軍→交戰→閃亮→墨水→蓋章', () => {
        assert.equals('camera,march,clash,flash,ink,stamp', phases(captured('c1')));
    });

    suite.test('沒攻下：蓋失敗、殘兵退回', () => {
        const events = [ev('warDeclared', 'c1'), ev('battle', 'c1'), ev('warEnded', 'c1', { outcome: 'repelled' })];
        assert.equals('failed', plan(events)!.main!.result);
        assert.equals('camera,march,clash,stamp,retreat', phases(events));
    });

    suite.test('沒打完＝圍城；下一季接著演、不重演行軍', () => {
        assert.equals('camera,march,clash,siege', phases([ev('warDeclared', 'c1'), ev('stalemate', 'c1')]));
        assert.equals('camera,clash,siege', phases([ev('battle', 'c1')]));
        assert.equals('camera,clash,flash,ink,stamp', phases([ev('battle', 'c1'), ev('cityCaptured', 'c1')]));
    });

    suite.test('只宣戰沒交手：只行軍，不演煙霧與勝敗', () => {
        assert.equals('camera,march,arrive', phases([ev('warDeclared', 'c1')]));
    });

    suite.test('出兵城只認資料上的 fromCityId：沒有就不猜、不演行軍與退兵', () => {
        const events = [ev('warDeclared', 'c1'), ev('battle', 'c1'), ev('warEnded', 'c1', { outcome: 'repelled' })];
        assert.equals('camera,clash,stamp', phases(events, false));
        assert.isTrue(plan(events)!.main!.fromCityId === null);
        const war = { 'w-c1': { fromCityId: 'c3', officerIds: [], rounds: [] } as Partial<WorldWar> };
        assert.equals('c3', plan(events, war)!.main!.fromCityId);
    });

    suite.test('快轉多季：先前各季只算進總結、顏色不倒推，只演最近一季', () => {
        const s2 = captured('c3').map((e) => ({ ...e, season: 2 }));
        const s3 = captured('c2').map((e) => ({ ...e, season: 3 }));
        const s4 = captured('c1');
        const held = mergeWarEvents(mergeWarEvents([], s2, 2), s3, 3);
        const p = plan(mergeWarEvents(held, s4, 4))!;
        assert.equals('c1', p.main!.cityId);
        assert.equals(0, p.others.length);
        assert.equals(3, p.summary!.captured);
        assert.equals('a', ownersBefore({ c1: 'a', c2: 'a', c3: 'a' }, p).c2);
        assert.equals('summary,camera,clash,flash,ink,stamp', planSteps(p, false).map((s) => s.phase).join());
        assert.isTrue(plan(s4)!.summary === null);
        assert.equals(s4.length, mergeWarEvents(s4, s4, 4).length);
        assert.equals(0, mergeWarEvents(s4, [], 1).length);
    });

    suite.test('地盤常駐：有天下歸屬照它，沒有照開局城主表再疊真的易主；底色約三到四成', () => {
        assert.equals('a', territoryOwners({ c1: 'a' }, { c1: 'b' }, { c1: 'b' }).c1);
        const off = territoryOwners(null, { c1: 'b', c2: 'b' }, { c2: 'a' });
        assert.equals('b,a', `${off.c1},${off.c2}`);
        assert.isTrue(FILL_ALPHA >= 0.3 * 255 && FILL_ALPHA <= 0.4 * 255);
    });

    suite.test('無戰事／開關關著／沒有接口：不演', () => {
        assert.isTrue(plan([]) === null);
        assert.isTrue(plan([{ season: 4, kind: 'lordFell', lordId: 'a' }]) === null);
        assert.isTrue(plan([ev('warEnded', 'c1', { outcome: 'peace' })]) === null);
        assert.isTrue(asWarSource({}) === null);
        assert.isTrue(buildWarPlan(null, names, cityIds, 4) === null);
    });

    suite.test('缺資料（城名、勢力名、回合、守方）那一場不演', () => {
        assert.isTrue(plan(captured('cx')) === null);
        assert.isTrue(plan([ev('battle', 'c1', { lordId: 'zz' })]) === null);
        assert.isTrue(plan([ev('battle', 'c1', { season: NaN })]) === null);
        assert.isTrue(plan([ev('battle', 'c1', { targetLordId: undefined })]) === null);
    });

    suite.test('玩家有關優先；清單最多 4 條＋另有 N 場；演過不重演', () => {
        const events = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].reduce<LordWorldEvent[]>((all, c) => all.concat(captured(c)), [])
            .concat([ev('battle', 'c7', { lordId: 'player' })]);
        const p = plan(events)!;
        assert.equals('c7', p.main!.cityId);
        const rows = listRows(p.others, false);
        assert.equals(4, rows.rows.length);
        assert.equals(2, rows.hidden);
        assert.equals(0, listRows(p.others, true).hidden);
        const seen = new Set([p.main!, ...p.others].map((s) => s.key));
        assert.isTrue(buildWarPlan(source(events), names, cityIds, 4, seen) === null);
    });

    suite.test('玩家打下的城：只換色換旗換名', () => {
        const war: Partial<WorldWar> = { warId: 'p3-c2', attackerId: 'player', defenderId: 'b', cityId: 'c2', officerIds: [], rounds: [], startSeason: 3, endSeason: 3, outcome: 'captured' };
        const p = plan([], { 'p3-c2': war })!;
        assert.equals(1, p.captures.length);
        assert.isTrue(p.main === null);
        assert.equals('camera,flash,ink,settle', planSteps(p, false).map((s) => s.phase).join());
    });

    suite.test('演出前城主往回推', () => {
        const p = plan(captured('c1'))!;
        const before = ownersBefore({ c1: 'a', c2: 'a', c3: 'a' }, p);
        assert.equals('b', before.c1);
    });

    suite.test('減少動態沒有步驟；點一下加速、再點跳過、最後關閉', () => {
        const p = plan(captured('c1').map((e) => ({ ...e, fromCityId: 'c7' })))!;
        assert.equals(0, planSteps(p, true).length);
        const t = new WarTimeline(sceneSteps(p.main!));
        t.update(0.5);
        assert.equals('march', t.step!.phase);
        assert.equals('faster', t.tap());
        t.update(0.5);
        assert.equals('clash', t.step!.phase);
        assert.equals('skip', t.tap());
        assert.isTrue(t.done);
        assert.equals('close', t.tap());
    });

    suite.test('地盤：最近城歸屬、海面剪掉、同勢力不畫內框、墨水漫完換色', () => {
        const land = new Uint8Array(TERR_W * TERR_H).fill(1);
        for (let y = 0; y < TERR_H; y++) for (let x = 600; x < TERR_W; x++) land[y * TERR_W + x] = 0;
        const cells = computeTerritory({ cities: [{ x: 0.55, y: 0.5 }, { x: 0.8, y: 0.5 }], land });
        const at = (x: number, y: number): number => y * TERR_W + x;
        assert.equals(0, cells[at(352, 240)]);
        assert.equals(1, cells[at(512, 240)]);
        assert.equals(NO_CITY, cells[at(620, 240)]);
        const red = { r: 200, g: 0, b: 0 };
        const out = new Uint8Array(TERR_W * TERR_H * 4);
        paintTerritory(cells, [red, red], out);
        let strong = 0;
        for (let x = 300; x < 560; x++) if (out[at(x, 240) * 4 + 3] !== FILL_ALPHA) strong++;
        assert.equals(0, strong);
        assert.equals(0, out[at(620, 240) * 4 + 3]);
        const blue = { r: 0, g: 0, b: 200 };
        const ink = inkPixels(cells, 1, { x: 0.55, y: 0.5 });
        spreadInk(out, ink, blue, 1);
        assert.equals(200, out[at(512, 240) * 4 + 2]);
        assert.equals(200, out[at(352, 240) * 4]);
    });

    return suite;
}
