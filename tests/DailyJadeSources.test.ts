/**
 * DailyJadeSources.test.ts — 每日靈玉（總PM 12/22：登入 +50、連登每滿 7 天再 +175，錢包鍵 gems）
 *
 * 鎖住：金額在 reward-config.json 且與 daily-jade.json 一致；同日重複／改時間不重領；跨日累加；斷登重算；
 * 滿 7 天加贈；連線模式（伺服器會覆蓋本機 gems）不發；沒綁 API 的舊用法不報錯。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { GameSession, GAME_SESSION_EVENTS, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { DAILY_JADE_CONFIG, dailyJadeClaims, dailyOutingJadeClaim } from '../assets/scripts/core/systems/DailyJadeSources';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_ONE = Date.UTC(2026, 11, 1, 4, 0, 0);
const dataDir = path.join(__dirname, '..', 'assets', 'resources', 'data');
const rewardConfig = normalizeRewardConfig(JSON.parse(fs.readFileSync(path.join(dataDir, 'reward-config.json'), 'utf8')));
const dailyJadeJson = JSON.parse(fs.readFileSync(path.join(dataDir, 'daily-jade.json'), 'utf8'));

class FakeWallet implements WalletAuthority {
    public bag: Record<string, number> = {};
    public balance(c: string): number { return this.bag[c] ?? 0; }
    public spend(c: string, a: number): boolean { if (this.balance(c) < a) return false; this.bag[c] = this.balance(c) - a; return true; }
    public snapshot(): Record<string, number> { return { ...this.bag }; }
    public credit(c: string, a: number): void { this.bag[c] = this.balance(c) + a; }
}

const child = (): GeneralConfig => ({ id: 'child-a', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30 }) as unknown as GeneralConfig;

async function rig(opts: { bindApi?: boolean; serverLinked?: boolean } = {}): Promise<{ session: GameSession; wallet: FakeWallet; toasts: Array<{ amount: number; streak: boolean; streakAmount: number }> }> {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([child()]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(() => 0.4);
    session.setDailyJadeServerProbe(() => opts.serverLinked === true);
    const toasts: Array<{ amount: number; streak: boolean; streakAmount: number }> = [];
    session.setEventEmitter({
        emit: (name: string, payload?: unknown) => { if (name === GAME_SESSION_EVENTS.DailyJadeGranted) toasts.push(payload as { amount: number; streak: boolean; streakAmount: number }); },
    });
    await session.load();
    const wallet = new FakeWallet();
    if (opts.bindApi !== false) {
        const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()));
        bundle.setWallet(wallet);
        bundle.setItemAuthority(session.itemAuthority());
        bundle.setRewardAuthority(session.rewardAuthority());
        bundle.setRewardConfig(rewardConfig);
        session.setRewardApi(bundle.api);
    }
    return { session, wallet, toasts };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export function createDailyJadeSourcesSuite(): TestSuite {
    const suite = new TestSuite('DailyJadeSources (每日靈玉)');

    suite.test('金額放資料檔：登入 50、連登滿週 175，都入 gems，與 daily-jade.json 一致', () => {
        const byId: Record<string, { id: string; amount: number }> = {};
        for (const b of rewardConfig.bundles) {
            if (b.id.startsWith('BUNDLE_DAILY_JADE_')) byId[b.id] = b.effects[0] as unknown as { id: string; amount: number };
        }
        assert.equals('gems', byId[DAILY_JADE_CONFIG.login.bundleId].id);
        assert.equals('gems', byId[DAILY_JADE_CONFIG.streak.bundleId].id);
        assert.equals(50, byId[DAILY_JADE_CONFIG.login.bundleId].amount);
        assert.equals(175, byId[DAILY_JADE_CONFIG.streak.bundleId].amount);
        assert.equals(dailyJadeJson.login.amount, byId[DAILY_JADE_CONFIG.login.bundleId].amount);
        assert.equals(dailyJadeJson.streak.amount, byId[DAILY_JADE_CONFIG.streak.bundleId].amount);
        assert.equals(7, DAILY_JADE_CONFIG.streak.period);
        assert.equals(100, dailyJadeJson.outingFirst.amount);
        assert.equals(100, DAILY_JADE_CONFIG.outingFirst.amount);
        const outing = rewardConfig.bundles.find((b) => b.id === DAILY_JADE_CONFIG.outingFirst.bundleId)!;
        assert.equals('gems', (outing.effects[0] as unknown as { id: string }).id);
        assert.equals(100, (outing.effects[0] as unknown as { amount: number }).amount);
    });

    suite.test('純函式：每天一份登入；整週再加一份；0 天或關閉不發；鍵含日期', () => {
        assert.equals(0, dailyJadeClaims(0, '2026-12-01').length);
        assert.equals(1, dailyJadeClaims(1, '2026-12-01').length);
        assert.equals(1, dailyJadeClaims(6, '2026-12-06').length);
        const week = dailyJadeClaims(7, '2026-12-07');
        assert.equals(2, week.length);
        assert.equals('daily-jade:login:2026-12-07', week[0].grantKey);
        assert.equals('daily-jade:streak:2026-12-07', week[1].grantKey);
        assert.equals(2, dailyJadeClaims(14, '2026-12-14').length);
        assert.equals(0, dailyJadeClaims(7, '2026-12-07', { ...DAILY_JADE_CONFIG, enabled: false }).length);
    });

    suite.test('舊存檔／新檔首次登入：領 50；同日重開、連點、改時間回同一天都不重領', async () => {
        const { session, wallet, toasts } = await rig();
        session.recordLoginAt(DAY_ONE); await settle();
        assert.equals(50, wallet.balance('gems'));
        assert.equals(1, toasts.length);
        assert.equals(50, toasts[0].amount);
        for (let i = 0; i < 5; i++) { session.recordLoginAt(DAY_ONE + i * 1000); await settle(); }
        assert.equals(50, wallet.balance('gems'), '同日連點不重領');
        assert.equals(1, toasts.length, '沒有新入帳就不出提示');
    });

    suite.test('跨日：連續三天各 50；時鐘撥回已領過的那天不重領', async () => {
        const { session, wallet } = await rig();
        for (let i = 0; i < 3; i++) { session.recordLoginAt(DAY_ONE + i * DAY_MS); await settle(); }
        assert.equals(150, wallet.balance('gems'));
        session.recordLoginAt(DAY_ONE + DAY_MS); await settle();
        assert.equals(150, wallet.balance('gems'), '撥回第 2 天，同日鍵已領過');
    });

    suite.test('斷登：斷一天連續天數歸 1，不拿滿週加贈', async () => {
        const { session, wallet } = await rig();
        for (let i = 0; i < 3; i++) { session.recordLoginAt(DAY_ONE + i * DAY_MS); await settle(); }
        for (let i = 4; i < 12; i++) { session.recordLoginAt(DAY_ONE + i * DAY_MS); await settle(); }
        // 第 4 天起重算連續：第 4~11 天共 8 天，第 7 天（日曆第 10 天）滿週
        assert.equals(11 * 50 + 175, wallet.balance('gems'));
    });

    suite.test('滿 7 天：第 7 天當天領 50＋175，提示標連登；第 14 天再領一次', async () => {
        const { session, wallet, toasts } = await rig();
        for (let i = 0; i < 6; i++) { session.recordLoginAt(DAY_ONE + i * DAY_MS); await settle(); }
        assert.equals(300, wallet.balance('gems'));
        assert.equals(false, toasts[toasts.length - 1].streak);
        assert.equals(0, toasts[toasts.length - 1].streakAmount);
        session.recordLoginAt(DAY_ONE + 6 * DAY_MS); await settle();
        assert.equals(300 + 50 + 175, wallet.balance('gems'));
        assert.equals(225, toasts[toasts.length - 1].amount);
        assert.equals(175, toasts[toasts.length - 1].streakAmount, '連登小字只顯示加贈那段');
        assert.equals(true, toasts[toasts.length - 1].streak);
        session.recordLoginAt(DAY_ONE + 6 * DAY_MS + 5000); await settle();
        assert.equals(525, wallet.balance('gems'), '同日再登入不重領加贈');
        for (let i = 7; i < 14; i++) { session.recordLoginAt(DAY_ONE + i * DAY_MS); await settle(); }
        assert.equals(525 + 7 * 50 + 175, wallet.balance('gems'));
    });

    suite.test('連線模式（有伺服器位址）不發：伺服器會用自己的餘額覆蓋本機 gems', async () => {
        const { session, wallet, toasts } = await rig({ serverLinked: true });
        session.recordLoginAt(DAY_ONE); await settle();
        assert.equals(0, wallet.balance('gems'));
        assert.equals(0, toasts.length);
    });

    suite.test('沒綁獎勵 API 的純邏輯用法：登入不報錯、不發', async () => {
        const { session, wallet } = await rig({ bindApi: false });
        session.recordLoginAt(DAY_ONE); await settle();
        assert.equals(0, wallet.balance('gems'));
    });

    suite.test('出巡：每天第一次完成 +100；同日第二次、連點不給；跨日再給；不影響登入的 50', async () => {
        const { session, wallet, toasts } = await rig();
        await session.claimOutingDailyJade(DAY_ONE); await settle();
        assert.equals(100, wallet.balance('gems'));
        assert.equals(100, toasts[0].amount);
        await session.claimOutingDailyJade(DAY_ONE + 3_600_000);
        await session.claimOutingDailyJade(DAY_ONE + 3_600_000);
        assert.equals(100, wallet.balance('gems'), '同日第二次出巡不給');
        await session.claimOutingDailyJade(DAY_ONE + DAY_MS);
        assert.equals(200, wallet.balance('gems'), '跨日再給');
        session.recordLoginAt(DAY_ONE + DAY_MS); await settle();
        assert.equals(250, wallet.balance('gems'), '登入 50 與出巡 100 各領各的');
        assert.equals(null, dailyOutingJadeClaim('2026-12-01', { ...DAILY_JADE_CONFIG, outingFirst: { ...DAILY_JADE_CONFIG.outingFirst, enabled: false } }));
    });

    suite.test('出巡撤退：靈玉 ×0.7 取整（70），同日 grantKey 相同不重複入帳', async () => {
        const { session, wallet, toasts } = await rig();
        await session.claimOutingDailyJade(DAY_ONE, true); await settle();
        assert.equals(70, wallet.balance('gems'));
        assert.equals(70, toasts[0].amount);
        await session.claimOutingDailyJade(DAY_ONE + 3_600_000); await settle();
        assert.equals(70, wallet.balance('gems'), '同日撤退後再完整出巡不再給');
        assert.equals(70, DAILY_JADE_CONFIG.outingFirst.retreatAmount);
        assert.equals(Math.round(DAILY_JADE_CONFIG.outingFirst.amount * 0.7), DAILY_JADE_CONFIG.outingFirst.retreatAmount);
    });

    suite.test('出巡靈玉發放回報成敗：成功回實得靈玉（100）；同日重送回 0（仍是成功）；API 回失敗或拋錯回 null（呼叫端保留快照）；沒綁 API 回 0（沒有可發放的）', async () => {
        const { session, wallet } = await rig();
        assert.equals(100, await session.claimOutingDailyJade(DAY_ONE), '首次成功回實得 100');
        assert.equals(0, await session.claimOutingDailyJade(DAY_ONE + 3_600_000), '同日重送實得 0（不是失敗）');
        assert.equals(100, wallet.balance('gems'));

        const failing = await rig({ bindApi: false });
        failing.session.setRewardApi({ cmd: async () => ({ v: 1, reqId: 'r', ok: false, errorCode: 'E', reason: 'E', message: 'm', retryable: true, serverTime: 0 }) } as never);
        assert.equals(null, await failing.session.claimOutingDailyJade(DAY_ONE), 'API 失敗要回 null');

        const throwing = await rig({ bindApi: false });
        throwing.session.setRewardApi({ cmd: async () => { throw new Error('boom'); } } as never);
        assert.equals(null, await throwing.session.claimOutingDailyJade(DAY_ONE), '例外要回 null');

        const unbound = await rig({ bindApi: false });
        assert.equals(0, await unbound.session.claimOutingDailyJade(DAY_ONE), '沒綁 API 沒有可發放的，回 0（不是失敗）');
    });

    suite.test('出巡：連線模式不發', async () => {
        const { session, wallet } = await rig({ serverLinked: true });
        await session.claimOutingDailyJade(DAY_ONE);
        assert.equals(0, wallet.balance('gems'));
    });

    return suite;
}
