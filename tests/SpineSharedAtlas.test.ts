/**
 * SpineSharedAtlas — 小兵共用圖集路徑對應與離線腳本的純函式（PROG-2-10566）
 */
import { assert, TestSuite } from './TestRunner';
import { isSpineSharedAtlasEnabled, setSpineSharedAtlasEnabled, sharedSoldierPath } from '../assets/scripts/battle/views/SpineSharedAtlas';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const packer = require('../tools_node/pack-soldier-shared-atlas.js') as {
  parseAtlas: (t: string) => { error?: string; regions?: Array<{ name: string; bounds: { x: number; y: number; w: number; h: number } }>; size?: number[] };
  shelfPack: (r: Array<{ w: number; h: number }>, w: number, h: number) => { pos: Array<{ x: number; y: number }>; height: number } | null;
  buildAtlasText: (p: unknown, name: string, w: number, h: number, o: Array<{ x: number; y: number }>) => string;
};

const ATLAS = ['a.png', 'size: 512,512', 'filter: Linear,Linear', 'pma: false', 'head', 'bounds: 2,2,60,80', 'torso', 'bounds: 66,2,100,50'].join('\n');

export function createSpineSharedAtlasSuite(): TestSuite {
  const suite = new TestSuite('SpineSharedAtlas (小兵共用圖集 PROG-2-10566)');

  suite.test('路徑對應：只處理單頁小兵，騎兵／武將／格式不符回傳 null', () => {
    assert.equals('spine-shared/soldiers/soldier_infantry_red', sharedSoldierPath('spine/soldiers/soldier_infantry_red/soldier_infantry_red'));
    assert.equals(null, sharedSoldierPath('spine/soldiers/soldier_cavalry_blue/soldier_cavalry_blue__mount_horse_bay'));
    assert.equals(null, sharedSoldierPath('spine/soldiers/soldier_cavalry_red/soldier_cavalry_red'));
    assert.equals(null, sharedSoldierPath('spine/generals/lu_bu/lu_bu'));
    assert.equals(null, sharedSoldierPath('spine/soldiers/a/b'));
  });

  suite.test('開關：手動設定優先，預設開', () => {
    setSpineSharedAtlasEnabled(null);
    assert.isTrue(isSpineSharedAtlasEnabled(), '預設開');
    setSpineSharedAtlasEnabled(false);
    assert.isTrue(!isSpineSharedAtlasEnabled(), '手動關');
    setSpineSharedAtlasEnabled(null);
  });

  suite.test('離線腳本：解析單頁 atlas、拒絕多頁與旋轉', () => {
    const p = packer.parseAtlas(ATLAS);
    assert.isTrue(!p.error, '應解析成功');
    assert.equals(2, p.regions!.length);
    assert.equals(66, p.regions![1].bounds.x);
    assert.equals('multi-page', packer.parseAtlas(ATLAS + '\nb.png\nsize: 8,8\nx\nbounds: 0,0,1,1').error);
    assert.isTrue(!!packer.parseAtlas(ATLAS.replace('bounds: 2,2,60,80', 'bounds: 2,2,60,80\nrotate: 90')).error, '旋轉不支援');
  });

  suite.test('離線腳本：裝箱不重疊、不超寬；超高回傳 null；改寫 atlas 只動頁名與 bounds', () => {
    const rects = [{ w: 100, h: 50 }, { w: 80, h: 70 }, { w: 60, h: 20 }, { w: 120, h: 40 }];
    const r = packer.shelfPack(rects, 200, 1000)!;
    assert.isTrue(!!r, '應可裝箱');
    rects.forEach((a, i) => {
      assert.isTrue(r.pos[i].x + a.w <= 200, '不超寬');
      rects.forEach((b, j) => {
        if (i >= j) return;
        const overlap = r.pos[i].x < r.pos[j].x + b.w && r.pos[j].x < r.pos[i].x + a.w && r.pos[i].y < r.pos[j].y + b.h && r.pos[j].y < r.pos[i].y + a.h;
        assert.isTrue(!overlap, `矩形 ${i}/${j} 不重疊`);
      });
    });
    assert.equals(null, packer.shelfPack(rects, 200, 10));
    const text = packer.buildAtlasText(packer.parseAtlas(ATLAS), 'sheet.png', 2048, 1400, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);
    assert.equals('sheet.png\nsize: 2048,1400\nfilter: Linear,Linear\npma: false\nhead\nbounds: 10,20,60,80\ntorso\nbounds: 30,40,100,50\n', text);
  });

  suite.test('打包前建圖腳本：分頁依基礎兵種、格間距 ≥2、超框回傳 null', () => {
    const builder = require('../tools_node/build-soldier-spine-sheets.js') as {
      artOf: (n: string) => string;
      splitGroups: (s: Array<{ name: string }>) => Array<Array<{ name: string }>>;
      packSlots: (s: Array<{ w: number; h: number }>, size?: number) => Array<{ x: number; y: number }> | null;
      GAP: number; PAD: number;
    };
    assert.equals('infantry', builder.artOf('soldier_infantry_red'));
    const [first, second] = builder.splitGroups([{ name: 'soldier_bow_blue' }, { name: 'soldier_navy_red' }]);
    assert.equals(1, first.length);
    assert.equals(1, second.length);
    const slots = [{ w: 50, h: 30 }, { w: 40, h: 40 }, { w: 60, h: 20 }];
    const pos = builder.packSlots(slots, 120)!;
    assert.isTrue(!!pos, '應可裝箱');
    slots.forEach((a, i) => slots.forEach((b, j) => {
      if (i >= j) return;
      const gapX = Math.max(pos[j].x - (pos[i].x + a.w), pos[i].x - (pos[j].x + b.w));
      const gapY = Math.max(pos[j].y - (pos[i].y + a.h), pos[i].y - (pos[j].y + b.h));
      assert.isTrue(gapX >= 0 || gapY >= 0, `格 ${i}/${j} 不重疊`);
    }));
    assert.isTrue(builder.GAP + 2 * builder.PAD >= 2, '內容間距至少 2px');
    assert.equals(null, builder.packSlots([{ w: 200, h: 10 }], 120));
  });

  suite.test('按需載入：場上只用第一張兵種的遭遇，不需要第二張圖集', () => {
    const builder = require('../tools_node/build-soldier-spine-sheets.js') as {
      splitGroups: (s: Array<{ name: string }>) => Array<Array<{ name: string }>>;
    };
    const usage = require('../tools_node/soldier-troop-usage.js') as { artsOfEncounter: (e: unknown) => string[] };
    const encounters = (require('../assets/resources/data/encounters.json') as { encounters: Array<{ id: string; enemyInitialDeployment: unknown }> }).encounters;
    const needsSecond = (arts: string[]) => builder.splitGroups(arts.map(a => ({ name: `soldier_${a}_red` })))[1].length > 0;
    // 第一張只裝基礎四兵種：遭遇表中只出現這些兵種的關卡，不得觸發第二張
    assert.isTrue(!needsSecond(['bow', 'infantry']), '長板坡突圍不需第二張');
    assert.isTrue(!needsSecond(['engineer', 'infantry', 'shield']), '年終守城・初不需第二張');
    assert.isTrue(needsSecond(['spear', 'infantry']), '含槍兵才需第二張');
    const firstOnly = encounters.filter(e => !needsSecond(usage.artsOfEncounter(e)));
    assert.isTrue(firstOnly.length >= 5, `遭遇表中至少 5 關只需第一張（實際 ${firstOnly.length}）`);
  });

  return suite;
}
