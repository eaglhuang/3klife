// 敵將成長量測（只量不改）：先用 TenYearPlayDriver 從新檔代打到第 YEAR 年春，再對照「敵將實際上場數值」與「玩家前 5 名可出戰武將」，
// 並用真戰場（雙方 AI 代打）讓玩家前 3 名各打每個敵手 N 場、征伐自動結算抽 2000 次。
// 倉庫根目錄：python3 docs/cloud-drivers/build-fight.py && YEAR=5 npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js \
//   -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json docs/cloud-drivers/enemy-growth-measure.ts
// 前提：全員精力回滿、兵源糧草補滿、連勝連敗歸零；戰鬥是雙方 AI 代打（不是真人），玩家不帶虎符手牌以外的操作。
// 環境變數：YEAR（預設 1）、TEN_SEED、TEN_FY（建議 1＝現行隨包新流程）、N（每組場數，預設 30）、OUT（JSON 路徑）。
import { writeFileSync } from 'fs';
const YEAR = Number(process.env.YEAR || 1);
process.env.TEN_YEARS = String(YEAR - 1);
process.env.TEN_FY = process.env.TEN_FY ?? '1';
const N = Number(process.env.N || 30);

(async () => {
    const driver = require('../../tests/TenYearPlayDriver'); // 要最先載入：固定亂數與時鐘
    const played = await driver.playTenYears();
    const { services } = require('../../assets/scripts/core/managers/ServiceLoader');
    const L = require('../../assets/scripts/battle/views/BattleSceneLoader');
    const { Faction } = require('../../assets/scripts/core/config/Constants');
    const { resolveAiDifficulty } = require('../../assets/scripts/core/systems/AiSpCharge');
    const { EMPTY_AI_ADAPTIVE_STREAK } = require('../../assets/scripts/core/systems/AiAdaptiveDifficulty');
    const { parseYearEndDefenseConfig, yearEndDefenseTierFor, strongestInvader } = require('../../assets/scripts/core/systems/YearEndDefense');
    const { autoResolveBattle, generalPower, nationDef } = require('../../assets/scripts/core/systems/RivalNations');
    const { createSortieState } = require('../../assets/scripts/core/systems/SortieDeploy');
    // fight.ts 每次呼叫都用同一個戰鬥種子；複製一份讓每場換種子，N 場才有意義
    const fs = require('fs');
    const variant = `tests/scene-smoke/fight-seeded.ts`;
    const src = fs.readFileSync('tests/scene-smoke/fight.ts', 'utf8').replace('let battleSeed = 1000;', 'let battleSeed = Number((globalThis as any).__seed ?? 1000);');
    if (!fs.existsSync(variant) || fs.readFileSync(variant, 'utf8') !== src) fs.writeFileSync(variant, src);
    const { runFight } = require('../../tests/scene-smoke/fight-seeded');
    const data = (n: string) => JSON.parse(require('fs').readFileSync(`assets/resources/${n}.json`, 'utf8'));
    const session: any = services().session;
    const keys = ['str', 'int', 'lea', 'pol', 'cha', 'luk'];
    const statsOf = (g: any) => ({ six: keys.map((k) => g[k] ?? 0), hp: g.maxHp, rebirth: g.rebirthCount ?? 1, tactics: (g.tacticSlots ?? []).map((t: any) => t.tacticId), power: L.playerPowerOfGeneral(g) });

    // 量測前整備（記在報告）：全員精力回滿、兵源與糧草補到上限，避免剛打完年終守城的空虛狀態污染勝率
    const atSnapshot = { ...session.military, deployable: session.getDeployableGenerals().length };
    // session.roster 是複本，要用 replaceAll 寫回；vitality 缺值＝滿
    session._roster.replaceAll(session.roster.map(({ vitality, ...g }: any) => (g.maxVitality === undefined ? g : { ...g, vitality: g.maxVitality })));
    session._military = { ...session.military, cityTroops: session.military.cityTroopsCap, food: session.military.foodCap };

    const players: any[] = [];
    for (const r of session.getDeployableGenerals()) {
        if (!session.checkSortieDeployable(r.id).eligible) continue;
        const g = await L.createGeneral(r.id, Faction.Player);
        let troops: number | null = null;
        try { troops = createSortieState(session.getSortieInput(r.id)).poolMax; } catch {}
        players.push({ id: r.id, name: g.name, age: r.age, ...statsOf(g), troops });
    }
    players.sort((a, b) => generalPower({ str: b.six[0], int: b.six[1], lea: b.six[2] }) - generalPower({ str: a.six[0], int: a.six[1], lea: a.six[2] }));
    const top = players.slice(0, 5);

    const encounters = data('data/encounters').encounters;
    const tier = yearEndDefenseTierFor(session.gameTime.currentYear, parseYearEndDefenseConfig(data('data/year-end-defense')));
    const invader = strongestInvader(session.rivals, session.rivalRulerIds);
    const foes: any[] = encounters.filter((e: any) => e.battleKind !== 'defense' && !e.firstYearStory)
        .map((e: any) => ({ kind: e.extreme ? '征鋒' : '主線', enc: e.id, general: e.enemyGeneralId }));
    foes.push({ kind: `年終守城(來犯:${invader?.nationName})`, enc: tier.encounterId, general: invader?.generalId ?? 'xiahou-dun' });
    for (const n of session.rivals.nations) if (!n.fallen) foes.push({ kind: '諸侯圍城', enc: tier.encounterId, general: session.rivalRulerIds[n.id] ?? nationDef(n.id).leaderId, nation: n.id, listOnly: true });

    const realStreak = session.aiAdaptiveStreak;
    for (const f of foes) {
        const enc = encounters.find((e: any) => e.id === f.enc);
        const diff = resolveAiDifficulty(undefined, enc.difficulty);
        f.difficulty = diff;
        const lead = await L.createGeneral(top[0].id, Faction.Player);
        const scale = await L.loadEnemyScale(f.enc, diff, EMPTY_AI_ADAPTIVE_STREAK, L.playerPowerOfGeneral(lead), f.general);
        const eg = await L.createGeneral(f.general, Faction.Enemy, scale);
        Object.assign(f, { name: eg.name, scale: scale?.difficulty.statScale, chapter: scale?.chapter, ...statsOf(eg) });
    }

    await session.save();
    session.setAutoSave(false);
    // load() 不一定還原名冊的精力/功勳/傷亡，所以每場前自己整份寫回名冊與軍需
    const military = { ...session.military };
    const rosterSnap = JSON.stringify(session.roster);
    const restore = async () => {
        await session.load();
        session._roster.replaceAll(JSON.parse(rosterSnap));
        session._military = { ...military };
        session._aiAdaptiveStreak = { ...EMPTY_AI_ADAPTIVE_STREAK }; // 排除連勝連敗 ±0.1，跨年度才能比
    };
    const fightErrors: string[] = [];
    for (const f of foes.filter((x) => !x.listOnly)) {
        f.fights = [];
        for (const p of top.slice(0, 3)) {
            await restore();
            const sc = await L.loadEnemyScale(f.enc, f.difficulty, EMPTY_AI_ADAPTIVE_STREAK, L.playerPowerOfGeneral(await L.createGeneral(p.id, Faction.Player)), f.general);
            const rec = { lead: p.name, scale: sc?.difficulty.statScale, win: 0, lose: 0, draw: 0, turns: 0, n: N };
            for (let i = 0; i < N; i++) {
                await restore();
                (globalThis as any).__seed = 5000 + i * 97;
                await session.setLeadGeneral(p.id);
                try {
                    const r = await runFight({ encounterId: f.enc, playerGeneralId: p.id, enemyGeneralId: f.general });
                    rec.turns += r.turns / N;
                    if (r.result === 'player-win') rec.win++; else if (r.result === 'enemy-win') rec.lose++; else rec.draw++;
                    if (r.lead !== p.id) fightErrors.push(`lead ${p.id} -> ${r.lead}`);
                    fightErrors.push(...r.errors);
                } catch (e: any) { fightErrors.push(String(e.message).slice(0, 200)); rec.draw++; }
            }
            f.fights.push(rec);
        }
    }
    await restore();
    const squad = session.rivalBattleSquad();
    const campaign = session.rivals.nations.map((n: any) => {
        let win = 0;
        for (let i = 0; i < 2000; i++) if (autoResolveBattle(session.rivals, n.id, squad, Math.random).win) win++;
        return { id: n.id, name: nationDef(n.id).name, troops: n.troops, territories: n.territories, fallen: !!n.fallen, winRate: win / 2000 };
    });

    const history = played.seasons.flatMap((s: any) => s.battles.map((b: any) => ({ y: s.y, s: s.s, ...b })));
    const out = {
        year: YEAR, fy: process.env.TEN_FY, seed: process.env.TEN_SEED ?? '20261227', reached: session.gameTime, stuck: played.stuck,
        rosterSize: session.roster.length, streak: realStreak, atSnapshot, military: session.military, deployable: players.length, players: top, foes,
        squad: squad.map((g: any) => ({ ...g, power: generalPower(g) })), campaign, history, fightErrorCount: fightErrors.length, fightErrors: fightErrors.slice(0, 20),
    };
    if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out));
    process.stdout.write(`MEASURE Y${YEAR} seed=${out.seed} reached=Y${out.reached.currentYear}S${out.reached.currentSeason} stuck=${out.stuck} roster=${out.rosterSize} errors=${fightErrors.length}\n`);
    process.exit(0);
})().catch((e) => { process.stderr.write(String(e.stack)); process.exit(1); });
