/**
 * ScoutGapOwners — 偵查推薦檢核缺口對應到我方擁有者（純邏輯）
 */
import { TestSuite, assert } from './TestRunner';
import { buildGapOwnerGroups, gapOwnerStatusOf, resolveOwnedTacticIds, type GapOwnerSource } from '../assets/scripts/core/systems/ScoutGapOwners';
import type { DeployCheck } from '../assets/scripts/core/systems/BattleRoster';
import type { TacticCounterTagTable } from '../assets/scripts/core/systems/LoadoutCheck';

const TABLE: TacticCounterTagTable = {
    'TAC_SIEGE': ['破城'],
    'TAC_RALLY': ['鼓舞'],
    'TAC_SIEGE_2': ['破城', '守城'],
};

const READY: DeployCheck = { eligible: true, reasons: [] };
const MISSION: DeployCheck = { eligible: false, reasons: ['on-hall-mission'] };
const OCCUPIED: DeployCheck = { eligible: false, reasons: ['occupied'] };
const DEAD: DeployCheck = { eligible: false, reasons: ['dead'] };

function nameOf(id: string): string {
    return ({ TAC_SIEGE: '強攻', TAC_RALLY: '鼓舞令', TAC_SIEGE_2: '火牛' } as Record<string, string>)[id] ?? id;
}

export function createScoutGapOwnersSuite(): TestSuite {
    const suite = new TestSuite('ScoutGapOwners (偵查缺口擁有者)');

    suite.test('狀態：可出征 → available；忙碌原因全部 → busy；混入硬性原因 → unavailable', () => {
        assert.equals('available', gapOwnerStatusOf(READY));
        assert.equals('busy', gapOwnerStatusOf(MISSION));
        assert.equals('busy', gapOwnerStatusOf(OCCUPIED));
        assert.equals('busy', gapOwnerStatusOf({ eligible: false, reasons: ['on-hall-mission', 'occupied'] }));
        assert.equals('unavailable', gapOwnerStatusOf(DEAD));
        assert.equals('unavailable', gapOwnerStatusOf({ eligible: false, reasons: ['occupied', 'captive'] }));
    });

    suite.test('每個缺口列出擁有該標籤戰法的武將與戰法名，其他標籤不混入', () => {
        const sources: GapOwnerSource[] = [
            { id: 'g1', name: '張飛', tacticIds: ['TAC_SIEGE'], deploy: READY },
            { id: 'g2', name: '趙雲', tacticIds: ['TAC_RALLY'], deploy: READY },
        ];
        const groups = buildGapOwnerGroups(['破城', '鼓舞'], sources, TABLE, nameOf);
        assert.equals('破城', groups[0].tag);
        assert.equals(1, groups[0].owners.length);
        assert.equals('張飛', groups[0].owners[0].name);
        assert.equals('強攻', groups[0].owners[0].tacticNames[0]);
        assert.equals('趙雲', groups[1].owners[0].name);
        assert.equals('鼓舞令', groups[1].owners[0].tacticNames[0]);
    });

    suite.test('沒有任何人擁有 → owners 為空陣列', () => {
        const groups = buildGapOwnerGroups(['破城'], [{ id: 'g2', name: '趙雲', tacticIds: ['TAC_RALLY'], deploy: READY }], TABLE, nameOf);
        assert.equals(0, groups[0].owners.length);
    });

    suite.test('排序：可出征優先，其次忙碌，最後暫不可出征；同狀態保持名冊順序', () => {
        const sources: GapOwnerSource[] = [
            { id: 'a', name: '甲', tacticIds: ['TAC_SIEGE'], deploy: DEAD },
            { id: 'b', name: '乙', tacticIds: ['TAC_SIEGE'], deploy: MISSION },
            { id: 'c', name: '丙', tacticIds: ['TAC_SIEGE'], deploy: READY },
            { id: 'd', name: '丁', tacticIds: ['TAC_SIEGE'], deploy: READY },
        ];
        const owners = buildGapOwnerGroups(['破城'], sources, TABLE, nameOf)[0].owners;
        assert.equals('丙,丁,乙,甲', owners.map((o) => o.name).join(','));
        assert.equals('available,available,busy,unavailable', owners.map((o) => o.status).join(','));
    });

    suite.test('同一武將同標籤多招：只列一次，戰法名去重；同時有學會與戰法槽的同一招不重複', () => {
        const sources: GapOwnerSource[] = [
            { id: 'g1', name: '張飛', tacticIds: ['TAC_SIEGE', 'TAC_SIEGE', 'TAC_SIEGE_2'], deploy: READY },
        ];
        const owners = buildGapOwnerGroups(['破城'], sources, TABLE, nameOf)[0].owners;
        assert.equals(1, owners.length);
        assert.equals('強攻,火牛', owners[0].tacticNames.join(','));
    });

    suite.test('沒有戰法或標籤不在對照表：不產生擁有者，也不拋錯', () => {
        const sources: GapOwnerSource[] = [
            { id: 'g1', name: '張飛', tacticIds: [], deploy: READY },
            { id: 'g2', name: '呂布', tacticIds: ['UNKNOWN'], deploy: READY },
        ];
        const groups = buildGapOwnerGroups(['破城'], sources, TABLE, nameOf);
        assert.equals(0, groups[0].owners.length);
    });

    suite.test('學會戰法：規格 id 與戰法庫 id 直接沿用；中文名依戰法庫 displayName 反查；查無對應的名稱列為 unresolved', () => {
        const map = new Map([['兵不厭詐', 'tactic-tpl-cao-cao-tactics'], ['月牙刀斬', 'tactic-tpl-guan-yu-slash']]);
        const r = resolveOwnedTacticIds(['TAC_SIEGE', 'tactic-fire-scheme', '兵不厭詐', '突軍破陣', '月牙刀斬'], map);
        assert.equals('TAC_SIEGE,tactic-fire-scheme,tactic-tpl-cao-cao-tactics,tactic-tpl-guan-yu-slash', r.ids.join(','));
        assert.equals('突軍破陣', r.unresolved.join(','));
    });

    suite.test('中文名反查後能接上缺口標籤（兵不厭詐 → 鼓舞）', () => {
        const map = new Map([['兵不厭詐', 'tactic-tpl-cao-cao-tactics']]);
        const ids = resolveOwnedTacticIds(['兵不厭詐'], map).ids;
        const tagTable: TacticCounterTagTable = { TAC_WEI_MIGHT: ['鼓舞'] };
        const groups = buildGapOwnerGroups(['鼓舞'], [{ id: 'cc', name: '曹操', tacticIds: ids, deploy: READY }], tagTable, (id) => (id === 'tactic-tpl-cao-cao-tactics' ? '兵不厭詐' : id));
        assert.equals('曹操', groups[0].owners[0].name);
    });

    suite.test('空的缺口清單 → 空結果', () => {
        assert.equals(0, buildGapOwnerGroups([], [], TABLE, nameOf).length);
    });

    return suite;
}
