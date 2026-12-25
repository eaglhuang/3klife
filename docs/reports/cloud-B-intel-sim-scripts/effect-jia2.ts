// 外部勝率量測（不改遊戲碼）
import * as fs from 'fs';
import { Faction, BattleTactic, Weather } from '../../../assets/scripts/core/config/Constants';
import { BattleController } from '../../../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../../../assets/scripts/core/models/GeneralUnit';
import { services } from '../../../assets/scripts/core/managers/ServiceLoader';
import { SeededRandom } from '../../../assets/scripts/core/systems/SeededRandom';
import { applyMoraleFloor, shiftMorale } from '../../../assets/scripts/battle/shared/Morale';
import { parseAiDifficultyTable, aiDifficultyEntryOf } from '../../../assets/scripts/core/systems/AiDifficultyTable';
import { igniteUnit } from '../../../assets/scripts/battle/runtime/BurnIgnite';
import { StatusEffect } from '../../../assets/scripts/shared/CommonEnums';
import { buildPreviewSortieInput } from '../../../assets/scripts/core/systems/PreviewSortie';

const data = (n: string) => JSON.parse(fs.readFileSync('assets/resources/data/' + n, 'utf8'));
const generals: any = data('generals.json'); const encounters: any = data('encounters.json');
const list: any[] = Array.isArray(generals) ? generals : generals.data;
const encs: any[] = Array.isArray(encounters) ? encounters : (encounters.encounters ?? encounters.data);
const table = parseAiDifficultyTable(data('ai-difficulty.json')).table!;

interface Mod { enemyHp?: number; enemyMorale?: number; playerMorale?: number; enemyFloor?: number; food?: number; enemyFood?: number; tactic?: BattleTactic; victim?: 'e' | 'p'; debuff?: any; genHp?: number; strength?: number; contact?: string; k?: number }

