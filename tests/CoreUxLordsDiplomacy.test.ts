import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createRivalWorld, NATION_DEFS, type NationState, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { tradeWithRival } from '../assets/scripts/core/systems/RivalTrade';
import { FOOD_TRADE_AMOUNT, foodTradeCost, tradeBlock } from '../assets/scripts/ui/coreux/DiplomacyModel';
import { LORDS_DIPLOMACY_SWITCH, lordsDiplomacyScreen, lordsPageOf, lordsPages, type LordsDiplomacyState } from '../assets/scripts/ui/coreux/LordsDiplomacyLayout';
import { LORDS_DIPLOMACY_TEXT, lordsDiplomacyText } from '../assets/scripts/ui/coreux/LordsDiplomacyText';
import { rivalText } from '../assets/scripts/ui/coreux/RivalText';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = lordsDiplomacyText();
const rt = rivalText();
const NAMES = ['曹操', '劉備', '孫權', '呂布', '袁紹', '劉璋', '馬騰', '孟獲', '董卓', '孫堅', '劉表', '公孫瓚', '陶謙', '孔融'];
const leader = (id: string): { id: string; name: string } => {
    const i = NATION_DEFS.findIndex((d) => d.id === id);
    return { id: NATION_DEFS[i].leaderId, name: NAMES[i] };
};
const world = (over: Partial<NationState> = {}): RivalWorld => ({ nations: createRivalWorld().nations.map((n) => (n.id === 'wu' ? { ...n, ...over } : n)) });
const wu = (w: RivalWorld): NationState => w.nations.find((n) => n.id === 'wu')!;
const state = (w: RivalWorld, over: Partial<LordsDiplomacyState> = {}): LordsDiplomacyState => ({
    nations: w.nations, leader, selected: 'wu', page: 0, gold: 3200, food: 1850, season: 4, note: '', ask: null, ...over,
});
const draw = (s: LordsDiplomacyState): UxItem[] => lordsDiplomacyScreen(1920, 1080, s, t, rt).items;
const button = (items: UxItem[], name: string): Extract<UxItem, { k: 'button' }> | undefined => items.find((d): d is Extract<UxItem, { k: 'button' }> => d.k === 'button' && d.name === name);

