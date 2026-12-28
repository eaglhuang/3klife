/**
 * 舊地新戰量測（唯讀，不改遊戲原始碼）。
 * 真實名冊快照（ROSTER）、真 GameSession＋BattleController、遊戲一鍵推薦編制（recommendForEncounter）。
 * 關卡 id 用遊戲的 rematchIdFor 產生（含 overrides），六關全破、年份 10 季 1，敵將池排除名冊內武將。
 * 模式：slow（每回合放一隊步兵）、guided（每回合剋制部署＋戰法＋武將出陣）、auto（代打）。
 * 環境變數：T（季數 totalSeasons）ROSTER（快照 json 路徑）SEEDS（逗號，預設 20261227,20270101）
 *          N（每種子場數，預設 100）MODES（預設 slow,guided,auto）
 * 輸出：RES 一行一組（種子×模式）；META 一行（關卡 id、敵將、天氣、兵種）。
 */
import { readFileSync } from 'fs';
import { Faction } from '../../assets/scripts/core/config/Constants';
import { services } from '../../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { setFirstYearPreview } from '../../assets/scripts/core/systems/FirstYearFlow';
import { BattleController } from '../../assets/scripts/battle/controllers/BattleController';
import { buildBattleHandLoadout, buildOrderLoyalty, configureBondMorale, createGeneral, loadBattleSkillMetadata, loadEnemyScale, loadEncounter, playerPowerOfGeneral, resolveBattleSortieInput } from '../../assets/scripts/battle/views/BattleSceneLoader';
import { resolveDefenseTurnLimit, siegeDefenderOf } from '../../assets/scripts/core/systems/DefenseBattle';
import { resolveAiDifficulty } from '../../assets/scripts/core/systems/AiSpCharge';
import { stageThemeVisionRadius } from '../../assets/scripts/battle/shared/StageThemeSalvage';
import { scenePresetIdOf } from '../../assets/scripts/core/systems/SortieDeploy';
import { buildTallyCardCatalog, tallyDeployRefOf } from '../../assets/scripts/core/config/TallyCardCatalog';
import { parsePreBattleWeights, recommendForEncounter } from '../../assets/scripts/core/systems/PreBattleRecommend';
import { DELEGATE_GENERAL_SORTIE_MIN_HP_RATE, pickDelegateSkillTarget, shouldDelegateSortieNow } from '../../assets/scripts/core/systems/DelegateTactics';
import { delegatePickDeploy, delegateQualityOf, sortDelegateCandidates } from '../../assets/scripts/core/systems/DelegateAi';
import { BASIC_COST } from '../../assets/scripts/core/systems/BasicTroopRules';
import { DEPLOY_SUGGESTION_CANDIDATES } from '../../assets/scripts/core/systems/SortieDeploy';
import { rematchIdFor, buildRematchEncounter, type RematchConfig } from '../../assets/scripts/core/systems/StageRematch';

const read = (p: string): any => JSON.parse(readFileSync(`assets/resources/${p}.json`, 'utf8'));
const env = process.env;
const T = Number(env.T ?? 17);
const N = Number(env.N ?? 100);
const SEEDS = (env.SEEDS ?? '20261227,20270101').split(',').map(Number);
const MODES = (env.MODES ?? 'slow,guided,auto').split(',');
const SNAP = JSON.parse(readFileSync(env.ROSTER as string, 'utf8'));
const BASE_STAGES = ['encounter-001', 'encounter-002', 'theme-canyon-wakou', 'theme-flood-fancheng', 'theme-night-ruxu', 'theme-ambush-bowang'];
const COUNTER: Record<string, string> = { pikeman: 'infantry', cavalry: 'pikeman', infantry: 'cavalry', shield: 'infantry', archer: 'cavalry' };
const seeded = (sd: number): (() => number) => { let a = sd >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

const origErr = console.error.bind(console);
let CONSOLE_ERR = 0;
console.error = () => { CONSOLE_ERR += 1; };
console.warn = () => {};

async function freshGame(seed: number): Promise<void> {
    setFirstYearPreview(true);
    services().initialize();
    const s = services().session as any;
    s.setRosterStore(new InMemoryRosterStore()); s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter())); s.setAutoSave(false);
    s.setGeneralTemplates(read('data/generals')); s.configureFamily(read('data/family-config'));
    await s.applySnapshot(SNAP.snapshot);
    s.setRandomSource(seeded(seed));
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

