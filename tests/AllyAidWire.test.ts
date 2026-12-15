/**
 * AllyAidWire.test.ts — 盟軍邀請與戰後結算接線（PROG-2-12182）
 *
 * 鎖住：盟友清單只含「已結盟且未滅亡」、名冊挑人用基礎數值加總；兵種字串轉換；
 * 戰後結算會把休養寫進冷卻（被擊敗者的起算點＝本季），與一場只來一位的前提。
 */
import { TestSuite, assert } from './TestRunner';
import { SortieSetupController } from '../assets/scripts/ui/core/SortieSetupController';
import { allyAidResultFacts, allyOfficersOf, allyTroopTypeOf, buildAllyAidAllies } from '../assets/scripts/core/systems/diplomacy/AllyAidWorld';
import { loadAllyAidFlowTuning, settleAid, type AidSettleOutcome } from '../assets/scripts/core/systems/diplomacy/AllyAidFlow';
import { createDefaultAllyAidSave, type AllyAidTuning } from '../assets/scripts/core/systems/AllyAidDecision';
import aidTuning from '../assets/resources/data/world-stage/ally-aid-tuning.json';
import type { NationState } from '../assets/scripts/core/systems/RivalNations';
import { TroopType } from '../assets/scripts/shared/CommonEnums';

const nation = (id: string, over: Partial<NationState> = {}): NationState => ({
    id, troops: 5000, territories: 2, relation: 60, allied: true, atWar: false,
    officerRoster: { officers: [{ generalId: `${id}_a`, age: 30, vitality: 100, baseStats: { str: 80, int: 70, lea: 60, pol: 50, cha: 40 } }, { generalId: `${id}_b`, age: 30, vitality: 100, baseStats: { str: 10, int: 10, lea: 10, pol: 10, cha: 10 } }], tallies: [] },
    ...over,
} as unknown as NationState);

export function createAllyAidWireSuite(): TestSuite {
    const suite = new TestSuite('AllyAidWire (盟軍邀請與戰後結算接線 PROG-2-12182)');

    suite.test('盟友清單：只留已結盟且未滅亡，名稱與名冊戰力正確', () => {
        const list = buildAllyAidAllies([nation('wu'), nation('shu', { allied: false }), nation('wei', { fallen: true })], (id) => `N-${id}`);
        assert.equals(1, list.length);
        assert.equals('N-wu', list[0].name);
        assert.equals(2, list[0].nation.officers.length);
        assert.equals(300, list[0].nation.officers[0].power);
        assert.equals(50, allyOfficersOf(nation('x'))[1].power);
        assert.isTrue(allyOfficersOf(nation('x'), new Set(['x_a']))[0].blocked);
    });

    suite.test('兵種字串轉戰場兵種，認不得用步兵', () => {
        assert.equals(TroopType.Cavalry, allyTroopTypeOf('cavalry'));
        assert.equals(TroopType.Infantry, allyTroopTypeOf('zzz'));
        assert.equals(TroopType.Infantry, allyTroopTypeOf(undefined));
    });

    suite.test('戰後結算：援軍被擊敗，休養以 2 季為準', () => {
        const tuning = aidTuning as unknown as AllyAidTuning;
        const flow = loadAllyAidFlowTuning();
        const save = createDefaultAllyAidSave();
        save.generalCooldowns.g1 = { nationId: 'wu', lastAidSeason: 5, count: 1 };
        const outcome: AidSettleOutcome = { battleId: 'b', nationId: 'wu', generalId: 'g1', season: 6, result: 'lose', deployed: true, allyStatus: 'defeated', merit: false, playerRetreated: false, severity: 0.5, persona: { charm: 50, ambition: 50, honor: 50 } };
        const out = settleAid(save, { playerRelation: 50 }, outcome, { aidTuning: tuning, flowTuning: flow });
        assert.equals(6 + flow.allyInjuryRestSeasons - tuning.cooldownSeasons, out.allyAid.generalCooldowns.g1.lastAidSeason, '休養 2 季為準');
        assert.equals(2, flow.allyInjuryRestSeasons);
    });

    suite.test('戰後結算事實：贏＝立功 severity 0；輸＝不立功 severity 0.5', () => {
        assert.isTrue(allyAidResultFacts('win').merit);
        assert.equals(0, allyAidResultFacts('win').severity);
        assert.isFalse(allyAidResultFacts('lose').merit);
        assert.equals(0.5, allyAidResultFacts('lose').severity);
        assert.isFalse(allyAidResultFacts('cancelled').merit);
    });

    suite.test('再按邀請：本場已有援軍時提示「本場已有援軍」，不再發邀請', () => {
        let calls = 0;
        const status = { value: 'already' as 'none' | 'already' | 'declined' | 'accepted' };
        const session = { inviteAllyAid: () => { calls += 1; return { status: status.value, generalName: '周瑜' }; } };
        const ctrl = new SortieSetupController({ session: session as unknown as ConstructorParameters<typeof SortieSetupController>[0]['session'], lookup: (key: string) => key });
        assert.equals('sortie.invite.locked.chosen', ctrl.invite());
        status.value = 'accepted';
        assert.equals('sortie.invite.accepted', ctrl.invite());
        status.value = 'declined';
        assert.equals('sortie.invite.none', ctrl.invite());
        status.value = 'none';
        assert.equals('sortie.invite.noAlly', ctrl.invite());
        assert.equals(4, calls);
    });

    return suite;
}
