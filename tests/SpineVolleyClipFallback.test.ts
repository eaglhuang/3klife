// @spec-source → PROG-2-11202（小兵缺動作退回後備並只記一次；連弩連發重播骨架動作）
import { assert, TestSuite } from './TestRunner';
import { SpineUnitOverlay } from '../assets/scripts/battle/views/SpineGeneralOverlay';
import { MissingClipLogger, createVolleyReplay, resolveUnitClipName, stepVolleyReplay } from '../assets/scripts/battle/shared/SoldierClipFallback';
import { troopSpineConfig } from '../assets/scripts/battle/shared/UnitPresentationConfig';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cc: Any = require('cc');

class FakeNode {
  public isValid = true; public active = true; public layer = 0; public parent: FakeNode | null = null; public children: FakeNode[] = [];
  public position = { x: 0, y: 0, z: 0 };
  private readonly components = new Map<unknown, unknown>();
  constructor(public name: string) {}
  addChild(node: FakeNode): void { node.parent = this; this.children.push(node); }
  getSiblingIndex(): number { return this.parent ? this.parent.children.indexOf(this) : 0; }
  setSiblingIndex(): void { /* 本測試不驗排序 */ }
  addComponent(Type: new () => unknown): unknown { const c = new Type(); this.components.set(Type, c); return c; }
  getComponent(Type: unknown): Any { return this.components.get(Type) ?? null; }
  setPosition(x: number, y: number, z = 0): void { this.position = { x, y, z }; }
  setScale(): void { /* 測試替身 */ }
  destroy(): void { this.isValid = false; }
}
class FakeColor {
  static WHITE = new FakeColor();
  constructor(public r = 255, public g = 255, public b = 255, public a = 255) {}
  set(): void { /* 測試替身 */ }
}
class FakeMaterial { initialize(): void { /* 測試替身 */ } }
class FakeSkeleton {
  public timeScale = 1; public color: unknown = null; public skeletonData: unknown = null; public customMaterial: unknown = null;
  public calls: string[] = [];
  setAnimation(_track: number, name: string): { trackTime: number; delay: number } { this.calls.push(name); return { trackTime: 0, delay: 0 }; }
  setSkin(): void { /* 測試替身 */ }
  clearTracks(): void { /* 測試替身 */ }
  setToSetupPose(): void { /* 測試替身 */ }
  getCurrent(): null { return null; }
}

// 檔名刻意排在 SpineUnitPool 之後：閃白材質是模組層單例，本檔若先跑，會讓該套件的材質型別斷言失敗。
/** 建一個單人小兵疊層，骨架缺 lacking 列出的動作；跑完還原全域 cc。 */
function withOverlay(lacking: string[], fn: (ctx: { overlay: SpineUnitOverlay; calls: () => string[]; path: string; logs: string[] }) => void): void {
  const keys = ['Node', 'Color', 'Material', 'EffectAsset', 'UITransform', 'sp', 'resources'];
  const saved: Record<string, unknown> = {};
  for (const k of keys) saved[k] = cc[k];
  const data = { addRef: () => {}, decRef: () => {}, getRuntimeData: () => ({
    findAnimation: (name: string) => (lacking.includes(name) ? null : { name }), findSkin: (name: string) => ({ name }),
  }) };
  cc.Node = FakeNode; cc.Color = FakeColor; cc.Material = FakeMaterial; cc.EffectAsset = class {};
  cc.UITransform = class {}; cc.sp = { Skeleton: FakeSkeleton, SkeletonData: class {} };
  cc.resources = {
    load(path: string, _type: unknown, cb: (e: unknown, d: unknown) => void): void {
      if (path === 'effects/spine-hit-flash') cb(null, {});
      else if (path.startsWith('data/')) cb(null, null);
      else cb(null, data);
    },
  };
  try {
    const root = new FakeNode('root');
    const logs: string[] = [];
    const overlay = new SpineUnitOverlay(() => root as Any, () => 1, undefined, undefined, undefined, new MissingClipLogger(m => logs.push(m)));
    const config = { ...troopSpineConfig('archer', false), squad: [] };
    overlay.sync('u', config, 0, 0, 1, false, 0, true, 1);
    const calls = (): string[] => (root.children.find(n => n.name === 'SpineUnit_u')?.getComponent(cc.sp.Skeleton) as FakeSkeleton | undefined)?.calls ?? [];
    fn({ overlay, calls, path: config.path, logs });
    overlay.clear();
  } finally { for (const k of keys) cc[k] = saved[k]; }
}

