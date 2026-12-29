/* eslint-disable */
/**
 * TwoYearWalk（r58 分支版）— 不開畫面、從新存檔一路玩 N 年（可直接跑）。
 * 環境變數：TEN_FY=0|1（firstYearRework）、TEN_YEARS（預設 1）、TEN_OUT（結果 JSON）、TEN_LOG=1（逐步輸出）、
 *          WALK_MODE=A|B、TEN_SEED（亂數種子，預設 20261227）。
 *
 * 做法：每季末存檔（X）後，從 X 分兩支推下一季：
 *   分支 B：讀回 X → 把本季所有領獎入口重觸發一次 → 推下一季。
 *   分支 A：讀回 X → 直接推下一季（主線，之後續跑它的結果）。
 * 兩支都在推之前重設亂數與假時鐘、還原腳本端狀態（battleSeed、born、five…），兩支的 grant、貨幣、道具、糧、兵應相同。
 *
 * 走的真實流程：開局面板、大廳 _onClickAdvanceSeason（含年終守城、季節關卡）、出征入口 _chooseSortieMode、
 * BattleController 整場模擬＋GameSession.recordBattle、AcademyFlowController 入學到結業（結業卡 AcademyGraduationController 優先）、
 * 各服務的真入口、session.save／createSnapshot／applySnapshot。不改遊戲狀態來跳過任何關卡。捷徑見 SHORTCUTS。
 */
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

export const SHORTCUTS = [
    '相對母驅動：不清空 scene._seasonFlowPending／_autoPopups；換季一律走 _onClickAdvanceSeason 正式流程。',
    '走法 B：略過內政、行會雜差、手藝修習、金幣招募、券抽、媒人、結緣、任務派遣、領地升級、學府送人、主將改子嗣、非守城必要的新關出征。',
    '彈窗與畫面殼換成替身：確認框自動按主要鈕、獎勵/劇情卡只記錄、UxPage 自動按第一顆鈕、學府畫面 host 為空殼。',
    '戰鬥由 BattleController 委任代打（雙方 AI），不是真人操作；戰後照 BattleUIBridge 的欄位自己組 recordBattle（含 finishSortie 與勝利獎勵），未帶戰法表現、俘虜擒將、盟軍。',
    '年終守城編制頁的「確認」由腳本代按（直接呼叫 _launchYearEndDefense）。',
    '內政、行會雜差、手藝修習、結緣、金幣招募、媒人說親直接呼叫畫面背後的服務方法，沒有經過按鈕；修習固定判成功。',
    '學府：入學後 TRAIN／REST 輪替、事件固定選 A、辯論固定前三張；結業改走 AcademyGraduationController.show（宿主 graduate＝GameSession.graduateFromAcademy）；卡開不成才直接呼叫同一方法。已移除補結業 settlePendingGraduation。',
    '分支：同一個 GameSession 單例以 applySnapshot 讀回（不是另建 new GameSession，因 services() 與場景都綁這個單例）；場景上的暫態旗標不還原。',
    '一季每類只做一次、主動出征只打一場（只打新關；子嗣能上陣時每年補一場重打）；金幣滿 500 就抽掉、招募券每季抽一張。',
    '任務派遣、季事件、開獎、抓周／及冠、提親、領地升級同樣直接呼叫服務；年終典禮、俘虜處置、頓悟小卡等彈窗沒有走。',
];

const R = join(__dirname, '..', 'assets/resources');
const data = (n: string): any => JSON.parse(readFileSync(join(R, `${n}.json`), 'utf8'));
const FY = process.env.TEN_FY !== '0';
const MODE = (process.env.WALK_MODE || 'A') as 'A' | 'B';
const YEARS = Number(process.env.TEN_YEARS || 1);
const OUT = process.env.TEN_OUT;
const VERBOSE = process.env.TEN_LOG === '1';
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

// 固定亂數與時鐘（要在任何遊戲模組載入前）。reseed 可在分支前重設，兩支才可比
const rngBox: { f: () => number } = { f: seeded(Number(process.env.TEN_SEED || 20261227)) };
const rand = (): number => rngBox.f();
const reseed = (n: number): void => { rngBox.f = seeded(n); };
Math.random = rand;
const RealDate = Date;
const clock = { t: RealDate.UTC(2026, 11, 27, 0, 0, 0) };
class FakeDate extends RealDate {
    constructor(...a: any[]) { if (a.length) { super(...(a as [any])); } else { super(clock.t); } }
    static now(): number { return clock.t += 1; }
}
(global as any).Date = FakeDate;

const flush = (n = 1) => new Promise<void>((r) => setTimeout(r, n));
const errors: string[] = [];
const stable = (o: any) => JSON.stringify(o, (k, v) => /savedAt|updatedAt|timestamp|lastSeen|At$/i.test(k) ? undefined : v);

