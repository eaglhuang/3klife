/**
 * 情境：eraCities（天下大亂看城表）。
 * A：諸侯領土占比達標、但城表上玩家占多城；開＝不重排、關＝舊規則重排。
 * B：城表上某諸侯占九成以上、玩家 2 座城；開＝重排，驗重排後各項、只提示一次、存讀後城表一致、再換季不丟例外。
 * 每個檢查不過就記下，最後 process.exit(1)；全過 exit 0。開關用完 setV66Switch(name, null) 還原。
 */
import { setV66Switch } from '../../../assets/scripts/core/systems/V66Switches';
import { GameSession, GAME_SESSION_EVENTS } from '../../../assets/scripts/core/managers/GameSession';
import { createRivalWorld, type RivalWorld } from '../../../assets/scripts/core/systems/RivalNations';
import { validatePlayerSaveSnapshot } from '../../../assets/scripts/core/services/PlayerSaveService';
import { setWorldTableOnForTest } from '../../../assets/scripts/core/world/CityStartOwners';
import { backfillWorldCities } from '../../../assets/scripts/core/world/WorldLordSeason';
import { strongestLordCityRatio } from '../../../assets/scripts/core/systems/EraShiftByCities';
import type { WorldCity } from '../../../assets/scripts/shared/lords/WorldTruth';

const failures: string[] = [];
function check(ok: boolean, msg: string): void {
    if (!ok) { failures.push(msg); console.log(`  [不通過] ${msg}`); }
}

type Inner = {
    _worldSave: { worldCities?: Record<string, WorldCity>; worldWars?: unknown[]; worldPacts?: unknown[] };
    _clock: { state: { totalSeasonsElapsed: number } };
    _rivals: RivalWorld;
};
const inner = (s: GameSession): Inner => s as unknown as Inner;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const canon = (o: Record<string, WorldCity>): string => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
const cityIds = (): string[] => Object.keys(backfillWorldCities('sili', createRivalWorld().nations)).sort();
/** 同 tests/EraShiftByCities.test.ts：前 n 座歸 first，其餘歸 rest */
function table(first: string, n: number, rest: string): Record<string, WorldCity> {
    return Object.fromEntries(cityIds().map((id, i) => [id, { ownerId: i < n ? first : rest, garrison: 7 }]));
}
function rivalsWith(lands: Record<string, number>): RivalWorld {
    return { nations: createRivalWorld().nations.map((n) => ({ ...n, territories: lands[n.id] ?? 0 })) };
}
function playerIds(c: Record<string, WorldCity>): string[] {
    return Object.keys(c).filter((id) => c[id].ownerId === 'player').sort();
}

interface Step {
    season: number;
    events: number;
    cleared: boolean;
    before: Record<string, WorldCity>;
    after: Record<string, WorldCity>;
    wars: number;
    packs: number;
}

/** 一季一季走；每季記下重排事件數、城表是否被清空、換季後的戰事與盟約數 */
async function walk(s: GameSession, n: number): Promise<{ steps: Step[]; events: number }> {
    let events = 0;
    s.setEventEmitter({ emit: (name: string) => { if (name === GAME_SESSION_EVENTS.EraReshuffled) events++; } });
    const steps: Step[] = [];
    for (let i = 0; i < n; i++) {
        const before = clone(inner(s)._worldSave.worldCities ?? {});
        const e0 = events;
        await s.advanceSeason();
        const w = inner(s)._worldSave;
        const after = w.worldCities ?? {};
        steps.push({
            season: inner(s)._clock.state.totalSeasonsElapsed,
            events: events - e0,
            cleared: Object.keys(before).length > 0 && Object.keys(after).length === 0,
            before, after,
            wars: (w.worldWars ?? []).length,
            packs: (w.worldPacts ?? []).length,
        });
    }
    return { steps, events };
}

/** A：城表上玩家 50 城、吳 11 城、其他諸侯沒城（領土數跟城表走）；開＝8 季內不重排、玩家城不變；關＝舊領土數規則在第 4 季重排 */
async function scenarioA(): Promise<void> {
    console.log('情境 A（城表上玩家占多數城，某諸侯占少數城，其他諸侯沒城）');
    setWorldTableOnForTest(true);
    try {
        const base = new GameSession();
        base.setAutoSave(false);
        await base.setRivals(createRivalWorld());
        const t0 = table('player', 50, 'wu');
        inner(base)._worldSave = { ...inner(base)._worldSave, worldCities: t0 };
        const snap = clone(base.createSnapshot(new Date(0)));
        const run = async (on: boolean): Promise<{ text: string; hits: Step[] }> => {
            setV66Switch('eraCities', on);
            try {
                const s = new GameSession();
                s.setAutoSave(false);
                await s.applySnapshot(validatePlayerSaveSnapshot(clone(snap)));
                s.setRandomSource(() => 0.5);
                const restored = inner(s)._worldSave.worldCities ?? {};
                check(canon(restored) === canon(t0), `A ${on ? '開' : '關'}：applySnapshot 後城表應與存檔前一致`);
                const wuTerr = s.rivals.nations.find((n) => n.id === 'wu')?.territories;
                const { steps } = await walk(s, 8);
                const hits = steps.filter((x) => x.events > 0 || x.cleared);
                const hit = hits[0];
                const endCities = steps.length ? steps[steps.length - 1].after : restored;
                const pBefore = hit ? playerIds(hit.before).length : playerIds(restored).length;
                const pAfter = hit ? playerIds(hit.after).length : playerIds(endCities).length;
                const how = hit ? (hit.events > 0 ? '重排提示' : '城表被清空') : '無';
                const text = `城表 玩家${playerIds(restored).length}城／wu${Object.values(restored).filter((c) => c.ownerId === 'wu').length}城，wu領土=${String(wuTerr)}；8季內重排=${hits.length > 0}（季${hits.map((h) => h.season).join(',') || '無'}，判定：${how}）；重排前玩家${pBefore}城→重排後${pAfter}城`;
                if (on) check(hits.length === 0, 'A 開：城表上玩家占多數城，8 季內不應重排');
                if (on) check(canon(Object.fromEntries(playerIds(endCities).map((id) => [id, endCities[id]]))) === canon(Object.fromEntries(playerIds(t0).map((id) => [id, t0[id]]))), 'A 開：玩家城應不變');
                if (!on) check(hits.length > 0, 'A 關：舊領土數規則應在年度季重排（需有重排提示或城表被清空）');
                return { text, hits };
            } finally { setV66Switch('eraCities', null); }
        };
        const on = await run(true);
        const off = await run(false);
        console.log(`  開=${on.text} ／ 關=${off.text}`);
    } finally { setWorldTableOnForTest(null); }
}

