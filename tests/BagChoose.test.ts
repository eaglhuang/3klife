/**
 * BagChoose.test.ts — PROG-2-12418 背包新畫面（選一格、按使用、確認一次）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { BagChooseController, BAG_USABLE_ITEMS } from '../assets/scripts/ui/core/BagChooseController';
import { ITEM_LONGEVITY_PILL, ITEM_ORACLE_TOKEN, ITEM_REFRESH } from '../assets/scripts/core/systems/ItemDef';
import { addItem, consumeItem, itemCount, type PlayerInventory } from '../assets/scripts/core/systems/PlayerInventory';

const SPEC = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec');

function rig(items: Record<string, number>) {
    let inv: PlayerInventory = {};
    for (const [id, n] of Object.entries(items)) inv = addItem(inv, id, n);
    const st = { used: [] as string[], picked: [] as string[] };
    const c = new BagChooseController({
        inventory: () => inv,
        useItem: (id) => {
            if (!BAG_USABLE_ITEMS.includes(id)) return { ok: false, reason: 'NOT_USABLE' };
            st.used.push(id);
            inv = consumeItem(inv, id, 1) ?? inv;
            return { ok: true, inventory: inv } as never;
        },
        now: () => 0,
        generalTargetUses: { [ITEM_LONGEVITY_PILL]: async (t) => { st.picked.push(t.id); inv = consumeItem(inv, ITEM_LONGEVITY_PILL, 1) ?? inv; return `${t.name}長壽了`; } },
        pickGeneral: (cb) => cb({ id: 'cao-cao', name: '曹操' }),
    });
    c.open();
    return { c, st, inv: () => inv };
}
function ids(file: string): Set<string> {
    const out = new Set<string>();
    const walk = (n: any): void => { if (n.id) out.add(n.id); (n.children ?? []).forEach(walk); };
    walk(JSON.parse(fs.readFileSync(path.join(SPEC, 'layouts', file), 'utf8')).root);
    return out;
}

export function createBagChooseSuite(): TestSuite {
    const suite = new TestSuite('BagChoose (背包新畫面 PROG-2-12418)');

    suite.test('能用的道具金鈕寫「使用」；不能用的灰掉並說明；點格子只是選中', () => {
        const { c } = rig({ [ITEM_REFRESH]: 2, [ITEM_ORACLE_TOKEN]: 1 });
        let v = c.getView();
        const names = [0, 1].map((i) => v.texts[`bagTileName${i}`]);
        assert.isTrue(names.length === 2 && names.every((n) => n.length > 0));
        const idx = [0, 1].find((i) => v.texts[`bagTileName${i}`] !== '' && c.select(i) && c.selectedId === ITEM_ORACLE_TOKEN) as number;
        v = c.getView();
        assert.isTrue(idx !== undefined);
        assert.isFalse(v.enabled.btnBagUse, '令牌不能在背包用');
        assert.equals('這裡不能用', v.texts.bagUseLabel);
        assert.isTrue(v.texts.bagDetailHint.includes('不能在背包裡用'));
        assert.isFalse(c.askUse());
        c.select(idx === 0 ? 1 : 0);
        v = c.getView();
        assert.equals('使用', v.texts.bagUseLabel);
        assert.isTrue(v.enabled.btnBagUse);
    });

    suite.test('按使用先問一次；先不用不扣；用掉才扣一個', async () => {
        const { c, st, inv } = rig({ [ITEM_REFRESH]: 2 });
        assert.isTrue(c.askUse());
        assert.isTrue(c.getView().actives.bagConfirm);
        c.cancel();
        assert.equals(0, st.used.length);
        assert.equals(2, itemCount(inv(), ITEM_REFRESH));
        c.askUse();
        assert.isTrue(await c.confirmUse());
        assert.equals(1, st.used.length);
        assert.equals(1, itemCount(inv(), ITEM_REFRESH));
        assert.isFalse(await c.confirmUse(), '沒再按使用，不能重複確認');
    });

    suite.test('延壽丹先選武將再確認，確認才用', async () => {
        const { c, st } = rig({ [ITEM_LONGEVITY_PILL]: 1 });
        assert.isTrue(c.askUse());
        const v = c.getView();
        assert.isTrue(v.actives.bagConfirm);
        assert.isTrue(v.texts.bagConfirmText.includes('曹操'));
        assert.equals(0, st.picked.length);
        assert.isTrue(await c.confirmUse());
        assert.equals('cao-cao', st.picked[0]);
        assert.isTrue(c.getView().actives.btnBagShop, '用完變空，導向商城');
    });

    suite.test('背包空：顯示提示與去商城；超過 8 樣會分頁', () => {
        const e = rig({}).c.getView();
        assert.isTrue(e.actives.bagEmpty && e.actives.btnBagShop && !e.actives.bagDetail);
        const many = rig({ [ITEM_REFRESH]: 1, [ITEM_ORACLE_TOKEN]: 1, [ITEM_LONGEVITY_PILL]: 1, ITEM_ADMISSION_TOKEN: 1, ITEM_JOB_ORDER: 1, ITEM_VITALITY_PILL: 1, ITEM_FERTILITY: 1, ITEM_TREASURE: 1, ITEM_STONE: 1, ITEM_WOOD: 1 });
        assert.isTrue(many.c.getView().actives.btnBagNext);
        many.c.turnPage(1);
        assert.isTrue(many.c.getView().actives.btnBagPrev);
    });

    suite.test('版面：橫直兩版含每個節點 id（含確認與空狀態）；畫面宣告直式', async () => {
        const r = rig({ [ITEM_REFRESH]: 1 }); r.c.askUse();
        const many = rig({ [ITEM_REFRESH]: 1, [ITEM_ORACLE_TOKEN]: 1, [ITEM_LONGEVITY_PILL]: 1, ITEM_ADMISSION_TOKEN: 1, ITEM_JOB_ORDER: 1, ITEM_VITALITY_PILL: 1, ITEM_FERTILITY: 1, ITEM_TREASURE: 1, ITEM_STONE: 1, ITEM_WOOD: 1 });
        const views = [rig({ [ITEM_REFRESH]: 1 }).c.getView(), r.c.getView(), rig({}).c.getView(), many.c.getView()];
        for (const f of ['bag-choose-main.json', 'bag-choose-main.portrait.json']) {
            const have = ids(f);
            for (const v of views) for (const k of [...Object.keys(v.texts), ...Object.keys(v.actives), ...Object.keys(v.enabled)]) assert.isTrue(have.has(k), `${f} 缺節點 ${k}`);
        }
        const screen = JSON.parse(fs.readFileSync(path.join(SPEC, 'screens', 'bag-choose-screen.json'), 'utf8'));
        assert.equals('bag-choose-main.portrait', screen.layoutPortrait);
    });
    return suite;
}
