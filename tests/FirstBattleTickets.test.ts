/**
 * FirstBattleTickets.test.ts — PROG-2-12389 第一場仗連線券（開局 5 + 5 = 一次十連）
 *
 * 鎖住：套件固定 5 張且與顯示張數一致；第一次完成戰鬥（勝負平都算）才發、只發一次；
 * 進行中不算；舊檔已打過第一仗但沒領過，補發一次且不重複；旗標隨存檔保存，舊檔缺欄位可開。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { firstBattleTicketClaim, FIRST_BATTLE_TICKET_AMOUNT, MENTOR_TEN_PULL_TICKETS, SUPPORT_TICKET_BUNDLES } from '../assets/scripts/core/systems/SupportTicketSources';
import { STARTER_GACHA_WALLET } from '../assets/scripts/core/services/GachaWalletRules';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const rewardConfig = normalizeRewardConfig(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'reward-config.json'), 'utf8')));

class FakeWallet implements WalletAuthority {
    public bag: Record<string, number> = {};
    public balance(c: string): number { return this.bag[c] ?? 0; }
    public spend(c: string, a: number): boolean { if (this.balance(c) < a) return false; this.bag[c] = this.balance(c) - a; return true; }
    public snapshot(): Record<string, number> { return { ...this.bag }; }
    public credit(c: string, a: number): void { this.bag[c] = this.balance(c) + a; }
}

async function rig(adapter = new MemoryStorageAdapter(), wallet = new FakeWallet()): Promise<{ session: GameSession; wallet: FakeWallet; adapter: MemoryStorageAdapter }> {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setRandomSource(() => 0.4);
    await session.load();
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()));
    bundle.setWallet(wallet);
    bundle.setItemAuthority(session.itemAuthority());
    bundle.setRewardAuthority(session.rewardAuthority());
    bundle.setRewardConfig(rewardConfig);
    session.setRewardApi(bundle.api);
    return { session, wallet, adapter };
}

/** 只記存檔內容的工作階段；cmd＝領獎命令的行為 */
function stubbed(cmd: (s: GameSession) => Promise<unknown>): { session: GameSession; saves: Record<string, unknown>[] } {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    const saves: Record<string, unknown>[] = [];
    session.setSaveService({ load: async () => null, save: async (snap: unknown) => { saves.push(JSON.parse(JSON.stringify(snap))); } } as never);
    session.setRandomSource(() => 0.4);
    session.setRewardApi({ cmd: () => cmd(session) } as never);
    return { session, saves };
}

