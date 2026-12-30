/**
 * BattleBannerSlot.test.ts — 共用橫幅節點單格排隊（PROG-2-11093）
 *
 * 覆蓋：單格上限（不堆疊）、舊計時器失效（token）、勝敗搶占回合橫幅、晚到過期丟棄、取出後清空、clear 讓舊計時器全部失效。
 *
 * Unity 對照：EditMode 測試一個 Toast 槽位與取消舊 Coroutine 的 token 檢查。
 */
import { assert, TestSuite } from './TestRunner';
import { BattleBannerSlot, isBannerBlockedBy, type BannerSlotItem, type BannerSlotLayer } from '../assets/scripts/battle/shared/BattleBannerSlot';

function turn(text: string): BannerSlotItem<string> {
    return { layer: 'turnBanner', text, color: 'blue', durationSec: 1.5 };
}

function result(text: string): BannerSlotItem<string> {
    return { layer: 'result', text, color: 'gold', durationSec: 2 };
}

export function createBattleBannerSlotSuite(): TestSuite {
    const suite = new TestSuite('BattleBannerSlot (共用橫幅單格排隊 PROG-2-11093)');

    suite.test('沒有等待時立刻可取出，取出後單格清空', () => {
        const slot = new BattleBannerSlot<string>();
        const plan = slot.offer(turn('我方回合開始'), 1000, 0);
        assert.isTrue(plan !== null);
        assert.equals(0, plan!.delayMs);
        const item = slot.take(plan!.token, 1000);
        assert.equals('我方回合開始', item?.text ?? '');
        assert.isTrue(slot.pendingItem === null);
        assert.isTrue(slot.take(plan!.token, 1000) === null, '取過一次後不可重複取出');
    });

    suite.test('等待時間會回傳 delayMs，計時器到點才取得', () => {
        const slot = new BattleBannerSlot<string>();
        const plan = slot.offer(turn('敵方回合開始'), 1000, 800);
        assert.equals(800, plan!.delayMs);
        assert.isTrue(slot.take(plan!.token, 1000 + 799) !== null, '只差 1ms 內仍可播');
    });

    suite.test('連續排隊只保留最新一條：舊計時器 token 不符不播（不堆疊、不蓋回舊文字）', () => {
        const slot = new BattleBannerSlot<string>();
        const first = slot.offer(turn('舊的'), 1000, 500)!;
        const second = slot.offer(turn('新的'), 1100, 500)!;
        assert.isTrue(slot.take(first.token, 1500) === null, '舊計時器不可播');
        const item = slot.take(second.token, 1600);
        assert.equals('新的', item?.text ?? '');
    });

    suite.test('大量連發（x2 倍速）仍只剩一條待播', () => {
        const slot = new BattleBannerSlot<string>();
        const tokens: number[] = [];
        for (let i = 0; i < 50; i += 1) tokens.push(slot.offer(turn(`第${i}`), 1000 + i, 300)!.token);
        for (let i = 0; i < 49; i += 1) assert.isTrue(slot.take(tokens[i], 1400) === null);
        assert.equals('第49', slot.take(tokens[49], 1400)?.text ?? '');
    });

    suite.test('勝敗橫幅會取代待播的回合橫幅', () => {
        const slot = new BattleBannerSlot<string>();
        const turnPlan = slot.offer(turn('敵方回合開始'), 1000, 600)!;
        const resultPlan = slot.offer(result('勝利'), 1100, 0)!;
        assert.isTrue(slot.take(turnPlan.token, 1700) === null, '回合橫幅已被勝敗搶占');
        assert.equals('勝利', slot.take(resultPlan.token, 1100)?.text ?? '');
    });

    suite.test('待播的勝敗橫幅不會被後來的回合橫幅取代（回傳 null，不排隊）', () => {
        const slot = new BattleBannerSlot<string>();
        const resultPlan = slot.offer(result('敗北'), 1000, 400)!;
        assert.isTrue(slot.offer(turn('我方回合開始'), 1050, 0) === null);
        assert.equals('敗北', slot.take(resultPlan.token, 1400)?.text ?? '');
    });

    suite.test('晚到超過 maxLateMs 的計時器丟棄（暫停、切回分頁後不冒出過期橫幅）', () => {
        const slot = new BattleBannerSlot<string>({ maxLateMs: 1000 });
        const plan = slot.offer(turn('過期'), 1000, 500)!;
        assert.isTrue(slot.take(plan.token, 1500 + 1001) === null);
        assert.isTrue(slot.pendingItem === null, '丟棄後單格也清空');
    });

    suite.test('晚到但在 maxLateMs 內仍播', () => {
        const slot = new BattleBannerSlot<string>({ maxLateMs: 1000 });
        const plan = slot.offer(turn('稍晚'), 1000, 500)!;
        assert.equals('稍晚', slot.take(plan.token, 1500 + 1000)?.text ?? '');
    });

    suite.test('clear 讓所有舊計時器失效（戰場重開）', () => {
        const slot = new BattleBannerSlot<string>();
        const plan = slot.offer(turn('舊戰場'), 1000, 500)!;
        slot.clear();
        assert.isTrue(slot.take(plan.token, 1500) === null);
        const next = slot.offer(turn('新戰場'), 2000, 0)!;
        assert.equals('新戰場', slot.take(next.token, 2000)?.text ?? '');
    });

    suite.test('isBannerBlockedBy：只有暫存的是勝敗、來的是回合時才擋（延後路徑與排隊共用）', () => {
        assert.isTrue(isBannerBlockedBy('result', 'turnBanner'));
        assert.isFalse(isBannerBlockedBy('result', 'result'));
        assert.isFalse(isBannerBlockedBy('turnBanner', 'result'));
        assert.isFalse(isBannerBlockedBy('turnBanner', 'turnBanner'));
        assert.isFalse(isBannerBlockedBy(null, 'turnBanner'));
    });

    suite.test('全屏延後暫存的勝敗橫幅，不會被後到的回合橫幅覆寫（規則與排隊一致）', () => {
        // 模擬 DeployComposite.deferBannerUntilReleased：暫存單格，勝敗在前則回合不取代
        let deferred: BannerSlotLayer | null = null;
        const defer = (layer: BannerSlotLayer): void => {
            if (isBannerBlockedBy(deferred, layer)) return;
            deferred = layer;
        };
        defer('result');
        defer('turnBanner');
        assert.equals('result', deferred ?? '');
        defer('result');
        assert.equals('result', deferred ?? '');
    });

    return suite;
}
