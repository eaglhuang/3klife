/**
 * LifeStreetVisitors — 大街「城裡訪客池」：有圖候選人數、名單可查、大街 5～7 位、同季結果相同、補位只動街上不夠的人
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { pickStreetVisitorIds, streetActorCap, streetFillIds, STREET_FILL_LANDSCAPE_TARGET, STREET_FILL_PORTRAIT_TARGET, POOL_PICK_PER_SEASON } from '../assets/scripts/ui/life/StreetVisitorPool';
import { layoutStreet, type StreetConfig } from '../assets/scripts/ui/life/LifeStreetModel';
import { spreadStreetPeople } from '../assets/scripts/ui/life/LifeStreetFigure';
import streetCfgJson from '../assets/resources/data/life-proto-street.json';
import { buildStreetRoster, toLifeId } from '../assets/scripts/ui/life/StreetEntry';
import type { RealGeneral, StreetRoster } from '../assets/scripts/ui/life/StreetEntry';
import { filterStreetData } from '../assets/scripts/ui/life/LifeStreetModel';
import { buildSnapshot, defaultStatesFromRoster } from '../assets/scripts/core/life/LifeSceneChooser';
import type { LifeData } from '../assets/scripts/core/life/types';

const RES = path.join(__dirname, '..', 'assets', 'resources');
const CHIBI = path.join(RES, 'sprites', 'generals', 'chibi');
const STREET = 'mkt_street';

interface ProtoStreet { tier: string; venues: string[]; clock: { startQuarter: number; startSlotSeq: number } }
interface LifeRosterRow { id: string; kind: string; faction: string }

function readJson<T>(rel: string): T {
    return JSON.parse(fs.readFileSync(path.join(RES, rel), 'utf8')) as T;
}

function hasFigure(realId: string): boolean {
    return fs.existsSync(path.join(CHIBI, `${toLifeId(realId)}_chibi.png`));
}

function allGenerals(): RealGeneral[] {
    return readJson<RealGeneral[]>('data/generals.json');
}

/** 開街的候選名單（與 LifeStreetEntry.openStreet 同一流程：名冊訪客 ＋ 季挑的池子訪客） */
function streetRosterFor(owned: RealGeneral[], season: number): { roster: StreetRoster; pick: string[] } {
    const pool = readJson<{ ids: string[] }>('data/life-street-visitor-pool.json').ids;
    const life = readJson<{ generals: LifeRosterRow[] }>('data/life-roster.json').generals;
    const pick = pickStreetVisitorIds(pool, owned.map((g) => g.id), season);
    const wanted = new Set(life.filter((g) => g.kind === 'visitor').map((g) => g.id).concat(pick.map((id) => toLifeId(id))));
    const visitors = allGenerals().filter((g) => wanted.has(toLifeId(g.id)));
    const budget = readJson<{ tiers: Record<string, { maxActors: number }> }>('data/q-anim-budget.json');
    const proto = readJson<ProtoStreet>('data/life-proto-street.json');
    const roster = buildStreetRoster({
        retainers: owned, visitors, intimacyOf: () => 0, maxActors: streetActorCap(budget.tiers[proto.tier].maxActors, owned.length, proto.tier), maxVisitors: 4, hasFigure,
    });
    return { roster, pick };
}

/** 真實起始名單：life-roster.json 的家臣（查得到武將資料者） */
function startingRetainers(): RealGeneral[] {
    const life = readJson<{ generals: LifeRosterRow[] }>('data/life-roster.json').generals;
    const ids = life.filter((g) => g.kind === 'retainer').map((g) => g.id);
    return allGenerals().filter((g) => ids.indexOf(toLifeId(g.id)) >= 0);
}

/** 用作息引擎算一個時段的大街人數（與 LifeProtoScene 同一條：快照選店、無指定者在街上、再補位） */
function streetAt(roster: StreetRoster, slotSeq: number, portrait: boolean): { natural: number; total: number; near: number } {
    const proto = readJson<ProtoStreet>('data/life-proto-street.json');
    const data = filterStreetData({
        profiles: readJson('data/life-profile.json'),
        factors: readJson('data/life-factors.json'),
        scenes: readJson('data/life-scenes.json'),
        roster: { schema: 'life-roster.v1', includeKinds: ['retainer', 'visitor'], generals: roster.lifeRoster },
    } as unknown as LifeData, proto.venues);
    const states = defaultStatesFromRoster(data);
    const snap = buildSnapshot({ data, quarter: proto.clock.startQuarter, slotSeq, states } as Parameters<typeof buildSnapshot>[0]);
    const ids = roster.lifeRoster.map((g) => g.id);
    const choiceOf = (id: string): string | undefined => snap.choices[id]?.sceneId;
    const figureOf = (id: string): boolean => hasFigure(roster.realIdOf[id]);
    const natural = ids.filter((id) => (choiceOf(id) ?? STREET) === STREET).length;
    const add = streetFillIds(ids, choiceOf, figureOf, STREET, portrait ? STREET_FILL_PORTRAIT_TARGET : STREET_FILL_LANDSCAPE_TARGET);
    const onStreet = ids.filter((id) => (choiceOf(id) ?? STREET) === STREET).concat(add);
    // 用真實站位函式算位置：近處＝畫面下方 1/3 的走動帶
    const cfg = streetCfgJson as unknown as StreetConfig;
    const W = portrait ? 1080 : 1920;
    const H = portrait ? 1920 : 1080;
    const layout = layoutStreet(W, H, cfg);
    const spots = spreadStreetPeople(onStreet.map((id) => ({ id, sceneId: STREET, shown: true })), layout, H);
    const g = layout.ground;
    const nearLine = g.y + g.h / 3;
    const near = onStreet.filter((id) => spots[id] && spots[id].y <= nearLine).length;
    return { natural, total: natural + add.length, near };
}

export function createLifeStreetVisitorsSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetVisitors (大街城裡訪客池)');

    suite.test('池子每個 id 都有 Q 版全身圖，且查得到武將資料；至少 16 位有圖', () => {
        const pool = readJson<{ ids: string[] }>('data/life-street-visitor-pool.json').ids;
        const gen = allGenerals();
        assert.isTrue(pool.length >= 16);
        assert.equals(pool.length, new Set(pool).size);
        pool.forEach((id) => {
            assert.isTrue(hasFigure(id), `缺圖：${id}`);
            assert.isTrue(gen.some((g) => g.id === id), `武將資料查不到：${id}`);
        });
        assert.isTrue(POOL_PICK_PER_SEASON >= 16);
    });

    suite.test('新帳號（無家臣）：開街候選有圖的至少 16 位，且不含已擁有者', () => {
        const { roster } = streetRosterFor([], 1);
        const withFig = roster.candidates.filter((c) => hasFigure(roster.realIdOf[c.id]));
        assert.isTrue(withFig.length >= 16, `有圖候選 ${withFig.length}`);
        assert.equals(roster.lifeRoster.filter((g) => g.kind === 'retainer').length, 0);
    });

    suite.test('新帳號：四個時段，橫式大街 5～7 位，直式 5 位', () => {
        const { roster } = streetRosterFor([], 1);
        const proto = readJson<ProtoStreet>('data/life-proto-street.json');
        for (let k = 0; k < 4; k++) {
            const slotSeq = proto.clock.startSlotSeq + k;
            const land = streetAt(roster, slotSeq, false);
            const port = streetAt(roster, slotSeq, true);
            assert.isTrue(land.total >= 6 && land.total <= 7, `橫式第 ${k} 時段 ${land.total}（自然 ${land.natural}）`);
            assert.isTrue(port.total === 5, `直式第 ${k} 時段 ${port.total}（自然 ${port.natural}）`);
            assert.isTrue(land.near >= 2, `橫式近處 ${land.near}`);
            assert.isTrue(port.near >= 2, `直式近處 ${port.near}`);
        }
    });

    suite.test('同一季：名單與大街結果相同；換季會換人', () => {
        const a = streetRosterFor([], 7);
        const b = streetRosterFor([], 7);
        assert.equals(a.pick.join(','), b.pick.join(','));
        assert.equals(a.roster.lifeRoster.map((g) => g.id).join(','), b.roster.lifeRoster.map((g) => g.id).join(','));
        const c = streetRosterFor([], 8);
        assert.isTrue(a.pick.join(',') !== c.pick.join(','));
    });

    suite.test('玩家已擁有的武將不進訪客池，也不會重複出現', () => {
        const owned = startingRetainers();
        const { roster, pick } = streetRosterFor(owned, 3);
        owned.forEach((g) => assert.isTrue(pick.indexOf(g.id) < 0, `已擁有者進池：${g.id}`));
        const lifeIds = roster.lifeRoster.map((g) => g.id);
        assert.equals(lifeIds.length, new Set(lifeIds).size);
        roster.lifeRoster.filter((g) => g.kind === 'visitor').forEach((g) => {
            assert.isTrue(owned.every((o) => toLifeId(o.id) !== g.id), `訪客與家臣重複：${g.id}`);
        });
    });

    suite.test('真實起始名單（有家臣）：橫式 5～7、直式 5', () => {
        const { roster } = streetRosterFor(startingRetainers(), 1);
        const proto = readJson<ProtoStreet>('data/life-proto-street.json');
        for (let k = 0; k < 4; k++) {
            const slotSeq = proto.clock.startSlotSeq + k;
            const land = streetAt(roster, slotSeq, false);
            const port = streetAt(roster, slotSeq, true);
            assert.isTrue(land.total >= 6 && land.total <= 7, `橫式第 ${k} 時段 ${land.total}`);
            assert.isTrue(port.total === 5, `直式第 ${k} 時段 ${port.total}`);
            assert.isTrue(land.near >= 2 && port.near >= 2, `近處人數 橫 ${land.near} 直 ${port.near}`);
        }
    });

    suite.test('補位：街上已有 5 位不動；不足才從店裡抓回有圖的人，且只補到 5', () => {
        const figs = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
        const fig = (id: string): boolean => figs.has(id);
        const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
        const allStreet = (): undefined => undefined;
        assert.equals('', streetFillIds(ids, allStreet, fig, STREET, 7).join(','));
        const fourStreet = (id: string): string | undefined => (['a', 'b', 'c', 'd'].indexOf(id) >= 0 ? undefined : 'mkt_inn');
        assert.equals(1, streetFillIds(ids, fourStreet, fig, STREET, 5).length);
        const noFig = (id: string): boolean => id !== 'e' && fig(id);
        const shops = (): string => 'mkt_inn';
        const r = streetFillIds(ids, shops, noFig, STREET, 5);
        assert.equals(5, r.length);
        assert.isTrue(r.indexOf('e') < 0);
    });

    suite.test('上限：中低階不動；高階放寬到放得下家臣＋訪客池', () => {
        assert.equals(16, streetActorCap(16, 0, 'mid'));
        assert.equals(12, streetActorCap(12, 0, 'low'));
        assert.equals(24, streetActorCap(24, 0, 'high'));
        assert.equals(30, streetActorCap(24, 6, 'high'));
        assert.equals(POOL_PICK_PER_SEASON, 24);
    });

    return suite;
}
