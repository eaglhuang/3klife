/**
 * DeployLaneHint.test.ts — 部署時的兵種剋制與路線提示（PROG-2-11151）
 *
 * Unity 對照：EditMode 測試部署 UI 的 Presenter 查詢函式。
 */
import { TerrainType, TroopType } from '../assets/scripts/core/config/Constants';
import { deployGhostLiftY, evaluateDeployLanes, layoutLaneCallout, panelBottomLimit, type LaneCalloutLayoutInput, type LaneEnemy, type LaneHintInput } from '../assets/scripts/battle/shared/DeployLaneHint';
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

const CALLOUT_W = 460;
const CALLOUT_H = 48;
const CHIP_W = 136;
const CHIP_H = 46;
const CHIP_CELL_RATIO = 0.86;
const TEST_CELL_WIDTH = 100;

/** 與 DeployLaneHintView 同一組設計比例（只給測試用） */
function calloutInput(over: Partial<LaneCalloutLayoutInput> = {}): LaneCalloutLayoutInput {
    return {
        anchorX: 0,
        anchorY: 0,
        cellWidth: TEST_CELL_WIDTH,
        designWidth: CALLOUT_W,
        designHeight: CALLOUT_H,
        widthCellRatio: 2.6,
        chipHalfHeight: (CHIP_H * TEST_CELL_WIDTH * CHIP_CELL_RATIO) / CHIP_W / 2,
        gapCellRatio: 0.12,
        halfViewWidth: 406,
        halfViewHeight: 187.5,
        ...over,
    };
}

/** 路籤半高（畫面像素）；與 calloutInput 的 cellWidth 一致 */
function chipHalfFor(_scale: number): number {
    return (CHIP_H * TEST_CELL_WIDTH * CHIP_CELL_RATIO) / CHIP_W / 2;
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

    suite.test('說明框在路籤帶上方，底緣不蓋到路籤（812x375 與 1920x1080 比例）', () => {
        for (const [w, h] of [[812, 375], [1920, 1080]] as const) {
            const layout = layoutLaneCallout(calloutInput({ halfViewWidth: w / 2, halfViewHeight: h / 2 }));
            const chipHalf = chipHalfFor(layout.scale);
            assert.isTrue(layout.above, `畫面 ${w}x${h} 應放在上方`);
            // 說明框底緣 = y - 半高，必須在路籤頂緣 anchorY + chipHalf 之上
            const bottom = layout.y - (CALLOUT_H * layout.scale) / 2;
            assert.isTrue(bottom >= 0 + chipHalf, `畫面 ${w}x${h} 說明框底緣應在路籤頂緣之上`);
        }
    });

    suite.test('上方放不下時翻到下方，且完全在可視區內', () => {
        const layout = layoutLaneCallout(calloutInput({ anchorY: 150, halfViewHeight: 187.5 }));
        assert.isFalse(layout.above, '錨點靠近上緣時應翻到下方');
        const halfH = (CALLOUT_H * layout.scale) / 2;
        assert.isTrue(layout.y + halfH <= 187.5 + 1e-6, '上緣不超出可視區');
        assert.isTrue(layout.y - halfH >= -187.5 - 1e-6, '下緣不超出可視區');
    });

    suite.test('最左、最右路的說明框橫向夾在可視區內', () => {
        const left = layoutLaneCallout(calloutInput({ anchorX: -400, halfViewWidth: 406 }));
        const right = layoutLaneCallout(calloutInput({ anchorX: 400, halfViewWidth: 406 }));
        const halfW = (CALLOUT_W * left.scale) / 2;
        assert.isTrue(left.x - halfW >= -406 - 1e-6, '左緣不超出');
        assert.isTrue(right.x + halfW <= 406 + 1e-6, '右緣不超出');
    });

    suite.test('寬度依格寬等比縮放，不寫死像素', () => {
        const small = layoutLaneCallout(calloutInput({ cellWidth: 60 }));
        const big = layoutLaneCallout(calloutInput({ cellWidth: 120 }));
        assert.inRange(big.scale / small.scale, 1.99, 2.01, '格寬加倍，縮放加倍');
    });

    return suite;
}
