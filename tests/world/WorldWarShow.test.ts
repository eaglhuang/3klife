/**
 * 天下戰事大地圖演出：事件→分鏡步驟、攻下／失敗／圍城／無戰事、缺資料不演、下一季不重演行軍、玩家打下城、地盤歸屬。
 * 假資料只放在這支測試裡，正式碼不得引用。
 */
import { assert, TestSuite } from '../TestRunner';
import { createRivalWorld } from '../../assets/scripts/core/systems/RivalNations';
import { backfillWorldCities, defendForPlayer } from '../../assets/scripts/core/world/WorldLordSeason';
import type { LordWorldEvent } from '../../assets/scripts/shared/lords/WorldRules';
import type { WorldWar } from '../../assets/scripts/shared/lords/WorldTruth';
import {
    WarTimeline, asWarSource, buildWarPlan, listRows, mergeWarEvents, ownersBefore, planSteps, sceneSteps, type WarSource,
} from '../../assets/scripts/core/world/WorldWarShow';
import {
    FILL_ALPHA, GOLD, NO_CITY, TERR_H, TERR_W, computeTerritory, freshCaptures, goldCities, inkPixels, paintTerritory, spreadInk,
} from '../../assets/scripts/core/world/WorldTerritory';
import hallEvents from '../../assets/resources/data/hall-map/hall-map-events.json';

const MAP_COLORS = (hallEvents as unknown as { worldMapColors: Record<string, string> }).worldMapColors;

/** 色相（度）、CIELAB 明度與彩度 */
function tone(hex: string): { h: number; L: number; C: number } {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    const sector = !d ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const [lr, lg, lb] = [r, g, b].map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * lr + 0.3576 * lg + 0.1805 * lb) / 0.95047), y = f(0.2126 * lr + 0.7152 * lg + 0.0722 * lb);
    const z = f((0.0193 * lr + 0.1192 * lg + 0.9505 * lb) / 1.08883);
    return { h: (sector * 60 + 360) % 360, L: 116 * y - 16, C: Math.hypot(500 * (x - y), 200 * (y - z)) };
}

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
        const dated = events.map((e) => (e.kind === 'warDeclared' ? { ...e, fromCityId: 'c3' } : e));
        assert.equals('c3', plan(dated)!.main!.fromCityId);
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

    suite.test('玩家守城戰果在同一佇列：和換季戰事一起挑，玩家有關的當主場；出兵城只認事件', () => {
        const world = createRivalWorld();
        const cities = backfillWorldCities('jing', world.nations);
        const war: WorldWar = { warId: 'd1', attackerId: 'liubiao', defenderId: 'player', cityId: 'wan', startSeason: 1, attackerTroops: 500, officerIds: [], allies: [], rounds: [] };
        const saved = { worldCities: cities, worldWars: [war] };
        const source = (events: LordWorldEvent[]): WarSource => ({ peekLordWorldEvents: () => events, peekLordWorldWar: () => undefined });
        const names = { lordName: (id: string) => id, cityName: (id: string) => id };
        const other: LordWorldEvent[] = [
            { season: 2, kind: 'warDeclared', lordId: 'wei', targetLordId: 'shu', cityId: 'xiapi', warId: 'o1', fromCityId: 'chenliu' },
            { season: 2, kind: 'cityCaptured', lordId: 'wei', targetLordId: 'shu', cityId: 'xiapi', warId: 'o1' },
        ];
        for (const [won, result] of [[true, 'failed'], [false, 'captured']] as const) {
            const out = defendForPlayer(world, saved, 'jing', 2, 'd1', won, 100, 50);
            const p = buildWarPlan(source([...other, ...out.events]), names, [], 2)!;
            assert.equals(`wan|player|${result}`, `${p.main!.cityId}|${p.main!.defenderId}|${p.main!.result}`);
            assert.equals(null, p.main!.fromCityId);
            assert.equals('chenliu', p.others[0].fromCityId);
        }
    });

    suite.test('地盤底色約三到四成', () => {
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

    // 任兩勢力都要分得開，所以不管開局或易主後誰跟誰相鄰都成立
    suite.test('天下圖勢力色：任兩家色相差 40 度以上或明暗差明顯', () => {
        const ids = Object.keys(MAP_COLORS);
        const nations = [...Object.keys((hallEvents as unknown as { nationSeats: Record<string, string> }).nationSeats), 'player'];
        assert.equals(nations.sort().join(), [...ids].sort().join());
        const close: string[] = [];
        ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => {
            const x = tone(MAP_COLORS[a]), y = tone(MAP_COLORS[b]);
            const diff = Math.abs(x.h - y.h);
            const hueOk = x.C >= 15 && y.C >= 15 && Math.min(diff, 360 - diff) >= 40;
            if (!hueOk && Math.abs(x.L - y.L) < 18) close.push(`${a}/${b}`);
        }));
        assert.equals('', close.join());
    });

    suite.test('勢力外圍有深色邊線（含海岸）；本季換手的城加金邊、下一季消失', () => {
        const land = new Uint8Array(TERR_W * TERR_H).fill(1);
        for (let y = 0; y < TERR_H; y++) for (let x = 600; x < TERR_W; x++) land[y * TERR_W + x] = 0;
        const cells = computeTerritory({ cities: [{ x: 0.55, y: 0.5 }, { x: 0.8, y: 0.5 }], land });
        const red = { r: 200, g: 100, b: 100 };
        const out = new Uint8Array(TERR_W * TERR_H * 4);
        const goldAt = (): number => {
            let n = 0;
            for (let o = 0; o < out.length; o += 4) if (out[o] === GOLD.r && out[o + 1] === GOLD.g && out[o + 3] === 255) n++;
            return n;
        };
        const wars = [{ cityId: 'c2', attackerId: 'a', endSeason: 4, outcome: 'captured' }];
        const events = [{ kind: 'cityCaptured', cityId: 'c1', lordId: 'a', season: 3 }];
        const owners = { c1: 'a', c2: 'a' };
        paintTerritory(cells, [red, red], out, NO_CITY, goldCities(['c1', 'c2'], owners, freshCaptures(wars, events, 4)));
        assert.isTrue(goldAt() > 0);
        let coast = 0;
        for (let x = 560; x < 620; x++) if (out[(240 * TERR_W + x) * 4 + 3] > FILL_ALPHA && out[(240 * TERR_W + x) * 4] === 110) coast++;
        assert.isTrue(coast > 0);
        assert.equals(0, goldCities(['c1', 'c2'], { c1: 'a', c2: 'b' }, freshCaptures(wars, events, 4)).size);
        paintTerritory(cells, [red, red], out, NO_CITY, goldCities(['c1', 'c2'], owners, freshCaptures(wars, events, 5)));
        assert.equals(0, goldAt());
    });

    return suite;
}
