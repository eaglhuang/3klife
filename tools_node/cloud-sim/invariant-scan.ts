/**
 * 戰場不變量大掃描（唯讀掃描器，不改遊戲原始碼）。
 * 基底同 tools_node/food/real.ts：真實名冊快照、真 GameSession＋BattleController、遊戲一鍵推薦編制。
 * 額外：
 *   - 包住 BattleRuntimeOrchestrator.executeTurnCycle 的每個階段執行器，階段後檢查不變量（phase 名稱記錄）。
 *   - 階段拋例外（orchestrator 會 catch 並略過）→ 記為 phase-threw；console.error/warn 另計。
 *   - 每個 resolve／finalize 之後再檢查一次。
 *   - 回合上限、同種子重跑比對（DET）。
 *   - RC=1：對每格 occupantId 的寫入掛 setter，記錄寫入時的 stack（根因定位用，較慢）。
 * 環境變數：ROSTER STAGES MODES(slow,guided,auto) TACTICS(逗號；native=關卡原值) WEATHERS(逗號；native=原值)
 *          N(種子數，預設 100) SEED(起始種子，預設 20261227) DET(每組合前幾個種子重跑，預設 5) STUFF(0/1) RC(0/1)
 *          TAG
 * 輸出：每場一行 JSON 到 stdout 的 "V " 前綴（僅違規）；每組合一行 "RES "。
 */
import { readFileSync } from 'fs';
import { Faction } from '../../assets/scripts/core/config/Constants';
import { services } from '../../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { setFirstYearPreview } from '../../assets/scripts/core/systems/FirstYearFlow';
import { BattleController } from '../../assets/scripts/battle/controllers/BattleController';
import { BattleRuntimeOrchestrator } from '../../assets/scripts/battle/orchestrators/BattleRuntimeOrchestrator';
import { buildBattleHandLoadout, buildOrderLoyalty, configureBondMorale, createGeneral, loadBattleSkillMetadata, loadEnemyScale, loadEncounter, playerPowerOfGeneral, resolveBattleSortieInput } from '../../assets/scripts/battle/views/BattleSceneLoader';
import { resolveDefenseTurnLimit, siegeDefenderOf } from '../../assets/scripts/core/systems/DefenseBattle';
import { resolveAiDifficulty } from '../../assets/scripts/core/systems/AiSpCharge';
import { stageThemeVisionRadius } from '../../assets/scripts/battle/shared/StageThemeSalvage';
import { scenePresetIdOf } from '../../assets/scripts/core/systems/SortieDeploy';
import { buildTallyCardCatalog, tallyDeployRefOf } from '../../assets/scripts/core/config/TallyCardCatalog';
import { parsePreBattleWeights, recommendForEncounter } from '../../assets/scripts/core/systems/PreBattleRecommend';
import { DELEGATE_GENERAL_SORTIE_MIN_HP_RATE } from '../../assets/scripts/core/systems/DelegateTactics';

const read = (p: string): any => JSON.parse(readFileSync(`assets/resources/${p}.json`, 'utf8'));
const env = process.env;
const N = Number(env.N ?? 100);
const SEED0 = Number(env.SEED ?? 20261227);
const DET = Number(env.DET ?? 5);
const STUFF = env.STUFF === '1';
const RC = env.RC === '1';
const TAG = env.TAG ?? '';
const SNAP = JSON.parse(readFileSync(env.ROSTER as string, 'utf8'));
const ROSTER_TAG = (env.ROSTER as string).split('/').pop();
const list = (v: string | undefined, d: string): string[] => (v ?? d).split(',').filter(Boolean);
const COUNTER: Record<string, string> = { pikeman: 'infantry', cavalry: 'pikeman', infantry: 'cavalry', shield: 'infantry', archer: 'cavalry' };
/** 刻意塞滿：玩家牌組只放這些戰法的虎符；敵將從有連環／推擠／反擊的武將輪替 */
const STUFF_TACTICS = new Set(['tiger-tally-lian-huan-fu', 'tiger-tally-qi-lin-fu', 'tiger-tally-dang-yang-fu', 'tiger-tally-du-du', 'tiger-tally-huo-shen-fu', 'tiger-tally-hu-bao', 'tiger-tally-wu-shuang-fu', 'tiger-tally-wu-dang']);
const STUFF_ENEMY_GENERALS = ['pang-tong', 'wang-ping', 'jia-xu', 'zhao-fan', 'dian-wei', 'lu-su'];

