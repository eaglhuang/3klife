/**
 * battle-regress-131458-235f2a6e09.ts — 戰鬥回歸：基準 131458dc39 對 235f2a6e09，開關全關時逐場比對。
 *
 * 執行（於 3klife 根目錄）：
 *   git worktree add --detach ../bA 131458dc39
 *   git worktree add --detach ../bB 235f2a6e09
 *   兩邊各做 ln -sfn <3klife>/node_modules <worktree>/node_modules
 *   ROSTER=<名冊快照 json 路徑，必填> npx ts-node --transpile-only --project tsconfig.test.json tools_node/cloud-sim/battle-regress-131458-235f2a6e09.ts
 *   （須用 --project tsconfig.test.json：tsconfig.json 會 extends 缺少的 temp/tsconfig.cocos.json）
 *
 * 本檔同時是子程序：外層把自己複製進兩個 worktree 的 tools_node/cloud-sim，以 CHILD=1 在各自根目錄執行。
 * 可選環境變數：A_ROOT／B_ROOT（預設 ../bA、../bB）、T（季數，預設 17）、SEEDS（逗號，預設 20261227）、
 *   RETREAT_TURN（撤退回合，預設 3）、CELLS（JSON 陣列 [[關卡, 模式, 場數], ...]，預設見下）、OUT（預設 scratch/battle-regress-131458-235f2a6e09）
 *
 * 覆蓋（預設）：
 *   攻：encounter-001、theme-canyon-wakou、theme-flood-fancheng、theme-ambush-bowang × slow／guided／auto，每組 3 場。
 *   守城（我方守）：defense-tier-1～3 × guided／auto，每組 4 場。
 *   撤退：encounter-001、theme-canyon-wakou、theme-flood-fancheng × guided-retreat／auto-retreat，每組 4 場（第 RETREAT_TURN 回合呼叫 retreatBattle）。
 *
 * 每場比對：
 *   G 行：勝負、回合、殘存單位數、部署數、雙方殘血 HP 總和（hpPl／hpEn，各陣營存活單位 currentHp 加總）。
 *   RC 行：各亂數來源呼叫次數。
 *   SET 行：戰後結算（recordBattle，固定種子 GameSession）前後 createSnapshot 的雜湊與回傳值雜湊；
 *           不一致時外層逐欄列出差異路徑（明細在 OUT/diff.txt）。
 * 結算輸入：戰後 finishSortie、單挑、敵將擒獲、守城參數、精力與血量比例照 BattleUIBridge 組裝；
 *           未覆蓋：戰績表現（BattlePerformanceTracker 的擊殺／傷害，由橋接層持有）與 victoryGrant（勝利獎勵）以空值傳入，兩邊同輸入。
 * 控制組：基準 A 再跑一次（A2），用來分辨「同提交內的非確定性」與真正的版本差異。
 * 退出碼：0＝全部一致；1＝有不一致（明細在 OUT/diff.txt）；2＝執行失敗。
 * 不改遊戲程式；worktree 本身由執行者自行 remove。
 */
import * as cp from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

const IS_CHILD = process.env.CHILD === '1';
const REPO = path.join(__dirname, '..', '..');

const ATTACK_STAGES = ['encounter-001', 'theme-canyon-wakou', 'theme-flood-fancheng', 'theme-ambush-bowang'];
const DEFENSE_STAGES = ['defense-tier-1', 'defense-tier-2', 'defense-tier-3'];
const RETREAT_STAGES = ['encounter-001', 'theme-canyon-wakou', 'theme-flood-fancheng'];
const DEFAULT_CELLS: [string, string, number][] = [
    ...ATTACK_STAGES.flatMap((s) => ['slow', 'guided', 'auto'].map((m): [string, string, number] => [s, m, 3])),
    ...DEFENSE_STAGES.flatMap((s) => ['guided', 'auto'].map((m): [string, string, number] => [s, m, 4])),
    ...RETREAT_STAGES.flatMap((s) => ['guided-retreat', 'auto-retreat'].map((m): [string, string, number] => [s, m, 4])),
];

