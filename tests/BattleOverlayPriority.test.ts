/**
 * BattleOverlayPriority — 戰場提示／橫幅層級優先序（PROG-2-10331）
 * 優先序：勝敗 ＞ 招式名橫幅 ＞ 回合橫幅 ＞ 重要提示 ＞ 軍師提示 ＞ 一般提示條，全部來自 battle-overlay-priority.json。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { BATTLE_BANNER_LAYOUT } from '../assets/scripts/core/data/BattleBannerLayoutData';
import {
    BATTLE_OVERLAY_CONFIG,
    BattleOverlayArbiter,
    dimRectsExcluding,
    toastLayerOf,
} from '../assets/scripts/core/systems/BattleOverlayPriority';
import { ToastQueue } from '../assets/scripts/ui/core/ToastQueue';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

export function createBattleOverlayPrioritySuite(): TestSuite {
    const suite = new TestSuite('BattleOverlayPriority (戰場提示優先序 PROG-2-10331)');
    const arb = () => new BattleOverlayArbiter();

    suite.test('優先序來自 JSON：勝敗 ＞ 招式名 ＞ 回合 ＞ 重要提示 ＞ 軍師提示 ＞ 一般提示', () => {
        const a = arb();
        const order = ['fullscreenStory', 'result', 'skillBanner', 'turnBanner', 'importantToast', 'strategistHint', 'normalToast'];
        for (let i = 0; i < order.length - 1; i += 1) {
            assert.isTrue(a.rankOf(order[i]) > a.rankOf(order[i + 1]), `${order[i]} 應高於 ${order[i + 1]}`);
        }
        assert.equals(order.length, BATTLE_OVERLAY_CONFIG.layers.length);
        const ranks = new Set(BATTLE_OVERLAY_CONFIG.layers.map((l) => l.rank));
        assert.equals(order.length, ranks.size, 'rank 不可重複');
    });

    suite.test('換成別的設定，優先序跟著變（資料驅動，不寫死）', () => {
        const a = new BattleOverlayArbiter({
            ...BATTLE_OVERLAY_CONFIG,
            layers: [{ id: 'normalToast', rank: 90 }, { id: 'skillBanner', rank: 10 }],
        });
        a.claim('skillBanner', 1000, 500);
        assert.equals(0, a.blockedUntilMs('normalToast', 1000), '一般提示在這份設定裡比招式名高，不被擋');
        a.claim('normalToast', 1000, 500);
        assert.equals('normalToast', a.blockerOf('skillBanner', 1000));
    });

    suite.test('高層在播：低層被擋到高層結束＋緩衝；高層結束後不再被擋', () => {
        const a = arb();
        a.claim('skillBanner', 1000, 920);
        assert.equals('skillBanner', a.blockerOf('normalToast', 1500));
        assert.equals(1000 + 920 + BATTLE_OVERLAY_CONFIG.settleMs, a.blockedUntilMs('normalToast', 1500));
        assert.equals(null, a.blockerOf('normalToast', 1000 + 920));
        assert.equals(0, a.blockedUntilMs('normalToast', 3000));
    });

    suite.test('同層或更低的層不會擋住自己；招式名橫幅不被回合橫幅擋', () => {
        const a = arb();
        a.claim('turnBanner', 0, 2000);
        assert.equals(0, a.blockedUntilMs('turnBanner', 100));
        assert.equals(0, a.blockedUntilMs('skillBanner', 100));
        assert.equals('turnBanner', a.blockerOf('importantToast', 100));
    });

    suite.test('兩層同時在播：擋住提示的是最高層，等到最晚結束的那層', () => {
        const a = arb();
        a.claim('turnBanner', 0, 2000);
        a.claim('skillBanner', 0, 900);
        assert.equals('skillBanner', a.blockerOf('normalToast', 100));
        assert.equals(2000 + BATTLE_OVERLAY_CONFIG.settleMs, a.blockedUntilMs('normalToast', 100));
        assert.equals('skillBanner,turnBanner', a.activeLayers(100).join(','));
        assert.equals('turnBanner', a.blockerOf('normalToast', 1000), '招式名播完後剩回合橫幅擋著');
    });

    suite.test('勝敗橫幅擋住所有其他層，包含重要提示', () => {
        const a = arb();
        a.claim('result', 0, 2400);
        for (const id of ['skillBanner', 'turnBanner', 'importantToast', 'strategistHint', 'normalToast']) {
            assert.equals('result', a.blockerOf(id, 100), `${id} 應被勝敗橫幅擋住`);
        }
    });

    suite.test('release 提前結束；重複 claim 取較晚的結束時間；未登記或時長無效的層忽略', () => {
        const a = arb();
        a.claim('skillBanner', 0, 500);
        a.claim('skillBanner', 0, 300);
        assert.equals(500 + BATTLE_OVERLAY_CONFIG.settleMs, a.blockedUntilMs('normalToast', 10));
        a.release('skillBanner');
        assert.equals(0, a.blockedUntilMs('normalToast', 10));
        a.claim('ghost', 0, 500);
        a.claim('turnBanner', 0, 0);
        assert.equals(0, a.activeLayers(10).length);
    });

    suite.test('新高層開播會通知訂閱者（提示條據此讓路）；取消訂閱後不再通知', () => {
        const a = arb();
        const seen: string[] = [];
        const off = a.subscribe((e) => seen.push(`${e.layer}@${e.endMs}`));
        a.claim('turnBanner', 100, 400);
        off();
        a.claim('skillBanner', 100, 400);
        assert.equals('turnBanner@500', seen.join(','));
    });

    suite.test('排隊中的提示：層級高的先播，同層先進先出', () => {
        const a = arb();
        const items = [
            { id: 'n1', layer: 'normalToast' },
            { id: 's1', layer: 'strategistHint' },
            { id: 'i1', layer: 'importantToast' },
            { id: 'i2', layer: 'importantToast' },
            { id: 'n2', layer: 'normalToast' },
        ];
        const played: string[] = [];
        const rest = [...items];
        while (rest.length > 0) {
            const at = a.pickNextIndex(rest, (t) => t.layer);
            played.push(rest.splice(at, 1)[0].id);
        }
        assert.equals('i1,i2,s1,n1,n2', played.join(','));
        assert.equals(-1, a.pickNextIndex([], () => 'normalToast'));
    });

    suite.test('ToastQueue.next 支援指定挑選順序；沒指定維持先進先出', () => {
        const q = new ToastQueue<{ message: string; layer: string }>();
        const a = arb();
        q.offer({ message: 'cur', layer: 'normalToast' }, 0);
        q.offer({ message: 'n', layer: 'normalToast' }, 0.1);
        q.offer({ message: 'imp', layer: 'importantToast' }, 0.2);
        assert.equals('imp', q.next(1, (p) => a.pickNextIndex(p, (t) => t.layer))?.message);
        assert.equals('n', q.next(2)?.message);
        assert.equals(null, q.next(3));
    });

    suite.test('提示層級：重要提示 → importantToast，軍師提示 → strategistHint，其餘 → normalToast', () => {
        assert.equals('importantToast', toastLayerOf('important'));
        assert.equals('importantToast', toastLayerOf('important', 'strategistHint'));
        assert.equals('strategistHint', toastLayerOf('normal', 'strategistHint'));
        assert.equals('normalToast', toastLayerOf('normal'));
        assert.equals('normalToast', toastLayerOf(undefined, 'bogus'));
    });

    suite.test('暗幕只塗 HUD 保留區以外：區塊不與任何要保留的 HUD 重疊，且仍涵蓋棋盤區', () => {
        const names = BATTLE_OVERLAY_CONFIG.importantDim.clearReserved;
        const clear = names.map((n) => BATTLE_BANNER_LAYOUT.reserved[n]);
        assert.isTrue(clear.every((r) => !!r), 'clearReserved 的名稱都要在 BattleBannerLayoutData.reserved 裡');
        const rects = dimRectsExcluding(clear);
        for (const r of rects) {
            for (const c of clear) {
                const overlap = r.x < c.x + c.width - 1e-9 && r.x + r.width > c.x + 1e-9 && r.y < c.y + c.height - 1e-9 && r.y + r.height > c.y + 1e-9;
                assert.isFalse(overlap, '暗幕不可壓到保留區');
            }
        }
        const dimArea = rects.reduce((s, r) => s + r.width * r.height, 0);
        assert.isTrue(dimArea > 0.7 && dimArea < 1, '暗幕仍涵蓋大部分畫面（保留區之間可能互相重疊，所以不比對精確面積）');
        assert.isTrue(rects.some((r) => r.x <= 0.5 && r.x + r.width >= 0.5 && r.y <= 0.5 && r.y + r.height >= 0.5), '棋盤中央有壓暗');
        assert.equals(1, dimRectsExcluding([]).length);
    });

    suite.test('不擋輸入：暗幕沒有 BlockInputEvents、沒有點擊監聽（點擊穿透到戰場）', () => {
        const src = read('assets/scripts/ui/components/ToastMessageComposite.ts');
        const code = src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
        assert.isFalse(/BlockInputEvents/.test(code), '暗幕不可加 BlockInputEvents');
        assert.isFalse(/TOUCH_|\.on\(\s*Node\.EventType/.test(code), '暗幕不可監聽觸控');
        assert.isFalse(/addComponent\((Button|Widget)\)/.test(code), '暗幕不加會攔截的元件');
    });

    // 畫面互斥：用登記簿的決策（startDelayMs／admitsSkillName／claim 通知）跑時間軸，檢查各橫幅「實際在場的時段」不互蓋
    const T = BATTLE_OVERLAY_CONFIG.settleMs;
    type Span = { layer: string; from: number; to: number };
    const overlaps = (a: Span, b: Span) => a.from < b.to && b.from < a.to;

    suite.test('畫面互斥(1)：勝敗橫幅在場時招式名被丟棄，不排隊、結算後也不冒出來', () => {
        const a = arb();
        a.claim('result', 1000, 2400); // 勝敗橫幅 1000～3400
        assert.isFalse(a.admitsSkillName(1200, true), '勝敗已出現 → 丟棄');
        assert.isFalse(a.admitsSkillName(1200, false), '勝敗橫幅在場 → 丟棄');
        assert.isFalse(a.admitsSkillName(3500, true), '勝敗播完後仍是過期招式名 → 丟棄');
        assert.isTrue(arb().admitsSkillName(0, false), '沒有勝敗時照常上場');
    });

    suite.test('畫面互斥(2)：招式名未結束就換回合，回合橫幅等招式名播完才出，兩段時間不重疊', () => {
        const a = arb();
        const spans: Span[] = [];
        a.claim('skillBanner', 0, 920); // 招式名 0～920
        spans.push({ layer: 'skillBanner', from: 0, to: 920 });
        const delay = a.startDelayMs('turnBanner', 300); // 300ms 時換回合
        assert.isTrue(delay >= 620 + T, '回合橫幅要等到招式名結束＋緩衝');
        spans.push({ layer: 'turnBanner', from: 300 + delay, to: 300 + delay + 2000 });
        assert.isFalse(overlaps(spans[0], spans[1]), '招式名與回合橫幅不互蓋');
        // 招式名播完後、回合橫幅已出：不冒過期招式名（排隊中的被清掉）
        const dropped: string[] = [];
        a.subscribe((e) => { if (e.layer === 'turnBanner') dropped.push('queue-cleared'); });
        a.claim('turnBanner', 300, delay + 2000);
        assert.equals('queue-cleared', dropped.join(','));
    });

    suite.test('畫面互斥(3)：招式擊倒最後一敵，勝敗橫幅一開播就收掉招式名，之後再來的招式名也不出現', () => {
        const a = arb();
        a.claim('skillBanner', 0, 920);
        const spans: Span[] = [{ layer: 'skillBanner', from: 0, to: 920 }];
        let skillCut = -1;
        let resultSeen = false;
        a.subscribe((e) => { if (a.rankOf(e.layer) > a.rankOf('skillBanner')) { resultSeen = true; skillCut = 500; } });
        a.claim('result', 500, 2400);
        spans[0].to = skillCut; // 招式名被勝敗橫幅當場收掉
        const resultSpan: Span = { layer: 'result', from: 500, to: 2900 };
        assert.isTrue(resultSeen);
        assert.isFalse(overlaps(spans[0], { ...resultSpan, from: resultSpan.from + 1 }), '勝敗橫幅在場時招式名已收掉');
        assert.equals(0, a.startDelayMs('result', 500), '勝敗橫幅不用等任何層');
        for (const t of [600, 2000, 3000, 9000]) assert.isFalse(a.admitsSkillName(t, resultSeen), `t=${t} 不可再冒招式名`);
    });

    suite.test('元件有照決策做：招式名訂閱勝敗／回合、push 前問 admitsSkillName、回合橫幅用 startDelayMs 延後', () => {
        const skill = read('assets/scripts/battle/views/SkillNameBanner.ts');
        assert.isTrue(/admitsSkillName\(/.test(skill) && /hideNow\(\)/.test(skill) && /dropPending\(\)/.test(skill) && /resultSeen/.test(skill));
        const deploy = read('assets/scripts/ui/components/DeployComposite.ts');
        assert.isTrue(/startDelayMs\(layer/.test(deploy) && /scheduleOnce/.test(deploy) && /blockerOf\(layer, Date\.now\(\)\) === 'result'/.test(deploy));
    });

    suite.test('暗幕保留區與教學框避讓 HUD 同源：量實際 HUD 節點的比例，不靠寫死的橫式像素', () => {
        const src = read('assets/scripts/ui/components/ToastMessageComposite.ts');
        assert.isTrue(/BATTLE_HUD_REGIONS/.test(src) && /_measureHudRatios/.test(src) && /getBoundingBoxToWorld/.test(src));
        const coach = read('assets/scripts/ui/core/BattleCoachPlacement.ts');
        assert.isTrue(/export const BATTLE_HUD_REGIONS/.test(coach));
    });

    suite.test('橫幅有接上登記簿：招式名、回合、勝敗橫幅開播時 claim', () => {
        const skill = read('assets/scripts/battle/views/SkillNameBanner.ts');
        assert.isTrue(/claim\(OVERLAY_LAYER/.test(skill) && /release\(OVERLAY_LAYER/.test(skill));
        const deploy = read('assets/scripts/ui/components/DeployComposite.ts');
        assert.isTrue(/arb\.claim\(layer/.test(deploy));
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(/BATTLE_RESULT_BEAT\.bannerSec, 'result'\)/.test(bridge));
    });

    return suite;
}
