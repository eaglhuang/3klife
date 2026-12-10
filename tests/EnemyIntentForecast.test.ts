/**
 * EnemyIntentForecast.test.ts — 敵方下一手預告（PROG-2-11205）
 *
 * 分段準度、研判文字，以及預告只是推估、完全不影響敵軍決策。
 */
import { EVENT_NAMES, Faction } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import {
    DEFAULT_ENEMY_INTENT_CONFIG,
    enemyIntentChipRect,
    enemyIntentChipText,
    enemyIntentText,
    forecastEnemyLanes,
    parseEnemyIntentConfig,
    pickEnemyIntentAdvisor,
    resolveEnemyIntentBand,
} from '../assets/scripts/battle/shared/EnemyIntentForecast';
import { BATTLE_BANNER_LAYOUT, type RatioRect } from '../assets/scripts/core/data/BattleBannerLayoutData';
import { reservedHits } from '../assets/scripts/core/systems/BannerPlacement';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { TestSuite, assert } from './TestRunner';
import { readFileSync } from 'fs';
import { join } from 'path';

const ALL_LANES = [0, 1, 2, 3, 4];

function forecast(advisorInt: number, turn: number, plannedLanes: number[] = [3]) {
    return forecastEnemyLanes({ plannedLanes, candidateLanes: ALL_LANES, advisorInt, turn, salt: 'e' });
}

function hitCount(advisorInt: number): number {
    let hits = 0;
    for (let turn = 1; turn <= 1000; turn++) if (forecast(advisorInt, turn).lanes[0] === 3) hits++;
    return hits;
}

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 100000, maxSp: 100, initialSp: 100, str: 60, int: 90, lea: 90,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics', tacticSlots: [],
    });
}

type Payload = { turn: number; lanes: number[] } | null;

function battle(tutorial = false): { ctrl: BattleController; events: Payload[]; off: () => void } {
    services().initialize();
    services().session.setRandomSource(() => 0.4);
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
    ctrl.tutorialBattle = tutorial;
    const events: Payload[] = [];
    const off = services().event.on(EVENT_NAMES.EnemyIntentChanged, (data: Payload) => { events.push(data); });
    return { ctrl, events, off };
}

/** 跑數回合，回傳每回合敵軍清單與存檔亂數源的取用次數；withIntent=false 時整個關掉預告 */
function playEnemyTurns(withIntent: boolean): { log: string[]; draws: number } {
    services().initialize();
    let seed = 7;
    let draws = 0;
    services().session.setRandomSource(() => {
        draws++;
        return (seed = (seed * 9301 + 49297) % 233280) / 233280;
    });
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy), undefined, undefined, undefined, 'normal', 2);
    if (!withIntent) ctrl.publishEnemyIntent = () => null;
    ctrl.placeGeneralOnBoard(2, 2);
    const log: string[] = [];
    for (let turn = 0; turn < 6; turn++) {
        for (let i = 0; i < 3; i++) ctrl.publishEnemyIntent();
        ctrl.resolvePlayerTurn();
        ctrl.resolveEnemyTurn();
        log.push(Array.from(ctrl.state.units.values())
            .filter((u) => u.faction === Faction.Enemy)
            .map((u) => `${u.type}@${u.lane},${u.depth}`).sort().join(';'));
        ctrl.finalizeEnemyTurn();
    }
    return { log, draws };
}

