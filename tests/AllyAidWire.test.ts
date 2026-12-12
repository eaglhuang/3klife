/**
 * AllyAidWire.test.ts — 盟軍邀請與戰後結算接線（PROG-2-12182）
 *
 * 鎖住：盟友清單只含「已結盟且未滅亡」、名冊挑人用基礎數值加總；兵種字串轉換；
 * 戰後結算會把休養寫進冷卻（被擊敗者的起算點＝本季），與一場只來一位的前提。
 */
import { TestSuite, assert } from './TestRunner';
import { allyOfficersOf, allyTroopTypeOf, buildAllyAidAllies } from '../assets/scripts/core/systems/diplomacy/AllyAidWorld';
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

    suite.test('戰後結算：援軍被擊敗，休養起算點為本季，冷卻長度不低於休養季數', () => {
        const tuning = aidTuning as unknown as AllyAidTuning;
        const flow = loadAllyAidFlowTuning();
        const save = createDefaultAllyAidSave();
        save.generalCooldowns.g1 = { nationId: 'wu', lastAidSeason: 5, count: 1 };
        const outcome: AidSettleOutcome = { battleId: 'b', nationId: 'wu', generalId: 'g1', season: 6, result: 'lose', deployed: true, allyStatus: 'defeated', merit: false, playerRetreated: false, severity: 0.5, persona: { charm: 50, ambition: 50, honor: 50 } };
        const out = settleAid(save, { playerRelation: 50 }, outcome, { aidTuning: tuning, flowTuning: flow });
        assert.equals(6, out.allyAid.generalCooldowns.g1.lastAidSeason, '被擊敗者從本季起算');
        assert.isTrue(tuning.cooldownSeasons >= flow.allyInjuryRestSeasons, '冷卻（一年）涵蓋 2 季休養');
        assert.equals(2, flow.allyInjuryRestSeasons);
    });

    return suite;
}