// ───────────────────────── 子程序：跑一個提交的所有格子 ─────────────────────────
async function child(): Promise<void> {
    const env = process.env;
    const { readFileSync } = require('fs');
    const { Faction, EVENT_NAMES } = require('../../assets/scripts/core/config/Constants');
    const { services } = require('../../assets/scripts/core/managers/ServiceLoader');
    const { InMemoryRosterStore } = require('../../assets/scripts/core/managers/GameSession');
    const { PlayerSaveService } = require('../../assets/scripts/core/services/PlayerSaveService');
    const { MemoryStorageAdapter } = require('../../assets/scripts/core/storage/MemoryStorageAdapter');
    const { setFirstYearPreview } = require('../../assets/scripts/core/systems/FirstYearFlow');
    const { BattleController } = require('../../assets/scripts/battle/controllers/BattleController');
    const { buildBattleHandLoadout, buildOrderLoyalty, configureBondMorale, createGeneral, loadBattleSkillMetadata, loadEnemyScale, loadEncounter, playerPowerOfGeneral, resolveBattleSortieInput } = require('../../assets/scripts/battle/views/BattleSceneLoader');
    const { resolveDefenseTurnLimit, siegeDefenderOf } = require('../../assets/scripts/core/systems/DefenseBattle');
    const { resolveAiDifficulty } = require('../../assets/scripts/core/systems/AiSpCharge');
    const { stageThemeVisionRadius } = require('../../assets/scripts/battle/shared/StageThemeSalvage');
    const { scenePresetIdOf } = require('../../assets/scripts/core/systems/SortieDeploy');
    const { buildTallyCardCatalog, tallyDeployRefOf } = require('../../assets/scripts/core/config/TallyCardCatalog');
    const { parsePreBattleWeights, recommendForEncounter } = require('../../assets/scripts/core/systems/PreBattleRecommend');
    const { DELEGATE_GENERAL_SORTIE_MIN_HP_RATE } = require('../../assets/scripts/core/systems/DelegateTactics');

    const read = (p: string): any => JSON.parse(readFileSync(`assets/resources/${p}.json`, 'utf8'));
    const SEEDS = (env.SEEDS ?? '20261227').split(',').map(Number);
    const RETREAT_TURN = Number(env.RETREAT_TURN ?? 3);
    const CELLS: [string, string, number][] = env.CELLS ? JSON.parse(env.CELLS) : DEFAULT_CELLS;
    const DUMP = env.DUMP_DIR as string;
    fs.mkdirSync(DUMP, { recursive: true });
    const SNAP = JSON.parse(readFileSync(env.ROSTER as string, 'utf8'));
    const COUNTER: Record<string, string> = { pikeman: 'infantry', cavalry: 'pikeman', infantry: 'cavalry', shield: 'infantry', archer: 'cavalry' };
    const seeded = (sd: number): (() => number) => { let a = sd >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

    console.error = () => {};
    console.warn = () => {};

    const sha = (s: string): string => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);

    async function freshGame(seed: number): Promise<void> {
        setFirstYearPreview(true);
        services().initialize();
        const s = services().session as any;
        s.setRosterStore(new InMemoryRosterStore()); s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter())); s.setAutoSave(false);
        s.setGeneralTemplates(read('data/generals')); s.configureFamily(read('data/family-config'));
        await s.applySnapshot(SNAP.snapshot);
        const base = seeded(seed);
        const cls = (): string => { const st = new Error().stack ?? ''; if (st.includes('BattleCombatResolver')) return 'hit'; if (st.includes('EnemyAI')) return 'enemyAI'; if (st.includes('BattleController')) return 'ctrl'; return 'other'; };
        const counts = (globalThis as any).__RCNT ?? ((globalThis as any).__RCNT = {});
        s.setRandomSource(() => { const c = cls(); counts[c] = (counts[c] ?? 0) + 1; return base(); });
    }

    async function compose(session: any, encounter: any): Promise<void> {
        const weights = parsePreBattleWeights(read('data/prebattle-recommend-weights'));
        const generals: any[] = session.getSortieGenerals();
        const cand = (g: any) => ({ id: g.id, str: Math.floor(g.str ?? g.stats?.str ?? 0), int: Math.floor(g.int ?? g.stats?.int ?? 0), lea: Math.floor(g.lea ?? g.stats?.lea ?? 0), pol: Math.floor(g.pol ?? g.stats?.pol ?? 0), bloodlineId: g.bloodlineId });
        const catalog = buildTallyCardCatalog();
        const cards = Array.from(catalog.entries()).map(([cardId, c]: any) => ({ cardId, name: c.unitName, unitType: c.unitType, rarity: c.rarity, tacticId: c.tacticId ?? c.tacticMeta?.tacticId }));
        const roster = { commanders: generals.map(cand), strategists: generals.map(cand), deputies: generals.map(cand), tallies: cards.map((c: any) => ({ cardId: c.cardId, unitType: c.unitType, rarity: c.rarity })) };
        const rec = recommendForEncounter(encounter.id, roster as any, [{ id: encounter.id, playerGeneralId: encounter.playerGeneralId }], weights);
        if (!rec.commander) return;
        if (session.leadGeneralId !== rec.commander.id) await session.setLeadGeneral(rec.commander.id);
        const cid = rec.commander.id;
        session.setSortieSupport(rec.strategist && rec.strategist.id !== cid ? rec.strategist.id : null, rec.deputy && rec.deputy.id !== cid ? rec.deputy.id : null, cid);
        if (rec.tallyCards.length) await session.setDeck(rec.tallyCards.map((p: any) => p.cardId), cards.map((c: any) => c.cardId));
    }

    function act(mode: string, ctrl: any, turn: number, st: { generalOut: boolean }, hand: any[], pg: any): void {
        if (mode === 'auto') return;
        const units = [...ctrl.state.units.values()].filter((u: any) => !u.isDead()) as any[];
        const playerGeneralUid = ctrl.playerGeneralUnitId;
        const foes = units.filter((u) => u.faction === Faction.Enemy).sort((a, b) => a.depth - b.depth);
        if (mode === 'slow') {
            for (const l of [...foes.map((f) => f.lane), 2, 1, 3, 0, 4]) if (ctrl.tryDeployTroop('infantry' as any, l).ok) break;
            return;
        }
        const ownN = units.filter((u) => u.faction === Faction.Player && u.id !== playerGeneralUid).length;
        const foeN = foes.length;
        if (!st.generalOut && ctrl.canPlayerGeneralDuel() && pg.currentHp / pg.maxHp >= DELEGATE_GENERAL_SORTIE_MIN_HP_RATE && (turn >= 3 || foeN > ownN)) {
            const lane = ctrl.pickDelegateLane();
            if (lane >= 0 && ctrl.startGeneralDuel() === 'ok') {
                if (ctrl.placeGeneralOnBoard(lane, 0)) st.generalOut = true; else ctrl.cancelGeneralDuelPlacement();
            }
        }
        const mine = new Set(units.filter((u) => u.faction === Faction.Player).map((u) => u.lane));
        const lanes = [...foes.filter((f) => !mine.has(f.lane)), ...foes.filter((f) => mine.has(f.lane))];
        for (const f of lanes) {
            if (ctrl.getPlayerDeployProgress().reached) break;
            const want = COUNTER[f.type] ?? 'infantry';
            let ok = false;
            const card = hand.find((c: any) => c.unitType === want && c.tacticId);
            const ref = card ? tallyDeployRefOf(card) : null;
            if (ref) { const r = ctrl.tryDeployTroop(want, f.lane, card.unitName, { tally: ref }); if (r.ok) ok = true; }
            if (!ok && ctrl.tryDeployTroop(want, f.lane).ok) ok = true;
            if (!ok) ctrl.tryDeployTroop('infantry' as any, f.lane);
        }
        for (let l = 0; l < 5 && !ctrl.getPlayerDeployProgress().reached; l += 1) ctrl.tryDeployTroop('infantry' as any, l);
        if (ctrl.state.playerGeneral && ctrl.state.playerGeneral.canUseSkill?.()) ctrl.triggerGeneralSkill();
        ctrl.triggerPlayerSeedTactic();
        for (const role of ['staff', 'logistics']) ctrl.activateSupportSkill(role);
    }

    async function battle(encounter: any, mode: string, seed: number): Promise<any> {
        const session = services().session as any;
        const encounterId: string = encounter.id;
        const baseMode = mode.replace(/-retreat$/, '');
        const retreating = mode.endsWith('-retreat');
        await compose(session, encounter);
        const leadId = session.resolveLeadGeneralId(encounter.playerGeneralId);
        if (!session.checkSortieDeployable(leadId).eligible) {
            const other = session.getSortieGenerals().find((x: any) => session.checkSortieDeployable(x.id).eligible);
            if (!other) return null;
            await session.setLeadGeneral(other.id);
        }
        session.setStoryStage(encounter);
        const ctrl = new BattleController();
        ctrl.historicalPairs = services().historicalPairTable();
        ctrl.dynamicRelations = session.dynamicRelations.snapshot();
        await ctrl.loadData();
        const difficulty = resolveAiDifficulty(undefined, encounter.difficulty);
        const pgId = session.resolveLeadGeneralId(encounter.playerGeneralId);
        const pg = await createGeneral(pgId, Faction.Player);
        const egId = encounter.enemyGeneralId;
        const scale = await loadEnemyScale(encounter.id, difficulty, session.aiAdaptiveStreak, playerPowerOfGeneral(pg), egId);
        const eg = await createGeneral(egId, Faction.Enemy, scale);
        ctrl.configureSiegeDefender(siegeDefenderOf(encounter.battleKind));
        ctrl.initBattle(pg, eg, encounter.terrain, encounter.weather, encounter.battleTactic, difficulty, scale?.difficulty.difficultyBonus ?? 0);
        ctrl.applyBasicTroopRules();
        ctrl.configureStageProtection(session.stageProtectionFor(encounter));
        ctrl.state.visionRadius = stageThemeVisionRadius(encounter.stageThemeId);
        if (scale) ctrl.configureAiDifficulty(scale.difficulty);
        ctrl.applyEnemyInitialDeployment(encounter.enemyInitialDeployment);
        await ctrl.loadTimeUpJudgement();
        const rule = resolveDefenseTurnLimit(encounter, await ctrl.loadDefenseBattleConfig());
        ctrl.configureEncounterTurnLimit(rule.turnLimit, rule.timeUpRule);
        ctrl.applyDefenseFortress();
        if (encounter.weatherSchedule) ctrl.setWeatherSchedule(encounter.weatherSchedule);
        const sortie = resolveBattleSortieInput(pg, 'lobby', encounter);
        if (!sortie) return null;
        ctrl.configureSortie({ ...sortie.input, scenePresetId: scenePresetIdOf(encounter.battleKind) }, { preview: sortie.preview });
        ctrl.configureOrderLoyalty(buildOrderLoyalty(pg));
        const hand = buildBattleHandLoadout(session.deck, pg.id, session.tallyCards);
        ctrl.sortieLineupIds = hand.sortieLineupIds;
        configureBondMorale(ctrl, encounter.battleKind, pg.id);
        const support = session.getSortieSupportSummary(pg.id);
        const who = (g: any) => (g ? { id: g.id, name: g.name } : null);
        ctrl.configureSupportActiveSkills({ strategist: (pg as any).tacticSlots, staff: (support.strategist as any)?.tacticSlots, logistics: (support.deputy as any)?.tacticSlots }, read('data/battle-support-row').defaultActiveCooldownTurns, { strategist: who(pg), staff: who(support.strategist), logistics: who(support.deputy) });
        ctrl.configureDeputyAutoCast({ staff: support.strategist, logistics: support.deputy });
        ctrl.runDeputyAutoCast();
        if (baseMode === 'auto') ctrl.setDelegateEnabled(true);
        // 單挑結果事件：戰後交給 recordBattle（與 BattleUIBridge 相同的收集方式）
        const duels: any[] = [];
        services().event.on(EVENT_NAMES.DuelOutcomeApplied, (e: any) => { duels.push(e); });
        const duel = (): void => { const r = ctrl.offerDuelChoice(); if (r) ctrl.answerDuelChoice(r.id, r.autoReply); };
        let deployed = 0;
        const origTry = ctrl.tryDeployTroop.bind(ctrl);
        ctrl.tryDeployTroop = (...a: any[]) => { const r = origTry(...a); if (r.ok) deployed += 1; return r; };
        const st = { generalOut: false };
        let result = 'ongoing'; let turns = 0;
        while (result === 'ongoing' && turns < 60) {
            turns++;
            act(baseMode, ctrl, turns, st, hand.cards, pg);
            ctrl.runDeputyAutoCast();
            result = ctrl.resolvePlayerTurn();
            if (result === 'ongoing') { duel(); result = ctrl.resolveEnemyTurn(); }
            if (!ctrl.state.battleEndAnnounced) { duel(); result = ctrl.finalizeEnemyTurn(); }
            if (result === 'ongoing' && retreating && turns === RETREAT_TURN) result = ctrl.retreatBattle();
        }
        // 殘血：各陣營存活單位 currentHp 加總（含武將）
        let hpPl = 0, hpEn = 0, ownHp = 0, enHp = 0;
        for (const u of ctrl.state.units.values() as any) {
            if (u.isDead()) continue;
            if (u.faction === Faction.Player) { hpPl += Math.max(0, Math.floor(u.currentHp)); if (u.id !== ctrl.playerGeneralUnitId) ownHp += 1; }
            else if (u.faction === Faction.Enemy) { hpEn += Math.max(0, Math.floor(u.currentHp)); enHp += 1; }
        }

        // 戰後結算：照 BattleUIBridge 的組裝方式（固定種子 GameSession，同輸入兩邊比）
        const pgUnit = ctrl.state.playerGeneral;
        const db = ctrl.defenseBattle;
        const defense = ctrl.state.siegeDefender === Faction.Player ? {
            moraleOnVictory: db.moraleOnVictory, playerGeneralsDown: pgUnit?.isDead() ?? false,
            defeatMoraleDelta: db.defeatMoraleDelta, routPopulationLossRatio: db.routPopulationLossRatio,
        } : null;
        const fieldSortie = ctrl.finishSortie(session.military.cityTroops, session.military.recruitRegen) ?? null;
        const options = {
            victoryGrant: null,
            battleClaimId: `regress-${seed}`,
            sortie: fieldSortie,
            stageId: encounterId,
            deployedTallyIds: ctrl.deployedTallyIds ?? [],
            vitalityAfterBattle: pgUnit ? { [pgId]: pgUnit.vitality } : {},
            hpRatioAfterBattle: pgUnit && pgUnit.maxHp > 0 ? { [pgId]: pgUnit.currentHp / pgUnit.maxHp } : undefined,
            generalCaptures: ctrl.getGeneralCaptures(),
            duelOutcomes: duels.slice(),
            defense,
        };
        const pre = JSON.stringify(session.createSnapshot(new Date(0)));
        const rr = await session.recordBattle([pgId], result, options);
        const post = JSON.stringify(session.createSnapshot(new Date(0)));
        const rrJson = JSON.stringify(rr ?? null);
        return {
            result, turns, deployed, hpPl, hpEn, ownHp, enHp,
            rcnt: { ...((globalThis as any).__RCNT ?? {}) },
            set: { pre: sha(pre), post: sha(post), rr: sha(rrJson) },
            dump: { pre: JSON.parse(pre), post: JSON.parse(post), rr: rr ?? null },
            kind: encounter.battleKind, def: ctrl.state.siegeDefender === Faction.Player,
        };
    }

    services().initialize();
    await services().loadHistoricalPairs(); await services().loadSkills(); await services().loadSeasonModifiers(); await loadBattleSkillMetadata();
    const encs: any[] = read('data/encounters').encounters;
    for (const [stage, mode, n] of CELLS) {
        const enc: any = encs.find((e: any) => e.id === stage);
        if (!enc) { process.stdout.write(`NOENC stage=${stage}\n`); continue; }
        process.stdout.write(`CELL stage=${stage} mode=${mode} kind=${enc.battleKind} n=${n}\n`);
        for (let k = 0; k < n; k += 1) {
            for (const seed0 of SEEDS) {
                const seed = seed0 + k;
                (globalThis as any).__RCNT = {};
                await freshGame(seed);
                const run = await battle(enc, mode, seed);
                if (!run) { process.stdout.write(`NOSORT stage=${stage} mode=${mode} seed=${seed}\n`); continue; }
                process.stdout.write(`G stage=${stage} mode=${mode} seed=${seed} res=${run.result} turns=${run.turns} own=${run.ownHp} en=${run.enHp} hpPl=${run.hpPl} hpEn=${run.hpEn} def=${run.def ? 1 : 0}\n`);
                process.stdout.write(`RC seed=${seed} ${JSON.stringify(run.rcnt)}\n`);
                process.stdout.write(`SET stage=${stage} mode=${mode} seed=${seed} pre=${run.set.pre} post=${run.set.post} rr=${run.set.rr}\n`);
                const file = path.join(DUMP, `${stage}__${mode}__${seed}.json`);
                fs.writeFileSync(file, JSON.stringify(run.dump));
            }
        }
    }
}

