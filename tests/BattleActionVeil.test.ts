/**
 * BattleActionVeil.test.ts — 戰場行動演出（回合推進＋戰鬥動畫佇列）期間只藏清單上的操作節點，
 * 戰場、單位、戰鬥演出、TurnBanner、結算、教學、確認框一律不碰（issue 5456）。
 * 假節點樹照真實父子層級：Canvas > HUD / BattlePhoneBase / BattlePhoneOverlay / ActionCommandPanel …
 * 不攔截 active：藏與還原都只寫 active 本身，節點上不留自訂屬性。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ActionVeilDriver,
    actionVeilWanted,
    CANVAS_HIDE_NAMES,
    HUD_HIDE_NAMES,
    isBattleActionVeiled,
    PHONE_BASE_HIDE_NAMES,
    runVeilOwnerSettles,
    type ActionVeilFlags,
} from '../assets/scripts/battle/views/BattleActionVeilPolicy';
import { BattleActiveVeil } from '../assets/scripts/battle/views/BattleActionVeil';

const IDLE: ActionVeilFlags = { advancing: false, draining: false, duelInvitePending: false, tutorialOpen: false, battleEnded: false };
/** 我軍行動：回合推進（玩家階段）＋動畫在播 */
const PLAYER_ACTING: ActionVeilFlags = { ...IDLE, advancing: true, draining: true };
/** 敵軍行動：只有動畫在播（敵方回合已結束推進旗標之後） */
const ENEMY_ACTING: ActionVeilFlags = { ...IDLE, draining: true };
const ACTING = PLAYER_ACTING;

/** 假節點：active 是普通欄位（引擎 Node 亦為存取器），不做任何攔截 */
class FakeNode {
    public name: string;
    public isValid = true;
    public children: FakeNode[] = [];
    public parent: FakeNode | null = null;
    public active: boolean;
    constructor(name: string, active: boolean) { this.name = name; this.active = active; }
}

function node(name: string, kids: FakeNode[] = [], active = true): FakeNode {
    const n = new FakeNode(name, active);
    for (const k of kids) { k.parent = n; n.children.push(k); }
    return n;
}

/** 手機版：Canvas 直屬 BattlePhoneBase（底下 Bars、Officer、Status、Menu、SpBar、Home、TimeLimit） */
function phoneCanvas(): FakeNode {
    return node('Canvas', [
        node('Camera'),
        node('BattleScene'),
        node('UnitOverlayRoot'),
        node('Popup', [], false),
        node('HUD', [node('BattleHUDRoot', [node('TopBar', [node('PlayerInfoPlate')]), node('ProgressBars', [node('PlayerFortressBar')])])]),
        node('BattlePhoneBase', [
            node('Bars'), node('Officer'), node('Status'), node('Menu'), node('SpBar'), node('Home'), node('TimeLimit', [], false),
        ]),
        node('BattlePhonePlates', [node('Top'), node('Bottom')]),
        node('BattlePhoneOverlay', [node('Shade', [], false), node('Panel', [], false)], false),
        node('ActionCommandPanel', [node('ActionCommandRoot', [node('EndTurnBtn'), node('UltimateBtn')])]),
        node('BattleLogPanel', [node('BtnSpeed'), node('BtnAuto')]),
        node('DeployPanelHost', [node('DeployRow')]),
        node('StrategistHud', [node('WisdomCapsule')]),
        node('SupportRow', [node('Slot_strategist')]),
        node('GeneralQuickView', [], false),
        node('TigerTallyPanel', [node('TigerTallyRoot')]),
        node('TigerTallyDetailPanel', [], false),
        node('UnitInfoPanel', [], false),
        node('BattleScenePanel', [node('FirstBattleOperationGuide')]),
        node('TurnBanner'),
        node('SkillBanner'),
        node('DuelStageOverlay'),
        node('ConfirmModal:end'),
    ]);
}

function findOrNull(root: FakeNode, name: string): FakeNode | null {
    if (root.name === name) return root;
    for (const c of root.children) {
        const hit = findOrNull(c, name);
        if (hit) return hit;
    }
    return null;
}

function find(root: FakeNode, name: string): FakeNode {
    const hit = findOrNull(root, name);
    if (!hit) throw new Error(`no node ${name}`);
    return hit;
}

