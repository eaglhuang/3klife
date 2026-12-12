/**
 * LifeSwornModel 測試（生活圈結拜按鈕條件、儀式行、名單；規則直接用 SwornPact）
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/LifeSwornModel.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import { swornEntryState, swornRiteLines, swornRosterRows, type SwornEntryContext } from '../assets/scripts/ui/life/LifeSwornModel';
import { emptySwornState, formPact, severTies } from '../assets/scripts/core/systems/SwornPact';
import { DEFAULT_OATH_CONFIG } from '../assets/scripts/core/systems/OathConfig';

const t = (key: string, ...args: string[]): string => [key, ...args].join('|');
const nameOf = (id: string): string => id.toUpperCase();

function ctx(partial: Partial<SwornEntryContext>): SwornEntryContext {
    return { leadId: 'a', targetId: 'b', state: emptySwornState(), config: DEFAULT_OATH_CONFIG, pairAffinity: () => 80, nameOf, ...partial };
}

export function createLifeSwornModelSuite(): TestSuite {
    const suite = new TestSuite('LifeSwornModel (生活圈結拜)');

    suite.test('條件足夠時按鈕可按', () => {
        const r = swornEntryState(ctx({}), t);
        assert.equals(true, r.enabled);
        assert.equals('', r.hint);
    });

    suite.test('沒有主將、點到自己、好感不足都灰色且有說明', () => {
        assert.equals('life.sworn.hint.no_lead', swornEntryState(ctx({ leadId: null }), t).hint);
        assert.equals('life.sworn.hint.self', swornEntryState(ctx({ targetId: 'a' }), t).hint);
        const low = swornEntryState(ctx({ pairAffinity: () => 10 }), t);
        assert.equals(false, low.enabled);
        assert.equals(`life.sworn.hint.affinity|${DEFAULT_OATH_CONFIG.affinityThreshold}|10`, low.hint);
    });

    suite.test('已結拜、已在其他盟約、割袍斷義後的說明', () => {
        const pact = formPact(emptySwornState(), ['a', 'b'], 1, () => 100, DEFAULT_OATH_CONFIG);
        assert.equals(true, pact.ok);
        if (!pact.ok) return;
        assert.equals('life.sworn.hint.already|B', swornEntryState(ctx({ state: pact.state }), t).hint);
        assert.equals('life.sworn.hint.in_pact|A', swornEntryState(ctx({ targetId: 'c', state: pact.state }), t).hint);
        const cut = severTies(pact.state, 'a', 'b', 2, DEFAULT_OATH_CONFIG);
        assert.equals(true, cut.ok);
        if (!cut.ok) return;
        assert.equals('life.sworn.hint.severed|B', swornEntryState(ctx({ state: cut.state }), t).hint);
    });

    suite.test('儀式三行與名單：割袍瓦解的盟約不列', () => {
        assert.equals(3, swornRiteLines('甲', '乙', t).length);
        const p1 = formPact(emptySwornState(), ['a', 'b'], 1, () => 100, DEFAULT_OATH_CONFIG);
        if (!p1.ok) { assert.equals(true, false); return; }
        assert.equals(1, swornRosterRows(p1.state, nameOf, t).length);
        assert.equals('life.sworn.roster.row|A、B', swornRosterRows(p1.state, nameOf, t)[0]);
        const cut = severTies(p1.state, 'a', 'b', 2, DEFAULT_OATH_CONFIG);
        if (cut.ok) assert.equals(0, swornRosterRows(cut.state, nameOf, t).length);
    });

    return suite;
}

if (require.main === module) {
    createLifeSwornModelSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                console.log(`[${r.passed ? 'PASS' : 'FAIL'}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
