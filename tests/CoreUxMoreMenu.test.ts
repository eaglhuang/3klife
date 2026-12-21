import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { moreMenuScreen } from '../assets/scripts/ui/coreux/MoreMenuLayout';
import { moreMenuHasDot, moreMenuView, type MoreMenuItem, type MoreMenuItemId, type MoreMenuSource } from '../assets/scripts/ui/coreux/MoreMenuModel';
import { MORE_MENU_TEXT, moreMenuText } from '../assets/scripts/ui/coreux/MoreMenuText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = moreMenuText();
type Session = MoreMenuSource['session'];
const fake = (o: { prisoners?: number; reviews?: number; left?: number; phase?: 'PREPARATION' | 'COMPETITION' | 'ENDED'; rewards?: number; team?: boolean } = {}): Session => ({
    silverLedger: { silverBalance: () => 600 }, military: { cityTroops: 3000 },
    prison: { prisoners: new Array(o.prisoners ?? 0).fill({}) }, offlineBattleSnapshots: new Array(o.reviews ?? 0).fill({}),
    tournamentStatus: () => ({ phase: o.phase ?? 'COMPETITION', entriesLeftToday: o.left ?? 0, team: o.team ? ({} as never) : null }),
    pendingTournamentRewards: () => new Array(o.rewards ?? 0).fill({}),
});
const source = (session: Session, o: Partial<MoreMenuSource> = {}): MoreMenuSource => ({
    session, nowMs: 0, prison: { visible: true, dot: false }, lockedOf: () => false, dotOf: () => false, ...o,
});
const item = (src: MoreMenuSource, id: MoreMenuItemId): MoreMenuItem | undefined => moreMenuView(src, t).groups.reduce<MoreMenuItem[]>((a, g) => a.concat(g.items), []).find((i) => i.id === id);

export function createCoreUxMoreMenuSuite(): TestSuite {
    const suite = new TestSuite('CoreUxMoreMenu（大廳「更多」整頁 PROG-2-12433）');

    suite.test('三組與順序；世家總覽改叫道場總覽；沒抓過人就沒有監獄', () => {
        const v = moreMenuView(source(fake()), t);
        assert.equals('內政:內政,招賢館,太守府,天下沙盤,出巡,監獄|紀錄:日報,榮譽牆,風雲榜,諸侯榜,道場總覽,戰報|其他:設定,名將挑戰賽', v.groups.map((g) => `${g.title}:${g.items.map((i) => i.title).join(',')}`).join('|'));
        assert.equals('銀兩 600　兵 3,000', v.resources);
        assert.equals(undefined, item(source(fake(), { prison: { visible: false, dot: true } }), 'prison'));
    });

    suite.test('小字是真的數字：監獄人數、挑戰賽剩餘場數、戰報', () => {
        const sub = (o: Parameters<typeof fake>[0], id: MoreMenuItemId) => item(source(fake(o)), id)!.sub;
        assert.equals('關了 2 位|現在沒有人', `${sub({ prisoners: 2 }, 'prison')}|${sub({}, 'prison')}`);
        assert.equals('今天還能打 3 場|今天打完了', `${sub({ left: 3 }, 'tournament')}|${sub({ left: 0 }, 'tournament')}`);
        assert.equals('現在可以報名|報好名了，等開打|這一季比完了', [sub({ phase: 'PREPARATION' }, 'tournament'), sub({ phase: 'PREPARATION', team: true }, 'tournament'), sub({ phase: 'ENDED' }, 'tournament')].join('|'));
        assert.equals('回頭看打過的仗|還沒有戰報', `${sub({ reviews: 1 }, 'battleReview')}|${sub({}, 'battleReview')}`);
    });

    suite.test('「新」：有人等處置、有獎可領、內政沒選才亮；沒開放的不亮；☰ 跟著亮', () => {
        assert.isFalse(moreMenuHasDot(source(fake({ left: 3, prisoners: 1 }))));
        const prison = source(fake(), { prison: { visible: true, dot: true } });
        assert.isTrue(moreMenuHasDot(prison));
        assert.equals('有人等你決定', item(prison, 'prison')!.sub);
        const reward = item(source(fake({ rewards: 1 })), 'tournament')!;
        assert.equals('true|有獎可以領', `${reward.dot}|${reward.sub}`);
        const dom = { dotOf: (id: MoreMenuItemId) => id === 'domestic' };
        assert.equals('有事要處理', item(source(fake(), dom), 'domestic')!.sub);
        const locked = source(fake(), { ...dom, lockedOf: (id) => id === 'domestic' });
        assert.equals('false|還沒開放', `${item(locked, 'domestic')!.dot}|${item(locked, 'domestic')!.sub}`);
        assert.isFalse(moreMenuHasDot(locked));
    });

    suite.test('接真正的 GameSession：銀兩、兵、挑戰賽狀態取得到', () => {
        const session = new GameSession(1);
        const now = 1_000_000;
        const v = moreMenuView(source(session, { nowMs: now }), t);
        assert.equals(`銀兩 ${session.silverLedger.silverBalance().toLocaleString('en-US')}　兵 ${session.military.cityTroops.toLocaleString('en-US')}`, v.resources);
        assert.equals('現在可以報名', item(source(session, { nowMs: now }), 'tournament')!.sub);
    });

    suite.test('各種螢幕：不出界、不重疊、字與按鈕夠大（含全亮、全鎖、沒有監獄）', () => {
        const errors: string[] = [];
        const cases = [
            source(fake({ prisoners: 12, left: 5, reviews: 3 })),
            source(fake({ rewards: 1 }), { prison: { visible: true, dot: true }, dotOf: () => true }),
            source(fake({ phase: 'PREPARATION', team: true }), { prison: { visible: false, dot: false }, lockedOf: (id) => id !== 'tournament' }),
        ];
        for (const size of UX_TEST_SIZES) for (const c of cases) {
            const s = moreMenuScreen(size.w, size.h, moreMenuView(c, t), t, size.insets);
            errors.push(...checkUxScreen(size, s.frame, s.items));
        }
        assert.equals('', errors.slice(0, 12).join('\n'));
    });

    suite.test('翻譯申請檔與備援表同值；沿用的舊字與正式語系檔或別張申請檔同值', () => {
        const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
        const asked = new Map<string, string>();
        for (const f of ['PROG-2-12433', 'PROG-2-12410']) for (const r of read(`i18n-requests/${f}.json`).requests as { key: string; zhTW: string }[]) asked.set(r.key, r.zhTW);
        const zh = { ...read('assets/resources/i18n/zh-TW.json'), ...read('assets/resources/i18n/parts/prison.zh-TW.json') } as Record<string, string>;
        for (const [key, text] of Object.entries(MORE_MENU_TEXT)) assert.equals(text, zh[key] ?? asked.get(key), key);
    });

    return suite;
}
