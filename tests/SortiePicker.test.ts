/** SortiePicker.test.ts — the swap-general avatar list: who can be picked, who is already placed, sorting and clearing */
import { assert, TestSuite } from './TestRunner';
import { buildSortiePickCells, lineupAfterPick, type SortiePickCandidate } from '../assets/scripts/ui/core/SortiePicker';
import { SortieSetupController, type SortieSetupDeps } from '../assets/scripts/ui/core/SortieSetupController';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const one = (id: string, lea: number, str: number, int: number, pol: number, cavalry = 'C', eligible = true): SortiePickCandidate =>
    ({ id, name: id, lea, str, int, pol, aptitude: { cavalry }, power: lea + str, rank: pol, eligible, reasonText: eligible ? null : '任務中' });
const ROSTER = [one('fei', 90, 98, 30, 20, 'S'), one('liang', 90, 40, 100, 95), one('yu', 95, 70, 96, 86, 'A'), one('jia', 60, 30, 97, 80, 'B', false)];
const LINEUP = { commander: 'fei', strategist: 'yu', deputy: null };
const ids = (list: readonly { id: string }[]): string => list.map((c) => c.id).join();

function controller() {
    const s = { lead: 'fei' as string | null, strategist: 'yu' as string | null, deputy: null as string | null, reject: false };
    const roster = ROSTER.map((c) => ({ ...c, troopAptitude: { CAVALRY: c.aptitude.cavalry } }) as unknown as GeneralConfig);
    const find = (id: string | null) => roster.find((g) => g.id === id) ?? null;
    const session = {
        get leadGeneralId() { return s.lead; }, deck: [], roster,
        checkDeployable: (id: string) => ({ eligible: id !== 'jia', reasons: [] }),
        getDeployableGenerals: () => roster.filter((g) => g.id !== 'jia'),
        setLeadGeneral: async (id: string | null) => { s.lead = id; return true; },
        setSortieSupport(a: string | null, b: string | null, c?: string | null) {
            if (s.reject && a === 'liang') return { ok: false, issues: ['SAME_BLOODLINE'] };
            if (c !== undefined) s.lead = c;
            s.strategist = a; s.deputy = b;
            return { ok: true, issues: [] };
        },
        getSortieSupportSummary: () => ({ strategist: find(s.strategist), deputy: find(s.deputy) }),
    } as unknown as SortieSetupDeps['session'];
    return { s, ctrl: new SortieSetupController({ session }) };
}

export function createSortiePickerSuite(): TestSuite {
    const suite = new TestSuite('SortiePicker');
    suite.test('current holder first, best fit next, commander and busy generals last and not pickable', () => {
        const cells = buildSortiePickCells('strategist', ROSTER, LINEUP);
        assert.equals('yu,liang', ids(cells.slice(0, 2)));
        assert.equals('fei,jia', cells.filter((c) => !c.pickable).map((c) => c.id).sort().join());
        assert.equals('commander', cells.find((c) => c.id === 'fei')!.assignedRole);
        assert.equals('任務中', cells.find((c) => c.id === 'jia')!.reasonText);
    });
    suite.test('sorts by recommendation, by the shared power score and by rank; busy generals stay last', () => {
        const empty = { commander: null, strategist: null, deputy: null };
        assert.equals('fei,yu,liang,jia', ids(buildSortiePickCells('commander', ROSTER, empty)));
        assert.equals('fei,yu,liang,jia', ids(buildSortiePickCells('commander', ROSTER, empty, 'power')));
        assert.equals('liang,yu,fei,jia', ids(buildSortiePickCells('commander', ROSTER, empty, 'rank')));
    });
    suite.test('a better troop aptitude breaks a tie in the recommendation', () => {
        const pair = [one('a', 80, 80, 50, 50, 'C'), one('b', 80, 80, 50, 50, 'S')];
        assert.equals('b,a', ids(buildSortiePickCells('commander', pair, { commander: null, strategist: null, deputy: null })));
    });
    suite.test('clearing empties a support slot but never the commander', () => {
        assert.equals(null, lineupAfterPick('strategist', null, LINEUP)!.strategist);
        assert.isTrue(lineupAfterPick('commander', null, LINEUP) === null);
    });
    suite.test('strategist and deputy swap; a supporter promoted to commander leaves the old slot', () => {
        const both = { commander: 'fei', strategist: 'yu', deputy: 'liang' };
        assert.equals('{"commander":"fei","strategist":"liang","deputy":"yu"}', JSON.stringify(lineupAfterPick('strategist', 'liang', both)));
        assert.equals('{"commander":"yu","strategist":null,"deputy":"liang"}', JSON.stringify(lineupAfterPick('commander', 'yu', both)));
        assert.isTrue(lineupAfterPick('deputy', 'fei', both) === null);
    });
    suite.test('controller: pick, clear, then the slot is empty and nobody is selected', async () => {
        const { s, ctrl } = controller();
        assert.isTrue(await ctrl.pick('strategist', 'liang'));
        assert.equals('liang', s.strategist);
        assert.isTrue(await ctrl.pick('strategist', null));
        assert.isTrue(s.strategist === null && !ctrl.pickCells('strategist').some((c) => c.selected));
    });
    suite.test('controller: busy general or a rejected line-up changes nothing', async () => {
        const { s, ctrl } = controller();
        assert.isFalse(await ctrl.pick('strategist', 'jia'));
        s.reject = true;
        assert.isFalse(await ctrl.pick('strategist', 'liang'));
        assert.equals('fei,yu', `${s.lead},${s.strategist}`);
    });
    suite.test('controller: promoting the strategist keeps one role per general', async () => {
        const { s, ctrl } = controller();
        assert.isTrue(await ctrl.pick('commander', 'yu'));
        assert.isTrue(s.lead === 'yu' && s.strategist === null);
    });
    return suite;
}
