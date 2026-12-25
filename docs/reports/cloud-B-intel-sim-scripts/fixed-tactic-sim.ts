// 外部勝率量測：固定戰法關改成「敵方的計」。不改遊戲程式，只在模擬裡覆寫。
// 用法（倉庫根目錄）：
//   ENC=<encounters 索引> N=2000 npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json <本檔>
// 依 BattleScene 的開戰順序；雙方委任 AI、難度 normal、城市兵源 3000（預覽帳本）、軍糧 300。
import * as fs from 'fs';
import * as path from 'path';
import { Faction, BattleTactic, Weather } from '../../../assets/scripts/core/config/Constants';
import { BattleController } from '../../../assets/scripts/battle/controllers/BattleController';
import { createGeneral, loadEnemyScale, playerPowerOfGeneral } from '../../../assets/scripts/battle/views/BattleSceneLoader';
import { services } from '../../../assets/scripts/core/managers/ServiceLoader';
import { SeededRandom } from '../../../assets/scripts/core/systems/SeededRandom';
import { siegeDefenderOf, resolveDefenseTurnLimit } from '../../../assets/scripts/core/systems/DefenseBattle';
import { stageThemeVisionRadius } from '../../../assets/scripts/battle/shared/StageThemeSalvage';
import { scenePresetIdOf } from '../../../assets/scripts/core/systems/SortieDeploy';
import { buildPreviewSortieInput } from '../../../assets/scripts/core/systems/PreviewSortie';
import { igniteUnit } from '../../../assets/scripts/battle/runtime/BurnIgnite';
import { StatusEffect } from '../../../assets/scripts/shared/CommonEnums';
import { BATTLE_TACTIC_BEHAVIOR_REGISTRY, resolveBattleTacticBehavior } from '../../../assets/scripts/battle/shared/BattleTacticBehavior';
import { resolveBattleSceneMode } from '../../../assets/scripts/battle/shared/BattleSceneMode';

const ROOT = process.cwd();
const readJson = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources', p.endsWith('.json') ? p : p + '.json'), 'utf8'));
const encs: any[] = (() => { const d = readJson('data/encounters'); return Array.isArray(d) ? d : d.encounters ?? d.data; })();
const enc = encs[Number(process.env.ENC ?? 0)];

/** 甲2：第一次接戰時對中計方發作。k＝強度（1＝得手、0.7＝被反制、0.5＝反制失手） */
const SCALE: Record<string, number> = { 'fire-attack': 0.85, 'flood-attack': 1.4, 'night-raid': 1, 'ambush-attack': 1, 'rock-slide': 1.4, siege: 1.2 };
interface Mod { keep: boolean; victim?: Faction; k?: number; noCamp?: boolean }

/** STACK=<戰法>：任務戰法「疊在」關卡佈景上（模擬用的合併規則：衝突格子以佈景為準；數值相乘／相加；視野取聯集） */
const STACK = process.env.STACK as BattleTactic | undefined;
let stacked = false;
function stackRegistry(scene: BattleTactic) {
  if (!STACK || STACK === scene || stacked) return;
  stacked = true;
  const a: any = resolveBattleTacticBehavior(scene), b: any = resolveBattleTacticBehavior(STACK);
  const mul = (k: string) => (u: any, st: any) => (a[k]?.(u, st) ?? 1) * (b[k]?.(u, st) ?? 1);
  const add = (k: string) => (u: any, st: any) => (a[k]?.(u, st) ?? 0) + (b[k]?.(u, st) ?? 0);
  (BATTLE_TACTIC_BEHAVIOR_REGISTRY as any)[resolveBattleSceneMode(scene)] = {
    applyStartOfBattle: (st: any, c: any) => {
      a.applyStartOfBattle(st, c);
      const keep = Array.from(st.tileEffects.values()) as any[];
      b.applyStartOfBattle(st, c);
      keep.forEach((t) => st.setTileEffect(t));
    },
    advanceTurn: (st: any, c: any) => { a.advanceTurn(st, c); b.advanceTurn(st, c); },
    isFactionHiddenFrom: (x: any, y: any, st: any) => a.isFactionHiddenFrom(x, y, st) || b.isFactionHiddenFrom(x, y, st),
    getEffectiveMoveRange: (u: any, st: any) => Math.min(a.getEffectiveMoveRange(u, st), b.getEffectiveMoveRange(u, st)),
    getEffectiveAttackRange: (u: any, st: any) => Math.max(0, a.getEffectiveAttackRange(u, st) + b.getEffectiveAttackRange(u, st) - u.attackRange),
    resolveDamageAdjustment: a.resolveDamageAdjustment,
    getAccuracyDelta: add('getAccuracyDelta'), getCritBonus: add('getCritBonus'), getCatapultDamage: add('getCatapultDamage'),
    getFireDamageTakenMultiplier: mul('getFireDamageTakenMultiplier'), getDefenseMultiplier: mul('getDefenseMultiplier'), getSiegeDamageMultiplier: mul('getSiegeDamageMultiplier'),
  };
}

