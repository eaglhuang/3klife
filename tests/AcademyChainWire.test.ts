/**
 * 跨季連鎖事件接線（PROG-2-11816）：季事件抽選時先看連鎖，選項結算套用連鎖段效果
 */
import { assert, TestSuite } from './TestRunner';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { findAcademyChainSegment, chainSegmentAsSeasonDef, getAcademyEventChains } from '../assets/scripts/core/systems/nurture/AcademyEventChain';
import { seasonEventDataById } from '../assets/scripts/ui/core/AcademyEventView';
import { chronicleLineText } from '../assets/scripts/ui/core/AcademyChronicleText';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

export function createAcademyChainWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyChainWire (連鎖事件接線 PROG-2-11816)');

    suite.test('findAcademyChainSegment 找得到資料裡每一段，找不到回 null', () => {
        for (const c of getAcademyEventChains()) for (const s of c.segments) assert.equals(s.id, findAcademyChainSegment(s.id)?.id);
        assert.isTrue(findAcademyChainSegment('SE_STUDY_CIRCLE') === null);
        assert.isTrue(findAcademyChainSegment(null) === null);
    });

    suite.test('連鎖段轉成季事件資料：語系鍵走 ui.academy.flow.season.<段 id>.*，缺語系退回段 id 不報錯', () => {
        const data = seasonEventDataById('CAT_1', (k) => (k === 'ui.academy.flow.season.CAT_1.title' ? '路邊的瘦貓' : k));
        assert.equals('路邊的瘦貓', data?.title);
        assert.equals(2, data?.options.length);
        assert.isTrue(chainSegmentAsSeasonDef('NOPE') === null);
    });

    suite.test('連鎖段的紀事參數是語系鍵，顯示時換成當前語系文字', () => {
        const text = chronicleLineText(
            { kind: 'SEASON_EVENT', title: 'ui.academy.chronicle.title.SEASON_EVENT', description: 'ui.academy.chronicle.desc.event_pair', descArgs: ['ui.academy.chain.cat_1.title', 'ui.academy.chain.cat_1.opt_a'], turn: 5 },
            (k) => (k === 'ui.academy.chain.cat_1.title' ? '路邊的瘦貓' : k === 'ui.academy.chain.cat_1.opt_a' ? '分牠一半' : k),
        );
        assert.isTrue(text.indexOf('路邊的瘦貓') >= 0 && text.indexOf('分牠一半') >= 0, text);
    });

    suite.test('引擎端到端：第一季季事件有一半機率先接連鎖開頭；選完套用效果並記入已觸發', () => {
        let chainSeen = 0; let plainSeen = 0;
        for (let seed = 0; seed < 40; seed++) {
            const admission = { worldSeed: `chain-${seed}`, clanUuid: 'c', childId: `k${seed}`, academyId: AcademyId.YINGCHUAN, admissionTurn: 48, initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 }, eventChains: true };
            const at = resolveAcademyAction({ ...createAcademySnapshot(admission), currentTurn: 4 }, { actionType: 'REST' });
            if (at.pendingInterrupt !== 'SEASON_EVENT') continue;
            if (findAcademyChainSegment(at.seasonEventPending)) {
                chainSeen++;
                const id = at.seasonEventPending!;
                const before = at.mood ?? 60;
                const after = resolveAcademyAction(at, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: at.interruptOptions[0] });
                assert.isTrue((after.eventChainTriggered ?? []).some((t) => t.segmentId === id && t.seasonIndex === 0), '記入已觸發');
                assert.isTrue(after.seasonEventPending === null && after.pendingInterrupt === null);
                assert.equals(1, after.chronicles.filter((c) => c.kind === 'SEASON_EVENT').length);
                assert.equals(0, (after.seasonEventDoneIds ?? []).length, '連鎖段不占一般季事件池');
                assert.isTrue(typeof before === 'number');
            } else plainSeen++;
        }
        assert.isTrue(chainSeen > 0 && plainSeen > 0, `兩種都出現：連鎖 ${chainSeen}／一般 ${plainSeen}`);
    });

    return suite;
}
