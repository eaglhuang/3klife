/**
 * DomesticPanelController.test.ts — 大廳內政畫面流程 headless 測試（PROG-2-0319 / WBS MVP-10）
 *
 * 不開 Cocos、不建節點：驗證 DomesticPanelController 吐出的 FlowView 與 domestic-main.json 節點 id 對得上，
 * 並確認選擇任務後 GameSession 的資源、同季鎖定與黃金入帳一致。
 *
 * Unity 對照：EditMode Test 測 Presenter 與 GameManager，不實例化 Scene。
 */
import { assert, TestSuite } from './TestRunner';
import { DomesticPanelController, DomesticFlowView } from '../assets/scripts/ui/core/DomesticPanelController';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { DomesticSeasonLog, DomesticStats, DomesticTaskId, DomesticTaskResult, EMPTY_DOMESTIC_LOG } from '../assets/scripts/core/systems/DomesticTasks';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function general(id: string, stats: Record<string, number | string>): GeneralConfig {
    return { id, name: id, faction: 'shu', gender: '男', age: 40, hp: 1000, maxLifespan: 70, ...stats } as unknown as GeneralConfig;
}

/** 接上 GameSession 的換將依賴（與 LobbyScene 同形） */
function sessionController(session: GameSession): DomesticPanelController {
    return new DomesticPanelController({
        log: () => session.domesticLog,
        season: () => session.gameTime.totalSeasonsElapsed,
        choose: (taskId) => session.chooseDomesticTask(taskId),
        candidates: () => session.roster.map((g) => ({ id: g.id, name: g.name, stats: session.domesticStatsOf(g) })),
        assignedUid: (taskId) => session.governanceAssignments.find((a) => a.task === taskId)?.generalUid ?? null,
        assign: (taskId, uid) => {
            if (uid === null) { session.unassignGovernor(taskId); return true; }
            return session.assignGovernor(taskId, uid).ok;
        },
        magistrateCandidates: () => session.roster
            .filter((g) => (g as { fatherId?: string }).fatherId)
            .map((g) => ({ id: g.id, name: g.name, pol: session.domesticStatsOf(g).pol })),
        magistrateUid: () => session.magistrateUid,
        setMagistrate: (uid) => session.setMagistrate(uid),
        autoMode: () => session.autoGovernance,
        setAutoMode: (on) => session.setAutoGovernance(on),
    });
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

function layoutIds(): Set<string> {
    const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/ui-spec/layouts/domestic-main.json'), 'utf8'));
    const ids = new Set<string>();
    const walk = (node: { id?: string; children?: unknown[] }): void => {
        if (node.id) ids.add(node.id);
        for (const child of node.children ?? []) walk(child as { id?: string; children?: unknown[] });
    };
    walk(layout.root);
    return ids;
}

function keysOf(view: DomesticFlowView): string[] {
    return [...Object.keys(view.texts), ...Object.keys(view.actives), ...Object.keys(view.enabled)];
}

/** 純邏輯假依賴：季數與季紀錄由測試直接指定 */
function fakeController(season: number, initialLog: DomesticSeasonLog = EMPTY_DOMESTIC_LOG) {
    const chosen: DomesticTaskId[] = [];
    let log = initialLog;
    const controller = new DomesticPanelController({
        log: () => log,
        season: () => season,
        choose: async (taskId) => {
            chosen.push(taskId);
            const result: DomesticTaskResult = {
                ok: true,
                granted: 0,
                stock: { food: 0, gold: 0, fame: 0, cityTroops: 0 },
                log: { lastSeason: season, lastTask: taskId },
            };
            log = result.log;
            return result;
        },
    });
    return { controller, chosen };
}

/** 假指派表：與 GameSession 同規則（一格一人、格數上限、被占用者擋下），用來測換人與自動指派的重試 */
function fakeGovernance(generals: Array<{ id: string; stats: DomesticStats }>, blocked: string[] = [], maxSlots = 5) {
    const slots = new Map<DomesticTaskId, string>();
    const roster = generals.map((g) => ({ ...g, name: g.id }));
    const controller = new DomesticPanelController({
        log: () => EMPTY_DOMESTIC_LOG,
        season: () => 3,
        choose: async () => { throw new Error('unused'); },
        candidates: () => roster,
        assignedUid: (task) => slots.get(task) ?? null,
        assign: (task, uid) => {
            if (uid === null) { slots.delete(task); return true; }
            if (blocked.includes(uid) || slots.has(task) || [...slots.values()].includes(uid) || slots.size >= maxSlots) return false;
            slots.set(task, uid);
            return true;
        },
    });
    return { controller, slots };
}

const statsWithPol = (pol: number): DomesticStats => ({ str: 0, int: 0, pol, cha: 0 });

export function createDomesticPanelControllerSuite(): TestSuite {
    const suite = new TestSuite('DomesticPanelController (大廳內政畫面 MVP-10)');

    suite.test('FlowView 的每個 key 都對應 domestic-main.json 的節點 id', () => {
        const { controller } = fakeController(3);
        const ids = layoutIds();
        const missing = keysOf(controller.getFlowView()).filter((key) => !ids.has(key));
        assert.equals(0, missing.length);
    });

    suite.test('初始狀態：5 列全部可選、沒有本季已選標記、顯示季數', () => {
        const { controller } = fakeController(3);
        const view = controller.getFlowView();
        assert.equals(5, controller.rows().length);
        assert.isTrue(controller.rows().every((row) => row.canChoose));
        assert.equals('第 3 季', view.texts.seasonLabel);
        assert.equals('農耕', view.texts.btnFarmingLabel);
        assert.equals('糧草 +120', view.texts.farmingOutput);
        assert.isTrue(view.enabled.btnFarming);
        assert.isFalse(view.actives.noticeLabel);
    });

    suite.test('同季已選一項後，5 個按鈕全部關閉並標示已選那一項', () => {
        const { controller } = fakeController(3, { lastSeason: 3, lastTask: 'commerce' });
        const view = controller.getFlowView();
        assert.isTrue(Object.keys(view.enabled).filter((key) => key.startsWith('btn') && key !== 'btnClose').every((key) => view.enabled[key] === false));
        assert.isTrue(view.actives.commerceChosen);
        assert.isFalse(view.actives.farmingChosen);
        assert.equals('本季已選', view.texts.commerceChosen);
    });

    suite.test('換季後同一項目重新可選', () => {
        const { controller } = fakeController(4, { lastSeason: 3, lastTask: 'commerce' });
        assert.isTrue(controller.rows().every((row) => row.canChoose));
        assert.isFalse(controller.rows().some((row) => row.chosenThisSeason));
    });

    suite.test('choose：可選時呼叫依賴並寫入提示；同季再選不呼叫依賴', async () => {
        const { controller, chosen } = fakeController(3);
        await controller.choose('farming');
        assert.equals(1, chosen.length);
        assert.equals('本季已選「農耕」：糧草 +120', controller.getFlowView().texts.noticeLabel);
        assert.isTrue(controller.getFlowView().actives.noticeLabel);

        const second = await controller.choose('scouting');
        assert.equals(null, second);
        assert.equals(1, chosen.length);
        assert.equals('本季已選過內政任務，下一季再選', controller.getFlowView().texts.noticeLabel);
    });

    suite.test('choose：未知任務 id 直接拒絕，不呼叫依賴', async () => {
        const { controller, chosen } = fakeController(3);
        const result = await controller.choose('unknown' as DomesticTaskId);
        assert.equals(null, result);
        assert.equals(0, chosen.length);
        assert.equals('找不到此內政任務', controller.getFlowView().texts.noticeLabel);
    });

    suite.test('GameSession 整合：選農耕後糧草入帳、同季第二次不再扣任何資源，存進季紀錄', async () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        const controller = new DomesticPanelController({
            log: () => session.domesticLog,
            season: () => session.gameTime.totalSeasonsElapsed,
            choose: (taskId) => session.chooseDomesticTask(taskId),
        });
        const foodBefore = session.military.food;
        const first = await controller.choose('farming');
        assert.isTrue(first !== null && first.ok);
        const foodAfterFirst = session.military.food;
        assert.isTrue(foodAfterFirst > foodBefore);

        await controller.choose('farming');
        assert.equals(foodAfterFirst, session.military.food);
        assert.equals('farming', session.domesticLog.lastTask);
        assert.isFalse(controller.rows().some((row) => row.canChoose));
    });

    suite.test('GameSession 整合：商業的黃金交給畫面注入的入帳回呼', async () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        const granted: number[] = [];
        const controller = new DomesticPanelController({
            log: () => session.domesticLog,
            season: () => session.gameTime.totalSeasonsElapsed,
            choose: (taskId) => session.chooseDomesticTask(taskId, (amount) => granted.push(amount)),
        });
        await controller.choose('commerce');
        assert.equals(1, granted.length);
        assert.isTrue(granted[0] > 0);
    });

    suite.test('換將：FlowView 含換將鈕與主事欄位，key 全部對得上版面', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([general('a', { pol: 10 })]));
        const view = sessionController(session).getFlowView();
        const ids = layoutIds();
        assert.equals(0, keysOf(view).filter((key) => !ids.has(key)).length);
        assert.isTrue(view.enabled.btnGovFarming);
        assert.equals('主事：未指派', view.texts.farmingGovernor);
    });

    suite.test('換將：依該任務產出由高到低輪替，最後回到未指派；他格的武將跳過', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([
            general('low', { pol: 10, str: 90 }),
            general('high', { pol: 90, str: 10 }),
        ]));
        session.setAutoSave(false);
        const controller = sessionController(session);
        controller.cycleGovernor('farming');
        assert.equals('high', session.governanceAssignments.find((a) => a.task === 'farming')?.generalUid);
        assert.equals('糧草 +280', controller.getFlowView().texts.farmingOutput);
        assert.equals('主事：high', controller.getFlowView().texts.farmingGovernor);

        controller.cycleGovernor('arms');
        assert.equals('low', session.governanceAssignments.find((a) => a.task === 'arms')?.generalUid);

        controller.cycleGovernor('farming');
        assert.equals(undefined, session.governanceAssignments.find((a) => a.task === 'farming'));
        assert.equals('糧草 +120', controller.getFlowView().texts.farmingOutput);
    });

    suite.test('換將：格子已有主事時可換成下一位（先卸下舊人），下一位不能任時改跳過、舊人保留', () => {
        const { controller, slots } = fakeGovernance([
            { id: 'high', stats: statsWithPol(90) },
            { id: 'mid', stats: statsWithPol(50) },
            { id: 'low', stats: statsWithPol(10) },
        ], ['mid']);
        controller.cycleGovernor('farming');
        assert.equals('high', slots.get('farming'));
        controller.cycleGovernor('farming');
        assert.equals('low', slots.get('farming'));
        assert.equals('主事：low', controller.getFlowView().texts.farmingGovernor);
    });

    suite.test('換將：其餘人選都不能任時跳過，循環走到「未指派」（與原循環規則一致）', () => {
        const { controller, slots } = fakeGovernance([
            { id: 'high', stats: statsWithPol(90) },
            { id: 'mid', stats: statsWithPol(50) },
        ], ['mid']);
        controller.cycleGovernor('farming');
        controller.cycleGovernor('farming');
        assert.equals(undefined, slots.get('farming'));
        assert.equals('已卸下武將，產出改回基本值', controller.getFlowView().texts.noticeLabel);
    });

    suite.test('換將：新人與舊人都指派失敗時明確提示「舊主事無法還原」，不靜默留空', () => {
        const slots = new Map<DomesticTaskId, string>([['farming', 'high']]);
        const controller = new DomesticPanelController({
            log: () => EMPTY_DOMESTIC_LOG,
            season: () => 3,
            choose: async () => { throw new Error('unused'); },
            candidates: () => [
                { id: 'high', name: 'high', stats: statsWithPol(90) },
                { id: 'mid', name: 'mid', stats: statsWithPol(50) },
            ],
            assignedUid: (task) => slots.get(task) ?? null,
            // 卸下可以，之後任何指派都失敗（模擬還原也被擋）
            assign: (task, uid) => {
                if (uid !== null) return false;
                slots.delete(task);
                return true;
            },
        });
        controller.cycleGovernor('farming');
        assert.equals(undefined, slots.get('farming'));
        assert.equals('舊主事無法還原，此格已空，請重新指派', controller.getFlowView().texts.noticeLabel);
    });

    suite.test('自動指派：被擋下的武將排除後重排，空格改補別人（不留白）', () => {
        const others = [40, 41, 42, 43, 44];
        const { controller, slots } = fakeGovernance([
            { id: 'blocked', stats: { str: 100, int: 100, pol: 100, cha: 100 } },
            ...others.map((pol, i) => ({ id: `g${i}`, stats: statsWithPol(pol) })),
        ], ['blocked'], 5);
        assert.equals(5, controller.autoAssign());
        assert.isFalse([...slots.values()].includes('blocked'));
        assert.equals(5, slots.size);
    });

    suite.test('GameSession 整合：指派武將後選任務，入帳量依武將屬性', async () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([general('zhuge', { pol: 95 })]));
        session.setAutoSave(false);
        const controller = sessionController(session);
        controller.cycleGovernor('farming');
        const result = await controller.choose('farming');
        assert.isTrue(result !== null && result.ok);
        assert.equals(290, result!.output!.amount);
        const cue = controller.takeOutcomeCue();
        assert.equals('糧草', cue?.resourceLabel);
        assert.equals(290, cue?.amount);
        assert.equals(null, controller.takeOutcomeCue());
    });

    suite.test('自動指派：空格補上武將並顯示太守府提示；全滿時再按只提示', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([general('a', { pol: 90 }), general('b', { str: 90 })]));
        session.setAutoSave(false);
        const controller = sessionController(session);
        assert.equals(2, controller.autoAssign());
        assert.equals('太守府已自動安排武將執行內政。', controller.getFlowView().texts.noticeLabel);
        assert.equals('主事：a', controller.getFlowView().texts.farmingGovernor);
        assert.equals('主事：b', controller.getFlowView().texts.armsGovernor);
        assert.equals(0, controller.autoAssign());
        assert.equals('沒有可指派的閒置武將', controller.getFlowView().texts.noticeLabel);
    });

    suite.test('自動治理切換：鈕文字隨開關變動，開啟時補格並提示', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([general('a', { pol: 90 })]));
        session.setAutoSave(false);
        const controller = sessionController(session);
        assert.equals('自動治理：關', controller.getFlowView().texts.btnAutoModeLabel);
        controller.toggleAutoMode();
        assert.equals('自動治理：開', controller.getFlowView().texts.btnAutoModeLabel);
        assert.equals('自動治理已啟用，太守府補上 1 格主事。', controller.getFlowView().texts.noticeLabel);
        controller.toggleAutoMode();
        assert.isFalse(session.autoGovernance);
        assert.equals('已改回手動治理', controller.getFlowView().texts.noticeLabel);
    });

    suite.test('縣令換人：政治高者先任，商業產出顯示含加成；內政主事者跳過；最後卸任', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([
            general('busy', { pol: 99, fatherId: 'f' }),
            general('kid', { pol: 50, fatherId: 'f' }),
            general('founder', { pol: 80 }),
        ]));
        session.setAutoSave(false);
        const controller = sessionController(session);
        assert.equals('郡城縣令：未任命（子嗣可任）', controller.getFlowView().texts.magistrateLabel);
        assert.isTrue(session.assignGovernor('farming', 'busy').ok);
        controller.cycleMagistrate();
        assert.equals('kid', session.magistrateUid);
        assert.equals('郡城縣令：kid（黃金產出 +30%）', controller.getFlowView().texts.magistrateLabel);
        assert.equals('黃金 +130', controller.getFlowView().texts.commerceOutput);
        controller.cycleMagistrate();
        assert.equals(null, session.magistrateUid);
        assert.equals('已卸下郡城縣令', controller.getFlowView().texts.noticeLabel);
    });

    suite.test('晨報入口紅點：有待看日誌才加 ●（裁決 11/09 第 7 題）', () => {
        let pending = 0;
        const controller = new DomesticPanelController({
            log: () => new GameSession(1).domesticLog,
            season: () => 0,
            choose: async () => ({ ok: false } as never),
            journalPending: () => pending,
        });
        assert.equals('晨報・派遣板 ▶', controller.getFlowView().texts.btnOpenJournalHubLabel);
        pending = 2;
        assert.equals('晨報・派遣板 ▶ ●', controller.getFlowView().texts.btnOpenJournalHubLabel);
    });

    suite.test('換將（三格）：農耕、外交、偵查都能換將；格數有空時直接派上', () => {
        const { controller, slots } = fakeGovernance([
            { id: 'a', stats: statsWithPol(90) },
            { id: 'b', stats: statsWithPol(80) },
            { id: 'c', stats: statsWithPol(70) },
        ]);
        controller.cycleGovernor('farming');
        controller.cycleGovernor('diplomacy');
        controller.cycleGovernor('scouting');
        assert.equals('a', slots.get('farming'));
        assert.equals('b', slots.get('diplomacy'));
        assert.equals('c', slots.get('scouting'));
    });

    suite.test('換將：太守府格數已滿時，空格不再顯示「無法指派」，改說明原因並列出閒置可派的人', () => {
        const slots = new Map<DomesticTaskId, string>([['commerce', 'da'], ['arms', 'zhang']]);
        const controller = new DomesticPanelController({
            log: () => EMPTY_DOMESTIC_LOG,
            season: () => 3,
            choose: async () => { throw new Error('unused'); },
            candidates: () => [
                { id: 'da', name: '大喬', stats: statsWithPol(60) },
                { id: 'zhang', name: '張飛', stats: statsWithPol(50) },
                { id: 'idle', name: '閒人', stats: statsWithPol(40) },
            ],
            assignedUid: (task) => slots.get(task) ?? null,
            assign: (task, uid) => {
                if (uid === null) { slots.delete(task); return true; }
                if (slots.size >= 2) return false;
                slots.set(task, uid);
                return true;
            },
            maxSlots: () => 2,
            t: (key) => key,
        });
        controller.cycleGovernor('farming');
        const notice = controller.getFlowView().texts.noticeLabel;
        assert.isFalse(notice.includes('無法指派此武將'));
        assert.isTrue(notice.includes('大喬、張飛'));
        assert.isTrue(notice.includes('閒人'));
        assert.equals(undefined, slots.get('farming'));
        // 先卸下一格，空格就能派
        controller.cycleGovernor('commerce');
        controller.cycleGovernor('commerce');
        controller.cycleGovernor('farming');
        assert.isTrue(slots.has('farming'));
    });

    suite.test('引導文字：頂部白話引導走 i18n，缺鍵時退回 zh-TW 預設', () => {
        const controller = new DomesticPanelController({
            log: () => EMPTY_DOMESTIC_LOG,
            season: () => 3,
            choose: async () => { throw new Error('unused'); },
            t: (key) => key,
            autoMode: () => true,
            setAutoMode: () => 0,
        });
        const line = controller.getFlowView().texts.sectionTasks;
        assert.isTrue(line.includes('換將'));
        assert.isTrue(line.includes('本季已選'));
        assert.isTrue(line.includes('自動治理開著'));
    });

    return suite;
}