async function one(seed: number, mod: Mod) {
  services().initialize();
  (services().resource as any).loadJson = async (p: string) => readJson(p);
  const rng = new SeededRandom(seed);
  services().session.setRandomSource(() => rng.next());
  const p = await createGeneral(enc.playerGeneralId, Faction.Player);
  const scale = await loadEnemyScale(enc.id, 'normal', services().session.aiAdaptiveStreak, playerPowerOfGeneral(p), enc.enemyGeneralId);
  if (!scale) throw new Error('enemy scale 讀不到');
  const e = await createGeneral(enc.enemyGeneralId, Faction.Enemy, scale);
  const ctrl = new BattleController();
  await ctrl.loadData();
  ctrl.configureSiegeDefender(siegeDefenderOf(enc.battleKind));
  // SCHEME 可覆寫敵計用哪一招（預設同關卡戰法）
  const scheme: string = process.env.SCHEME ?? enc.battleTactic;
  if (mod.keep) stackRegistry(enc.battleTactic);
  ctrl.initBattle(p, e, enc.terrain, enc.weather ?? Weather.Clear, mod.keep ? (process.env.GAMBIT ?? enc.battleTactic) as BattleTactic : BattleTactic.Normal, 'normal', scale.difficulty.difficultyBonus ?? 0);
  if (mod.noCamp) for (const t of Array.from(ctrl.state.tileEffects.values())) if (t.state === 'scene-camp') ctrl.state.removeTileEffect(t.lane, t.depth);
  ctrl.state.visionRadius = stageThemeVisionRadius(enc.stageThemeId);
  ctrl.configureAiDifficulty(scale.difficulty);
  ctrl.applyEnemyInitialDeployment(enc.enemyInitialDeployment);
  await ctrl.loadTimeUpJudgement();
  const limit = resolveDefenseTurnLimit(enc, await ctrl.loadDefenseBattleConfig());
  ctrl.configureEncounterTurnLimit(limit.turnLimit, limit.timeUpRule);
  ctrl.applyDefenseFortress();
  if (enc.weatherSchedule) ctrl.setWeatherSchedule(enc.weatherSchedule);
  ctrl.configureSortie({ ...buildPreviewSortieInput(p as any), food: 300, scenePresetId: scenePresetIdOf(enc.battleKind) } as any);
  if (ctrl.state.siegeDefender === Faction.Player) ctrl.grantDefenseGuardInfantry();

  let contacted = 0, phase = 'player';
  if (mod.victim) {
    const f = mod.victim, k = SCALE[scheme] * (mod.k ?? 1);
    const resolver = (ctrl as any).combatResolver;
    const orig = resolver.resolveCombat.bind(resolver);
    resolver.resolveCombat = (a: any, d: any, svc: any) => {
      if (!contacted) {
        contacted = 1;
        const at = a.faction === f ? a : d;
        const mine: any[] = Array.from(ctrl.state.units.values() as any).filter((u: any) => u.faction === f && !u.isDead());
        const debuff = (x: any) => ctrl.state.setMassDebuff(f, { turnsLeft: 3, accuracyPenalty: 0, critPenalty: 0, attackMultiplier: 1, damageTakenMultiplier: 1, dotPct: 0, ...x });
        const vuln = (x: number) => Math.min(1.7, 1 + x * k), weak = (x: number) => Math.max(0.5, 1 - x * k);
        // 單位狀態在整輪結尾倒數：中計方這一輪已行動過就多給 1
        const extra = f === Faction.Enemy && phase === 'player' ? 0 : 1;
        if (scheme === 'fire-attack') { mine.forEach((u) => igniteUnit(ctrl.state, u)); debuff({ dotPct: Math.min(0.15, 0.1 * k), damageTakenMultiplier: vuln(0.15) }); }
        if (scheme === 'flood-attack') debuff({ attackMultiplier: weak(0.35) });
        if (scheme === 'night-raid') { mine.forEach((u) => svc.buff.applyBuff(u.id, StatusEffect.NoShoot, 3 + extra)); debuff({ accuracyPenalty: Math.min(0.5, 0.4 * k), attackMultiplier: weak(0.2) }); }
        if (scheme === 'ambush-attack') debuff({ damageTakenMultiplier: vuln(0.2), attackMultiplier: weak(0.2) });
        if (scheme === 'rock-slide') {
          mine.filter((u) => u.lane === at.lane).forEach((u) => { u.currentHp = Math.max(1, Math.floor(u.currentHp * (1 - Math.min(0.9, 0.35 * k)))); });
          const g: any = f === Faction.Enemy ? e : p; g.currentHp = Math.max(1, Math.floor(g.currentHp - g.maxHp * 0.2 * k));
        }
        if (scheme === 'siege') debuff({ damageTakenMultiplier: vuln(0.3) });
      }
      orig(a, d, svc);
    };
  }
  ctrl.setDelegateEnabled(true);
  let result: string = 'ongoing', turns = 0;
  while (result === 'ongoing' && turns < 60) {
    phase = 'player';
    result = ctrl.resolvePlayerTurn(); phase = 'enemy';
    if (result === 'ongoing') result = ctrl.resolveEnemyTurn();
    if (result === 'ongoing') result = ctrl.finalizeEnemyTurn();
    turns++;
  }
  return { result, turns, contacted, php: p.currentHp / p.maxHp, scale: scale.difficulty.statScale, chapter: scale.chapter, pint: p.int, eint: e.int };
}

