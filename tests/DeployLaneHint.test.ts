/**
 * DeployLaneHint.test.ts — 部署時的兵種剋制與路線提示（PROG-2-11151）
 *
 * Unity 對照：EditMode 測試部署 UI 的 Presenter 查詢函式。
 */
import { TerrainType, TroopType } from '../assets/scripts/core/config/Constants';
import { evaluateDeployLanes, panelBottomLimit, type LaneEnemy, type LaneHintInput } from '../assets/scripts/battle/shared/DeployLaneHint';
import { TestSuite, assert } from './TestRunner';

function run(troop: TroopType, enemies: LaneEnemy[], extra: Partial<LaneHintInput> = {}) {
    return evaluateDeployLanes({
        troop, enemies, lanes: 5, deployDepth: 0, tacticsEnabled: true,
        terrainAt: () => TerrainType.Plain, ...extra,
    });
}

function foe(lane: number, depth: number, type: TroopType): LaneEnemy {
    return { lane, depth, type, shielded: false };
}

export function createDeployLaneHintSuite(): TestSuite {
    const suite = new TestSuite('DeployLaneHint (部署剋制與路線提示 PROG-2-11151)');

    suite.test('只看同一路最前方敵軍，旁路沒有提示', () => {
        const hints = run(TroopType.Cavalry, [foe(2, 6, TroopType.Pikeman), foe(2, 3, TroopType.Shield)]);
        assert.equals(5, hints.length);
        assert.equals(TroopType.Shield, hints[2].enemyType);
        assert.equals('advantage', hints[2].verdict);
        assert.equals(null, hints[1].verdict);
        assert.equals(null, hints[3].verdict);
    });

    suite.test('剋敵／被剋／均勢沿用戰鬥倍率；工兵怕近戰', () => {
        assert.equals('disadvantage', run(TroopType.Archer, [foe(0, 4, TroopType.Shield)])[0].verdict);
        assert.equals('even', run(TroopType.Infantry, [foe(0, 4, TroopType.Infantry)])[0].verdict);
        assert.equals('disadvantage', run(TroopType.Engineer, [foe(0, 4, TroopType.Infantry)])[0].verdict);
    });

    suite.test('拒馬槍陣與縱深突襲分我方有利與不利', () => {
        assert.equals('pikeWall.risk', run(TroopType.Cavalry, [foe(0, 4, TroopType.Pikeman)])[0].mechanic);
        assert.equals('pikeWall.gain', run(TroopType.Pikeman, [foe(0, 4, TroopType.Cavalry)])[0].mechanic);
        const raid = run(TroopType.Cavalry, [foe(0, 4, TroopType.Archer)])[0];
        assert.equals('deepRaid.gain', raid.mechanic);
        assert.equals('advantage', raid.verdict);
        assert.equals('deepRaid.risk', run(TroopType.Archer, [foe(0, 4, TroopType.Cavalry)])[0].mechanic);
    });

    suite.test('高地射程看站位地形；沒有敵軍的路也標射程', () => {
        const terrainAt = (_lane: number, depth: number) => (depth === 0 ? TerrainType.Mountain : TerrainType.Plain);
        const hints = run(TroopType.Archer, [foe(0, 4, TroopType.Infantry)], { terrainAt });
        assert.equals('highGround.gain', hints[0].mechanic);
        assert.equals('highGround.range', hints[1].mechanic);
        const enemyHigh = (_lane: number, depth: number) => (depth === 4 ? TerrainType.Mountain : TerrainType.Plain);
        assert.equals('highGround.risk', run(TroopType.Infantry, [foe(0, 4, TroopType.Archer)], { terrainAt: enemyHigh })[0].mechanic);
    });

    suite.test('教學戰關閉戰術剋制時只留五角剋制', () => {
        const hint = run(TroopType.Cavalry, [foe(0, 4, TroopType.Pikeman)], { tacticsEnabled: false })[0];
        assert.equals(null, hint.mechanic);
        assert.equals('disadvantage', hint.verdict);
    });

    suite.test('資訊窗底緣停在它正下方最高的路籤之上（PROG-2-11190）', () => {
        const panel = { left: 100, right: 500, top: 900 };
        const chip = (x: number, top: number) => ({ x, top, halfWidth: 50 });
        assert.equals(600, panelBottomLimit(panel, [chip(300, 500), chip(200, 600), chip(800, 700)]));
        assert.equals(null, panelBottomLimit(panel, [chip(40, 600), chip(560, 600), chip(300, 950)]));
    });

    suite.test('拖曳殘影浮在手指上方：底緣在手指之上、不蓋住手指底下的格子', () => {
        for (const h of [40, 60, 120]) {
            const lift = deployGhostLiftY(h);
            // 殘影中心相對手指的位移 = lift；底緣 = lift - h/2，必須 >= 0（在手指上方或貼齊）
            assert.isTrue(lift - h / 2 >= 0, `高度 ${h} 的殘影底緣應在手指之上`);
        }
        assert.equals(0, deployGhostLiftY(0));
    });

    return suite;
}
