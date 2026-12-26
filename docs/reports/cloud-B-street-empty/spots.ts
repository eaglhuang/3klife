/**
 * 店內點擊三欄比較：原本（整張圖、上層者得）／f0f75d382b（中間 6 成、當班與靠前者得）／修正（同框、離手指近者得）。
 * 在 cloud/stack-1226-d＋f0f75d382b＋補丁的工作樹根目錄執行。第一欄的圖框＝遊戲 show() 給 Body 節點的 placeBox；第二欄用 ./_old-hit.ts（git show f0f75d382b:…LifeVenueFigureHit.ts）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { LifeProtoScene } from '../../../assets/scripts/ui/life/cocos/LifeProtoScene';
import { LifeStreetSocialHost } from '../../../assets/scripts/ui/life/cocos/LifeStreetSocialHost';
import { StreetNeedBook, DEFAULT_STREET_NEED } from '../../../assets/scripts/ui/life/StreetNeedBook';
import { buildStreetRoster, toLifeId } from '../../../assets/scripts/ui/life/StreetEntry';
import { pickStreetVisitorIds, streetActorCap } from '../../../assets/scripts/ui/life/StreetVisitorPool';
import { filterStreetData } from '../../../assets/scripts/ui/life/LifeStreetModel';
import { defaultStatesFromRoster } from '../../../assets/scripts/core/life/LifeSceneChooser';
import { DEFAULT_SCHEDULE_PROVIDER } from '../../../assets/scripts/core/life/LifeScheduleProvider';
import { createRoutineScheduleProvider } from '../../../assets/scripts/core/life/LifeRoutine';
import { LIFE_GENERAL_PREFS } from '../../../assets/scripts/core/life/GeneralPrefsLoader';
import { planDuty } from '../../../assets/scripts/ui/life/LifeShiftView';
import { resolveProfile } from '../../../assets/scripts/core/life/LifeFactors';
import { slotOfSeq } from '../../../assets/scripts/core/life/LifeClock';

const load = <T = any>(n: string): T => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/data', n), 'utf8'));
const P: any = (LifeProtoScene as any).prototype;
const H: any = (LifeStreetSocialHost as any).prototype;
const cfg = load('life-proto-street.json');
const budget = load('q-anim-budget.json');
const gRaw = load('generals.json'); const generals: any[] = Array.isArray(gRaw) ? gRaw : gRaw.data ?? gRaw.generals;
const chibi = new Set(fs.readdirSync('assets/resources/sprites/generals/chibi').filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)));
const hasFigure = (id: string) => chibi.has(`${id.replace(/-/g, '_')}_chibi`);
const toReal = (g: any) => ({ id: g.id, name: g.name, age: g.age, gender: g.gender, faction: g.faction });
function hash(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; }
const STREET = 'mkt_street';
const SPAWN = budget.tiers[cfg.tier].maxActors + budget.poolSpare;
export const SLOTS_RUN = 49;
const MODE = process.env.MODE ?? 'now';

function run(k: number, seed: number, hook?: (scene: any) => void) {
  const owned = generals.filter((g) => !(g.age < 13) && hasFigure(g.id)).sort((a, b) => hash(a.id + seed) - hash(b.id + seed)).slice(0, k).map(toReal);
  const pick = pickStreetVisitorIds(load('life-street-visitor-pool.json').ids, owned.map((g) => g.id), seed);
  const wanted = new Set(load('life-roster.json').generals.filter((g: any) => g.kind === 'visitor').map((g: any) => g.id).concat(pick.map((id: string) => toLifeId(id))));
  const roster = buildStreetRoster({ retainers: owned, visitors: generals.filter((g) => wanted.has(toLifeId(g.id))).map(toReal), intimacyOf: () => 0,
    maxActors: streetActorCap(budget.tiers[cfg.tier].maxActors, owned.length, cfg.tier), maxVisitors: 4, hasFigure } as any);
  const data = filterStreetData({ profiles: load('life-profile.json'), factors: load('life-factors.json'), scenes: load('life-scenes.json'),
    roster: { schema: 'life-roster.v1', includeKinds: ['retainer', 'visitor'], generals: roster.lifeRoster }, prefs: LIFE_GENERAL_PREFS } as any, cfg.venues);
  const states = defaultStatesFromRoster(data).slice(0, SPAWN);   // 同 init：排班只算生得出來的人
  const realOf = (id: string) => roster.realIdOf[id];
  const social: any = { needBook: new StreetNeedBook(DEFAULT_STREET_NEED), needCfg: DEFAULT_STREET_NEED, o: { realIdOf: realOf }, overrides: {} };
  // MODE=keep：原本排在大街的人當成「有指令」傳給遊戲的 planSlot
  social.planSlot = (actors: any[], ...rest: any[]) => H.planSlot.call(social, MODE === 'keep' ? actors.map((a) => (a.baseVenue === STREET ? { ...a, ordered: true } : a)) : actors, ...rest); social.venueOverrideOf = H.venueOverrideOf.bind(social);
  const scene: any = {
    social, cfg, lifeData: data, opts: { roster }, quarter: cfg.clock.startQuarter, slotSeq: cfg.clock.startSlotSeq, snapshot: null,
    actors: states.slice(0, SPAWN).map((s: any) => ({ id: s.generalId, figure: hasFigure(realOf(s.generalId)) ? 'x' : null })),
    duty: { on: new Map(), left: new Map() }, streetFillSet: new Set<string>(), isStreetPortrait: () => false, realIdOfActor: realOf,
    scheduleProvider: createRoutineScheduleProvider(DEFAULT_SCHEDULE_PROVIDER, load('life-hero-routines.json'), (id) => ({ age: generals.find((g) => g.id === realOf(id))?.age })),
  };
  scene.venueChoiceOf = P.venueChoiceOf.bind(scene);
  // refreshDuty 本體要讀存檔服務；這裡照它的接法呼叫遊戲的 planDuty（沒人出征、不在書院）。DUTY=0 關掉
  const ages = generals;
  scene.refreshDuty = () => {
    if (process.env.DUTY === '0') return;
    scene.duty = planDuty(scene.actors.map((a: any) => ({ lifeId: a.id, realId: realOf(a.id) })), {
      seasonIndex: seed, dayKey: Math.floor(scene.slotSeq / 7), slot: slotOfSeq(scene.slotSeq), awayOf: () => 'none' as const,
      moodOf: (realId: string) => states.find((s: any) => realOf(s.generalId) === realId)?.mood ?? 0,
      ageOf: (realId: string) => ages.find((g) => g.id === realId)?.age ?? Number.POSITIVE_INFINITY,
    }, (sc: string) => sc !== STREET && cfg.venues.includes(sc) && data.scenes.scenes.find((x: any) => x.id === sc)!.openSlots.includes(slotOfSeq(scene.slotSeq)), scene.duty);
  };
  // 上街試行（只有 1226-d 有）：照 LifeProtoScene 的 PILOT 與疊法
  if (P.pilotVenueOf) {
    const { createPilotScheduleProvider } = require('../../../assets/scripts/core/life/LifeRoutinePilot');
    const PILOT = { config: load('life-routine-pilot.json'), routines: process.env.ROUTINES ? JSON.parse(fs.readFileSync(process.env.ROUTINES, 'utf8')) : load('life-hero-routines-40.json'), days: load('life-ordinary-days-30.json'),
      openSlots: Object.fromEntries(load('life-scenes.json').scenes.filter((x: any) => x.area === 'mkt').map((x: any) => [x.id, x.openSlots])),
      capacity: Object.fromEntries(load('life-scenes.json').scenes.filter((x: any) => x.area === 'mkt').map((x: any) => [x.id, x.capacity])),
      personOf: (realId: string) => {
        const g = generals.find((x) => x.id === realId);
        if (!g || (g.age !== undefined && g.age < 13)) return null;
        const pr = resolveProfile(load('life-profile.json'), realId.replace(/-/g, '_'));
        const roleCat = g.gender === '女' ? 'female_general' : /Combat|Commander|Warrior/.test(g.role ?? '') ? 'warrior' : /Advisor|Planner/.test(g.role ?? '') ? 'strategist' : 'official';
        return { soc: pr.sociability, stub: pr.stubbornness, roleCat };
      } };
    scene.pilotSeason = () => seed;
    scene.pilotVenueOf = P.pilotVenueOf.bind(scene);
    scene.opts.schedule = undefined;
    scene.scheduleProvider = createPilotScheduleProvider(scene.scheduleProvider, PILOT, () => seed, realOf, () => ({ max: 6, canStand: (id: string) => hasFigure(realOf(id)) }));
  }
  scene.goneHome = new Set<string>(); scene.refreshGoneHome = P.refreshGoneHome.bind(scene);
  scene.refreshStreetFill = P.refreshStreetFill.bind(scene);
  scene.planSocialSlot = P.planSocialSlot.bind(scene);
  const out: { street: number; slot: number; inn: number; onScreen: number; over: string[] }[] = [];
  for (let i = 0; i < SLOTS_RUN; i++) {
    if (i > 0) scene.slotSeq++;
    scene.snapshot = scene.scheduleProvider.snapshot({ data, quarter: scene.quarter, slotSeq: scene.slotSeq, states, previous: i ? scene.snapshot : undefined });
    if (i > 0) {   // 進街那一格不跑需求（同 init）
      scene.planSocialSlot();
    }
    scene.refreshStreetFill();
    const at: Record<string, number> = {};
    let street = 0, onScreen = 0;
    for (const a of scene.actors) {
      const v = scene.venueChoiceOf(a.id, scene.snapshot) ?? cfg.venues[0];
      at[v] = (at[v] || 0) + 1;
      if (v !== 'home_general') onScreen++;
      if (v === STREET && a.figure) street++;
    }
    const slot = slotOfSeq(scene.slotSeq);
    const over = Object.keys(at).filter((v) => {
      const sc = data.scenes.scenes.find((x: any) => x.id === v) as any;
      if (!sc || v === STREET || v === 'home_general') return false;
      return at[v] > (v === 'mkt_inn' && slot === 7 ? Math.min(12, sc.capacity) : sc.capacity);
    }).map((v) => `${v}=${at[v]}`);
    out.push({ street, slot, inn: at['mkt_inn'] || 0, onScreen, over });
    hook?.(scene);
  }
  return out;
}

import * as cc from 'cc';
import { LifeVenueFigureLayer } from '../../../assets/scripts/ui/life/cocos/LifeVenueFigureLayer';
import { venueArtRect } from '../../../assets/scripts/ui/life/LifeVenueSlots';
import { pickVenueHit, venueHitContains, venueHitReserves } from '../../../assets/scripts/ui/life/LifeVenueFigureHit';
import { findWalkSheet } from '../../../assets/scripts/shared/presentation/anim/WalkSheetModel';

const size = (p: string) => {
  const f = path.join('assets/resources', p.replace(/\/(texture|spriteFrame)$/, '') + '.png');
  const b = fs.readFileSync(f);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), addRef: () => undefined, decRef: () => undefined };
};
let loadErrors = 0;
(cc as any).resources.load = (p: string, _t: unknown, cb: any) => { try { cb(null, size(p)); } catch (e) { loadErrors++; cb(e, null); } };
const slotsFile = load('life-venue-slots.json');
const walks = load('life-walk-sheets.json');
const L: any = (LifeVenueFigureLayer as any).prototype;
for (const m of ['decorate', 'breathe', 'addTable', 'chatter', 'startTalk']) L[m] = () => undefined;
// 測試用 cc 替身缺節點方法：把畫面節點換成空殼（只影響繪製，點擊框幾何仍由遊戲計算）
const fakeNode = (): any => {
  const n: any = { isValid: true, active: true, children: [] as any[] };
  const any = (): any => new Proxy(function () {} as any, { get: (t, k) => (k === 'then' ? undefined : k in t ? (t as any)[k] : (t as any)[k] = any()), apply: () => any() });
  return new Proxy(n, { get: (t, k) => (k === 'then' ? undefined : k in t ? t[k] : k === 'getComponent' || k === 'addComponent' ? () => any() : () => undefined) });
};
const kit = require('../../../assets/scripts/ui/life/cocos/LifeUiKit');
kit.newUiNode = () => fakeNode(); kit.makeBox = (_p: any, name: string) => { const n = fakeNode(); n.name = name; if (name === 'Body') bodies.push(n); return n; };
kit.placeBox = (n: any, x: number, y: number, w: number, h: number) => { n.box = { x, y, w, h }; }; kit.cropFace = () => ({ width: 1, height: 1 });
const walkView = require('../../../assets/scripts/shared/presentation/anim/cocos/WalkSheetView');
walkView.loadWalkSheetTexture = () => Promise.resolve({}); walkView.WalkSheetView = class { node = fakeNode(); };
let captured: any[] = [];
let bodies: any[] = [];
L.addHit = (e: any, order: number, box: any) => captured.push({ id: e.id, box, order, duty: !!e.jobIcon });

// 收集實際同店名單（去重）
const groups = new Map<string, { venue: string; people: { real: string; duty: boolean }[] }>();
let slotsSeen = 0;
for (const k of [1, 6, 12]) for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) run(k, seed, (scene) => {
  slotsSeen++;
  const by: Record<string, { real: string; duty: boolean }[]> = {};
  for (const a of scene.actors) {
    const v = scene.venueChoiceOf(a.id, scene.snapshot) ?? cfg.venues[0];
    if (v === STREET || v === 'home_general' || !a.figure) continue;
    (by[v] = by[v] || []).push({ real: scene.realIdOfActor(a.id), duty: scene.duty.on.get(a.id)?.sceneId === v });
  }
  for (const [venue, people] of Object.entries(by)) {
    if (people.length < 2) continue;
    people.sort((a, b) => (a.real < b.real ? -1 : 1));
    groups.set(venue + '|' + people.map((p) => p.real + (p.duty ? '*' : '')).join(','), { venue, people });
  }
});

import { venueCardLayout, venueLiftDy } from '../../../assets/scripts/ui/life/LifeVenueCardLayout';
import { layoutFindButton } from '../../../assets/scripts/ui/life/LifeFindButtonLayout';
import { pickVenueHit as pickOld, venueHitBox as boxOld } from './_old-hit';
// [名稱, 設計寬, 設計高, 手機 CSS 寬]；直式 FIXED_WIDTH 1080、橫式 FIXED_HEIGHT 1080
const SCREENS: [string, number, number, number][] = [['直式 390×844', 1080, 2340, 390 / 1080], ['直式 360×780', 1080, 2340, 360 / 1080], ['直式 390×693', 1080, 1920, 390 / 1080], ['橫式 844×390', 2340, 1080, 390 / 1080]];
const topmost = (hits: any[], px: number, py: number) => {   // 原本：整張圖框，同層較靠前（order 大）者得
  let best: any = null;
  for (const h of hits) if (venueHitContains(h.box, px, py) && (!best || h.order > best.order)) best = h;
  return best?.id ?? null;
};
const G: any = {};
import spotsJson from '../../../assets/resources/data/life-practice-hotspots.json';
import { placeSpot, venueCardLeftOf } from '../../../assets/scripts/ui/life/LifeVenueCardLayout';
import { layoutBottomRow, rectsOverlap } from '../../../assets/scripts/ui/life/LifeFindButtonLayout';
import { workButtonRel } from '../../../assets/scripts/ui/life/LifeWorkButtonPlan';
import { clearOfFigures as clearOld } from './_oldcard';
const SPOTS = (spotsJson as any).hotspots;
const SHOPS = ['mkt_bath', 'mkt_bookshop', 'mkt_grocery', 'mkt_guild', 'mkt_inn', 'mkt_tailor', 'mkt_tavern', 'mkt_teahouse'];
const zh = JSON.parse(require('fs').readFileSync('assets/resources/i18n/zh-TW.json', 'utf8'));
const T = (k: string): string => { const v = zh[k] ?? k.split('.').reduce((o: any, p) => o?.[p], zh); if (typeof v !== 'string') throw new Error('缺字串 ' + k); return v; };
const R: any = {}; const DBG: any = {};
(async () => {
  for (const [label, w, h, css] of SCREENS) {
    const out = [0, 1].map(() => ({ n: 0, fail: 0, venues: new Set<string>() })); let nres = 0, above = 0, stolen = 0;
    for (const g of groups.values()) {
      captured = []; bodies = [];
      const layer = new LifeVenueFigureLayer(new (cc as any).Node('p'));
      const entries = g.people.map((p) => ({ id: p.real, sortKey: p.real, path: `sprites/generals/chibi/${p.real.replace(/-/g, '_')}_chibi`,
        walk: findWalkSheet(walks, p.real), seated: false, jobIcon: p.duty ? 'x' : undefined }));
      const rect = venueArtRect(slotsFile, g.venue, w, h);
      const shown = layer.show(g.venue, entries as any, rect, h > w, slotsFile, () => undefined);
      await new Promise((r) => setImmediate(r));
      if (captured.length !== shown.length || bodies.length !== shown.length) throw new Error(`框數 ${captured.length}/${bodies.length} ≠ ${shown.length} ${g.venue}`);
      // bodies 依建立順序＝ shown 順序
      const orig = shown.map((id, i) => ({ id, box: bodies[i].box, order: captured.find((c) => c.id === id).order, duty: false }));
      const figs = (layer as any).figures as Map<string, { headY: number; unit: number }>;
      const spots = SPOTS.filter((p: any) => p.sceneId === g.venue);
      if (!SHOPS.includes(g.venue) || !spots.length) continue;
      const find = layoutFindButton(w, h, []);
      const row = layoutBottomRow(w, h, [h > w ? 0.36 : 0.17, h > w ? 0.3 : 0.105, workButtonRel(h > w)]);
      const at = venueCardLayout(w, h, [row.find, ...row.others], w > h ? venueCardLeftOf(w, h, []) : null);
      const dy = venueLiftDy(rect.h, captured.map((c) => ({ footY: c.box.y, headY: figs.get(c.id)!.headY })), at.blockTop);
      const u = Math.min(w, h) / 390, fontPx = Math.max(24, Math.ceil(12 * u)), pad = fontPx * 0.6, side = 44 * u;
      const faces0 = (layer as any).faceRects() as any[];
      if (faces0.length !== captured.length) throw new Error(`臉 ${faces0.length} ≠ ${captured.length}`);
      [0, dy].forEach((lift, state) => {
        const rects = [...venueHitReserves(captured), ...captured].map((c: any) => ({ x: c.box.x, y: c.box.y + lift, w: c.box.w, h: c.box.h }));
        const faces = faces0.map((f) => ({ ...f, y: f.y + lift }));
        const d = at.radial.d;
        const avoid = [...row.others, ...(state ? [at.card, ...at.radial.buttons.map((q) => ({ x: q.x - d / 2, y: q.y - d / 2, w: d, h: d }))] : [])];
        const placed: any[] = [], bases: any[] = [];
        for (const p of spots) {
          const sx = rect.x + p.x * rect.w, sy = rect.y + p.y * rect.h, sw = p.w * rect.w, sh = p.h * rect.h;
          const boxW = Math.min(w, Math.max(sw, fontPx * Array.from(T(p.labelKey)).length + pad * 2)), boxH = Math.max(sh, fontPx * 2.2);
          const cx = Math.min(w / 2 - boxW / 2, Math.max(-w / 2 + boxW / 2, sx + sw / 2));
          const base = { x: cx - boxW / 2, y: sy + sh / 2 - boxH / 2, w: boxW, h: boxH };
          const placedSpot = placeSpot(base, rects, w, h, faces, [...avoid, ...placed], side), to = placedSpot.hit;
          const t = (R[label] = R[label] || {});
          const key = `${state ? '選中後' : '沒選人'} ${g.venue} ${p.id}`;
          const e = (t[key] = t[key] || { n: 0, face: 0, before: 0, body: 0, small: 0, button: 0, out: 0, tiny: 0 });
          e.n++;
          bases.forEach((q, i) => { const now = rectsOverlap(to, placed[i]), was = rectsOverlap(base, q); if (now && !was) G.fresh = (G.fresh || 0) + 1; if (now) G.now = (G.now || 0) + 1; if (was) G.was = (G.was || 0) + 1; });
          bases.push(base); placed.push(to);
          if (faces.some((f) => rectsOverlap(to, f))) e.face++;
          if (faces.some((f) => rectsOverlap(base, f))) e.before++;
          if (faces.some((f) => rectsOverlap(clearOld(base, rects, w, h), f))) e.v3 = (e.v3 || 0) + 1;
          if (rects.some((f: any) => rectsOverlap(to, f))) e.body++;
          if (placedSpot.node.w < base.w - 0.5 || placedSpot.node.h < base.h - 0.5) e.small++;
          if (avoid.some((f) => rectsOverlap(to, f))) e.button++;
          if (to.x < -w / 2 - 0.5 || to.x + to.w > w / 2 + 0.5 || to.y < -h / 2 - 0.5 || to.y + to.h > h / 2 + 0.5) e.out++;
          if (to.w < side - 0.5 || to.h < side - 0.5) e.tiny++;
        }
      });
    }
    console.log(`${label} 熱點對重疊：原位 ${G.was || 0}、讓開後 ${G.now || 0}、其中新增 ${G.fresh || 0}`); G.was = G.now = G.fresh = 0;
    const all = Object.entries(R[label] || {}) as [string, any][];
    const sum = (k: string): number => all.reduce((n, [, e]) => n + e[k], 0);
    console.log(`${label}：熱點×名單 ${sum('n')}，原位蓋臉 ${sum('before')}、第三版 ${all.reduce((n, [, e]) => n + (e.v3 || 0), 0)} → 讓開後 ${sum('face')}；仍壓人物點擊框 ${sum('body')}、壓鈕/卡 ${sum('button')}、出畫面 ${sum('out')}、縮小 ${sum('small')}、小於44 ${sum('tiny')}`);
    for (const [k, e] of all) if (e.face || e.body || e.button) console.log(`  ${k}: 臉 ${e.face}、框 ${e.body}、鈕 ${e.button} /${e.n}`);
  }
})();
