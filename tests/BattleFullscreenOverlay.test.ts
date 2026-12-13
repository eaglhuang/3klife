/**
 * BattleFullscreenOverlay.test.ts — 全屏劇情演出（首敗援兵、敵將遺言）接進戰場登記簿（PROG-2-11095）
 *
 * 覆蓋：全屏層優先序高於勝敗；演出期間回合／勝敗橫幅與招式名被擋（無限期）；
 * 演出正常結束或拋錯都會釋放；釋放時通知訂閱者（被延後的橫幅與提示據此重播）；
 * 接線檢查：BattleUIBridge 兩段演出都經 holdOpen、DeployComposite 會暫存、提示條訂閱釋放、招式名不因全屏設 resultSeen。
 *
 * Unity 對照：EditMode 測試一個全屏遮罩開關與 Coroutine 的 try/finally 釋放。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    BATTLE_OVERLAY_CONFIG,
    BattleOverlayArbiter,
    FULLSCREEN_STORY_LAYER,
} from '../assets/scripts/core/systems/BattleOverlayPriority';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

export function createBattleFullscreenOverlaySuite(): TestSuite {
    const suite = new TestSuite('BattleFullscreenOverlay (全屏演出進登記簿 PROG-2-11095)');
    const arb = () => new BattleOverlayArbiter();

    suite.test('全屏層在 JSON 登記，且優先序高於勝敗橫幅', () => {
        const a = arb();
        const layer = BATTLE_OVERLAY_CONFIG.layers.find((l) => l.id === FULLSCREEN_STORY_LAYER);
        assert.isTrue(layer !== undefined, '戰場登記簿要有全屏層');
        assert.isTrue(a.rankOf(FULLSCREEN_STORY_LAYER) > a.rankOf('result'), '全屏演出高於勝敗橫幅');
    });

    suite.test('演出期間回合橫幅、勝敗橫幅與招式名都被擋（無限期，不排計時器）', () => {
        const a = arb();
        a.claimOpen(FULLSCREEN_STORY_LAYER);
        const now = 5000;
        assert.isTrue(a.blockedUntilMs('turnBanner', now) === Number.POSITIVE_INFINITY, '回合橫幅被擋');
        assert.isTrue(a.blockedUntilMs('result', now) === Number.POSITIVE_INFINITY, '勝敗橫幅被擋');
        assert.isTrue(a.startDelayMs('turnBanner', now) === Number.POSITIVE_INFINITY, '回合橫幅要等到演出釋放');
        assert.isTrue(a.blockerOf('normalToast', now) === FULLSCREEN_STORY_LAYER, '一般提示被全屏擋');
        assert.isFalse(a.admitsSkillName(now, false), '演出中招式名不上場');
        assert.equals(0, a.blockedUntilMs(FULLSCREEN_STORY_LAYER, now), '全屏層自己不擋自己');
    });

    suite.test('演出收尾釋放後，橫幅與提示恢復可播', () => {
        const a = arb();
        a.claimOpen(FULLSCREEN_STORY_LAYER);
        a.release(FULLSCREEN_STORY_LAYER);
        assert.equals(0, a.blockedUntilMs('turnBanner', 5000));
        assert.equals(0, a.startDelayMs('result', 5000));
        assert.isTrue(a.admitsSkillName(5000, false), '演出後招式名恢復');
    });

    suite.test('holdOpen：正常結束會釋放，回傳值照傳', async () => {
        const a = arb();
        const value = await a.holdOpen(FULLSCREEN_STORY_LAYER, async () => {
            assert.isTrue(a.blockedUntilMs('turnBanner', Date.now()) === Number.POSITIVE_INFINITY, '執行中已占用');
            return 42;
        });
        assert.equals(42, value);
        assert.equals(0, a.blockedUntilMs('turnBanner', Date.now()), '結束後釋放');
    });

    suite.test('holdOpen：演出拋錯也會釋放（異常中斷不卡死橫幅）', async () => {
        const a = arb();
        let caught = false;
        try {
            await a.holdOpen(FULLSCREEN_STORY_LAYER, async () => { throw new Error('演出中斷'); });
        } catch {
            caught = true;
        }
        assert.isTrue(caught, '錯誤照常往外拋，不吞掉');
        assert.equals(0, a.blockedUntilMs('turnBanner', Date.now()), '拋錯後仍釋放');
        assert.isTrue(a.admitsSkillName(Date.now(), false), '拋錯後招式名恢復');
    });

    suite.test('釋放時通知訂閱者；沒占用的層釋放不通知', () => {
        const a = arb();
        const released: string[] = [];
        const off = a.subscribeRelease((layer) => released.push(layer));
        a.claimOpen(FULLSCREEN_STORY_LAYER);
        a.release('turnBanner');
        assert.equals(0, released.length, '沒占用的層不通知');
        a.release(FULLSCREEN_STORY_LAYER);
        assert.equals(1, released.length);
        assert.equals(FULLSCREEN_STORY_LAYER, released[0]);
        off();
        a.claimOpen(FULLSCREEN_STORY_LAYER);
        a.release(FULLSCREEN_STORY_LAYER);
        assert.equals(1, released.length, '取消訂閱後不再通知');
    });

    suite.test('claimOpen 會通知 claim 訂閱者，結束時間為無限', () => {
        const a = arb();
        const ends: number[] = [];
        a.subscribe((e) => ends.push(e.endMs));
        a.claimOpen(FULLSCREEN_STORY_LAYER);
        assert.equals(1, ends.length);
        assert.isTrue(ends[0] === Number.POSITIVE_INFINITY);
    });

    suite.test('未登記的層 claimOpen 不生效', () => {
        const a = arb();
        a.claimOpen('noSuchLayer');
        assert.equals(0, a.blockedUntilMs('turnBanner', Date.now()));
    });

    suite.test('接線：兩段全屏演出都經 holdOpen；橫幅暫存；提示條訂閱釋放；招式名不因全屏設 resultSeen', () => {
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(/holdOpen\(FULLSCREEN_STORY_LAYER,\s*\(\) => overlay\.play\(copy\)\)/.test(bridge), '首敗援兵經 holdOpen');
        assert.isTrue(/holdOpen\(FULLSCREEN_STORY_LAYER,\s*\(\) => (\{\s*const stage = )?new EnemyLastWordsStage/.test(bridge), '敵將遺言經 holdOpen');

        const deploy = read('assets/scripts/ui/components/DeployComposite.ts');
        assert.isTrue(/Number\.isFinite\(waitMs\)\) \{ this\.deferBannerUntilReleased/.test(deploy), '全屏期間橫幅暫存而非排計時器');
        assert.isTrue(/subscribeRelease/.test(deploy), '橫幅暫存後等釋放重播');
        // 延後路徑與排隊共用勝敗優先規則，不再直接覆寫暫存的勝敗橫幅
        assert.isTrue(/isBannerBlockedBy\(this\.deferredBanner\?\.layer \?\? null, layer\)\) return;/.test(deploy), '延後路徑套用勝敗優先');
        // 計時器等待中若全屏已開始：改暫存，不在演出中淡入
        assert.isTrue(/if \(!Number\.isFinite\(arb\.startDelayMs\(layer, nowFire\)\)\)/.test(deploy), '排程計時器觸發時遇全屏改暫存');
        // 首敗援兵釋放後回合橫幅先交接一段時間，交接中又開全屏（敵將遺言）就作廢，不閃一下
        assert.isTrue(/private flushTurnBannerAfterHandover\(\): void/.test(deploy), '回合橫幅釋放後走交接');
        assert.isTrue(/e\.layer === FULLSCREEN_STORY_LAYER\) superseded = true/.test(deploy), '交接期間若又開全屏則作廢回合橫幅');

        const toast = read('assets/scripts/ui/components/ToastMessageComposite.ts');
        assert.isTrue(/subscribeRelease\(\(\) => this\._releaseHeld\(\)\)/.test(toast), '提示條訂閱釋放');
        assert.isTrue(/if \(!Number\.isFinite\(this\._holdUntilMs\)\) return;/.test(toast), '無限占用不排計時器');

        const skill = read('assets/scripts/battle/views/SkillNameBanner.ts');
        assert.isTrue(/e\.layer === FULLSCREEN_STORY_LAYER\) \{ this\.hideNow\(\); \}/.test(skill), '全屏只收掉招式名');
    });

    return suite;
}
