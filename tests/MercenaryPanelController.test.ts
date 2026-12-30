import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    MERC_PANEL_MAX_ROWS,
    MercenaryPanelController,
    MercenaryPanelDeps,
} from '../assets/scripts/ui/core/MercenaryPanelController';
import { buildMercenaryNameplateRows } from '../assets/scripts/ui/core/MercenaryNameplateRows';
import type { MercenaryState } from '../assets/scripts/core/systems/MercenaryBond';

function readJson(relative: string): any {
    return JSON.parse(readFileSync(join(__dirname, '..', relative), 'utf8'));
}

const TRIAL: MercenaryState = { uid: 'm1', daysLeft: 0, bond: 6, affection: 60, status: 'Trial', generalId: 'zhang-fei' };
const EXPIRED: MercenaryState = { uid: 'm2', daysLeft: 0, bond: 3, status: 'Expired', generalId: 'guan-yu' };

function makeDeps(overrides: Partial<MercenaryPanelDeps> = {}): MercenaryPanelDeps {
    return {
        mercenaries: () => [TRIAL, EXPIRED],
        info: (state) => ({ originalOwnerName: '原主甲', generalName: `名${state.generalId}`, rarity: 'R' }),
        bondPoints: () => 500,
        bond: async () => true,
        ...overrides,
    };
}

