import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { DISPATCH_JOB_CATALOG } from '../assets/scripts/core/systems/DispatchCatalog';
import { installOfficerFeatureUnlocks, resetOfficerFeatureUnlocks } from '../assets/scripts/core/systems/OfficerFeatureUnlocks';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';
import { buildingText, moreButtonAnchor, dailyDispatchHostOf, lordsSourceOf, moreSourceOf, pickMore, type LobbyCoreUxContext } from '../assets/scripts/ui/scenes/lobby/LobbyCoreUxModel';
import { lordsBoardView } from '../assets/scripts/ui/coreux/LordsBoardModel';
import { lordsBoardText } from '../assets/scripts/ui/coreux/LordsBoardText';
import { moreMenuHasDot, type MoreMenuItemId } from '../assets/scripts/ui/coreux/MoreMenuModel';

const general = (id: string, name: string, int: number): GeneralConfig => ({ id, name, str: 50, int, lea: 50, pol: int, cha: 50 } as unknown as GeneralConfig);

function setup(tier = 1) {
    const session = new GameSession(1);
    session.enrollGenerals([general('zhao-yun', '趙雲', 60), general('zhuge-liang', '諸葛亮', 99)]);
    const log: string[] = [];
    const toasts: string[] = [];
    const opened = (id: string) => () => { log.push(id); };
    let report: LobbyCoreUxContext['report'] = () => null;
    const ctx = {
        node: {}, session: () => new Proxy(session, { get: (o, k) => (k === 'officerState' ? { currentTier: tier } : Reflect.get(o, k, o)) }),
        lookup: (key: string) => key, bringToFront: () => undefined, toast: (m: string) => { toasts.push(m); }, nameOf: () => undefined,
        runAction: (a: string) => { log.push(`run:${a}`); }, showLockReason: (a: string) => { log.push(`lock:${a}`); },
        open: { prison: opened('prison'), honorWall: opened('honorWall'), rankingBoard: opened('rankingBoard'), clan: opened('clan'), battleReview: opened('battleReview'), settings: opened('settings'), tournament: opened('tournament') },
        prisonView: () => ({ visible: false, dot: false }), dotOf: () => false, report: () => report(), claimRevenge: () => undefined, grantGold: () => undefined,
    } as unknown as LobbyCoreUxContext;
    return { session, ctx, log, toasts, setReport: (r: LobbyCoreUxContext['report']) => { report = r; } };
}

const own = (log: string[]) => ({ openDaily: () => { log.push('daily'); }, openLords: () => { log.push('lords'); } });

