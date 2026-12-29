/**
 * 連開兩次：收益總表、升級確認框（同鍵重開）、統兵評價（同鍵重開與關了再開）。
 * 假引擎：真的跑 mountUiPopup / mountUiButton 與各頁的畫面程式，只數節點與看按下去的結果。
 */
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import { openCityTributeTable, askCityUpgradeConfirm } from '../assets/scripts/ui/city-tribute/CityTributePage';
import { createCommandRatingView, commandRows } from '../assets/scripts/ui/components/CommandRatingPanel';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** 只用微任務排空，不依賴 setTimeout（前面的測試可能動過計時器） */
const settle = async (): Promise<void> => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const tr = (_key: string, zh: string, ...args: string[]): string => args.reduce((s, a, i) => s.replace(`{${i}}`, a), zh);

const find = (root: Node, name: string): Node | null =>
    (root.name === name ? root : root.children.reduce<Node | null>((hit, c) => hit ?? find(c, name), null));
const countNamed = (root: Node, name: string): number =>
    (root.name === name ? 1 : 0) + root.children.reduce((n, c) => n + countNamed(c, name), 0);
const tap = (node: Node): void => { node.emit(Node.EventType.TOUCH_START); node.emit(Node.EventType.TOUCH_END); };

/** 假節點沒有 destroyAllChildren：只在這組測試期間補上，跑完還原 */
async function withNodesFake(run: () => void | Promise<void>): Promise<void> {
    const proto = Node.prototype as any;
    // 別的測試可能把這個屬性留成 undefined，看是不是函式才算有
    const had = typeof proto.destroyAllChildren === 'function';
    if (!had) proto.destroyAllChildren = function (this: any): void { for (const c of [...this.children]) c.destroy(); };
    try {
        await withNodes(run);
    } finally {
        if (!had) delete proto.destroyAllChildren;
    }
}

const emptySnapshot = (): any => ({
    season: 3,
    outlook: {
        actual: { rows: [], total: { gold: 0, grain: 0, soldiers: 0 } },
        lastSeason: { rows: [], total: { gold: 0, grain: 0, soldiers: 0 } },
        forecast: { gold: 0, grain: 0, soldiers: 0 },
        lostCities: [],
    },
    line: { key: 'x', zhTW: '' },
});

const officer = (extra: Record<string, unknown> = {}): GeneralConfig => ({
    id: 'g1', templateId: 'GEN_G1', name: '甲', gender: '男', age: 30, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 50, ...extra,
} as unknown as GeneralConfig);
const rider = officer({ str: 90, lea: 90, age: 45, troopAptitude: { CAVALRY: 'S', ARCHER: 'D' } });

export function createPopupReopenTwiceSuite(): TestSuite {
    const suite = new TestSuite('連開兩次：總表／升級確認／統兵評價');

    suite.test('收益總表：同鍵重開（沒關）只留一份內容', () => withNodesFake(async () => {
        const host = new Node('Canvas');
        host.addComponent(UITransform).setContentSize(1280, 720);
        const first = openCityTributeTable(host, emptySnapshot(), tr);
        const second = openCityTributeTable(host, emptySnapshot(), tr);
        await settle();
        const popup = find(host, 'UiPopup:cityTributeTable')!;
        const bodies = countNamed(popup, 'CityTributeBody');
        // 測完收掉，免得全式彈窗佔住彈窗層，影響後面的測試
        first.destroy();
        assert.equals(1, bodies, `同鍵重開後，內容節點應只有一份（實際 ${bodies}）`);
        assert.isTrue(first === second, '同鍵重開應回傳原本那張');
    }));

    suite.test('升級確認框：開著時再叫一次當作沒確認，不懸空、不會一次確認升兩次；關掉後可再開', () => withNodesFake(async () => {
        const host = new Node('Canvas');
        host.addComponent(UITransform).setContentSize(1280, 720);
        const view: any = {
            cityId: 'c1', cityName: '甲城', currentTier: { id: 'small', name: '小城' }, nextTier: { id: 'mid', name: '中城' },
            exp: { have: 10, need: 10 }, lastSeason: [], items: [], gains: [], largeTypeOptions: [], canUpgrade: true,
        };
        let first: boolean | undefined;
        let second: boolean | undefined;
        askCityUpgradeConfirm(host, view, undefined, tr).then((ok) => { first = ok; });
        askCityUpgradeConfirm(host, { ...view, cityId: 'c2', cityName: '乙城' }, undefined, tr).then((ok) => { second = ok; });
        await settle();
        const popup = find(host, 'UiPopup:cityTribute.upgradeConfirm')!;
        tap(find(popup, 'UiButton:city_tribute.upgrade_confirm')!);
        await settle();
        assert.isTrue(first === true, `第一次呼叫應收到「確認」（實際 ${String(first)}）`);
        assert.isTrue(second === false, `第二次呼叫應回「沒確認」（實際 ${String(second)}）`);
        let third: boolean | undefined;
        askCityUpgradeConfirm(host, view, undefined, tr).then((ok) => { third = ok; });
        await settle();
        tap(find(find(host, 'UiPopup:cityTribute.upgradeConfirm')!, 'UiButton:city_tribute.upgrade_confirm')!);
        await settle();
        assert.isTrue(third === true, `關掉後重開要能正常確認（實際 ${String(third)}）`);
    }));

    suite.test('統兵評價：同鍵重開（沒關）只留一組小牌與原因', () => withNodesFake(() => {
        const host = new Node('Canvas');
        host.addComponent(UITransform).setContentSize(1280, 720);
        const panel = new Node('panel'); panel.parent = host; panel.addComponent(UITransform).setContentSize(1280, 720);
        const stats = new Node('stats'); stats.parent = panel; stats.addComponent(UITransform).setContentSize(810, 96); stats.setPosition(0, 0, 0);
        const handle = createCommandRatingView(() => host, () => undefined);
        const rows = commandRows(rider, [], { weather: 'clear' });
        handle.show(stats, { name: '甲', rows, current: 'cavalry' });
        const chip = find(panel, 'UiButton:commandRating.chip')!;
        tap(chip);
        tap(chip);
        const popup = find(host, 'UiPopup:sortie.commandRating')!;
        assert.equals(1, countNamed(popup, 'Reasons'), `同鍵重開後，原因區應只有一份（實際 ${countNamed(popup, 'Reasons')}）`);
        
        assert.equals(1, countNamed(popup, 'UiButton:commandRating.troop_cavalry'), `兵種鈕應只有一組（實際 ${countNamed(popup, 'UiButton:commandRating.troop_cavalry')}）`);
        assert.equals(1, countNamed(popup, 'Reasons'), `同鍵重開後，原因區應只有一份（實際 ${countNamed(popup, 'Reasons')}）`);
        handle.close();
    }));

    return suite;
}
