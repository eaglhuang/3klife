/**
 * 換年又被圍城：年度總結、典禮、獎勵窗都跳完才問守城（按迎戰會離開大廳，記憶體裡的待播窗就沒了）。
 * 跑的是 LobbyScene 真的 _runAutoPopups／_pumpAutoPopups，只把開窗換成記錄。
 */
import { assert, TestSuite } from './TestRunner';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';

interface Opt { year: boolean; siege: boolean; full?: boolean }

function play(o: Opt): { log: string[]; notes: string[] } {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const log: string[] = [];
    const notes: string[] = [];
    let open: { active: boolean; isValid: boolean } | null = null;
    const win = (name: string) => () => { open = { active: true, isValid: true }; log.push(name); return open; };
    const reportNode = { active: false };
    const due = { daughter: !!o.full, marriage: !!o.full, lineage: !!o.full, siege: o.siege };
    const scene = Object.create(LobbyScene.prototype);
    Object.defineProperty(scene, 'isValid', { value: true });
    Object.defineProperty(scene, 'node', { value: { isValid: true, scene: { getComponentInChildren: () => ({ node: { getChildByName: () => reportNode } }) } } });
    Object.assign(scene, {
        _windows: { isWaiting: () => false }, _ceremonyHost: null, _pendingCeremonyYear: o.year ? 1 : 0,
        _pendingYearReport: o.year ? {} : null,
        _yearReport: { open: () => { reportNode.active = true; log.push('report'); } },
        _openYearEndCeremony: () => { scene._ceremonyHost = { node: win('ceremony')() }; return true; },
        _daughterRoute: { hasPending: () => due.daughter }, _marriageProposal: { hasPending: () => due.marriage },
        _openDaughterRoutePopupIfPending: () => { due.daughter = false; scene._daughterRouteHost = { node: win('daughter')() }; },
        _openMarriageProposalPopupIfPending: () => { due.marriage = false; scene._marriageProposalHost = { node: win('marriage')() }; },
        _syncLineagePopup: () => { due.lineage = false; scene._lineagePopup = { host: { node: win('lineage')() } }; },
        _lordAttackDue: () => due.siege,
        _openLordAttackNotice: () => { due.siege = false; scene._lordDefenseModal = win('siege')(); },
        _fileWaitingNote: (ids: string[]) => notes.push(...ids),
        _eventModals: { isIdle: () => true }, _prisonerShowing: () => false, _activeCanvasHostNames: () => [],
    });
    const session = { get pendingLineageMilestone() { return due.lineage ? 'm' : null; }, spouses: [], gameTime: { currentYear: 2, currentSeason: 1 } };
    const original = ServiceLoader.getInstance;
    ServiceLoader.getInstance = (() => ({ session })) as never;
    try {
        scene._runAutoPopups(0, false);
        for (let i = 0; i < 20; i++) {
            if (reportNode.active) reportNode.active = false;
            else if (open) { (open as { active: boolean }).active = false; open = null; }
            if (scene._ceremonyHost && !scene._ceremonyHost.node.active) scene._pendingCeremonyYear = 0;
            scene._pumpAutoPopups();
        }
    } finally { ServiceLoader.getInstance = original; }
    return { log, notes };
}

export function createYearEndSiegeOrderSuite(): TestSuite {
    const suite = new TestSuite('YearEndSiegeOrder（換年遇圍城的跳窗順序）');
    const check = (name: string, o: Opt, shown: string, filed = ''): void => {
        suite.test(name, () => {
            const r = play(o);
            assert.equals(shown, r.log.join(','));
            assert.equals(filed, r.notes.join(','), '收進信箱：' + r.notes.join(','));
        });
    };
    check('換年＋被圍城：守城排最後', { year: true, siege: true }, 'report,ceremony,siege');
    check('換年沒被圍城：照舊', { year: true, siege: false }, 'report,ceremony');
    check('沒換年被圍城：守城照常', { year: false, siege: true }, 'siege');
    check('換年已滿 4 窗又被圍城：守城仍要跳', { year: true, siege: true, full: true }, 'report,ceremony,marriage,daughter,lineage,siege');
    return suite;
}
