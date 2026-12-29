/* eslint-disable */
/**
 * TenYearPlayDriver — 不開畫面、從新存檔一路玩 N 年（由 TenYearPlay.test.ts 以子行程啟動；也可直接跑）。
 * 環境變數：TEN_FY=0|1（firstYearRework）、TEN_YEARS（預設 1）、TEN_OUT（結果 JSON）、TEN_LOG=1（逐步輸出）。
 *
 * 走的真實流程：開局面板、大廳 _onClickAdvanceSeason（含年終守城、季節關卡）、出征入口 _chooseSortieMode、
 * BattleController 整場模擬＋GameSession.recordBattle、AcademyFlowController 入學到結業、各服務的真入口、session.save/load。
 * 不改遊戲狀態來跳過任何關卡。捷徑見 SHORTCUTS。
 */
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

export const SHORTCUTS = [
    '彈窗與畫面殼換成替身：確認框自動按主要鈕、獎勵/劇情卡只記錄、UxPage 自動按第一顆鈕、學府畫面 host 為空殼。',
    '戰鬥由 BattleController 委任代打（雙方 AI），不是真人操作；戰後照 BattleUIBridge 的欄位自己組 recordBattle（含 finishSortie 與勝利獎勵），未帶戰法表現、俘虜擒將、盟軍。',
    '年終守城編制頁的「確認」由腳本代按（直接呼叫 _launchYearEndDefense）。',
    '內政、行會雜差、手藝修習、學府結業、結緣、金幣招募、媒人說親直接呼叫畫面背後的服務方法，沒有經過按鈕；修習固定判成功。',
    '一季每類只做一次、主動出征只打一場（只打新關；子嗣能上陣時每年補一場重打），不代表玩家上限；金幣滿 500 就抽掉、招募券每季抽一張。',
    '任務派遣、季事件、開獎、抓周／及冠、提親、領地升級、任務資料綁定同樣直接呼叫服務；年終典禮、結業演出、俘虜處置、頓悟小卡等彈窗沒有走。',
];

