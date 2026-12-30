/**
 * AcademyLineageSim — 學府 3 代傳承模擬（走真實 GameSession.graduateFromAcademy）。
 * 第 1 代結業 → 第 2 代（父＝第 1 代）→ 第 3 代（父＝第 2 代），每代用學府模擬器真的跑完 36 回合。
 * 用法：LINEAGE_SEEDS=30 LINEAGE_OUT=<檔> npx ts-node ... tests/AcademyLineageSim.ts
 * 檔名不是 *.test.ts，不會被 run-cli 自動執行；單元測試入口見 tests/AcademyLineageSim.test.ts。
 */
import * as fs from 'fs';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';
import { graduationTitleIdOf } from '../assets/scripts/core/systems/nurture/AcademyGraduationTitle';
import { resolveHeirOrigin } from '../assets/scripts/core/systems/nurture/AcademyHeirOrigin';
import { ACADEMY_STAT_CAP, ACADEMY_STAT_KEYS, ACADEMY_STAT_TOTAL_CAP, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { ALL_MECHANICS_ON, SIM_STYLES, runOne, simStarts } from './AcademyPlaySim';

type FactorRec = { color: string; key: string; stars: number };
const ORIGINS = ['noble', 'scholar', 'farmer'];

export interface LineageGenReport {
    gen: number;
    id: string;
    grade: string | null;
    factors: FactorRec[];
    granted: Array<{ id: string; stars: number; upgrade: boolean }>;
    generations: Record<string, number>;
    problems: string[];
    stats: Record<string, number>;
    mood: number | undefined;
    ledger: { balance: number; earned: number; spent: number } | null;
    titleId: string | null;
    origin: string | undefined;
}

export interface LineageReport { seed: number; style: string; gens: LineageGenReport[] }

function bad(n: unknown): boolean { return typeof n !== 'number' || !Number.isFinite(n); }

export async function runLineage(seed: number): Promise<LineageReport> {
    const style = SIM_STYLES[seed % SIM_STYLES.length];
    const starts = simStarts(8);
    const ids = [`g1-${seed}`, `g2-${seed}`, `g3-${seed}`];
    const roster: GeneralConfig[] = ids.map((id, i) => ({
        id, name: id, str: 30, lea: 30, int: 30, pol: 30, cha: 30, learnedTraits: [], learnedTactics: [],
        ...(i > 0 ? { fatherId: ids[i - 1], surnameFromId: ids[i - 1], surnameOriginId: ORIGINS[i - 1], primaryOriginId: ORIGINS[i - 1] } : {}),
    } as unknown as GeneralConfig));
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(roster));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0.4);
    const report: LineageReport = { seed, style, gens: [] };
    for (let g = 0; g < 3; g++) {
        const id = ids[g];
        const before = Object.keys(session.roster.find((x) => x.id === id) as object);
        const run = runOne(style, 60, seed * 10 + g, starts[(seed + g) % starts.length], ALL_MECHANICS_ON, true);
        const snap = { ...(run.snapshot as AcademyStateSnapshot), childId: id };
        const res = await session.graduateFromAcademy(id, snap);
        const problems: string[] = [];
        if (!res) { problems.push('graduate 回 null'); continue; }
        const general = session.roster.find((x) => x.id === id) as unknown as GeneralConfig & { academyGraduationFactors?: FactorRec[]; academyFactorGenerations?: Record<string, number>; academyGraduationTitleId?: string };
        const settled = (res as unknown as { snapshot?: AcademyStateSnapshot }).snapshot as AcademyStateSnapshot;
        const reloaded = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(settled)) as AcademyStateSnapshot);
        // 數值健全
        let total = 0;
        for (const k of ACADEMY_STAT_KEYS) {
            const v = (general as unknown as Record<string, number>)[k];
            if (bad(v) || v < 0 || v > ACADEMY_STAT_CAP) problems.push(`五維 ${k}=${v} 超出 0～${ACADEMY_STAT_CAP}`);
            total += v;
        }
        if (total > ACADEMY_STAT_TOTAL_CAP) problems.push(`五維總和 ${total} 超過 ${ACADEMY_STAT_TOTAL_CAP}`);
        const mood = settled.mood;
        if (mood === undefined || bad(mood) || mood < ACADEMY_GROWTH_RULES.mood.min || mood > ACADEMY_GROWTH_RULES.mood.max) problems.push(`心情 ${mood} 超出範圍`);
        const L = settled.knowledgeLedger;
        if (L) {
            if (bad(L.balance) || bad(L.earned) || bad(L.spent) || L.balance < 0 || L.balance !== L.earned - L.spent) problems.push(`學識點帳不平 ${JSON.stringify({ b: L.balance, e: L.earned, s: L.spent })}`);
        }
        const factors = (general.academyGraduationFactors ?? []) as FactorRec[];
        for (const f of factors) if (!Number.isInteger(f.stars) || f.stars < 1 || f.stars > 9) problems.push(`因子星數異常 ${f.color}:${f.key}=${f.stars}`);
        // 舊欄位沒掉
        const after = Object.keys(general as object);
        for (const k of before) if (!after.includes(k)) problems.push(`欄位遺失 ${k}`);
        // 世代與出身（快照存讀往返不丟）
        const gens = reloaded.factorGenerations ?? {};
        for (const [k, v] of Object.entries(gens)) if (!Number.isInteger(v) || v < 2) problems.push(`世代值異常 ${k}=${v}`);
        if (JSON.stringify(reloaded.factorGenerations) !== JSON.stringify(settled.factorGenerations)) problems.push('世代表存讀後不一致');
        const origin = resolveHeirOrigin(reloaded);
        if (g > 0 && origin !== ORIGINS[g - 1]) problems.push(`出身 ${origin} 應為 ${ORIGINS[g - 1]}`);
        if (g === 0 && origin !== undefined) problems.push('第 1 代不該有出身');
        if (g > 0 && reloaded.surnameFromId !== ids[g - 1]) problems.push(`承姓者 ${reloaded.surnameFromId} 應為 ${ids[g - 1]}`);
        const expectTitle = graduationTitleIdOf(res.grade, snap.academyId);
        if (expectTitle && general.academyGraduationTitleId !== expectTitle) problems.push(`結業稱號沒寫進名冊（應為 ${expectTitle}）`);
        // 因子有傳下來：granted 要出現在子嗣身上，世代數對
        const granted: LineageGenReport['granted'] = [];
        if (g > 0) {
            const parent = session.roster.find((x) => x.id === ids[g - 1]) as unknown as { academyGraduationFactors?: FactorRec[]; academyFactorGenerations?: Record<string, number> };
            for (const [key, gen] of Object.entries(gens)) {
                const [color, k] = key.split(':');
                const own = factors.find((f) => f.color === color && f.key === k);
                granted.push({ id: key, stars: own?.stars ?? 0, upgrade: false });
                if (!own) problems.push(`世代表有 ${key}（第 ${gen} 代）但子嗣身上沒有這個因子`);
                const pg = (parent.academyFactorGenerations ?? {})[key] ?? 1;
                if (gen !== pg + 1) problems.push(`${key} 世代 ${gen} 應為父親 ${pg}+1`);
            }
            if ((parent.academyGraduationFactors ?? []).length > 0 && Object.keys(gens).length === 0) {
                problems.push('父親有因子但一個都沒傳下來（可能只是擲骰沒過）');
            }
        }
        report.gens.push({
            gen: g + 1, id, grade: res.grade ?? null, factors, granted, generations: gens, problems,
            stats: Object.fromEntries(ACADEMY_STAT_KEYS.map((k) => [k, (general as unknown as Record<string, number>)[k]])),
            mood, ledger: L ? { balance: L.balance, earned: L.earned, spent: L.spent } : null,
            titleId: general.academyGraduationTitleId ?? null, origin,
        });
    }
    return report;
}

async function main(): Promise<void> {
    const n = Number(process.env.LINEAGE_SEEDS ?? 20);
    const out: LineageReport[] = [];
    for (let s = 1; s <= n; s++) out.push(await runLineage(s));
    const file = process.env.LINEAGE_OUT;
    if (file) fs.writeFileSync(file, JSON.stringify(out, null, 1));
    const probs = new Map<string, number>();
    for (const r of out) for (const g of r.gens) for (const p of g.problems) probs.set(p.replace(/[0-9.]+/g, '#').replace(/g\d-#/g, 'g'), (probs.get(p.replace(/[0-9.]+/g, '#').replace(/g\d-#/g, 'g')) ?? 0) + 1);
    console.log(JSON.stringify({ seeds: n, problems: Object.fromEntries(probs) }, null, 1));
}

if (require.main === module) { void main(); }
