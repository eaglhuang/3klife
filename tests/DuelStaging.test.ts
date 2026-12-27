/**
 * DuelStaging.test.ts — 單挑鏡頭與台詞（1227-b）：喊話階段與上限、取句、推鏡換算與還原、跳過／失敗／離場收畫面
 */
import { DUEL_PRESENTATION_HARD_LIMIT_SECONDS, DuelExchange, DuelPresentationCore } from '../assets/scripts/battle/shared/DuelPresentationCore';
import { DUEL_ZOOM, NO_ZOOM, duelImpact, duelZoomPlan, pickDuelLine, zoomRect, zoomTiling, DuelLineBook } from '../assets/scripts/battle/shared/DuelStaging';
import { ActionClip, UnitAction, UnitPresentationCore } from '../assets/scripts/battle/shared/UnitPresentationCore';
import { BattleUIBridge, createBattleSceneContext } from '../assets/scripts/battle/views/BattleUIBridge';
import { DuelZoomRig } from '../assets/scripts/battle/views/DuelZoomRig';
import { Faction } from '../assets/scripts/core/config/Constants';
import { TestSuite, assert } from './TestRunner';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');

function makeDuel(exchanges: DuelExchange[], phases: string[]) {
  const clip = (name: string, loop: boolean, duration: number): ActionClip => ({ name, loop, duration });
  const clips: Record<UnitAction, ActionClip> = {
    idle: clip('idle', true, 2), move: clip('walk', true, 1.2), attack: clip('attack', false, 1), hit: clip('hit', false, 0.5),
    dodge: clip('dodge', false, 0.5), fall: clip('fall', false, 1), retreat: clip('walk', true, 1.2),
  };
  const config = { clips, walkGroundSpeed: 100, displayScale: 1, speedMultiplier: 1 };
  return new DuelPresentationCore(
    { unit: new UnitPresentationCore(config, { x: 0, y: 0 }), sideline: { x: 0, y: 0 }, arena: { x: 40, y: 0 } },
    { unit: new UnitPresentationCore(config, { x: 100, y: 0 }, -1), sideline: { x: 100, y: 0 }, arena: { x: 60, y: 0 } },
    0, false, exchanges, undefined, { speeches: true, onPhase: phase => phases.push(phase) });
}

/** 只覆寫演出畫面的建立，結算與接線走真的橋 */
function makeBridge(renderer: unknown) {
  const ctx = createBattleSceneContext();
  const scene = { isValid: true, scheduleOnce: (cb: () => void) => { void Promise.resolve().then(cb); } } as any;
  const bridge = new BattleUIBridge(ctx, scene);
  ctx.unitRenderer = renderer as any;
  const log: string[] = [];
  const stage = {
    started: false,
    onPhase(phase: string) { this.started = true; log.push(phase); },
    exchange() { log.push('hit'); },
    outcome() { log.push('outcome'); },
    dispose() { log.push('dispose'); },
  };
  const internal = bridge as any;
  internal.mountDuelStage = () => { internal.duelStage = stage; return stage; };
  ctx.ctrl = {
    state: { getGeneral: () => ({ id: 'zhang-fei', name: '張飛', currentHp: 10, maxHp: 100 }) },
    resolveDuelChallenge: () => {
      internal._onGeneralDamaged({ faction: Faction.Enemy, hp: 60, damage: 40, wasDodged: false });
      return 'ongoing';
    },
  } as any;
  return { bridge, log, scene, stage };
}