// ---------- 違規收集 ----------
type V = { kind: string; phase: string; detail: string };
let VIOL: V[] = [];
let PHASE = 'init';
let CUR_CTRL: any = null;
const seen = new Set<string>();
const addV = (kind: string, detail: string) => { VIOL.push({ kind, phase: PHASE, detail: detail.slice(0, 300) }); };

const bad = (x: unknown) => typeof x !== 'number' || Number.isNaN(x) || !Number.isFinite(x);

function checkInvariants(ctrl: any): void {
    const st = ctrl.state;
    const cells: any[] = st.cells;
    const lanes = 5, depth = 8;
    for (const c of cells) {
        if (c.occupantId !== null && c.occupantId !== undefined) {
            const u = st.units.get(c.occupantId);
            if (!u) addV('ghost-cell', `L${c.lane}D${c.depth} occ=${c.occupantId} last=${c.__lastWrite ?? '-'}`);
            else if (u.lane !== c.lane || u.depth !== c.depth) addV('cell-unit-mismatch', `cell L${c.lane}D${c.depth} occ=${u.id} unit@L${u.lane}D${u.depth}`);
        }
    }
    for (const u of st.units.values()) {
        if (u.isDead()) addV('dead-in-units', `${u.id} hp=${u.currentHp}`);
        if (!(u.lane >= 0 && u.lane < lanes && u.depth >= 0 && u.depth < depth)) addV('out-of-bounds', `${u.id} L${u.lane}D${u.depth}`);
        const c = st.getCell(u.lane, u.depth);
        if (!c) addV('unit-no-cell', `${u.id} L${u.lane}D${u.depth}`);
        else if (c.occupantId !== u.id) addV('unit-not-in-cell', `${u.id} L${u.lane}D${u.depth} cellOcc=${c.occupantId}`);
        const maxHp = typeof u.getEffectiveMaxHp === 'function' ? u.getEffectiveMaxHp() : u.maxHp;
        if (bad(u.currentHp) || u.currentHp < 0) addV('hp-invalid', `${u.id} hp=${u.currentHp}`);
        else if (u.currentHp > maxHp + 1e-6) addV('hp-over-max', `${u.id} hp=${u.currentHp} max=${maxHp}`);
    }
    for (const g of [st.playerGeneral, st.enemyGeneral]) {
        if (!g) continue;
        if (bad(g.currentSp) || g.currentSp < 0) addV('sp-invalid', `${g.id} sp=${g.currentSp}`);
        if (bad(g.currentHp) || g.currentHp < 0) addV('general-hp-invalid', `${g.id} hp=${g.currentHp}`);
    }
    if (bad(st.playerFortressHp) || st.playerFortressHp < 0) addV('fortress-invalid', `player=${st.playerFortressHp}`);
    if (bad(st.enemyFortressHp) || st.enemyFortressHp < 0) addV('fortress-invalid', `enemy=${st.enemyFortressHp}`);
    if (!bad(st.playerFortressMaxHp) && st.playerFortressHp > st.playerFortressMaxHp + 1e-6) addV('fortress-over-max', `${st.playerFortressHp}>${st.playerFortressMaxHp}`);
    const turn = services().battle.getSnapshot().turn;
    if (bad(turn) || turn < 0) addV('turn-invalid', `turn=${turn}`);
}