const R = join(__dirname, '../..', 'assets/resources');
const data = (n: string): any => JSON.parse(readFileSync(join(R, `${n}.json`), 'utf8'));
const FY = process.env.TEN_FY === '1';
const YEARS = Number(process.env.TEN_YEARS || 1);
const OUT = process.env.TEN_OUT;
const VERBOSE = process.env.TEN_LOG === '1';
/** 全部功能預覽開關（不含 qa*／*Demo 這類塞假資料的驗收捷徑） */
export const FLAGS = 'aboutYouFirst battlePerf battleResume bondCeremonySeen cityTribute commandRating eventLines falseIntel fameUltimate firstYear gearBind gearDrop gearLook giftHint heirArts idleHints instructorAlbum intelEcho intelForecast keepsake lateWorldEvents meritBadge moraleWarn mount openingStory ownerChangeFx personalSortie powFour prisonerGear restoreOwners rivalGrowth rosterChips sandtableV2 sortieNamePick statMerge treasureCodex troopCommand worldDigest worldSeasonReport worldTableOn yearWrap'.split(' ');
(global as any).location = { search: '?' + FLAGS.map((f) => f + '=1').join('&') + '&battleWeatherShared=1' };
/** 各動作實際發生次數 */
const did: Record<string, number> = {};
const hit = (k: string) => { did[k] = (did[k] ?? 0) + 1; };
const log = (...a: any[]) => { if (VERBOSE) process.stdout.write(a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n'); };

function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// 固定亂數與時鐘（要在任何遊戲模組載入前）
// TEN_SEED：換亂數種子（預設 20261227，行為同舊版）
const rand = seeded(Number(process.env.TEN_SEED || 20261227));
Math.random = rand;
const RealDate = Date;
let tick = RealDate.UTC(2026, 11, 27, 0, 0, 0);
class FakeDate extends RealDate {
    constructor(...a: any[]) { if (a.length) { super(...(a as [any])); } else { super(tick); } }
    static now(): number { return tick += 1; }
}
(global as any).Date = FakeDate;

const flush = (n = 1) => new Promise<void>((r) => setTimeout(r, n));
const errors: string[] = [];
// 沒被接住的例外＝遊戲裡的當掉點：記下動作進度繼續跑
let where = '';
for (const ev of ['uncaughtException', 'unhandledRejection']) process.on(ev as 'uncaughtException', (e: any) => {
    const line = `未接例外[${where}] ${String(e?.message ?? e).slice(0, 160)} @ ${String(e?.stack ?? '').split('\n').slice(1, 4).map((x) => x.trim()).join(' <- ').slice(0, 300)}`;
    errors.push(line); process.stderr.write(line + '\n');
});
process.on('exit', (code) => { if (code) process.stderr.write(`exit ${code} at ${where}\n`); });

export async function playTenYears(): Promise<any> {
    const { services } = require('../../assets/scripts/core/managers/ServiceLoader');
    const { configureFirstYearFlow } = require('../../assets/scripts/core/systems/FirstYearFlow');
    const { parseStageSeasonSchedule, isStageSeasonOpen } = require('../../assets/scripts/core/systems/StageSeasonSchedule');
    const { parseYearEndDefenseConfig } = require('../../assets/scripts/core/systems/YearEndDefense');
    const { isStageUnlocked } = require('../../assets/scripts/core/systems/StageChainProgress');
    const { fixture } = require('../../tests/LobbyOpeningPanels.test');
    const { LifePurse } = require('../../assets/scripts/core/life/work/LifePurse');
    const { LifeWorkDesk } = require('../../assets/scripts/core/life/work/LifeWorkDesk');
    const { seasonKeyOf } = require('../../assets/scripts/core/life/LifeSkillPracticeQuota');
    const { AcademyFlowController } = require('../../assets/scripts/ui/core/AcademyFlowController');
    const { AcademyApiClient } = require('../../assets/scripts/ui/core/AcademyApi');
    const { ADMISSION_TOKEN_ID } = require('../../assets/scripts/shared/item/ItemConfig');
    const { isApiFail } = require('../../assets/scripts/shared/api/ApiProtocol');

    require('../../assets/scripts/core/systems/PreviewUrl').setPreviewUrlSwitches(true);
    require('../../assets/scripts/core/systems/BattleSharedWeather').setBattleWeatherPreview(true);
    require('../../assets/scripts/core/systems/FirstYearFlow').setFirstYearPreview(FY);
    configureFirstYearFlow({ firstYearRework: FY });
    // TEN_MAP=1：只在本測試行程打開大地圖總開關（正式資料檔仍是 false）
    const MAP = process.env.TEN_MAP === '1';
    if (MAP) require('../../assets/resources/data/world-city-start-owner.v1.json').worldTableOn = true;
    const zh = data('i18n/zh-TW');
    const T = (k: string, ...a: string[]) => String(zh[k] ?? k).replace(/\{(\d)\}/g, (_m, i) => a[+i] ?? '');
    const toasts: string[] = []; const modals: any[] = []; const launched: any[] = []; const events: string[] = [];
    console.log = () => {}; console.info = () => {}; console.debug = () => {};
    console.warn = (...a: any[]) => { const s = `${a[0]} ${a[1]?.message ?? ''}`; if (/推進季度|換季|結業|學府|advance/i.test(s)) errors.push('warn ' + s.slice(0, 200)); };
    console.error = (...a: any[]) => { errors.push('error ' + `${a[0]} ${a[1]?.message ?? a[1] ?? ''}`.slice(0, 200)); };

    services().initialize();
    const s = services() as any;
    s.resource.loadJson = async (p: string) => data(p);
    s.localApi.setQuestConfig(require('../../assets/scripts/shared/quest/QuestConfig').normalizeQuestConfig(data('data/quest-config')));
    const realEmit = s.event.emit.bind(s.event);
    s.event.emit = (n: string, d: any) => { if (n === 'SHOW_TOAST') toasts.push(d.message); else realEmit(n, d); };
    Object.defineProperty(s, 'scene', { configurable: true, value: { switchScene: (_n: string, p: any) => launched.push(p) } });

    const pop = require('../../assets/scripts/ui/kit/UiPopup');
    pop.uiConfirm = async (_n: any, o: any) => { events.push('卡:' + o.title?.zhTW); return true; };
    for (const m of ['../../assets/scripts/ui/components/ConfirmModal', '../../assets/scripts/ui/core/ConfirmModal', '../../assets/scripts/ui/kit/UiPopup']) {
        try { const x = require(m); if (x.showConfirmModal) x.showConfirmModal = (_n: any, o: any) => { modals.push(o); }; } catch {}
    }
    const Ux = require('../../assets/scripts/ui/coreux/UxPage');
    Ux.UxPage = class { node = { once: () => {}, destroy: () => {} }; constructor(public parent: any, public name: string, public build: any, public onAction: any) {} show() {} hide() {} render() { events.push('頁:' + this.name); setTimeout(() => this.onAction('act:0'), 1); } };
    const { LobbyScene } = require('../../assets/scripts/ui/scenes/LobbyScene');

    const session = services().session;
    const generals = data('data/generals');
    const familyConfig = data('data/family-config');
    session.setRosterStore(s.rosterStore);
    session.setAutoSave(true);
    session.setGeneralTemplates(generals);
    session.configureFamily(familyConfig);

    // TEN_MAP=1：記每次換季的來攻；TEN_REL=n 是測試注入（每季結算前把所有諸侯交情改成 n，不動 atWar）
    const invasions: any[] = [];
    let mapWarsOnPlayer = 0;
    if (MAP) {
        const REL = process.env.TEN_REL;
        const tickRivals = session._tickRivals.bind(session);
        session._tickRivals = () => {
            if (REL !== undefined && REL !== '') session._rivals = { ...session.rivals, nations: session.rivals.nations.map((n: any) => ({ ...n, relation: Number(REL) })) };
            const { currentYear: y, currentSeason: q } = session.gameTime;
            const before = session.rivals.nations.map((n: any) => ({ id: n.id, relation: n.relation, atWar: n.atWar }));
            const notices = session._rivalNotices.length;
            const battles = tickRivals();
            // autoResolveBattle 打完會把該勢力記成交戰，逐一比對來攻名單用事件
            for (const e of lastAttacks.splice(0)) invasions.push({ y, s: q, kind: 'attack', ...before.find((n: any) => n.id === e.nationId) });
            for (const t of session._rivalNotices.slice(notices)) if (/入侵邊境/.test(t)) invasions.push({ y, s: q, kind: 'raid', id: 'raider', text: t });
            mapWarsOnPlayer += session.peekLordWorldEvents().filter((e: any) => e.kind === 'warDeclared' && e.targetLordId === 'player').length;
            return battles;
        };
    }
    const lastAttacks: any[] = [];
    if (MAP) {
        const emit = session._emit.bind(session);
        session._emit = (n: string, d: any) => { if (d?.events?.[0]?.playerWon !== undefined) lastAttacks.push(...d.events); return emit(n, d); };
    }

    // ── 開新檔：開場面板流程 ──
    const f = fixture(true, true, session);
    session.setRandomSource(seeded(Number(process.env.TEN_SEED || 7)));
    await f.panels.mountOnboarding(); await f.panels.mountDestiny();
    f.panels.openDestiny(); await flush(5); await flush(5);
    try { f.click('DestinyOpeningHost', 'btnDestinyConfirm'); } catch {}
    await flush(5); f.panels.flushPendingBeauty();
    f.panels.refreshOnboarding();
    try { if (f.hosts.get('OnboardingTutorialHost')?.node.active) f.click('OnboardingTutorialHost', 'btnNextTutorial'); } catch {}
    await flush(5);
    log('開局', session.roster.map((g: any) => `${g.id}:${g.age}`).join(' '), 'rework', session.isReworkSave());

    const enc = data('data/encounters').encounters;
    const campaign = enc.filter((e: any) => !e.extreme && e.battleKind !== 'defense');
    const schedule = parseStageSeasonSchedule(data('data/stage-season-schedule'));
    const storyQueue: any[] = [];
    const scene: any = new LobbyScene();
    scene._lobbyEncounters = campaign;
    scene._defenseEncounters = enc.filter((e: any) => e.battleKind === 'defense');
    scene._yearEndDefense = parseYearEndDefenseConfig(data('data/year-end-defense'));
    scene._stageSeasonSchedule = schedule;
    scene._generals = generals;
    Object.defineProperty(scene, 'node', { value: { isValid: true, getChildByName: () => null, getComponent: () => null, scene: null }, configurable: true });
    Object.defineProperty(scene, 'isValid', { value: true, configurable: true });
    Object.assign(scene, {
        _ensureWeatherSeasonTable: async () => undefined, _askScoutBeforeSortie: async () => true, _resolveEncounterWeather: () => 'SUNNY',
        _resolveSceneGambit: async () => undefined, _loadoutGate: { needsLoadout: () => false, reset: () => {} }, _sortieHint: null,
        _openFirstBattleLoadout: async () => { if (scene._yearEndPrep) await scene._launchYearEndDefense(scene._yearEndPrep); },
        _eventModals: { amiTenLetters: () => events.push('阿米十封名帖'), reward: async () => {}, story: (c: any) => { for (const x of c ?? []) { events.push('劇情:' + x.id); storyQueue.push(x); } }, isIdle: () => true, whenIdle: async () => {}, seasonCard: () => {} },
        _showToast: (m: string) => toasts.push(m),
        scheduleOnce: (fn: () => void) => { setTimeout(fn, 0); }, unschedule: () => {},
    });

    // ── 戰鬥 ──
    let battleSeed = 1000 + Number(process.env.TEN_SEED || 0) * 1000;
    const fight = async (p: any): Promise<any> => {
        const L = require('../../assets/scripts/battle/views/BattleSceneLoader');
        const { BattleController } = require('../../assets/scripts/battle/controllers/BattleController');
        const { Faction } = require('../../assets/scripts/core/config/Constants');
        const { resolveAiDifficulty } = require('../../assets/scripts/core/systems/AiSpCharge');
        const { firstYearStageProtection } = require('../../assets/scripts/core/systems/FirstYearFlow');
        const V = require('../../assets/scripts/core/systems/VictoryRewardGrant');
        const seed = battleSeed++;
        session.setRandomSource(seeded(seed));
        const encounter = await L.loadEncounter(p.encounterId);
        session.setStoryStage(encounter);
        const tutorial = session.clearedStageIds.length === 0;
        const ctrl = new BattleController();
        await services().loadHistoricalPairs();
        ctrl.historicalPairs = services().historicalPairTable();
        ctrl.dynamicRelations = session.dynamicRelations.snapshot();
        await ctrl.loadData();
        await Promise.all([services().loadSkills(), services().loadSeasonModifiers(), L.loadBattleSkillMetadata()]);
        const difficulty = resolveAiDifficulty(undefined, encounter.difficulty);
        const pg = await L.createGeneral(session.resolveLeadGeneralId(p.playerGeneralId ?? encounter.playerGeneralId), Faction.Player);
        const enemyId = p.enemyGeneralId ?? encounter.enemyGeneralId;
        const enemyScale = await L.loadEnemyScale(encounter.id, difficulty, session.aiAdaptiveStreak, L.playerPowerOfGeneral(pg), enemyId);
        const eg = await L.createGeneral(enemyId, Faction.Enemy, enemyScale);
        const { siegeDefenderOf, resolveDefenseTurnLimit } = require('../../assets/scripts/core/systems/DefenseBattle');
        ctrl.configureSiegeDefender(siegeDefenderOf(encounter.battleKind));
        ctrl.configureSiegeMorale(p.defenderSiegeTurns);
        ctrl.initBattle(pg, eg, encounter.terrain, encounter.weather, encounter.battleTactic, difficulty, enemyScale?.difficulty.difficultyBonus ?? 0);
        ctrl.applyBasicTroopRules();
        ctrl.tutorialBattle = tutorial;
        ctrl.configureStageProtection(session.stageProtectionFor(encounter));
        if (enemyScale) ctrl.configureAiDifficulty(enemyScale.difficulty);
        ctrl.applyEnemyInitialDeployment(encounter.enemyInitialDeployment);
        const limit = resolveDefenseTurnLimit(encounter, ctrl.defenseBattle);
        ctrl.configureEncounterTurnLimit(limit.turnLimit, limit.timeUpRule);
        ctrl.applyDefenseFortress();
        if (encounter.weatherSchedule) ctrl.setWeatherSchedule(encounter.weatherSchedule);
        const sortieIn = L.resolveBattleSortieInput(pg, 'lobby', encounter);
        ctrl.configureSortie(sortieIn.input, { preview: sortieIn.preview });
        ctrl.configureOrderLoyalty(L.buildOrderLoyalty(pg));
        ctrl.sortieLineupIds = [pg.id];
        L.configureBondMorale(ctrl, encounter.battleKind, pg.id);
        const support = session.getSortieSupportSummary(pg.id);
        const slots = (g: any) => g?.tacticSlots;
        const who = (g: any) => (g ? { id: g.id, name: g.name } : null);
        const cooldown = data('data/battle-support-row').defaultActiveCooldownTurns;
        ctrl.configureSupportActiveSkills({ strategist: slots(pg), staff: slots(support.strategist), logistics: slots(support.deputy) }, cooldown,
            { strategist: who(pg), staff: who(support.strategist), logistics: who(support.deputy) });
        ctrl.configureDeputyAutoCast({ staff: support.strategist, logistics: support.deputy });
        ctrl.runDeputyAutoCast();
        ctrl.setDelegateEnabled(true);
        const duel = () => { const q = ctrl.offerDuelChoice(); if (q) ctrl.answerDuelChoice(q.id, q.autoReply); };
        let result = 'ongoing'; let turns = 0;
        const quit = rand() < 0.15;
        while (result === 'ongoing' && turns < (quit ? 1 : 60)) {
            turns++;
            result = ctrl.resolvePlayerTurn();
            if (result === 'ongoing') { duel(); result = ctrl.resolveEnemyTurn(); }
            if (!ctrl.state.battleEndAnnounced) { duel(); result = ctrl.finalizeEnemyTurn(); }
        }
        if (result === 'ongoing') result = ctrl.retreatBattle();
        const sortie = ctrl.finishSortie(session.military.cityTroops, session.military.recruitRegen) ?? null;
        const pgUnit = ctrl.state.playerGeneral;
        let victoryGrant: any = null;
        if (result === 'player-win') {
            try {
                const build = require('../../assets/scripts/core/systems/BattleVictoryFacts').buildVictoryBattleResult;
                const compute = require('../../assets/scripts/core/systems/BattleVictoryRewards').computeVictoryRewards;
                {
                    const rw = compute(build({ outcome: 'win', commanderId: pg.id, commanderAlive: !pgUnit?.isDead(), turn: turns, turnLimit: 60, enemyCommandersSlain: 0, lostTroopsRate: V.lostTroopsRateOf(sortie), bossOrInvasionWin: false, cityCaptured: false }), data('data/battle-victory-result'), { seed });
                    victoryGrant = V.victoryGrantOf(V.payableRewards(rw, { teaching: false, commanderInRoster: true }));
                }
            } catch (e: any) { errors.push('victoryReward ' + String(e.message).slice(0, 120)); }
        }
        const defense = ctrl.state.siegeDefender === Faction.Player
            ? { moraleOnVictory: ctrl.defenseBattle.moraleOnVictory, playerGeneralsDown: pgUnit?.isDead() ?? false, defeatMoraleDelta: ctrl.defenseBattle.defeatMoraleDelta, routPopulationLossRatio: ctrl.defenseBattle.routPopulationLossRatio }
            : null;
        const dv = ctrl.getDeputyVitalityAfterBattle?.() ?? {};
        await session.recordBattle([pg.id], result, {
            stageId: encounter.id, battleClaimId: 'ten-' + seed, sortie, victoryGrant, defense,
            vitalityAfterBattle: { ...dv, ...(pgUnit?.vitality !== undefined ? { [pg.id]: pgUnit.vitality } : {}) },
            hpRatioAfterBattle: pgUnit?.maxHp > 0 ? { [pg.id]: pgUnit.currentHp / pgUnit.maxHp } : undefined,
            stageSalvage: ctrl.state.stageSalvage, encounterEnemyGeneralId: eg.id,
        } as any);
        session.setRandomSource(rand);
        log('  戰', encounter.id, pg.id, result, turns);
        return { id: encounter.id, lead: pg.id, result, turns };
    };
    const waitLaunch = async () => { for (let i = 0; i < 100 && !launched.length; i++) await flush(); return launched.shift(); };

    // ── 學府 ──
    const makeAcademy = async (notes: string[]) => {
        let graduated: any = null;
        const deps: any = {
            mountEnrollHost: async () => ({ node: { active: true } }), mountSessionHost: async () => ({ node: { active: true } }),
            apply: () => undefined, bringToFront: () => undefined, lookup: () => (k: string) => T(k), toast: (m: string) => notes.push(m),
            roster: () => session.roster, nurtureBlockReasons: (id: string) => services().nurture.checkStart(id).reasons,
            loadMentorCards: async () => [], lockedMentorIds: () => [], tokensLeft: () => session.itemCount(ADMISSION_TOKEN_ID),
            consumeToken: async () => !isApiFail(await services().api.cmd('item.consume', { itemId: ADMISSION_TOKEN_ID, qty: 1, sink: 'ENROLL' } as any)),
            refundToken: async () => undefined, clanUuid: () => session.clanUuid, clanPrestigeTier: () => session.clanPrestigeTier,
            admissionTurn: () => session.gameTime.totalSeasonsElapsed, api: new AcademyApiClient(services().api), isActive: () => session.isAcademyActive,
            firstAdmission: () => true, isGovernor: (childId: string) => session.governanceAssignments.some((a: any) => a.generalUid === childId),
            renderSession: () => undefined, mountEventHost: async () => ({ node: { active: true } }), mountInterruptHost: async () => ({ node: { active: true } }),
            onGraduated: (snap: any) => { graduated = snap; },
        };
        const ctrl: any = new AcademyFlowController(deps);
        await ctrl.mount();
        return { ctrl, snap: () => graduated };
    };
    const academyCandidates = (ctrl: any) => ctrl.enrollChildren().filter((c: any) => {
        const g: any = session.roster.find((x: any) => x.id === c.id);
        return g && !g.graduationRating && !g.academyGradSettled && (g.age ?? 0) >= 15 && (g.age ?? 0) < 25;
    });
    const playAcademy = async (rec: any): Promise<void> => {
        const notes: string[] = [];
        const { ctrl, snap } = await makeAcademy(notes);
        const list = academyCandidates(ctrl).sort((a: any, b: any) => Number(b.id === 'child_first_year_entrusted') - Number(a.id === 'child_first_year_entrusted') || Number(isNextGen(b.id)) - Number(isNextGen(a.id)));
        if (!list.length) return;
        await ctrl.openEnroll();
        for (let i = 0; i < ctrl.enrollChildren().length && ctrl._currentChild()?.id !== list[0].id; i++) await ctrl.selectChild(1);
        const model = ctrl._enrollModel();
        if (!model.canEnroll) { rec.blocked.push('入學不可：' + model.notice); return; }
        const child = ctrl._currentChild().id;
        if (!await ctrl.enroll()) { rec.blocked.push('入學失敗：' + ctrl._notice); return; }
        rec.done.push('入學:' + child);
        let steps = 0; let idleFail = 0;
        for (; steps < 600 && !snap() && ctrl.mode !== 'graduated'; steps++) {
            if (ctrl.mode === 'settling') { await ctrl.confirm(); continue; }
            if (ctrl.mode === 'interrupt') { const before = JSON.stringify(session.academyRecord?.committed?.pendingInterrupt); await ctrl.resolveInterrupt(); if (ctrl.mode === 'interrupt' && JSON.stringify(session.academyRecord?.committed?.pendingInterrupt) === before && ++idleFail > 5) break; continue; }
            const p = (session.academyRecord?.committed?.gimmickStatePayload ?? {}) as any;
            const turn = session.academyRecord?.committed?.currentTurn;
            let ok = true;
            if (p.eventPending) ok = await ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'EVENT:A' });
            else if (p.debatePending) { const h = (p.handCards ?? []).length; ok = await ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: h === 0 ? 'SKIP' : `DEBATE:${Array.from({ length: Math.min(3, h) }, (_, k) => k).join(',')}` }); }
            else {
                if (p.pendingCard) await ctrl.act({ actionType: 'GIMMICK_INTERACT', selectedOptionId: 'DECLINE' });
                ok = await ctrl.act({ actionType: 'TRAIN', targetStat: ['str', 'int', 'lea', 'pol', 'cha'][(turn ?? 0) % 5] });
                if (!ok) ok = await ctrl.act({ actionType: 'REST' });
            }
            if (ok) idleFail = 0; else if (++idleFail > 5) break;
        }
        if (!snap() && ctrl.mode === 'graduated') { if (ctrl._prayer) await ctrl.dismissPrayer(); await ctrl.confirm(); if (!snap()) ctrl.settlePendingGraduation(); await flush(20); }
        const g = snap();
        if (g) {
            const before = session.gameTime.totalSeasonsElapsed;
            const res = await session.graduateFromAcademy(g.childId, g);
            rec.done.push(`結業:${child}${res?.grade ? '(' + res.grade + ')' : ''}`);
            if (session.gameTime.totalSeasonsElapsed !== before) rec.events.push('結業推進 1 季');
        } else rec.stuckAcademy = `學府走不完：步數${steps} mode=${ctrl.mode} turn=${session.academyRecord?.committed?.currentTurn} notice=${ctrl._notice}`;
    };

    // ── 其他行動 ──
    const desk = () => new LifeWorkDesk({ purse: new LifePurse({ read: () => session.economySlice, commit: (n: any) => session.commitEconomySlice(n) }), rng: rand, isBusy: () => false, quota: () => session.lifeWorkQuota, commit: (g: any, k: any, e: any, q: any) => session.commitLifeWork(g, k, e, q), errand: { silver: () => require('../../assets/scripts/core/life/work/GuildErrand').guildErrandSilver(session.isCivilianYear(), session.gameTime.currentSeason), pay: (n: number) => { s.wallet.credit('silver', n); return true; } } } as any);
    const silver = (): number => { const w = s.wallet; for (const k of ['balance', 'getBalance', 'balanceOf']) if (typeof w[k] === 'function') return Number(w[k]('silver')); return NaN; };
    const res = () => {
        const w = scene._localGachaService.getWalletSnapshot();
        const lead: any = session.roster.find((g: any) => g.id === session.leadGeneralId);
        return { silver: silver(), gold: w.gold, gems: w.gems, tickets: w.tickets, food: session.military.food, troops: session.military.cityTroops, morale: session.cityMorale, fame: session.fame, tokens: session.itemCount(ADMISSION_TOKEN_ID), leadVit: lead?.vitality ?? null };
    };
    const adults = () => session.roster.filter((g: any) => (g.age ?? 0) >= 20 && g.status !== 'Dead');
    const breedPairs = (): [any, any][] => {
        const out: [any, any][] = [];
        const list = adults();
        for (const m of list.filter((g: any) => g.gender === '男')) for (const w of list.filter((g: any) => g.gender === '女')) {
            try { if (services().breeding.checkEligibility(m.id, w.id).ok) { out.push([m, w]); if (out.length >= 5) return out; } } catch {}
        }
        return out;
    };
    const stageOpen = () => {
        const cleared = new Set(session.clearedStageIds);
        const { firstYearCurrentStages } = require('../../assets/scripts/core/systems/FirstYearFlow');
        const stages = firstYearCurrentStages(scene._encounters, session.isReworkSave(), session.gameTime.currentYear, session.gameTime.currentSeason, cleared);
        return stages.find((e: any) => !cleared.has(e.id) && isStageUnlocked(e.id, stages, cleared) && isStageSeasonOpen(schedule, e.id, session.gameTime.currentSeason));
    };

    const born: string[] = [];
    let enrolledYear = 0;
    const isNextGen = (id: string) => born.includes(id) || id === 'child_starter_seedling' || id === 'child_first_year_entrusted';
    const heirBattles: any[] = [];
    const seasons: any[] = [];
    const saveChecks: any[] = [];
    let stuck: string | null = null;
    const startIds = new Set(session.roster.map((g: any) => g.id));
    await services().prepareBreeding?.();

    // 劇情卡一張張看完：呼叫大廳事件窗自己的 _recordStorySeen（story.trigger → 託付入冊 → 存檔）
    const { LobbyEventModals } = require('../../assets/scripts/ui/scenes/lobby/LobbyEventModals');
    const seer: any = Object.create(LobbyEventModals.prototype);
    seer._ctx = { toast: (m: string) => toasts.push(m) };
    const seeStories = async () => {
        scene._eventModals.story(session.pendingSeasonStories());
        while (storyQueue.length) await seer._recordStorySeen(storyQueue.shift());
        await flush();
    };
    const heirLog: string[] = [];
    const heir = () => session.roster.find((g: any) => g.id === 'child_first_year_entrusted') as any;

    const playSeason = async () => {
        const { currentYear: Y, currentSeason: S } = session.gameTime;
        where = `Y${Y}S${S}`;
        const rec: any = { y: Y, s: S, start: res(), can: [], done: [], blocked: [], events: [], battles: [] };
        seasons.push(rec);
        events.length = 0; toasts.length = 0; modals.length = 0;
        session.syncYear1Goals?.();
        const can = (name: string) => rec.can.push(name);

        // 大街認識少年（改造流程第一年春）
        if (FY && Y === 1 && S === 1) {
            const P = require('../../assets/scripts/ui/coreux/FirstYearMeetPage');
            const before = events.length;
            for (let i = 0; i < 2; i++) { try { await P.playStreetYouthMeet({ isValid: true, getChildByName: () => null, getComponent: () => null }); } catch (e: any) { errors.push('meet ' + e.message); } await flush(); }
            if (events.length > before) { can('大街相遇'); rec.done.push('大街相遇'); }
        }
        // 內政
        {
            const m = session.military;
            const order = m.food < 1500 ? ['farming', 'arms', 'commerce'] : m.cityTroops < m.cityTroopsCap ? ['arms', 'commerce', 'farming'] : ['commerce', 'farming', 'arms'];
            let ok = false; let why = '';
            for (const task of order) {
                const r: any = await session.chooseDomesticTask(task, (n: number) => scene._localGachaService.grantCurrency('gold', n));
                if (r.ok) { ok = true; rec.done.push('內政:' + task); break; }
                why = r.reason;
            }
            if (ok) can('內政'); else rec.blocked.push('內政:' + why);
        }
        // 行會雜差
        {
            const lead = session.leadGeneralId ?? session.roster[0]?.id;
            try {
                const r: any = desk().work({ venueId: 'mkt_guild', worker: { generalId: lead, personality: 'Loyal', levelOf: () => 0 }, seasonKey: seasonKeyOf(Y, S) });
                if (r?.ok) { can('行會雜差'); rec.done.push('行會雜差'); } else rec.blocked.push('雜差:' + r?.reason);
            } catch (e: any) { errors.push('errand ' + e.message); }
        }
        // 手藝修習
        {
            const who = session.roster.find((g: any) => g.id === session.leadGeneralId) ?? session.roster[0];
            try {
                const r: any = session.applyLifeSkillPractice(who.id, 'smithing', { game: 'smithing', outcome: 'success', bonusRatio: 1, exp: 3 });
                if (r.ok) { can('手藝修習'); rec.done.push('手藝修習'); } else rec.blocked.push('修習:' + r.reason);
            } catch (e: any) { errors.push('practice ' + e.message); }
        }
        // 金幣招募
        if (scene._localGachaService.getCurrencyAmount('gold') >= 500) {
            can('金幣招募');
            try { const r = await scene._localGachaService.performGoldSummon(1, generals); rec.done.push('招募:' + r.map((x: any) => x.name ?? x.generalId).join(',')); await session.save(); }
            catch (e: any) { rec.blocked.push('招募:' + String(e.message).slice(0, 80)); }
        }
        if (scene._localGachaService.getCurrencyAmount('tickets') >= 1) {
            can('招募券抽卡');
            try { await scene._localGachaService.performTicketSummon(1, generals); rec.done.push('券抽'); await session.save(); }
            catch (e: any) { rec.blocked.push('券抽:' + String(e.message).slice(0, 80)); }
        }
        if (session.pendingSeasonEvent) {
            const id = (session.pendingSeasonEvent as any).eventId;
            const wallet = { gold: () => scene._localGachaService.getCurrencyAmount('gold'), spendGold: (n: number) => scene._localGachaService.spendCurrency('gold', n) };
            let r: any = await session.resolveSeasonEvent(0, wallet);
            if (!r.ok) r = await session.resolveSeasonEvent(1, wallet);
            if (r.ok) { can('季事件抉擇'); rec.done.push('季事件:' + id); } else rec.blocked.push(`季事件:${id}:${r.reason}`);
        }
        // 媒人說親（每年最多做一次）
        {
            const offer = session.matchmakerOffer();
            const men = adults().filter((g: any) => g.gender === '男').length;
            const women = adults().filter((g: any) => g.gender === '女').length;
            if (offer.open && offer.remaining > 0 && offer.candidates.length) {
                can('媒人說親');
                if (S === 1 && (men === 0 || women < 2)) { const r: any = session.enrollMatchmakerSpouse(0); if (r.ok) rec.done.push('媒人說親'); else rec.blocked.push('媒人:' + r.reason); }
            }
        }
        // 結緣
        {
            const pairs = breedPairs();
            if (pairs.length) {
                can('結緣');
                if (born.length < 4) {
                    const [m, w] = pairs[0];
                    const r: any = services().breeding.breed(m.id, w.id);
                    if (r.outcome !== 'blocked') {
                        await session.spendLifespan?.(m.id, 'breeding'); await session.spendLifespan?.(w.id, 'breeding');
                        rec.done.push(`結緣:${m.name}+${w.name}:${r.outcome}`);
                        if (r.child) born.push(r.child.id ?? r.child.UID);
                        await session.save();
                    } else rec.blocked.push('結緣:' + r.reasons.join(','));
                }
            }
        }
        // 子嗣 5 歲開獎後的宿命抉擇、抓周與及冠（培育畫面背後的服務）
        for (const c of services().unveiling.getPendingFate()) {
            try { services().unveiling.choose(c.id, 'accept'); can('子嗣開獎抉擇'); rec.done.push('開獎:' + c.name); await session.save(); }
            catch (e: any) { rec.blocked.push('開獎:' + String(e.message).slice(0, 80)); }
        }
        for (let i = 0; i < 4 && session.pendingLineageMilestone; i++) {
            const m: any = session.pendingLineageMilestone;
            can('抓周／及冠');
            if (m.kind === 'coming-of-age') { await session.dismissComingOfAge(); rec.done.push('及冠'); }
            else { const r: any = await session.chooseGrasp(require('../../assets/scripts/core/systems/LineageMilestones').GRASP_ITEMS[0].id); rec.done.push('抓周:' + (r.ok ? m.generalName : r.reason)); if (!r.ok) break; }
        }
        // 學府（春季送一位）
        {
            const probe = await makeAcademy([]);
            const list = academyCandidates(probe.ctrl);
            if (list.length && !session.isAcademyActive && session.itemCount(ADMISSION_TOKEN_ID) > 0 && !(FY && Y === 1)) {
                can('送學府');
                if (enrolledYear !== Y) { enrolledYear = Y; await playAcademy(rec); }
            }
        }
        // 任務牆派遣（委任；一季只派一張）
        try {
            const service: any = await services().bindMissionData({
                gold: () => scene._localGachaService.getCurrencyAmount('gold'),
                spend: (n: number) => scene._localGachaService.spendCurrency('gold', n),
                grant: (n: number) => { scene._localGachaService.grantCurrency('gold', n); },
            });
            const board = service?.getBoard();
            const ids: string[] = [];
            const walk = (o: any) => { if (!o || typeof o !== 'object') return; if (typeof o.id === 'string' && o.status === 'OPEN') ids.push(o.id); for (const v of Object.values(o)) walk(v); };
            if (board?.ok) walk(board.value);
            let why = board?.ok ? 'no-card' : board?.text;
            for (const missionId of Array.from(new Set(ids))) {
                const r: any = await service.dispatch({ requestId: session.nextMissionRequestId('dispatch'), missionId, generalIds: 'delegate' });
                if (r.ok) { can('任務派遣'); rec.done.push('任務:' + missionId); why = ''; break; }
                why = r.text ?? r.reason;
            }
            if (why) rec.blocked.push('任務:' + why);
        } catch (e: any) { errors.push('mission ' + String(e.message).slice(0, 120)); }
        // 領地升級
        {
            const r: any = session.orderTerritoryUpgrade((n: number) => scene._localGachaService.spendCurrency('gold', n));
            if (r.ok) { can('領地升級'); rec.done.push('領地升級' + r.targetLevel); await session.save(); }
        }
        // 出征（子嗣能上陣時，走「選主將」服務讓他帶隊）
        {
            const heir = session.getSortieGenerals().find((g: any) => isNextGen(g.id));
            if (heir && session.leadGeneralId !== heir.id && await session.setLeadGeneral(heir.id)) rec.done.push('主將改子嗣:' + heir.name);
        }
        const next = stageOpen();
        if (session.getSortieGenerals().length > 0) {
            can(next ? '出征新關' : '重打舊關');
        }
        const inSchool = session.isAcademyActive;
        // 有新關就打新關；沒有新關時，子嗣能上陣且今年還沒上過就重打一場（驗「下一代上戰場」）
        const heirDue = isNextGen(session.leadGeneralId ?? '') && !heirBattles.some((h) => h.y === Y);
        if ((next || heirDue) && !inSchool) {
            scene._loadoutGate = { needsLoadout: () => false, reset: () => {} };
            launched.length = 0;
            scene._chooseSortieMode();
            const p = await waitLaunch();
            await seeStories();
            if (p) { const b = await fight(p); rec.battles.push(b); rec.done.push(`出征:${b.id}:${b.result === 'player-win' ? '勝' : '敗'}`); if (isNextGen(b.lead)) heirBattles.push({ y: Y, s: S, ...b }); scene._offerAmiTenLetters?.(); await seeStories(); }
            else rec.blocked.push('出征未開打：' + toasts.slice(-1)[0]);
        }
        if (session.pendingAmiLetters?.()?.length) { await session.finishAmiLetters(); rec.done.push('拆阿米名帖'); }
        if (session.marriageProposal) { can('回覆提親'); const r = await session.respondMarriageProposal(true, (n: number) => scene._localGachaService.grantCurrency('gold', n)); if (r.ok) rec.done.push('接受提親'); }
        if (session.getDeployableGenerals().length > 0 && S === 4 && session.yearEndDefenseYear < Y) can('年終守城');

        await seeStories();
        // 託付的孩子：每季記年齡、能不能送學府、能不能編隊出戰
        const h = heir();
        if (h) {
            const { ctrl } = await makeAcademy([]);
            const check = session.checkDeployable(h.id);
            rec.heir = { why: check.reasons, vit: h.vitality ?? null, age: h.age, grad: !!(h.graduationRating || h.academyGradSettled), inEnrollList: ctrl.enrollChildren().some((c: any) => c.id === h.id), deployable: session.getDeployableGenerals().some((g: any) => g.id === h.id), lead: session.leadGeneralId === h.id };
            heirLog.push(`Y${Y}S${S} ${h.name} age=${rec.heir.age} 名單=${rec.heir.inEnrollList} 可出戰=${rec.heir.deployable} 結業=${rec.heir.grad} 領隊=${rec.heir.lead}`);
        }
        await randomActions();
        if (S === 4 && session.isYearEndDefenseDue() && rand() < 0.2) await act('年終守城不應戰', () => !!session.forfeitUndefendedYearEnd());
        invariants(`Y${Y}S${S}`);
        // ── 換季（真入口；守城／季節關卡在裡面處理） ──
        const before = session.gameTime.totalSeasonsElapsed;
        let lastWhy = '';
        for (let attempt = 0; attempt < 6 && session.gameTime.totalSeasonsElapsed === before; attempt++) {
            launched.length = 0; modals.length = 0;
            scene._seasonFlowPending = false; scene._autoPopups = null;
            await scene._onClickAdvanceSeason();
            await flush();
            if (session.gameTime.totalSeasonsElapsed !== before) break;
            const m = modals.shift();
            if (m) { rec.events.push('確認框:' + m.title); lastWhy = m.title + '／' + m.body; m.buttons[0].onClick(); await flush(); }
            if (session.gameTime.totalSeasonsElapsed !== before) break;
            const p = await waitLaunch();
            if (p) {
                const b = await fight(p); rec.battles.push(b); rec.done.push(`${/defense/.test(b.id) ? '年終守城' : '劇情關'}:${b.id}:${b.result === 'player-win' ? '勝' : '敗'}`);
                if (isNextGen(b.lead)) heirBattles.push({ y: Y, s: S, ...b });
                scene._offerAmiTenLetters?.();
                if (session.pendingAmiLetters?.()?.length) await session.finishAmiLetters();
                if (/defense/.test(b.id)) await scene._resumeYearEndRollover();
                await flush();
            } else lastWhy = lastWhy || toasts.slice(-2).join('；') || 'epiphany/學府/無反應';
        }
        await seeStories();
        rec.events.push(...events.filter((e) => !rec.events.includes(e)));
        rec.toasts = toasts.slice(0, 8);
        rec.end = res();
        rec.roster = session.roster.length;
        rec.deployable = session.getDeployableGenerals().length;
        log(`Y${Y}S${S}`, rec.can, rec.done, rec.blocked, rec.end);
        if (session.gameTime.totalSeasonsElapsed === before) return `Y${Y}S${S} 換季沒有前進：${lastWhy}；errors=${errors.slice(-3).join(' | ')}`;
        if (rec.stuckAcademy) return `Y${Y}S${S} ${rec.stuckAcademy}`;
        return null;
    };

    // ── 隨機玩家動作（每件事都包起來：丟例外就記下動作名） ──
    const pick = <X>(list: readonly X[]): X | undefined => list[Math.floor(rand() * list.length)];
    const act = async (name: string, fn: () => any): Promise<void> => {
        try { if (await fn() !== false) hit(name); }
        catch (e: any) { errors.push(`例外[${name}] ${String(e?.message ?? e).slice(0, 160)} @ ${String(e?.stack ?? '').split('\n')[1]?.trim().slice(0, 120)}`); }
    };
    const gold = () => scene._localGachaService.getCurrencyAmount('gold');
    const grant = (n: number) => { scene._localGachaService.grantCurrency('gold', n); };
    const spend = (n: number) => scene._localGachaService.spendCurrency('gold', n);
    const inPrison = () => [...session.prison.pending.map((p: any) => p.record.targetUid), ...session.prison.prisoners.map((p: any) => p.targetUid)];
    const randomActions = async () => {
        // 抓俘虜＋四種處置
        for (let i = 0; i < 2; i++) await act('抓俘虜', async () => {
            const taken = new Set([...session.roster.map((g: any) => g.id), ...inPrison()]);
            const t = pick(generals.filter((g: any) => !taken.has(g.id)));
            if (!t) return false;
            return !!await session.capturePrisoner({ ...(t as any), age: (t as any).age ?? (rand() < 0.2 ? undefined : 16 + Math.floor(rand() * 40)) });
        });
        for (const p of [...session.prison.pending]) {
            const id = p.record.targetUid;
            if (rand() < 0.3) await act('俘虜送禮', async () => !!(await session.giftCaptive(id, gold()))?.ok);
            const d = pick(['persuade', 'imprison', 'behead', 'release'])!;
            await act('處置:' + d, async () => {
                const r: any = await session.resolvePrisoner(id, d, { gold: gold() });
                if (r?.goldSpent > 0) spend(r.goldSpent);
                if (r?.joined && rand() < 0.5) await act('改當教官', () => session.makeLivingInstructor(id));
                return !!r;
            });
        }
        const jail = pick(session.prison.prisoners) as any;
        if (jail) {
            const d = pick(['visit', 'persuade', 'release', 'ransom', 'behead'])!;
            await act('監獄:' + d, async () => {
                if (d === 'visit') return !!await session.visitPrisoner(jail.targetUid);
                if (d === 'persuade') { await session.visitPrisoner(jail.targetUid); return !!await session.persuadeImprisoned(jail.targetUid); }
                if (d === 'release') return !!await session.releaseImprisoned(jail.targetUid);
                if (d === 'ransom') return !!await session.acceptRansom(jail.targetUid, grant);
                return !!await session.beheadImprisoned(jail.targetUid);
            });
        }
        for (const g of session.roster) if (session.canRecallInstructor(g.id)) await act('勸教官上陣', async () => await session.recallInstructor(g.id) !== null);
        // 派官與自動任命
        for (const city of session.officerPostCities().slice(0, 4)) {
            const view: any = session.officerPostsViewOf(city.cityId);
            const post: any = pick(view?.posts ?? view?.rows ?? []);
            const postId = post?.postId ?? post?.id;
            if (!postId) continue;
            const who: any = pick(session.officerCandidatesOf(city.cityId, postId).filter((c: any) => !c.current && !c.blockedReason));
            if (who) await act('派官', () => session.setOfficerAppointment(city.cityId, postId, who.generalId ?? who.id, rand() < 0.5).ok);
        }
        if (rand() < 0.4) await act('自動任命', () => session.autoAppointOfficersRealm() > 0);
        // 打探、升城
        const cities: string[] = ['luoyang', 'xuchang', 'chengdu', 'jianye', 'xiapi', 'ye'];
        await act('打探', () => { const c = pick(cities); return !!c && session.scoutCity(c).ok !== false; });
        for (const c of session.officerPostCities()) {
            for (const activity of ['smithing', 'music_tea', 'hunting']) session.recordCityActivity(c.cityId, 'player', activity, session.leadGeneralId ?? 'x', true);
            const v: any = session.cityExpView(c.cityId);
            if (v?.canUpgrade) await act('升城', () => session.applyCityUpgrade(c.cityId, pick(v.largeTypeOptions ?? [])?.id ?? pick(v.largeTypeOptions ?? [])).ok);
        }
        // 配馬換馬
        await act('收馬', async () => { const n = session.peekMountNotice(true); if (!n) return false; const r = await session.takeMountOffer(n); return r === 'ok'; });
        const rows: any[] = (session as any)._saveExtra?.mounts ?? [];
        if (rows.length) {
            await act('配馬換馬', async () => !!await session.assignMountTo((pick(rows) as any).id ?? (pick(rows) as any).rowId, (pick(session.roster) as any).id, true));
            if (rand() < 0.2) await act('卸馬', async () => { await session.unassignMountOf((pick(session.roster) as any).id); });
        }
        // 他國提議（求盟／商隊）、送禮、通商
        for (const n of session.rivals.nations) {
            if ((n as any).proposal) await act('回覆' + (/trade|caravan/i.test((n as any).proposal.kind) ? '商隊' : '結盟'), async () => !!await session.respondRivalProposal(n.id, rand() < 0.7, grant));
        }
        await act('送禮他國', async () => (await session.sendRivalGiftWithLetter((pick(session.rivals.nations) as any).id, { gold: gold(), spend })).ok);
        // 守城：應戰（以結果入帳）與不應戰
        const war: any = session.pendingLordDefense();
        if (war) {
            if (rand() < 0.7) await act('守城應戰', () => { session.recordLordWorldDefense(war.warId, rand() < 0.6, 100, 100); });
            else hit('守城不應戰');
        }
        // 提親
        if (rand() < 0.3) await act('提親聯姻', () => session.enrollDiplomaticSpouse((pick(session.rivals.nations) as any).id).ok);
        // 上街、派工
        await act('上街', () => { session.recordLifeStreetVisit(session.gameTime.totalSeasonsElapsed, (pick(session.roster) as any).id, 'mkt_guild', 1); });
        for (const id of session.idleProposalIds()) await act('回覆閒置提案', async () => !!await session.answerIdleProposal(id, rand() < 0.7));
        await act('派遣', () => { const job: any = pick(session.dispatchBoardRows(Date.now())); return !!job && session.dispatchJobById(job.jobId ?? job.id, Date.now()).ok; });
        await act('派遣結算', () => session.settleDispatchJobs(Date.now() + 86400000, grant).length > 0);
        await act('生活圈活動', () => session.applyLifeSkillPractice('protagonist', pick(['music_tea', 'calligraphy', 'hunting', 'street_stall', 'smithing'])!, { game: 'timing', outcome: 'success', bonusRatio: 0, exp: 10 }).ok);
        await act('開場故事', async () => { const list = session.pendingSeasonStories().filter((c: any) => c.id.startsWith('OPENING_')); for (const c of list) await session.markOpeningStorySeen(c.id); return list.length > 0; });
    };

    // ── 不變式：負數、NaN、同一人兩處、無限成長 ──
    const invariants = (tag: string) => {
        const bad: string[] = [];
        const snap: any = session.createSnapshot(new Date(0));
        const walk = (o: any, path: string, depth: number) => {
            if (depth > 12) return;
            if (typeof o === 'number') {
                if (!Number.isFinite(o)) bad.push(`NaN/∞ ${path}`);
                else if (o < 0 && /gold|silver|food|grain|troops|fame|morale|count|amount|vitality|age|exp|quantity|qty/i.test(path.split('.').pop()!) && !/delta|change|diff|offset/i.test(path)) bad.push(`負數 ${path}=${o}`);
            } else if (o && typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], `${path}.${Array.isArray(o) ? '[]' : k}`, depth + 1);
        };
        walk(snap, 'save', 0);
        for (const [k, v] of Object.entries(res())) if (v !== null && (!Number.isFinite(v as number) || (v as number) < 0)) bad.push(`資源異常 ${k}=${v}`);
        const dup = (list: string[], what: string) => { const seen = new Set<string>(); for (const x of list) { if (seen.has(x)) bad.push(`重複 ${what} ${x}`); seen.add(x); } };
        const roster = session.roster;
        dup(roster.map((g: any) => g.id), '名冊');
        dup(inPrison(), '監獄');
        const alive = new Set(roster.filter((g: any) => String(g.status).toLowerCase() !== 'dead').map((g: any) => g.id));
        for (const id of inPrison()) if (alive.has(id)) bad.push(`同一人在名冊又在我方監獄 ${id}`);
        for (const id of (session as any)._saveExtra?.livingInstructors ?? []) if (!alive.has(id)) bad.push(`教官名單有不在名冊或已死的人 ${id}`);
        const posts: string[] = [];
        const walkPosts = (o: any) => { if (typeof o === 'string') posts.push(o); else if (o && typeof o === 'object') Object.values(o).forEach(walkPosts); };
        walkPosts((session as any)._officerAppointments ?? {});
        dup(posts, '官職（一人兩職）');
        for (const id of posts) if (!alive.has(id)) bad.push(`官職由不在名冊或已死的人佔著 ${id}`);
        const mounts: any[] = (session as any)._saveExtra?.mounts ?? [];
        dup(mounts.map((m) => m.generalId ?? m.rider).filter(Boolean), '一人多馬');
        for (const b of Array.from(new Set(bad)).slice(0, 8)) errors.push(`數值[${tag}] ${b}`);
    };
    const sizes: number[] = [];
    const keySizes: any[] = [];

    const stable = (o: any) => JSON.stringify(o, (k, v) => /savedAt|updatedAt|timestamp|lastSeen|At$/i.test(k) ? undefined : v);
    // ── 換局比對（restart-carry）：每局結束後呼叫真的 startNewGameWithStarters，比對上局結束與新局開頭 ──
    const ITEM_RX: Record<string, RegExp> = {
        坐騎: /^mounts$/, 官職: /officer|appoint/i, 打探: /^cityExtra$/, 活教官: /livingInstructor|instructor/i,
        情報: /intel|falseIntel|rumor/i, 訊息佇列: /worldEvent|queue|inbox|pendingAlly|offlineInteraction|letter/i,
        仇敵: /sworn|nemes|enemy|feud|rival/i, 傳家寶: /heirloom|lifeWork|keepsake|collection|tally/i,
        傳承: /lineage|heir|family|academy|kaimeng|mentor|spirit|legend|ancestor/i,
    };
    const probeState = async () => {
        const snap: any = session.createSnapshot(new Date(0));
        const ex: any = (session as any)._saveExtra ?? {};
        const ad: any = (s.saveService as any)?._adapter ?? (s as any).storageAdapter ?? null;
        const cards: any = {};
        for (const k of ['mentor_cards', 'spirit_cards']) { const v = ad ? await ad.get(k) : null; cards[k] = Array.isArray(v) ? v : null; }
        const S: any = session as any;
        const jl = (v: any) => { try { const s = JSON.stringify(v, (_k, x) => (x instanceof Map ? [...x.values()] : x instanceof Set ? [...x] : x)); return s === undefined || s === 'null' || s === '[]' || s === '{}' ? 'empty' : s.length + ':' + s.slice(0, 70); } catch { return 'err'; } };
        const mountIds = (m: any) => (Array.isArray(m) ? m.map((x: any) => `${x.id}/y${x.y}/h${x.h ?? '-'}`).join(',') : 'none');
        const internal: Record<string, string> = {
            仇敵_swornState: jl(S._swornState), 訊息_worldEvents: jl(S._worldEvents), 訊息_pendingAlly: jl(S._pendingAlly), 訊息_offlineLog: jl(S._offlineInteractionLog),
            情報_intelMemo: jl(S.intelMemo), 情報_falseIntel: jl(S.falseIntel), 情報_rumor: jl(S._rumorAftermath),
            傳家寶_lifeWorks: jl(S._lifeWorks), 傳家寶_heirloomFlags: String((JSON.stringify(S._lifeWorks ?? null) ?? '').match(/"heirloom":true/g)?.length ?? 0), 傳家寶_tallyCards: jl(S._tallyCards),
            官職_appointments: String(Object.keys(S.officerAppointments ?? {}).length), 活教官_effective: String(S._livingInstructorIds?.().length ?? 'n/a'),
            坐騎_ids: mountIds(ex.mounts), 傳承_lineage: jl(S._lineage), 傳承_lineageQueue: jl(S._lineageQueue),
            傳承_pendingAcademy: jl(snap.pendingAcademyYearSeasons), 傳承_adapter: ad ? `ok:${typeof ad.get}` : 'none',
            情報_memoN: String(S.intelMemo?.size ?? -1), 情報_prisonIntel: String(S.intel), 訊息_queueN: String(S.peekWorldEvents?.().length ?? -1),
            傳家寶_heirloomN: String(S.lifeWorks?.heirloomCount?.() ?? -1), 傳承卡_mentorN: String(cards.mentor_cards?.length ?? -1),
        };
        return { snap, ex, cards, internal, year: session.gameTime.currentYear, season: session.gameTime.currentSeason };
    };
    const stableOf = (o: any) => JSON.stringify(o ?? null, (k, v) => /savedAt|updatedAt|timestamp|lastSeen|At$/i.test(k) ? undefined : v);
    const isEmptyVal = (v: any) => v === undefined || v === null || v === false || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && Object.keys(v).length === 0);
    const statusOf = (a: any, b: any) => isEmptyVal(a) ? (isEmptyVal(b) ? 'absent' : 'new') : isEmptyVal(b) ? 'cleared' : stableOf(a) === stableOf(b) ? 'carried' : 'changed';
    // ── 造物（全部走正式入口）：換局前在上一局結束時各造一次，回報造前造後數量 ──
    const grantItems = async (): Promise<Record<string, string[]>> => {
        const out: Record<string, string[]> = {};
        const nations: any[] = (session as any).rivals.nations;
        const names: Record<string, string> = Object.fromEntries(nations.map((n: any) => [n.id, n.name ?? n.id]));
        const nid: string = nations[0]?.id;
        // 1 情報：大廳外交的情報鋪同一入口 purchaseIntel（port 與 LobbyRivalModel.intelPortOf 同形）
        try {
            const { purchaseIntel } = require('../../assets/scripts/ui/coreux/IntelPurchaseModel');
            const { listIntelTiers } = require('../../assets/scripts/core/systems/IntelService');
            const memoBefore = (session as any).intelMemo.size; const silverBefore = s.wallet.balance('silver');
            const port: any = {
                tr: (_k: string, zh: string, ...a: string[]) => String(zh).replace(/\{(\d)\}/g, (_m: string, i: string) => a[+i] ?? ''),
                bought: (session as any).intelMemo, hold: () => (session as any).holdActionSaves?.(),
                silver: async () => s.wallet.balance('silver'), pay: async (amount: number) => s.wallet.spend('silver', amount),
                save: () => (session as any).worldStageSave, nextSeason: () => (session as any).nextSeasonIndex,
                raiders: () => (session as any).previewLordRaiders?.(), locale: () => 'zh-TW',
            };
            // 逐個勢力試買（最便宜一檔）；某勢力本季不可買就換下一個
            let r: any = { ok: false, reason: 'none' }; let tried = 0;
            for (const n of nations) { tried++; r = await purchaseIntel(port, (session as any).rivals.nations, names, n.id, listIntelTiers()[0].id); if (r.ok) break; }
            out['情報'] = [`買情報(purchaseIntel，試${tried}個勢力)：${r.ok ? '成功' : '未成 ' + r.reason}`, `銀兩 ${silverBefore}->${s.wallet.balance('silver')}`, `intelMemo ${memoBefore}->${(session as any).intelMemo.size}`];
        } catch (e: any) { out['情報'] = [`未驗到：${String(e.message).slice(0, 120)}`]; }
        // 2 訊息佇列：外交成功時會推的正式事件（recordRivalDiplomacy，宣戰）；不呼叫 drain，留到換局
        const qBefore = session.peekWorldEvents().length;
        session.recordRivalDiplomacy('war', nid, '換局測試：宣戰通知');
        out['訊息佇列'] = [`宣戰事件推入 佇列 ${qBefore}->${session.peekWorldEvents().length}`];
        // 3 傳家寶：LifeWorks.markHeirloom 沒有任何正式呼叫端，無入口可造
        out['傳家寶'] = ['未驗到：正式入口不存在（markHeirloom 只定義、無呼叫端），不硬塞'];
        // 4 傳承卡：退役（與 RetirementFlowController 同一個 session.retireGeneral）
        const ad: any = (s.saveService as any)?._adapter ?? null;
        const mBefore = Array.isArray(ad ? await ad.get('mentor_cards') : null) ? (await ad.get('mentor_cards')).length : -1;
        const leadId = (session as any).lead?.id;
        const oldest: any = [...session.roster].filter((g: any) => g.id !== leadId && !isNextGen(g.id)).sort((a: any, b: any) => (b.age ?? 0) - (a.age ?? 0))[0];
        const pickId = oldest && oldest.age >= 60 ? oldest.id as string : undefined;
        if (!pickId) out['傳承卡'] = [`未驗到：名冊最老 ${oldest?.age ?? '-'} 歲，retireGeneral 需 60 歲以上，兩三年內無人到齡`];
        else {
            try {
                const card: any = await session.retireGeneral(pickId);
                const mAfter = Array.isArray(ad ? await ad.get('mentor_cards') : null) ? (await ad.get('mentor_cards')).length : -1;
                out['傳承卡'] = [`退役 ${pickId} → 教官卡 ${card?.id ?? card?.generalId ?? '(有)'}`, `mentor_cards ${mBefore}->${mAfter}`];
            } catch (e: any) { out['傳承卡'] = [`未驗到：retireGeneral 拋出 ${String(e.message).slice(0, 120)}`]; }
        }
        return out;
    };
    const restartAndCompare = async (game: number) => {
        const grant = await grantItems();
        const before = await probeState();
        const seed2 = Number(process.env.TEN_SEED || 0) * 100 + game;
        let err = '';
        try { await session.startNewGameWithStarters(seed2, generals); } catch (e: any) { err = String(e.message ?? e).slice(0, 160); }
        await flush(5);
        const after = await probeState();
        // 換局後存檔 → 真的用新的 GameSession 實例讀回，比對新局快照與讀回結果
        let reopen = '';
        try {
            await session.save();
            const a2: any = session.createSnapshot(new Date(0));
            const { GameSession } = require('../../assets/scripts/core/managers/GameSession');
            const g2 = new GameSession();
            g2.setRosterStore(s.rosterStore); g2.setNurtureStatePort(services().nurture); g2.setSaveService((session as any)._save);
            g2.setGeneralTemplates(generals); g2.configureFamily(familyConfig);
            await g2.load();
            const b2: any = g2.createSnapshot(new Date(0));
            // 比對用鍵序排序後的 JSON（避免只因欄位順序不同而誤報）
            const canon = (o: any) => JSON.stringify(o ?? null, (k, v) => (/savedAt|updatedAt|timestamp|lastSeen|At$/i.test(k) ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((m: any, kk) => { m[kk] = v[kk]; return m; }, {}) : v));
            const dk = Array.from(new Set([...Object.keys(a2), ...Object.keys(b2)])).filter((k) => canon(a2[k]) !== canon(b2[k]));
            const det = dk.slice(0, 3).map((k) => `${k}: ${canon(a2[k])?.slice(0, 90)} -> ${canon(b2[k])?.slice(0, 90)}`);
            reopen = `換局後存讀差異欄位 ${dk.length}${dk.length ? '：' + dk.slice(0, 6).join(',') : ''}`; (reopen as any) += '' ; (globalThis as any).__reopenDetail = det;
            hit('換局後重開讀檔');
        } catch (e: any) { reopen = `換局後重開讀檔例外 ${String(e.message).slice(0, 120)}`; }
        const keys = Array.from(new Set([...Object.keys(before.snap), ...Object.keys(after.snap)])).sort();
        const items: Record<string, string[]> = {};
        for (const [item, rx] of Object.entries(ITEM_RX)) items[item] = keys.filter((k) => rx.test(k)).map((k) => `${k}:${statusOf(before.snap[k], after.snap[k])}`);
        items['坐騎(extra)'] = [`mounts:${statusOf(before.ex.mounts, after.ex.mounts)}`];
        { const bi = (before.ex.mounts ?? []).map((x: any) => x.id as string); const ai = (after.ex.mounts ?? []).map((x: any) => x.id as string); items['坐騎差集'] = [`前局 ${bi.length} 匹，新局 ${ai.length} 匹`, `前局有且新局也有:${bi.filter((x: string) => ai.includes(x)).length}`, `前局有新局沒有:${bi.filter((x: string) => !ai.includes(x)).length}`, `新局有前局沒有:${ai.filter((x: string) => !bi.includes(x)).length}`, `前局非開局授予(y>0)帶進:${(before.ex.mounts ?? []).filter((x: any) => x.y > 0 && ai.includes(x.id)).length}/${(before.ex.mounts ?? []).filter((x: any) => x.y > 0).length}`]; }
        items['活教官(extra)'] = [`livingInstructors:${statusOf(before.ex.livingInstructors, after.ex.livingInstructors)}`];
        items['城記錄(extra)'] = [`cityExtra:${statusOf(before.ex.cityExtra, after.ex.cityExtra)}`, `官職數:${Object.values(before.ex.cityExtra ?? {}).reduce((n: number, r: any) => n + Object.keys(r.o ?? {}).length, 0)}->${Object.values(after.ex.cityExtra ?? {}).reduce((n: number, r: any) => n + Object.keys(r.o ?? {}).length, 0)}`, `打探城數:${Object.values(before.ex.cityExtra ?? {}).filter((r: any) => r.s).length}->${Object.values(after.ex.cityExtra ?? {}).filter((r: any) => r.s).length}`];
        items['名聲已領(extra)'] = [`prisonerFameClaimed:${statusOf(before.ex.prisonerFameClaimed, after.ex.prisonerFameClaimed)}`];
        for (const k of ['mentor_cards', 'spirit_cards']) items[`傳承卡本機(${k})`] = [`${before.cards[k]?.length ?? -1}->${after.cards[k]?.length ?? -1}`, `同局標記:${(after.cards[k] ?? []).filter((c: any) => c.sourceGameId).length}`];
        items['內部(前→後)'] = Object.keys(before.internal).map((k) => `${k}:${before.internal[k]}->${after.internal[k]}`);
        return { game, seed2, endYear: before.year, endSeason: before.season, newYear: after.year, newSeason: after.season, err, grant, reopen, reopenDetail: (globalThis as any).__reopenDetail, items };
    };
    const GAMES = Number(process.env.TEN_GAMES || 1);
    const carryLog: any[] = [];
    let guard = 0;
    try {
      for (let game = 1; game <= GAMES && !stuck; game++) {
        guard = 0;
        while (session.gameTime.currentYear <= YEARS && !stuck && guard++ < YEARS * 4 + 8) {
            const year = session.gameTime.currentYear;
            let timer: any;
            stuck = await Promise.race([playSeason(), new Promise<string>((r) => { timer = setTimeout(() => r(`Y${year} 單季超過 90 秒沒有回應`), 90000); })]) as any;
            clearTimeout(timer);
            if (session.gameTime.currentYear !== year) {
                await session.save();
                const a = session.createSnapshot(new Date(0));
                const okLoad = await session.load();
                const b = session.createSnapshot(new Date(0));
                const diff: string[] = [];
                const walk = (x: any, y: any, path: string) => {
                    if (diff.length >= 12 || stable(x) === stable(y)) return;
                    if (x && y && typeof x === 'object' && typeof y === 'object') for (const k of Object.keys({ ...x, ...y })) walk(x[k], y[k], path + '.' + ((x[k] as any)?.id ? (x[k] as any).id : k));
                    else diff.push(`${path}: ${stable(x)?.slice(0, 80)} -> ${stable(y)?.slice(0, 80)}`);
                };
                walk(a, b, 'save');
                // 重開一個新的 GameSession 讀同一份存檔
                const { GameSession } = require('../../assets/scripts/core/managers/GameSession');
                const again = new GameSession();
                again.setRosterStore(s.rosterStore);
                again.setNurtureStatePort(services().nurture);
                again.setSaveService((session as any)._save);
                again.setGeneralTemplates(generals);
                again.configureFamily(familyConfig);
                try { await again.load(); const c = again.createSnapshot(new Date(0)); const d0 = diff.length; walk(b, c, 'reopen'); hit('重開讀檔'); if (diff.length > d0) hit('重開有差'); }
                catch (e: any) { errors.push(`例外[重開讀檔] ${String(e.message).slice(0, 160)}`); }
                for (const d of diff) errors.push(`存讀差異[Y${year}] ${d}`);
                sizes.push(stable(a).length);
                keySizes.push(Object.fromEntries(Object.entries(a as any).map(([k, v]) => [k, (stable(v) ?? '').length]).filter(([, n]) => (n as number) > 1500)));
                saveChecks.push({ year, loaded: okLoad, diff });
            }
        }
        if (game < GAMES && !stuck) carryLog.push(await restartAndCompare(game));
      }
    } catch (e: any) { stuck = `腳本例外 ${String(e.stack ?? e).slice(0, 600)}`; }

    const family = session.roster.filter((g: any) => isNextGen(g.id)).map((g: any) => ({ id: g.id, name: g.name, age: g.age, check: session.checkSortieDeployable(g.id), rating: g.graduationRating ?? null }));
    const map = MAP ? { on: require('../../assets/scripts/core/world/CityStartOwners').worldTableOn(), invasions, warsOnPlayer: mapWarsOnPlayer, lordWars: session.peekLordWorldWars().length, rel: process.env.TEN_REL || null } : undefined;

    return { carry: carryLog, games: GAMES, map, heirLog, fy: FY, years: YEARS, reached: { ...session.gameTime }, stuck, seasons, saveChecks, born: family, bornCount: born.length, heirBattles, newIds: session.roster.filter((g: any) => !startIds.has(g.id)).length, did, sizes, keySizes, errors: errors.slice(0, 400), shortcuts: SHORTCUTS };
}

if (require.main === module) {
    playTenYears().then((r) => {
        if (OUT) writeFileSync(OUT, JSON.stringify(r));
        for (const x of r.seasons) for (const d of x.done) did[String(d).split(':')[0]] = (did[String(d).split(':')[0]] ?? 0) + 1;
        process.stdout.write(`did=${JSON.stringify(did)}\nsizes=${r.sizes}\n${r.errors.join('\n')}\nTEN fy=${r.fy} reached=Y${r.reached.currentYear}S${r.reached.currentSeason} seasons=${r.seasons.length} stuck=${r.stuck} born=${r.bornCount} heirBattles=${r.heirBattles.length} errors=${r.errors.length}\n`);
        process.exit(0);
    }).catch((e) => { process.stderr.write(String(e.stack)); process.exit(1); });
}
