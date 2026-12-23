/**
 * LifeVenueFill.test.ts — 進店補位挑人（PROG-2-12761，生活圈美術方案-1220）
 * 讀真實的 life-scenes.json、life-roster.json、life-schedule-config.json、generals.json 與 chibi 資料夾實際圖檔。
 * 候選來源：buildStreetRoster（家臣＋城裡訪客）；擁有名單＝新帳號起始六將（StarterRosterService）。
 * 鎖住：每家營業中的店 × 四個時段補完至少 3 位（VENUE_FILL_MIN）；同時段重進結果相同；打烊不補；大街上的人不被選；
 * 一人不在兩店；換時段清快取。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { STARTER_GENERAL_IDS } from '../assets/scripts/core/services/StarterRosterService';
import { buildStreetRoster, toLifeId } from '../assets/scripts/ui/life/StreetEntry';
import type { RealGeneral } from '../assets/scripts/ui/life/StreetEntry';
import { CHIBI_DIR, pickVenueFigurePath } from '../assets/scripts/ui/life/LifeVenueFigureArt';
import {
    createVenueFillCache, isShopOpenAt, pickBackfill, pickVenueFill, venueFillOnEnter, VENUE_FILL_MIN,
    type VenueFillCandidate, type VenueFillInput,
} from '../assets/scripts/ui/life/LifeVenueFill';
import type { LifeData, LifeFaction } from '../assets/scripts/core/life/types';
import { getSceneRegistry, LIFE_AREA_IDS } from '../assets/scripts/ui/life/SceneRegistry';
import { pickStreetVisitorIds } from '../assets/scripts/ui/life/StreetVisitorPool';

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'assets', 'resources', 'data');
const CHIBI_ABS = path.join(ROOT, 'assets', 'resources', CHIBI_DIR);
const readData = <T>(name: string): T => JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8')) as T;

const lifeData: LifeData = {
    profiles: readData('life-profile.json'),
    factors: readData('life-factors.json'),
    scenes: readData('life-scenes.json'),
    roster: readData('life-roster.json'),
};
const schedule = readData<{ buckets: { id: string; slots: number[] }[] }>('life-schedule-config.json');
const generals = readData<GeneralConfig[]>('generals.json');

// 四個時段：取作息表四個 bucket 的第一個時段（morning 1、noon 3、evening 5、night 6）
const FOUR_SLOTS = schedule.buckets.map((b) => b.slots[0]);
const SHOP_IDS = lifeData.scenes.scenes.map((s) => s.id);

/** 有本人全身圖的武將 id（底線）集合：只看 chibi 資料夾實際檔案，不用替身 */
const haveChibi = new Set<string>(
    fs.readdirSync(CHIBI_ABS).filter((f) => f.endsWith('.png')).map((f) => f.replace(/\.png$/, '')),
);
const chibiExists = (p: string): boolean => haveChibi.has(p.slice(CHIBI_DIR.length + 1));
const hasFigure = (id: string): boolean => pickVenueFigurePath(id, chibiExists) !== null;

function realOf(g: GeneralConfig): RealGeneral {
    const raw = g as unknown as { gender?: string; faction?: string };
    return { id: g.id, name: g.name, gender: raw.gender ?? '', faction: raw.faction ?? 'neutral' };
}

/** 新帳號起始六將 → 真實武將資料（不自己編） */
const starters: RealGeneral[] = STARTER_GENERAL_IDS.map((id) => {
    const g = generals.find((x) => x.id === id);
    if (!g) throw new Error(`起始武將缺資料：${id}`);
    return realOf(g);
});

/** 訪客：life-roster 內 kind 為 visitor 的武將 */
const visitors: RealGeneral[] = lifeData.roster.generals
    .filter((r) => r.kind === 'visitor')
    .map((r) => generals.find((g) => toLifeId(g.id) === r.id))
    .filter((g): g is GeneralConfig => !!g)
    .map(realOf);

