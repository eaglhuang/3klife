/**
 * PrisonCellController.test.ts — 監獄列表與三顆按鈕（PROG-2-11612）
 *
 * 鎖住：列資料（被關季數、勢力、缺值顯示不詳）、分頁邊界、
 * 招降／贖金可按條件、探望／招降／釋放／贖金只轉呼 GameSession 並回傳其白話、入口人數。
 * session 以假物件代替，不跑 GameSession。
 */
import { assert, TestSuite } from './TestRunner';
import { buildPrisonCellRows, factionLabelOf, seasonsHeldOf } from '../assets/scripts/core/systems/PrisonCell';
import type { PrisonEntry, PrisonState } from '../assets/scripts/core/systems/PrisonerOfWar';
import {
    PRISON_PAGE_SIZE,
    PRISON_TEXT,
    PrisonCellController,
    type PrisonCellSession,
} from '../assets/scripts/ui/core/PrisonCellController';

function entry(uid: string, extra: Partial<PrisonEntry<unknown>> = {}): PrisonEntry<unknown> {
    return {
        targetUid: uid,
        targetName: `${uid}名`,
        imprisonedSeason: 10,
        yieldPerSeason: { intel: 2, resource: 3 },
        target: { id: uid },
        factionId: 'wei',
        ...extra,
    };
}

interface FakeLog {
    visits: string[];
    persuades: string[];
    releases: string[];
    ransoms: string[];
    gold: number[];
}

function fakeSession(prisoners: PrisonEntry<unknown>[], now = 14, ransomNation: string | null = 'wei'): { session: PrisonCellSession; log: FakeLog } {
    const log: FakeLog = { visits: [], persuades: [], releases: [], ransoms: [], gold: [] };
    const session: PrisonCellSession = {
        prison: { prisoners } as unknown as PrisonState<unknown>,
        gameTime: { totalSeasonsElapsed: now },
        async visitPrisoner(uid) {
            log.visits.push(uid);
            return { visits: 1, line: `探望${uid}` };
        },
        async persuadeImprisoned(uid) {
            log.persuades.push(uid);
            if (uid === "nosnap") return { ok: false, reason: "NO_SNAPSHOT", rate: 0, roll: 0, line: "" };
            return { ok: true, rate: 50, roll: 10, line: `招降${uid}` };
        },
        async releaseImprisoned(uid) {
            log.releases.push(uid);
            const idx = prisoners.findIndex((p) => p.targetUid === uid);
            if (idx >= 0) prisoners.splice(idx, 1);
            return { nationId: 'wei', relationGain: 5, line: `釋放${uid}` };
        },
        ransomOfferOf(uid) {
            void uid;
            return ransomNation ? { gold: 800, nationId: ransomNation, nationName: '魏' } : null;
        },
        async acceptRansom(uid, grantGold) {
            log.ransoms.push(uid);
            grantGold(800);
            log.gold.push(800);
            return { ok: true, gold: 800, nationId: 'wei', relationGain: 3, line: `贖回${uid}` };
        },
    };
    return { session, log };
}

function makeController(prisoners: PrisonEntry<unknown>[], now = 14, ransomNation: string | null = 'wei') {
    const { session, log } = fakeSession(prisoners, now, ransomNation);
    const controller = new PrisonCellController({ session, grantGold: () => undefined });
    return { controller, log };
}