/** B：城表上吳占 total-2 城、玩家 2 城；開＝重排 */
async function scenarioB(): Promise<void> {
    console.log('情境 B（城表上諸侯占九成、玩家 2 城，eraCities 開）');
    setWorldTableOnForTest(true);
    setV66Switch('eraCities', true);
    try {
        const total = cityIds().length;
        const t0 = table('wu', total - 2, 'player');
        const pBefore = playerIds(t0);
        const base = new GameSession();
        base.setAutoSave(false);
        await base.setRivals(createRivalWorld());
        inner(base)._worldSave = { ...inner(base)._worldSave, worldCities: t0 };
        const snap = clone(base.createSnapshot(new Date(0)));

        const s = new GameSession();
        s.setAutoSave(false);
        await s.applySnapshot(validatePlayerSaveSnapshot(clone(snap)));
        s.setRandomSource(() => 0.5);
        check(canon(inner(s)._worldSave.worldCities ?? {}) === canon(t0), 'B：applySnapshot 後城表應與存檔前一致');

        const { steps, events } = await walk(s, 8);
        const hit = steps.find((x) => x.events > 0 || x.cleared);
        console.log(`  8季內重排事件=${events} 次；重排季=${hit ? hit.season : '無'}`);
        check(!!hit, 'B：城表諸侯九成，應重排');
        check(events === 1, `B：重排提示應只一次，實際 ${events}`);
        if (hit) {
            const pAfter = playerIds(hit.after);
            const pBeforeHit = playerIds(hit.before);
            check(pBeforeHit.every((id) => hit.after[id]?.ownerId === 'player' && hit.after[id].garrison === hit.before[id].garrison),
                'B：重排後玩家原城應仍屬玩家且守軍不變');
            check(pBefore.every((id) => pAfter.includes(id)), 'B：開局玩家的 2 城應仍在玩家手上');
            console.log(`  資訊：重排後玩家多得的城=${pAfter.filter((id) => !pBeforeHit.includes(id)).join(',') || '無'}（backfill 給玩家的州城，不屬於本檢查）`);
            check(hit.wars === 0, `B：重排後 worldWars 應清空，實際 ${hit.wars}`);
            check(hit.packs === 0, `B：重排後 worldPacts 應清空，實際 ${hit.packs}`);
            check(strongestLordCityRatio(hit.after) < 0.9, 'B：重排後最強諸侯占比應低於九成');
            console.log(`  重排後：玩家城=${pAfter.join(',')}，戰事=${hit.wars}，盟約=${hit.packs}，最強諸侯占比=${strongestLordCityRatio(hit.after).toFixed(2)}`);
        }

        const snap2 = clone(s.createSnapshot(new Date(0)));
        const s2 = new GameSession();
        s2.setAutoSave(false);
        await s2.applySnapshot(validatePlayerSaveSnapshot(snap2));
        s2.setRandomSource(() => 0.5);
        const c1 = canon(inner(s)._worldSave.worldCities ?? {});
        const c2 = canon(inner(s2)._worldSave.worldCities ?? {});
        check(c1 === c2, 'B：存讀後城表應一致');
        try {
            const again = await walk(s2, 8);
            console.log(`  存讀後再換 8 季：未丟例外，重排事件=${again.events} 次`);
            check(again.events === 0, `B：存讀後再換 8 季不應重複重排，實際 ${again.events}`);
        } catch (e) {
            check(false, `B：存讀後再換 8 季丟例外：${(e as Error).message}`);
        }
    } catch (e) {
        check(false, `B 例外：${(e as Error).message}`);
    } finally {
        setV66Switch('eraCities', null);
        setWorldTableOnForTest(null);
    }
}

async function main(): Promise<void> {
    await scenarioA();
    await scenarioB();
}

main().then(() => {
    if (failures.length > 0) { console.log(`共 ${failures.length} 項不通過`); process.exit(1); }
    console.log('全部通過');
    process.exit(0);
}, (e: unknown) => { console.error(e); process.exit(1); });
