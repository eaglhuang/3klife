// 名酒結義開放：點夠／點不夠有酒／點不夠沒酒／確認窗取消／慢速存檔連點
import { TestSuite, assert } from './TestRunner';
import { MercenaryPanelController } from '../assets/scripts/ui/core/MercenaryPanelController';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { MercenaryState } from '../assets/scripts/core/systems/MercenaryBond';
import { slowSaveRig } from './helpers/slowSaveRig';

const WINE = 'ITEM_WINE_DUKANG';
const template = { id: 'h-wine', name: '名酒客', gender: '男', rarityTier: 'epic', str: 70, int: 60, hp: 100 } as unknown as GeneralConfig;

async function setup(points: number, bottles: number, answer = true) {
    const rig = slowSaveRig();
    rig.session.startNewGame(7);
    if (bottles > 0) await rig.api.cmd('item.grant', { itemId: WINE, qty: bottles, source: 'REWARD' });
    const merc: MercenaryState = { uid: 'merc-1', daysLeft: 0, bond: 6, affection: 60, status: 'Trial', generalId: template.id };
    const s = rig.session as any;
    // 名酒結義要有成年當家、對方年齡明確
    rig.session.setGeneralTemplates([{ ...template, age: 30 }]);
    s._roster.replaceAll([{ ...template, id: 'head', age: 30 }]);
    s._leadGeneralId = 'head';
    s._mercenaries = { ...s._mercenaries, mercenaries: [merc] };
    s._bondPoints = points;
    const prompts: string[] = [];
    const panel = new MercenaryPanelController({
        mercenaries: () => rig.session.mercenaries.mercenaries,
        info: () => ({ originalOwnerName: '舊主', generalName: template.name!, rarity: 'SSR' }),
        bondPoints: () => rig.session.bondPoints,
        payment: () => ({ plan: rig.session.bondPaymentPlan(template), wineName: '杜康佳釀' }),
        confirmWine: async (body) => { prompts.push(body); return answer; },
        bond: async (uid, allowWine) => (await rig.session.bondMercenaryToRoster(uid, template, allowWine)).ok,
    });
    const status = () => rig.session.mercenaries.mercenaries[0].status;
    return { rig, panel, prompts, status, bottles: () => rig.session.itemCount(WINE) };
}

export function createMercenaryWineBondSuite(): TestSuite {
    const suite = new TestSuite('名酒結義開放');

    suite.test('點數足夠：不跳確認、扣點不扣酒', async () => {
        const t = await setup(9999, 2);
        assert.equals(true, await t.panel.bondSelected());
        assert.equals(0, t.prompts.length);
        assert.equals(2, t.bottles());
        assert.equals('Bonded', t.status());
    });

    suite.test('點數不足有名酒：按鈕可按，確認後扣酒結義', async () => {
        const t = await setup(0, 2);
        const view = t.panel.getFlowView();
        assert.isTrue(view.enabled.btnMercBond);
        assert.equals('名酒結義（2 瓶）', view.texts.btnMercBondLabel);
        assert.equals('結義點數不足，可改用名酒結義', view.texts.mercNotice);
        assert.equals(true, await t.panel.bondSelected());
        assert.equals('要用掉 2 瓶杜康佳釀，將 名酒客 納為永久武將？', t.prompts.join('|'));
        assert.equals(0, t.bottles());
        assert.equals('Bonded', t.status());
    });

    suite.test('點數不足沒有名酒：按鈕停用並說明原因', async () => {
        const t = await setup(0, 1);
        const view = t.panel.getFlowView();
        assert.isFalse(view.enabled.btnMercBond);
        assert.equals('名酒不足，無法結義', view.texts.mercNotice);
        assert.equals(false, await t.panel.bondSelected());
        assert.equals(0, t.prompts.length);
        assert.equals(1, t.bottles());
    });

    suite.test('確認窗按取消：不扣酒、不結義，回 null', async () => {
        const t = await setup(0, 2, false);
        assert.equals(null, await t.panel.bondSelected());
        assert.equals(2, t.bottles());
        assert.equals('Trial', t.status());
    });

    suite.test('沒經過確認不准用酒', async () => {
        const t = await setup(0, 2);
        assert.isFalse((await t.rig.session.bondMercenaryToRoster('merc-1', template, false)).ok);
        assert.equals(2, t.bottles());
    });

    suite.test('慢速存檔中連點：只問一次、只扣一次', async () => {
        const t = await setup(0, 4);
        const save = t.rig.startSlowSave();
        const results = await Promise.all([t.panel.bondSelected(), t.panel.bondSelected()]);
        await save;
        assert.equals('true,null', results.map(String).join(','));
        assert.equals(1, t.prompts.length);
        assert.equals(2, t.bottles());
    });

    return suite;
}
