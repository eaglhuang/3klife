/**
 * 【量測用，全綠＝記錄現況】征伐、太守府確認窗：在同一個螢幕座標快按兩下，第二下會不會落在「確定」上。
 * 真的：campaignBoard／governorHallScreen 版面、CampaignPage／GovernorHallPage 的 _act、TapGuard（假時鐘）、
 *       CampaignModel.sortie、LobbyRivalModel 接線、GameSession。
 * 假的：節點與繪製（命中測試照 UxPainter：按鈕節點依序重用，後畫的蓋在上面）、錢包。
 */
import { assert, TestSuite } from '../TestRunner';
import { TapGuard } from '../../assets/scripts/core/systems/TapGuardCore';
import { campaignBoard } from '../../assets/scripts/ui/coreux/CampaignLayout';
import { governorHallScreen } from '../../assets/scripts/ui/coreux/GovernorHallLayout';
import { campaignHostOf, governorHostOf } from '../../assets/scripts/ui/scenes/lobby/LobbyRivalModel';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

const t = (k: string): string => k;

function rig(gold: number) {
    const session: any = new GameSession(1);
    session.setRosterStore(new InMemoryRosterStore([{ id: 'g1', name: '甲', faction: 'shu', hp: 1000, str: 99, int: 99, lea: 99 } as never]));
    const wallet = { gold };
    const ctx: any = {
        node: {}, session: () => session, lookup: undefined, bringToFront: () => undefined, nameOf: () => '君',
        gold: () => wallet.gold, spendGold: (n: number) => { if (wallet.gold < n) return false; wallet.gold -= n; return true; },
        grantGold: (n: number) => { wallet.gold += n; }, random: () => 0.5, openDomestic: () => undefined, refresh: () => undefined,
    };
    return { session, wallet, ctx };
}

/** 依時間點在同一座標點兩下（或一下）；每一下打到最上層的按鈕節點，再過真的 TapGuard */
async function tapAt(pos: { x: number; y: number }, times: number[], draw: () => any[], act: (a: string) => void): Promise<string[]> {
    let now = 1_000_000;
    const guard = new TapGuard({ now: () => now });
    const pool: Array<{ name: string }> = [];
    const hit: string[] = [];
    for (const at of times) {
        now = 1_000_000 + at;
        const buttons = draw().filter((i) => i.k === 'button');
        buttons.forEach((b, i) => { pool[i] ??= { name: b.name }; pool[i].name = b.name; });
        let top = -1;
        buttons.forEach((b, i) => { if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) top = i; });
        if (top < 0) { hit.push('-'); continue; }
        if (!guard.accept(pool[top])) { hit.push(`擋:${pool[top].name}`); continue; }
        hit.push(pool[top].name);
        act(buttons[top].action);
        await new Promise((r) => setTimeout(r, 0));
    }
    return hit;
}

function campaign(width: number, height: number) {
    const { CampaignPage } = require('../../assets/scripts/ui/coreux/CampaignPage');
    const r = rig(10000);
    const host = campaignHostOf(r.ctx, () => undefined);
    const page: any = Object.create(CampaignPage.prototype);
    const nationId = host.world().nations[0].id;
    Object.assign(page, {
        _host: host, _t: t, _selected: nationId, _wanted: null, _confirming: false, _note: '', _result: null, _busy: false,
        _drag: { dragged: false, scroll: 0 }, _page: { render: () => undefined }, node: { active: true },
    });
    const draw = (): any[] => page._result ? [] : campaignBoard(width, height, {
        nations: host.world().nations, leader: host.leader, selected: page._selected, scroll: 0, gold: host.gold(),
        squad: host.squad(), left: host.sortiesLeft(), wanted: page._wanted, confirming: page._confirming, note: page._note,
    }, t as never).items;
    return { ...r, host, page, draw, nationId, nation: () => host.world().nations.find((n) => n.id === nationId)! };
}

const rect = (items: any[], name: string): any => items.find((i) => i.name === name);

