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
import { setTroopCommandOverride, setTroopCommandConfigOverride } from '../../assets/scripts/core/config/TroopCommandSwitch';
import { TROOP_COMMAND_CONFIG, type TroopCommandConfig } from '../../assets/scripts/core/systems/TroopCommandBonus';

const read = (p: string): any => JSON.parse(readFileSync(`assets/resources/${p}.json`, 'utf8'));
const env = process.env;
const T = Number(env.T ?? 17);
const N = Number(env.N ?? 100);
const SEEDS = (env.SEEDS ?? '20261227,20270101').split(',').map(Number);
const MODES = (env.MODES ?? 'slow,guided,auto').split(',');
const SNAP = JSON.parse(readFileSync(env.ROSTER as string, 'utf8'));
/** 量具旋鈕（不改遊戲檔）：REL=adv|even|dis 我方兵種相對敵方主力（空=AI 自選）；ADD_GENERALS 入冊武將；DELEGATE_TALLY=1 代打虎符開；PERGAME=1 每局一行 */
const REL = env.REL ?? '';
const ADD = (env.ADD_GENERALS ?? '').split(',').filter(Boolean);
const PERGAME = env.PERGAME === '1';
const TALLY_ON_FLAG = env.DELEGATE_TALLY === '1';
const WINS_OVER: Record<string, string> = { cavalry: 'shield', shield: 'archer', archer: 'infantry', infantry: 'pikeman', pikeman: 'cavalry' };
const relTroop = (enemy: string): string => (REL === 'adv' ? Object.keys(WINS_OVER).find((t) => WINS_OVER[t] === enemy) as string : REL === 'dis' ? WINS_OVER[enemy] : enemy);
const enemyMajority = (ctrl: any): string | null => { const cnt = new Map<string, number>(); for (const u of ctrl.state.units.values()) if (u.faction === Faction.Enemy && !u.isDead()) cnt.set(u.type, (cnt.get(u.type) ?? 0) + 1); let best: string | null = null, bn = 0; for (const [t, n] of cnt) if (n > bn) { best = t; bn = n; } return best; };
const BASE_STAGES = ['encounter-001', 'encounter-002', 'theme-canyon-wakou', 'theme-flood-fancheng', 'theme-night-ruxu', 'theme-ambush-bowang'];
const COUNTER: Record<string, string> = { pikeman: 'infantry', cavalry: 'pikeman', infantry: 'cavalry', shield: 'infantry', archer: 'cavalry' };
const seeded = (sd: number): (() => number) => { let a = sd >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** 統軍量具旋鈕（記憶體覆蓋，不改 json）：TC=on 開；TC_K 係數（套 TC_SRC）；TC_CAP 單項上限；TC_TOTAL 總上限；COEF_JSON 逐項覆蓋 {sources:{id:{coef,cap}},totalCap}
 *  SCN=A 兩方未養成（學府 0.35、官階 0、無裝備無稱號）；SCN=B 玩家養成（學府 S、裝備 EQ_B、稱號 MERIT_B、官階 RANK_B），敵方同 A。NURTURE_OFF=1：B 的玩家裝備稱號歸零（敵我差對照）。 */
const TC_MODE = env.TC ?? 'off';
const TC_SRC = (env.TC_SRC ?? 'academy,equipment,merit,rank,fame,stamina,ultimate').split(',').filter(Boolean);
const TC_K = Number(env.TC_K ?? 0), TC_CAP = Number(env.TC_CAP ?? 0.05), TC_TOTAL = Number(env.TC_TOTAL ?? 0.3);
const SCN = env.SCN ?? 'A';
const EQ_B = Number(env.EQ_B ?? 457), MERIT_B = Number(env.MERIT_B ?? 10), RANK_B = Number(env.RANK_B ?? 5);
function tcConfig(): TroopCommandConfig {
    const base: any = JSON.parse(JSON.stringify(TROOP_COMMAND_CONFIG));
    base.totalCap = TC_TOTAL;
    for (const k of Object.keys(base.sources)) if (TC_SRC.includes(k)) { base.sources[k].coef = TC_K; base.sources[k].cap = TC_CAP; }
    if (env.COEF_JSON) { const o = JSON.parse(env.COEF_JSON); for (const [k, v] of Object.entries(o.sources ?? {})) Object.assign(base.sources[k], v as object); if (o.totalCap !== undefined) base.totalCap = o.totalCap; }
    return base;
}
/** c9（記憶體）：養成加成乘在武將能力上。有效加成＝min(totalCap, Σ min(cap,x) × 能力比)，能力比＝(str＋int＋lea)／C9_BASE。敵我同規則。 */
if (env.C9 === '1') {
    const TB: any = require('../../assets/scripts/core/systems/TroopCommandBonus');
    const TI: any = require('../../assets/scripts/battle/shared/TroopCommandInputs');
    const BASE_AB = Number(env.C9_BASE ?? 204);
    let lastAb = 1;
    const origIn = TI.troopCommandInputOfGeneral;
    TI.troopCommandInputOfGeneral = (g: any) => { lastAb = (Number(g?.str) || 0) + (Number(g?.int) || 0) + (Number(g?.lea) || 0); return origIn(g); };
    const origCalc = TB.calculateTroopCommandMultiplier;
    TB.calculateTroopCommandMultiplier = (input: any, config: any) => {
        const r = origCalc(input, config);
        const cfg = config ?? TB.TROOP_COMMAND_CONFIG;
        const sum = r.sum * (lastAb / BASE_AB);
        const total = Math.min(cfg.totalCap, sum);
        return { ...r, sum, total, totalCapped: sum > cfg.totalCap, multiplier: 1 + total };
    };
}
setTroopCommandOverride(TC_MODE === 'on');
setTroopCommandConfigOverride(tcConfig());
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
    if (ADD.length) { const tpl: any[] = read('data/generals'); const gs = ADD.map((id) => { const t = tpl.find((x: any) => x.id === id); if (!t) throw new Error('no template ' + id); return { ...t, faction: Faction.Player, currentHp: t.hp, currentSp: t.initialSp ?? 0 }; }); await s.addGenerals(gs); }
    const base = seeded(seed);
    // 運氣旋鈕（量具內，不改遊戲）：LUCK_PIN=hit,enemyAI,ctrl,other 或 all 的來源固定回 0.5；LUCK_CLASSIFY=1 只統計各來源次數
    const pins = new Set((env.LUCK_PIN ?? '').split(',').filter(Boolean));
    const cls = (): string => { const st = new Error().stack ?? ''; if (st.includes('BattleCombatResolver')) return 'hit'; if (st.includes('EnemyAI')) return 'enemyAI'; if (st.includes('BattleController')) return 'ctrl'; return 'other'; };
    const counts = (globalThis as any).__RCNT ?? ((globalThis as any).__RCNT = {});
    if (pins.size || env.LUCK_CLASSIFY === '1') s.setRandomSource(() => { const c = cls(); counts[c] = (counts[c] ?? 0) + 1; return pins.has('all') || pins.has(c) ? 0.5 : base(); });
    else s.setRandomSource(base);
}

