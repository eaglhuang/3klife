/**
 * QaBattleHooks.test.ts — qaBattle 專用戰場 QA 掛鉤（PROG-2-11842）
 *
 * 鎖住：非 QA 模式完全不掛（不碰 target）；QA 模式掛齊六個；預設陣容含雙方騎兵；
 * 參數整理不丟例外；掛鉤只轉呼叫場景實作。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { formatAllyAidSettleLine } from '../assets/scripts/battle/shared/AllyAidSettleLines';
import {
    QA_BATTLE_HOOK_NAMES,
    QA_DEFAULT_ARMY,
    installQaBattleHooks,
    isQaSortieRequested,
    isQaBattleSearch,
    normalizeQaArmyPlan,
    normalizeQaHitStyle,
    type QaBattleHookHandlers,
} from '../assets/scripts/core/systems/QaBattleHooks';

function makeHandlers(calls: string[]): QaBattleHookHandlers {
    let serial = 0;
    return {
        spawnTroop: (faction, troop, lane, depth) => { calls.push(`spawn:${faction}:${troop}:${lane}:${depth}`); return `${faction}-${troop}-${++serial}`; },
        listUnits: () => { calls.push('list'); return []; },
        castUltimate: (generalId, faction, effectKey) => { calls.push(`ult:${generalId}:${faction}:${effectKey ?? ''}`); return effectKey ?? `battle_ult_${generalId}`; },
        hitUnit: (unitId, style) => { calls.push(`hit:${unitId}:${style}`); return true; },
        killUnit: (unitId) => { calls.push(`kill:${unitId}`); return true; },
        castUnit: (unitId) => { calls.push(`cast:${unitId}`); return true; },
        forceDuel: () => { calls.push('duel'); return 'ok'; },
        useWeatherItem: (item) => { calls.push(`weather:${item}`); return 'ok'; },
        setFeatsOpen: (open) => { calls.push(`feats:${open}`); return true; },
        appendLog: (text) => { calls.push(`log:${text}`); return true; },
        showTurnTip: (turn) => { calls.push(`tip:${turn}`); return true; },
        defeatGeneral: (unitId) => { calls.push(`defeat:${unitId}`); return true; },
        applyBuffs: (unitId, count) => { calls.push(`buffs:${unitId}:${count}`); return count; },
        healAllies: (amount) => { calls.push(`heal:${amount}`); return 6; },
        critHit: (unitId, damage) => { calls.push(`crit:${unitId}:${damage}`); return true; },
        setMainGeneral: async (side, generalId) => { calls.push(`main:${side}:${generalId}`); return true; },
        spawnGeneral: async (side, generalId) => { calls.push(`general:${side}:${generalId ?? 'default'}`); return `${side}-general-qa-1`; },
        allyAidState: () => ({ deployed: false }),
    };
}

export function createQaBattleHooksSuite(): TestSuite {
    const suite = new TestSuite('QaBattleHooks');

    suite.test('非 qaBattle 模式：一個都不掛，target 完全沒被碰', () => {
        for (const search of ['', '?', '?qaBattle=0', '?qaBattle=false', '?qaSlow=0.5', '?previewMode=true', null, undefined]) {
            const target: Record<string, unknown> = {};
            const calls: string[] = [];
            const installed = installQaBattleHooks(target, search, makeHandlers(calls));
            assert.equals(0, installed.length);
            assert.equals(0, Object.keys(target).length);
            assert.equals(0, calls.length);
        }
        assert.equals(false, isQaBattleSearch('?qaBattle=2'));
    });

    suite.test('qaBattle=1／true：所有 QA 掛鉤全掛上', () => {
        for (const search of ['?qaBattle=1', '?foo=1&qaBattle=true']) {
            const target: Record<string, unknown> = {};
            const installed = installQaBattleHooks(target, search, makeHandlers([]));
            assert.equals(QA_BATTLE_HOOK_NAMES.length, installed.length);
            for (const name of QA_BATTLE_HOOK_NAMES) assert.equals('function', typeof target[name]);
        }
    });

    suite.test('預設陣容：雙方都有騎兵，格子不重複、都在 5 路 8 深內', () => {
        for (const faction of ['player', 'enemy']) {
            assert.isTrue(QA_DEFAULT_ARMY.some((s) => s.faction === faction && s.troop === 'cavalry'));
        }
        const keys = new Set(QA_DEFAULT_ARMY.map((s) => `${s.lane},${s.depth}`));
        assert.equals(QA_DEFAULT_ARMY.length, keys.size);
        assert.isTrue(QA_DEFAULT_ARMY.every((s) => s.lane >= 0 && s.lane < 5 && s.depth >= 1 && s.depth < 8));
    });

    suite.test('__qaSpawnArmies：缺省用預設陣容，自訂陣容過濾壞項目', () => {
        const target: Record<string, any> = {};
        const calls: string[] = [];
        installQaBattleHooks(target, '?qaBattle=1', makeHandlers(calls));
        const spawned = target.__qaSpawnArmies();
        assert.equals(QA_DEFAULT_ARMY.length, spawned.length);
        assert.equals(QA_DEFAULT_ARMY.length, calls.length);
        calls.length = 0;
        const custom = target.__qaSpawnArmies([{ faction: 'enemy', troop: 'cavalry', lane: 2, depth: 5 }, { faction: 'x', troop: 'a', lane: 0, depth: 0 }, null, { faction: 'player', troop: 'archer', lane: 1.5, depth: 1 }]);
        assert.equals(1, custom.length);
        assert.equals('spawn:enemy:cavalry:2:5', calls[0]);
        assert.equals(0, normalizeQaArmyPlan([]).length);
    });

    suite.test('奧義／受擊／陣亡／放招：參數不合法回失敗值，合法時轉呼叫實作', () => {
        const target: Record<string, any> = {};
        const calls: string[] = [];
        installQaBattleHooks(target, '?qaBattle=1', makeHandlers(calls));
        assert.equals(null, target.__qaCastUltimate());
        assert.equals(null, target.__qaCastUltimate('zhen-ji', 'nobody'));
        assert.equals('battle_ult_zhen-ji', target.__qaCastUltimate('zhen-ji'));
        assert.equals('zhen_ji_nova', target.__qaCastUltimate('zhen-ji', 'enemy', 'zhen_ji_nova'));
        assert.equals(false, target.__qaHitUnit('u1', 'laser'));
        assert.equals(true, target.__qaHitUnit('u1', 'charge'));
        assert.equals(true, target.__qaHitUnit('u1'));
        assert.equals(false, target.__qaKillUnit());
        assert.equals(true, target.__qaKillUnit('player-general-1'));
        assert.equals(false, target.__qaCastUnit(42));
        assert.equals(true, target.__qaCastUnit('player-cavalry-1'));
        assert.equals('ok', target.__qaForceDuel());
        assert.equals(true, target.__qaSetFeatsOpen());
        assert.equals(false, target.__qaAppendLog(''));
        assert.equals(true, target.__qaAppendLog('戰報測試'));
        assert.equals(false, target.__qaShowTurnTip(0));
        assert.equals(true, target.__qaShowTurnTip(4));
        assert.equals(false, target.__qaDefeatGeneral('player-cavalry-1'));
        assert.equals(true, target.__qaDefeatGeneral('enemy-general-2'));
        assert.isTrue(calls.includes('feats:true') && calls.includes('tip:4') && calls.includes('defeat:enemy-general-2'));
        assert.equals('unknown-item', target.__qaUseWeatherItem('sun'));
        assert.equals('ok', target.__qaUseWeatherItem('rain-charm'));
        assert.isTrue(calls.includes('duel') && calls.includes('weather:rain-charm') && !calls.includes('weather:sun'));
        assert.isTrue(calls.includes('hit:u1:charge') && calls.includes('hit:u1:generic'));
        assert.equals('slash', normalizeQaHitStyle('slash'));
        assert.equals(null, normalizeQaHitStyle('x'));
    });

    suite.test('8 狀態同時獲得、範圍治療、暴擊掛鉤：參數不合法回 0／false，合法時轉呼叫實作', () => {
        const calls: string[] = [];
        const target: Record<string, unknown> = {};
        installQaBattleHooks(target, '?qaBattle=1', makeHandlers(calls));
        const applyBuffs = target.__qaApplyBuffs as (u?: unknown, c?: unknown) => number;
        const healAllies = target.__qaHealAllies as (a?: unknown) => number;
        const critHit = target.__qaCritHit as (u?: unknown, d?: unknown) => boolean;
        assert.equals(0, applyBuffs('player-general-1', 0));
        assert.equals(0, applyBuffs('', 8));
        assert.equals(8, applyBuffs('player-general-1', 8));
        assert.equals(0, healAllies(0));
        assert.equals(6, healAllies(10));
        assert.equals(false, critHit('player-cavalry-1', 0));
        assert.equals(true, critHit('player-cavalry-1', 12));
        assert.isTrue(calls.includes('buffs:player-general-1:8') && calls.includes('heal:10') && calls.includes('crit:player-cavalry-1:12'));
    });

    suite.test('__qaSpawnGeneral：只接受 player／enemy，武將代號格式不對就當缺省（同步記錄呼叫）', () => {
        const calls: string[] = [];
        const target: Record<string, unknown> = {};
        installQaBattleHooks(target, '?qaBattle=1', makeHandlers(calls));
        const spawn = target.__qaSpawnGeneral as (side?: unknown, id?: unknown) => unknown;
        spawn('neutral', 'zhao-yun');
        assert.equals(0, calls.filter((c) => c.startsWith('general:')).length);
        spawn('player');
        spawn('enemy', 'lu-bu');
        spawn('enemy', '../../x');
        assert.isTrue(calls.includes('general:player:default'));
        assert.isTrue(calls.includes('general:enemy:lu-bu'));
        assert.isTrue(calls.includes('general:enemy:default'));
    });

    suite.test('__qaSetMainGeneral：只接受 player／enemy 與合法武將代號，其餘不呼叫', () => {
        const calls: string[] = [];
        const target: Record<string, unknown> = {};
        installQaBattleHooks(target, '?qaBattle=1', makeHandlers(calls));
        const set = target.__qaSetMainGeneral as (side?: unknown, id?: unknown) => unknown;
        set('neutral', 'da-qiao'); set('player'); set('player', '../x');
        assert.equals(0, calls.filter((c) => c.startsWith('main:')).length);
        set('player', 'da-qiao'); set('enemy', 'sima-yi');
        assert.isTrue(calls.includes('main:player:da-qiao'));
        assert.isTrue(calls.includes('main:enemy:sima-yi'));
    });

    suite.test('盟軍戰後結算行：只加總我方邦交變化，帶正負號', () => {
        const tr = (key: string, fallback: string, ...args: Array<string | number>) => key + '|' + args.reduce<string>((acc, a, i) => acc.replace('{' + i + '}', String(a)), fallback);
        const up = formatAllyAidSettleLine('周瑜', { relationDeltas: [{ key: 'win', target: 'player', delta: 4 }, { key: 'x', target: 'enemyToAlly', delta: -9 }] }, tr);
        assert.equals('battle.ally.settle_relation|盟軍周瑜戰後：與我方邦交 +4', up);
        const down = formatAllyAidSettleLine('周瑜', { relationDeltas: [{ key: 'loss', target: 'player', delta: -3 }] }, tr);
        assert.equals('battle.ally.settle_relation|盟軍周瑜戰後：與我方邦交 -3', down);
        const flat = formatAllyAidSettleLine('周瑜', { relationDeltas: [] }, tr);
        assert.equals('battle.ally.settle_relation|盟軍周瑜戰後：與我方邦交 0', flat);
    });

    suite.test('原始碼契約：結算彈窗接盟軍行、listUnits 有 laneNo、spawn 掛鉤接到控制器', () => {
        const bridge = readFileSync(join(__dirname, '../assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        assert.contains(bridge, 'formatAllyAidSettleLine(allyRef.generalName, allySettled, hlTranslate)');
        // 盟軍行必須同步進 details（結算窗在 recordBattle 前就開，非同步 appendDetails 會被蓋掉）
        assert.contains(bridge, 'details.push(allyAidSettleLine)');
        const scene = readFileSync(join(__dirname, '../assets/scripts/battle/views/BattleScene.ts'), 'utf8');
        assert.contains(scene, 'laneNo: (u.lane ?? -1) + 1');
        assert.contains(scene, 'this.ctrl?.qaSpawnGeneralUnit(general)');
    });

    suite.test('出征編制掛鉤只認 ?qaSortie=1', () => {
        assert.isTrue(isQaSortieRequested('?qaSortie=1'));
        assert.isTrue(isQaSortieRequested('?qaBattle=1&qaSortie=1'));
        assert.isFalse(isQaSortieRequested('?qaSortie=0'));
        assert.isFalse(isQaSortieRequested(''));
        assert.isFalse(isQaSortieRequested(null));
    });

    suite.test('原始碼契約：BattleScene 掛 __qaForceVictory、大廳只在 qaSortie 時掛 __qaOpenSortie、控制器有新掛鉤方法', () => {
        const scene = readFileSync(join(__dirname, '../assets/scripts/battle/views/BattleScene.ts'), 'utf8');
        assert.contains(scene, 'g.__qaForceVictory = ');
        assert.contains(scene, 'this.ctrl.qaForcePlayerVictory()');
        const lobby = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.contains(lobby, 'isQaSortieRequested(search)');
        assert.contains(lobby, '__qaOpenSortie');
        const ctrl = readFileSync(join(__dirname, '../assets/scripts/battle/controllers/BattleController.ts'), 'utf8');
        assert.contains(ctrl, 'public qaApplyStatusBurst(');
        assert.contains(ctrl, 'public qaHealAllies(');
        assert.contains(ctrl, 'public qaCritHit(');
    });

    suite.test('工具端 --sortie 旗標會帶 qaSortie=1 並呼叫 __qaOpenSortie（原始碼契約）', () => {
        const tool = readFileSync(join(__dirname, '../tools_node/battle-qa/play-full-battle.js'), 'utf8');
        assert.contains(tool, '--sortie');
        assert.contains(tool, 'qaSortie');
        assert.contains(tool, '__qaOpenSortie');
    });

    suite.test('listUnits 讀出武將代號：武將單位 generalId 來自 templateId（原始碼契約）', () => {
        const src = readFileSync(join(__dirname, '../assets/scripts/battle/views/BattleScene.ts'), 'utf8');
        assert.contains(src, 'generalId: u.templateId ?? null');
    });

    suite.test('盟軍診斷掛鉤：QA 模式掛上 __qaAllyAidState 並回傳處理器結果（PROG-2-12200）', () => {
        const target: Record<string, unknown> = {};
        installQaBattleHooks(target, '?qaBattle=1&qaAllyAid=%E5%91%A8%E7%91%9C', makeHandlers([]));
        assert.isTrue(typeof target.__qaAllyAidState === 'function');
        assert.equals(false, ((target.__qaAllyAidState as () => { deployed: boolean })()).deployed);
    });

    return suite;
}