/** RC=1：每格 occupantId 寫入時記下 stack（只保留遊戲原始碼那幾行） */
function instrumentCells(ctrl: any): void {
    for (const c of ctrl.state.cells) {
        let val = c.occupantId;
        Object.defineProperty(c, 'occupantId', {
            configurable: true, enumerable: true,
            get() { return val; },
            set(v: any) {
                if (v !== val) {
                    const frames = (new Error().stack ?? '').split('\n').filter((l) => l.includes('assets/scripts')).slice(0, 3).map((l) => l.trim().replace(/^at /, '').replace(/.*assets\/scripts\//, '')).join(' < ');
                    c.__lastWrite = `${v ?? 'null'} @ ${frames}`;
                }
                val = v;
            },
        });
    }
}

// ---------- 控制台與階段掛勾 ----------
const origErr = console.error.bind(console);
const origWarn = console.warn.bind(console);
console.error = (...a: any[]) => { const m = a.map((x) => (x && x.message) ? x.message : String(x)).join(' ').slice(0, 200); addV('console-error', m); };
console.warn = (...a: any[]) => { const m = a.map((x) => String(x)).join(' ').slice(0, 200); if (/battle|戰|階段|phase/i.test(m)) addV('console-warn', m); };

const origExec = (BattleRuntimeOrchestrator.prototype as any).executeTurnCycle;
(BattleRuntimeOrchestrator.prototype as any).executeTurnCycle = function (context: any, execs: any[]) {
    for (const ex of execs) {
        if (ex.__wrapped) continue;
        ex.__wrapped = true;
        const orig = ex.execute.bind(ex);
        ex.execute = (c: any) => {
            PHASE = String(ex.phaseName);
            let r: any;
            try { r = orig(c); } catch (e: any) { addV('phase-threw', `${e?.message ?? e}`); throw e; }
            if (CUR_CTRL) checkInvariants(CUR_CTRL);
            return r;
        };
    }
    return origExec.call(this, context, execs);
};

// ---------- 名冊與編制 ----------
async function freshGame(seed: number): Promise<void> {
    setFirstYearPreview(true);
    services().initialize();
    const s = services().session as any;
    s.setRosterStore(new InMemoryRosterStore()); s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter())); s.setAutoSave(false);
    s.setGeneralTemplates(read('data/generals')); s.configureFamily(read('data/family-config'));
    await s.applySnapshot(SNAP.snapshot);
    const seeded = (sd: number): (() => number) => { let a = sd >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
    s.setRandomSource(seeded(seed));
}

let STUFF_CARDS: string[] | null = null;
async function compose(session: any, encounter: any): Promise<void> {
    const weights = parsePreBattleWeights(read('data/prebattle-recommend-weights'));
    const generals: any[] = session.getSortieGenerals();
    const cand = (g: any) => ({ id: g.id, str: Math.floor(g.str ?? g.stats?.str ?? 0), int: Math.floor(g.int ?? g.stats?.int ?? 0), lea: Math.floor(g.lea ?? g.stats?.lea ?? 0), pol: Math.floor(g.pol ?? g.stats?.pol ?? 0), bloodlineId: g.bloodlineId });
    const catalog = buildTallyCardCatalog();
    const cards = Array.from(catalog.entries()).map(([cardId, c]: any) => ({ cardId, name: c.unitName, unitType: c.unitType, rarity: c.rarity, tacticId: c.tacticId ?? c.tacticMeta?.tacticId }));
    if (STUFF && !STUFF_CARDS) {
        STUFF_CARDS = cards.filter((c: any) => STUFF_TACTICS.has(c.cardId)).map((c: any) => c.cardId);
        if (process.env.DBG) process.stdout.write(`STUFF_CARDS ${STUFF_CARDS.length}\n`);
    }
    const roster = { commanders: generals.map(cand), strategists: generals.map(cand), deputies: generals.map(cand), tallies: cards.map((c: any) => ({ cardId: c.cardId, unitType: c.unitType, rarity: c.rarity })) };
    const rec = recommendForEncounter(encounter.id, roster as any, [{ id: encounter.id, playerGeneralId: encounter.playerGeneralId }], weights);
    if (!rec.commander) return;
    if (session.leadGeneralId !== rec.commander.id) await session.setLeadGeneral(rec.commander.id);
    const cid = rec.commander.id;
    session.setSortieSupport(rec.strategist && rec.strategist.id !== cid ? rec.strategist.id : null, rec.deputy && rec.deputy.id !== cid ? rec.deputy.id : null, cid);
    if (STUFF && STUFF_CARDS && STUFF_CARDS.length) {
        await session.setDeck(STUFF_CARDS.slice(0, 8), cards.map((c: any) => c.cardId));
    } else if (rec.tallyCards.length) await session.setDeck(rec.tallyCards.map((p: any) => p.cardId), cards.map((c: any) => c.cardId));
}

type Stat = { deploys: number; tally: number; generalOut: boolean; skill: number; tactic: number; support: number };

function act(mode: string, ctrl: any, turn: number, st: Stat, hand: any[], pg: any): void {
    if (mode === 'auto') return;
    const units = [...ctrl.state.units.values()].filter((u: any) => !u.isDead()) as any[];
    const playerGeneralUid = ctrl.playerGeneralUnitId;
    const foes = units.filter((u) => u.faction === Faction.Enemy).sort((a, b) => a.depth - b.depth);
    if (mode === 'slow') {
        for (const l of [...foes.map((f) => f.lane), 2, 1, 3, 0, 4]) { if (ctrl.tryDeployTroop('infantry' as any, l).ok) { st.deploys += 1; break; } }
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
        if (ref) { const r = ctrl.tryDeployTroop(want, f.lane, card.unitName, { tally: ref }); if (r.ok) { ok = true; st.tally += 1; } }
        if (!ok && ctrl.tryDeployTroop(want, f.lane).ok) ok = true;
        if (!ok && ctrl.tryDeployTroop('infantry' as any, f.lane).ok) ok = true;
        if (ok) st.deploys += 1;
    }
    for (let l = 0; l < 5 && !ctrl.getPlayerDeployProgress().reached; l += 1) if (ctrl.tryDeployTroop('infantry' as any, l).ok) st.deploys += 1;
    if (ctrl.state.playerGeneral && ctrl.state.playerGeneral.canUseSkill?.() && ctrl.triggerGeneralSkill()) st.skill += 1;
    if (ctrl.triggerPlayerSeedTactic()) st.tactic += 1;
    for (const role of ['staff', 'logistics']) if (ctrl.activateSupportSkill(role) === 'ok') st.support += 1;
}

type Run = { result: string; turns: number; sig: string; limit: number; capHit: boolean };

async function battle(encounterId: string, mode: string, tactic: string, weather: string, seed: number): Promise<Run | null> {
    const session = services().session as any;
    const encounter: any = await loadEncounter(encounterId);
    if (!encounter) throw new Error('no encounter ' + encounterId);
    if (tactic !== 'native') encounter.battleTactic = tactic;
    if (weather !== 'native') encounter.weather = weather;
    if (STUFF) encounter.enemyGeneralId = STUFF_ENEMY_GENERALS[seed % STUFF_ENEMY_GENERALS.length];
    await compose(session, encounter);
    const leadId = session.resolveLeadGeneralId(encounter.playerGeneralId);
    if (!session.checkSortieDeployable(leadId).eligible) {
        const other = session.getSortieGenerals().find((x: any) => session.checkSortieDeployable(x.id).eligible);
        if (!other) return null;
        await session.setLeadGeneral(other.id);
    }
    session.setStoryStage(encounter);
    const ctrl = new BattleController();
    CUR_CTRL = ctrl;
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
    if (mode === 'auto') ctrl.setDelegateEnabled(true);
    if (RC) instrumentCells(ctrl);
    checkInvariants(ctrl);
    const duel = (): void => { const r = ctrl.offerDuelChoice(); if (r) ctrl.answerDuelChoice(r.id, r.autoReply); };
    const st: Stat = { deploys: 0, tally: 0, generalOut: false, skill: 0, tactic: 0, support: 0 };
    let result = 'ongoing'; let turns = 0;
    const limit = services().battle.getTurnLimit();
    while (result === 'ongoing' && turns < 60) {
        turns++;
        PHASE = 'act';
        act(mode, ctrl, turns, st, hand.cards, pg);
        checkInvariants(ctrl);
        PHASE = 'deputy-autocast';
        ctrl.runDeputyAutoCast();
        checkInvariants(ctrl);
        PHASE = 'resolvePlayerTurn';
        result = ctrl.resolvePlayerTurn();
        checkInvariants(ctrl);
        if (result === 'ongoing') { PHASE = 'duel'; duel(); PHASE = 'resolveEnemyTurn'; result = ctrl.resolveEnemyTurn(); checkInvariants(ctrl); }
        if (!ctrl.state.battleEndAnnounced) { PHASE = 'duel'; duel(); PHASE = 'finalizeEnemyTurn'; result = ctrl.finalizeEnemyTurn(); checkInvariants(ctrl); }
    }
    const capHit = result === 'ongoing';
    if (capHit) addV('no-end-within-cap', `turns=${turns} limit=${limit}`);
    else if (turns > limit + 2) addV('exceeds-turn-limit', `turns=${turns} limit=${limit} result=${result}`);
    const P = ctrl.state.playerGeneral!, E = ctrl.state.enemyGeneral!;
    const occ = ctrl.state.cells.map((c: any) => c.occupantId ?? '-').join(',');
    const sig = [result, turns, P.currentHp, E.currentHp, ctrl.state.playerFortressHp, ctrl.state.enemyFortressHp, ctrl.state.units.size, occ, JSON.stringify(st)].join('|');
    CUR_CTRL = null;
    return { result, turns, sig, limit, capHit };
}

async function main(): Promise<void> {
    services().initialize();
    await services().loadHistoricalPairs(); await services().loadSkills(); await services().loadSeasonModifiers(); await loadBattleSkillMetadata();
    const stages = list(env.STAGES, 'encounter-001');
    const modes = list(env.MODES, 'slow,guided,auto');
    const tactics = list(env.TACTICS, 'native');
    const weathers = list(env.WEATHERS, 'native');
    for (const stage of stages) for (const tactic of tactics) for (const weather of weathers) for (const mode of modes) {
        const key = `${stage}|${tactic}|${weather}|${mode}`;
        let n = 0, won = 0, nSort = 0, detFail = 0, capHits = 0;
        const kindCount: Record<string, number> = {};
        const tallyViol = new Map<string, { kind: string; phase: string; seeds: Set<number>; count: number; ex: string }>();
        for (let k = 0; k < N; k += 1) {
            const seed = SEED0 + k;
            VIOL = [];
            await freshGame(seed);
            const run = await battle(stage, mode, tactic, weather, seed);
            if (!run) { nSort += 1; continue; }
            n += 1; if (run.result === 'player-win') won += 1; if (run.capHit) capHits += 1;
            const first = VIOL;
            if (k < DET) {
                VIOL = [];
                await freshGame(seed);
                const again = await battle(stage, mode, tactic, weather, seed);
                if (!again || again.sig !== run.sig) { detFail += 1; VIOL.push({ kind: 'nondeterministic', phase: 'rerun', detail: `seed=${seed}` }); }
                first.push(...VIOL);
            }
            const seen2 = new Set<string>();
            for (const v of first) {
                kindCount[v.kind] = (kindCount[v.kind] ?? 0) + 1;
                const gk = `${v.kind}|${v.phase}`;
                if (!tallyViol.has(gk)) tallyViol.set(gk, { kind: v.kind, phase: v.phase, seeds: new Set(), count: 0, ex: v.detail });
                const t = tallyViol.get(gk)!;
                t.count += 1; t.seeds.add(seed);
                if (!seen2.has(gk)) { seen2.add(gk); process.stdout.write('V ' + JSON.stringify({ roster: ROSTER_TAG, key, seed, kind: v.kind, phase: v.phase, detail: v.detail }) + '\n'); }
            }
        }
        const pct = (x: number) => (n ? (100 * x / n).toFixed(1) : '0');
        process.stdout.write(`RES ${TAG} ${key} n=${n} nosort=${nSort} win=${pct(won)}% cap=${capHits} det-fail=${detFail} kinds=${JSON.stringify(kindCount)}\n`);
        for (const t of tallyViol.values()) process.stdout.write(`GRP ${TAG} ${key} ${t.kind} @${t.phase} 場=${t.seeds.size}/${n} 次=${t.count} ex=${t.ex}\n`);
    }
}
main().then(() => process.exit(0)).catch((e) => { origErr('FATAL', e); process.exit(1); });