export async function playTwoYearWalk(): Promise<any> {
    const { services } = require('../assets/scripts/core/managers/ServiceLoader');
    const { configureFirstYearFlow } = require('../assets/scripts/core/systems/FirstYearFlow');
    const { parseStageSeasonSchedule, isStageSeasonOpen } = require('../assets/scripts/core/systems/StageSeasonSchedule');
    const { parseYearEndDefenseConfig } = require('../assets/scripts/core/systems/YearEndDefense');
    const { isStageUnlocked } = require('../assets/scripts/core/systems/StageChainProgress');
    const { fixture } = require('./LobbyOpeningPanels.test');
    const { LifePurse } = require('../assets/scripts/core/life/work/LifePurse');
    const { LifeWorkDesk } = require('../assets/scripts/core/life/work/LifeWorkDesk');
    const { seasonKeyOf } = require('../assets/scripts/core/life/LifeSkillPracticeQuota');
    const { AcademyFlowController } = require('../assets/scripts/ui/core/AcademyFlowController');
    const { AcademyApiClient } = require('../assets/scripts/ui/core/AcademyApi');
    const { ADMISSION_TOKEN_ID } = require('../assets/scripts/shared/item/ItemConfig');
    const { isApiFail } = require('../assets/scripts/shared/api/ApiProtocol');

    configureFirstYearFlow({ firstYearRework: FY });
    const MAP = process.env.TEN_MAP === '1';
    if (MAP) require('../assets/resources/data/world-city-start-owner.v1.json').worldTableOn = true;
    const zh = data('i18n/zh-TW');
    const T = (k: string, ...a: string[]) => String(zh[k] ?? k).replace(/\{(\d)\}/g, (_m, i) => a[+i] ?? '');
    const toasts: string[] = []; const modals: any[] = []; const launched: any[] = []; const events: string[] = [];
    console.log = () => {}; console.info = () => {}; console.debug = () => {};
    console.warn = (...a: any[]) => { const s = `${a[0]} ${a[1]?.message ?? ''}`; if (/推進季度|換季|結業|學府|advance/i.test(s)) errors.push('warn ' + s.slice(0, 200)); };
    console.error = (...a: any[]) => { errors.push('error ' + `${a[0]} ${a[1]?.message ?? a[1] ?? ''}`.slice(0, 200)); };

    services().initialize();
    const s = services() as any;
    s.resource.loadJson = async (p: string) => data(p);
    s.localApi.setQuestConfig(require('../assets/scripts/shared/quest/QuestConfig').normalizeQuestConfig(data('data/quest-config')));
    const realEmit = s.event.emit.bind(s.event);
    s.event.emit = (n: string, d: any) => { if (n === 'SHOW_TOAST') toasts.push(d.message); else realEmit(n, d); };
    Object.defineProperty(s, 'scene', { configurable: true, value: { switchScene: (_n: string, p: any) => launched.push(p) } });

    const pop = require('../assets/scripts/ui/kit/UiPopup');
    pop.uiConfirm = async (_n: any, o: any) => { events.push('卡:' + o.title?.zhTW); return true; };
    for (const m of ['../assets/scripts/ui/components/ConfirmModal', '../assets/scripts/ui/core/ConfirmModal', '../assets/scripts/ui/kit/UiPopup']) {
        try { const x = require(m); if (x.showConfirmModal) x.showConfirmModal = (_n: any, o: any) => { modals.push(o); }; } catch {}
    }
    const Ux = require('../assets/scripts/ui/coreux/UxPage');
    Ux.UxPage = class { node = { once: () => {}, destroy: () => {} }; constructor(public parent: any, public name: string, public build: any, public onAction: any) {} show() {} hide() {} render() { events.push('頁:' + this.name); setTimeout(() => this.onAction('act:0'), 1); } };
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');

    const session = services().session;
    const generals = data('data/generals');
    const familyConfig = data('data/family-config');
    session.setRosterStore(s.rosterStore);
    session.setAutoSave(true);
    session.setGeneralTemplates(generals);
    session.configureFamily(familyConfig);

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
    session.setRandomSource(seeded(7));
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
    Object.defineProperty(scene, 'node', { value: { isValid: true, getChildByName: () => null, scene: null }, configurable: true });
    Object.defineProperty(scene, 'isValid', { value: true, configurable: true });
    Object.assign(scene, {
        _ensureWeatherSeasonTable: async () => undefined, _askScoutBeforeSortie: async () => true, _resolveEncounterWeather: () => 'SUNNY',
        _resolveSceneGambit: async () => undefined, _loadoutGate: { needsLoadout: () => false, reset: () => {} }, _sortieHint: null,
        _openFirstBattleLoadout: async () => { if (scene._yearEndPrep) await scene._launchYearEndDefense(scene._yearEndPrep); },
        _eventModals: { amiTenLetters: () => events.push('阿米十封名帖'), reward: async () => {}, story: (c: any) => { for (const x of c ?? []) { events.push('劇情:' + x.id); storyQueue.push(x); } }, isIdle: () => true, whenIdle: async () => {}, seasonCard: () => {} },
        _showToast: (m: string) => toasts.push(m),
    });

    // ── 戰鬥 ──
    let battleSeed = 1000;
    let lastBattle: any = null;
    const fight = async (p: any): Promise<any> => {
        const L = require('../assets/scripts/battle/views/BattleSceneLoader');
        const { BattleController } = require('../assets/scripts/battle/controllers/BattleController');
        const { Faction } = require('../assets/scripts/core/config/Constants');
        const { resolveAiDifficulty } = require('../assets/scripts/core/systems/AiSpCharge');
        const V = require('../assets/scripts/core/systems/VictoryRewardGrant');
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
        const { siegeDefenderOf, resolveDefenseTurnLimit } = require('../assets/scripts/core/systems/DefenseBattle');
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
        while (result === 'ongoing' && turns < 60) {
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
                const build = require('../assets/scripts/core/systems/BattleVictoryFacts').buildVictoryBattleResult;
                const compute = require('../assets/scripts/core/systems/BattleVictoryRewards').computeVictoryRewards;
                const rw = compute(build({ outcome: 'win', commanderId: pg.id, commanderAlive: !pgUnit?.isDead(), turn: turns, turnLimit: 60, enemyCommandersSlain: 0, lostTroopsRate: V.lostTroopsRateOf(sortie), bossOrInvasionWin: false, cityCaptured: false }), data('data/battle-victory-result'), { seed });
                victoryGrant = V.victoryGrantOf(V.payableRewards(rw, { teaching: false, commanderInRoster: true }));
            } catch (e: any) { errors.push('victoryReward ' + String(e.message).slice(0, 120)); }
        }
        const defense = ctrl.state.siegeDefender === Faction.Player
            ? { moraleOnVictory: ctrl.defenseBattle.moraleOnVictory, playerGeneralsDown: pgUnit?.isDead() ?? false, defeatMoraleDelta: ctrl.defenseBattle.defeatMoraleDelta, routPopulationLossRatio: ctrl.defenseBattle.routPopulationLossRatio }
            : null;
        const dv = ctrl.getDeputyVitalityAfterBattle?.() ?? {};
        const battleOpts: any = {
            stageId: encounter.id, battleClaimId: 'ten-' + seed, sortie, victoryGrant, defense,
            vitalityAfterBattle: { ...dv, ...(pgUnit?.vitality !== undefined ? { [pg.id]: pgUnit.vitality } : {}) },
            hpRatioAfterBattle: pgUnit?.maxHp > 0 ? { [pg.id]: pgUnit.currentHp / pgUnit.maxHp } : undefined,
            stageSalvage: ctrl.state.stageSalvage, encounterEnemyGeneralId: eg.id,
        };
        lastBattle = { ids: [pg.id], result, opts: battleOpts };
        await session.recordBattle([pg.id], result, battleOpts);
        session.setRandomSource(rand);
        log('  戰', encounter.id, pg.id, result, turns);
        return { id: encounter.id, lead: pg.id, result, turns, victory: victoryGrant };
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
        if (!snap() && ctrl.mode === 'graduated') { if (ctrl._prayer) await ctrl.dismissPrayer(); await ctrl.confirm(); await flush(20); }
        const g = snap();
        if (g) {
            const before = session.gameTime.totalSeasonsElapsed;
            // 正式流程：結業卡 AcademyGraduationController.show；它的 graduate 宿主即 GameSession.graduateFromAcademy。卡開不成才直接呼叫同一方法
            let res: any = null; let viaCard = false;
            try {
                const { AcademyGraduationController } = require('../assets/scripts/ui/core/AcademyGraduationController');
                const gc: any = new AcademyGraduationController({ mountHost: async () => ({ node: { active: true } }), graduate: (id: string, sn: any) => session.graduateFromAcademy(id, sn), view: () => ({ t: (k: string, ...a: string[]) => T(k, ...a) }), toast: (m: string) => notes.push(m) });
                res = await gc.show(g.childId, g); viaCard = !!res;
            } catch (e: any) { rec.events.push('結業卡未開：' + String(e.message).slice(0, 80)); }
            if (!viaCard && !session.roster.find((x: any) => x.id === g.childId)?.graduationRating) res = await session.graduateFromAcademy(g.childId, g);
            rec.done.push(`結業:${child}${res?.grade ? '(' + res.grade + ')' : ''}`);
            rec.academy = { child, viaCard, enrolledAt: rec.start ? `Y${rec.y}S${rec.s}` : '', grad: res?.grade ?? null };
            if (session.gameTime.totalSeasonsElapsed !== before) rec.events.push('結業推進 1 季');
        } else rec.stuckAcademy = `學府走不完：步數${steps} mode=${ctrl.mode} turn=${session.academyRecord?.committed?.currentTurn} notice=${ctrl._notice}`;
    };

    // ── 其他行動 ──
    const desk = () => new LifeWorkDesk({ purse: new LifePurse({ read: () => session.economySlice, commit: (n: any) => session.commitEconomySlice(n) }), rng: rand, isBusy: () => false, quota: () => session.lifeWorkQuota, commit: (g: any, k: any, e: any, q: any) => session.commitLifeWork(g, k, e, q), errand: { silver: () => require('../assets/scripts/core/life/work/GuildErrand').guildErrandSilver(session.isCivilianYear(), session.gameTime.currentSeason), pay: (n: number) => { s.wallet.credit('silver', n); return true; } } } as any);
    const silver = (): number => { const w = s.wallet; for (const k of ['balance', 'getBalance', 'balanceOf']) if (typeof w[k] === 'function') return Number(w[k]('silver')); return NaN; };
    const res = () => {
        const w = scene._localGachaService.getWalletSnapshot();
        const lead: any = session.roster.find((g: any) => g.id === session.leadGeneralId);
        return { silver: silver(), gold: w.gold, gems: w.gems, tickets: w.tickets, food: session.military.food, troops: session.military.cityTroops, morale: session.cityMorale, fame: session.fame, tokens: session.itemCount(ADMISSION_TOKEN_ID), qrw: session.itemCount('ITEM_QUICK_RESOLVE_WRIT'), leadVit: lead?.vitality ?? null };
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
        const { firstYearCurrentStages } = require('../assets/scripts/core/systems/FirstYearFlow');
        const stages = firstYearCurrentStages(scene._encounters, session.isReworkSave(), session.gameTime.currentYear, session.gameTime.currentSeason, cleared);
        return stages.find((e: any) => !cleared.has(e.id) && isStageUnlocked(e.id, stages, cleared) && isStageSeasonOpen(schedule, e.id, session.gameTime.currentSeason));
    };

    const born: string[] = [];
    let enrolledYear = 0;
    const isNextGen = (id: string) => born.includes(id) || id === 'child_starter_seedling' || id === 'child_first_year_entrusted';
    const heirBattles: any[] = [];
    const seasons: any[] = [];
    let stuck: string | null = null;
    const startIds = new Set(session.roster.map((g: any) => g.id));
    await services().prepareBreeding?.();

    // 劇情卡一張張看完：呼叫大廳事件窗自己的 _recordStorySeen（story.trigger → 託付入冊 → 存檔）
    const { LobbyEventModals } = require('../assets/scripts/ui/scenes/lobby/LobbyEventModals');
    const seer: any = Object.create(LobbyEventModals.prototype);
    seer._ctx = { toast: (m: string) => toasts.push(m) };
    const seeStories = async () => {
        scene._eventModals.story(session.pendingSeasonStories());
        while (storyQueue.length) await seer._recordStorySeen(storyQueue.shift());
        await flush();
    };
    const grantsArr = (): any[] => { try { return (session as any).rewardAuthority().meta().grants ?? []; } catch (e: any) { return [{ key: 'ERR ' + e.message, kind: 'err', refId: '', result: {} }]; } };
    // r58 必做項（A/B 都走）：①登入 ②街訪 ③年末 ④抽卡一次 ⑤兌換一次 ⑥付費抽（200 抽）
    // 每項記 grant 鍵增量與貨幣增量；抽卡鍵、兌換結果存起來，重觸發時用「同一鍵」重送，不另抽。
    const five: { rollArgs: any | null; rollIds: any; exchangeCard: string | null; paidKeys: string[] | null; firstErr?: string } = { rollArgs: null, rollIds: null, exchangeCard: null, paidKeys: null };
    const pityQ = () => services().api.query('reward.pity', { poolId: 'POOL_SUPPORT' }).then((r: any) => r?.result?.tallies?.[0] ?? r?.reason ?? null, () => 'ERR');
    const fiveItems = async (tag: string, first: boolean): Promise<Record<string, any>> => {
        const out: Record<string, any> = {};
        const SE = require('../assets/scripts/ui/life/StreetEntry');
        const SX = require('../assets/scripts/core/gacha/SupportExchange');
        const LSP = require('../assets/scripts/ui/scenes/lobby/LobbySeasonPanels');
        const step = async (name: string, fn: () => any) => {
            const g0 = new Set(grantsArr().map((g: any) => g.key)); const r0: any = res();
            try { out[name] = await fn(); } catch (e: any) { out[name] = 'ERR ' + String(e.message ?? e).slice(0, 120); }
            await flush();
            const newKeys = grantsArr().filter((g: any) => !g0.has(g.key)).map((g: any) => g.key);
            const r1: any = res(); const d: any = {}; for (const k of Object.keys(r1)) if (JSON.stringify(r1[k]) !== JSON.stringify(r0[k])) d[k] = [r0[k], r1[k]];
            out[name + '#grants'] = newKeys; out[name + '#delta'] = d;
        };
        // ① 登入：LobbyScene._claimDailySubsidy（每次大廳載入一次；這裡重置旗標＝重新開大廳）
        await step('login', () => { scene._subsidySettled = false; scene._openingUiReady = true; scene._isOpeningInProgress = () => false; scene._claimDailySubsidy(); return 'ok'; });
        // ② 街訪：模組記憶重置＝重開遊戲，再走正式 claimStreetFirstVisitReward
        await step('street', () => { SE.resetStreetFirstVisitMemory(); return SE.claimStreetFirstVisitReward(services().api); });
        // ③ 年末：歲末賞賜補送（正式 retryYearEndReward；典禮頁 claimYearEndCeremonyReward 未走）
        await step('yearEndRetry', () => LSP.retryYearEndReward({ panelT: (_k: string, d: string) => d } as any));
        // ④ 抽卡：正式 _rollDestinyRound（reward.roll + POOL_DESTINY）；只在第一次真抽，之後同鍵重送
        if (first && !five.rollArgs) {
            await step('roll', async () => {
                const before = grantsArr().map((g: any) => g.key);
                const ids = await scene._rollDestinyRound();
                const k = grantsArr().map((g: any) => g.key).find((k: string) => !before.includes(k) && /^opening:destiny:/.test(k));
                five.rollArgs = k ? { poolId: 'POOL_DESTINY', count: 1, grantKey: k, source: { kind: 'opening', ref: 'destiny' } } : null;
                five.rollIds = ids;
                return ids;
            });
        } else if (five.rollArgs) {
            await step('rollReplay(same key)', async () => {
                const raw = data('data/gacha-reward-pools');
                const { buildRewardPools } = require('../assets/scripts/shared/reward/RewardRoster');
                services().setGachaRewardPools(buildRewardPools(raw, scene._compactRoster()));
                services().bindGeneralGrantHost({ resolve: (id: string) => scene._cloneGeneralById(id), enroll: () => ({ duplicate: false }) });
                try { return await services().api.cmd('reward.roll', five.rollArgs); } finally { services().setGachaRewardPools(null); services().bindGeneralGrantHost(null); }
            });
        }
        // ⑤ 兌換：正式 exchangeSupportCard；第一次取第一張卡，之後同卡再兌一次（應擋下，不扣點）
        if (first && !five.exchangeCard) five.exchangeCard = (data('data/academy-support-cards').cards ?? [])[0]?.cardId ?? null;
        // 正式啟動流程（ServiceLoader L968 loadSafe SUPPORT_CARDS_JSON）：支援卡表沒載入時照載；教官池展開要帶 supportCardItemMembers（LobbyScene L13215）
        const bindPools = () => {
            const sl: any = services();
            if (!sl.supportCardsConfig().cards.length) { sl.supportCards = require('../assets/scripts/shared/support/SupportCardConfig').normalizeSupportCards(data('data/academy-support-cards')); sl.applyItemConfig?.(); }
            const { buildRewardPools } = require('../assets/scripts/shared/reward/RewardRoster');
            const items = require('../assets/scripts/core/gacha/SupportCardGachaView').supportCardItemMembers(sl.supportCardsConfig().cards);
            services().setGachaRewardPools(buildRewardPools(data('data/gacha-reward-pools'), scene._compactRoster(), items));
            services().bindGeneralGrantHost({ resolve: (id: string) => scene._cloneGeneralById(id), enroll: () => ({ duplicate: false }) });
        };
        const unbindPools = () => { services().setGachaRewardPools(null); services().bindGeneralGrantHost(null); };
        bindPools();
        out.exchangePity = await pityQ();
        // ⑥ 付費抽（正式路徑：RewardGachaPort.pull）；錢包權威照 ServiceLoader 綁；券用替身補 200（開局禮包來源未驗）
        const port = () => {
            const sl: any = services();
            const RG = require('../assets/scripts/core/gacha/RewardGachaPull');
            const { legacyPoolIdsOf, currencyPoolIdsOf } = require('../assets/scripts/shared/reward/RewardRoster');
            const raw = data('data/gacha-reward-pools');
            const { findSupportCard } = require('../assets/scripts/shared/support/SupportCardConfig');
            const host = { resolveGeneral: (id: string) => scene._cloneGeneralById(id), resolveSupportCard: (id: string) => findSupportCard(sl.supportCardsConfig(), id), holdActionSaves: () => sl.session.holdActionSaves(), afterPull: () => undefined };
            return new RG.RewardGachaPort(services().api, legacyPoolIdsOf(raw), host, Date.now, true).withCurrencyPools(currencyPoolIdsOf(raw));
        };
        const bindWallet = () => { const { GachaWalletPort } = require('../assets/scripts/core/api/localserver/GachaWalletPort'); services().bindWalletAuthority(new GachaWalletPort(scene._localGachaService)); };
        if (first && !five.paidKeys) {
            await step('paidGacha', async () => {
                bindWallet();
                const L = scene._localGachaService;
                const before = L.getCurrencyAmount('mentorTickets');
                L.grantCurrency('mentorTickets', 200); // 替身：券來源未驗
                five.paidKeys = []; let fail = 0; let firstErr: string | null = null;
                const pp = port();
                for (let i = 0; i < 200; i++) {
                    try { await pp.pull({ poolId: 'mentor-pool', count: 1, currency: 'mentorTickets' as any, cost: 1, requestId: `walk${i}` }); five.paidKeys.push(`walk${i}`); }
                    catch (e: any) { fail++; firstErr = firstErr ?? String(e.message ?? e).slice(0, 160); }
                }
                return { before, granted: 200, pulls: five.paidKeys.length, fail, firstErr, ticketsAfter: L.getCurrencyAmount('mentorTickets') };
            });
        } else if (five.paidKeys?.length) {
            await step('paidReplay(same requestId walk199)', async () => { bindWallet(); await port().pull({ poolId: 'mentor-pool', count: 1, currency: 'mentorTickets' as any, cost: 1, requestId: 'walk199' }); return 'ok'; });
        }
        if (five.exchangeCard) {
            const pb = await pityQ();
            await step('exchange', () => SX.exchangeSupportCard(services().api, five.exchangeCard));
            out.exchangePityDelta = [pb, await pityQ()];
        }
        unbindPools();
        await services().session.save();
        return out;
    };
    const heirLog: string[] = [];
    const heir = () => session.roster.find((g: any) => g.id === 'child_first_year_entrusted') as any;

    const playSeason = async () => {
        const { currentYear: Y, currentSeason: S } = session.gameTime;
        const rec: any = { y: Y, s: S, start: res(), can: [], done: [], blocked: [], events: [], battles: [] };
        const gk0 = new Set(grantsArr().map((g: any) => g.key));
        seasons.push(rec);
        events.length = 0; toasts.length = 0; modals.length = 0;
        session.syncYear1Goals?.();
        const can = (name: string) => rec.can.push(name);

        // 大街認識少年（改造流程第一年春）
        if (FY && Y === 1 && S === 1) {
            const P = require('../assets/scripts/ui/coreux/FirstYearMeetPage');
            const before = events.length;
            for (let i = 0; i < 2; i++) { try { await P.playStreetYouthMeet({ isValid: true, getChildByName: () => null }); } catch (e: any) { errors.push('meet ' + e.message); } await flush(); }
            if (events.length > before) { can('大街相遇'); rec.done.push('大街相遇'); }
        }
        // 內政
        if (MODE === 'A') {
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
        if (MODE === 'A') {
            const lead = session.leadGeneralId ?? session.roster[0]?.id;
            const sB = silver();
            try {
                const r: any = desk().work({ venueId: 'mkt_guild', worker: { generalId: lead, personality: 'Loyal', levelOf: () => 0 }, seasonKey: seasonKeyOf(Y, S) });
                rec.errandPaid = silver() - sB;
                if (r?.ok) { can('行會雜差'); rec.done.push('行會雜差'); } else rec.blocked.push('雜差:' + r?.reason);
            } catch (e: any) { errors.push('errand ' + e.message); }
        }
        // 手藝修習
        if (MODE === 'A') {
            const who = session.roster.find((g: any) => g.id === session.leadGeneralId) ?? session.roster[0];
            try {
                const r: any = session.applyLifeSkillPractice(who.id, 'smithing', { game: 'smithing', outcome: 'success', bonusRatio: 1, exp: 3 });
                if (r.ok) { can('手藝修習'); rec.done.push('手藝修習'); } else rec.blocked.push('修習:' + r.reason);
            } catch (e: any) { errors.push('practice ' + e.message); }
        }
        // 金幣招募
        if (MODE === 'A' && scene._localGachaService.getCurrencyAmount('gold') >= 500) {
            can('金幣招募');
            try { const r = await scene._localGachaService.performGoldSummon(1, generals); rec.done.push('招募:' + r.map((x: any) => x.name ?? x.generalId).join(',')); await session.save(); }
            catch (e: any) { rec.blocked.push('招募:' + String(e.message).slice(0, 80)); }
        }
        if (MODE === 'A' && scene._localGachaService.getCurrencyAmount('tickets') >= 1) {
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
        if (MODE === 'A') {
            const offer = session.matchmakerOffer();
            const men = adults().filter((g: any) => g.gender === '男').length;
            const women = adults().filter((g: any) => g.gender === '女').length;
            if (offer.open && offer.remaining > 0 && offer.candidates.length) {
                can('媒人說親');
                if (S === 1 && (men === 0 || women < 2)) { const r: any = session.enrollMatchmakerSpouse(0); if (r.ok) rec.done.push('媒人說親'); else rec.blocked.push('媒人:' + r.reason); }
            }
        }
        // 結緣
        if (MODE === 'A') {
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
            else { const r: any = await session.chooseGrasp(require('../assets/scripts/core/systems/LineageMilestones').GRASP_ITEMS[0].id); rec.done.push('抓周:' + (r.ok ? m.generalName : r.reason)); if (!r.ok) break; }
        }
        // 學府（春季送一位）
        {
            const probe = await makeAcademy([]);
            const list = academyCandidates(probe.ctrl);
            if (MODE === 'A' && list.length && !session.isAcademyActive && session.itemCount(ADMISSION_TOKEN_ID) > 0 && !(FY && Y === 1)) {
                can('送學府');
                if (enrolledYear !== Y) { enrolledYear = Y; await playAcademy(rec); }
            }
        }
        // 任務牆派遣（委任；一季只派一張）
        if (MODE === 'A') try {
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
        if (MODE === 'A') {
            const r: any = session.orderTerritoryUpgrade((n: number) => scene._localGachaService.spendCurrency('gold', n));
            if (r.ok) { can('領地升級'); rec.done.push('領地升級' + r.targetLevel); await session.save(); }
        }
        // 出征（子嗣能上陣時，走「選主將」服務讓他帶隊）
        {
            const heir = session.getSortieGenerals().find((g: any) => isNextGen(g.id));
            if (MODE === 'A' && heir && session.leadGeneralId !== heir.id && await session.setLeadGeneral(heir.id)) rec.done.push('主將改子嗣:' + heir.name);
        }
        const next = stageOpen();
        if (session.getSortieGenerals().length > 0) {
            can(next ? '出征新關' : '重打舊關');
        }
        const inSchool = session.isAcademyActive;
        // 有新關就打新關；沒有新關時，子嗣能上陣且今年還沒上過就重打一場（驗「下一代上戰場」）
        const heirDue = MODE === 'A' && isNextGen(session.leadGeneralId ?? '') && !heirBattles.some((h) => h.y === Y);
        const gateDue = !!session.seasonGateStageId?.();
        if ((MODE === 'A' ? (next || heirDue) : gateDue) && !inSchool) {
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
        // r58 必做項（A/B 都做）：第一季真抽、真兌；之後各季登入／街訪／年末，抽卡與兌換同鍵重送
        rec.fiveMain = await fiveItems('main', Y === 1 && S === 1);
        // 託付的孩子：每季記年齡、能不能送學府、能不能編隊出戰
        const h = heir();
        if (h) {
            const { ctrl } = await makeAcademy([]);
            const check = session.checkDeployable(h.id);
            rec.heir = { why: check.reasons, vit: h.vitality ?? null, age: h.age, grad: !!(h.graduationRing || h.graduationRating || h.academyGradSettled), inEnrollList: ctrl.enrollChildren().some((c: any) => c.id === h.id), deployable: session.getDeployableGenerals().some((g: any) => g.id === h.id), lead: session.leadGeneralId === h.id };
            heirLog.push(`Y${Y}S${S} ${h.name} age=${rec.heir.age} 名單=${rec.heir.inEnrollList} 可出戰=${rec.heir.deployable} 結業=${rec.heir.grad} 領隊=${rec.heir.lead}`);
        }
        // ── 換季（真入口；守城／季節關卡在裡面處理） ──
        const before = session.gameTime.totalSeasonsElapsed;
        let lastWhy = '';
        for (let attempt = 0; attempt < 6 && session.gameTime.totalSeasonsElapsed === before; attempt++) {
            launched.length = 0; modals.length = 0;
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
        rec.end2 = { food: session.military.food, troops: session.military.cityTroops };
        rec.grantsNew = grantsArr().filter((g: any) => !gk0.has(g.key)).map((g: any) => ({ key: g.key, kind: g.kind, refId: g.refId, result: stable(g.result ?? {}).slice(0, 160) }));
        rec.roster = session.roster.length;
        rec.deployable = session.getDeployableGenerals().length;
        log(`Y${Y}S${S}`, rec.can, rec.done, rec.blocked, rec.end);
        if (session.gameTime.totalSeasonsElapsed === before) return `Y${Y}S${S} 換季沒有前進：${lastWhy}；errors=${errors.slice(-3).join(' | ')}`;
        if (rec.stuckAcademy) return `Y${Y}S${S} ${rec.stuckAcademy}`;
        return null;
    };

    // ── 分支：季末存檔 X → B（重觸發本季領獎入口 → 推下一季）與 A（直接推下一季） ──
    const captureCtl = () => ({ tick: clock.t, battleSeed, lastBattle, born: [...born], heirBattles: [...heirBattles], enrolledYear, five: JSON.parse(JSON.stringify(five)) });
    const restoreCtl = (c: any) => {
        clock.t = c.tick; battleSeed = c.battleSeed; lastBattle = c.lastBattle;
        born.length = 0; born.push(...c.born); heirBattles.length = 0; heirBattles.push(...c.heirBattles); enrolledYear = c.enrolledYear;
        for (const k of Object.keys(five)) delete (five as any)[k];
        Object.assign(five, JSON.parse(JSON.stringify(c.five)));
    };
    const snapOf = (): any => JSON.parse(JSON.stringify(session.createSnapshot(new Date(0))));
    const restoreSnap = async (X: any, C: any) => { restoreCtl(C); await session.applySnapshot(JSON.parse(JSON.stringify(X))); session.setRandomSource(rand); };
    const stateOf = () => {
        const g = grantsArr().map((x: any) => ({ key: x.key, kind: x.kind, refId: x.refId, result: stable(x.result ?? {}) }));
        const w: any = res();
        return { grants: g, ...w, morale: session.cityMorale, food: session.military.food, troops: session.military.cityTroops, year: session.gameTime.currentYear, season: session.gameTime.currentSeason };
    };
    const diffState = (a: any, b: any): string[] => {
        const out: string[] = [];
        const ka = new Map(a.grants.map((g: any) => [g.key + '|' + g.kind, g]));
        const kb = new Map(b.grants.map((g: any) => [g.key + '|' + g.kind, g]));
        for (const k of ka.keys()) if (!kb.has(k)) out.push('只在 A 有 grant ' + k);
        for (const k of kb.keys()) if (!ka.has(k)) out.push('只在 B 有 grant ' + k);
        for (const k of ka.keys()) if (kb.has(k) && JSON.stringify(ka.get(k)) !== JSON.stringify(kb.get(k))) out.push('grant 內容不同 ' + k);
        if (a.grants.length !== b.grants.length) out.push(`grant 筆數 ${a.grants.length} vs ${b.grants.length}`);
        for (const k of Object.keys(a)) if (k !== 'grants' && JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(`${k}: ${JSON.stringify(a[k])} vs ${JSON.stringify(b[k])}`);
        return out;
    };
    const timedPlay = async (): Promise<string | null> => {
        let timer: any;
        const yy = session.gameTime.currentYear;
        return await Promise.race([playSeason(), new Promise<string>((r) => { timer = setTimeout(() => r(`Y${yy} 單季超過 90 秒沒有回應`), 90000); })]).finally(() => clearTimeout(timer)) as any;
    };
    const retriggerAll = async (preG: any[]): Promise<Record<string, string>> => {
        const trig: Record<string, string> = {};
        const at = async (name: string, fn: () => any) => { try { const r = await fn(); trig[name] = r === undefined ? 'ok' : (JSON.stringify(r) ?? 'ok').slice(0, 100); } catch (e: any) { trig[name] = 'ERR ' + String(e.message ?? e).slice(0, 100); } await flush(); };
        await at('dailySubsidy', () => session.claimDailySubsidy(Date.now(), res().gold, (n: number) => scene._localGachaService.grantCurrency('gold', n)));
        await at('loginMakeup', () => (session as any)._claimLoginMakeup());
        await at('firstBattleTickets', () => (session as any)._claimFirstBattleTickets());
        await at('partingGifts', () => (session as any)._flushPartingGifts());
        await at('milestoneNotes', () => (session as any)._claimMilestoneNotes([]));
        await at('amiFinish', () => session.finishAmiLetters());
        if (lastBattle) await at('battleReplay(same claimId)', () => session.recordBattle(lastBattle.ids, lastBattle.result, lastBattle.opts));
        for (const g of preG.filter((x: any) => x.kind === 'bundle')) await at('replay:' + g.key, () => services().api.cmd('reward.claim', { bundleId: g.refId, grantKey: g.key, source: { kind: 'replay', ref: g.key } } as any));
        for (const g of preG.filter((x: any) => x.kind === 'pool')) await at('replayPool:' + g.key, () => services().api.cmd('reward.roll', { poolId: g.refId, count: 1, grantKey: g.key, source: { kind: 'replay', ref: g.key } } as any));
        await at('fiveReplay', () => fiveItems('re', false));
        await at('storyAgain', seeStories);
        return trig;
    };
    const forks: any[] = [];
    const fork = async (): Promise<{ stA: string | null; stB: string | null }> => {
        await session.save();
        const X = snapOf(); const C = captureCtl();
        const seedN = 5000 + forks.length * 7;
        await restoreSnap(X, C);
        const fidelity = stable(snapOf()) === stable(X);
        const SX = stateOf();
        // B：本季領獎入口全部重觸發 → 推下一季
        // 「本季所有領獎入口」：只重送上一季（剛結束的那季）新增的 grant 鍵
        const lastRec = seasons[seasons.length - 1];
        const keysNow = new Set((lastRec?.grantsNew ?? []).map((g: any) => g.key));
        const trigB = await retriggerAll(grantsArr().filter((g: any) => keysNow.has(g.key)));
        const SXT = stateOf();
        const trigDiff = diffState(SX, SXT);
        const n0 = seasons.length;
        reseed(seedN); session.setRandomSource(rand);
        const stB = await timedPlay();
        const EB = stateOf();
        const recB = seasons.splice(n0)[0] ?? null;
        // A：讀回 X → 直接推下一季（主線）
        await restoreSnap(X, C);
        reseed(seedN); session.setRandomSource(rand);
        const stA = await timedPlay();
        const EA = stateOf();
        const recA = seasons[seasons.length - 1];
        const diff = diffState(EA, EB);
        forks.push({
            at: `Y${recA?.y ?? '?'}S${recA?.s ?? '?'}`, restoreFidelity: fidelity, retriggerDiff: trigDiff, trigB, diff,
            A: { stuck: stA, done: recA?.done ?? [], grantsNew: recA?.grantsNew ?? [], end: EA },
            B: { stuck: stB, done: recB?.done ?? [], grantsNew: recB?.grantsNew ?? [], end: EB },
        });
        return { stA, stB };
    };

    let guard = 0;
    try {
        stuck = await timedPlay();
        while (!stuck && session.gameTime.currentYear <= YEARS && guard++ < YEARS * 4 + 8) {
            const f2 = await fork();
            stuck = f2.stA ?? (f2.stB ? `分支B卡住：${f2.stB}` : null);
        }
    } catch (e: any) { stuck = `腳本例外 ${String(e.stack ?? e).slice(0, 600)}`; }

    const family = session.roster.filter((g: any) => isNextGen(g.id)).map((g: any) => ({ id: g.id, name: g.name, age: g.age, check: session.checkSortieDeployable(g.id), rating: g.graduationRating ?? null }));
    const map = MAP ? { on: require('../assets/scripts/core/world/CityStartOwners').worldTableOn(), invasions, warsOnPlayer: mapWarsOnPlayer, lordWars: session.peekLordWorldWars().length, rel: process.env.TEN_REL || null } : undefined;

    return { forks, mode: MODE, seed: process.env.TEN_SEED || '20261227', map, heirLog, fy: FY, years: YEARS, reached: { ...session.gameTime }, stuck, seasons, born: family, bornCount: born.length, heirBattles, newIds: session.roster.filter((g: any) => !startIds.has(g.id)).length, errors: errors.slice(0, 60), shortcuts: SHORTCUTS };
}

if (require.main === module) {
    playTwoYearWalk().then((r) => {
        if (OUT) writeFileSync(OUT, JSON.stringify(r));
        const bad = r.forks.filter((f: any) => f.diff.length || f.retriggerDiff.length || !f.restoreFidelity).length;
        process.stdout.write(`TEN fy=${r.fy} reached=Y${r.reached.currentYear}S${r.reached.currentSeason} seasons=${r.seasons.length} forks=${r.forks.length} forkDiffs=${bad} stuck=${r.stuck} born=${r.bornCount} heirBattles=${r.heirBattles.length} errors=${r.errors.length}\n`);
        process.exit(0);
    }).catch((e) => { process.stderr.write(String(e.stack)); process.exit(1); });
}