export function createCoreUxLordsDiplomacySuite(): TestSuite {
    const suite = new TestSuite('CoreUxLordsDiplomacy（諸侯外交新版型 PROG-2-12468）');

    suite.test('開關預設關；一頁四位、翻得到全部 14 位；不寫「已選」', () => {
        assert.isFalse(LORDS_DIPLOMACY_SWITCH.enabled);
        const w = world();
        const seen = new Set<string>();
        for (let page = 0; page < lordsPages(w.nations); page++) {
            for (const d of draw(state(w, { page }))) if (d.k === 'button' && d.name.startsWith('BtnLord_')) seen.add(d.name);
        }
        assert.equals(NATION_DEFS.length, seen.size);
        for (const { id } of w.nations) assert.isTrue(!!button(draw(state(w, { selected: id, page: lordsPageOf(w.nations, id) })), `BtnLord_${id}`), id);
        assert.isFalse(/已選|剪影/.test(JSON.stringify(draw(state(w)))));
    });

    suite.test('能不能通商與付多少，和交易規則一致', () => {
        const stock = (gold: number) => ({ gold, food: 0, troops: 0, fame: 0 });
        for (const over of [{ relation: 0 }, { relation: -1 }, { atWar: true }, { relation: 80, allied: true }, { relation: 30, tradeSeason: 4, tradeCount: 2 }, { relation: 30, tradeSeason: 3, tradeCount: 2 }]) {
            for (const gold of [0, 239, 240, 299, 300]) {
                const w = world(over);
                const real = tradeWithRival(w, 'wu', 'goldToFood', FOOD_TRADE_AMOUNT, stock(gold), 4);
                assert.equals(real.ok, tradeBlock(wu(w), gold, 4) === null, JSON.stringify({ over, gold }));
                if (real.ok) assert.equals(real.give!.amount, foodTradeCost(wu(w)));
            }
        }
        const full = button(draw(state(world({ relation: 30, tradeSeason: 4, tradeCount: 2 }))), 'BtnLords_trade');
        assert.isTrue(!!full?.disabled && full.sub === '這一季換過 2 次了');
    });

    suite.test('按通商先問一次；再想想不做事，按換才交易一次', async () => {
        const trades: string[] = [];
        const host = {
            world: () => world({ relation: 30 }), setWorld: async () => undefined, gold: () => 3200, spendGold: () => true, food: () => 1850, random: () => 0,
            season: () => 4, playerPower: () => 100, respondProposal: async () => ({ ok: true }), leader, openCampaign: () => undefined,
            trade: async (id: string, route: string, amount: number) => { trades.push(`${id} ${route} ${amount}`); return { ok: true }; },
        };
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { DiplomacyPage } = require('../assets/scripts/ui/coreux/DiplomacyPage') as { DiplomacyPage: { prototype: object } };
        const page = Object.assign(Object.create(DiplomacyPage.prototype) as object, {
            _host: host, node: { active: true }, _drag: { dragged: false }, _page: { render: () => undefined }, _selected: 'wu', _ask: null, _busy: false, _t: rt, _lordsT: t,
        }) as unknown as { _act: (a: string) => void; _note: string };
        const act = (a: string): void => page._act(a);
        act('ask:trade'); act('ask:gift'); act('no');
        assert.equals(0, trades.length);
        act('ask:trade'); act('yes'); act('yes');
        await new Promise((done) => { setTimeout(done, 0); });
        assert.equals('wu goldToFood 600', trades.join());
        assert.equals('換好了！付黃金 300，拿到糧草 600。', page._note);
    });

    suite.test('各尺寸版面（含瀏海）：各種關係、大數字、剛做完的事、最後一頁', () => {
        const states = [
            state(world()), state(world({ relation: 80, allied: true }), { gold: 1234567, food: 999999 }), state(world({ atWar: true, relation: -100 }), { gold: 0 }),
            state(world({ relation: 50, proposalBlockedUntil: 6 }), { note: '公孫瓚這次沒答應，2 季後再問。' }), state(world(), { selected: 'kongrong', page: 3 }), state(world({ fallen: true })),
        ];
        const errors = UX_TEST_SIZES.flatMap((size) => states.flatMap((s) => {
            const { frame, items } = lordsDiplomacyScreen(size.w, size.h, s, t, rt, size.insets);
            return checkUxScreen(size, frame, items);
        }));
        assert.equals('', [...new Set(errors)].slice(0, 12).join('\n'));
    });

    suite.test('確認小窗在各尺寸都放得下', () => {
        const errors = UX_TEST_SIZES.flatMap((size) => (['alliance', 'trade', 'gift'] as const).flatMap((ask) => {
            const { frame, items } = lordsDiplomacyScreen(size.w, size.h, state(world({ relation: 50 }), { ask, selected: 'gongsunzan' }), t, rt, size.insets);
            // 只看小窗本身：小窗的標題以後的項目
            const from = items.findIndex((d) => d.k === 'box' && d.x === -40);
            return checkUxScreen(size, frame, items.slice(from));
        }));
        assert.equals('', [...new Set(errors)].slice(0, 12).join('\n'));
    });

    suite.test('翻譯申請檔與備援表同值', () => {
        const { requests } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n-requests/PROG-2-12468.json'), 'utf8')) as { requests: { key: string; zhTW: string }[] };
        for (const r of requests) assert.equals(LORDS_DIPLOMACY_TEXT[r.key as keyof typeof LORDS_DIPLOMACY_TEXT], r.zhTW);
        assert.equals(Object.keys(LORDS_DIPLOMACY_TEXT).length, requests.length);
    });

    return suite;
}
