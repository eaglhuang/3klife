/**
 * QLoaderReview.test.ts — 載入器設計複審的回歸測試（腳點座標系、路徑安全、騎乘旗標、鏡像 skin、骨架實際 clip 降級）。
 * 使用貼近真實 bundle manifest 的手寫文字（數值取自合約文件），不含任何資產。
 */
import { assert, TestSuite } from './TestRunner';
import { parseManifest, isSafeRelPath } from '../assets/scripts/battle/shared/QBundleManifest';
import { QGeneralRegistry, makeQBundleConfig } from '../assets/scripts/battle/shared/QGeneralRegistry';
import { resolveAllClips } from '../assets/scripts/battle/shared/QClipResolver';
import { imageToSpine, qDisplayScale } from '../assets/scripts/battle/shared/QBundleScale';

const CLIPS = { idle: 'idle', walk: 'walk_in_place', run: 'run', attack: 'spear_thrust', hit: 'hit', death: 'death_fall', mount: null, ride: null };
const REAL = {
  schema: 1, generated_at: 'x', scale_unit: '1H=head height px, per general in one_h_px',
  generals: [
    { id: 'machao', status: 'REVIEW', dir: 'generals/machao/', skeleton: 'machao.json', atlas: 'machao.atlas', pages: ['machao_1.png'], views: ['front', 'back'],
      skins: ['default', 'hand_mirror', 'view_back'], one_h_px: 298, anchors: { foot: [330, 1245], grip: [121.6, 725.5], mount_seat: null },
      slots: { weapon: 'spear1', shadow: null }, clips: CLIPS, mounted: false, mount: null },
    // mounted=true 但骨架內沒有馬（mount／ride clip 皆 null）：關羽、呂布目前的實際狀態
    { id: 'guan_yu', status: 'DRAFT', dir: 'generals/guan_yu/', skeleton: 'guan_yu.json', atlas: 'guan_yu.atlas', one_h_px: 298,
      anchors: { foot: [330, 1245], grip: [121.6, 725.5], mount_seat: [505, 345] }, slots: { weapon: 'spear1', shadow: null }, clips: CLIPS, mounted: true },
    { id: 'cav', status: 'REVIEW', dir: 'generals/cav/', skeleton: 'cav.json', atlas: 'cav.atlas', one_h_px: 298,
      anchors: { foot: null, grip: null, mount_seat: [-9.3, -8.3] }, slots: {}, clips: { idle: 'idle', walk: 'walk', run: 'gallop', attack: 'attack_spear', hit: 'hit', death: null, mount: 'mount_idle', ride: 'rider_idle' }, mounted: true },
    { id: 'evil', status: 'PASS', dir: '../../etc/', skeleton: 'x.json', atlas: 'http://e.com/a.atlas', one_h_px: 298 },
    { id: 'evil2', status: 'PASS', dir: 'generals/e/', skeleton: '/abs/x.json', one_h_px: 298 },
  ],
};

