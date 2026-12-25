/**
 * LoginMakeup — 獎勵表沒載入而漏掉的登入靈玉／連登靈玉／週連線券：沿用原 grantKey 一次補發
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { GameSession, GAME_SESSION_EVENTS } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { bindLoginMakeupReward, type RewardNotice } from '../assets/scripts/core/reward/RewardScreenLogic';
import { loginMakeupClaims } from '../assets/scripts/core/systems/LoginMakeupSources';
import { DEFAULT_REWARD_CONFIG } from '../assets/scripts/shared/reward/RewardConfig';

const rewardJson = (): unknown => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'reward-config.json'), 'utf8'));
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 80));
const at = (day: string): number => Date.parse(`${day}T04:00:00Z`);

interface Grant { key: string; kind: 'bundle'; refId: string; result: Record<string, unknown> }
const fake = (key: string): Grant => ({ key, kind: 'bundle', refId: key.includes('streak') ? 'BUNDLE_DAILY_JADE_STREAK' : key.startsWith('support') ? 'BUNDLE_SUPPORT_TICKET_LOGIN7' : 'BUNDLE_DAILY_JADE_LOGIN', result: {} });

interface Ctx {
    session: GameSession;
    bag: Record<string, number>;
    events: Array<{ gems: number; tickets: number }>;
    seed(last: string | null, days: number, keys?: string[]): void;
    login(day: string): Promise<void>;
    grants(): Grant[];
}

async function run(fn: (ctx: Ctx) => Promise<void>): Promise<void> {
    services().initialize();
    const s = services() as unknown as { rewardConfig: unknown; applyRewardConfig(): void; resource: { loadJson: unknown } };
    const original = s.resource.loadJson;
    s.resource.loadJson = async () => rewardJson();
    s.rewardConfig = DEFAULT_REWARD_CONFIG;
    s.applyRewardConfig();
    const bag: Record<string, number> = {};
    services().bindWalletAuthority({
        balance: (c: string) => bag[c] ?? 0,
        spend: () => false,
        snapshot: () => ({ ...bag }),
        credit: (c: string, a: number) => { bag[c] = (bag[c] ?? 0) + a; },
    } as never);
    const session = services().session;
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.startNewGame(7);
    session.setDailyJadeServerProbe(() => false);
    const raw = session as unknown as { _loginStreak: unknown; _rewardMeta: { grants: Grant[] } };
    raw._rewardMeta = { ...raw._rewardMeta, grants: [] };
    const events: Array<{ gems: number; tickets: number }> = [];
    const off = services().event.on(GAME_SESSION_EVENTS.LoginMakeupGranted, (p: { gems: number; tickets: number }) => { events.push({ gems: p.gems, tickets: p.tickets }); });
    try {
        await fn({
            session, bag, events,
            seed: (last, days, keys = []) => {
                raw._loginStreak = { lastLoginDay: last, consecutiveDays: days };
                raw._rewardMeta = { ...raw._rewardMeta, grants: keys.map(fake) };
            },
            login: async (day) => { session.recordLoginAt(at(day)); await settle(); },
            grants: () => raw._rewardMeta.grants,
        });
    } finally { off(); s.resource.loadJson = original; }
}

const login = (day: string): string => `daily-jade:login:${day}`;
const filler = (n: number): string[] => Array.from({ length: n }, (_, i) => `filler:${i}`);

export function createLoginMakeupSuite(): TestSuite {
    const suite = new TestSuite('LoginMakeup (漏發登入獎勵補發)');

    suite.test('漏 1 天：補 50，沿用原 grantKey，紀錄標補發', async () => {
        await run(async (c) => {
            c.seed('2026-12-25', 3, [login('2026-12-23'), login('2026-12-25')]);
            await c.login('2026-12-26');
            assert.equals(100, c.bag.gems ?? 0);
            assert.equals(1, c.events.length);
            assert.equals(50, c.events[0].gems);
            const hit = c.grants().find((g) => g.key === login('2026-12-24'))!;
            assert.isTrue(JSON.stringify(hit.result).includes('MAKEUP 2026-12-24'));
        });
    });

    suite.test('漏多天含連登與週券：合成一次；重跑與隔天不重發', async () => {
        await run(async (c) => {
            c.seed('2026-12-30', 7);
            await c.login('2026-12-31');
            assert.equals(1, c.events.length);
            assert.equals(7 * 50 + 175, c.events[0].gems);
            assert.equals(1, c.events[0].tickets);
            assert.equals(8 * 50 + 175, c.bag.gems ?? 0);
            assert.equals(1, c.bag.mentorTickets ?? 0);
            await c.login('2026-12-31');
            await c.login('2027-01-01');
            assert.equals(1, c.events.length);
            assert.equals(9 * 50 + 175, c.bag.gems ?? 0);
            assert.equals(1, c.bag.mentorTickets ?? 0);
        });
    });

    suite.test('沒漏：不補、不跳畫面', async () => {
        await run(async (c) => {
            c.seed('2026-12-25', 3, ['2026-12-23', '2026-12-24', '2026-12-25'].map(login));
            await c.login('2026-12-26');
            assert.equals(50, c.bag.gems ?? 0);
            assert.equals(0, c.events.length);
        });
    });

    suite.test('新帳號今天第一次登入：不補', async () => {
        await run(async (c) => {
            c.seed(null, 0);
            await c.login('2026-12-26');
            assert.equals(50, c.bag.gems ?? 0);
            assert.equals(0, c.events.length);
        });
    });

    suite.test('功能推出前的日子不補（靈玉 12-23 起、週券 11-23 起）', async () => {
        await run(async (c) => {
            c.seed('2026-12-24', 40);
            await c.login('2026-12-25');
            // 12-23、12-24 兩天靈玉；週券是連登第 14、21、28、35 天（第 7 天落在 11-23 之前）
            assert.equals(100, c.events[0].gems);
            assert.isFalse(c.grants().some((g) => g.key === login('2026-12-22')));
            assert.equals(4, c.events[0].tickets);
        });
    });

    suite.test('起算日邊界：加入當天（靈玉 12-22、週券 11-22）的連登第 7 天不補，隔天補', async () => {
        const keys = (last: string, days: number): string[] => loginMakeupClaims({ lastLoginDay: last, consecutiveDays: days }, []).map((x) => x.grantKey);
        assert.isFalse(keys('2026-12-30', 15).some((k) => k.startsWith('daily-jade:') && k.endsWith(':2026-12-22')));
        assert.isTrue(keys('2026-12-30', 14).indexOf('daily-jade:streak:2026-12-23') >= 0);
        assert.isFalse(keys('2026-11-30', 15).some((k) => k.endsWith(':2026-11-22')));
        assert.isTrue(keys('2026-11-30', 14).indexOf('support-ticket:login:2026-11-23') >= 0);
    });

    suite.test('大廳接線：冷啟動獎勵表載好後補發畫面出一次，再登入不重複，解除後不再收', async () => {
        await run(async (c) => {
            const notices: Array<RewardNotice | null> = [];
            const off = bindLoginMakeupReward(services().event, GAME_SESSION_EVENTS.LoginMakeupGranted, (n) => { notices.push(n); });
            c.seed('2026-12-30', 7);
            await c.login('2026-12-31');
            await c.login('2026-12-31');
            assert.equals(1, notices.length);
            assert.equals('makeup', notices[0]!.sources.join(','));
            assert.equals(525, notices[0]!.amounts.gems);
            assert.equals(1, notices[0]!.items![0].count);
            off();
            c.seed('2027-01-05', 3);
            await c.login('2027-01-06');
            assert.equals(1, notices.length);
        });
    });

    suite.test('紀錄已滿 200：只補日期晚於最舊日期鍵的，之後也不重發', async () => {
        await run(async (c) => {
            c.seed('2026-12-25', 4, [...filler(5), login('2026-12-23'), ...filler(194)]);
            await c.login('2026-12-26');
            assert.equals(100, c.events[0].gems);
            assert.isFalse(c.grants().some((g) => g.key === login('2026-12-22')));
            await c.login('2026-12-27');
            assert.equals(1, c.events.length);
            assert.equals(200, c.bag.gems ?? 0);
        });
    });

    suite.test('紀錄已滿且最舊日期鍵被擠掉：不把舊日子當漏發重領', async () => {
        await run(async (c) => {
            c.seed('2026-12-25', 4, [...filler(2), login('2026-12-22'), ...filler(197)]);
            await c.login('2026-12-26');
            assert.equals(150, c.events[0].gems);
            const paid = c.bag.gems;
            assert.isFalse(c.grants().some((g) => g.key === login('2026-12-22')));
            await c.login('2026-12-27');
            assert.equals(paid + 50, c.bag.gems);
            assert.equals(1, c.events.length);
        });
    });

    suite.test('紀錄已滿又沒有任何日期鍵：不確定不補', async () => {
        await run(async (c) => {
            c.seed('2026-12-25', 4, filler(200));
            await c.login('2026-12-26');
            assert.equals(50, c.bag.gems ?? 0);
            assert.equals(0, c.events.length);
        });
    });

    return suite;
}
