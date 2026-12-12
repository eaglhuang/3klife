// @spec-source → 奧義系統.md (doc_spec_0030) E-10；PROG-2-11957（合攻全屏演出 ≤1.4 秒、可點擊跳過）
import { TestSuite, assert } from './TestRunner';
import { COMBO_CUTIN_MAX_SEC, capCutinConfigForCombo, clearPendingComboUltimate, cutinPlaySeconds, markPendingComboUltimate, takePendingComboUltimate } from '../assets/scripts/battle/shared/ComboCutinCap';
import { buildPlaceholderCutinConfig } from '../assets/scripts/shared/cutin/cutinSupport';
import { createCutinPlayer, fullDuration, type CutinConfig } from '../assets/scripts/shared/cutin/cutinCore';
import { HIGHLIGHT_STYLES } from '../assets/scripts/battle/shared/BattleHighlightMoment';
const { UltCutinDirector } = require('../assets/scripts/battle/views/UltCutinDirector');

const LONG: CutinConfig = {
  id: 'long', generalId: 'x', generalName: 'X', skillName: 'S',
  intro: { duration: 0.5, dimTo: 0.6 },
  panels: [{ imageKey: 'k/1', hold: 2, zoomFrom: 1, zoomTo: 1.05 }, { imageKey: 'k/2', hold: 2, zoomFrom: 1, zoomTo: 1.05 }],
  outro: { duration: 0.5 },
  replay: { duration: 2.5 },
};

export function createComboCutinCapSuite(): TestSuite {
  const suite = new TestSuite('ComboCutinCap (合攻全屏演出上限 PROG-2-11957)');

  suite.test('上限常數為 1.4 秒', () => { assert.equals(1.4, COMBO_CUTIN_MAX_SEC); });

  suite.test('超長完整版被壓到 ≤1.4 秒，原設定不被修改', () => {
    assert.isTrue(fullDuration(LONG) > 4);
    const capped = capCutinConfigForCombo(LONG);
    assert.isTrue(fullDuration(capped) <= COMBO_CUTIN_MAX_SEC + 1e-6);
    assert.isTrue(cutinPlaySeconds(capped, 'replay') <= COMBO_CUTIN_MAX_SEC + 1e-6);
    assert.equals(undefined, LONG.speed);
    assert.equals(2.5, LONG.replay?.duration);
  });

  suite.test('已有加速的設定也不超過上限；已在上限內原樣回傳', () => {
    const fast = capCutinConfigForCombo({ ...LONG, speed: 2 });
    assert.isTrue(fullDuration(fast) <= COMBO_CUTIN_MAX_SEC + 1e-6);
    const small: CutinConfig = { ...LONG, panels: [{ imageKey: 'k/1', hold: 0.5, zoomFrom: 1, zoomTo: 1 }], intro: { duration: 0.2, dimTo: 0.5 }, outro: { duration: 0.2 }, replay: { duration: 0.8 } };
    assert.isTrue(capCutinConfigForCombo(small) === small);
  });

  suite.test('暫代圖（約 1.6 秒）被壓到 ≤1.4 秒，播放器真實時長也在上限內，且仍可播', () => {
    const base = buildPlaceholderCutinConfig('guan_yu', '關羽');
    assert.isTrue(fullDuration(base) > COMBO_CUTIN_MAX_SEC);
    const capped = capCutinConfigForCombo(base);
    for (const reduceMotion of [false, true]) {
      for (const mode of ['full', 'replay'] as const) {
        const player = createCutinPlayer(capped, { mode, reduceMotion, hasImage: () => true });
        assert.isTrue(player.playable);
        player.start();
        assert.equals('ended', player.sample(COMBO_CUTIN_MAX_SEC + 0.01).phase);
      }
    }
  });

  suite.test('點擊跳過：播放中 skip 後很快結束（不必等完整時長）', () => {
    const capped = capCutinConfigForCombo(LONG);
    const player = createCutinPlayer(capped, { mode: 'full', reduceMotion: false, hasImage: () => true });
    player.start();
    assert.isTrue(player.sample(0.1).phase !== 'ended');
    player.skip(0.1);
    assert.isTrue(player.sample(0.1).skipped);
    assert.equals('ended', player.sample(0.1 + COMBO_CUTIN_MAX_SEC).phase);
  });

  suite.test('組合旗標：標記後只能取一次，clear 會清掉', () => {
    clearPendingComboUltimate();
    assert.isFalse(takePendingComboUltimate());
    markPendingComboUltimate();
    assert.isTrue(takePendingComboUltimate());
    assert.isFalse(takePendingComboUltimate());
    markPendingComboUltimate();
    clearPendingComboUltimate();
    assert.isFalse(takePendingComboUltimate());
  });

  suite.test('史實合攻高光光跡 ≤1.4 秒', () => { assert.isTrue(HIGHLIGHT_STYLES.combo.sec <= COMBO_CUTIN_MAX_SEC); });

  suite.test('UltCutinDirector：combo=true 送進播放的設定 ≤1.4 秒；combo 未給則維持原長', async () => {
    const seen: CutinConfig[] = [];
    const make = () => new UltCutinDirector({
      loadJson: (p: string) => (p.endsWith('index') ? Promise.resolve({ generals: [] }) : Promise.reject(new Error('none'))),
      loadSpriteFrame: () => Promise.resolve({}),
      play: (a: { config: CutinConfig }) => { seen.push(a.config); return Promise.resolve('played'); },
      setPaused: () => undefined, abort: () => undefined, makePlaceholderFrame: () => ({}), warn: () => undefined,
    });
    const parent = { isValid: true };
    await make().play('guan_yu', parent, { generalName: '關羽', combo: true });
    await make().play('guan_yu', parent, { generalName: '關羽' });
    assert.isTrue(fullDuration(seen[0]) <= COMBO_CUTIN_MAX_SEC + 1e-6);
    assert.isTrue(fullDuration(seen[1]) > COMBO_CUTIN_MAX_SEC);
  });

  return suite;
}
