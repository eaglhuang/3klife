/**
 * DenseSquad.test.ts — 密集小隊表現層純計算（PROG-2-10978）
 *
 * 鄰近 2 隊互相收縮、5～6 隊相鄰騎兵都降為 2 人、單獨一隊不縮、血量縮減與擁擠的人數下限、回彈不越過目標、騎兵站位數值。
 */
import { TestSuite, assert } from './TestRunner';
import { computeSquadDisplayCount, countCrowdingNeighbors, denseSquadTargetScale, isSquadCrowded, parseDenseSquadTuning, stepSquadScale, type FootPoint } from '../assets/scripts/battle/shared/DenseSquad';
import { DENSE_SQUAD_TUNING as T, squadMemberCount, troopSpineConfig } from '../assets/scripts/battle/shared/UnitPresentationConfig';

const feet = (...pts: Array<[number, number]>): FootPoint[] => pts.map(([x, y], i) => ({ id: `u${i}`, x, y }));
const run = (scale: number, target: number, sec: number): number => { let s = scale; for (let i = 0; i < Math.round(sec * 60); i += 1) s = stepSquadScale(s, target, 1 / 60, T); return s; };

export function createDenseSquadSuite(): TestSuite {
  const suite = new TestSuite('DenseSquad (密集小隊收縮)');

  suite.test('單獨一隊：沒有鄰隊、不縮、人數照血量', () => {
    const f = feet([0, 0]);
    const n = countCrowdingNeighbors('u0', 0, 0, f, f.length, T);
    assert.equals(n, 0);
    assert.equals(denseSquadTargetScale(n, T), 1);
    assert.equals(computeSquadDisplayCount(3, isSquadCrowded(1, T), T), 3);
  });

  suite.test('鄰近 2 隊：雙方都算到 1 個鄰隊，目標縮放與人數上限生效', () => {
    const f = feet([0, 0], [0, 100]);
    assert.equals(countCrowdingNeighbors('u0', 0, 0, f, 2, T), 1);
    assert.equals(countCrowdingNeighbors('u1', 0, 100, f, 2, T), 1);
    assert.equals(denseSquadTargetScale(1, T), T.crowdedScale);
    assert.equals(computeSquadDisplayCount(3, true, T), T.crowdedMaxMembers);
  });

  suite.test('距離剛好等於門檻不算壓到；離開門檻外不縮（我方步兵站開的情況）', () => {
    const f = feet([0, 0], [T.overlapDistancePx, 0], [0, T.overlapDistancePx + 20]);
    assert.equals(countCrowdingNeighbors('u0', 0, 0, f, 3, T), 0);
  });

  suite.test('5～6 隊相鄰騎兵（縱向間距 90）：中間隊多個鄰隊、整排都降為 2 人', () => {
    const f = feet([0, 0], [0, 90], [0, 180], [0, 270], [0, 360], [0, 450]);
    for (let i = 0; i < 6; i += 1) {
      const n = countCrowdingNeighbors(`u${i}`, f[i].x, f[i].y, f, 6, T);
      assert.isTrue(n >= 1, `隊 ${i} 鄰隊 ${n}`);
      assert.equals(computeSquadDisplayCount(3, isSquadCrowded(denseSquadTargetScale(n, T), T), T), 2);
    }
    assert.equals(countCrowdingNeighbors('u2', 0, 180, f, 6, T), 2);
  });

  suite.test('count 只取前 N 筆（重用陣列時殘留的舊資料不算）', () => {
    const f = feet([0, 0], [0, 50]);
    assert.equals(countCrowdingNeighbors('u0', 0, 0, f, 1, T), 0);
  });

  suite.test('血量縮減下限：殘血隊不會被擁擠變多，也不低於 1 人', () => {
    assert.equals(computeSquadDisplayCount(1, true, T), 1);
    assert.equals(computeSquadDisplayCount(2, true, T), 2);
    assert.equals(computeSquadDisplayCount(3, true, T), 2);
    assert.equals(computeSquadDisplayCount(0, true, T), 1);
    assert.equals(computeSquadDisplayCount(Number.NaN, true, T), 1);
    assert.equals(computeSquadDisplayCount(2, true, { ...T, crowdedMaxMembers: 0, minMembers: 1 }), 1);
    assert.equals(squadMemberCount(100, 100), 3);
    assert.equals(squadMemberCount(30, 100), 1);
  });

  suite.test('平滑：收縮比回彈快、不越過目標、擁擠判定隨縮放過中點才切換', () => {
    assert.equals(stepSquadScale(1, T.crowdedScale, 10, T), T.crowdedScale);
    assert.equals(stepSquadScale(T.crowdedScale, 1, 10, T), 1);
    assert.equals(stepSquadScale(1, 0.5, 0, T), 1);
    const down = run(1, T.crowdedScale, 0.2);
    const up = run(T.crowdedScale, 1, 0.2);
    assert.isTrue(1 - down > up - T.crowdedScale, '收縮應比回彈快');
    assert.isFalse(isSquadCrowded(1, T));
    assert.isTrue(isSquadCrowded(T.crowdedScale, T));
    assert.isFalse(isSquadCrowded(1, { ...T, crowdedScale: 1 }));
  });

  suite.test('參數解析：缺欄位、亂填值退回預設並夾範圍', () => {
    const p = parseDenseSquadTuning({ crowdedScale: 9, crowdedMaxMembers: 'x', overlapDistancePx: 100 }, T);
    assert.equals(p.crowdedScale, 1);
    assert.equals(p.crowdedMaxMembers, T.crowdedMaxMembers);
    assert.equals(p.overlapDistancePx, 100);
    assert.equals(parseDenseSquadTuning(null, T).recoverPerSec, T.recoverPerSec);
  });

  suite.test('騎兵站位收窄：隊員 y 不超過 ±14、x 在 24～36，且比步兵站位更貼身', () => {
    const slots = troopSpineConfig('cavalry').squad ?? [];
    assert.equals(slots.length, 2);
    for (const s of slots) { assert.isTrue(Math.abs(s.y) <= 14, `y=${s.y}`); assert.isTrue(s.x >= 24 && s.x <= 36, `x=${s.x}`); }
    const soldier = troopSpineConfig('pikeman').squad ?? [];
    assert.isTrue(Math.max(...slots.map(s => Math.abs(s.y))) < Math.max(...soldier.map(s => Math.abs(s.y))) + 1);
  });

  return suite;
}