export function createMercenaryPanelControllerSuite(): TestSuite {
    const suite = new TestSuite('MercenaryPanelController (MERC-07 畫面流程)');

    suite.test('預設選中第一位，文字來自 buildMercenaryPanelView', () => {
        const controller = new MercenaryPanelController(makeDeps());
        assert.equals('m1', controller.selected()!.uid);
        const view = controller.getFlowView();
        assert.equals('結義倒數：0 日', view.texts.mercCountdown);
        assert.isTrue(view.actives.mercConfirm);
        assert.equals('結義進度：6/6　插畫 1/5', view.texts.mercBond);
        assert.equals('原主：原主甲', view.texts.mercNametag);
        assert.equals('名zhang-fei', view.texts.mercRow0Name);
        assert.isTrue(view.actives.mercDetail);
        assert.isTrue(view.enabled.btnMercBond);
    });

    suite.test('點列切換到已離隊的傭兵：顯示告別文字，結義按鈕停用', () => {
        const controller = new MercenaryPanelController(makeDeps());
        controller.select(1);
        const view = controller.getFlowView();
        assert.isTrue(view.actives.mercFarewell);
        assert.isFalse(view.actives.mercConfirm);
        assert.isFalse(view.enabled.btnMercBond);
        assert.equals('檢視中', view.texts.btnMercRow1Label);
        assert.equals('選取', view.texts.btnMercRow0Label);
    });

    suite.test('點數不足時不呼叫結義，提示點數不足', async () => {
        let called = false;
        const controller = new MercenaryPanelController(makeDeps({
            bondPoints: () => 10,
            bond: async () => { called = true; return true; },
        }));
        assert.equals(false, await controller.bondSelected());
        assert.isFalse(called);
        assert.equals('結義點數不足', controller.getFlowView().texts.mercNotice);
        assert.isTrue(controller.getFlowView().actives.mercNotice);
    });

    suite.test('試用未滿六日時不可結義，提示未完成試用', async () => {
        const controller = new MercenaryPanelController(makeDeps({
            mercenaries: () => [{ ...TRIAL, daysLeft: 2, bond: 4 }],
        }));
        assert.equals(false, await controller.bondSelected());
        assert.equals('尚未滿足結義條件，請看條件清單', controller.getFlowView().texts.mercNotice);
    });

    suite.test('點數足夠時結義選中的傭兵，成功後提示清除', async () => {
        const seen: string[] = [];
        const controller = new MercenaryPanelController(makeDeps({
            bond: async (uid) => { seen.push(uid); return true; },
        }));
        assert.equals(true, await controller.bondSelected());
        assert.equals('m1', seen[0]);
        assert.isFalse(controller.getFlowView().actives.mercNotice);
    });

    suite.test('沒有傭兵時列為空，面板不顯示細節', () => {
        const controller = new MercenaryPanelController(makeDeps({ mercenaries: () => [] }));
        const view = controller.getFlowView();
        assert.equals('目前沒有傭兵\n試用招募：年滿 18 歲、持有試用券即可招募。', view.texts.mercEmptyLabel);
        assert.isFalse(view.actives.mercDetail);
        assert.isFalse(view.actives.mercRow0);
        assert.isFalse(view.enabled.btnMercBond);
    });

    suite.test('列上限為 MERC_PANEL_MAX_ROWS，超出的傭兵不顯示', () => {
        const many: MercenaryState[] = Array.from({ length: 9 }, (_, i) => ({
            uid: `u${i}`, daysLeft: 1, bond: 1, status: 'Trial', generalId: `g${i}`,
        }));
        const controller = new MercenaryPanelController(makeDeps({ mercenaries: () => many }));
        assert.equals(MERC_PANEL_MAX_ROWS, controller.rows().length);
    });

    suite.test('名牌點擊依 uid 選取；不在名單的 uid 不變動選中項', () => {
        const controller = new MercenaryPanelController(makeDeps());
        assert.isTrue(controller.selectUid('m2'));
        assert.equals('m2', controller.selected()!.uid);
        assert.isFalse(controller.selectUid('nobody'));
        assert.equals('m2', controller.selected()!.uid);
    });

    suite.test('名牌列文字：試用中顯示剩餘日數，已結義與已離隊各自一句', () => {
        const rows = buildMercenaryNameplateRows(
            [
                { uid: 'a', daysLeft: 3, bond: 3, status: 'Trial', generalId: 'zhang-fei' },
                { uid: 'b', daysLeft: 0, bond: 6, status: 'Bonded', generalId: 'guan-yu' },
                { uid: 'c', daysLeft: 0, bond: 2, status: 'Expired', generalId: 'liu-bei' },
            ],
            (state) => ({ originalOwnerName: '原主未定', generalName: `名${state.generalId}`, rarity: 'R' }),
        );
        assert.equals(3, rows.length);
        assert.equals('名zhang-fei', rows[0].nameText);
        assert.equals('試用中・剩 3 日', rows[0].statusText);
        assert.equals('已結義', rows[1].statusText);
        assert.equals('已離隊', rows[2].statusText);
        assert.equals('a,b,c', rows.map(row => row.uid).join(','));
    });

    suite.test('名牌列帶原主與稀有度文字，面板 flow view 輸出到 mercRow{i}Meta', () => {
        const controller = new MercenaryPanelController(makeDeps());
        const view = controller.getFlowView();
        assert.equals('原主甲・R', view.texts.mercRow0Meta);
        assert.equals('原主甲・R', view.texts.mercRow1Meta);
        assert.equals('', view.texts.mercRow2Meta);
        assert.isTrue(view.actives.mercRow1);
        assert.isFalse(view.actives.mercRow2);
        const rows = buildMercenaryNameplateRows(
            [TRIAL],
            (state) => ({ originalOwnerName: '原主甲', generalName: `名${state.generalId}`, rarity: 'SSR' }),
        );
        assert.equals('原主甲・SSR', rows[0].metaText);
    });

    suite.test('名牌列上限與傭兵面板列數一致', () => {
        const many: MercenaryState[] = Array.from({ length: 9 }, (_, i) => ({
            uid: `u${i}`, daysLeft: 1, bond: 1, status: 'Trial', generalId: `g${i}`,
        }));
        const rows = buildMercenaryNameplateRows(many, (state) => ({ originalOwnerName: '原主未定', generalName: state.generalId ?? '', rarity: 'R' }));
        assert.equals(MERC_PANEL_MAX_ROWS, rows.length);
    });

    suite.test('layout 節點 id 涵蓋所有 flow key，skin slot 都已定義', () => {
        const layout = readJson('assets/resources/ui-spec/layouts/mercenary-panel-main.json');
        const skin = readJson('assets/resources/ui-spec/skins/mercenary-panel-screen.skin.json');
        const screen = readJson('assets/resources/ui-spec/screens/mercenary-panel-screen.json');
        const ids = new Set<string>();
        const slots: string[] = [];
        const walk = (node: any): void => {
            if (!node || typeof node !== 'object') return;
            if (typeof node.id === 'string') ids.add(node.id);
            if (typeof node.skinSlot === 'string') slots.push(node.skinSlot);
            if (typeof node.styleSlot === 'string') slots.push(node.styleSlot);
            for (const child of node.children ?? []) walk(child);
        };
        walk(layout.root);
        const view = new MercenaryPanelController(makeDeps()).getFlowView();
        const keys = [...Object.keys(view.texts), ...Object.keys(view.actives), ...Object.keys(view.enabled)];
        for (const key of keys) {
            assert.isTrue(ids.has(key), `layout 缺少節點 ${key}`);
        }
        for (const slot of slots) {
            assert.isTrue(slot in skin.slots, `skin 缺少 ${slot}`);
        }
        assert.equals(layout.id, screen.layout);
        assert.equals(skin.id, `${screen.skin}`);
    });

    suite.test('試用招募：有券才可按，成功後選中新傭兵並提示；無可招武將時提示', async () => {
        const list = [TRIAL];
        let tickets = 1;
        const controller = new MercenaryPanelController(makeDeps({
            mercenaries: () => list,
            trialTickets: () => tickets,
            hire: async () => { list.push({ ...EXPIRED, uid: 'm9' }); tickets -= 1; return '趙雲'; },
        }));
        assert.isTrue(controller.getFlowView().enabled.btnMercHire);
        assert.equals('試用招募（試用券 1）', controller.getFlowView().texts.btnMercHireLabel);
        assert.isTrue(await controller.hireTrial());
        assert.equals('m9', controller.selected()!.uid);
        assert.equals('趙雲 願為主公效力六日', controller.getFlowView().texts.mercNotice);
        assert.isFalse(controller.getFlowView().enabled.btnMercHire);
        assert.isFalse(await controller.hireTrial());
        assert.equals('試用券不足', controller.getFlowView().texts.mercNotice);
        const none = new MercenaryPanelController(makeDeps({ trialTickets: () => 3, hire: async () => null }));
        assert.isFalse(await none.hireTrial());
        assert.equals('目前沒有可試用的武將', none.getFlowView().texts.mercNotice);
    });

    suite.test('結義按鈕點數依稀有度（SSR 600、UR 1200），與實際扣點同源', () => {
        const ur = new MercenaryPanelController(makeDeps({ mercenaries: () => [EXPIRED], bondPoints: () => 700, info: () => ({ originalOwnerName: '甲', generalName: '關羽', rarity: 'UR' }) }));
        assert.equals('結義（1200 點）', ur.getFlowView().texts.btnMercBondLabel);
        const ssr = new MercenaryPanelController(makeDeps({ mercenaries: () => [EXPIRED], bondPoints: () => 700, info: () => ({ originalOwnerName: '甲', generalName: '黃忠', rarity: 'SSR' }) }));
        assert.equals('結義（600 點）', ssr.getFlowView().texts.btnMercBondLabel);
    });

    return suite;
}
