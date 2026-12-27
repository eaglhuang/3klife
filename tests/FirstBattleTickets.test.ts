/**
 * FirstBattleTickets.test.ts — PROG-2-12389 第一場仗連線券（開局 5 + 5 = 一次十連）
 *
 * 鎖住：套件固定 5 張且與顯示張數一致；第一次完成戰鬥（勝負平都算）才發、只發一次；
 * 進行中不算；舊檔已打過第一仗但沒領過，補發一次且不重複；旗標隨存檔保存，舊檔缺欄位可開。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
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