/** 候選：經 buildStreetRoster 取得（家臣＋訪客） */
const roster = buildStreetRoster({
    retainers: starters,
    visitors,
    intimacyOf: () => 0,
    maxActors: 20,
    maxVisitors: 4,
    hasFigure: (id) => hasFigure(toLifeId(id)),
});
const candidates: VenueFillCandidate[] = roster.candidates.map((c) => ({
    id: c.id,
    faction: ((roster.lifeRoster.find((r) => r.id === c.id)?.faction) ?? 'neutral') as LifeFaction,
    intimacy: c.intimacy,
    hasFigure: hasFigure(c.id),
}));
const figureCands = candidates.filter((c) => c.hasFigure);

function inputFor(shopId: string, slotSeq: number, quarter: number, inShop: string[] = [], busy: string[] = []): VenueFillInput {
    return { data: lifeData, quarter, slotSeq, shopId, candidates, inShopFigureIds: inShop, busyIds: busy };
}

export function createLifeVenueFillSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueFill (PROG-2-12761)');

    suite.test('資料：新帳號起始六將、候選來源、有全身圖人數', () => {
        assert.lengthEquals(STARTER_GENERAL_IDS.length, starters);
        assert.isTrue(roster.candidates.length >= 1, '候選名單為空');
        // 目前新帳號有全身圖的人數（照實記錄；少於每店 3 位時見下方 fill 測試）
        assert.isTrue(figureCands.length >= 1, '起始武將沒有任何全身圖');
    });

    suite.test('每家營業中的店 × 四個時段，進店補完至少 3 位（各店獨立進店）', () => {
        let checked = 0;
        for (const shopId of SHOP_IDS) {
            for (const slot of FOUR_SLOTS) {
                if (!isShopOpenAt(lifeData, shopId, slot)) continue;
                const got = pickVenueFill(inputFor(shopId, slot - 1, 1));
                assert.isTrue(got.length >= VENUE_FILL_MIN, `${shopId} 時段 ${slot} 只補到 ${got.length} 位`);
                checked++;
            }
        }
        assert.isTrue(checked > 0, '沒有任何營業中的店');
    });

    suite.test('同時段重進同一店：結果相同（快取與無快取都一樣）', () => {
        const cache = createVenueFillCache();
        for (const slot of FOUR_SLOTS) {
            const first = venueFillOnEnter(cache, inputFor('mkt_teahouse', slot - 1, 2), []);
            const again = venueFillOnEnter(cache, inputFor('mkt_teahouse', slot - 1, 2), []);
            const fresh = venueFillOnEnter(createVenueFillCache(), inputFor('mkt_teahouse', slot - 1, 2), []);
            assert.equals(JSON.stringify(first), JSON.stringify(again), `時段 ${slot} 重進不同`);
            assert.equals(JSON.stringify(first), JSON.stringify(fresh), `時段 ${slot} 與無快取不同`);
        }
    });

    suite.test('打烊不補：gov_hall 在時段 1（openSlots 2、4）', () => {
        assert.isTrue(!isShopOpenAt(lifeData, 'gov_hall', 1), '測試前提不成立');
        const got = pickVenueFill(inputFor('gov_hall', 0, 1));
        assert.lengthEquals(0, got, '打烊的店不應補人');
        assert.lengthEquals(0, venueFillOnEnter(createVenueFillCache(), inputFor('gov_hall', 0, 1), []));
    });

    suite.test('大街上的人不被選', () => {
        const street = figureCands.slice(0, 2).map((c) => c.id);
        const cache = createVenueFillCache();
        for (const slot of FOUR_SLOTS) {
            const got = venueFillOnEnter(cache, inputFor('mkt_tavern', slot - 1, 1), street);
            for (const id of got) assert.isTrue(street.indexOf(id) < 0, `大街上的 ${id} 被抽進店`);
        }
    });

    suite.test('接線：進店流程在 refreshVenueFigures 之前補人，且只呼叫底層 assign（原始碼守衛）', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts'), 'utf8');
        const fillAt = src.lastIndexOf('this.fillVenueOnEnter();');
        const refreshAt = src.indexOf('this.refreshVenueFigures();', fillAt);
        assert.isTrue(fillAt > 0, '進店流程沒有呼叫 fillVenueOnEnter');
        assert.isTrue(refreshAt > fillAt && refreshAt - fillAt < 80, '補人必須緊接在 refreshVenueFigures 之前');
        const start = src.indexOf('private fillVenueOnEnter(): void {');
        const body = src.slice(start, src.indexOf('/** 擺底圖', start));
        assert.isTrue(body.indexOf('venueCommands.assign(') >= 0, '補人沒有走 venueCommands.assign');
        for (const bad of ['addFriend', 'Quest', 'Task', 'toast', 'Toast', 'Quota', 'Math.random']) {
            assert.isTrue(body.indexOf(bad) < 0, `補人流程不可含 ${bad}`);
        }
    });

    suite.test('同一時段依序進全部營業中的店：每家實際人數（照實記錄最少值）', () => {
        const slot = FOUR_SLOTS[0];
        const cache = createVenueFillCache();
        const assigned: Record<string, string> = {};
        const open = SHOP_IDS.filter((id) => isShopOpenAt(lifeData, id, slot));
        const counts: string[] = [];
        open.forEach((shop) => {
            // 已補走的人由快取的「他店已補」排除，等同玩家指令派走的人
            const got = venueFillOnEnter(cache, inputFor(shop, slot - 1, 1), []);
            got.forEach((id) => { assigned[id] = shop; });
            counts.push(`${shop}=${got.length}`);
        });
        console.log(`[LifeVenueFill] 同時段依序進店實際補位：${counts.join(' ')}`);
        assert.isTrue(open.length > 0, '沒有營業中的店');
    });

    suite.test('店內已有 n 位：只補 3-n 位，3 位以上不補', () => {
        const slot = FOUR_SLOTS[0];
        const one = pickVenueFill(inputFor('mkt_teahouse', slot - 1, 1, [figureCands[0].id]));
        assert.isTrue(one.length <= VENUE_FILL_MIN - 1, `已有 1 位時補超過 ${VENUE_FILL_MIN - 1} 位`);
        const two = pickVenueFill(inputFor('mkt_teahouse', slot - 1, 1, ['a', 'b']));
        assert.isTrue(two.length <= 1, '已有 2 位時補超過 1 位');
        const full = pickVenueFill(inputFor('mkt_teahouse', slot - 1, 1, ['a', 'b', 'c']));
        assert.lengthEquals(0, full, `已有 ${VENUE_FILL_MIN} 位仍補人`);
    });

    suite.test('一人不在兩店：同時段先補 A 店，B 店不再拿到同一人', () => {
        const slot = FOUR_SLOTS[0];
        const open = SHOP_IDS.filter((id) => isShopOpenAt(lifeData, id, slot));
        assert.isTrue(open.length >= 2, '同時段營業中的店不足 2 家');
        const cache = createVenueFillCache();
        const a = venueFillOnEnter(cache, inputFor(open[0], slot - 1, 1), []);
        const b = venueFillOnEnter(cache, inputFor(open[1], slot - 1, 1), []);
        for (const id of b) assert.isTrue(a.indexOf(id) < 0, `${id} 同時出現在 ${open[0]} 與 ${open[1]}`);
    });

    suite.test('換時段清空快取', () => {
        const cache = createVenueFillCache();
        venueFillOnEnter(cache, inputFor('mkt_teahouse', FOUR_SLOTS[0] - 1, 1), []);
        assert.isTrue(Object.keys(cache.byShop).length === 1, '快取應有一家店');
        venueFillOnEnter(cache, inputFor('mkt_tavern', FOUR_SLOTS[1] - 1, 1), []);
        assert.isTrue(Object.keys(cache.byShop).indexOf('mkt_teahouse') < 0, '換時段後舊快取未清');
    });

    suite.test('全店可進驗證：四時段依序進全部可進且營業中的店（不含大街），每次進店當下至少 3 位；重進第一家也至少 3 位', () => {
        const STREET = 'mkt_street';
        const poolIds = readData<{ ids: string[] }>('life-street-visitor-pool.json').ids;
        const starterIds = starters.map((s) => s.id);
        const shops: string[] = [];
        const reg = getSceneRegistry();
        LIFE_AREA_IDS.forEach((area) => reg.getScenesOfArea(area).forEach((sc) => {
            if (sc.id !== STREET && shops.indexOf(sc.id) < 0) shops.push(sc.id);
        }));
        const failures: string[] = [];
        let enters = 0;
        let minCount = 99;
        for (const season of [0, 1, 2, 3]) {
            // 季訪客：與 LifeStreetEntry 同一來源（季池挑人），併進名冊後用 buildStreetRoster
            const visitorIds = pickStreetVisitorIds(poolIds, starterIds, season);
            const visitorsNow = visitorIds
                .map((id) => generals.find((g) => g.id === id))
                .filter((g): g is GeneralConfig => !!g)
                .map(realOf);
            const r = buildStreetRoster({
                retainers: starters, visitors: visitorsNow, intimacyOf: () => 0, maxActors: 20, maxVisitors: 4, hasFigure: (id) => hasFigure(toLifeId(id)),
            });
            // 大街上 6 位（名冊前 6 位）不進候選
            const street = r.candidates.slice(0, 6).map((c) => c.id);
            const cands: VenueFillCandidate[] = r.candidates.filter((c) => street.indexOf(c.id) < 0).map((c) => ({
                id: c.id,
                faction: ((r.lifeRoster.find((x) => x.id === c.id)?.faction) ?? 'neutral') as LifeFaction,
                intimacy: c.intimacy,
                hasFigure: hasFigure(c.id),
            }));
            for (const slot of FOUR_SLOTS) {
                const assigned: Record<string, string> = {};
                const owned: Record<string, string[]> = {};
                const entered: string[] = [];
                const cache = createVenueFillCache();
                // 模擬 LifeProtoScene.fillVenueOnEnter：指令＝assigned；補位清單＝owned
                const enter = (sid: string): number => {
                    if (entered.indexOf(sid) < 0) entered.push(sid);
                    const held = cands.map((c) => c.id).filter((id) => assigned[id] === sid);
                    const input: VenueFillInput = {
                        data: lifeData, quarter: season + 1, slotSeq: slot - 1, shopId: sid,
                        candidates: cands.filter((c) => assigned[c.id] === undefined), inShopFigureIds: held, busyIds: street,
                    };
                    const ok = (id: string, shop: string): boolean => assigned[id] === undefined || assigned[id] === shop;
                    const ids = venueFillOnEnter(cache, input, [], ok);
                    const need = VENUE_FILL_MIN - held.length;
                    let back: { id: string; from: string }[] = [];
                    if (ids.length < need) {
                        const sources = entered.filter((s) => s !== sid).map((s) => ({
                            shopId: s, ids: (owned[s] ?? []).filter((id) => assigned[id] === s),
                        }));
                        back = pickBackfill(sources, need - ids.length);
                    }
                    back.forEach((b) => { owned[b.from] = (owned[b.from] ?? []).filter((x) => x !== b.id); });
                    const moved = ids.concat(back.map((b) => b.id));
                    moved.forEach((id) => {
                        assigned[id] = sid;
                        const mine = owned[sid] ?? [];
                        if (mine.indexOf(id) < 0) mine.push(id);
                        owned[sid] = mine;
                    });
                    return held.length + moved.length;
                };
                const open = shops.filter((s) => isShopOpenAt(lifeData, s, slot));
                open.forEach((sid) => {
                    const n = enter(sid);
                    enters++;
                    minCount = Math.min(minCount, n);
                    if (n < VENUE_FILL_MIN) failures.push(`季${season}時段${slot} ${sid}=${n}`);
                });
                if (open.length > 0) {
                    const n = enter(open[0]);
                    if (n < VENUE_FILL_MIN) failures.push(`季${season}時段${slot} 重進 ${open[0]}=${n}`);
                }
            }
        }
        console.log(`[LifeVenueFill] 可進且營業中的店：${shops.length} 家（不含大街）；進店 ${enters} 次，最少 ${minCount} 位；不足 ${failures.length} 次`);
        assert.isTrue(failures.length === 0, `不足 ${VENUE_FILL_MIN} 位：${failures.slice(0, 5).join('；')}`);
    });

    return suite;
}