const PLAN = { clip: 'attack_bow', timeScale: 1.5, volleys: [0.13, 0.26] };

export function createSoldierClipFallbackSuite(): TestSuite {
  const suite = new TestSuite('SpineVolleyClipFallback (小兵缺動作後備與連發重播 PROG-2-11202)');

  suite.test('小兵缺動作依後備表退回；武將維持原名', () => {
    const has = (name: string): boolean => name === 'hit' || name === 'idle';
    const dodge = { name: 'dodge', loop: false, duration: 0.6 };
    assert.equals('hit', resolveUnitClipName('spine/soldiers/a/a', 'dodge', dodge, has));
    assert.equals('dodge', resolveUnitClipName('spine/generals/a/a', 'dodge', dodge, has));
  });

  suite.test('缺 dodge 的小兵骨架仍可用，閃避改播 hit，紀錄只有一次', () => withOverlay(['dodge'], ({ overlay, calls, path, logs }) => {
    assert.isFalse(overlay.hasFailed(path), '不整副退回');
    for (let i = 0; i < 2; i += 1) {
      assert.isTrue(overlay.play('u', 'dodge'));
      overlay.update(0);
      assert.equals('hit', calls()[calls().length - 1]);
    }
    assert.equals(1, logs.length, logs.join('\n'));
  }));

  suite.test('缺兵種分動作：改播通用攻擊，紀錄只有一次', () => withOverlay(['attack_bow'], ({ overlay, calls, logs }) => {
    for (let i = 0; i < 2; i += 1) { overlay.play('u', 'attack', 'bow'); overlay.update(0); }
    assert.equals('duel_attack', calls()[calls().length - 1]);
    assert.equals(1, logs.length, logs.join('\n'));
  }));

  suite.test('缺 idle 的小兵骨架仍判定失敗', () => withOverlay(['idle'], ({ overlay, path }) => {
    assert.isTrue(overlay.hasFailed(path));
  }));

  suite.test('連發：每發重播一次攻擊動作', () => withOverlay([], ({ overlay, calls }) => {
    const shots = (): number => calls().filter(n => n === 'attack_bow').length;
    overlay.play('u', 'attack', 'bow', PLAN);
    overlay.update(0);
    assert.equals(1, shots());
    overlay.update(0.13);
    assert.equals(2, shots());
    overlay.update(0.13);
    assert.equals(3, shots());
    overlay.update(0.5);
    assert.equals(3, shots(), '播完不再重播');
  }));

  suite.test('連發途中受擊：取消剩下的重播', () => withOverlay([], ({ overlay, calls }) => {
    overlay.play('u', 'attack', 'bow', PLAN);
    overlay.update(0);
    overlay.play('u', 'hit');
    overlay.update(0.13);
    overlay.update(0.13);
    assert.equals(1, calls().filter(n => n === 'attack_bow').length);
    assert.equals('hit', calls()[calls().length - 1]);
  }));

  suite.test('時間表：掉幀跨過兩發只重播一次；沒有連發回 null', () => {
    const replay = createVolleyReplay([0.26, 0.13])!;
    assert.isTrue(stepVolleyReplay(replay, 1));
    assert.equals(0, replay.offsets.length);
    assert.isTrue(createVolleyReplay([]) === null);
  });

  return suite;
}