// ───────────────────────── 外層：跑 A、B（與控制組 A2）並比對 ─────────────────────────
interface Rec { G: string; RC: string; SET: string; dump: string; kind: string }

function runChildAsync(root: string, label: string, outDir: string, cells: string): Promise<string> {
    const ROSTER = path.resolve(process.env.ROSTER as string);
    const dir = path.join(root, 'tools_node', 'cloud-sim');
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(__filename, path.join(dir, path.basename(__filename)));
    const tsnode = path.join(REPO, 'node_modules', '.bin', 'ts-node');
    return new Promise((resolve, reject) => {
        const p = cp.spawn(tsnode, [
            '--transpile-only', '-r', './tests/register-cc-test-stub.js', '-r', './tests/register-tsconfig-test-paths.js',
            '--project', 'tsconfig.test.json', `tools_node/cloud-sim/${path.basename(__filename)}`,
        ], {
            cwd: root,
            env: {
                ...process.env, CHILD: '1', ROSTER, CELLS: cells, DUMP_DIR: path.join(outDir, 'dump', label),
                T: process.env.T ?? '17', SEEDS: process.env.SEEDS ?? '20261227', RETREAT_TURN: process.env.RETREAT_TURN ?? '3',
            },
        });
        let out = ''; let err = '';
        p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
        p.stdout.on('data', (d: string) => { out += d; });
        p.stderr.on('data', (d: string) => { err += d; });
        p.on('error', reject);
        p.on('close', (code) => {
            fs.writeFileSync(path.join(outDir, `raw-${label}.txt`), out);
            if (code !== 0) reject(new Error(`${label} 子程序失敗 code=${code}\n${err.slice(-800)}`));
            else resolve(out);
        });
    });
}