export function createLobbyCoreUxWireSuite(): TestSuite {
    const suite = new TestSuite('LobbyCoreUxWire（大廳更多、諸侯榜、日報接線 PROG-2-12434）');

    suite.test('每一格都打開對的畫面；官職夠高才走功能入口', () => {
        const { ctx, log } = setup(99);
        const ids: MoreMenuItemId[] = ['domestic', 'recruitHall', 'governorHall', 'sandtable', 'prison', 'honorWall', 'rankingBoard', 'clan', 'battleReview', 'settings', 'tournament', 'dailyReport', 'lordsBoard'];
        ids.forEach((id) => pickMore(id, ctx, own(log)));
        assert.equals('run:domestic,run:recruitHall,run:governorHall,run:sandtable,prison,honorWall,rankingBoard,clan,battleReview,settings,tournament,daily,lords', log.join(','));
    });

    suite.test('還沒開放的只說明原因，不會打開', () => {
        installOfficerFeatureUnlocks(JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/officer-feature-unlocks.json'), 'utf8')));
        try {
            const { ctx, log } = setup(1);
            const locked = (['domestic', 'recruitHall', 'governorHall', 'sandtable'] as const).filter((id) => moreSourceOf(ctx, false).lockedOf(id));
            assert.isTrue(locked.length > 0);
            locked.forEach((id) => pickMore(id, ctx, own(log)));
            assert.equals(locked.map((id) => `lock:${id}`).join(','), log.join(','));
        } finally {
            resetOfficerFeatureUnlocks();
        }
    });

    suite.test('有今天的日報 ☰ 才亮，看過就熄', () => {
        const { ctx, setReport } = setup();
        assert.isFalse(moreMenuHasDot(moreSourceOf(ctx, false)));
        setReport(() => ({ newsRows: [], getFlowView: () => ({}) } as never));
        assert.isTrue(moreMenuHasDot(moreSourceOf(ctx, false)));
        assert.isFalse(moreMenuHasDot(moreSourceOf(ctx, true)));
    });

    suite.test('諸侯榜用真的兵力、武將數、領地，玩家只出現一次', () => {
        const { session } = setup();
        const src = lordsSourceOf(session, () => undefined);
        // 大地圖開著：領地數＝城數（和諸侯同一把尺）
        assert.isTrue(src.me.territories > session.territories.length, '前提：城數和根據地清單不同');
        assert.equals(`${session.military.cityTroops}|2|${src.cityCounts!.player}`, `${src.me.troops}|${src.me.generalCount}|${src.me.territories}`);
        const rows = lordsBoardView(src, lordsBoardText()).rows;
        assert.equals(1, rows.filter((r) => r.me).length);
        assert.equals(session.rivals.nations.filter((n) => !n.fallen).length + 1, rows.length);
    });

    suite.test('派人：人選依分數排，派出去後真的在路上、不能再派同一人', () => {
        const { session, ctx, toasts } = setup();
        const host = dailyDispatchHostOf(() => session, ctx, () => 1_000_000);
        const job = DISPATCH_JOB_CATALOG[0].jobId;
        const people = host.candidates(job);
        assert.equals(2, people.length);
        assert.isTrue(people[0].score >= people[1].score);
        assert.isTrue(host.dispatch(job, people[0].id));
        assert.equals(people[0].id, host.dispatchState().active[0].generalId);
        assert.isFalse(host.candidates(DISPATCH_JOB_CATALOG[1].jobId).some((p) => p.id === people[0].id));
        assert.isFalse(host.dispatch(job, people[1].id));
        assert.equals(2, toasts.length);
        assert.equals(0, host.candidates('no-such-job').length);
    });

    suite.test('還沒有畫面的格子說「還在蓋」，有翻譯就用翻譯', () => {
        assert.equals('還在蓋', buildingText());
        assert.equals('還在蓋', buildingText((key) => key));
        assert.equals('Under construction', buildingText(() => 'Under construction'));
        const asked = JSON.parse(fs.readFileSync(path.join(__dirname, '../i18n-requests/PROG-2-12439.json'), 'utf8')).requests as { key: string; zhTW: string }[];
        assert.equals('ui.more.building|還在蓋', `${asked[0].key}|${asked[0].zhTW}`);
    });

    suite.test('☰ 鈕橫屏與直屏各有位置：直屏頂列、橫屏右下', () => {
        assert.equals('33', String(moreButtonAnchor(true).top));
        assert.isTrue(moreButtonAnchor(true).bottom === undefined);
        assert.equals('140', String(moreButtonAnchor(false).bottom));
        assert.isTrue(moreButtonAnchor(false).top === undefined);
    });

    suite.test('大廳接上更多整頁與日報新畫面，舊直屏選單與舊日報面板不再掛', () => {
        const src = readLobbySceneSources();
        assert.isTrue(src.includes('new LobbyCoreUxWire('));
        assert.isTrue(src.includes('wire.openMore()'));
        assert.isTrue(src.includes('this._coreUxWire().openDaily()'));
        assert.isFalse(src.includes('new LobbyPortraitMenu('));
        assert.isFalse(src.includes("_mountPreviewScreenHost('DailyReportHost'"));
    });

    return suite;
}
