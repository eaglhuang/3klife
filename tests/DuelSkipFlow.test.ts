/**
 * DuelSkipFlow.test.ts — 單挑演出可跳過、失敗路徑補逐招傷害、四語 key（不改單挑規則）
 */
import { BattleUIBridge, createBattleSceneContext, duelHitGapSeconds } from '../assets/scripts/battle/views/BattleUIBridge';
import { duelPlaybackPlan } from '../assets/scripts/battle/views/DuelSkipButton';
import { EVENT_NAMES, Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { TestSuite, assert } from './TestRunner';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');

function makeBridge(renderer: unknown) {
  const ctx = createBattleSceneContext();
  const waits: number[] = [];
  const queue: Array<() => void> = [];
  const scene = { isValid: true, scheduleOnce: (cb: () => void, delay: number) => { waits.push(delay); queue.push(cb); } } as any;
  const bridge = new BattleUIBridge(ctx, scene);
  ctx.unitRenderer = renderer as any;
  const internal = bridge as any;
  ctx.ctrl = {
    state: { getGeneral: () => ({ currentHp: 10, maxHp: 100 }) },
    resolveDuelChallenge: () => {
      internal._onGeneralDamaged({ faction: Faction.Enemy, hp: 60, damage: 40, wasDodged: false });
      internal._onGeneralDamaged({ faction: Faction.Player, hp: 30, damage: 70, wasDodged: false });
      return 'ongoing';
    },
  } as any;
  return { bridge, waits, queue };
}
const flush = async (): Promise<void> => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

export function createDuelSkipFlowSuite(): TestSuite {
  const suite = new TestSuite('單挑跳過與失敗路徑');

  suite.test('補傷害規劃：沒播（false／undefined）逐招停頓，播完不停，跳過一次寫入', () => {
    assert.equals(duelHitGapSeconds(3), duelPlaybackPlan(false, false, 3, duelHitGapSeconds).gapSeconds);
    assert.equals(duelHitGapSeconds(3), duelPlaybackPlan(undefined, false, 3, duelHitGapSeconds).gapSeconds);
    assert.equals(true, duelPlaybackPlan(undefined, false, 3, duelHitGapSeconds).perHitSfx);
    assert.equals(0, duelPlaybackPlan(true, false, 3, duelHitGapSeconds).gapSeconds);
    assert.equals(false, duelPlaybackPlan(true, false, 3, duelHitGapSeconds).perHitSfx);
    assert.equals(0, duelPlaybackPlan(false, true, 3, duelHitGapSeconds).gapSeconds);
    assert.equals(false, duelPlaybackPlan(false, true, 3, duelHitGapSeconds).perHitSfx);
    assert.equals(0, duelPlaybackPlan(false, false, 1, duelHitGapSeconds).gapSeconds);
  });

  suite.test('演出丟錯時仍逐招跳傷害（不是同一幀全寫）', async () => {
    const { bridge, waits, queue } = makeBridge({ playDuelPresentation: () => Promise.reject(new Error('spine missing')) });
    const committed: any[] = [];
    const off = services().event.on(EVENT_NAMES.GeneralDamagedVisualCommitted, d => committed.push(d));
    const pending = bridge.resolveDuelPresentation(Faction.Player, true);
    await flush();
    assert.equals(1, committed.length, '只先提交第一招');
    assert.equals(duelHitGapSeconds(2), waits[0]);
    while (queue.length) { queue.shift()!(); await flush(); }
    assert.equals('ongoing', await pending);
    assert.equals(2, committed.length);
    off();
  });

  suite.test('沒有單挑演出元件時也逐招跳傷害', async () => {
    const { bridge, waits, queue } = makeBridge({});
    const committed: any[] = [];
    const off = services().event.on(EVENT_NAMES.GeneralDamagedVisualCommitted, d => committed.push(d));
    const pending = bridge.resolveDuelPresentation(Faction.Player, true);
    await flush();
    assert.equals(1, committed.length);
    assert.equals(duelHitGapSeconds(2), waits[0]);
    while (queue.length) { queue.shift()!(); await flush(); }
    await pending;
    assert.equals(2, committed.length);
    off();
  });

  suite.test('四語都有跳過鈕與彈窗失敗提示 key', () => {
    for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
      const json = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'i18n', `${lang}.json`), 'utf8'));
      for (const key of ['battle.duel.skip', 'battle.duel.log.panel_failed']) {
        assert.isTrue(typeof json[key] === 'string' && json[key].length > 0, `${lang} 缺 ${key}`);
      }
    }
  });

  return suite;
}
