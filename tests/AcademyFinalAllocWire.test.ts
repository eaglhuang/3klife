/**
 * AcademyFinalAllocWire.test.ts — 期末加點接進結業流程（PROG-2-12508）
 */
import { TestSuite, assert } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { adjustFinalAlloc } from '../assets/scripts/core/systems/nurture/AcademyFinalAllocation';
import {
    applyFinalAllocToGeneral,
    finalAllocStateFor,
} from '../assets/scripts/core/systems/nurture/AcademyFinalAllocApply';
import { createKnowledgeLedger, earnKnowledge } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { AcademyFinalAllocFlow, ACADEMY_FINAL_ALLOC_WIRE_I18N_KEYS, fillParams } from '../assets/scripts/ui/core/AcademyFinalAllocFlow';
import { applyOugiFallback, resolveOugiFor, generalStatsOf } from '../assets/scripts/core/systems/nurture/AcademyFinalAllocApply';
import { grantNextExclusiveUltimate } from '../assets/scripts/core/systems/UltimateSlotUnlock';
import { AcademyGraduationController } from '../assets/scripts/ui/core/AcademyGraduationController';
import partZhTW from '../assets/resources/i18n/parts/ACADFINALWIRE.zh-TW.json';
import partZhCN from '../assets/resources/i18n/parts/ACADFINALWIRE.zh-CN.json';
import partJa from '../assets/resources/i18n/parts/ACADFINALWIRE.ja.json';
import partEn from '../assets/resources/i18n/parts/ACADFINALWIRE.en.json';

function ledgerOf(n: number) {
    const r = earnKnowledge(createKnowledgeLedger(), 'course', n);
    if (!r.ok) throw new Error('ledger');
    return r.ledger;
}

function makeGeneral(points: number, extra: Partial<GeneralConfig> = {}): GeneralConfig {
    return {
        id: 'g1', name: '測試', str: 50, lea: 40, int: 30, pol: 20, cha: 10,
        academyKnowledgeLedger: ledgerOf(points),
        ...extra,
    } as unknown as GeneralConfig;
}

