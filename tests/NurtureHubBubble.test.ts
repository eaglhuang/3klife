/**
 * NurtureHubBubble.test.ts — 培育院段內「同一時間只顯示一句」：
 * 有狀態條或鎖定說明的段，不再帶 NPC 氣泡，避免兩個對話框上下互疊（直屏 390x844 學府、支援卡、敬請期待）。
 */
import { assert, TestSuite } from './TestRunner';
import { buildNurtureHubView, type NurtureHubInput } from '../assets/scripts/ui/core/NurtureHubModel';

const input = (extra: Partial<NurtureHubInput> = {}): NurtureHubInput => ({
    unveilCount: 0, academyTurn: null, shrineReady: false, lockTitle: () => '', ...extra,
});

type Cond = { key?: string; args?: string[]; zhTW?: string };
const condOf = (gate: unknown): Cond | undefined => (gate as { kind?: string; condition?: Cond } | undefined)?.kind === 'locked'
    ? (gate as { condition?: Cond }).condition : undefined;

const sectionOf = (view: ReturnType<typeof buildNurtureHubView>, id: string) => {
    const found = view.sections.find((s) => s.id === id);
    if (!found) throw new Error(`no section ${id}`);
    return found;
};

export function createNurtureHubBubbleSuite(): TestSuite {
    const suite = new TestSuite('NurtureHubBubble (培育院段內只顯示一句)');

    suite.test('學府明年春天才開：只顯示「明年春天開放」，不帶「明年春天見！」氣泡', () => {
        const view = buildNurtureHubView(input({ academyNextYear: true }), 0);
        const academy = sectionOf(view, 'academy');
        assert.equals('ui.hub.nurture.academy_next_year', condOf(academy.gate)?.key ?? '', 'gate');
        assert.equals(undefined, academy.people?.[0]?.bubble, 'bubble');
    });

    suite.test('支援卡鎖住：只顯示開放條件，不帶「升了官再來找我」氣泡', () => {
        const view = buildNurtureHubView(input({ lockTitle: (a) => (a === 'supportCard' ? '縣府佐官' : '') }), 0);
        const support = sectionOf(view, 'supportCard');
        const cond = condOf(support.gate);
        assert.equals('ui.hub.nurture.locked', cond?.key ?? '', 'gate key');
        assert.equals('縣府佐官', cond?.args?.[0] ?? '', 'gate arg');
        assert.equals(undefined, support.people?.[0]?.bubble, 'bubble');
    });

    suite.test('敬請期待有「雲霧施工中」狀態條：不帶「還在蓋，別催～」氣泡', () => {
        const view = buildNurtureHubView(input(), 0);
        const coming = sectionOf(view, 'coming');
        assert.equals('雲霧施工中', (coming.entrances[0].status?.text as { zhTW?: string } | undefined)?.zhTW ?? '', 'status');
        assert.equals(undefined, coming.people?.[0]?.bubble, 'bubble');
    });

    suite.test('沒有狀態條或鎖定的段保留 NPC 氣泡（不擴大影響）', () => {
        const view = buildNurtureHubView(input(), 0);
        assert.isTrue(!!sectionOf(view, 'academy').people?.[0]?.bubble, 'academy open');
        assert.isTrue(!!sectionOf(view, 'relationGraph').people?.[0]?.bubble, 'relation');
    });

    suite.test('任一段同時只有一種：狀態條／鎖定說明，或 NPC 氣泡，不會兩者都有', () => {
        const view = buildNurtureHubView(input({ unveilCount: 1, academyTurn: 2, shrineReady: true, academyNextYear: false, lockTitle: (a) => (a === 'supportCard' ? '縣府佐官' : '') }), 0);
        for (const section of view.sections) {
            const strip = !!section.gate || !!section.entrances.some((e) => !!e.status);
            const bubble = !!section.people?.some((p) => !!p.bubble);
            assert.isTrue(!(strip && bubble), section.id);
        }
    });

    return suite;
}