export function createBattleActionVeilSuite(): TestSuite {
    const suite = new TestSuite('BattleActionVeil');

    suite.test('手機版：Bars／Officer 保留；BattleScene、TurnBanner、Popup 等不被關；清單上的節點被藏', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        veil.hide(canvas as any);
        assert.isTrue(find(canvas, 'Bars').active);
        assert.isTrue(find(canvas, 'Officer').active);
        assert.isTrue(find(canvas, 'BattleScene').active);
        assert.isTrue(find(canvas, 'TurnBanner').active);
        assert.isTrue(find(canvas, 'SkillBanner').active);
        assert.isTrue(find(canvas, 'DuelStageOverlay').active);
        assert.isTrue(find(canvas, 'UnitOverlayRoot').active);
        assert.isTrue(find(canvas, 'BattlePhonePlates').active);
        assert.isFalse(find(canvas, 'Status').active);
        assert.isFalse(find(canvas, 'Menu').active);
        assert.isFalse(find(canvas, 'SpBar').active);
        assert.isFalse(find(canvas, 'Home').active);
        assert.isFalse(find(canvas, 'ActionCommandPanel').active);
        assert.isFalse(find(canvas, 'BattleLogPanel').active);
        assert.isFalse(find(canvas, 'DeployPanelHost').active);
        assert.isFalse(find(canvas, 'BattlePhoneOverlay').active);
    });

    suite.test('行動中藏：智謀條、武將選擇排、主將快覽、虎符列與詳情、單位資訊；BattleScenePanel（教學）與其子節點不碰', () => {
        const canvas = phoneCanvas();
        new BattleActiveVeil().hide(canvas as any);
        assert.isFalse(find(canvas, 'StrategistHud').active);
        assert.isFalse(find(canvas, 'SupportRow').active);
        assert.isFalse(find(canvas, 'GeneralQuickView').active);
        assert.isFalse(find(canvas, 'TigerTallyPanel').active);
        assert.isFalse(find(canvas, 'TigerTallyDetailPanel').active);
        assert.isFalse(find(canvas, 'UnitInfoPanel').active);
        assert.isTrue(find(canvas, 'BattleScenePanel').active);
        assert.isTrue(find(canvas, 'FirstBattleOperationGuide').active);
    });

    suite.test('橫屏：我方血條格與主將頭像保留、敵方條與回合列藏起；HUD 深層節點以名字找', () => {
        const canvas = node('Canvas', [
            node('HUD', [node('BattleHUDRoot', [
                node('TopBar', [
                    node('PlayerInfoPlate'),
                    node('PlayerSide', [node('PlayerPortrait'), node('PlayerName'), node('PlayerFortressLabel')]),
                    node('CenterInfo', [node('TurnLabel')]),
                ]),
                node('ProgressBars', [node('PlayerFortressTitle'), node('PlayerFortressBar'), node('EnemyFortressBar'), node('VsLabel')]),
                node('StrategistSummaryBand'),
            ])]),
            node('ActionCommandPanel'),
        ]);
        new BattleActiveVeil().hide(canvas as any);
        assert.isTrue(find(canvas, 'PlayerFortressBar').active);
        assert.isTrue(find(canvas, 'PlayerFortressTitle').active);
        assert.isTrue(find(canvas, 'PlayerPortrait').active);
        assert.isTrue(find(canvas, 'PlayerInfoPlate').active);
        assert.isTrue(find(canvas, 'PlayerFortressLabel').active);
        assert.isFalse(find(canvas, 'PlayerName').active);
        assert.isFalse(find(canvas, 'EnemyFortressBar').active);
        assert.isFalse(find(canvas, 'VsLabel').active);
        assert.isFalse(find(canvas, 'TurnLabel').active);
        assert.isFalse(find(canvas, 'StrategistSummaryBand').active);
        assert.isFalse(find(canvas, 'ActionCommandPanel').active);
    });

    suite.test('行動中別的程式把 actionCommand 打開：仍藏著，結束後套用新值（開）', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        const driver = new ActionVeilDriver<any>({ hide: (c) => veil.hide(c), show: () => veil.show() });
        driver.sync(canvas, ACTING);
        find(canvas, 'ActionCommandPanel').active = true; // 換階段時別的程式打開
        driver.sync(canvas, ACTING);
        assert.isFalse(find(canvas, 'ActionCommandPanel').active);
        driver.sync(canvas, IDLE);
        assert.isTrue(find(canvas, 'ActionCommandPanel').active);
    });

    suite.test('行動中別的程式把節點關掉：結束後仍是關的（以後改者為準）', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        let logCollapsed = false; // 擁有者（BattleLogComposite）的狀態：行動中由選單收合
        veil.hide(canvas as any);
        find(canvas, 'BattleLogPanel').active = false;
        logCollapsed = true;
        veil.show();
        // 還原後擁有者重畫（BattleLogComposite.settleAfterVeil 依 _collapsed 設 active）
        runVeilOwnerSettles([() => { find(canvas, 'BattleLogPanel').active = !logCollapsed; }]);
        assert.isFalse(find(canvas, 'BattleLogPanel').active);
        assert.isTrue(find(canvas, 'ActionCommandPanel').active);
    });

    suite.test('原本關著的清單節點，行動中被打開也要藏；還原後回到期望值', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        veil.hide(canvas as any);
        find(canvas, 'BattlePhoneOverlay').active = true; // 選單鈕等把面板層打開
        veil.hide(canvas as any);
        assert.isFalse(find(canvas, 'BattlePhoneOverlay').active);
        veil.show();
        assert.isTrue(find(canvas, 'BattlePhoneOverlay').active);
    });

    suite.test('TimeLimit 行動中由手機版讀旗標壓住：藏著（不在還原前被展開）', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        veil.hide(canvas as any);
        // 模擬 BattlePhoneHud 每 0.25 秒寫 active：行動中 covered 為真，寫 false
        find(canvas, 'TimeLimit').active = false;
        veil.hide(canvas as any);
        assert.isFalse(find(canvas, 'TimeLimit').active);
    });

    suite.test('行動中旗標：推進中或佇列在播要藏；閒置不藏；單挑邀請、教學、結算不藏', () => {
        assert.isTrue(actionVeilWanted(PLAYER_ACTING));
        assert.isTrue(actionVeilWanted(ENEMY_ACTING));
        assert.isFalse(actionVeilWanted(IDLE));
        assert.isFalse(actionVeilWanted({ ...PLAYER_ACTING, duelInvitePending: true }));
        assert.isFalse(actionVeilWanted({ ...PLAYER_ACTING, tutorialOpen: true }));
        assert.isFalse(actionVeilWanted({ ...PLAYER_ACTING, battleEnded: true }));
    });

    suite.test('驅動器設定行動旗標（給手機版主將頭像與時限展開讀）', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        const driver = new ActionVeilDriver<any>({ hide: (c) => veil.hide(c), show: () => veil.show() });
        driver.sync(canvas, ACTING);
        assert.isTrue(isBattleActionVeiled());
        driver.sync(canvas, IDLE);
        assert.isFalse(isBattleActionVeiled());
    });

    suite.test('行動中別的程式關掉的節點：還原後是關的（攔截只記最後一次想要的值）', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        veil.hide(canvas as any);
        find(canvas, 'ActionCommandPanel').active = true;
        find(canvas, 'ActionCommandPanel').active = false;
        assert.isFalse(find(canvas, 'ActionCommandPanel').active);
        veil.show();
        // 限制：中間的 false 看不到，還原寫回最後一次觀察到的 true；ActionCommandPanel 由擁有者重設（見下一組測試）
        assert.isTrue(find(canvas, 'ActionCommandPanel').active);
    });

    suite.test('擁有者在還原後重設：行動指令面板依階段值覆蓋過期的 wanted', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        const driver = new ActionVeilDriver<any>({ hide: (c) => veil.hide(c), show: () => veil.show() });
        let playerPhase = true;
        driver.sync(canvas, PLAYER_ACTING);
        find(canvas, 'ActionCommandPanel').active = true;
        playerPhase = false; // 行動中換成敵方階段，擁有者把它關掉（看不到，只能靠重設）
        driver.sync(canvas, PLAYER_ACTING);
        driver.sync(canvas, IDLE);
        // 還原後的擁有者重設（BattleUIBridge.restoreActionVeil → BattleScenePanel.syncActionCommandVisibility）
        runVeilOwnerSettles([() => { find(canvas, 'ActionCommandPanel').active = playerPhase; }]);
        assert.isFalse(find(canvas, 'ActionCommandPanel').active);
    });

    suite.test('還原後解除攔截：hide 不在節點上留自訂屬性（沒有 defineProperty），還原後寫入直接生效', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        veil.hide(canvas as any);
        const panel = find(canvas, 'ActionCommandPanel');
        // 不攔截：active 仍是資料欄位，沒有被換成存取器
        assert.isTrue(Object.getOwnPropertyDescriptor(panel, 'active')?.get === undefined);
        veil.show();
        assert.equals(veil.hookedCount, 0);
        panel.active = false;
        assert.isFalse(panel.active);
    });

    suite.test('節點已銷毀：還原只跳過、不丟例外、不寫值', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        veil.hide(canvas as any);
        const log = find(canvas, 'BattleLogPanel');
        log.isValid = false;
        veil.show();
        assert.isFalse(log.active);
        assert.equals(veil.hookedCount, 0);
    });

    suite.test('還原後清單節點回到原值，行動中不動的 Bars／Officer 始終不變', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        veil.hide(canvas as any);
        veil.show();
        assert.isTrue(find(canvas, 'Status').active);
        assert.isFalse(find(canvas, 'TimeLimit').active);
        assert.isTrue(find(canvas, 'Bars').active);
    });

    suite.test('依真實掛載：Canvas > BattlePhoneBase > Bars／Officer；行動中血條格與主將頭像仍 active，其餘清單節點被藏', () => {
        // 照 BattlePhoneHud.ts:951-958（_root 直屬 Canvas）與 :272-288（Bars、Officer 掛在 base 下）
        const canvas = node('Canvas', [
            node('BattleScene'),
            node('BattlePhoneBase', [node('Bars'), node('Officer'), node('SpBar'), node('Status'), node('Menu'), node('Home')]),
            node('ActionCommandPanel'),
        ]);
        new BattleActiveVeil().hide(canvas as any);
        assert.isTrue(find(canvas, 'BattlePhoneBase').active);
        assert.isTrue(find(canvas, 'Bars').active);
        assert.isTrue(find(canvas, 'Officer').active);
        assert.isTrue(find(canvas, 'BattleScene').active);
        assert.isFalse(find(canvas, 'SpBar').active);
        assert.isFalse(find(canvas, 'Status').active);
        assert.isFalse(find(canvas, 'Menu').active);
        assert.isFalse(find(canvas, 'Home').active);
        assert.isFalse(find(canvas, 'ActionCommandPanel').active);
    });

    suite.test('BattleScene 與掛計時器的節點永遠不在任何藏清單內（常數檢查）；假樹中它們與祖先行動中都 active', () => {
        const timerHosts = [
            'Canvas', 'BattleScene', 'TurnBanner', 'SkillBanner', 'DuelStageOverlay', 'Popup', 'BattleScenePanel',
            'ConfirmModal', 'BattleActionVeilSync', 'BattlePhoneBase', 'Camera', 'EventSystem',
        ];
        const all = [...CANVAS_HIDE_NAMES, ...HUD_HIDE_NAMES, ...PHONE_BASE_HIDE_NAMES];
        for (const host of timerHosts) {
            assert.isFalse(all.some((n) => n === host || n.startsWith(host)), `清單不得含 ${host}`);
        }
        const canvas = node('Canvas', [
            node('BattleScene', [node('TurnBanner'), node('SkillBanner')]),
            node('HUD', [node('BattleHUDRoot', [node('TopBar', [node('PlayerInfoPlate')])])]),
            node('BattlePhoneBase', [node('Status'), node('Bars')]),
            node('Popup', [node('ConfirmModal:end')]),
            node('ActionCommandPanel'),
        ]);
        new BattleActiveVeil().hide(canvas as any);
        for (const name of ['Canvas', 'BattleScene', 'TurnBanner', 'SkillBanner', 'Popup', 'ConfirmModal:end']) {
            assert.isTrue(find(canvas, name).active, `${name} 不應被藏`);
        }
        assert.isTrue(find(canvas, 'PlayerInfoPlate').active);
        assert.isFalse(find(canvas, 'Status').active);
    });

    suite.test('行動結束後一定回到可操作：中途 hide 丟例外時，之後的 IDLE 同步仍還原', () => {
        let shows = 0;
        let throwNext = true;
        const driver = new ActionVeilDriver<any>({
            hide: () => { if (throwNext) { throwNext = false; throw new Error('boom'); } },
            show: () => { shows++; },
        });
        let threw = false;
        try { driver.sync({} as any, ACTING); } catch { threw = true; }
        assert.isTrue(threw);
        driver.sync({} as any, IDLE);
        assert.equals(shows, 1);
    });

    suite.test('我軍行動與敵軍行動都會藏；兩種旗標組合都進同一個藏狀態', () => {
        for (const flags of [PLAYER_ACTING, ENEMY_ACTING]) {
            const canvas = phoneCanvas();
            const veil = new BattleActiveVeil();
            const driver = new ActionVeilDriver<any>({ hide: (c) => veil.hide(c), show: () => veil.show() });
            driver.sync(canvas, flags);
            assert.isFalse(find(canvas, 'ActionCommandPanel').active);
            assert.isFalse(find(canvas, 'BattleLogPanel').active);
            assert.isTrue(driver.hidden);
            driver.sync(canvas, IDLE);
            assert.isTrue(find(canvas, 'ActionCommandPanel').active);
            assert.isFalse(driver.hidden);
        }
    });

    suite.test('連續行動不閃：推進與動畫交接之間不經過還原（show 次數為 0）', () => {
        let shows = 0;
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        const driver = new ActionVeilDriver<any>({ hide: (c) => veil.hide(c), show: () => { shows++; veil.show(); } });
        driver.sync(canvas, PLAYER_ACTING);
        driver.sync(canvas, ENEMY_ACTING); // 推進旗標先結束、佇列接著在播
        driver.sync(canvas, PLAYER_ACTING);
        driver.sync(canvas, { ...IDLE, draining: true });
        assert.equals(shows, 0);
        assert.isFalse(find(canvas, 'ActionCommandPanel').active);
        driver.sync(canvas, IDLE);
        assert.equals(shows, 1);
    });

    suite.test('確認彈窗與單挑邀請不被藏：邀請等待中、結算、教學卡開著時整個不收', () => {
        const blockers: ActionVeilFlags[] = [
            { ...PLAYER_ACTING, duelInvitePending: true },
            { ...PLAYER_ACTING, tutorialOpen: true },
            { ...PLAYER_ACTING, battleEnded: true },
        ];
        for (const flags of blockers) {
            const canvas = phoneCanvas();
            find(canvas, 'ConfirmModal:end').active = true;
            const veil = new BattleActiveVeil();
            const driver = new ActionVeilDriver<any>({ hide: (c) => veil.hide(c), show: () => veil.show() });
            driver.sync(canvas, flags);
            assert.isTrue(find(canvas, 'ConfirmModal:end').active);
            assert.isTrue(find(canvas, 'DuelStageOverlay').active);
            assert.isTrue(find(canvas, 'ActionCommandPanel').active);
            assert.isFalse(driver.hidden);
        }
    });

    suite.test('還原後重畫被呼叫：每個擁有者 settle 在 show 之後各跑一次；行動中不重畫', () => {
        const canvas = phoneCanvas();
        const veil = new BattleActiveVeil();
        const calls: string[] = [];
        const settles = ['BattleLogPanel', 'ActionCommandPanel', 'DeployPanelHost', 'SupportRow', 'TigerTallyPanel']
            .map((n) => () => { calls.push(`${n}:${find(canvas, n).active}`); });
        const driver = new ActionVeilDriver<any>({
            hide: (c) => veil.hide(c),
            show: () => { veil.show(); runVeilOwnerSettles(settles); },
        });
        driver.sync(canvas, PLAYER_ACTING);
        assert.equals(calls.length, 0);
        driver.sync(canvas, IDLE);
        assert.equals(calls.length, 5);
        // 還原時節點已寫回原值，擁有者看到的是 settle 之前的值
        assert.isTrue(find(canvas, 'ActionCommandPanel').active);
    });

    suite.test('重畫的一項丟錯不擋其他項；例外不會留下半途狀態', () => {
        const ran: string[] = [];
        const ok = runVeilOwnerSettles([
            () => { ran.push('a'); },
            () => { ran.push('b'); throw new Error('owner broke'); },
            () => { ran.push('c'); },
        ]);
        assert.equals(ok, 2);
        assert.equals(ran.join(','), 'a,b,c');
    });

    return suite;
}
