/**
 * 大廳「可以升級」小卡（?cityTribute=1）：走真的 GameSession、換季與戰鬥結算、LobbyScene 排隊與 LobbyEventModals；
 * 只有小卡畫面（EventModalView.show）與確認框的按鍵用替身。
 */
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { CITY_DEV_TUNING } from '../assets/scripts/core/systems/CityDevelopment';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { LobbyWindowQueue } from '../assets/scripts/core/systems/LobbyWindowQueue';
import { homeCityId } from '../assets/scripts/core/world/CityStartOwners';
import { assert, TestSuite } from './TestRunner';
import { newGame, nextSeason, withFlag as withFirstYear } from './FirstYearSpringStreet.test';

/* eslint-disable @typescript-eslint/no-var-requires, @typescript-eslint/no-explicit-any */
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const settle = async (): Promise<void> => { for (let i = 0; i < 8; i++) await tick(); };

interface Shown { line: string; pick(index: number): void }

async function scenario(search: string, run: (ctx: any) => Promise<void>): Promise<void> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search };
    setPreviewUrlSwitches(true);
    const view = require('../assets/scripts/ui/components/EventModalView').EventModalView.prototype;
    const page = require('../assets/scripts/ui/city-tribute/CityTributePage');
    const original = { show: view.show, dismiss: view.dismiss, active: Object.getOwnPropertyDescriptor(view, 'active')!, confirm: page.askCityUpgradeConfirm };
    const tuning = CITY_DEV_TUNING as unknown as { playerSeasonExp: number };
    const exp = tuning.playerSeasonExp;
    const cards: Shown[] = [];
    const confirms: string[] = [];
    const director = require('cc').director;
    const hooks = { on: director.on, off: director.off };
    director.on = director.off = () => {};
    Object.defineProperty(view, 'active', { configurable: true, get() { return !!this._open; } });
    view.show = function (model: { line: string }) {
        this._open = true;
        return new Promise((resolve) => cards.push({ line: model.line, pick: (i) => { this._open = false; resolve(i); } }));
    };
    view.dismiss = function () { this._open = false; };
    page.askCityUpgradeConfirm = async (_p: unknown, v: { cityId: string }) => { confirms.push(v.cityId); return true; };
    try {
        await withFirstYear(true, async () => {
            tuning.playerSeasonExp = 10;
            const session = await newGame();
            await nextSeason(session);
            await nextSeason(session);
            await session.recordBattle(['zhao-yun'], 'player-win', { stageId: session.seasonGateStageId() });
            const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
            const { LobbyEventModals } = require('../assets/scripts/ui/scenes/lobby/LobbyEventModals');
            const open: string[] = [];
            const node: any = { isValid: true, scene: null };
            const lobby = (): any => {
                const scene = Object.create(LobbyScene.prototype);
                Object.defineProperty(scene, 'node', { value: node });
                const modals = new LobbyEventModals({ node: () => node, rewards: () => null, season: () => 1, bringNodeToFront: () => {}, isBlocked: () => open.length > 0 });
                const windows = new LobbyWindowQueue(() => (modals.isIdle() ? open : [...open, 'modals']));
                Object.assign(scene, {
                    _eventModals: modals, _windows: windows, _openingUiReady: true,
                    _entryPopupsBusy: () => false, _isOpeningInProgress: () => false, _activeCanvasHostNames: () => [],
                });
                return scene;
            };
            await run({ session, cards, confirms, open, lobby, home: homeCityId(session.playerHallMapSeat) });
        });
    } finally {
        tuning.playerSeasonExp = exp;
        director.on = hooks.on; director.off = hooks.off;
        view.show = original.show; view.dismiss = original.dismiss;
        Object.defineProperty(view, 'active', original.active);
        page.askCityUpgradeConfirm = original.confirm;
        g.location = was;
        setPreviewUrlSwitches(false);
    }
}

const scaleOf = (s: any, id: string): string => s.cityExpView(id).currentTier.id;

export function createCityUpgradeCardSuite(): TestSuite {
    const suite = new TestSuite('CityUpgradeCard (大廳可以升級小卡)');

    suite.test('第一年秋天第一戰後回大廳有卡；按升級、確認後真的升小城', () => scenario('?cityTribute=1', async ({ session, cards, confirms, lobby, home }) => {
        lobby()._offerCityUpgrade();
        await settle();
        assert.equals(1, cards.length, '有卡');
        assert.isTrue(cards[0].line.includes('可以升成小城'), cards[0].line);
        assert.equals('ruined', scaleOf(session, home), '按之前不升');
        cards[0].pick(0);
        await settle();
        assert.equals(home, confirms.join(), '走升級確認');
        assert.equals('small', scaleOf(session, home));
    }));

    suite.test('關掉後重回大廳不重跳，也不升', () => scenario('?cityTribute=1', async ({ session, cards, lobby, home }) => {
        lobby()._offerCityUpgrade();
        await settle();
        cards[0].pick(1);
        await settle();
        lobby()._offerCityUpgrade();
        await settle();
        assert.equals(1, cards.length);
        assert.equals('ruined', scaleOf(session, home));
    }));

    suite.test('別的窗開著先排隊，關掉後才出', () => scenario('?cityTribute=1', async ({ cards, open, lobby }) => {
        const scene = lobby();
        open.push('seasonReport');
        scene._offerCityUpgrade();
        scene._windows.flush();
        await settle();
        assert.equals(0, cards.length, '不疊');
        open.length = 0;
        scene._windows.flush();
        await settle();
        assert.equals(1, cards.length);
    }));

    suite.test('開場故事開著：故事的升級卡和大廳小卡只出一張', () => scenario('?cityTribute=1', async ({ cards, lobby, home }) => {
        (globalThis as { location?: unknown }).location = { search: '?cityTribute=1&openingStory=1' };
        setPreviewUrlSwitches(true);
        const scene = lobby();
        scene._eventModals.story([{
            id: 'OPENING_ready', clueId: '', year: 1, season: 3, generalIds: [], generalId: '', standInName: '她', titleKey: 't',
            bodyKey: 'ui.opening.town_ready', bodyZh: '城市經驗滿了，可以升成小城', goUpgradeCityId: home,
        }]);
        scene._offerCityUpgrade();
        await settle();
        cards[0].pick(1);
        await settle();
        scene._windows.flush();
        await settle();
        assert.equals(1, cards.filter((c: Shown) => c.line.includes('可以升')).length, cards.map((c: Shown) => c.line).join('／'));
    }));

    suite.test('旗標關：沒有任何動作', () => scenario('', async ({ session, cards, lobby }) => {
        const scene = lobby();
        scene._offerCityUpgrade();
        await settle();
        assert.equals(null, session.cityUpgradePrompt());
        assert.equals(0, cards.length);
        assert.isFalse(scene._windows.isWaiting('cityUpgrade'));
    }));

    return suite;
}