function parseOut(out: string): Map<string, Rec> {
    const m = new Map<string, Rec>();
    const kinds = new Map<string, string>();
    let lastG: { key: string; line: string; kind: string } | null = null;
    for (const line of out.split('\n')) {
        const cell = /^CELL stage=(\S+) mode=(\S+) kind=(\S+)/.exec(line);
        if (cell) { kinds.set(`${cell[1]}|${cell[2]}`, cell[3]); continue; }
        const g = /^G stage=(\S+) mode=(\S+) seed=(\d+) /.exec(line);
        if (g) { lastG = { key: `${g[1]}|${g[2]}|${g[3]}`, line, kind: kinds.get(`${g[1]}|${g[2]}`) ?? '?' }; continue; }
        const rc = /^RC seed=(\d+) /.exec(line);
        const set = /^SET stage=(\S+) mode=(\S+) seed=(\d+) /.exec(line);
        if (set) {
            const key = `${set[1]}|${set[2]}|${set[3]}`;
            const rec = m.get(key) ?? { G: '', RC: '', SET: '', dump: '', kind: '' };
            rec.SET = line;
            m.set(key, rec);
            continue;
        }
        if (rc && lastG && lastG.key.endsWith(`|${rc[1]}`)) {
            const rec = m.get(lastG.key) ?? { G: '', RC: '', SET: '', dump: '', kind: '' };
            rec.G = lastG.line; rec.RC = line; rec.kind = lastG.kind;
            m.set(lastG.key, rec);
            lastG = null;
        }
    }
    return m;
}

