// @spec-source → PROG-2-10379（缺私有 Spine 素材：載入失敗 → 替代模型 → 只警告一次）
import { assert, TestSuite } from './TestRunner';
import { SpineUnitOverlay } from '../assets/scripts/battle/views/SpineGeneralOverlay';
import { needsStandeeFallback, shouldLoadHeroModel } from '../assets/scripts/battle/views/GeneralPortraitStandee';
import { MissingArtWarner, formatMissingSpineWarning, silhouetteSpecFor, silhouetteWeaponFor } from '../assets/scripts/battle/shared/MissingArtFallback';
import { generalSpineConfig, setMountedList, troopSpineConfig, troopSpineConfigWithFallback } from '../assets/scripts/battle/shared/UnitPresentationConfig';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cc: Any = require('cc');

class FakeNode {
  public isValid = true; public active = true; public layer = 0; public parent: FakeNode | null = null; public children: FakeNode[] = [];
  constructor(public name: string) {}
  addChild(node: FakeNode): void { node.parent = this; this.children.push(node); }
  addComponent(Type: new () => unknown): unknown { return new Type(); }
}
class FakeColor { constructor(public r = 255, public g = 255, public b = 255, public a = 255) {} }
class FakeVec4 {}
class FakeMaterial {}
class FakeEffectAsset {}
class FakeSkeleton {}
class FakeSkeletonData {}

/** 暫時把全域 cc 換成「所有 Spine 骨架都載不到」的替身，跑完還原。 */
async function withMissingSpine(fn: () => Promise<void>): Promise<void> {
  const keys = ['Node', 'Color', 'Vec4', 'Material', 'EffectAsset', 'UITransform', 'sp', 'resources'];
  const saved: Record<string, unknown> = {};
  for (const k of keys) saved[k] = cc[k];
  cc.Node = FakeNode; cc.Color = FakeColor; cc.Vec4 = FakeVec4; cc.Material = FakeMaterial; cc.EffectAsset = FakeEffectAsset;
  cc.UITransform = class {}; cc.sp = { Skeleton: FakeSkeleton, SkeletonData: FakeSkeletonData };
  cc.resources = {
    load(path: string, _type: unknown, cb: (e: unknown, d: unknown) => void): void {
      if (path === 'effects/spine-hit-flash') cb(null, {});
      else if (path.startsWith('data/')) cb(null, null);
      else cb(new Error(`Bundle resources doesn't contain ${path}`), null);
    },
  };
  try { await fn(); } finally { for (const k of keys) cc[k] = saved[k]; }
}

export function createSpineMissingFallbackSuite(): TestSuite {
  const suite = new TestSuite('SpineMissingFallback (缺 Spine 素材退回替代模型 PROG-2-10379)');

  suite.test('警告器：同一骨架只警告一次，句子含骨架路徑與單位 id', () => {
    const lines: string[] = [];
    const warner = new MissingArtWarner(m => lines.push(m));
    assert.isTrue(warner.warn('spine/generals/lu_bu/lu_bu', 'enemy_1', '載入失敗'));
    assert.isFalse(warner.warn('spine/generals/lu_bu/lu_bu', 'enemy_2', '載入失敗'), '同骨架第二次不再印');
    assert.isTrue(warner.warn('spine/soldiers/soldier_infantry_blue/soldier_infantry_blue', 'p_1', '載入失敗'));
    assert.equals(2, lines.length);
    assert.isTrue(lines[0].includes('spine/generals/lu_bu/lu_bu') && lines[0].includes('enemy_1'), lines[0]);
    assert.equals(formatMissingSpineWarning('a', 'b', 'c'), '[SpineMissing] 骨架缺素材，改用替代模型：path=a unit=b reason=c');
  });

  suite.test('載入失敗：疊層標記失敗、sync 回 false（呼叫端改畫替代模型），三個單位同骨架只警告一次', async () => {
    const lines: string[] = [];
    const root = new FakeNode('root');
    const cfg = troopSpineConfig('infantry', false);
    await withMissingSpine(async () => {
      const overlay = new SpineUnitOverlay(() => root as Any, () => 1, undefined, undefined, new MissingArtWarner(m => lines.push(m)));
      for (const id of ['u1', 'u2', 'u3']) assert.isFalse(overlay.sync(id, cfg, 0, 0, 1, false, 0, true, 1), '載入前先回 false，不建空節點');
      await Promise.resolve();
      assert.isTrue(overlay.hasFailed(cfg.path), '載入失敗後標記失敗');
      assert.equals(1, overlay.failedCount());
      assert.isFalse(overlay.sync('u4', cfg, 0, 0, 1, false, 0, true, 1), '失敗後不再嘗試、仍回 false');
      assert.equals(0, root.children.length, '沒有留下隱形的空骨架節點');
    });
    assert.equals(1, lines.length, '同一骨架只警告一次');
    assert.isTrue(lines[0].includes(cfg.path) && lines[0].includes('u1'), lines[0]);
  });

  suite.test('主將：Spine 失敗 → 立繪站牌／3D 模型；全缺 → 陣營色剪影規格', () => {
    const lu = generalSpineConfig('lu_bu', null, 0)!;
    assert.isTrue(!!lu, '呂布有 Spine 設定');
    const failed = (p: string): boolean => p === lu.path;
    assert.isTrue(needsStandeeFallback(lu.path, failed), '板上主將改畫立繪站牌');
    assert.isTrue(shouldLoadHeroModel(lu.path, failed), '場邊主將改載 3D 模型');
    const enemy = silhouetteSpecFor(true, null, true);
    const mine = silhouetteSpecFor(false, null, true);
    assert.isTrue(enemy.fill.r > enemy.fill.b, '敵方偏紅');
    assert.isTrue(mine.fill.b > mine.fill.r, '我方偏藍');
    assert.isTrue(enemy.isGeneral && enemy.weapon === 'sword');
  });

  suite.test('騎乘版缺素材：退回步行版；小兵素材全缺仍有設定可接 3D 兵陣', () => {
    setMountedList({ generals: { lu_bu: { bay: { skeleton: 'spine/generals/lu_bu_mounted/lu_bu__mount_horse_bay.json' } } } });
    try {
      const mounted = generalSpineConfig('lu_bu', null, 1)!;
      assert.isTrue(mounted.path.includes('mount'), '先給騎乘版');
      const walking = generalSpineConfig('lu_bu', null, 1, p => p === mounted.path)!;
      assert.isFalse(walking.path.includes('mount'), '騎乘版缺素材後退回步行版 ' + walking.path);
    } finally { setMountedList(null); }
    const allFailed = troopSpineConfigWithFallback('infantry', false, null, () => true);
    assert.isTrue(!!allFailed.path, '兵種素材全缺仍回一份設定（由呼叫端接 3D 兵陣）');
  });

  suite.test('剪影手持符號：弓／盾／槍／劍', () => {
    assert.equals('bow', silhouetteWeaponFor('archer'));
    assert.equals('shield', silhouetteWeaponFor('shield'));
    assert.equals('spear', silhouetteWeaponFor('pikeman'));
    assert.equals('sword', silhouetteWeaponFor('infantry'));
    assert.equals('sword', silhouetteWeaponFor(null));
  });

  return suite;
}
