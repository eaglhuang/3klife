/**
 * 季末事件產生器模擬（PROG-2-12272）：多種子各跑 N 年，統計易主／結盟／叛變／勢力存亡。
 * 用法（在專案根目錄）：
 *   npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tools_node/sim-season-event-gen.ts [--seeds=1,2,3] [--years=10] [--md]
 * 不接進任何遊戲流程；只讀 world-geo、hall-map-events、world-city-owner、season-event-gen.provisional.json。
 */
import * as fs from 'fs';
import * as path from 'path';
import { generateSeasonEvents, initialGenState, normalizeGenParams, SeasonEventGenParams, SeasonEventGenState, computeStrength } from '../assets/scripts/core/world/SeasonEventGenerator';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, rel), 'utf8'));

export interface SimYear { year: number; captured: number; alliances: number; defections: number; maxNation: string; maxCities: number; alive: number }
export interface SimResult {
    seed: number; years: SimYear[]; eliminated: Array<{ nation: string; season: number }>;
    final: Record<string, number>; totals: { captured: number; alliances: number; defections: number };
}

/** 真實資料的開局歸屬：州座城歸州主、飛地全部生效（模擬用，與遊戲內「無州勢力飛地不生效」不同） */
export function loadStartOwners(): { cities: Array<{ id: string; province: string; tier?: string; capital?: boolean }>; roads: Array<{ from: string; to: string }>; cityNation: Record<string, string> } {
    const geo = readJson('world-geo.v1.json') as { cities: Array<{ id: string; province: string; tier?: string; capital?: boolean }>; roads: Array<{ from: string; to: string }> };
    const seats = (readJson('hall-map/hall-map-events.json') as { nationSeats: Record<string, string> }).nationSeats;
    const overrides = (readJson('world-city-owner.v1.json') as { overrides: Record<string, string> }).overrides;
    const provinceNation: Record<string, string> = {};
    // 同州多國（徐州：shu／taoqian）以先列者為州主，另一國靠飛地
    Object.keys(seats).forEach((n) => { if (!provinceNation[seats[n]]) provinceNation[seats[n]] = n; });
    const cityNation: Record<string, string> = {};
    geo.cities.forEach((c) => { const n = overrides[c.id] ?? provinceNation[c.province]; if (n) cityNation[c.id] = n; });
    return { cities: geo.cities, roads: geo.roads, cityNation };
}

export function simulate(seed: number, years: number, params: SeasonEventGenParams): SimResult {
    const w = loadStartOwners();
    let state: SeasonEventGenState = initialGenState(w.cityNation);
    const out: SimResult = { seed, years: [], eliminated: [], final: {}, totals: { captured: 0, alliances: 0, defections: 0 } };
    let acc = { captured: 0, alliances: 0, defections: 0 };
    for (let s = 0; s < years * 4; s++) {
        const r = generateSeasonEvents({ season: s, seed, cities: w.cities, roads: w.roads, state, params });
        state = r.state;
        r.events.forEach((g) => {
            if (g.event.kind === 'city_captured') acc.captured++;
            else if (g.event.kind === 'alliance') acc.alliances++;
            else if (g.event.kind === 'defection') acc.defections++;
        });
        r.eliminated.forEach((n) => out.eliminated.push({ nation: n, season: s }));
        if (s % 4 === 3) {
            const cnt: Record<string, number> = {};
            Object.keys(state.cityNation).forEach((c) => { cnt[state.cityNation[c]] = (cnt[state.cityNation[c]] ?? 0) + 1; });
            const names = Object.keys(cnt).sort((a, b) => (cnt[b] - cnt[a]) || (a < b ? -1 : 1));
            out.years.push({ year: (s + 1) / 4, ...acc, maxNation: names[0], maxCities: cnt[names[0]], alive: names.length });
            out.totals.captured += acc.captured; out.totals.alliances += acc.alliances; out.totals.defections += acc.defections;
            acc = { captured: 0, alliances: 0, defections: 0 };
        }
    }
    Object.keys(state.cityNation).forEach((c) => { out.final[state.cityNation[c]] = (out.final[state.cityNation[c]] ?? 0) + 1; });
    return out;
}

if (require.main === module) {
    const arg = (k: string, d: string): string => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
    const seeds = arg('seeds', '1,2,3').split(',').map(Number);
    const years = Number(arg('years', '10'));
    const params = normalizeGenParams(readJson('season-event-gen.provisional.json'));
    const pyArg = process.argv.find((a) => a.startsWith('--protectionYears='));
    if (pyArg) params.protection.years = Number(pyArg.split('=')[1]); // 對照用：不套新手保護時傳 0
    const w = loadStartOwners();
    const start = computeStrength(w.cities, w.cityNation, params);
    console.log('開局強度', JSON.stringify(start));
    const md = process.argv.indexOf('--md') >= 0;
    seeds.forEach((seed) => {
        const r = simulate(seed, years, params);
        if (md) {
            console.log(`\n### 種子 ${seed}\n\n| 年 | 易主 | 結盟 | 叛變 | 最大勢力（城數） | 存活勢力 |\n|---|---|---|---|---|---|`);
            r.years.forEach((y) => console.log(`| ${y.year} | ${y.captured} | ${y.alliances} | ${y.defections} | ${y.maxNation}（${y.maxCities}） | ${y.alive} |`));
            console.log(`\n- 總計：易主 ${r.totals.captured}、結盟 ${r.totals.alliances}、叛變 ${r.totals.defections}`);
            const early = r.eliminated.filter((e) => e.season < 12);
            console.log(`- 第 3 年末存活檢查：${early.length === 0 ? '全部勢力都活過第 3 年' : '第 3 年內滅亡 ' + early.map((e) => e.nation).join('、')}`);
            console.log(`- 滅亡：${r.eliminated.length ? r.eliminated.map((e) => `${e.nation}（第${Math.floor(e.season / 4) + 1}年${['春', '夏', '秋', '冬'][e.season % 4]}）`).join('、') : '無'}`);
            console.log(`- 終局城數：${Object.keys(r.final).sort((a, b) => r.final[b] - r.final[a]).map((n) => `${n} ${r.final[n]}`).join('、')}`);
            return;
        }
        console.log(`\n== 種子 ${seed} ==`);
        r.years.forEach((y) => console.log(`第${y.year}年 易主${y.captured} 結盟${y.alliances} 叛變${y.defections} 最大勢力 ${y.maxNation}(${y.maxCities}城) 存活${y.alive}`));
        console.log('滅亡', r.eliminated.length ? r.eliminated.map((e) => `${e.nation}@第${Math.floor(e.season / 4) + 1}年${['春', '夏', '秋', '冬'][e.season % 4]}`).join('、') : '無');
        console.log('總計', JSON.stringify(r.totals), '終局城數', JSON.stringify(r.final));
    });
}