export function createPrisonCellControllerSuite(): TestSuite {
    const suite = new TestSuite('PrisonCellController (監獄列表與三顆按鈕 PROG-2-11612)');

    suite.test('被關季數：以入獄季起算，倒退回 0，缺值回 null', () => {
        assert.equals(4, seasonsHeldOf(10, 14));
        assert.equals(0, seasonsHeldOf(20, 14));
        assert.equals(null, seasonsHeldOf(undefined, 14));
    });

    suite.test('勢力代號轉名；未知或缺值回 null', () => {
        assert.equals('魏', factionLabelOf('wei'));
        assert.equals('蜀', factionLabelOf('shu'));
        assert.equals(null, factionLabelOf('xx'));
        assert.equals(null, factionLabelOf(undefined));
    });

    suite.test('列資料保持關押順序；capturedSeason 優先於 imprisonedSeason', () => {
        const rows = buildPrisonCellRows([entry('a'), entry('b', { capturedSeason: 12, imprisonedSeason: 3 })], 14);
        assert.equals('a', rows[0].targetUid);
        assert.equals(4, rows[0].seasonsHeld as number);
        assert.equals(2, rows[1].seasonsHeld as number);
        assert.equals(2, rows[0].intelPerSeason);
        assert.equals(3, rows[0].resourcePerSeason);
    });

    suite.test('分頁：超過一頁時可換頁，超出邊界停在邊界', () => {
        const many = Array.from({ length: PRISON_PAGE_SIZE + 2 }, (_, i) => entry(`p${i}`));
        const { controller } = makeController(many);
        assert.equals(2, controller.pageCount());
        assert.equals(PRISON_PAGE_SIZE, controller.pageRows().length);
        controller.turnPage(1);
        assert.equals(2, controller.pageRows().length);
        controller.turnPage(1);
        assert.equals(1, controller.page);
        controller.turnPage(-5);
        assert.equals(0, controller.page);
    });

    suite.test('getView：有俘虜時列可用；招降只在有武將快照時可按', () => {
        const { controller } = makeController([entry('a'), entry('b', { target: undefined })]);
        const view = controller.getView();
        assert.isTrue(view.actives['prisonRow0'] === true);
        assert.isFalse(view.actives['prisonRow2'] === true);
        assert.isTrue(view.enabled['btnPrisonRecruit0'] === true);
        assert.isFalse(view.enabled['btnPrisonRecruit1'] === true);
        assert.isTrue(view.enabled['btnPrisonRelease0'] === true);
        assert.isTrue(view.enabled['btnPrisonRansom0'] === true);
        assert.equals('a名', view.texts['prisonRowName0']);
        assert.isFalse(view.actives['prisonEmptyHint'] === true);
    });

    suite.test('getView：贖金只在原勢力仍在名冊上時可按', () => {
        const { controller } = makeController([entry('a')], 14, null);
        assert.isFalse(controller.getView().enabled['btnPrisonRansom0'] === true);
    });

    suite.test('getView：沒有俘虜時顯示空監獄提示', () => {
        const { controller } = makeController([]);
        const view = controller.getView();
        assert.isTrue(view.actives['prisonEmptyHint'] === true);
        assert.equals(PRISON_TEXT.emptyHow, view.texts['prisonEmptyHint']);
        assert.isFalse(controller.entryView().visible);
    });

    suite.test('入口：有俘虜才顯示，並標出人數', () => {
        const { controller } = makeController([entry('a'), entry('b')]);
        const entryView = controller.entryView();
        assert.isTrue(entryView.visible);
        assert.isTrue(entryView.label.includes('2'));
    });

    suite.test('探望：轉呼 visitPrisoner 並回傳白話', async () => {
        const { controller, log } = makeController([entry('a')]);
        const notice = await controller.visit('a');
        assert.equals('探望a', notice);
        assert.equals('a', log.visits[0]);
    });

    suite.test('招降：依結果給白話；缺武將快照給資料不全', async () => {
        const { controller, log } = makeController([entry('a'), entry('nosnap', { target: undefined })]);
        assert.equals('招降a', await controller.recruit('a'));
        assert.equals('a', log.persuades[0]);
        assert.equals(`nosnap名的資料不全，沒辦法談。`, await controller.recruit('nosnap'));
    });

    suite.test('釋放：轉呼 releaseImprisoned 並回傳其白話', async () => {
        const { controller, log } = makeController([entry('a')]);
        assert.equals('釋放a', await controller.release('a'));
        assert.equals('a', log.releases[0]);
    });

    suite.test('贖金：收款入帳（grantGold）並回傳白話；原勢力不在時回報無人來贖', async () => {
        const { controller, log } = makeController([entry('a')]);
        assert.equals('贖回a', await controller.ransom('a'));
        assert.equals(800, log.gold[0]);
        const none = makeController([entry('c')], 14, null);
        assert.isTrue((await none.controller.ransom('c')).length > 0);
    });

    suite.test('釋放後列表收縮：離開監獄的人不再出現在列', async () => {
        const { controller } = makeController([entry('a')]);
        await controller.release('a');
        assert.equals(0, controller.pageRows().length);
    });

    suite.test('招降連按只擲一次骰，完成或失敗後解除', async () => {
        let calls = 0;
        let finish: () => void = () => undefined;
        const session = {
            persuadeImprisoned: () => { calls++; return new Promise<never>((_resolve, reject) => { finish = () => reject(new Error('x')); }); },
            prison: { prisoners: [] },
        };
        const controller = new PrisonCellController({ session: session as never, grantGold: () => undefined });
        const first = controller.recruit('a').catch(() => 'failed');
        await controller.recruit('a');
        assert.equals(1, calls);
        finish();
        await first;
        assert.isFalse(controller.recruiting);
    });

    return suite;
}
