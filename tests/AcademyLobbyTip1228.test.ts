/**
 * AcademyLobbyTip1228.test.ts — 大廳的學府提醒（升學堂、精力低休息）：依實際狀態出現
 */
import { assert, TestSuite } from './TestRunner';
import { academyLobbyTips } from '../assets/scripts/ui/core/AcademyLobbyTip';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

type Loose = Record<string, unknown>;

function snap(energy: number, balance: number, facilityLevel = 0): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
    });
    return { ...s, energy, facilityLevel, knowledgeLedger: { balance, earned: balance, spent: 0, entries: [] } };
}

const keys = (s: AcademyStateSnapshot): string => academyLobbyTips(s).map((t) => t.key.split('.').pop()).join(',');

/** 用真的 LobbyScene 方法開凍結視窗，回傳內文 */
function frozenBody(committed: AcademyStateSnapshot): string {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const modal = require('../assets/scripts/ui/components/ConfirmModal');
    const { ServiceLoader } = require('../assets/scripts/core/managers/ServiceLoader');
    const show = modal.showConfirmModal;
    const instance = ServiceLoader.getInstance;
    let body = '';
    modal.showConfirmModal = (_p: unknown, o: { body: string }) => { body = o.body; return null; };
    ServiceLoader.getInstance = () => ({
        session: { isAcademyActive: true, getAcademyRecord: () => ({ committed }) },
        i18n: { t: (k: string) => k, tr: (_k: string, zh: string, ...a: string[]) => zh.replace('{0}', String(a[0] ?? '')) },
    });
    try {
        const scene = Object.create(LobbyScene.prototype) as Loose;
        Object.defineProperty(scene, 'node', { value: {} });
        (scene._blockedByAcademy as () => boolean).call(scene);
    } finally {
        modal.showConfirmModal = show;
        ServiceLoader.getInstance = instance;
    }
    return body;
}

export function createAcademyLobbyTip1228Suite(): TestSuite {
    const suite = new TestSuite('AcademyLobbyTip1228（大廳學府提醒）');
    suite.test('精力夠、點數不夠：不提醒', () => { assert.equals('', keys(snap(100, 0))); });
    suite.test('精力在低落比例以下才提醒休息', () => {
        assert.equals('rest', keys(snap(40, 0)));
        assert.equals('', keys(snap(41, 0)));
    });
    suite.test('點數夠升下一級學堂才提醒；滿級不提醒', () => {
        assert.equals('hall', keys(snap(100, 9999)));
        assert.equals('', keys(snap(100, 9999, 5)));
        assert.equals('1', academyLobbyTips(snap(100, 9999))[0].args[0]);
    });
    suite.test('結業後不提醒', () => { assert.equals('', keys({ ...snap(10, 9999), graduated: true })); });
    suite.test('大廳「還在學府修業中」視窗依狀態附提醒', () => {
        assert.isFalse(frozenBody(snap(100, 0)).includes('\n'));
        const body = frozenBody(snap(20, 9999));
        assert.isTrue(body.includes('休息'));
        assert.isTrue(body.includes('學堂升到 1 級'));
    });
    return suite;
}