async function one(seed: number, mod: Mod) {
  services().initialize();
  const rng = new SeededRandom(seed);
  services().session.setRandomSource(() => rng.next());
  const enc = encs[Number(process.env.ENC ?? 0)];
  const g = (id: string, faction: Faction) => new GeneralUnit({ ...list.find((x) => x.id === id), faction });
  const p = g(enc.playerGeneralId, Faction.Player), e = g(enc.enemyGeneralId, Faction.Enemy);
  const ctrl = new BattleController();
  await ctrl.loadData();
  const add = ctrl.state.addUnit.bind(ctrl.state);
  (ctrl.state as any).addUnit = (u: any) => {
    const fresh = !ctrl.state.units.has(u.id);
    add(u);
    if (!fresh) return;
    if (u.faction === Faction.Enemy) {
      const pow = Number(process.env.EPOW ?? 1);
      if (pow !== 1) { u.maxHp = Math.floor(u.maxHp * pow); u.currentHp = Math.floor(u.currentHp * pow); u.attack = Math.floor(u.attack * pow); }
      if (mod.enemyHp) u.currentHp = Math.max(1, Math.floor(u.currentHp * mod.enemyHp));
      if (mod.enemyMorale) shiftMorale(u, mod.enemyMorale); if (mod.enemyFloor) { u.morale = mod.enemyFloor; u.moraleFloor = mod.enemyFloor; }
    } else if (mod.playerMorale) applyMoraleFloor(u, mod.playerMorale);
  };
  ctrl.initBattle(p, e, enc.terrain, enc.weather ?? Weather.Clear, mod.tactic ?? enc.battleTactic ?? BattleTactic.Normal);
  if (mod.enemyHp) e.currentHp = Math.floor(e.maxHp * mod.enemyHp);
  ctrl.configureAiDifficulty(aiDifficultyEntryOf(table, 'normal'));
  ctrl.applyEnemyInitialDeployment(enc.enemyInitialDeployment);
  const input = buildPreviewSortieInput(p as any);
  ctrl.configureSortie({ ...input, food: mod.food ?? Number(process.env.FOOD ?? 300) });
  if (mod.enemyFood !== undefined) (ctrl as any).turnManager.enemyFood = mod.enemyFood;
  const hard = Number(process.env.EGEN ?? 1);
  if (hard !== 1) { (e as any).maxHp = Math.floor(e.maxHp * hard); e.currentHp = e.maxHp; (e as any).attack = Math.floor((e as any).attack * hard); }
  if (mod.victim) {
    const f = mod.victim === 'e' ? Faction.Enemy : Faction.Player;
    if (mod.debuff) ctrl.state.setMassDebuff(f, { turnsLeft: 2, accuracyPenalty: 0, critPenalty: 0, attackMultiplier: 1, damageTakenMultiplier: 1, dotPct: 0, ...mod.debuff });
    if (mod.genHp) { const t = mod.victim === 'e' ? e : p; t.currentHp = Math.floor(t.currentHp * (1 - mod.genHp)); }
  }
  let contacted = 0, units = 0, stunned = 0, phase = 'player';
  const vf = mod.victim === 'e' ? Faction.Enemy : Faction.Player;
  // 持續扣血打死的部隊要移除（遊戲現有迴圈沒做，實作時要修）
  const sweep = () => { for (const u of Array.from(ctrl.state.units.values() as any) as any[]) if (u.isDead()) ctrl.state.removeUnit(u.id); };
  const countStun = () => { stunned += (Array.from(ctrl.state.units.values() as any) as any[]).filter((u) => u.faction === vf && !u.isDead() && services().buff.hasBuff(u.id, StatusEffect.Stun)).length; };
  if (mod.contact) {
    const f = mod.victim === 'e' ? Faction.Enemy : Faction.Player;
    const k = mod.k ?? 1;
    const resolver = (ctrl as any).combatResolver;
    const orig = resolver.resolveCombat.bind(resolver);
    resolver.resolveCombat = (a: any, d: any, svc: any) => {
      if (!contacted) {
        contacted = 1;
        const at = a.faction === f ? a : d;
        const mine: any[] = Array.from(ctrl.state.units.values() as any).filter((u: any) => u.faction === f && !u.isDead());
        const near = mine.filter((u) => Math.abs(u.lane - at.lane) <= 1 && Math.abs(u.depth - at.depth) <= 1);
        const debuff = (d2: any) => ctrl.state.setMassDebuff(f, { turnsLeft: Number(process.env.T ?? 3), accuracyPenalty: 0, critPenalty: 0, attackMultiplier: 1, damageTakenMultiplier: 1, dotPct: 0, ...d2 });
        const hurt = (list: any[], pct: number) => list.forEach((u) => { u.currentHp = Math.max(1, Math.floor(u.currentHp * (1 - Math.min(0.9, pct)))); });
        const vuln = (x: number) => Math.min(1.7, 1 + x * k), weak = (x: number) => Math.max(0.5, 1 - x * k);
        const gen = (pct: number) => { const t: any = f === Faction.Enemy ? e : p; t.currentHp = Math.max(1, Math.floor(t.currentHp - t.maxHp * pct * k)); };
        units += mine.length; stunned += 0; (globalThis as any).__near = ((globalThis as any).__near ?? 0) + near.length;
        const extra = f === Faction.Enemy && phase === 'player' ? 0 : 1;
        if (mod.contact === 'fire') { mine.forEach((u) => igniteUnit(ctrl.state, u)); debuff({ dotPct: Math.min(0.15, 0.1 * k), damageTakenMultiplier: vuln(0.15) }); }
        if (mod.contact === 'flood') debuff({ attackMultiplier: weak(0.35) });
        if (mod.contact === 'night') { mine.forEach((u) => svc.buff.applyBuff(u.id, StatusEffect.NoShoot, 3 + extra)); debuff({ accuracyPenalty: Math.min(0.5, 0.4 * k), attackMultiplier: weak(0.2) }); }
        if (mod.contact === 'ambush') { hurt(near, 0.4 * k); debuff({ damageTakenMultiplier: vuln(0.25) }); }
        if (mod.contact === 'rock') { hurt(mine.filter((u) => u.lane === at.lane), 0.35 * k); gen(0.2); }
        if (mod.contact === 'siege') debuff({ damageTakenMultiplier: vuln(0.3) });
      }
      orig(a, d, svc);
    };
  }
  ctrl.setDelegateEnabled(true);
  let result: string = 'ongoing', turns = 0;
  while (result === 'ongoing' && turns < 60) {
    phase = 'player'; if (vf === Faction.Player) countStun();
    result = ctrl.resolvePlayerTurn(); sweep(); phase = 'enemy';
    if (vf === Faction.Enemy) countStun();
    if (result === 'ongoing') { result = ctrl.resolveEnemyTurn(); sweep(); }
    if (result === 'ongoing') result = ctrl.finalizeEnemyTurn();
    turns++;
  }
  return { result, turns, contacted, units, stunned, php: p.currentHp / p.maxHp, ehp: e.currentHp / e.maxHp };
}

