// 不變量。上限來源：
//  糧草 foodCap（ResourceCap.BASE_RESOURCE_CAPS.food=10000，MilitaryReserve）、城市兵源 cityTroopsCap、名聲 2000（ResourceCap.fame）、
//  民心 0～100（CityEconomy.MORALE_MAX）、人口上限（POPULATION_CAP_BASE + 每級 50000）、物品堆疊（item 設定 maxStack）。
import { World, req, json } from './world';

export type V = [string, string];
const NEG_OK = /delta|mod\b|offset|relation|affinity|affection|favor|diplom|opinion|penalty|change|seed|state$|valence|birthSeason|SeasonSettled|dayNo|lastPraiseSeason|patSeason|score\.|season$|Season$|week|day$|Index|prevPrice|friendship|mood|bond$|drift|Bonus|net|balanceChange|\.r$/i;

export function scanNumbers(o: any, p: string, res: V[], neg: boolean): void {
    if (typeof o === 'number') {
        if (!Number.isFinite(o)) res.push([`nonfinite:${p.replace(/\.\d+\b/g, '.#')}`, `${p}=${o}`]);
        else if (neg && o < 0 && !NEG_OK.test(p)) res.push([`negscan:${p.replace(/\.\d+\b/g, '.#')}`, `${p}=${o}`]);
    } else if (o && typeof o === 'object') {
        for (const k of Object.keys(o)) scanNumbers(o[k], p + '.' + k, res, neg);
    } else if (typeof o === 'string' && /^NaN$|\[object Object\]|NaN|^undefined$/.test(o)) res.push([`badstr:${p.replace(/\.\d+\b/g, '.#')}`, `${p}=${o.slice(0, 80)}`]);
}

export function check(w: World): V[] {
    const S = w.S, res: V[] = [];
    const snap = S.createSnapshot(new Date(0));
    scanNumbers(snap, 'save', res, true);
    const nonneg = (k: string, v: unknown) => { if (v !== undefined && v !== null && !(typeof v === 'number' && Number.isFinite(v) && v >= 0)) res.push([`neg:${k}`, `${k}=${String(v)}`]); };
    const max = (k: string, v: number, m: number) => { if (v > m) res.push([`cap:${k}`, `${k}=${v} > ${m}`]); };
    const mil = S.military;
    nonneg('military.food', mil.food); nonneg('military.cityTroops', mil.cityTroops); max('military.food', mil.food, mil.foodCap); max('military.cityTroops', mil.cityTroops, mil.cityTroopsCap);
    nonneg('fame', S.fame); max('fame', S.fame, 2000);
    nonneg('bondPoints', S.bondPoints);
    const eco = S.economySlice;
    if (eco) { nonneg('treasury.gold', eco.treasury?.gold); nonneg('treasury.grain', eco.treasury?.grain); for (const [k, v] of Object.entries(eco.personalGold ?? {})) nonneg('personalGold', v); }
    for (const [k, v] of Object.entries(w.gacha.getWalletSnapshot())) if (typeof v === 'number') nonneg('wallet.' + k, v);
    if (S.familyConfig) nonneg('silver', S.silverLedger.silverBalance());
    for (const [k, v] of Object.entries(S.inventory ?? {})) { nonneg('inventory.' + k, v); if (!Number.isInteger(v)) res.push(['nonint:inventory', `${k}=${v}`]); }
    const ce = (snap as any).cityEconomy;
    if (ce) { nonneg('population', ce.population); nonneg('morale', ce.morale); max('morale', ce.morale, 100); const lv = (snap as any).territoryLevel ?? 1; max('population', ce.population, 100000 + 50000 * (lv - 1)); }
    // 武將
    const seen = new Set<string>();
    for (const g of S.roster as any[]) {
        if (seen.has(g.id)) res.push(['dup:roster', g.id]); seen.add(g.id);
        if (typeof g.vitality === 'number') { nonneg('vitality', g.vitality); if (typeof g.maxVitality === 'number') max('vitality', g.vitality, g.maxVitality); }
        if (typeof g.hp === 'number') nonneg('hp', g.hp);
    }
    for (const [id, t] of Object.entries((snap as any).tallyLoyalty ?? {})) { const l = (t as any).loyalty; if (typeof l === 'number' && (l < 0 || l > 100)) res.push(['cap:loyalty', `${id}=${l}`]); }
    const prison = S.prison;
    const jail = new Set<string>();
    for (const id of [...prison.pending.map((p: any) => p.record.targetUid), ...prison.prisoners.map((p: any) => p.targetUid)]) {
        if (jail.has(id)) res.push(['dup:prison', id]); jail.add(id);
        if (seen.has(id)) res.push(['place:roster+prison', id]);
    }
    const mercs = S.mercenaries.mercenaries as any[];
    const mu = new Set<string>(); for (const m of mercs) { if (mu.has(m.uid)) res.push(['dup:mercUid', m.uid]); mu.add(m.uid); }
    // 同時兩地
    const academy: string | null = S.isAcademyActive ? S.getAcademyRecord().committed.childId : null;
    const dispatch: string[] = (S.dispatchState?.active ?? []).map((a: any) => a.generalId);
    const hall: string[] = S.hallBusyGeneralIds();
    const gov: string[] = S.governanceAssignments.map((a: any) => a.generalUid);
    const dupIn = (name: string, l: string[]) => { if (new Set(l).size !== l.length) res.push([`dup:${name}`, l.join(',')]); };
    dupIn('dispatch', dispatch); dupIn('hall', hall); dupIn('governance', gov);
    const byId = new Map((S.roster as any[]).map((g) => [g.id, g]));
    for (const id of dispatch) if (hall.includes(id)) res.push(['place:dispatch+hallMission', id]);
    if (academy) {
        if (dispatch.includes(academy)) res.push(['place:academy+dispatch', academy]);
        if (hall.includes(academy)) res.push(['place:academy+hallMission', academy]);
        if (gov.includes(academy)) res.push(['place:academy+governance', academy]);
        if (jail.has(academy)) res.push(['place:academy+prison', academy]);
        if (!byId.has(academy)) res.push(['place:academy+gone', academy]);
    }
    for (const [name, l] of [['dispatch', dispatch], ['hallMission', hall], ['governance', gov]] as const) for (const id of l) {
        const g: any = byId.get(id);
        if (jail.has(id)) res.push([`place:${name}+prison`, id]);
        if (!g) res.push([`place:${name}+notInRoster`, id]);
        else if (g.status === 'dead') res.push([`place:${name}+dead`, id]);
        else if (g.isMentorCard) res.push([`place:${name}+retired`, id]);
    }
    return res;
}
