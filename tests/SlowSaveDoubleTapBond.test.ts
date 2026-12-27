/**
 * SlowSaveDoubleTapBond.test.ts — 名酒結義：扣酒成功才成立；存檔中連點只扣一份
 */
import { assert, TestSuite } from './TestRunner';
import { slowSaveRig } from './helpers/slowSaveRig';
import { MercenaryPanelController } from '../assets/scripts/ui/core/MercenaryPanelController';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

/* eslint-disable @typescript-eslint/no-explicit-any */

const WINE = 'ITEM_WINE_DUKANG';
const template = { id: 'gen-merc', name: '測試', faction: 'shu', gender: '男', hp: 1000, rarityTier: 'epic' } as unknown as GeneralConfig;

async function rig(wine: number) {
    const r = slowSaveRig();
    await r.session.addItem(WINE, wine);
    r.session.setMercenaries({
        mercenaries: [{ uid: 'merc-1', daysLeft: 0, bond: 6, status: 'Trial', generalId: 'gen-merc', affection: 60 }],
        upkeep: [{ uid: 'merc-1', status: 'Active', unpaidDays: 0, frozenDaysLeft: 0 }],
        cooldowns: [],
    });
    // 名酒結義要有成年當家、對方年齡明確
    // 當家不放進名冊（這裡在數名冊人數），年齡由模板取
    r.session.setGeneralTemplates([{ ...template, age: 30 }, { ...template, id: 'head', age: 30 }]);
    (r.session as unknown as { _leadGeneralId: string })._leadGeneralId = 'head';
    return r;
}

export function createSlowSaveDoubleTapBondSuite(): TestSuite {
    const suite = new TestSuite('存檔中連點：傭兵名酒結義');

    suite.test('連點兩下只扣一份名酒、只收一次', async () => {
        const r = await rig(4);
        const saving = r.startSlowSave();
        const [a, b] = await Promise.all([r.session.bondMercenaryToRoster('merc-1', template), r.session.bondMercenaryToRoster('merc-1', template)]);
        await saving;
        assert.isTrue(a.ok, a.reason);
        assert.isFalse(b.ok);
        assert.equals(2, r.session.itemCount(WINE));
        assert.equals(1, r.session.roster.length);
    });

    suite.test('名酒扣除失敗：不入名冊、傭兵狀態不變', async () => {
        const r = await rig(2);
        (r.session as any)._consumeViaItemApi = async () => false;
        const result = await r.session.bondMercenaryToRoster('merc-1', template);
        assert.isFalse(result.ok);
        assert.equals(0, r.session.roster.length);
        assert.equals('Trial', r.session.mercenaries.mercenaries[0].status);
        assert.equals(1, r.session.mercenaries.upkeep.length);
    });

    suite.test('結義面板第二下靜默：第一次還在寫時不跳失敗提示', async () => {
        let release = (ok: boolean): void => { void ok; };
        let calls = 0;
        const panel: any = Object.create(MercenaryPanelController.prototype);
        Object.assign(panel, {
            selected: () => ({ uid: 'merc-1' }), view: () => ({ bondEnabled: true, insufficientPoints: false }),
            _t: (key: string) => key, _notice: null,
            _deps: { bond: () => { calls++; return new Promise<boolean>((done) => { release = done; }); } },
        });
        const first = panel.bondSelected();
        assert.equals(null, await panel.bondSelected(), '回 null，大廳不跳失敗提示');
        assert.equals(null, panel._notice);
        assert.equals(1, calls);
        release(true);
        assert.isTrue(await first);
    });

    return suite;
}
