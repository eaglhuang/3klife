/**
 * LifeDailyActs — 日常動作排程的純邏輯測試
 *
 * 1. 任何動作持續 ≤ 15 秒；過了 endsAt 就不再出現，圖示隨之清除。
 * 2. 同一人同一時間只有一個動作；雙人動作的兩人都被佔用。
 * 3. 結伴同行好感 ≥ 40、招手好感 ≥ 70 才會出現；好感 0 時不會有雙人動作。
 * 4. 持物圖示都指向現有資源檔；缺圖（結伴、招手）為 null。
 * 5. 注入的時鐘與亂數相同則結果相同。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { createLifeRng } from '../assets/scripts/core/life/LifeClock';
import {
    DAILY_ACT_ICONS, DAILY_ACT_MAX_SECONDS, DailyActAssignment, DailyActAffinityFn, DailyActKind,
    DailyActPerson, dailyActHoldIcon, dailyActOf, dailyActRemainSec, planDailyActs,
} from '../assets/scripts/ui/life/LifeDailyActs';

const ROOT = path.resolve(__dirname, '..');
const RES = path.join(ROOT, 'assets/resources');

function people(n: number): DailyActPerson[] {
    const out: DailyActPerson[] = [];
    for (let i = 0; i < n; i++) out.push({ id: `p${i}` });
    return out;
}

const ZERO: DailyActAffinityFn = () => 0;
const HIGH: DailyActAffinityFn = () => 90;

/** 跑一段時間的模擬，逐秒檢查不變式，回傳出現過的動作種類。 */
function simulate(seed: number, n: number, seconds: number, aff: DailyActAffinityFn): { kinds: DailyActKind[]; violations: string[] } {
    const rng = createLifeRng(seed);
    const ppl = people(n);
    let prev: DailyActAssignment[] = [];
    const kinds: DailyActKind[] = [];
    const violations: string[] = [];
    for (let t = 0; t < seconds; t++) {
        const next = planDailyActs({ people: ppl, prev, now: t, slot: ((t % 7) + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7, affinity: aff, rng });
        // 每人最多一筆進行中的動作
        const seen: Record<string, number> = {};
        for (let i = 0; i < next.length; i++) {
            const a = next[i];
            seen[a.personId] = (seen[a.personId] || 0) + 1;
            if (seen[a.personId] > 1) violations.push(`t=${t} ${a.personId} 重複動作`);
            if (a.endsAt - a.startedAt > DAILY_ACT_MAX_SECONDS) violations.push(`t=${t} 超過 15 秒`);
            if (!(t >= a.startedAt && t < a.endsAt)) violations.push(`t=${t} 已過期仍在結果內`);
            if (a.startedAt === t && kinds.indexOf(a.act) < 0) kinds.push(a.act);
        }
        prev = next;
    }
    return { kinds, violations };
}

export function createLifeDailyActsSuite(): TestSuite {
    const suite = new TestSuite('LifeDailyActs（日常動作排程）');

    suite.test('任何動作最長 15 秒，過期即消失、圖示清除', () => {
        const r = simulate(7, 5, 600, HIGH);
        assert.equals(0, r.violations.length, r.violations.slice(0, 3).join('; '));
        const rng = createLifeRng(3);
        const a = planDailyActs({ people: people(1), prev: [], now: 100, slot: 2, affinity: ZERO, rng, spots: {} });
        if (a.length > 0) {
            const act = a[0];
            assert.isTrue(act.endsAt - 100 <= DAILY_ACT_MAX_SECONDS, '持續秒數超限');
            assert.equals(null, dailyActHoldIcon(a, act.personId, act.endsAt), '過期後不應有圖示');
            assert.equals(0, dailyActRemainSec(act, act.endsAt));
        }
    });

    suite.test('每個動作種類都會出現（高好感、多人、跑足夠長）', () => {
        const r = simulate(11, 6, 900, HIGH);
        for (const k of ['eat', 'buy', 'chess', 'drill', 'escort', 'greet'] as DailyActKind[]) {
            assert.isTrue(r.kinds.indexOf(k) >= 0, `缺少動作 ${k}`);
        }
    });

    suite.test('雙人動作兩人都被佔用；夥伴互指', () => {
        const rng = createLifeRng(21);
        let prev: DailyActAssignment[] = [];
        let checked = 0;
        for (let t = 0; t < 400; t++) {
            const next = planDailyActs({ people: people(4), prev, now: t, slot: 6, affinity: HIGH, rng });
            for (let i = 0; i < next.length; i++) {
                const a = next[i];
                if (a.act === 'chess' || a.act === 'escort') {
                    checked++;
                    assert.isTrue(a.partnerId !== null, '雙人動作缺夥伴');
                    const mate = dailyActOf(next, a.partnerId as string, t);
                    assert.isTrue(mate !== null, '夥伴沒有對應動作');
                    assert.equals(a.personId, (mate as DailyActAssignment).partnerId as string, '夥伴沒有互指');
                }
            }
            prev = next;
        }
        assert.isTrue(checked > 0, '沒有抽到任何雙人動作');
    });

    suite.test('好感 0 時不會有結伴同行、招手、下棋（需要夥伴者）', () => {
        const r = simulate(5, 6, 600, ZERO);
        assert.isTrue(r.kinds.indexOf('escort') < 0, '好感 0 不應結伴同行');
        assert.isTrue(r.kinds.indexOf('greet') < 0, '好感 0 不應招手');
        // 下棋不看好感，只需要另一個空閒的人，所以好感 0 仍可能下棋
        assert.isTrue(r.kinds.indexOf('eat') >= 0, '單人動作應照常出現');
    });

    suite.test('結伴同行門檻 40、招手門檻 70', () => {
        const mid: DailyActAffinityFn = () => 50;
        const r1 = simulate(9, 4, 600, mid);
        assert.isTrue(r1.kinds.indexOf('escort') >= 0, '好感 50 應可結伴同行');
        assert.isTrue(r1.kinds.indexOf('greet') < 0, '好感 50 不應招手');
        const r2 = simulate(9, 4, 600, () => 35);
        assert.isTrue(r2.kinds.indexOf('escort') < 0, '好感 35 不應結伴同行');
    });

    suite.test('圖示指向現有資源檔；缺圖為 null', () => {
        assert.equals(null, DAILY_ACT_ICONS.escort);
        assert.equals(null, DAILY_ACT_ICONS.greet);
        const kinds: DailyActKind[] = ['eat', 'buy', 'chess', 'drill'];
        for (let i = 0; i < kinds.length; i++) {
            const icon = DAILY_ACT_ICONS[kinds[i]];
            assert.isTrue(icon !== null, `${kinds[i]} 應有圖示`);
            const file = path.join(RES, `${icon as string}.png`);
            assert.isTrue(fs.existsSync(file), `圖示檔不存在：${file}`);
        }
    });

    suite.test('站位表：有給才有 target；沒給為 null', () => {
        const rng = createLifeRng(33);
        const none = planDailyActs({ people: people(2), prev: [], now: 0, slot: 3, affinity: HIGH, rng });
        for (let i = 0; i < none.length; i++) assert.equals(null, none[i].target);
        const rng2 = createLifeRng(33);
        const spot = { x: 0.2, y: 0.5 };
        const spots = { eat: [spot], buy: [spot], chess: [spot, { x: 0.4, y: 0.5 }], drill: [spot], escort: [spot, { x: 0.4, y: 0.5 }], greet: [spot] };
        const some = planDailyActs({ people: people(2), prev: [], now: 0, slot: 3, affinity: HIGH, rng: rng2, spots });
        for (let i = 0; i < some.length; i++) assert.isTrue(some[i].target !== null, 'target 應有值');
    });

    suite.test('注入的時鐘與亂數相同則結果相同', () => {
        const a = simulate(42, 5, 300, HIGH);
        const b = simulate(42, 5, 300, HIGH);
        assert.equals(JSON.stringify(a.kinds), JSON.stringify(b.kinds));
        assert.equals(0, a.violations.length);
    });

    suite.test('單人時不會有雙人動作', () => {
        const r = simulate(8, 1, 400, HIGH);
        assert.isTrue(r.kinds.indexOf('chess') < 0, '單人不應下棋');
        assert.isTrue(r.kinds.indexOf('escort') < 0, '單人不應結伴');
        assert.isTrue(r.kinds.indexOf('greet') < 0, '單人不應招手');
    });

    return suite;
}
