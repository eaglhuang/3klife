// @spec-source → PROG-2-12123（戰場單位 Spine 載入前先顯示 Q 版替身，過程不載 3D 模型）
import { assert, TestSuite } from './TestRunner';
import { UnitChibiPlaceholder, PLACEHOLDER_HEIGHT_PX, ENEMY_GENERAL_PLACEHOLDER_SCALE } from '../assets/scripts/battle/views/UnitChibiPlaceholder';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cc: Any = require('cc');

class FakeNode {
  public isValid = true; public active = true; public layer = 0; public parent: FakeNode | null = null; public children: FakeNode[] = [];
  public x = 0; public y = 0; public sx = 1;
  private comps: unknown[] = [];
  constructor(public name: string) {}
  addChild(node: FakeNode): void { node.parent = this; this.children.push(node); }
  addComponent(Type: new () => unknown): unknown { const c = new Type(); this.comps.push(c); return c; }
  getComponent(Type: new () => unknown): unknown { return this.comps.find(c => c instanceof Type) ?? null; }
  setSiblingIndex(_i: number): void { /* fake */ }
  setPosition(x: number, y: number): void { this.x = x; this.y = y; }
  setScale(x: number): void { this.sx = x; }
  destroy(): void { this.isValid = false; }
}
class FakeSprite { static SizeMode = { CUSTOM: 0 }; sizeMode = 0; spriteFrame: unknown = null; color: unknown = null; }
class FakeUITransform { width = 0; height = 0; setContentSize(w: number, h: number): void { this.width = w; this.height = h; } setAnchorPoint(): void { /* fake */ } }
class FakeColor { constructor(public r = 255, public g = 255, public b = 255, public a = 255) {} }

/** 暫時把 cc 換成最小替身（node.active 等才真的有作用），跑完還原。 */
async function withFakeCc(fn: () => Promise<void>): Promise<void> {
  const keys = ['Node', 'Sprite', 'UITransform', 'Color'];
  const saved: Record<string, unknown> = {};
  for (const k of keys) saved[k] = cc[k];
  cc.Node = FakeNode; cc.Sprite = FakeSprite; cc.UITransform = FakeUITransform; cc.Color = FakeColor;
  try { await fn(); } finally { for (const k of keys) cc[k] = saved[k]; }
}

const tick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

function makeRig(loaderCalls: string[] = [], own: (id: string) => Promise<Any> = async () => null): { root: FakeNode; placeholder: UnitChibiPlaceholder } {
  const root = new FakeNode('root');
  const placeholder = new UnitChibiPlaceholder(() => root as Any, () => 1, async () => { loaderCalls.push('load'); return { originalSize: { width: 200, height: 400 } } as Any; }, own);
  return { root, placeholder };
}

/** 模擬 lateUpdate 的單位流程：Spine 回 shown 就收替身，沒回就放替身。 */
function frame(placeholder: UnitChibiPlaceholder, id: string, spineShown: boolean, kind: 'troop' | 'general' = 'troop'): void {
  if (spineShown) placeholder.hide(id);
  else placeholder.sync(id, kind, false, 10, 20, true);
}