export function createEnemyIntentForecastSuite(): TestSuite {
    const suite = new TestSuite('EnemyIntentForecast');

    suite.test('智力分段：49 看不透、50／70／90 各進一階', () => {
        assert.equals(resolveEnemyIntentBand(49), 'blind');
        assert.equals(resolveEnemyIntentBand(50), 'basic');
        assert.equals(resolveEnemyIntentBand(70), 'advanced');
        assert.equals(resolveEnemyIntentBand(90), 'master');
        assert.equals(forecast(30, 1).lanes.length, 0);
    });

    suite.test('智力越高越準，90 以上全準；同一回合重算結果相同', () => {
        const basic = hitCount(50);
        const advanced = hitCount(70);
        assert.isTrue(basic > 450 && basic < 650, `basic ${basic}`);
        assert.isTrue(advanced > 730 && advanced < 870, `advanced ${advanced}`);
        assert.equals(hitCount(95), 1000);
        assert.equals(forecast(50, 7).lanes.join(), forecast(50, 7).lanes.join());
    });

    suite.test('多路預告不重複；按兵不動時高智力回報無增兵', () => {
        for (let turn = 1; turn <= 200; turn++) {
            const lanes = forecast(50, turn, [1, 2, 4]).lanes;
            assert.equals(new Set(lanes).size, 3);
        }
        assert.equals(forecast(95, 1, []).lanes.length, 0);
    });

    suite.test('取智力高者研判；設定缺欄退回預設', () => {
        const picked = pickEnemyIntentAdvisor([{ name: '主將', int: 60 }, null, { name: '參謀', int: 80 }]);
        assert.equals(picked?.name, '參謀');
        const config = parseEnemyIntentConfig({ basic: { minInt: 40 } });
        assert.equals(config.basic.minInt, 40);
        assert.equals(config.basic.accuracy, DEFAULT_ENEMY_INTENT_CONFIG.basic.accuracy);
        assert.equals(enemyIntentText({ band: 'basic', lanes: [3] }, '軍師'), '軍師：敵軍下回合可能走第 4 路（只是猜測）');
        assert.isTrue(enemyIntentText({ band: 'master', lanes: [0] }, '軍師').includes('可能'));
    });

    suite.test('有預告與沒預告：敵軍每回合決策與亂數取用完全相同', () => {
        const shown = playEnemyTurns(true);
        const hidden = playEnemyTurns(false);
        assert.isTrue(shown.log.some((line) => line.length > 0));
        assert.equals(hidden.log.join('|'), shown.log.join('|'));
        assert.equals(hidden.draws, shown.draws);
    });

    suite.test('我方回合發出推估，敵軍出兵時收起，下一回合重發', () => {
        const { ctrl, events, off } = battle();
        assert.isTrue(ctrl.publishEnemyIntent()!.length > 0);
        ctrl.resolvePlayerTurn();
        ctrl.resolveEnemyTurn();
        assert.equals(events[events.length - 1], null);
        ctrl.finalizeEnemyTurn();
        assert.equals(events[events.length - 1]?.turn, 2);
        off();
    });

    suite.test('夜襲關再戰：視野限制補回，預告維持不顯示', async () => {
        const { ctrl, off } = battle();
        off();
        const resource = services().resource;
        const original = resource.loadJson;
        resource.loadJson = (async (path: string) => {
            if (path === 'data/encounters') return { encounters: [{ id: 'night', stageThemeId: 'Night_Raid' }] };
            throw new Error('測試未提供 ' + path);
        }) as typeof resource.loadJson;
        try {
            // 動態載入：BattleSceneFlow 會牽出整個戰場視圖樹，不放進靜態匯入
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const { BattleSceneFlow } = require('../assets/scripts/battle/views/BattleSceneFlow') as { BattleSceneFlow: new (ctx: unknown) => { restartBattle(): Promise<boolean> } };
            const none = () => null;
            const noop = () => undefined;
            const flow = new BattleSceneFlow({
                getCtrl: () => ctrl, getBattleParams: none, getCurrentEncounterId: () => 'night',
                getDeployRuntime: none, getHUD: none, getBattleLogPanel: none, getBattleScenePanel: none, getBoardRenderer: none,
                setPlayerGeneral: noop, setEnemyGeneral: noop, refreshBattleViews: noop, setIsAdvancingTurn: noop,
                getIsAdvancingTurn: () => false, setIsDrainingCombatVisual: noop, clearCombatVisualQueue: noop, cancelPendingSkillTargeting: noop,
                resetBridgeForRematch: noop,
            });
            assert.isTrue(await flow.restartBattle());
            assert.equals(ctrl.state.visionRadius, 3);
        } finally {
            resource.loadJson = original;
        }
    });

    suite.test('預告條不壓任何 HUD、不蓋棋盤（實際 HUD 矩形，1920 與 812 兩種畫布）', () => {
        const dataFile = (name: string) => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data', name), 'utf8'));
        const config = parseEnemyIntentConfig(dataFile('enemy-intent.json'));
        const support = dataFile('battle-support-row.json');
        const board = dataFile('battle-board-view.json');
        // 實際 HUD 矩形來自 HUD 審計工具（設計 px）；保留區與棋盤上緣用版面資料檔的比例
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { auditBattleHud } = require('../tools_node/battle-hud-layout-audit') as { auditBattleHud: (o: { viewports: number[][] }) => { cases: Array<{ viewport: string; logical: { width: number; height: number }; groups: Record<string, RatioRect> }> } };
        const report = auditBattleHud({ viewports: [[1920, 1080], [812, 375]] });
        assert.equals(report.cases.length, 2);
        for (const c of report.cases) {
            const W = c.logical.width;
            const H = c.logical.height;
            const toRatio = (r: RatioRect): RatioRect => ({ x: r.x / W, y: r.y / H, width: r.width / W, height: r.height / H });
            const chip = toRatio(enemyIntentChipRect(config.chip, W, H));
            const others: Record<string, RatioRect> = { ...BATTLE_BANNER_LAYOUT.reserved };
            for (const [name, rect] of Object.entries(c.groups)) others[`hud:${name}`] = toRatio(rect);
            others.enemyChip = toRatio({ x: W - support.enemyChipRight - support.enemyChipWidth, y: support.enemyChipTop, width: support.enemyChipWidth, height: support.enemyChipHeight });
            others.boardAndEnemyBand = { x: 0, y: board.topRatio, width: 1, height: 1 - board.topRatio };
            const hits = reservedHits(chip, others);
            assert.equals(0, hits.length, `${c.viewport} 預告條壓到：${hits.join('、')}`);
        }
    });

    suite.test('小螢幕字級至少 11 螢幕 px、三行放得下；底板不壓下方部署提示', () => {
        const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources', file), 'utf8'));
        const { chip } = parseEnemyIntentConfig(read('data/enemy-intent.json'));
        const hintTop = read('ui-spec/layouts/need-deploy-hint-main.json').root.widget.top as number;
        for (const scale of [375 / 1080, 1]) {
            const rect = enemyIntentChipRect(chip, 812 / (375 / 1080), 1080);
            const type = enemyIntentChipText(chip, rect.height, scale);
            assert.isTrue(type.fontSize * scale >= chip.minCssPx, `字級 ${type.fontSize * scale}`);
            assert.isTrue(type.height >= type.lineHeight * 3 - 0.5, '三行放不下');
            assert.isTrue(rect.y + type.height <= hintTop, '壓到部署提示');
        }
    });

    suite.test('教學戰不預告', () => {
        const { ctrl, events, off } = battle(true);
        assert.equals(ctrl.publishEnemyIntent(), null);
        assert.equals(events.length, 0);
        off();
    });

    return suite;
}