/** 改良腳本（smart）：選路／兵種／出陣同代打（遊戲正式函式），不開委任開關；虎符照簡單腳本帶法；奧義 SP 滿就放。 */
function actSmart(ctrl: any, turn: number, st: { generalOut: boolean }, hand: any[], pg: any): void {
    const units = [...ctrl.state.units.values()].filter((u: any) => !u.isDead()) as any[];
    const foes = units.filter((u) => u.faction === Faction.Enemy);
    const quality = delegateQualityOf(Math.floor(pg.int ?? pg.stats?.int ?? 0));
    const target = pickDelegateSkillTarget(foes.map((u: any) => ({ id: u.id, depth: u.depth, currentHp: u.currentHp })));
    if (ctrl.state.playerGeneral?.canUseSkill?.()) ctrl.triggerGeneralSkill();
    if (target) {
        const primary = ctrl.getPlayerSeedTacticDescriptor();
        let cast = false;
        if (primary && ctrl.getPlayerTacticPointState().enabled) cast = ctrl.triggerPlayerSeedTactic({ targetMode: primary.targetMode, targetUnitUid: target });
        if (!cast) ctrl.tryDelegateFallbackTactic(primary?.tacticId ?? null, target);
    } else ctrl.triggerPlayerSeedTactic();
    for (const role of ['staff', 'logistics']) ctrl.activateSupportSkill(role, target);
    for (let i = 0; i < 8 && !ctrl.getPlayerDeployProgress().reached; i += 1) {
        ctrl.syncSortieWithField();
        const pick = delegatePickDeploy(ctrl.sortie, sortDelegateCandidates(ctrl.sortie, DEPLOY_SUGGESTION_CANDIDATES), quality, { bossTargetVisible: false });
        if (pick.troopType === null) break;
        const lane = ctrl.pickDelegateLane();
        if (lane < 0) break;
        const card = hand.find((c: any) => c.unitType === pick.troopType && c.tacticId);
        const ref = card ? tallyDeployRefOf(card) : null;
        let ok = false;
        if (ref) ok = ctrl.tryDeployTroop(pick.troopType, lane, card.unitName, { tally: ref }).ok;
        if (!ok) ok = ctrl.tryDeployTroop(pick.troopType, lane).ok;
        if (!ok) break;
    }
    if (!st.generalOut && ctrl.canPlayerGeneralDuel()) {
        const cfg = ctrl.basicTroopRules.deployCost ? { ...ctrl.delegateSortieConfig, losingShareRate: BASIC_COST.losingShareRate, clashAttritionRate: BASIC_COST.clashAttritionRate } : ctrl.delegateSortieConfig;
        const go = shouldDelegateSortieNow({ canSortie: true, hp: pg.currentHp, maxHp: pg.maxHp, own: ctrl.sampleTroopHp(Faction.Player), enemy: ctrl.sampleTroopHp(Faction.Enemy) }, cfg);
        if (go) {
            const lane = ctrl.pickDelegateLane();
            if (lane >= 0 && ctrl.startGeneralDuel() === 'ok') {
                if (ctrl.placeGeneralOnBoard(lane, 0)) st.generalOut = true; else ctrl.cancelGeneralDuelPlacement();
            }
        }
    }
}

