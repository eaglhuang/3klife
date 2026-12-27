/**
 * SpineAtlasMerge — 戰場 Spine 多頁圖集合併的 atlas 文字改寫（PROG-2-10270）
 * 重點：region 的 bounds 要依所在頁平移、其他屬性原樣保留、不支援的格式回傳 null（呼叫端退回原資料）。
 */
import { assert, TestSuite } from './TestRunner';
import { acquireMergedSkeleton, imageOf, isSpineAtlasMergeEnabled, mergedSkeletonCount, mergeAtlasText, setSpineAtlasMergeEnabled } from '../assets/scripts/battle/views/SpineAtlasMerge';

const ATLAS = [
  'a.png', 'size: 512,512', 'filter: Linear,Linear', 'pma: false',
  'head', 'bounds: 2,2,171,169',
  'arm', 'bounds: 177,2,114,119', 'offsets: 1,2,120,130', 'rotate: 90',
  '',
  'b.png', 'size: 512,512', 'filter: Linear,Linear', 'pma: false',
  'body', 'bounds: 2,254,428,247',
  '',
  'c.png', 'size: 256,512', 'filter: Linear,Linear', 'pma: false',
  'tail', 'bounds: 2,2,140,172',
].join('\n');
const PAGES = [{ name: 'a.png', width: 512, height: 512 }, { name: 'b.png', width: 512, height: 512 }, { name: 'c.png', width: 256, height: 512 }];

export function createSpineAtlasMergeSuite(): TestSuite {
  const suite = new TestSuite('SpineAtlasMerge (多頁圖集合併 PROG-2-10270)');

  suite.test('三頁併成 2x2 格子，bounds 依頁平移，其他屬性保留', () => {
    const merged = mergeAtlasText(ATLAS, PAGES);
    assert.isTrue(!!merged, '應可合併');
    const m = merged!;
    assert.equals(1024, m.width); assert.equals(1024, m.height);
    assert.equals(JSON.stringify([{ x: 0, y: 0 }, { x: 512, y: 0 }, { x: 0, y: 512 }]), JSON.stringify(m.origins));
    const lines = m.text.split('\n');
    assert.equals('merged-atlas.png', lines[0]);
    assert.equals(1, lines.filter(l => l.endsWith('.png')).length, '只剩一頁');
    assert.equals(1, lines.filter(l => l.startsWith('size:')).length, '頁表頭只留一份');
    assert.isTrue(lines.includes('bounds: 2,2,171,169'), '第一頁不平移');
    assert.isTrue(lines.includes('bounds: 514,254,428,247'), '第二頁 x 平移 512');
    assert.isTrue(lines.includes('bounds: 2,514,140,172'), '第三頁 y 平移 512');
    assert.isTrue(lines.includes('offsets: 1,2,120,130') && lines.includes('rotate: 90'), 'offsets／rotate 原樣保留');
  });

  suite.test('不支援的情況一律回傳 null：舊格式、預乘貼圖、超過上限、頁名對不上', () => {
    assert.isTrue(mergeAtlasText('a.png\nsize: 8,8\nhead\n  xy: 0, 0\n  size: 4, 4', PAGES) === null, '舊格式 xy:');
    assert.isTrue(mergeAtlasText(ATLAS.replace('pma: false', 'pma: true'), PAGES) === null, '預乘貼圖');
    assert.isTrue(mergeAtlasText(ATLAS, PAGES, 512) === null, '合併後超過單邊上限');
    assert.isTrue(mergeAtlasText(ATLAS, [{ name: 'x.png', width: 512, height: 512 }, { name: 'y.png', width: 512, height: 512 }]) === null, '頁名對不上');
    assert.isTrue(mergeAtlasText(ATLAS, [PAGES[0]]) === null, '單頁不合併');
  });

  suite.test('來源圖被釋放（src 清空、未 complete）時不合併：回傳原資料、不建新貼圖', () => {
    class FakeImageElement { complete = false; naturalWidth = 0; }
    const g = globalThis as unknown as { HTMLImageElement?: unknown };
    const prev = g.HTMLImageElement;
    g.HTMLImageElement = FakeImageElement;
    setSpineAtlasMergeEnabled(true);
    try {
      const page = (w: number, h: number) => ({ width: w, height: h, image: { isValid: true, data: new FakeImageElement() } });
      const source = {
        name: 'fake-cavalry', skeletonJson: {}, atlasText: ATLAS, scale: 1, _uuid: 'fake-cavalry-uuid',
        textureNames: ['a.png', 'b.png', 'c.png'],
        textures: [page(512, 512), page(512, 512), page(256, 512)],
      } as unknown as Parameters<typeof acquireMergedSkeleton>[0];
      const before = mergedSkeletonCount();
      const got = acquireMergedSkeleton(source);
      assert.isTrue(got === source, '讀不到像素就回原資料');
      assert.equals(before, mergedSkeletonCount(), '不該建立合併版');
    } finally {
      g.HTMLImageElement = prev;
      setSpineAtlasMergeEnabled(null);
    }
  });

  suite.test('開關：手動設定優先，null 回到預設（測試環境非瀏覽器＝關）', () => {
    setSpineAtlasMergeEnabled(null);
    assert.isTrue(!isSpineAtlasMergeEnabled(), '非桌機瀏覽器預設關閉');
    setSpineAtlasMergeEnabled(true);
    assert.isTrue(isSpineAtlasMergeEnabled(), '手動開');
    setSpineAtlasMergeEnabled(null);
  });

  suite.test('imageOf：壓縮貼圖（ASTC）回傳 null，一般貼圖回傳像素、沒圖回傳 null', () => {
    const pixels = new Uint8Array(4);
    const tex = (image: unknown) => ({ image }) as never;
    assert.isTrue(imageOf(tex({ data: pixels, isCompressed: false })) === pixels, '一般貼圖要回像素');
    assert.isTrue(imageOf(tex({ data: pixels, isCompressed: true })) === null, '壓縮貼圖不能當 RGBA 拷貝');
    assert.isTrue(imageOf(tex(null)) === null, '沒有 image 回傳 null');
    assert.isTrue(imageOf(tex({ data: null })) === null, '沒有 data 回傳 null');
  });

  return suite;
}