(async () => {
  const N = Number(process.env.N ?? 100);
  const log = console.log; console.log = console.warn = console.info = console.debug = () => {};
  const cases: [string, Mod][] = [
    ['now', { keep: true }],
    ['seen', { keep: false }],
    ['hit', { keep: false, victim: Faction.Player, k: 1 }],
    ['turned', { keep: false, victim: Faction.Enemy, k: 0.7 }],
    ['turnfail', { keep: false, victim: Faction.Player, k: 0.5 }],
    ['keephit', { keep: true, victim: Faction.Player, k: 1 }],
    ['nocamp', { keep: true, noCamp: true }],
  ];
  let head = false;
  for (const [name, mod] of cases.filter(([n]) => !process.env.ONLY || n === process.env.ONLY)) {
    let win = 0, turns = 0, hit = 0; const t0 = Date.now(); let last: any;
    for (let i = 0; i < N; i++) { last = await one(1000 + i, mod); if (last.result === 'player-win') win++; turns += last.turns; hit += last.contacted; }
    if (!head) { head = true; log('encounter', enc.id, enc.name, enc.battleTactic, 'scale', last.scale, 'chapter', last.chapter, 'pint', last.pint, 'eint', last.eint); }
    log(name, win, N, 'turns', (turns / N).toFixed(1), 'contact', (hit / N).toFixed(2), 'ms', ((Date.now() - t0) / N).toFixed(0));
  }
  process.exit(0);
})().catch((err) => { process.stderr.write(String(err.stack ?? err)); process.exit(1); });
