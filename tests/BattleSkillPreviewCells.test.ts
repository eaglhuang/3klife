/**
 * 選目標預覽：命中格數正確，且 BattleSkillTargetingFlow 確實走 selectPreviewCells（PROG-2-11893）
 * Unity 對照：EditMode Test，純邏輯，不開 Scene。
 */
import { Faction } from '../assets/scripts/core/config/Constants';
import { BattleSkillTargetMode, BattleSkillTiming, SkillSourceType } from '../shared/skill-runtime';
import type { BattleSkillRequest } from '../assets/scripts/shared/SkillRuntimeContract';
import { resolveBattleSkillProfile } from '../assets/scripts/battle/skills/BattleSkillProfiles';
import { BattleSkillTargetSelector } from '../assets/scripts/battle/skills/BattleSkillTargetSelector';
import { BattleSkillTargetingFlow } from '../assets/scripts/battle/views/BattleSkillTargetingFlow';
import { TestSuite, assert } from './TestRunner';
import { createBattleSkillTestContext, createTestGeneral, createTestUnit } from './BattleSkillTestUtils';

function request(skillId: string, mode: BattleSkillTargetMode, extra: Partial<BattleSkillRequest> = {}): BattleSkillRequest {
  return {
    sourceType: SkillSourceType.SeedTactic,
    ownerUid: Faction.Player,
    battleSkillId: skillId,
    targetMode: mode,
    timing: BattleSkillTiming.ActiveCast,
    ...extra,
  };
}

function bundleOf(units: ReturnType<typeof createTestUnit>[]) {
  return createBattleSkillTestContext({
    playerGeneral: createTestGeneral('player-general', Faction.Player),
    enemyGeneral: createTestGeneral('enemy-general', Faction.Enemy),
    units,
  });
}

export function createBattleSkillPreviewCellsSuite(): TestSuite {
  const suite = new TestSuite('BattleSkillPreviewCells（選目標預覽命中格）');
  const selector = new BattleSkillTargetSelector();
  const crowd = () => [
    createTestUnit('e-a', Faction.Enemy, 1, 2),
    createTestUnit('e-b', Faction.Enemy, 1, 4),
    createTestUnit('e-c', Faction.Enemy, 2, 3),
    createTestUnit('e-d', Faction.Enemy, 3, 4),
    createTestUnit('e-e', Faction.Enemy, 4, 6),
  ];

  suite.test('單體：只亮游標指到的那一格', () => {
    const profile = resolveBattleSkillProfile('cao-cao-tactics')!;
    const cells = selector.selectPreviewCells(request('cao-cao-tactics', BattleSkillTargetMode.EnemySingle, { targetUnitUid: 'e-c' }), profile, bundleOf(crowd()).context);
    assert.lengthEquals(1, cells);
    assert.equals(2, cells[0].lane);
    assert.equals(3, cells[0].depth);
  });

  suite.test('單體：還沒瞄準時不亮格', () => {
    const profile = resolveBattleSkillProfile('cao-cao-tactics')!;
    assert.lengthEquals(0, selector.selectPreviewCells(request('cao-cao-tactics', BattleSkillTargetMode.EnemySingle), profile, bundleOf(crowd()).context));
  });

  suite.test('直線：同路、錨點之後的敵軍格（不含別路與錨點之前）', () => {
    const profile = resolveBattleSkillProfile('guan-yu-slash')!;
    const cells = selector.selectPreviewCells(request('guan-yu-slash', BattleSkillTargetMode.Line, { targetUnitUid: 'e-a' }), profile, bundleOf(crowd()).context);
    assert.lengthEquals(2, cells);
    assert.isTrue(cells.every((c) => c.lane === 1));
  });

  suite.test('九宮格：以游標格為中心 3x3 共 9 格（含空格），貼邊會被棋盤裁掉', () => {
    const profile = resolveBattleSkillProfile('zhuge-liang-storm')!;
    const ctx = bundleOf(crowd()).context;
    const mid = selector.selectPreviewCells(request('zhuge-liang-storm', BattleSkillTargetMode.Area, { targetTileId: '2,3' }), profile, ctx);
    assert.lengthEquals(9, mid);
    const corner = selector.selectPreviewCells(request('zhuge-liang-storm', BattleSkillTargetMode.Area, { targetTileId: '0,0' }), profile, ctx);
    assert.lengthEquals(4, corner);
  });

  suite.test('全體：固定範圍＝所有敵軍所在格', () => {
    const profile = resolveBattleSkillProfile('diao-chan-charm')!;
    const cells = selector.selectPreviewCells(request('diao-chan-charm', BattleSkillTargetMode.EnemyAll), profile, bundleOf(crowd()).context);
    assert.lengthEquals(5, cells);
  });

  suite.test('Flow：游標移到某格時呼叫 selectPreviewCells，並把結果交給棋盤高亮', () => {
    const units = crowd();
    const bundle = bundleOf(units);
    const profile = resolveBattleSkillProfile('guan-yu-slash')!;
    const preview: Array<Array<{ lane: number; depth: number }>> = [];
    const cellOf = new Map(units.map((u) => [`${u.lane},${u.depth}`, u.id]));
    const ctrl = {
      state: {
        units: new Map(units.map((u) => [u.id, u])),
        getCell: (lane: number, depth: number) => ({ occupantId: cellOf.get(`${lane},${depth}`) ?? null }),
      },
      buildSkillPreviewRequest: () => request('guan-yu-slash', BattleSkillTargetMode.Line, { targetUnitUid: 'e-a' }),
      getSkillPreviewContext: () => bundle.context,
      previewPlayerSkill: () => null,
    };
    const flow = new BattleSkillTargetingFlow({
      getCtrl: () => ctrl as never,
      clearBoardSkillPreview: () => { preview.push([]); },
      setBoardSkillPreviewCells: (cells) => { preview.push(cells); },
      showToast: () => {},
      appendBattleLog: () => {},
      raycastBoardCell: () => ({ lane: 1, depth: 2 }),
      refreshBattleViews: () => {},
    });
    (flow as unknown as { pendingSkillTargeting: unknown }).pendingSkillTargeting = {
      skillId: 'guan-yu-slash', sourceType: SkillSourceType.SeedTactic, targetMode: BattleSkillTargetMode.Line,
    };

    const original = BattleSkillTargetSelector.prototype.selectPreviewCells;
    let calls = 0;
    BattleSkillTargetSelector.prototype.selectPreviewCells = function (...args: Parameters<typeof original>) {
      calls += 1;
      return original.apply(this, args);
    };
    try {
      flow.handleSkillTargetHover(10, 10);
    } finally {
      BattleSkillTargetSelector.prototype.selectPreviewCells = original;
    }
    assert.equals(1, calls);
    assert.isDefined(profile);
    assert.lengthEquals(2, preview[preview.length - 1]);
  });

  return suite;
}
