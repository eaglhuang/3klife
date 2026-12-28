/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
/** 親自指揮整段接線：征伐頁 → 編制頁確認 → 進場參數 → 戰場取關卡 → 結算占城；中斷撿回與取消不殘留。真 GameSession，畫面是替身。 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { director } from 'cc';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { BattleResumeRecorder } from '../assets/scripts/battle/views/BattleResumeSession';
import { loadEncounter, setRuntimeEncounter } from '../assets/scripts/battle/views/BattleSceneLoader';
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { ServiceLoader, services } from '../assets/scripts/core/managers/ServiceLoader';
import { GeneralUnit, type GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { BloodlineGraph } from '../assets/scripts/core/services/BloodlineGraph';
import { BATTLE_RESUME_KEY } from '../assets/scripts/core/systems/BattleResume';
import { configureFirstYearFlow } from '../assets/scripts/core/systems/FirstYearFlow';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { formatTallyLine } from '../assets/scripts/core/systems/TallyLineSpec';
import { campaignSortiesUsed } from '../assets/scripts/core/systems/RivalCampaignQuota';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { SortieLoadoutGate, type EncounterConfig, type IBattleEntryParams } from '../assets/scripts/shared/BattleEntryParams';
import { campaignHostOf, type LobbyRivalContext } from '../assets/scripts/ui/scenes/lobby/LobbyRivalModel';
import { assert, TestSuite } from './TestRunner';

const readData = (path: string): any => JSON.parse(readFileSync(join(__dirname, '../assets/resources', `${path}.json`), 'utf8'));
const generals = readData('data/generals') as GeneralConfig[];
const encounters = readData('data/encounters').encounters as EncounterConfig[];
const ORDINARY = encounters.find((e) => !(e as any).chainId && e.battleKind !== 'siege') ?? encounters[0];

interface Rig { session: any; scene: any; page: any; opened: () => number; command(nationId: string): Promise<void>; data: Map<string, string> }

function override(host: any, key: string, value: unknown): () => void {
    const before = Object.getOwnPropertyDescriptor(host, key);
    Object.defineProperty(host, key, { value, configurable: true, writable: true });
    return () => { if (before) Object.defineProperty(host, key, before); else delete host[key]; };
}

/** 真的服務容器與新存檔；大廳與征伐頁用原型接上真方法，只換掉畫面 */
async function withRig(run: (rig: Rig) => Promise<void>, mapOn = true): Promise<void> {
    const holder = ServiceLoader as any;
    const previous = holder.instance;
    holder.instance = null;
    BloodlineGraph.getInstance().clear();
    configureFirstYearFlow({ firstYearRework: false });
    setWorldTableOnForTest(mapOn);
    setBattleResumeOverride(true);
    setPreviewUrlSwitches(true);
    const data = new Map<string, string>();
    const undo = [
        override(director, 'loadScene', () => true),
        override(globalThis, 'location', { search: '?personalSortie=1' }),
        override(globalThis, 'localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } }),
    ];
    try {
        const s = services();
        s.useEphemeralStorage();
        s.initialize();
        (s.resource as any).loadJson = async (path: string) => readData(path);
        await s.session.startNewGameWithStarters(5, generals, { beautyGeneralId: 'diao-chan' });
        const session = s.session as any;
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const { CampaignPage } = require('../assets/scripts/ui/coreux/CampaignPage');
        let opened = 0;
        const scene = Object.create(LobbyScene.prototype, { _encounters: { value: [ORDINARY] } });
        Object.assign(scene, {
            _yearEndPrep: null, _lordWarPrep: null, _sortieFromBattleEntry: false, _loadoutGate: new SortieLoadoutGate(), _quickOffer: null,
            _generals: generals, _rivalWire: { closeAll: () => undefined },
            _sortie: { open: () => { opened += 1; }, recommend: async () => undefined, getView: () => ({}) }, _sortieHost: { node: { active: false } },
            _bringNodeToFront: () => undefined, _ensureWeatherSeasonTable: async () => undefined, _resolveEncounterWeather: () => 'clear',
            _resolveSceneGambit: async () => undefined, _askScoutBeforeSortie: async () => true, _askLordDefense: () => false,
            _seasonLockedNextHint: () => '',
        });
        const ctx = {
            node: null, session: () => session, lookup: (k: string) => k, bringToFront: () => undefined, nameOf: (id: string) => id,
            gold: () => 0, spendGold: () => true, grantGold: () => undefined, random: () => 0.5, openDomestic: () => undefined, refresh: () => undefined,
            commandSortie: (nationId: string) => scene._startPersonalSortie(nationId),
        } as unknown as LobbyRivalContext;
        const clock = { now: 1000 };
        const page = Object.create(CampaignPage.prototype);
        const command = async (nationId: string): Promise<void> => {
            Object.assign(page, {
                _host: campaignHostOf(ctx, () => undefined), _t: (k: string) => k, _confirmOpenedAt: 0, _now: () => clock.now, _busy: false,
                _drag: { dragged: false }, _confirming: false, _page: { render: () => undefined }, _selected: nationId, _wanted: 'sortie', _result: null, node: { active: true },
            });
            page._act('main');
            assert.isTrue(page._confirming, '出征確認窗要開');
            clock.now += 600;
            page._act('alt');
            for (let i = 0; page._busy && i < 200; i++) await new Promise((r) => setTimeout(r, 1));
        };
        await run({ session, scene, page, opened: () => opened, command, data });
    } finally {
        setRuntimeEncounter(undefined);
        undo.forEach((f) => f());
        setPreviewUrlSwitches(false);
        setBattleResumeOverride(null);
        setWorldTableOnForTest(null);
        configureFirstYearFlow(null);
        holder.instance = previous;
        BloodlineGraph.getInstance().clear();
    }
}

const enemyOf = (session: any): string => session.rivals.nations.find((n: any) => !n.fallen && session.planPersonalSortie(n.id)).id;
const owner = (session: any, cityId: string): string => session._sortieCities()[cityId].ownerId;
const used = (session: any): number => campaignSortiesUsed(session.rivals, session.gameTime.totalSeasonsElapsed);

/** 編制頁按「確認」，等到換場景；回傳交給戰場的參數 */
async function confirm(rig: Rig): Promise<IBattleEntryParams> {
    const scenes = services().scene as any;
    scenes.sceneData = undefined;
    rig.scene._confirmSortieSetup();
    for (let i = 0; !scenes.getTargetScene().data && i < 300; i++) await new Promise((r) => setTimeout(r, 1));
    assert.isTrue(!!scenes.getTargetScene().data, '按確認後要進戰場');
    return scenes.getTargetScene().data;
}

/** 戰場端的入口：從場景資料取參數並登記關卡 */
function enterBattleScene(): IBattleEntryParams {
    const { BattleScene } = require('../assets/scripts/battle/views/BattleScene');
    return Object.create(BattleScene.prototype)._resolveBattleParams();
}

const unit = (id: string, faction: Faction): GeneralUnit => new GeneralUnit({
    id, name: id, faction, hp: 3000, maxSp: 100, initialSp: 100, str: 70, int: 80, lea: 80,
    skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics', tacticSlots: [],
} as any);

function newCtrl(params: IBattleEntryParams): BattleController {
    const ctrl = new BattleController();
    ctrl.initBattle(unit(params.playerGeneralId, Faction.Player), unit(params.enemyGeneralId, Faction.Enemy));
    ctrl.publishEnemyIntent();
    return ctrl;
}

/** 真的結算橋接（_settleRosterBattle → recordBattle）；只跳過結算畫面 */
async function settle(params: IBattleEntryParams, seed: number): Promise<void> {
    const { BattleUIBridge, createBattleSceneContext } = require('../assets/scripts/battle/views/BattleUIBridge');
    const ctrl = newCtrl(params);
    (ctrl as any).finishSortie = () => ({ lostTroops: 0, foodSpent: 0, troopsDeployed: 0, troopsReturned: 0 });
    const ctx = createBattleSceneContext();
    Object.assign(ctx, { ctrl, pg: ctrl.state.playerGeneral, eg: ctrl.state.enemyGeneral, encounterId: params.encounterId, personalSortie: params.runtimeEncounter?.personalSortie });
    const bridge = new BattleUIBridge(ctx, {});
    bridge.battleRewardSeed = seed;
    bridge._lastEndedPayload = { result: 'player-win', retreated: false };
    bridge._settleRosterBattle('player-win');
    for (let i = 0; services().session.lastBattleClaimId !== `battle-${seed}` && i < 300; i++) await new Promise((r) => setTimeout(r, 1));
    await new Promise((r) => setTimeout(r, 40));
}

export function createPersonalSortieWireSuite(): TestSuite {
    const suite = new TestSuite('PersonalSortieWire 親自指揮整段接線');

    for (const mapOn of [true, false]) suite.test(`按「親自指揮」→ 編制確認 → 戰場 → 結算占城（大地圖${mapOn ? '開' : '關'}）`, () => withRig(async (rig) => {
        const { session, scene } = rig;
        const nationId = enemyOf(session);
        const plan = session.planPersonalSortie(nationId) as EncounterConfig;
        await rig.command(nationId);
        assert.equals(1, rig.opened(), '先停在編制頁');
        assert.equals(plan.id, scene._yearEndPrep.id);
        assert.equals(0, used(session), '還沒打不扣次數');

        const sent = await confirm(rig);
        assert.equals(plan.id, sent.encounterId);
        assert.equals(JSON.stringify(plan.personalSortie), JSON.stringify(sent.runtimeEncounter?.personalSortie));
        assert.isTrue(sent.tutorial === false && scene._yearEndPrep === null);

        const params = enterBattleScene();
        const loaded = await loadEncounter(params.encounterId);
        assert.equals(JSON.stringify({ ...plan, name: '' }), JSON.stringify({ ...loaded, name: '' }));
        assert.equals(plan.enemyGeneralId, params.enemyGeneralId);

        const { cityId } = plan.personalSortie!;
        assert.equals(nationId, owner(session, cityId));
        await settle(params, 501);
        assert.equals('player', owner(session, cityId));
        assert.equals(1, used(session));
        assert.isFalse(session.clearedStageIds.includes(plan.id));
    }, mapOn));

    suite.test('結算明細的劇本句：名字填對位置，沒有參數的句子不丟例外', () => withRig(async () => {
        const { BattleUIBridge, createBattleSceneContext } = require('../assets/scripts/battle/views/BattleUIBridge');
        const tr = new BattleUIBridge(createBattleSceneContext(), {})._tallyTranslate;
        assert.equals('張飛 單挑落敗被斬，戰歿沙場。', formatTallyLine({ key: 'SCRIPT_DUEL_FALLEN', args: ['張飛'] }, tr));
        assert.equals('張飛被曹操擒獲，遭關押。', formatTallyLine({ key: 'SCRIPT_CAPTURE_IMPRISONED', args: ['張飛', '曹操'] }, tr));
        assert.isTrue(typeof formatTallyLine({ key: 'UI_SPIRIT_HERO_FALLEN', args: [] }, tr) === 'string');
    }));

    suite.test('中斷撿回：暫存帶著整份關卡，重開後找得到、接得上，打完只算一次', () => withRig(async (rig) => {
        const { session, scene, data } = rig;
        await rig.command(enemyOf(session));
        const params = await confirm(rig);
        const recorder = new BattleResumeRecorder(params as any, false);
        const ctrl = newCtrl(params);
        assert.isTrue(recorder.ready(ctrl, 777));
        ctrl.tryDeployTroop(TroopType.Cavalry, 1);
        ctrl.resolvePlayerTurn();
        ctrl.resolveEnemyTurn();
        ctrl.finalizeEnemyTurn();
        const held = JSON.parse(data.get(BATTLE_RESUME_KEY)!);
        assert.equals(JSON.stringify(params.runtimeEncounter), JSON.stringify(held.entry.runtimeEncounter));

        // 關頁重開：登記的關卡與場景資料都沒了
        setRuntimeEncounter(undefined);
        (services().scene as any).sceneData = undefined;
        assert.isTrue(!(await loadEncounter(params.encounterId)), '沒登記就找不到');
        assert.equals('entered', await scene._unfinishedGate());
        const back = enterBattleScene();
        assert.equals(JSON.stringify(params.runtimeEncounter), JSON.stringify(await loadEncounter(back.encounterId)));
        const again = new BattleResumeRecorder(back as any, false);
        assert.isTrue(!!again.resuming);
        assert.isTrue(again.ready(newCtrl(back), again.rewardSeed!), '重播對得上');
        assert.equals(0, used(session));
        await settle(back, 777);
        assert.equals(1, used(session));
        assert.equals('player', owner(session, params.runtimeEncounter!.personalSortie!.cityId));
        // 沒清乾淨的暫存也不會再接一次
        data.set(BATTLE_RESUME_KEY, JSON.stringify(held));
        assert.equals('free', await scene._unfinishedGate());
    }));

    suite.test('取消編制後打一般關卡：不帶上一場的親自指揮設定、不扣次數', () => withRig(async (rig) => {
        const { session, scene } = rig;
        await rig.command(enemyOf(session));
        const planned = scene._yearEndPrep.id;
        scene._cancelSortieSetup();
        assert.isTrue(scene._yearEndPrep === null && !scene._loadoutGate.confirmed);
        await ordinary(rig, planned);
        assert.equals(0, used(session));
    }));

    suite.test('打完親自指揮再打一般關卡：關卡與結算都不殘留', () => withRig(async (rig) => {
        const { session } = rig;
        await rig.command(enemyOf(session));
        await confirm(rig);
        const params = enterBattleScene();
        await settle(params, 601);
        const world = JSON.stringify(session.rivals);
        await settle(await ordinary(rig, params.encounterId), 602);
        assert.equals(world, JSON.stringify(session.rivals), '一般關卡不動天下');
    }));

    suite.test('確認時被上一場戰果擋在大廳：親自指揮的準備不留著', () => withRig(async (rig) => {
        const { session, scene } = rig;
        await rig.command(enemyOf(session));
        const planned = scene._yearEndPrep.id;
        scene._unfinishedGate = async () => 'held';
        scene._confirmSortieSetup();
        await new Promise((r) => setTimeout(r, 20));
        delete scene._unfinishedGate;
        assert.isTrue(scene._yearEndPrep === null && !scene._loadoutGate.confirmed);
        await ordinary(rig, planned);
    }));

    return suite;
}

/** 按「出戰」→ 編制 → 確認，打一般關卡 */
async function ordinary(rig: Rig, planned: string): Promise<IBattleEntryParams> {
    rig.scene._chooseSortieMode();
    await new Promise((r) => setTimeout(r, 5));
    const sent = await confirm(rig);
    assert.equals(ORDINARY.id, sent.encounterId);
    assert.isTrue(sent.runtimeEncounter === undefined);
    const params = enterBattleScene();
    assert.equals(ORDINARY.id, (await loadEncounter(params.encounterId))?.id);
    assert.isTrue(!(await loadEncounter(planned)), '上一場的關卡已清掉');
    return params;
}
