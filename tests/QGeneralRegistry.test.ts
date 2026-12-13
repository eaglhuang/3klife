/**
 * QGeneralRegistry.test.ts — Q 武將 bundle manifest 載入層（驗證器、registry、clip 降級、1H 縮放、光影 slot 接線）。
 * 只用手寫的假 manifest 文字，不含任何資產資料。
 */
import { assert, TestSuite } from './TestRunner';
import { parseManifest } from '../assets/scripts/battle/shared/QBundleManifest';
import { QGeneralRegistry, makeQBundleConfig } from '../assets/scripts/battle/shared/QGeneralRegistry';
import { degradedReasons, resolveAllClips, resolveClip } from '../assets/scripts/battle/shared/QClipResolver';
import { DEFAULT_BATTLE_HEAD_PX, footOffsetOf, qDisplayScale } from '../assets/scripts/battle/shared/QBundleScale';
import { bindShadow, lightingBindingOf } from '../assets/scripts/battle/shared/QLightingSlots';

const FULL_CLIPS = { idle: 'idle', walk: 'walk', run: 'run', attack: 'attack', hit: 'hit', death: 'death', mount: null, ride: null };
const FAKE = JSON.stringify({
  schema: 1, generated_at: '2026-12-13T00:00:00Z', scale_unit: '1H=head height px',
  generals: [
    { id: 'pang_de', name: '龐德', status: 'PASS', status_reason: 'ok', dir: 'generals/pang_de/', skeleton: 'pang_de.json', atlas: 'pang_de.atlas',
      pages: ['pang_de.png'], views: ['front', 'side'], skins: ['default'], one_h_px: 120,
      anchors: { foot: [3, -4], grip: [10, 20], mount_seat: null }, slots: { weapon: 'w', shadow: 'sh' }, clips: FULL_CLIPS, mounted: false, known_issues: [] },
    { id: 'ma_chao', status: 'REVIEW', dir: 'generals/ma_chao', skeleton: 'ma_chao.skel', atlas: 'ma_chao.atlas', one_h_px: 100,
      anchors: { foot: [0, 0], grip: null, mount_seat: [5, 60] }, slots: { shadow: null }, clips: { idle: 'idle', walk: 'walk', ride: 'ride' }, mounted: true },
    { id: 'draft_guy', status: 'DRAFT', status_reason: '腿未綁', dir: 'generals/draft_guy/', skeleton: 'd.json' },
    { id: 'no_skel', status: 'PASS', dir: 'generals/no_skel/' },
    { name: '沒有 id' },
  ],
});