function flat(o: any, p = '', out = new Map<string, string>()): Map<string, string> {
    if (o && typeof o === 'object') { for (const k of Object.keys(o)) flat(o[k], p ? `${p}.${k}` : k, out); }
    else out.set(p, JSON.stringify(o));
    return out;
}

function fieldDiff(a: any, b: any): string[] {
    const fa = flat(a); const fb = flat(b);
    const keys = new Set([...fa.keys(), ...fb.keys()]);
    const d: string[] = [];
    for (const k of keys) if (fa.get(k) !== fb.get(k)) d.push(`${k}: ${fa.get(k) ?? '∅'} → ${fb.get(k) ?? '∅'}`);
    return d;
}

function category(rec: Rec, mode: string): string {
    if (mode.endsWith('-retreat')) return '撤退';
    return / def=1/.test(rec.G) ? '守城' : '攻';
}

async function outer(): Promise<number> {
    if (!process.env.ROSTER) { console.error('缺 ROSTER（名冊快照 json 路徑）'); return 2; }
    const roots = { A: path.resolve(REPO, process.env.A_ROOT ?? '../bA'), B: path.resolve(REPO, process.env.B_ROOT ?? '../bB') };
    const OUT = path.resolve(REPO, process.env.OUT ?? 'scratch/battle-regress-131458-235f2a6e09');
    fs.mkdirSync(OUT, { recursive: true });
    const cells = process.env.CELLS ?? JSON.stringify(DEFAULT_CELLS);
    const [outA, outB, outA2] = await Promise.all([
        runChildAsync(roots.A, 'A', OUT, cells),
        runChildAsync(roots.B, 'B', OUT, cells),
        runChildAsync(roots.A, 'A2', OUT, cells),
    ]);
    const ma = parseOut(outA); const mb = parseOut(outB); const mc = parseOut(outA2);
    const keys = new Set([...ma.keys(), ...mb.keys()]);
    const diffs: string[] = [];
    const stat: Record<string, { n: number; all: number; hp: number; set: number }> = {};
    const modeOf = (k: string) => k.split('|')[1];
    let total = 0, allEq = 0, hpEq = 0, setEq = 0, ctrlEq = 0, ctrlTotal = 0;
    for (const key of keys) {
        total += 1;
        const a = ma.get(key); const b = mb.get(key);
        const cat = a ? category(a, modeOf(key)) : '?';
        stat[cat] ??= { n: 0, all: 0, hp: 0, set: 0 };
        stat[cat].n += 1;
        if (!a || !b || !a.G || !b.G) { diffs.push(`${key} 只有一邊有結果`); continue; }
        const hpA = /hpPl=(\d+) hpEn=(\d+)/.exec(a.G); const hpB = /hpPl=(\d+) hpEn=(\d+)/.exec(b.G);
        const hpSame = !!hpA && !!hpB && hpA[0] === hpB[0];
        const gSame = a.G.replace(/hpPl=\d+ hpEn=\d+ /, '') === b.G.replace(/hpPl=\d+ hpEn=\d+ /, '');
        const setSame = a.SET === b.SET;
        if (hpSame) { hpEq += 1; stat[cat].hp += 1; }
        if (setSame) { setEq += 1; stat[cat].set += 1; }
        if (a.G === b.G && a.RC === b.RC && setSame) { allEq += 1; stat[cat].all += 1; }
        else {
            let line = `${key}\n  A ${a.G}\n  B ${b.G}\n  RC A ${a.RC}\n  RC B ${b.RC}`;
            if (!setSame) {
                line += `\n  SET A ${a.SET}\n  SET B ${b.SET}`;
                const [stg, md, sd] = key.split('|');
                const fn = `${stg}__${md}__${sd}.json`;
                const da = JSON.parse(fs.readFileSync(path.join(OUT, 'dump', 'A', fn), 'utf8'));
                const db = JSON.parse(fs.readFileSync(path.join(OUT, 'dump', 'B', fn), 'utf8'));
                for (const part of ['pre', 'post', 'rr'] as const) {
                    const fd = fieldDiff(da[part], db[part]).slice(0, 8);
                    if (fd.length) line += `\n  ${part} 差異（前 8 條）：\n    ${fd.join('\n    ')}`;
                }
            }
            if (!gSame) line += '\n  （勝負／回合／殘存數／部署數不同）';
            if (!hpSame) line += '\n  （殘血 HP 總和不同）';
            diffs.push(line);
        }
    }
    for (const key of new Set([...ma.keys()])) {
        const a = ma.get(key); const c = mc.get(key);
        if (!a || !c) continue;
        ctrlTotal += 1;
        if (a.G === c.G && a.RC === c.RC && a.SET === c.SET) ctrlEq += 1;
    }
    const lines: string[] = [];
    lines.push(`場數 ${total}，全一致 ${allEq}，不一致 ${total - allEq}（HP 總和一致 ${hpEq}，結算一致 ${setEq}）`);
    for (const [cat, s] of Object.entries(stat)) lines.push(`  ${cat}：${s.n} 場，全一致 ${s.all}，HP 一致 ${s.hp}，結算一致 ${s.set}`);
    lines.push(`控制組（A 同提交重跑）：${ctrlEq}/${ctrlTotal} 場與 A 完全相同`);
    fs.writeFileSync(path.join(OUT, 'diff.txt'), [...lines, ...diffs].join('\n') + '\n');
    console.log(lines.join('\n'));
    return total > 0 && allEq === total && ctrlEq === ctrlTotal ? 0 : 1;
}

if (IS_CHILD) {
    child().then(() => process.exit(0)).catch((e) => { process.stderr.write(`FATAL ${String(e?.stack ?? e)}\n`); process.exit(1); });
} else {
    outer().then((code) => process.exit(code)).catch((e) => { console.error(String(e)); process.exit(2); });
}
