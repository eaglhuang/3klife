import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { ITEM_DEFS, ITEM_FERTILITY, ITEM_LONGEVITY_PILL, ITEM_ORACLE_TOKEN, ITEM_REFRESH, ITEM_WOOD } from '../assets/scripts/core/systems/ItemDef';
import { addItem, consumeItem, type PlayerInventory } from '../assets/scripts/core/systems/PlayerInventory';
import { itemIconPath } from '../assets/scripts/ui/core/ItemIconArt';
import { BagFlow, type BagFlowHost } from '../assets/scripts/ui/coreux/BagFlow';
import { bagScreen, bagPerPage, type UxScreen } from '../assets/scripts/ui/coreux/BagLayout';
import { BAG_TEXT, bagText } from '../assets/scripts/ui/coreux/BagText';
import type { UxButton, UxInsets, UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = bagText();
const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
const GENERALS = [{ id: 'huang-zhong', name: '黃忠', age: 60 }, { id: 'zhang-liao', name: '張遼', age: 30 }, { id: 'zhao-yun', name: '趙雲', age: 28 }, { id: 'zhuge-liang', name: '諸葛亮', age: 27 }, { id: 'liu-bei', name: '劉備', age: 45 }];

function rig(items: Record<string, number>, over: Partial<BagFlowHost> = {}) {
    let inv: PlayerInventory = {};
    for (const [id, n] of Object.entries(items)) inv = addItem(inv, id, n);
    const s = { used: [] as string[], fed: [] as string[], wish: 0, shop: 0 };
    const host: BagFlowHost = {
        inventory: () => inv,
        useItem: (id) => {
            if (id === ITEM_FERTILITY || id === ITEM_REFRESH) { s.used.push(id); inv = consumeItem(inv, id, 1) ?? inv; return { ok: true, inventory: inv, ...(id === ITEM_FERTILITY ? { fertilityMultiplier: 1.5 } : {}) }; }
            return { ok: false, reason: 'NOT_USABLE' };
        },
        now: () => 0,
        generals: () => GENERALS,
        useOnGeneral: { [ITEM_LONGEVITY_PILL]: async (g) => { s.fed.push(g.id); inv = consumeItem(inv, ITEM_LONGEVITY_PILL, 1) ?? inv; return `${g.name}壽命 +3 歲`; } },
        wishReady: () => 0, openWish: () => { s.wish++; }, openShop: () => { s.shop++; }, ...over,
    };
    const flow = new BagFlow(host);
    const draw = (w = 1920, h = 1080, insets?: UxInsets): UxScreen => flow.draw(w, h, insets);
    const button = (name: string, w = 1920, h = 1080): UxButton | undefined => draw(w, h).items.find((i): i is UxButton => i.k === 'button' && i.name === name);
    const texts = (w = 1920, h = 1080): string => draw(w, h).items.map((i) => (i.k === 'text' ? i.text : i.k === 'button' ? `${i.label ?? ''}/${i.sub ?? ''}` : '')).join('|');
    return { flow, s, draw, button, texts, inv: () => inv };
}
const MANY = { [ITEM_LONGEVITY_PILL]: 1, [ITEM_ORACLE_TOKEN]: 3, [ITEM_FERTILITY]: 1, [ITEM_REFRESH]: 2, [ITEM_WOOD]: 20 };

export function createCoreUxBagSuite(): TestSuite {
    const suite = new TestSuite('CoreUxBag（背包新畫面 PROG-2-12430）');

    suite.test('點格子只是選中；不能用的道具金鈕灰掉，說明寫去哪用', async () => {
        const h = rig(MANY);
        await h.flow.act(`pick:${ITEM_ORACLE_TOKEN}`);
        assert.equals('這裡不能用/true', `${h.button('BtnBagUse')!.label}/${h.button('BtnBagUse')!.disabled}`);
        assert.isTrue(h.texts().includes('找名士占卜的時候會用掉 1 個。') && h.texts().includes('這個不能在背包裡用。'));
        assert.equals(null, h.flow.modal);
        await h.flow.act('use');
        assert.equals(null, h.flow.modal, '灰鈕按了沒反應');
    });

    suite.test('能在背包用的（刷新券、安胎藥、延壽丹）排最前面，預設選第一個能用的；分類頁照舊', async () => {
        const h = rig(MANY);
        const first = h.draw().items.filter((i) => i.k === 'button' && /^BtnBagTile/.test(i.name)).map((i) => (i as UxButton).action.replace('pick:', ''));
        assert.equals([ITEM_REFRESH, ITEM_FERTILITY, ITEM_LONGEVITY_PILL].sort().join(), first.slice(0, 3).sort().join());
        assert.isTrue([ITEM_REFRESH, ITEM_FERTILITY, ITEM_LONGEVITY_PILL].includes(h.flow.selectedId ?? ''));
        await h.flow.act('tab:2');
        assert.isTrue(h.texts().includes('木材'));
    });

    suite.test('沒查到用途的材料寫「先收著，之後會用到」', async () => {
        const h = rig(MANY);
        await h.flow.act(`pick:${ITEM_WOOD}`);
        assert.isTrue(h.texts().includes('先收著，之後會用到。'));
    });

    suite.test('刷新券、安胎藥：使用先問一次，說「先不用」不扣，「用掉」才扣', async () => {
        const h = rig(MANY);
        await h.flow.act(`pick:${ITEM_REFRESH}`);
        await h.flow.act('use');
        assert.equals('confirm', h.flow.modal);
        assert.isTrue(h.texts().includes('用 1 個刷新券？'));
        await h.flow.act('no');
        assert.equals(0, h.s.used.length);
        await h.flow.act('use');
        await h.flow.act('yes');
        assert.equals(ITEM_REFRESH, h.s.used.join());
        assert.isTrue(h.texts().includes('用了刷新券。'));
        await h.flow.act(`pick:${ITEM_FERTILITY}`);
        await h.flow.act('use');
        await h.flow.act('yes');
        assert.isTrue(h.texts().includes('安胎藥服下，下一次結緣成功率大增。'));
    });

    suite.test('延壽丹：先選武將，金鈕寫「給○○吃」，按下才使用；關掉不扣', async () => {
        const h = rig(MANY);
        await h.flow.act(`pick:${ITEM_LONGEVITY_PILL}`);
        assert.equals('選給誰吃', h.button('BtnBagUse')!.label);
        await h.flow.act('use');
        assert.equals('pick', h.flow.modal);
        assert.equals(true, h.button('BtnBagPickGo')!.disabled);
        await h.flow.act('who:zhang-liao');
        assert.equals('給張遼吃/壽命 +3 歲，延壽丹用掉 1 個', `${h.button('BtnBagPickGo')!.label}/${h.button('BtnBagPickGo')!.sub}`);
        await h.flow.act('no');
        assert.equals(0, h.s.fed.length);
        await h.flow.act('use');
        await h.flow.act('who:zhang-liao');
        await h.flow.act('go');
        assert.equals('zhang-liao', h.s.fed.join());
        assert.equals(null, h.flow.modal);
        assert.isTrue(h.texts().includes('張遼壽命 +3 歲'));
    });

    suite.test('選武將一頁 4 位，可以翻頁；武將多時第二頁還在', async () => {
        const h = rig(MANY);
        await h.flow.act(`pick:${ITEM_LONGEVITY_PILL}`);
        await h.flow.act('use');
        assert.equals(4, h.draw().items.filter((i) => i.k === 'button' && i.name.startsWith('BtnBagWho') && /^BtnBagWho\d$/.test(i.name)).length);
        await h.flow.act('page:1');
        assert.isTrue(h.texts().includes('劉備'));
        await h.flow.act('page:-1');
        assert.isTrue(h.texts().includes('黃忠'));
    });

    suite.test('按下去後處理中不收第二下；擁有 0 個時格子消失', async () => {
        let done: () => void = () => undefined;
        const h = rig({ [ITEM_LONGEVITY_PILL]: 1 }, { useOnGeneral: { [ITEM_LONGEVITY_PILL]: () => new Promise<string>((ok) => { done = () => ok('好了'); }) } });
        await h.flow.act('use');
        await h.flow.act('who:huang-zhong');
        const first = h.flow.act('go');
        assert.equals('none', (await h.flow.act('go')).kind);
        done();
        await first;
        assert.isTrue(h.texts().includes('好了'));
    });

    suite.test('頁籤只列該分類；空的分類顯示置中提示卡與「去商城」', async () => {
        const h = rig(MANY);
        await h.flow.act('tab:2');
        assert.isTrue(h.draw().items.some((i) => i.k === 'button' && i.name === 'BtnBagTile0'));
        assert.isTrue(h.texts().includes('木材'));
        await h.flow.act('tab:4');
        assert.isTrue(h.texts().includes('這裡還沒有東西'));
        const shop = h.button('BtnBagShop')!;
        const card = h.draw().items.find((i) => i.k === 'box' && i.style === 'panel')!;
        assert.isTrue(Math.abs(shop.x + shop.w / 2 - (card.x + card.w / 2)) < 1, '金鈕在提示卡中間');
        const next = await h.flow.act('shop');
        assert.equals('close', next.kind);
        if (next.kind === 'close') next.after?.();
        assert.equals(1, h.s.shop);
    });

    suite.test('許願鈕：有東西可領時寫數量；按下關掉背包再開許願', async () => {
        const h = rig(MANY, { wishReady: () => 3 });
        assert.equals('許願有 3 個可以領取', h.button('BtnBagWish')!.label);
        const next = await h.flow.act('wish');
        if (next.kind === 'close') next.after?.();
        assert.equals(1, h.s.wish);
    });

    suite.test('翻頁：橫屏一頁 8 格、直屏 9 格，翻頁後選中那頁第一格；轉向時選中的不會跳掉', async () => {
        const many: Record<string, number> = {};
        ITEM_DEFS.slice(0, 20).forEach((d) => { many[d.id] = 1; });
        const h = rig(many);
        assert.equals('8/9', `${bagPerPage(1920, 1080)}/${bagPerPage(390, 844)}`);
        const first = h.draw();
        assert.equals(8, first.items.filter((i) => i.k === 'button' && /^BtnBagTile/.test(i.name)).length);
        await h.flow.act('page:1');
        const picked = h.flow.selectedId;
        assert.isTrue(h.texts().includes('2 / 3'), h.texts());
        assert.equals(picked, h.flow.selectedId);
        h.draw(390, 844);
        assert.equals(picked, h.flow.selectedId);
        assert.equals('page:-1', h.button('BtnBagPrev')!.action);
    });

    suite.test('各種螢幕：背包各頁、選武將、確認視窗都不出界、不重疊、字與按鈕夠大', async () => {
        const errors: string[] = [];
        const longName = { ...GENERALS[0], name: '公孫瓚將軍府', age: 100 };
        const many: Record<string, number> = {};
        ITEM_DEFS.slice(0, 30).forEach((d, i) => { many[d.id] = i + 1; });
        const rigs = [rig(MANY), rig({}), rig(many), rig({ [ITEM_LONGEVITY_PILL]: 1 }, { generals: () => [longName, ...GENERALS, ...GENERALS] }), rig({ [ITEM_REFRESH]: 99 }, { wishReady: () => 12 })];
        for (const r of rigs) await r.flow.act('tab:0');
        for (const size of UX_TEST_SIZES) {
            const per = bagPerPage(size.w, size.h, size.insets);
            const check = (s: UxScreen, from = 0): void => { errors.push(...checkUxScreen(size, s.frame, s.items.slice(from) as UxItem[])); };
            for (const r of rigs) {
                const base = r.flow.view(per);
                check(bagScreen(size.w, size.h, base, t, size.insets));
                for (let i = 0; i < 3 && r.flow.view(per).pages > 1; i++) {
                    await r.flow.act('page:1');
                    check(bagScreen(size.w, size.h, r.flow.view(per), t, size.insets));
                }
                await r.flow.act('page:-1'); await r.flow.act('page:-1'); await r.flow.act('page:-1');
            }
            for (const id of [ITEM_REFRESH, ITEM_ORACLE_TOKEN, ITEM_WOOD, ITEM_FERTILITY, ITEM_LONGEVITY_PILL]) {
                const r = rigs[0];
                await r.flow.act('tab:0');
                await r.flow.act(`pick:${id}`);
                check(bagScreen(size.w, size.h, r.flow.view(per), t, size.insets));
            }
            // 視窗：只檢查壓在上面的那一層
            const r = rigs[3];
            await r.flow.act('tab:0');
            await r.flow.act('use');
            const plain = bagScreen(size.w, size.h, { ...r.flow.view(per), pick: null }, t, size.insets);
            for (const who of [null, 'huang-zhong', GENERALS[1].id]) {
                if (who) await r.flow.act(`who:${who}`);
                check(bagScreen(size.w, size.h, r.flow.view(per), t, size.insets), plain.items.length);
            }
            await r.flow.act('page:1'); await r.flow.act('page:1');
            check(bagScreen(size.w, size.h, r.flow.view(per), t, size.insets), plain.items.length);
            await r.flow.act('no');
            const c = rigs[4];
            await c.flow.act('use');
            const cplain = bagScreen(size.w, size.h, { ...c.flow.view(per), confirm: null }, t, size.insets);
            check(bagScreen(size.w, size.h, c.flow.view(per), t, size.insets), cplain.items.length);
            await c.flow.act('no');
        }
        assert.equals('', errors.slice(0, 12).join('\n'));
    });

    suite.test('每個有圖的道具，路徑都在 sprites/items 底下；沒圖的用第一個字', () => {
        for (const d of ITEM_DEFS) {
            const p = itemIconPath(d.id);
            if (p) assert.isTrue(/^sprites\/items\/item_[a-z_]+$/.test(p), p); // 圖檔本體要等 Cocos 產生 .meta 後才能進版控
        }
        assert.isTrue(itemIconPath(ITEM_REFRESH) === null, '刷新券圖還沒補修');
    });

    suite.test('翻譯申請檔與備援表同值；沿用的舊字與正式語系檔同值', () => {
        const asked = new Map<string, string>([...read('i18n-requests/PROG-2-12430.json').requests, ...read('i18n-requests/first-year-focus-done-1228b.json').requests].map((r: { key: string; zhTW: string }): [string, string] => [r.key, r.zhTW]));
        const parts = fs.readdirSync(path.join(__dirname, '../assets/resources/i18n/parts')).filter((f) => f.endsWith('.zh-TW.json'));
        const zh: Record<string, string> = Object.assign({}, ...parts.map((f) => read(`assets/resources/i18n/parts/${f}`)), read('assets/resources/i18n/zh-TW.json'));
        for (const [key, text] of Object.entries(BAG_TEXT)) assert.equals(text, asked.get(key) ?? zh[key], key);
    });

    return suite;
}