export function createQLoaderReviewSuite(): TestSuite {
  const s = new TestSuite('QLoaderReview (載入器設計複審回歸)');
  const reg = () => { const r = new QGeneralRegistry(makeQBundleConfig({ allowStatuses: ['PASS', 'REVIEW', 'DRAFT'] })); r.load(REAL); return r; };

  s.test('腳點：footOffset 恆為 (0,0)；anchors.foot 圖像座標不可當偏移', () => {
    const l = reg().lookup('machao');
    assert.isTrue(l.ok);
    if (l.ok) {
      assert.equals(0, l.entry.footOffset.x); assert.equals(0, l.entry.footOffset.y);
      assert.equals(1245, l.entry.anchors.foot![1]); // 原始錨點保留供診斷
    }
  });
  s.test('座標換算：圖像座標（y 向下）→ Spine（原點＝腳底、y 向上）', () => {
    const g = imageToSpine([121.6, 725.5], [330, 1245])!;
    assert.isTrue(Math.abs(g.x - (-208.4)) < 1e-9 && Math.abs(g.y - 519.5) < 1e-9);
    assert.equals(null, imageToSpine([1, 2], null)); assert.equals(null, imageToSpine(null, [1, 2]));
    const l = reg().lookup('machao');
    assert.isTrue(l.ok && l.entry.gripSpine!.y === 519.5);
    const c = reg().lookup('cav');
    assert.isTrue(c.ok && c.entry.gripSpine === null);
  });
  s.test('路徑安全：.. 、絕對路徑、URL、反斜線被拒（當 null 並記 issue）→ 無骨架可用', () => {
    assert.isTrue(!isSafeRelPath('../a') && !isSafeRelPath('/a') && !isSafeRelPath('http://x') && !isSafeRelPath('a\\b') && !isSafeRelPath('a/../b') && !isSafeRelPath('C:/x'));
    assert.isTrue(isSafeRelPath('generals/a/') && isSafeRelPath('a.b.json'));
    const p = parseManifest(REAL);
    assert.isTrue(p.manifest!.generals.find(g => g.id === 'evil')!.dir === null);
    assert.isTrue(p.manifest!.generals.find(g => g.id === 'evil')!.atlas === null);
    assert.isTrue(p.issues.some(i => i.generalId === 'evil2' && i.field === 'skeleton'));
    const l = reg().lookup('evil2');
    assert.isTrue(!l.ok && l.reason === 'skeleton_missing');
  });
  s.test('騎乘：mounted 旗標但無 mount／ride clip → rideable=false、不套 mountedFactor、warning；真騎兵 rideable', () => {
    const r = new QGeneralRegistry(makeQBundleConfig({ allowStatuses: ['PASS', 'REVIEW', 'DRAFT'], scale: { mountedFactor: 0.5 } }));
    r.load(REAL);
    const g = r.lookup('guan_yu'); const c = r.lookup('cav');
    assert.isTrue(g.ok && !g.entry.rideable && g.entry.warnings.includes('mounted_flag_without_mount_clip') && !g.entry.lighting.mounted);
    assert.isTrue(g.ok && Math.abs(g.entry.displayScale! - 24 / 298) < 1e-12);
    assert.isTrue(c.ok && c.entry.rideable && c.entry.lighting.mounted);
    assert.isTrue(c.ok && Math.abs(c.entry.displayScale! - (24 / 298) * 0.5) < 1e-12);
  });
  s.test('skin：有 hand_mirror／view_back 才給名；缺則 null', () => {
    const m = reg().lookup('machao'); const c = reg().lookup('cav');
    assert.isTrue(m.ok && m.entry.mirrorSkin === 'hand_mirror' && m.entry.backSkin === 'view_back');
    assert.isTrue(c.ok && c.entry.mirrorSkin === null && c.entry.backSkin === null);
  });
  s.test('shadow slot 為 null → warning shadow_slot_missing，bindShadow 不訂閱（既有測試涵蓋）', () => {
    const m = reg().lookup('machao');
    assert.isTrue(m.ok && m.entry.warnings.includes('shadow_slot_missing') && m.entry.lighting.shadowSlot === null);
  });
  s.test('骨架實際 clip 降級：manifest 宣告 death_fall 但骨架沒有 → 走 hit 淡出；walk_in_place 缺 → run 0.7 倍', () => {
    const has = (n: string) => ['idle', 'hit', 'run', 'spear_thrust'].includes(n);
    const r = resolveAllClips(CLIPS, has);
    assert.isTrue(r.death.clip === 'hit' && r.death.fadeOut && r.death.degraded);
    assert.isTrue(r.walk.clip === 'run' && r.walk.timeScale === 0.7);
    assert.isTrue(r.attack.clip === 'spear_thrust' && !r.attack.degraded);
    // 不傳 hasAnimation 時信任 manifest（entry.resolvedClips 的行為）
    assert.equals('death_fall', resolveAllClips(CLIPS).death.clip);
  });
  s.test('縮放：非法 targetHeadPx／mountedFactor 回預設而不是 NaN／0', () => {
    assert.isTrue(Math.abs(qDisplayScale(298, { targetHeadPx: NaN })! - 24 / 298) < 1e-12);
    assert.isTrue(Math.abs(qDisplayScale(298, { targetHeadPx: -5 })! - 24 / 298) < 1e-12);
    assert.isTrue(Math.abs(qDisplayScale(298, { mounted: true, mountedFactor: 0 })! - 24 / 298) < 1e-12);
  });
  s.test('slots 的 __proto__ 鍵被略過（不污染原型）', () => {
    const p = parseManifest(`{"schema":1,"generals":[{"id":"a","skeleton":"a.json","slots":{"__proto__":"x","weapon":"w"}}]}`);
    const sl = p.manifest!.generals[0].slots;
    assert.isTrue(sl.weapon === 'w' && Object.getPrototypeOf(sl) === Object.prototype && (sl as any).__proto__ === Object.prototype);
  });
  return s;
}
