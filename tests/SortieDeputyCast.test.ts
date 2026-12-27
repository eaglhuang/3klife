/** SortieDeputyCast.test.ts — 編隊頁副將招式提示（純邏輯）：缺項不顯示、兩項都沒有顯示無可施放招式、未實作招式不算、主戰法排除 */
import { deputyCastLineOf, deputyCastNamesOf, type DeputyCastSources } from '../assets/scripts/ui/core/SortieDeputyCast';
import { TestSuite, assert } from './TestRunner';

const sources = (over: Partial<DeputyCastSources> = {}): DeputyCastSources => ({
    tactics: new Map(),
    ultimates: new Map(),
    primaryTacticId: null,
    skillName: (_id, fb) => fb,
    ultimateName: (_id, fb) => fb,
    ...over,
});
const deputy = (extra: Record<string, unknown> = {}) => ({ id: 'd', name: 'D', tacticSlots: [], ...extra }) as never;

export function createSortieDeputyCastSuite(): TestSuite {
    const suite = new TestSuite('SortieDeputyCast (副將招式提示)');

    suite.test('兩項都沒有 → 無可施放招式', () => {
        assert.equals('無可施放招式', deputyCastLineOf({ ultimate: null, tactic: null }));
    });
    suite.test('只有奧義／只有戰法：缺的那項不顯示', () => {
        assert.equals('奧義：火球', deputyCastLineOf({ ultimate: '火球', tactic: null }));
        assert.equals('戰法：伏兵', deputyCastLineOf({ ultimate: null, tactic: '伏兵' }));
    });
    suite.test('兩項都有：奧義在前，以「｜」分隔', () => {
        assert.equals('奧義：火球｜戰法：伏兵', deputyCastLineOf({ ultimate: '火球', tactic: '伏兵' }));
    });
    suite.test('查不到翻譯（回 key）時用中文後備字', () => {
        assert.equals('奧義：火球', deputyCastLineOf({ ultimate: '火球', tactic: null }, (k) => k));
    });
    suite.test('沒有奧義槽、沒有底排主動技 → 奧義退回通用奧義（與戰場同規則），戰法為 null', () => {
        const names = deputyCastNamesOf(deputy(), sources());
        assert.equals('generic-all-out-charge', names.ultimate);
        assert.equals(null, names.tactic);
    });
    suite.test('查無 profile 的戰法維持可施放（與戰場 isBattleSkillImplemented 同規則）', () => {
        const src = sources({
            tactics: new Map([['T1', { id: 'T1', displayName: '伏兵', activeSlot: true, battleSkillId: '__not_implemented__', targetMode: 'self' } as never]]),
        });
        const names = deputyCastNamesOf(deputy({ tacticSlots: [{ tacticId: 'T1' }] }), src);
        assert.equals('伏兵', names.tactic);
    });
    suite.test('主戰法排除：副將槽裡與主將主戰法同一張的不算', () => {
        const src = sources({
            primaryTacticId: 'T1',
            tactics: new Map([['T1', { id: 'T1', displayName: '伏兵', activeSlot: true, battleSkillId: '__not_implemented__', targetMode: 'self' } as never]]),
        });
        assert.equals(null, deputyCastNamesOf(deputy({ tacticSlots: [{ tacticId: 'T1' }] }), src).tactic);
        assert.equals('伏兵', deputyCastNamesOf(deputy({ tacticSlots: [{ tacticId: 'T1' }] }), { ...src, primaryTacticId: null }).tactic);
    });
    return suite;
}
