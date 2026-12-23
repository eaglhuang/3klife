// @spec-source → 第 12 版修錯分工 1、5、7、9（PROG-2-12461）
import { assert, TestSuite } from './TestRunner';
import {
    FRESH_OPENING_OFFER_STATE, nextOpeningOffer, normalizeOpeningOfferState, parseOpeningOfferTable, resolveOpeningOffer,
    type OpeningOfferState, type OpeningOfferTable,
} from '../assets/scripts/core/systems/OpeningOffer';
import { OpeningOfferPopupController } from '../assets/scripts/ui/core/OpeningOfferPopupController';
import { isLobbyPanelNode, isLobbyPanelOpen } from '../assets/scripts/ui/core/FullscreenPageGate';
import {
    mailboxEntryAnchor, mailboxEntrySize, offerMayOpen, PORTRAIT_ACTION_ROW_BOTTOM, PORTRAIT_ACTION_ROW_HEIGHT, StreetEntryGate, year1BarStep,
} from '../assets/scripts/ui/core/LobbyOverlayRules';
import { lobbyEntryRects } from '../assets/scripts/ui/core/LobbyEntryLayout';
import * as fs from 'fs';
import * as path from 'path';

function loadTable(): OpeningOfferTable {
    const parsed = parseOpeningOfferTable(JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/data/opening-offers.json'), 'utf8')));
    if (!parsed.ok) throw new Error(parsed.issues.join('; '));
    return parsed.table;
}

const T0 = 1_800_000_000_000;

function offerRig(blocked: { on: boolean }) {
    const table = loadTable();
    const s = { state: { ...FRESH_OPENING_OFFER_STATE } as OpeningOfferState, season: 3 };
    const host = { node: { active: false }, binder: null };
    const popup = new OpeningOfferPopupController({
        mountHost: async () => host as never,
        apply: () => undefined,
        next: (t) => nextOpeningOffer(table, s.state, { leadSelected: true, tutorialBlocking: false, now: t, season: s.season }),
        resolve: async (id, outcome, t) => {
            const r = resolveOpeningOffer(table, s.state, id, outcome, true, t, s.season);
            if (r.ok) s.state = r.state;
            return r.ok;
        },
        now: () => T0,
        isReady: () => true,
        isBlocked: () => blocked.on,
        toast: () => undefined,
    });
    return { table, s, host, popup };
}

export function createLobbyOverlayRulesSuite(): TestSuite {
    const suite = new TestSuite('LobbyOverlayRules（第 12 版修錯 1、5、7、9 PROG-2-12461）');

    suite.test('1. 出去逛逛鈕：商城子選單展開時讓開，收起或沒有理由才顯示；多個理由要全部解除', () => {
        const g = new StreetEntryGate();
        assert.isFalse(g.suppressed);
        g.set('cityhub-submenu', true);
        assert.isTrue(g.suppressed, '子選單開著：鈕收起，點倉庫、背包正中央不會進大街');
        g.set('other', true);
        g.set('cityhub-submenu', false);
        assert.isTrue(g.suppressed, '還有別的理由');
        g.set('other', false);
        assert.isFalse(g.suppressed);
    });

    suite.test('1. 子選單共用同一個節點：培育（祠堂、關係圖鑑）、商城等每個分類展開都會讓出去逛逛鈕讓開', () => {
        const src = fs.readFileSync(path.join(process.cwd(), 'assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        const fn = src.slice(src.indexOf('private _syncCityHubSubMenuLayer('), src.indexOf('private _refreshCityHub('));
        assert.isTrue(fn.includes("streetEntryGate.set('cityhub-submenu', overHall)"), '登記讓位');
        assert.isFalse(/_cityHubCategory\s*(===|!==)/.test(fn), '不分分類，全部都登記');
        assert.isTrue(src.includes("this._syncCityHubSubMenuLayer(subMenuNode)"), '每次刷新底欄子選單都走同一個同步');
        assert.equals(1, (src.match(/getNode\('subMenu'\)/g) ?? []).length >= 1 ? 1 : 0, '只有一個 subMenu 節點');
    });

    suite.test('5. 目標條：開整頁就收起、關了叫回來、本頁照常；新畫面（背包、倉庫、外交）也算整頁', () => {
        assert.equals('hide', year1BarStep(true, true, false));
        assert.equals('none', year1BarStep(true, false, true), '已收起不重複動作');
        assert.equals('show', year1BarStep(false, false, true));
        assert.equals('none', year1BarStep(false, true, false), '大廳本頁、沒被收過：不動');
        for (const name of ['BagPage', 'WarehousePage', 'DiplomacyPage', 'CampaignPage', 'GovernorHallPage', 'RecruitPage', 'SettingsPage', 'MindMailboxPanel']) {
            assert.isTrue(isLobbyPanelNode(name), name);
        }
        assert.isFalse(isLobbyPanelNode('Year1GoalsHost'));
        assert.isFalse(isLobbyPanelNode('LobbyHallHost'));
        const kids = [{ name: 'LobbyHallHost', activeInHierarchy: true }, { name: 'Year1GoalsHost', activeInHierarchy: true }, { name: 'BagPage', activeInHierarchy: true }];
        assert.isTrue(isLobbyPanelOpen(kids));
        assert.isFalse(isLobbyPanelOpen([kids[0], kids[1], { name: 'BagPage', activeInHierarchy: false }]));
    });

    suite.test('7. 來信一季最多一封：婉拒就結束，同一季不再跳第二封，下一季才再來', async () => {
        const r = offerRig({ on: false });
        await r.popup.mount();
        assert.isTrue(r.popup.tryOpen());
        assert.equals(r.table.offers[0].id, r.popup.offer?.id);
        await r.popup.respond('declined');
        assert.isFalse(r.host.node.active, '婉拒後關窗，不接第二封');
        assert.equals(null, r.popup.offer);
        assert.isFalse(r.popup.tryOpen(), '同一季不再來信');
        r.s.season = 4;
        assert.isTrue(r.popup.tryOpen(), '下一季才再來');
        assert.equals(r.table.offers[1].id, r.popup.offer?.id);
    });

    suite.test('7. 婉拒的季別會存檔、讀回；壞值剔除', () => {
        const table = loadTable();
        const r = resolveOpeningOffer(table, { ...FRESH_OPENING_OFFER_STATE }, table.offers[0].id, 'declined', true, T0, 7);
        assert.isTrue(r.ok);
        const state = r.ok ? r.state : { declined: [], purchased: [] };
        assert.equals(7, state.declinedSeason);
        assert.equals(7, normalizeOpeningOfferState(JSON.parse(JSON.stringify(state))).declinedSeason);
        assert.equals(undefined, normalizeOpeningOfferState({ declined: [], purchased: [], declinedSeason: 'x' }).declinedSeason);
        assert.equals(null, nextOpeningOffer(table, state, { leadSelected: true, tutorialBlocking: false, now: T0, season: 7 }));
        assert.equals(table.offers[1].id, nextOpeningOffer(table, state, { leadSelected: true, tutorialBlocking: false, now: T0, season: 8 })?.id);
    });

    suite.test('7. 一次只跳一個：俘虜處置開著時來信不開、先記下；對方關了才補開；來信開著時冒出別的視窗就讓路', async () => {
        const blocked = { on: true };
        const r = offerRig(blocked);
        await r.popup.mount();
        assert.isFalse(r.popup.tryOpen(), '俘虜處置開著，來信不開');
        assert.isFalse(r.host.node.active);
        assert.isTrue(r.popup.deferred);
        assert.isFalse(offerMayOpen({ ready: true, otherPanelOpen: true }));
        blocked.on = false;
        assert.isTrue(offerMayOpen({ ready: true, otherPanelOpen: false }));
        assert.isFalse(offerMayOpen({ ready: false, otherPanelOpen: false }));
        assert.isTrue(r.popup.tryOpen(), '俘虜處置關了才補開');
        assert.isFalse(r.popup.deferred);
        r.popup.yieldToOthers();
        assert.isFalse(r.host.node.active, '別的視窗冒出來：來信讓路');
        assert.isTrue(r.popup.deferred);
        assert.isTrue(r.popup.tryOpen(), '讓路結束再補開，同一封');
        assert.equals(r.table.offers[0].id, r.popup.offer?.id);
    });

    suite.test('9. 季報信箱入口：直屏抬到推進一季那排上面不壓底欄；橫屏排在出去逛逛左邊不重疊', () => {
        const p = mailboxEntryAnchor(true);
        assert.isTrue(p.bottom >= PORTRAIT_ACTION_ROW_BOTTOM + PORTRAIT_ACTION_ROW_HEIGHT, `直屏 bottom ${p.bottom}`);
        for (const [w, h] of [[1920, 1080], [2337, 1080], [2496, 1080], [1440, 1080]]) {
            const l = mailboxEntryAnchor(false, w, h);
            const size = mailboxEntrySize(false);
            const { street, honor } = lobbyEntryRects(w, h, 'landscape', true);
            const box = { x: w - l.right - size.width, y: l.bottom, w: size.width, h: size.height };
            for (const other of [street, honor]) {
                const apart = box.x + box.w <= other.x || other.x + other.w <= box.x || box.y + box.h <= other.y || other.y + other.h <= box.y;
                assert.isTrue(apart, `${w}x${h} 信箱與其他按鈕重疊`);
            }
            assert.isTrue(box.y >= 28 + 84, `${w}x${h} 信箱壓到底欄或推進一季`);
        }
    });

    return suite;
}