export function createFirstBattleTicketsSuite(): TestSuite {
    const suite = new TestSuite('FirstBattleTickets (第一場仗連線券 PROG-2-12389)');

    suite.test('套件固定 5 張入 mentorTickets，與畫面顯示張數一致；加開局錢包剛好湊成一次十連', () => {
        const b = rewardConfig.bundles.find((x) => x.id === SUPPORT_TICKET_BUNDLES.firstBattle);
        assert.isTrue(!!b, '套件存在');
        const e = b!.effects[0] as unknown as { id: string; amount: number };
        assert.equals('mentorTickets', e.id);
        assert.equals(FIRST_BATTLE_TICKET_AMOUNT, e.amount);
        assert.equals('support-ticket:first-battle', firstBattleTicketClaim().grantKey);
        assert.isTrue(STARTER_GACHA_WALLET.mentorTickets + e.amount >= MENTOR_TEN_PULL_TICKETS, '開局加第一仗至少 10 張');
    });

    suite.test('戰鬥暫存：已結算編號與獎懲同一次落盤，任一存檔點切斷都不會只有一半', async () => {
        setBattleResumeOverride(true);
        try {
        const fields = (x: Record<string, unknown>): string => JSON.stringify([x.military, x.clearedStageIds, x.firstBattleCleared, x.generals, x.inventory]);
        const general = { id: 'zhao-yun', name: '趙雲', faction: 'player' } as unknown as GeneralConfig;
        for (const roster of [[], [general]]) {
            for (const result of ['player-win', 'enemy-win'] as const) {
                const session = new GameSession();
                session.setRosterStore(new InMemoryRosterStore(roster.map((g) => ({ ...g }))));
                const saves: Record<string, unknown>[] = [];
                session.setSaveService({ load: async () => null, save: async (snap: unknown) => { saves.push(JSON.parse(JSON.stringify(snap))); } } as never);
                session.setRandomSource(() => 0.4);
                // 領獎命令途中會存檔（正式版命令處理器的 persist 出口就是 session.save）
                session.setRewardApi({ cmd: async () => { await session.save(); return { ok: true, result: {} }; } } as never);
                saves.length = 0;
                // 連點：第二次呼叫提早返回，不能讓第一次的中途存檔落盤
                const settle = () => session.recordBattle(roster.map((g) => g.id), result, { battleClaimId: 'c1' });
                const first = settle();
                // 重複的那次要等第一次存完才返回：呼叫端拿到結果就會清掉暫存
                await settle();
                assert.isTrue(saves.length > 0, `${result}／名冊 ${roster.length}：重複呼叫返回時已落盤`);
                await first;
                const last = saves[saves.length - 1];
                const label = `${result}／名冊 ${roster.length}`;
                assert.equals('c1', last.lastBattleClaimId, label);
                for (const snap of saves.filter((x) => x.lastBattleClaimId === 'c1')) assert.equals(fields(last), fields(snap), `${label}：有編號的存檔必須含全部獎懲`);
                assert.equals(saves.length, saves.filter((x) => x.lastBattleClaimId === 'c1').length, `${label}：結算途中不落盤`);
            }
        }
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('戰鬥暫存：總開關關著時不壓存檔，領獎命令途中照存', async () => {
        setBattleResumeOverride(false);
        try {
            const { session, saves } = stubbed(async (s) => { await s.save(); return { ok: true, result: {} }; });
            await session.recordBattle([], 'player-win', { battleClaimId: 'c1' });
            assert.equals(3, saves.length, '和沒有這支補丁時一樣：途中照存');
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('戰鬥暫存：結算卡住時，超過時限放行，之後的存檔仍寫得進去', async () => {
        setBattleResumeOverride(true);
        try {
            const { session, saves } = stubbed(() => new Promise(() => undefined));
            session.battleSaveHoldMs = 20;
            const settle = () => session.recordBattle([], 'player-win', { battleClaimId: 'c1' });
            void settle();
            await session.save();
            assert.equals(0, saves.length, '時限內壓住');
            await settle();
            assert.isTrue(saves.length >= 1, '時限到放行並存一次；重複呼叫不會跟著卡住');
            const before = saves.length;
            await session.save();
            assert.equals(before + 1, saves.length);
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('戰鬥暫存：結算丟例外，期間被壓住的存檔照樣補寫', async () => {
        setBattleResumeOverride(true);
        try {
            const { session, saves } = stubbed(async () => ({ ok: true, result: {} }));
            (session as unknown as { _claimFirstBattleTickets: () => Promise<number> })._claimFirstBattleTickets = async () => {
                await session.save();
                throw new Error('boom');
            };
            let thrown = '';
            await session.recordBattle([], 'player-win', { battleClaimId: 'c1' }).catch((e: Error) => { thrown = e.message; });
            assert.equals('boom', thrown);
            assert.equals(1, saves.length);
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('戰鬥暫存：逾時後才回來的舊結算，不解掉下一場的壓制', async () => {
        setBattleResumeOverride(true);
        try {
            // stuck 開著時領獎命令不回來；醒來後的同一場其他命令照常回
            let stuck = true;
            let wake: () => void = () => undefined;
            const failed = { ok: false, errorCode: 'x', message: 'x' };
            const { session, saves } = stubbed(() => (stuck ? new Promise((resolve) => { wake = () => resolve(failed); }) : Promise.resolve(failed)));
            session.battleSaveHoldMs = 20;
            const first = session.recordBattle([], 'player-win', { battleClaimId: 'c1' });
            await new Promise((resolve) => setTimeout(resolve, 40));
            session.battleSaveHoldMs = 60000;
            const resumeFirst = wake;
            void session.recordBattle([], 'player-win', { battleClaimId: 'c2' });
            await new Promise((resolve) => setTimeout(resolve, 10)); // 讓下一場也走到領獎命令卡住
            const before = saves.length;
            stuck = false;
            resumeFirst();
            await first;
            await session.save();
            assert.equals(before, saves.length, '下一場仍壓著');
            await session.applySnapshot(JSON.parse(JSON.stringify(session.createSnapshot())));
            const afterLoad = saves.length;
            await session.save();
            assert.equals(afterLoad + 1, saves.length, '讀檔後解除');
        } finally { setBattleResumeOverride(null); }
    });

    suite.test('第一場打贏：發 5 張並回報張數；第二場不再發', async () => {
        const { session, wallet } = await rig();
        const r1 = await session.recordBattle([], 'player-win', {});
        assert.equals(5, r1.firstBattleTickets);
        assert.equals(5, wallet.balance('mentorTickets'));
        const r2 = await session.recordBattle([], 'player-win', {});
        assert.equals(undefined, r2.firstBattleTickets);
        assert.equals(5, wallet.balance('mentorTickets'), '只發一次');
    });

    suite.test('第一場打輸或平手也要發（不卡玩家）；進行中不算', async () => {
        const lose = await rig();
        await lose.session.recordBattle([], 'ongoing', {});
        assert.equals(0, lose.wallet.balance('mentorTickets'), '進行中不算完成');
        const r = await lose.session.recordBattle([], 'enemy-win', {});
        assert.equals(5, r.firstBattleTickets);
        assert.equals(5, lose.wallet.balance('mentorTickets'));
        const draw = await rig();
        await draw.session.recordBattle([], 'draw', {});
        assert.equals(5, draw.wallet.balance('mentorTickets'));
    });

    suite.test('旗標隨存檔保存：重載後再打不重發；舊檔沒這個欄位照樣能開', async () => {
        const first = await rig();
        await first.session.recordBattle([], 'player-win', {});
        await first.session.save();
        assert.isTrue(first.session.firstBattleTicketGranted === true);
        const reloaded = await rig(first.adapter, first.wallet);
        assert.isTrue(reloaded.session.firstBattleTicketGranted, '旗標讀回');
        await reloaded.session.recordBattle([], 'player-win', {});
        assert.equals(5, first.wallet.balance('mentorTickets'), '重載後不重發');
        const fresh = await rig();
        assert.equals(false, fresh.session.firstBattleTicketGranted, '新局預設未領');
    });

    suite.test('舊檔補發：已打過第一仗但沒領過，進大廳補一次；再補與沒打過都不發', async () => {
        const none = await rig();
        assert.equals(0, await none.session.backfillFirstBattleTickets(), '沒打過不補');
        assert.equals(0, none.wallet.balance('mentorTickets'));
        const old = await rig();
        // 模擬舊檔：已通關但沒領連線券（直接用旗標回到未領狀態）
        await old.session.recordBattle([], 'player-win', {});
        old.wallet.bag.mentorTickets = 0;
        (old.session as unknown as { _firstBattleTicketGranted: boolean })._firstBattleTicketGranted = false;
        assert.equals(0, await old.session.backfillFirstBattleTickets(), '冪等鍵已用過，不重複入帳');
        assert.equals(0, old.wallet.balance('mentorTickets'));
        assert.isTrue(old.session.firstBattleTicketGranted, '重送回已領過也記旗標');
    });

    suite.test('舊檔補發：真的沒領過（已通關、沒有發放紀錄）補 5 張', async () => {
        const s = await rig();
        (s.session as unknown as { _firstBattleCleared: boolean })._firstBattleCleared = true;
        assert.equals(5, await s.session.backfillFirstBattleTickets());
        assert.equals(5, s.wallet.balance('mentorTickets'));
        assert.equals(0, await s.session.backfillFirstBattleTickets(), '第二次不補');
        assert.equals(5, s.wallet.balance('mentorTickets'));
    });

    suite.test('打過仗→開新檔→進大廳不補發；新檔真的打完第一仗才發', async () => {
        const { session, wallet } = await rig();
        session.setRosterStore(new InMemoryRosterStore([{ id: 'liu', name: 'liu', faction: 'shu', gender: '男', age: 30, hp: 1000 } as unknown as GeneralConfig]));
        await session.recordBattle(['liu'], 'player-win', {});
        assert.equals(1, session.lastBattleSnapshots.length, '前一局有戰鬥序號');
        session.startNewGame(5);
        wallet.bag.mentorTickets = 0;
        session.recordLoginAt(Date.UTC(2026, 0, 5, 4));
        await new Promise((resolve) => setTimeout(resolve, 50));
        assert.equals(0, wallet.balance('mentorTickets'), '新檔沒打仗，不補發');
        assert.equals(false, session.firstBattleTicketGranted);
        const first = await session.recordBattle([], 'player-win', {});
        assert.equals(5, first.firstBattleTickets);
        assert.equals(5, wallet.balance('mentorTickets'));
    });

    suite.test('季首勝軍令狀：回報實際入帳張數，同季第二場不再回報', async () => {
        const { session } = await rig();
        assert.equals(1, (await session.recordBattle([], 'player-win', {})).quickResolveWrits);
        assert.equals(undefined, (await session.recordBattle([], 'player-win', {})).quickResolveWrits);
    });

    return suite;
}