async function compose(session: any, encounter: any): Promise<void> {
    const weights = parsePreBattleWeights(read('data/prebattle-recommend-weights'));
    const generals: any[] = session.getSortieGenerals();
    const cand = (g: any) => ({ id: g.id, str: Math.floor(g.str ?? g.stats?.str ?? 0), int: Math.floor(g.int ?? g.stats?.int ?? 0), lea: Math.floor(g.lea ?? g.stats?.lea ?? 0), pol: Math.floor(g.pol ?? g.stats?.pol ?? 0), bloodlineId: g.bloodlineId });
    const catalog = buildTallyCardCatalog();
    const cards = Array.from(catalog.entries()).map(([cardId, c]: any) => ({ cardId, name: c.unitName, unitType: c.unitType, rarity: c.rarity, tacticId: c.tacticId ?? c.tacticMeta?.tacticId }));
    if (env.FORCE_LEAD) { const sup = (env.FORCE_SUP ?? '').split(',').filter(Boolean); if (session.leadGeneralId !== env.FORCE_LEAD) await session.setLeadGeneral(env.FORCE_LEAD); session.setSortieSupport(sup[0] ?? null, sup[1] ?? null, env.FORCE_LEAD);
        if (env.TALLY_DECK === '1') { const rosterT = { commanders: generals.map(cand), strategists: generals.map(cand), deputies: generals.map(cand), tallies: cards.map((c: any) => ({ cardId: c.cardId, unitType: c.unitType, rarity: c.rarity })) }; const recT = recommendForEncounter(encounter.id, rosterT as any, [{ id: encounter.id, playerGeneralId: encounter.playerGeneralId }], weights); if (recT.tallyCards.length) await session.setDeck(recT.tallyCards.map((p: any) => p.cardId), cards.map((c: any) => c.cardId)); }
        return; }
    const roster = { commanders: generals.map(cand), strategists: generals.map(cand), deputies: generals.map(cand), tallies: cards.map((c: any) => ({ cardId: c.cardId, unitType: c.unitType, rarity: c.rarity })) };
    const rec = recommendForEncounter(encounter.id, roster as any, [{ id: encounter.id, playerGeneralId: encounter.playerGeneralId }], weights);
    if (!rec.commander) return;
    if (session.leadGeneralId !== rec.commander.id) await session.setLeadGeneral(rec.commander.id);
    const cid = rec.commander.id;
    session.setSortieSupport(rec.strategist && rec.strategist.id !== cid ? rec.strategist.id : null, rec.deputy && rec.deputy.id !== cid ? rec.deputy.id : null, cid);
    if (rec.tallyCards.length && !env.NO_TALLY) await session.setDeck(rec.tallyCards.map((p: any) => p.cardId), cards.map((c: any) => c.cardId));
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

async function battle(encounterId: string, mode: string, seed: number): Promise<any> {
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
    const egId = env.ENEMY_GEN || encounter.enemyGeneralId; // 對調旋鈕：ENEMY_GEN 指定敵將（空=關卡原敵將）
    const powerPg = env.REF_GEN ? await createGeneral(env.REF_GEN, Faction.Player) : pg;
    const scale = await loadEnemyScale(encounter.id, difficulty, session.aiAdaptiveStreak, playerPowerOfGeneral(powerPg), egId);
    const eg = await createGeneral(egId, Faction.Enemy, scale);
    if (TC_MODE === 'on') {
        const hist = { academyStrength: 0.35, equipGain: 0, meritCount: 0 };
        (eg as any).troopInput = { ...hist }; (eg as any).generalRank = 0;
        if (SCN === 'B') { (pg as any).troopInput = { academyGrade: 'S', equipGain: process.env.NURTURE_OFF === '1' ? 0 : EQ_B, meritCount: process.env.NURTURE_OFF === '1' ? 0 : MERIT_B }; (pg as any).generalRank = RANK_B; }
        else { (pg as any).troopInput = { ...hist }; (pg as any).generalRank = 0; }
    }
    ctrl.configureSiegeDefender(siegeDefenderOf(encounter.battleKind));
    ctrl.initBattle(pg, eg, encounter.terrain, encounter.weather, encounter.battleTactic, difficulty, scale?.difficulty.difficultyBonus ?? 0);
    ctrl.applyBasicTroopRules();
    if (env.DBG === '1' && !(globalThis as any).__dbg) { (globalThis as any).__dbg = 1; process.stdout.write(`MULT p=${ctrl.troopCommandMultiplierOf(Faction.Player)} e=${ctrl.troopCommandMultiplierOf(Faction.Enemy)} tcOn=${TC_MODE} scn=${SCN}\n`); process.stdout.write(`TI pg=${JSON.stringify((pg as any).troopInput)} st=${JSON.stringify((ctrl.state.getGeneral(Faction.Player) as any)?.troopInput)} env=${process.env.NURTURE_OFF}\n`); }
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
    if (mode === 'auto' && env.DQ_INT) (ctrl as any).delegateQuality = delegateQualityOf(Number(env.DQ_INT));
    if (mode === 'auto' && TALLY_ON_FLAG) (ctrl as any).delegateTallyEnabled = true;
    const cap = env.TROOP_CAP ? Number(env.TROOP_CAP) : Infinity; let deployed = 0;
    const types: Record<string, number> = {};
    (globalThis as any).__CTRL = ctrl;
    const origTry = ctrl.tryDeployTroop.bind(ctrl);
    ctrl.tryDeployTroop = (...a: any[]) => { if (deployed >= cap) return { ok: false }; let r = origTry(...a);
        // 相剋強制兵種部署不起時，退回 AI 原本選的兵種（只對無虎符的一般部署）
        const g: any = globalThis; if (!r.ok && REL && a.length === 2 && g.__FORCED && a[0] === g.__FORCED && g.__AI && g.__AI !== a[0]) { r = origTry(g.__AI, a[1]); if (r.ok) g.__FB = (g.__FB ?? 0) + 1; }
        if (r.ok) { deployed += 1; types[a[0]] = (types[a[0]] ?? 0) + 1; } return r; };
    // 代打帶虎符量測（需先套 docs/patches/delegate-tally-1231a.patch）
    if (mode === 'auto' && TALLY_ON_FLAG) {
        const anyCtrl = ctrl as any;
        anyCtrl.delegateTallyEnabled = true;
        anyCtrl.delegateTallyHand = hand.cards.flatMap((c: any) => { const ref = tallyDeployRefOf(c); return ref && c.unitType ? [{ troopType: c.unitType, ref, name: c.unitName }] : []; });
    }
    const duel = (): void => { const r = ctrl.offerDuelChoice(); if (r) ctrl.answerDuelChoice(r.id, r.autoReply); };
    const st = { generalOut: false };
    if (env.DEBUG_UNITS === '1') { const pu = [...ctrl.state.units.values()].filter((u: any) => u.faction === Faction.Player).slice(0, 2) as any[]; const pick = (o: any) => JSON.stringify(Object.fromEntries(Object.entries(o).filter(([k, v]) => /atk|def|attack|defense|maxHp|hp|str|int|lea|pol|cha|luk|name/i.test(k) && typeof v !== 'object'))); process.stderr.write(`CHK pg=${pg.name} str=${pg.str} int=${pg.int} lea=${pg.lea} pol=${pg.pol} cha=${pg.cha} luk=${pg.luk} maxHp=${pg.maxHp} eg=${eg.name} egMaxHp=${eg.maxHp} delegateQ=${(ctrl as any).delegateQuality} cap=${cap} limit=${ctrl.getPlayerDeployProgress().limit}\n`); for (const u of pu) process.stderr.write('CHK unit keys ' + Object.keys(u).join(',') + ' | ' + JSON.stringify(Object.fromEntries(Object.entries(u).filter(([k, v]) => typeof v === 'number' || typeof v === 'string').slice(0, 60))) + '\n'); }
    let result = 'ongoing'; let turns = 0;
    while (result === 'ongoing' && turns < 60) {
        turns++;
        act(mode, ctrl, turns, st, hand.cards, pg);
        if (env.DEBUG_UNITS === '1' && turns === 2 && !(globalThis as any).__unitChk) { (globalThis as any).__unitChk = 1; const pu = [...ctrl.state.units.values()].filter((u: any) => u.faction === Faction.Player && !u.isDead()).slice(0, 2) as any[]; for (const u of pu) process.stderr.write('CHK unit ' + JSON.stringify(Object.fromEntries(Object.entries(u).filter(([k, v]) => typeof v === 'number' && /atk|def|attack|defense|power|str|int|lea|pol|cha|luk|hp|speed/i.test(k)))) + '\n'); }
        ctrl.runDeputyAutoCast();
        result = ctrl.resolvePlayerTurn();
        if (result === 'ongoing') { duel(); result = ctrl.resolveEnemyTurn(); }
        if (!ctrl.state.battleEndAnnounced) { duel(); result = ctrl.finalizeEnemyTurn(); }
    }
    let ownHp = 0, enHp = 0;
    for (const u of ctrl.state.units.values() as any) { if (u.isDead()) continue; if (u.faction === Faction.Player && u.id !== ctrl.playerGeneralUnitId) ownHp += 1; else if (u.faction === Faction.Enemy) enHp += 1; }
    return { result, turns, deployed, types, lead: pgId, ownHp, enHp, rcnt: { ...((globalThis as any).__RCNT ?? {}) } };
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

    if (REL) { const DA: any = require('../../assets/scripts/core/systems/DelegateAi'); const origPick = DA.delegatePickDeploy; DA.delegatePickDeploy = (...a: any[]) => { const p = origPick(...a); const ctrl = (globalThis as any).__CTRL; const E = ctrl ? enemyMajority(ctrl) : null; if (!E) return p; const f = relTroop(E); (globalThis as any).__FORCED = f; (globalThis as any).__AI = p.troopType; return { ...p, troopType: f }; }; }
    for (const seed0 of SEEDS) for (const mode of MODES) {
        let n = 0, won = 0, lost = 0, drawn = 0, nosort = 0, turnSum = 0, depSum = 0, errs0 = CONSOLE_ERR; const tAgg: Record<string, number> = {}; let ownSum = 0, enSum = 0;
        for (let k = 0; k < N; k += 1) {
            const seed = seed0 + k;
            await freshGame(seed);
            const run = await battle(id, mode, seed);
            if (!run) { nosort += 1; continue; }
            if (PERGAME) process.stdout.write(`G seed=${seed} res=${run.result} turns=${run.turns} own=${run.ownHp} en=${run.enHp} dep=${run.deployed}\n`);
            if (env.LUCK_CLASSIFY === '1') { process.stdout.write(`RC seed=${seed} ${JSON.stringify(run.rcnt)}\n`); (globalThis as any).__RCNT = {}; }
            n += 1; turnSum += run.turns; depSum += run.deployed; ownSum += run.ownHp; enSum += run.enHp; for (const [k, v] of Object.entries(run.types as Record<string, number>)) tAgg[k] = (tAgg[k] ?? 0) + v; if (run.result === 'player-win') won += 1; else if (run.result === 'enemy-win') lost += 1; else if (run.result === 'draw') drawn += 1;
        }
        const pct = n ? (100 * won / n).toFixed(1) : '0';
        process.stdout.write(`RES T=${T} stage=${id} roster=${env.ROSTER?.split('/').pop()} seed=${seed0} mode=${mode} won=${won} lost=${lost} draw=${drawn} unfinished=${n - won - lost - drawn} n=${n} nosort=${nosort} win=${pct}% turns=${n ? (turnSum / n).toFixed(1) : '-'} consoleErr=${CONSOLE_ERR - errs0} deploy=${n ? (depSum / n).toFixed(2) : '-'} cap=${env.TROOP_CAP ?? 'none'} lead=${env.FORCE_LEAD ?? 'snap'} types=${Object.entries(tAgg).map(([k, v]) => k + ':' + (v / Math.max(1, n)).toFixed(2)).join('/')} aliveOwn=${n ? (ownSum / n).toFixed(2) : '-'} aliveEn=${n ? (enSum / n).toFixed(2) : '-'} rel=${REL || 'ai'} tally=${TALLY_ON_FLAG ? 'on' : (env.NO_TALLY === '1' ? 'off-nodeck' : 'deck')} tag=${env.TAG ?? ''}\n`);
    }
}
main().then(() => process.exit(0)).catch((e) => { origErr('FATAL', e); process.exit(1); });