export function createCampaignGovernorDoubleClickSuite(): TestSuite {
    const suite = new TestSuite('量測：征伐／太守府確認窗快按兩下');

    suite.test('掃描各版面：確認鈕與主鈕重疊的尺寸', async () => {
        const found: string[] = [];
        const sizes: Array<[number, number]> = [];
        for (let w = 1440; w <= 2640; w += 30) sizes.push([w, 1080]);
        for (let h = 1440; h <= 2640; h += 60) sizes.push([1080, h]);
        for (const [w, h] of sizes) {
            const c = campaign(w, h);
            for (const wanted of [null, 'war']) {
                c.page._wanted = wanted;
                c.page._confirming = false;
                const main = c.draw().find((i) => i.k === 'button' && i.action === 'main');
                c.page._confirming = true;
                const yes = rect(c.draw(), 'BtnConfirmYes');
                const oy = Math.min(main.y + main.h, yes.y + yes.h) - Math.max(main.y, yes.y);
                const ox = Math.min(main.x + main.w, yes.x + yes.w) - Math.max(main.x, yes.x);
                if (ox > 0 && oy > 0) found.push(`${w}x${h} ${wanted ?? 'sortie'} 重疊 ${Math.round(ox)}x${Math.round(oy)}`);
            }
        }
        console.log(`    ${found.join(' | ') || '沒有'}`);
    });

    for (const [w, h] of [[2340, 1080], [1920, 1080]] as const) {
        for (const times of [[0], [0, 150], [0, 350]]) {
            suite.test(`征伐 ${w}x${h} 主鈕上緣點 ${times.join('/')}ms`, async () => {
                const c = campaign(w, h);
                const main = c.draw().find((i) => i.k === 'button' && i.action === 'main');
                c.page._confirming = true;
                const yes = rect(c.draw(), 'BtnConfirmYes');
                c.page._confirming = false;
                // 主鈕上緣往下 10、確認鈕橫向範圍內
                const pos = { x: (Math.max(main.x, yes.x) + Math.min(main.x + main.w, yes.x + yes.w)) / 2, y: main.y + 10 };
                const before = { gold: c.wallet.gold, rel: c.nation().relation, left: c.host.sortiesLeft(), war: c.nation().atWar };
                const hit = await tapAt(pos, times, c.draw, (a) => c.page._act(a));
                console.log(`    hit=${hit.join(',')} 金 ${before.gold}->${c.wallet.gold} 交情 ${before.rel}->${c.nation().relation} 交戰 ${before.war}->${c.nation().atWar} 剩餘次數 ${before.left}->${c.host.sortiesLeft()}`);
                const through = w === 2340 && times.length === 2;
                assert.equals(through ? (before.left as number) - 1 : before.left, c.host.sortiesLeft());
            });
        }
    }

    for (const [w, h] of [[1920, 1080], [2340, 1080], [1080, 1920]] as const) {
        for (const times of [[0], [0, 350]]) {
            suite.test(`太守府 ${w}x${h} 升級鈕中心點 ${times.join('/')}ms`, async () => {
                const { GovernorHallPage } = require('../../assets/scripts/ui/coreux/GovernorHallPage');
                const r = rig(100000);
                r.session._military = { ...r.session._military, food: 10000 };
                const host = governorHostOf(r.ctx, () => undefined);
                const page: any = Object.create(GovernorHallPage.prototype);
                Object.assign(page, { _host: host, _confirming: false, _page: { render: () => undefined }, node: { active: true } });
                const draw = (): any[] => governorHallScreen(w, h, host.state(), page._confirming, t as never).items;
                const main = rect(draw(), 'BtnGovernorMain');
                const hit = await tapAt({ x: main.x + main.w / 2, y: main.y + main.h / 2 }, times, draw, (a) => page._act(a));
                console.log(`    hit=${hit.join(',')} 金扣 ${100000 - r.wallet.gold} 糧扣 ${10000 - r.session.military.food}`);
                assert.equals(100000, r.wallet.gold);
            });
        }
    }

    suite.test('對照組：升級按確定一次扣 4000 金 1000 糧；重入再呼叫一次不再扣', async () => {
        const r = rig(100000);
        r.session._military = { ...r.session._military, food: 10000 };
        const host = governorHostOf(r.ctx, () => undefined);
        host.upgrade();
        host.upgrade();
        console.log(`    金扣 ${100000 - r.wallet.gold} 糧扣 ${10000 - r.session.military.food}`);
        assert.equals(4000, 100000 - r.wallet.gold);
        assert.equals(1000, 10000 - r.session.military.food);
    });
    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createCampaignGovernorDoubleClickSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