export function createQGeneralRegistrySuite(): TestSuite {
  const s = new TestSuite('QGeneralRegistry (Q 武將 bundle 載入層)');

  // ── manifest 驗證 ──
  s.test('schema 不是 1 → 明確 reason、不丟例外', () => {
    const r = parseManifest({ schema: 2, generals: [] });
    assert.isTrue(!r.ok && r.reason === 'manifest_schema_unsupported:2');
    assert.isTrue(parseManifest('not json').reason === 'manifest_json_invalid');
    assert.isTrue(parseManifest(null).reason === 'manifest_not_object');
    assert.isTrue(parseManifest([]).reason === 'manifest_not_object');
  });
  s.test('欄位缺漏以 null／空陣列補；無 id 的武將略過並記 issue', () => {
    const r = parseManifest(FAKE);
    assert.isTrue(r.ok);
    const gs = r.manifest!.generals;
    assert.equals(4, gs.length);
    const g = gs.find(x => x.id === 'draft_guy')!;
    assert.equals(null, g.atlas); assert.equals(null, g.one_h_px); assert.equals(null, g.anchors.foot);
    assert.equals(0, g.pages.length); assert.equals(false, g.mounted); assert.equals(null, g.clips.death);
    assert.isTrue(r.issues.some(i => i.field === 'id'));
  });
  s.test('generals 缺漏視為空；重複 id 保留第一筆；壞 one_h_px、壞 status 當 null', () => {
    assert.equals(0, parseManifest({ schema: 1 }).manifest!.generals.length);
    const r = parseManifest({ schema: 1, generals: [{ id: 'a', name: 'x', one_h_px: -3, status: 'WAT' }, { id: 'a', name: 'y' }] });
    assert.equals(1, r.manifest!.generals.length);
    assert.equals('x', r.manifest!.generals[0].name);
    assert.equals(null, r.manifest!.generals[0].one_h_px);
    assert.equals(null, r.manifest!.generals[0].status);
  });

  // ── registry ──
  s.test('registry：路徑由 qBundleRoot＋dir＋skeleton 組成，含 skel／json 格式', () => {
    const reg = new QGeneralRegistry(makeQBundleConfig({ qBundleRoot: 'q-bundle/' }));
    assert.isTrue(reg.load(FAKE).ok);
    const a = reg.lookup('pang_de');
    assert.isTrue(a.ok);
    if (a.ok) {
      assert.equals('q-bundle/generals/pang_de/pang_de', a.entry.skeletonPath);
      assert.equals('q-bundle/generals/pang_de/pang_de.json', a.entry.skeletonFile);
      assert.equals('q-bundle/generals/pang_de/pang_de.atlas', a.entry.atlasPath);
      assert.equals('json', a.entry.skeletonFormat);
      assert.equals('sh', a.entry.lighting.shadowSlot);
      assert.equals(0, a.entry.footOffset.x); // root＝腳底，anchors.foot 是圖像座標，不當偏移
    }
    const b = reg.lookup('ma_chao');
    assert.isTrue(b.ok && b.entry.skeletonFormat === 'skel' && b.entry.mounted && b.entry.warnings.includes('status_review'));
  });
  s.test('registry：找不到／DRAFT／無骨架／空表／空 id 都回 fallback 理由', () => {
    const empty = new QGeneralRegistry();
    const e = empty.lookup('x');
    assert.isTrue(!e.ok && e.reason === 'registry_empty');
    assert.isTrue(!empty.load('{bad').ok);
    const reg = new QGeneralRegistry();
    reg.load(FAKE);
    const miss = reg.lookup('nobody'); assert.isTrue(!miss.ok && miss.reason === 'general_not_found');
    const d = reg.lookup('draft_guy'); assert.isTrue(!d.ok && d.reason === 'status_not_allowed' && d.detail.includes('腿未綁'));
    const n = reg.lookup('no_skel'); assert.isTrue(!n.ok && n.reason === 'skeleton_missing');
    const i = reg.lookup(''); assert.isTrue(!i.ok && i.reason === 'invalid_id');
    const allow = new QGeneralRegistry(makeQBundleConfig({ allowStatuses: ['PASS', 'REVIEW', 'DRAFT'] }));
    allow.load(FAKE);
    assert.isTrue(allow.lookup('draft_guy').ok);
  });
  s.test('registry：壞 manifest 重載不清掉舊表', () => {
    const reg = new QGeneralRegistry();
    reg.load(FAKE);
    const r = reg.load({ schema: 9 });
    assert.isTrue(!r.ok);
    assert.isTrue(reg.lookup('pang_de').ok);
  });

  // ── clip 降級 ──
  const C = (o: Record<string, string | null>) => ({ idle: null, walk: null, run: null, attack: null, hit: null, death: null, mount: null, ride: null, ...o });
  s.test('clip：齊全時不降級', () => {
    const r = resolveAllClips(C({ idle: 'i', walk: 'w', run: 'r', attack: 'a', hit: 'h', death: 'd', mount: 'm', ride: 'rd' }));
    assert.equals(0, degradedReasons(r).length);
    assert.equals('d', r.death.clip); assert.equals(false, r.death.fadeOut); assert.equals(true, r.walk.loop); assert.equals(false, r.attack.loop);
  });
  s.test('clip：death 缺 → hit 後淡出；hit 也缺 → idle 凍結淡出；全缺 → null＋淡出', () => {
    const a = resolveClip(C({ idle: 'i', hit: 'h' }), 'death');
    assert.equals('h', a.clip); assert.isTrue(a.fadeOut && a.degraded && !a.loop); assert.equals('death_missing_use_hit', a.reason);
    const b = resolveClip(C({ idle: 'i' }), 'death');
    assert.equals('i', b.clip); assert.isTrue(b.fadeOut && !b.loop);
    const c = resolveClip(C({}), 'death');
    assert.equals(null, c.clip); assert.isTrue(c.fadeOut);
  });
  s.test('clip：walk／run 互補並調速度，最後退 idle', () => {
    const a = resolveClip(C({ idle: 'i', run: 'r' }), 'walk');
    assert.equals('r', a.clip); assert.equals(0.7, a.timeScale);
    const b = resolveClip(C({ idle: 'i', walk: 'w' }), 'run');
    assert.equals('w', b.clip); assert.equals(1.4, b.timeScale);
    assert.equals('i', resolveClip(C({ idle: 'i' }), 'run').clip);
  });
  s.test('clip：attack／hit／mount 缺 → null；ride 缺 → idle', () => {
    for (const k of ['attack', 'hit', 'mount'] as const) {
      const r = resolveClip(C({ idle: 'i' }), k);
      assert.equals(null, r.clip); assert.equals(false, r.fadeOut); assert.isTrue(r.degraded);
    }
    assert.equals('i', resolveClip(C({ idle: 'i' }), 'ride').clip);
  });
  s.test('clip：hasAnimation 二次確認（manifest 有名字但骨架沒有）', () => {
    const r = resolveClip(C({ idle: 'i', death: 'ghost', hit: 'h' }), 'death', (n) => n !== 'ghost');
    assert.equals('h', r.clip);
    assert.equals(null, resolveClip(null, 'idle').clip);
  });

  // ── 1H 縮放 ──
  s.test('1H：scale = 目標頭高 / one_h_px；缺漏回 null；夾範圍；騎乘倍率', () => {
    assert.equals(DEFAULT_BATTLE_HEAD_PX / 120, qDisplayScale(120));
    assert.equals(0.25, qDisplayScale(100, { targetHeadPx: 25 }));
    assert.equals(null, qDisplayScale(null)); assert.equals(null, qDisplayScale(0)); assert.equals(null, qDisplayScale(NaN));
    assert.equals(2, qDisplayScale(0.001)); assert.equals(0.02, qDisplayScale(1e9));
    assert.equals(0.1, qDisplayScale(100, { targetHeadPx: 20, mounted: true, mountedFactor: 0.5 }));
    assert.equals(0.2, qDisplayScale(100, { targetHeadPx: 20, mountedFactor: 0.5 }));
    assert.equals(0, footOffsetOf(null).y);
  });
  s.test('registry：displayScale 來自 one_h_px，缺時記 warning', () => {
    const reg = new QGeneralRegistry(makeQBundleConfig({ allowStatuses: ['PASS', 'REVIEW', 'DRAFT'] }));
    reg.load(FAKE);
    assert.equals(DEFAULT_BATTLE_HEAD_PX / 120, reg.peek('pang_de')!.displayScale);
    const d = reg.peek('draft_guy')!;
    assert.equals(null, d.displayScale); assert.isTrue(d.warnings.includes('one_h_px_missing_keep_default_scale'));
  });

  // ── 光影 slot 接線 ──
  s.test('光影：binding 取 shadow／weapon／其他 slot；bindShadow 轉發強度並可退訂', () => {
    const b = lightingBindingOf({ weapon: 'w', shadow: 'sh', cape: 'c', none: null }, true);
    assert.equals('sh', b.shadowSlot); assert.equals('w', b.weaponSlot); assert.equals('c', b.otherSlots.cape);
    assert.isTrue(b.mounted && !('none' in b.otherSlots));
    const got: Array<[string, number]> = [];
    let cb: ((v: number) => void) | null = null;
    const un = bindShadow({ onShadowStrength: (f) => { cb = f; f(0.4); return () => { cb = null; }; } }, b, { setShadowStrength: (n, v) => got.push([n, v]) });
    cb!(0.6);
    assert.equals(2, got.length); assert.equals('sh', got[1][0]); assert.equals(0.6, got[1][1]);
    un(); assert.equals(null, cb);
    const none = bindShadow({ onShadowStrength: () => { throw new Error('不該訂閱'); } }, lightingBindingOf({}, false), { setShadowStrength: () => undefined });
    none();
  });

  return s;
}
