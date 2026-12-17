import { assert, TestSuite } from './TestRunner';
import { DISPOSAL_OPTIONS, PRISONER_DISPOSAL_SWITCH, PRISONER_DISPOSAL_TEXT, prisonerDisposalView, type DisposalInput, type DisposalT } from '../assets/scripts/ui/coreux/PrisonerDisposalModel';

/** 測試用翻譯：直接用繁中備援，代入 {n} */
const zh: DisposalT = (_key, fallback, ...args) => fallback.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));

const base = (over: Partial<DisposalInput> = {}): DisposalInput => ({
    name: '俘虜甲', status: '曹軍 · 步兵', speech: '', recruitRate: 45, ransomAvailable: true, ransomGold: 300, nationName: '魏', ransomRelationGain: 10, ...over,
});

export function createPrisonerDisposalSuite(): TestSuite {
    const suite = new TestSuite('PrisonerDisposalModel');

    suite.test('三個選項順序固定：放走、招降、換贖金', () => {
        assert.equals(JSON.stringify(['release', 'recruit', 'ransom']), JSON.stringify([...DISPOSAL_OPTIONS]));
        const v = prisonerDisposalView(base(), null, zh);
        assert.equals(JSON.stringify(['release', 'recruit', 'ransom']), JSON.stringify(v.options.map(o => o.id)));
    });

    suite.test('沒選時金鈕灰、顯示先選一個', () => {
        const v = prisonerDisposalView(base(), null, zh);
        assert.equals(v.actionEnabled, false);
        assert.equals(v.selected, null);
        assert.equals(v.actionLabel, PRISONER_DISPOSAL_TEXT['prisonDisposal.btn.pick_first']);
    });

    suite.test('招降：不需再確認，成功率顯示', () => {
        const v = prisonerDisposalView(base(), 'recruit', zh);
        assert.equals(v.actionEnabled, true);
        assert.equals(v.selected, 'recruit');
        assert.equals(v.options.find(o => o.id === 'recruit')?.confirmNeeded, false);
        assert.equals(v.options.find(o => o.id === 'recruit')?.sub, '成功 45%　失敗就不再試');
    });

    suite.test('放走、換贖金按下前要再確認', () => {
        const v = prisonerDisposalView(base(), 'release', zh);
        assert.equals(v.options.find(o => o.id === 'release')?.confirmNeeded, true);
        assert.equals(v.hint, PRISONER_DISPOSAL_TEXT['prisonDisposal.hint.confirm']);
        const r = prisonerDisposalView(base(), 'ransom', zh);
        assert.equals(r.options.find(o => o.id === 'ransom')?.confirmNeeded, true);
    });

    suite.test('原勢力不在時換贖金不可選，選了也不能按', () => {
        const v = prisonerDisposalView(base({ ransomAvailable: false }), 'ransom', zh);
        const ransom = v.options.find(o => o.id === 'ransom');
        assert.equals(ransom?.enabled, false);
        assert.equals(ransom?.sub, PRISONER_DISPOSAL_TEXT['prisonDisposal.sub.ransom_none']);
        assert.equals(v.actionEnabled, false);
        assert.equals(v.selected, null);
    });

    suite.test('換贖金文字代入黃金、勢力、交情', () => {
        const v = prisonerDisposalView(base(), null, zh);
        assert.equals(v.options.find(o => o.id === 'ransom')?.sub, '黃金 +300、和魏交情 +10');
    });

    suite.test('沒有招降成功率時不顯示百分比', () => {
        const v = prisonerDisposalView(base({ recruitRate: null }), null, zh);
        assert.equals(v.options.find(o => o.id === 'recruit')?.sub, PRISONER_DISPOSAL_TEXT['prisonDisposal.sub.recruit_norate']);
    });

    suite.test('開關預設關', () => {
        assert.equals(PRISONER_DISPOSAL_SWITCH.enabled, false);
    });

    return suite;
}
