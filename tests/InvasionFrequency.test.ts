/**
 * InvasionFrequency — 諸侯來攻頻率（總PM 20261228-0010）。走真的 GameSession._tickRivals，規則寫在哪一層都量得到。
 * 交情是測試注入（每季結算前把所有勢力改成指定值），掠奪與年終守城不在這裡算（等總PM 裁）。
 * 預設只跑冒煙；INVASION_ASSERT=1 才斷言規則：-20 以下一年最多 2 次、-19～0 最多 1 次、大於 0 不來、第一年不來、不連兩季。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';

const ASSERT = process.env.INVASION_ASSERT === '1';
const SEEDS = ASSERT ? Number(process.env.INVASION_SEEDS || 50) : 1;
const YEARS = ASSERT ? 10 : 2;
const RELATIONS = ASSERT ? [-100, -60, -40, -21, -20, -19, -10, 0, 5, 30, 80] : [-60];

const yearCap = (rel: number): number => (rel <= -20 ? 2 : rel <= 0 ? 1 : 0);

function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

interface Row { maxYear: number; year1: number; backToBack: number; total: number }

function measure(rel: number, atWar: boolean): Row {
    const row: Row = { maxYear: 0, year1: 0, backToBack: 0, total: 0 };
    for (let seed = 1; seed <= SEEDS; seed++) {
        const session = new GameSession() as any;
        session.setRandomSource(seeded(seed * 7919));
        session._rivals = createRivalWorld();
        let prev = false;
        let inYear = 0;
        for (let season = 0; season < YEARS * 4; season++) {
            session._clock.advanceSeason();
            const world = session._rivals as RivalWorld;
            session._rivals = { ...world, nations: world.nations.map((n) => ({ ...n, relation: rel, atWar })) };
            session._military = { ...session._military, cityTroops: 3000, food: 2000 };
            const n = (session._tickRivals() as unknown[]).length;
            row.total += n;
            inYear += n;
            if (session.gameTime.currentYear === 1) row.year1 += n;
            if (n > 0 && prev) row.backToBack++;
            if (n > 1) row.backToBack++; // 同一季兩家一起來也算連著打
            prev = n > 0;
            if (session.gameTime.currentSeason === 4 || season === YEARS * 4 - 1) {
                row.maxYear = Math.max(row.maxYear, inYear);
                inYear = 0;
            }
        }
    }
    return row;
}

export function createInvasionFrequencySuite(): TestSuite {
    const suite = new TestSuite('InvasionFrequency（來攻頻率）');
    for (const atWar of [false, true]) {
        for (const rel of RELATIONS) {
            suite.test(`交情 ${rel}${atWar ? '、交戰中' : ''}${ASSERT ? `：一年最多 ${yearCap(rel)} 次` : '（冒煙）'}`, () => {
                const r = measure(rel, atWar);
                if (!ASSERT) { assert.isTrue(r.total >= 0); return; }
                const seen = `單年最多 ${r.maxYear}、第一年 ${r.year1}、連兩季 ${r.backToBack}、共 ${r.total}`;
                assert.isTrue(r.maxYear <= yearCap(rel), seen);
                assert.equals(0, r.year1, seen);
                assert.equals(0, r.backToBack, seen);
            });
        }
    }
    return suite;
}