export function createAcademyFinalAllocWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyFinalAllocWire (期末加點接結業)');

    suite.test('套用到武將：五維加上、帳本扣點、詳情來源同步', () => {
        const g = makeGeneral(20);
        let s = finalAllocStateFor(g);
        assert.equals(20, s.totalPoints);
        s = adjustFinalAlloc(s, 'str', 5);
        s = adjustFinalAlloc(s, 'cha', 3);
        const out = applyFinalAllocToGeneral(g, s, 'B');
        const rec = out.general as unknown as Record<string, number>;
        assert.equals(55, rec.str);
        assert.equals(13, rec.cha);
        assert.equals(30, rec.int);
        assert.equals(12, out.general.academyKnowledgeLedger!.balance);
        assert.equals(8, out.spent);
        const layers = out.general.dualLayerStats as unknown as Record<string, { prowess: number }>;
        assert.equals(55, layers.str.prowess);
        assert.equals(50, (g as unknown as Record<string, number>).str, '原物件不變');
    });

    suite.test('單項上限 30：給 99 點也只加 30', () => {
        const g = makeGeneral(99);
        const s = adjustFinalAlloc(finalAllocStateFor(g), 'lea', 99);
        const out = applyFinalAllocToGeneral(g, s, 'C');
        assert.equals(70, (out.general as unknown as Record<string, number>).lea);
        assert.equals(69, out.general.academyKnowledgeLedger!.balance);
    });

    suite.test('評級不足不給奧義', () => {
        const g = makeGeneral(0, { skillId: 'innate_x' });
        const out = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'B');
        assert.equals(false, out.ougi.unlocked);
        assert.equals('grade_too_low', out.ougi.reason);
        assert.equals(null, out.innateUpgradeSkillId);
        assert.equals(false, out.ougiApplied);
    });

    suite.test('評級 A：有固有就交給技能 API 升級（不直接改技能持有）', () => {
        const g = makeGeneral(0, { skillId: 'innate_x' });
        const out = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'A');
        assert.equals('innate_upgrade', out.ougi.kind);
        assert.equals('innate_x', out.innateUpgradeSkillId);
        assert.equals(undefined, out.general.skillMeta);
    });

    suite.test('評級 S、無固有：專屬奧義欄解鎖', () => {
        const g = makeGeneral(0, { ultimateSlots: [{ slot: 1, ultimateId: 'ex_1', unlockReincarnation: 3, isExclusive: true }] });
        const out = applyFinalAllocToGeneral(g, finalAllocStateFor(g), 'S', grantNextExclusiveUltimate);
        assert.equals('exclusive_skill', out.ougi.kind);
        assert.equals(true, out.general.ultimateSlots![0].isUnlocked);
        assert.equals(true, out.ougiApplied);
        const again = applyFinalAllocToGeneral(out.general, finalAllocStateFor(out.general), 'S', grantNextExclusiveUltimate);
        assert.equals(false, again.ougiApplied, '重入不重給');
    });

    suite.test('點沒分完按確定先提醒，再按才結束；分完直接結束', () => {
        const g = makeGeneral(3);
        const flow = new AcademyFinalAllocFlow(generalStatsOf(g), finalAllocStateFor(g), resolveOugiFor(g, 'C'));
        flow.add('str', 1);
        assert.equals('warn', flow.confirm());
        assert.equals(true, flow.warning);
        flow.cancelWarning();
        assert.equals('warn', flow.confirm());
        assert.equals('done', flow.confirm());
        assert.equals(1, flow.state.alloc.str);
        const flow2 = new AcademyFinalAllocFlow(generalStatsOf(g), finalAllocStateFor(g), resolveOugiFor(g, 'C'));
        flow2.add('int', 3);
        assert.equals('done', flow2.confirm());
        assert.equals('還有 2 點', fillParams('還有 {remaining} 點', { remaining: 2 }));
    });

    suite.test('結業控制器：先跑期末加點，結算窗用加點後的武將', async () => {
        const g = makeGeneral(5);
        let allocCalled = 0;
        let seen: GeneralConfig | null = null;
        const node = { active: false };
        const ctrl = new AcademyGraduationController({
            mountHost: async () => ({ node, binder: { setTexts: () => undefined, setActives: () => undefined } }) as never,
            graduate: async () => ({ general: g, grade: 'A', statTotal: 150, newTactics: [], traits: [] }) as never,
            view: () => ({ lookup: (k: string) => k, tacticName: (id: string) => id }) as never,
            toast: () => undefined,
            finalAlloc: async (r) => { allocCalled++; return { ...r.general, str: 99 } as unknown as GeneralConfig; },
            onSequence: (r) => { seen = r.general; },
        });
        await ctrl.mount();
        const res = await ctrl.show('g1', { childId: 'g1', graduated: true } as never);
        assert.isTrue(!!res);
        assert.equals(1, allocCalled);
        assert.equals(99, (seen as unknown as Record<string, number>).str);
    });

    suite.test('固有升不了改給專屬奧義；兩者都沒有回 false', () => {
        const g = makeGeneral(0, { skillId: 'innate_x', ultimateSlots: [{ slot: 1, ultimateId: 'ex_1', unlockReincarnation: 3, isExclusive: true }] });
        const fb = applyOugiFallback(g, grantNextExclusiveUltimate);
        assert.equals(true, fb.applied);
        assert.equals('ex_1', fb.skillId);
        assert.equals(true, fb.general.ultimateSlots![0].isUnlocked);
        assert.equals(false, applyOugiFallback(makeGeneral(0, { skillId: 'innate_x' }), grantNextExclusiveUltimate).applied);
    });

    suite.test('四語都有提醒文字鍵', () => {
        const parts: Record<string, Record<string, string>> = { 'zh-TW': partZhTW, 'zh-CN': partZhCN, ja: partJa, en: partEn };
        for (const lang of Object.keys(parts)) {
            for (const key of ACADEMY_FINAL_ALLOC_WIRE_I18N_KEYS) assert.isTrue(!!parts[lang][key], `${lang} 缺 ${key}`);
        }
    });

    return suite;
}