export function createUnitChibiPlaceholderSuite(): TestSuite {
  const suite = new TestSuite('UnitChibiPlaceholder (Spine 前先顯示 Q 版替身，不載 3D 模型 PROG-2-12123)');

  suite.test('替身圖沒載好：sync 回 false 並觸發載入，載好後才顯示', () => withFakeCc(async () => {
    const calls: string[] = [];
    const { root, placeholder } = makeRig(calls);
    assert.isFalse(placeholder.sync('u1', 'troop', false, 0, 0));
    assert.equals(0, root.children.length);
    await placeholder.preload();
    assert.isTrue(placeholder.ready);
    assert.isTrue(placeholder.sync('u1', 'troop', false, 0, 0));
    assert.equals(1, root.children.length);
    assert.equals(1, calls.length, '全場共用一張圖，只載一次');
  }));

  suite.test('單位建立：先顯示替身，Spine 好了同一幀換掉；全程只有 2D 節點', () => withFakeCc(async () => {
    const { root, placeholder } = makeRig();
    await placeholder.preload();
    frame(placeholder, 'u1', false);
    frame(placeholder, 'u1', false);
    assert.equals(1, placeholder.activeCount, 'Spine 沒好時有替身');
    const node = root.children[0];
    assert.isTrue(node.active);
    assert.isTrue(node.x === 10 && node.y === 20, '替身在 Spine 腳點');
    frame(placeholder, 'u1', true);
    assert.equals(0, placeholder.activeCount, 'Spine 顯示的同一幀替身收掉');
    assert.isFalse(node.active);
    assert.isTrue(root.children.every(c => c.name === 'ChibiPlaceholder'), '只有 2D 替身節點');
    assert.isTrue(!!node.getComponent(FakeSprite), '替身是 2D Sprite');
  }));

  suite.test('節點重用：收掉的節點下一個單位直接拿，不新建', () => withFakeCc(async () => {
    const { root, placeholder } = makeRig();
    await placeholder.preload();
    frame(placeholder, 'u1', false);
    const first = root.children[0];
    frame(placeholder, 'u1', true);
    assert.equals(1, placeholder.pooledCount);
    frame(placeholder, 'u2', false);
    assert.equals(1, root.children.length, '沒有多建節點');
    assert.isTrue(root.children[0] === first);
    assert.equals(0, placeholder.pooledCount);
    assert.isTrue(first.active);
  }));

  suite.test('小兵與武將大小不同、敵方鏡像', () => withFakeCc(async () => {
    const { root, placeholder } = makeRig();
    await placeholder.preload();
    placeholder.sync('t', 'troop', false, 0, 0);
    placeholder.sync('g', 'general', false, 0, 0);
    placeholder.sync('e', 'general', true, 0, 0);
    const [t, g, e] = root.children;
    assert.equals(PLACEHOLDER_HEIGHT_PX.troop, (t.getComponent(FakeUITransform) as FakeUITransform).height);
    assert.equals(PLACEHOLDER_HEIGHT_PX.general, (g.getComponent(FakeUITransform) as FakeUITransform).height);
    // 敵方主將縮小三成，腳底點不動
    assert.equals(PLACEHOLDER_HEIGHT_PX.general * ENEMY_GENERAL_PLACEHOLDER_SCALE, (e.getComponent(FakeUITransform) as FakeUITransform).height);
    assert.equals(0.7, ENEMY_GENERAL_PLACEHOLDER_SCALE);
    assert.equals(0, e.y);
    assert.equals(1, t.sx);
    assert.equals(-1, e.sx, '敵方面向左');
  }));

  suite.test('視野外：節點保留但隱藏；destroy 清空', () => withFakeCc(async () => {
    const { root, placeholder } = makeRig();
    await placeholder.preload();
    placeholder.sync('u1', 'troop', false, 0, 0, false);
    assert.isFalse(root.children[0].active);
    placeholder.destroy();
    assert.equals(0, placeholder.activeCount);
    assert.equals(0, placeholder.pooledCount);
    assert.isFalse(placeholder.ready);
  }));

  suite.test('敵方主將：本人 Q 版圖載好後換上，縮放／染色／翻面照舊；我方與小兵維持通用圖', () => withFakeCc(async () => {
    const own = { originalSize: { width: 300, height: 500 } };
    const asked: string[] = [];
    const { root, placeholder } = makeRig([], async (id) => { asked.push(id); return own as Any; });
    await placeholder.preload();
    const call = (): boolean => placeholder.sync('e', 'general', true, 0, 0, true, 'zhang_ning');
    assert.isTrue(call(), '本人圖還在載：先放通用替身，不空白');
    const node = root.children[0];
    const sprite = node.getComponent(FakeSprite) as FakeSprite;
    assert.isTrue(sprite.spriteFrame !== own);
    await tick();
    call();
    assert.isTrue(sprite.spriteFrame === own, '載好換本人圖');
    const t = node.getComponent(FakeUITransform) as FakeUITransform;
    const h = PLACEHOLDER_HEIGHT_PX.general * ENEMY_GENERAL_PLACEHOLDER_SCALE;
    assert.equals(h, t.height);
    assert.equals(h * 300 / 500, t.width);
    assert.equals(-1, node.sx);
    assert.equals(170, (sprite.color as FakeColor).g);
    // 池內節點換給別人：不能留著前一位的圖
    placeholder.hide('e');
    placeholder.sync('t', 'troop', true, 0, 0, true, 'zhang_ning');
    assert.isTrue(sprite.spriteFrame !== own, '小兵用通用圖');
    placeholder.sync('p', 'general', false, 0, 0, true, 'zhang_ning');
    assert.isTrue((root.children[1].getComponent(FakeSprite) as FakeSprite).spriteFrame !== own, '我方主將不變');
    assert.equals(1, asked.length, '同一人只載一次');
  }));

  suite.test('本人 Q 版圖沒有或載入失敗：一直是通用替身，不重試', () => withFakeCc(async () => {
    for (const fail of [async () => null, async () => { throw new Error('boom'); }]) {
      let calls = 0;
      const { root, placeholder } = makeRig([], () => { calls++; return fail(); });
      await placeholder.preload();
      for (let i = 0; i < 3; i++) {
        assert.isTrue(placeholder.sync('e', 'general', true, 0, 0, true, 'x'));
        await tick();
      }
      assert.isTrue(!!(root.children[0].getComponent(FakeSprite) as FakeSprite).spriteFrame);
      assert.equals(1, calls);
    }
  }));

  suite.test('預設載入器：清單有才讀本人 Q 版圖；清單沒有就不發請求', () => withFakeCc(async () => {
    const paths: string[] = [];
    const own = { originalSize: { width: 300, height: 500 } };
    const resource = services().resource as Any;
    const saved = { loadJson: resource.loadJson, loadSpriteFrame: resource.loadSpriteFrame };
    resource.loadJson = async () => ({ kinds: { chibi: ['zhang_ning'] } });
    resource.loadSpriteFrame = async (p: string) => { paths.push(p); return own; };
    try {
      const root = new FakeNode('root');
      const placeholder = new UnitChibiPlaceholder(() => root as Any, () => 1, async () => ({ originalSize: { width: 1, height: 2 } }) as Any);
      await placeholder.preload();
      placeholder.sync('a', 'general', true, 0, 0, true, 'zhang-ning');
      placeholder.sync('b', 'general', true, 0, 0, true, 'nobody');
      await tick();
      placeholder.sync('a', 'general', true, 0, 0, true, 'zhang-ning');
      assert.equals('sprites/generals/chibi/zhang_ning_chibi', paths.join(','));
      assert.isTrue((root.children[0].getComponent(FakeSprite) as FakeSprite).spriteFrame === own);
    } finally { Object.assign(resource, saved); }
  }));

  suite.test('場邊主將後備（UnitRenderer）：缺 Spine 才帶本人 id，Spine 還在載不帶', () => {
    const passed: Array<string | undefined> = [];
    const self = {
      generalStandees: { remove: () => undefined, sync: () => false },
      silhouettes: { remove: () => undefined, sync: () => undefined },
      placeholders: { hide: () => undefined, sync: (...a: unknown[]) => { passed.push(a[6] as string | undefined); return true; } },
      spineUnits: { hasFailed: (p: string) => p === 'broken' },
    };
    const view = { labelNode: { active: true } };
    // 用 require：靜態 import 會把整個 UnitRenderer 拉進測試型別檢查（cc 替身型別不全）
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { UnitRenderer } = require('../assets/scripts/battle/views/UnitRenderer') as Any;
    for (const path of [undefined, 'broken', 'loading']) {
      UnitRenderer.prototype.syncGeneralFallback.call(self, view, 'enemy', { id: 'zhang_ning' }, path, false, 0, 0);
    }
    assert.equals('zhang_ning,zhang_ning,', passed.join(','));
  });

  suite.test('格上主將（缺 Spine 分支）也帶本人 id', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    const src = fs.readFileSync(`${__dirname}/../assets/scripts/battle/views/UnitRenderer.ts`, 'utf8');
    assert.isTrue(/STANDEE_HEIGHT_PX, view\.labelNode\.active, general\.id, femaleIdOf\(general\)\);/.test(src));
  });

  suite.test('戰場單位程式不再引用 3D 模型，3D 單位資產已移除', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    const dir = path.join(__dirname, '..', 'assets', 'scripts', 'battle', 'views');
    for (const f of ['UnitRenderer.ts', 'BattleShaderWarmup.ts']) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8');
      assert.isFalse(/units\/troops|UnitAssetCatalog|\.glb|ensureTroopFormation|ensureGeneralHeroModel|heroine-toon/.test(src), `${f} 不應再有 3D 單位載入`);
    }
    assert.isFalse(fs.existsSync(path.join(__dirname, '..', 'assets', 'resources', 'units', 'troops')), '3D 單位資產已移除');
  });

  return suite;
}