(async () => {
  const N = Number(process.env.N ?? 100);
  const log = console.log; console.log = console.warn = console.info = console.debug = () => {};
  const cases: [string, Mod][] = [['base', {}]];
  const set = process.env.SET ?? 'base';
  const old: [string, any][] = [
    ['fire', { debuff: { damageTakenMultiplier: 1.2, turnsLeft: 8 } }], ['flood', { debuff: { attackMultiplier: 0.85, turnsLeft: 8 } }],
    ['night', { debuff: { accuracyPenalty: 0.2, turnsLeft: 8 } }], ['ambush', { debuff: { damageTakenMultiplier: 1.1, accuracyPenalty: 0.1, turnsLeft: 8 } }],
    ['rock', { genHp: 0.15 }], ['siege', { debuff: { damageTakenMultiplier: 1.15, turnsLeft: 8 } }],
  ];
  for (const v of ['e', 'p'] as const) {
    if (set === 'old') { for (const [n, m] of old) cases.push([`A:${v}:${n}`, { ...m, victim: v }]); cases.push([`B:${v}:hp`, { genHp: 0.15, victim: v }], [`B:${v}:hphalf`, { genHp: 0.075, victim: v }]); }
    if (set === 'new') for (const [n, bk] of [['fire', 0.85], ['flood', 1.4], ['night', 1], ['ambush', 1], ['rock', 1.4], ['siege', 1.2]] as const) for (const m of (v === 'e' ? [1] : [0.5, 0.7, 1])) cases.push([`C:${v}:${n}:x${m}`, { contact: n, k: bk * m, victim: v }]);
  }
  log('encounter', encs[Number(process.env.ENC ?? 0)].id, encs.length);
  for (const [name, mod] of cases) {
    let hit = 0, un = 0, st = 0; (globalThis as any).__near = 0; const c: Record<string, number> = {}; let t = 0, ph = 0, eh = 0; const t0 = Date.now();
    for (let i = 0; i < N; i++) { const r = await one(1000 + i, mod); c[r.result] = (c[r.result] ?? 0) + 1; hit += r.contacted; un += r.units; st += r.stunned; t += r.turns; ph += r.php; eh += r.ehp; }
    log(name, JSON.stringify(c), 'contact', (hit / N).toFixed(2), 'units', (un / N).toFixed(1), 'near', (((globalThis as any).__near ?? 0) / N).toFixed(1),  'turns', (t / N).toFixed(1), 'php', (ph / N).toFixed(2), 'ehp', (eh / N).toFixed(2), 'ms/game', ((Date.now() - t0) / N).toFixed(0));
  }
  process.exit(0);
})().catch((err) => { process.stderr.write(String(err.stack ?? err)); process.exit(1); });