function act(mode: string, ctrl: any, turn: number, st: { generalOut: boolean }, hand: any[], pg: any): void {
    if (mode === 'auto') return;
    if (mode === 'smart') return actSmart(ctrl, turn, st, hand, pg);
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

async function battle(encounterId: string, mode: string, seed: number): Promise<{ result: string; turns: number } | null> {
    const session = services().session as any;
    const encounter: any = await loadEncounter(encounterId);
    if (!encounter) throw new Error('no encounter ' + encounterId);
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
    ctrl.applyEnemyInitialDeployment(env.ENEMY_DEPLOY ? JSON.parse(env.ENEMY_DEPLOY) : encounter.enemyInitialDeployment);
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
    // 代打帶虎符量測（需先套 docs/patches/delegate-tally-1231a.patch）
    if (mode === 'auto' && process.env.DELEGATE_TALLY === '1') {
        const anyCtrl = ctrl as any;
        anyCtrl.delegateTallyEnabled = true;
        anyCtrl.delegateTallyHand = hand.cards.flatMap((c: any) => { const ref = tallyDeployRefOf(c); return ref && c.unitType ? [{ troopType: c.unitType, ref, name: c.unitName }] : []; });
    }
    const duel = (): void => { const r = ctrl.offerDuelChoice(); if (r) ctrl.answerDuelChoice(r.id, r.autoReply); };
    const st = { generalOut: false };
    let result = 'ongoing'; let turns = 0;
    while (result === 'ongoing' && turns < 60) {
        turns++;
        act(mode, ctrl, turns, st, hand.cards, pg);
        ctrl.runDeputyAutoCast();
        result = ctrl.resolvePlayerTurn();
        if (result === 'ongoing') { duel(); result = ctrl.resolveEnemyTurn(); }
        if (!ctrl.state.battleEndAnnounced) { duel(); result = ctrl.finalizeEnemyTurn(); }
    }
    return { result, turns };
}

async function main(): Promise<void> {
    services().initialize();
    await services().loadHistoricalPairs(); await services().loadSkills(); await services().loadSeasonModifiers(); await loadBattleSkillMetadata();

    // 關卡 id：遊戲 rematchIdFor（六關全破、第 10 年第 1 季、敵將池排除名冊內武將）
    const cfg: RematchConfig = read('data/stage-rematch');
    const encs: any[] = read('data/encounters').encounters;
    const unavailable = new Set<string>(SNAP.snapshot.roster.map((g: any) => g.id));
    const id = env.STAGE ? env.STAGE : rematchIdFor({ config: cfg, year: 10, season: 1, totalSeasons: T, cleared: new Set(BASE_STAGES), unavailable });
    if (!id) throw new Error('rematchIdFor returned null for T=' + T);
    const enc: any = env.STAGE ? encs.find((e: any) => e.id === id) : buildRematchEncounter(id, encs, cfg);
    process.stdout.write(`META T=${T} id=${id} enemy=${enc?.enemyGeneralId} weather=${enc?.weather} troops=${(enc?.enemyInitialDeployment ?? []).map((d: any) => d.type).join('/')} roster=${env.ROSTER?.split('/').pop()}\n`);

    for (const seed0 of SEEDS) for (const mode of MODES) {
        let n = 0, won = 0, nosort = 0, turnSum = 0, errs0 = CONSOLE_ERR;
        for (let k = 0; k < N; k += 1) {
            const seed = seed0 + k;
            await freshGame(seed);
            const run = await battle(id, mode, seed);
            if (!run) { nosort += 1; continue; }
            n += 1; turnSum += run.turns; if (run.result === 'player-win') won += 1;
        }
        const pct = n ? (100 * won / n).toFixed(1) : '0';
        process.stdout.write(`RES T=${T} stage=${id} roster=${env.ROSTER?.split('/').pop()} seed=${seed0} mode=${mode} won=${won} n=${n} nosort=${nosort} win=${pct}% turns=${n ? (turnSum / n).toFixed(1) : '-'} consoleErr=${CONSOLE_ERR - errs0}\n`);
    }
}
main().then(() => process.exit(0)).catch((e) => { origErr('FATAL', e); process.exit(1); });