export function createDuelStagingSuite(): TestSuite {
  const suite = new TestSuite('單挑鏡頭與台詞');

  suite.test('喊話取代對峙：我方 1.5 秒、敵將 1.5 秒才交鋒，整段不超過 20 秒', () => {
    const phases: string[] = [];
    const duel = makeDuel(Array.from({ length: 4 }, (_, i) => ({ attacker: (i % 2) as 0 | 1, dodged: false })), phases);
    let seconds = 0;
    let exchangeAt = 0;
    for (; seconds < 40; seconds += 1 / 30) {
      const phase = duel.step(1 / 30).phase;
      if (phase === 'exchange' && !exchangeAt) exchangeAt = seconds;
      if (phase === 'done') break;
    }
    // 每一招都會再進一次 exchange
    assert.equals('challenge,reply,exchange,outcome,return,done', phases.filter((p, i) => p !== phases[i - 1]).join(','));
    assert.equals(true, exchangeAt >= 3);
    assert.equals(true, seconds < DUEL_PRESENTATION_HARD_LIMIT_SECONDS);
    assert.equals(true, DUEL_PRESENTATION_HARD_LIMIT_SECONDS > 15 && DUEL_PRESENTATION_HARD_LIMIT_SECONDS < 20);
  });

  suite.test('叫陣句：有本人用本人、沒有用性格通用；四個指名與四種性格都有兩句', () => {
    const book = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/duel-taunts.json'), 'utf8')) as DuelLineBook;
    assert.equals('燕人張飛在此！誰敢來戰！', pickDuelLine(book, 'zhang-fei', 'Loyal', '男', 'challenge', 0)!.text['zh-TW']);
    assert.equals('正等你呢！', pickDuelLine(book, 'nobody', 'Brave', '男', 'reply', 3)!.text['zh-TW']);
    assert.equals('brave.challenge', pickDuelLine(book, 'nobody', undefined, undefined, 'challenge', 0)!.id);
    for (const set of [...Object.values(book.generals), ...Object.values(book.generic)]) {
      assert.equals(1, set!.challenge!.length);
      assert.equals(1, set!.reply!.length);
    }
  });

  suite.test('叫陣句的鍵名合翻譯申請規則（不含連字號）', () => {
    const book = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/duel-taunts.json'), 'utf8')) as DuelLineBook;
    for (const set of [...Object.values(book.generals), ...Object.values(book.generic)]) {
      for (const line of [...set!.challenge!, ...set!.reply!]) assert.equals(true, /^[a-z_]+\.(challenge|reply)$/.test(line.id), line.id);
    }
  });

  suite.test('推鏡：直拿 1.25、橫拿 1.35，中點夾在規定高度，視口與底圖同一個變換', () => {
    for (const [portrait, rule] of [[true, DUEL_ZOOM.portrait], [false, DUEL_ZOOM.landscape]] as const) {
      for (const focusY of [0.05, 0.3, 0.9]) {
        const z = duelZoomPlan(0.5, focusY, portrait);
        assert.equals(rule.scale, z.s);
        const fromTop = 1 - (z.s * focusY + z.ty);
        assert.equals(true, fromTop >= rule.top - 1e-9 && fromTop <= rule.bottom + 1e-9);
      }
    }
    const z = duelZoomPlan(0.4, 0.3, true);
    const full = zoomRect({ x: 0, y: 0, width: 1, height: 1 }, z);
    // 螢幕上同一點取樣到的底圖位置要跟縮放前相同
    const [sx, sy, ox, oy] = zoomTiling([1, 1, 0, 0], z);
    const p = { x: 0.2, y: 0.7 };
    const moved = { x: z.s * p.x + z.tx, down: 1 - (z.s * (1 - p.y) + z.ty) };
    assert.equals(true, Math.abs(sx * moved.x + ox - p.x) < 1e-9 && Math.abs(sy * moved.down + oy - p.y) < 1e-9);
    assert.equals(z.s, full.width);
  });

  suite.test('推鏡還原：相機視口、單位層、底圖回到原樣；中途別人改過視口以新的為底', () => {
    const at = { x: 0, y: 0, scale: 1 };
    const zoomed: unknown[] = [];
    const camera = { isValid: true, rect: { x: 0, y: 0, width: 1, height: 1 } } as any;
    const root = { isValid: true, position: { x: 0, y: 0 }, scale: { x: 1 },
      setPosition(x: number, y: number) { at.x = x; at.y = y; }, setScale(s: number) { at.scale = s; } } as any;
    const rig = new DuelZoomRig(camera, root, { setZoom: z => zoomed.push(z) }, 1000, 500);
    rig.apply(duelZoomPlan(0.5, 0.3, false));
    assert.equals(1.35, camera.rect.width);
    assert.equals(1.35, at.scale);
    rig.apply(NO_ZOOM);
    assert.equals('0,0,1,1', [camera.rect.x, camera.rect.y, camera.rect.width, camera.rect.height].join(','));
    assert.equals('0,0,1', [at.x, at.y, at.scale].join(','));
    assert.equals(null, zoomed[zoomed.length - 1]);
    rig.apply(duelZoomPlan(0.5, 0.3, false));
    camera.rect = { x: -0.5, y: 0.1, width: 2, height: 0.6 };
    rig.apply(duelZoomPlan(0.5, 0.3, false));
    rig.apply(NO_ZOOM);
    assert.equals('-0.5,0.1,2,0.6', [camera.rect.x, camera.rect.y, camera.rect.width, camera.rect.height].join(','));
  });

  suite.test('雙指縮放／看整盤開著打單挑：底圖推鏡疊在原縮放上，收鏡後原縮放還在', () => {
    const base = { s: 0.8, tx: 0.1, ty: 0.1 };
    const background = { currentZoom: base as typeof base | null, setZoom(z: typeof base | null) { this.currentZoom = z; } };
    const camera = { isValid: true, rect: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } } as any;
    const root = { isValid: true, position: { x: 0, y: 0 }, scale: { x: 1 }, setPosition() {}, setScale() {} } as any;
    const rig = new DuelZoomRig(camera, root, background, 1000, 500);
    const plan = duelZoomPlan(0.5, 0.3, true);
    rig.apply(plan);
    rig.apply(plan);
    assert.equals((plan.s * base.s).toFixed(6), background.currentZoom!.s.toFixed(6));
    assert.equals((plan.s * base.tx + plan.tx).toFixed(6), background.currentZoom!.tx.toFixed(6));
    rig.apply(NO_ZOOM);
    assert.equals(base, background.currentZoom);
    // 演出中轉向：直拿鏡頭清掉縮放，收鏡不可把舊縮放放回去
    rig.apply(plan);
    background.setZoom(null);
    rig.apply(NO_ZOOM);
    assert.equals(null, background.currentZoom);
  });

  suite.test('手感：一般輕震 0.05、暴擊中震 0.08、閃避不震、最後一擊重震加閃白', () => {
    assert.equals('light,0.05', [duelImpact({ dodged: false }, false).shake, duelImpact({ dodged: false }, false).hitStopSec].join(','));
    assert.equals('medium,0.08,crit', (({ shake, hitStopSec, word }) => [shake, hitStopSec, word].join(','))(duelImpact({ dodged: false, crit: true }, false)));
    assert.equals(null, duelImpact({ dodged: true }, true).shake);
    assert.equals('heavy,0.2,true', (({ shake, hitStopSec, flash }) => [shake, hitStopSec, flash].join(','))(duelImpact({ dodged: false }, true)));
  });

  suite.test('演出丟錯：備援路徑照講兩句、揭曉後收畫面', async () => {
    const { bridge, log } = makeBridge({ playDuelPresentation: () => Promise.reject(new Error('spine missing')) });
    assert.equals('ongoing', await bridge.resolveDuelPresentation(Faction.Player, true));
    assert.equals('challenge,reply,exchange,hit,outcome,dispose', log.join(','));
  });

  suite.test('演出中離開戰場：畫面照樣收掉', async () => {
    let release: () => void = () => undefined;
    const { bridge, log, scene } = makeBridge({ playDuelPresentation: () => new Promise<boolean>(resolve => { release = () => resolve(false); }) });
    const pending = bridge.resolveDuelPresentation(Faction.Player, true);
    scene.isValid = false;
    release();
    await pending;
    assert.equals('dispose', log.join(','));
  });

  suite.test('離場解除事件時收掉還開著的單挑畫面', () => {
    const { bridge, log, stage } = makeBridge({});
    (bridge as any).duelStage = stage;
    bridge.unsubscribeEvents();
    assert.equals('dispose', log.join(','));
  });
  return suite;
}
