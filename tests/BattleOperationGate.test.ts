/**
 * BattleOperationGate.test.ts — 戰場操作流純邏輯（PROG-2-10878）
 *
 * 鎖住：
 *  1. 結束回合二次確認：有未行動單位或有部署名額→第一次出提示、第二次確認；
 *     已無可做的事直接結束；鈕鎖定直接結束；點提示取消；3 秒逾時（元件以 cancel 收起）。
 *  2. 待行動判定 hasPendingPlayerActions：存活未移動單位、部署名額（需有出征帳本）、死亡單位不算。
 *  3. 奧義光環半徑：尺寸無效（未排版）回傳 null（延後重算），有效才取半徑。
 *  4. 退出鈕位移冪等：重複套用結果不變，且遠離設定鈕。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { childRectInParent, END_TURN_HINT_TOUCH_MIN_CSS_PX, END_TURN_CONFIRM_TIMEOUT_SEC, END_TURN_HINT_GAP, END_TURN_HINT_HEIGHT, END_TURN_HINT_MARGIN, END_TURN_HINT_MAX_WIDTH, EndTurnConfirmState, endTurnHintHitHeight, endTurnHintLayout, endTurnHintPlacement, EndTurnHintRect, rectsOverlap, nudgeExitX, readyHaloRadius } from '../assets/scripts/ui/components/BattleOperationGate';
import { hasPendingPlayerActions } from '../assets/scripts/battle/controllers/PendingPlayerActions';

const ROOT = path.resolve(__dirname, '..');

export function createBattleOperationGateSuite(): TestSuite {
    const suite = new TestSuite('BattleOperationGate (結束回合二次確認／奧義光環／退出鈕位移 PROG-2-10878)');

    // ── 1. 結束回合二次確認 ─────────────────────────────

    suite.test('有待辦（需確認）：第一次按出提示、第二次按才結束', () => {
        const s = new EndTurnConfirmState();
        assert.equals('show-hint', s.onEndTurnPress({ locked: false, needsConfirm: true }));
        assert.isTrue(s.confirming);
        assert.equals('end-turn', s.onEndTurnPress({ locked: false, needsConfirm: true }));
        assert.isFalse(s.confirming);
    });

    suite.test('已無可做的事：第一次按就直接結束，不出提示', () => {
        const s = new EndTurnConfirmState();
        assert.equals('end-turn', s.onEndTurnPress({ locked: false, needsConfirm: false }));
        assert.isFalse(s.confirming);
    });

    suite.test('結束鈕鎖定：直接結束（不進入確認）', () => {
        const s = new EndTurnConfirmState();
        assert.equals('end-turn', s.onEndTurnPress({ locked: true, needsConfirm: true }));
        assert.isFalse(s.confirming);
    });

    suite.test('點提示取消：取消後再按又要重新出提示', () => {
        const s = new EndTurnConfirmState();
        s.onEndTurnPress({ locked: false, needsConfirm: true });
        s.cancel();
        assert.isFalse(s.confirming);
        assert.equals('show-hint', s.onEndTurnPress({ locked: false, needsConfirm: true }));
    });

    suite.test('逾時比對真實時間：時限內仍在確認中，到期才算過期', () => {
        assert.equals(6, END_TURN_CONFIRM_TIMEOUT_SEC);
        const s = new EndTurnConfirmState();
        assert.isFalse(s.isExpired(1000));
        s.onEndTurnPress({ locked: false, needsConfirm: true, nowMs: 1000 });
        assert.isFalse(s.isExpired(1000 + END_TURN_CONFIRM_TIMEOUT_SEC * 1000 - 1));
        assert.isTrue(s.isExpired(1000 + END_TURN_CONFIRM_TIMEOUT_SEC * 1000));
        // 元件發現過期後呼叫 cancel，下一次按重新出提示
        s.cancel();
        assert.isFalse(s.isExpired(999999));
        assert.equals('show-hint', s.onEndTurnPress({ locked: false, needsConfirm: true }));
    });

    suite.test('快速連按：第二下不論多快都結束回合', () => {
        const s = new EndTurnConfirmState();
        assert.equals('show-hint', s.onEndTurnPress({ locked: false, needsConfirm: true, nowMs: 1000 }));
        assert.equals('end-turn', s.onEndTurnPress({ locked: false, needsConfirm: false, nowMs: 1000 }));
    });

    suite.test('四語系都有 battle.end_turn.confirm_btn 且不含「AI」「系統」', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(fs.readFileSync(path.resolve(__dirname, `../assets/resources/i18n/${lang}.json`), 'utf8').replace(/^﻿/, ''));
            const text: string = dict['battle.end_turn.confirm_btn'];
            assert.isTrue(typeof text === 'string' && text.length > 0);
            assert.isFalse(/AI|系統|系统|システム/.test(text));
        }
    });

    suite.test('確認中若鈕被鎖定，第二次按也直接結束並清除確認狀態', () => {
        const s = new EndTurnConfirmState();
        s.onEndTurnPress({ locked: false, needsConfirm: true });
        assert.equals('end-turn', s.onEndTurnPress({ locked: true, needsConfirm: true }));
        assert.isFalse(s.confirming);
    });

    // ── 2. 待行動判定 ──────────────────────────────────

    suite.test('有存活我方單位本回合未移動 → 有待辦', () => {
        const r = hasPendingPlayerActions({
            playerUnits: [{ id: 'a', alive: true }, { id: 'b', alive: true }],
            hasMoved: id => id === 'a',
            hasSortie: false,
            canDeploy: false,
        });
        assert.isTrue(r);
    });

    suite.test('我方單位都已移動、無部署名額 → 無待辦（直接結束）', () => {
        const r = hasPendingPlayerActions({
            playerUnits: [{ id: 'a', alive: true }],
            hasMoved: () => true,
            hasSortie: true,
            canDeploy: false,
        });
        assert.isFalse(r);
    });

    suite.test('死亡單位即使未移動也不算待辦', () => {
        const r = hasPendingPlayerActions({
            playerUnits: [{ id: 'dead', alive: false }],
            hasMoved: () => false,
            hasSortie: false,
            canDeploy: false,
        });
        assert.isFalse(r);
    });

    suite.test('仍有部署名額且有出征帳本 → 有待辦', () => {
        const r = hasPendingPlayerActions({
            playerUnits: [],
            hasMoved: () => false,
            hasSortie: true,
            canDeploy: true,
        });
        assert.isTrue(r);
    });

    suite.test('有部署名額但無出征帳本 → 不算待辦（無法派兵）', () => {
        const r = hasPendingPlayerActions({
            playerUnits: [],
            hasMoved: () => false,
            hasSortie: false,
            canDeploy: true,
        });
        assert.isFalse(r);
    });

    // ── 3. 奧義光環半徑 ────────────────────────────────

    suite.test('按鈕未排版（contentSize 無效）→ null，延後重算而不是用預設 128', () => {
        assert.equals(null, readyHaloRadius(undefined));
        assert.equals(null, readyHaloRadius(null));
        assert.equals(null, readyHaloRadius({ width: 0, height: 0 }));
        assert.equals(null, readyHaloRadius({ width: 120, height: 0 }));
        assert.equals(null, readyHaloRadius({ width: -1, height: 120 }));
    });

    suite.test('按鈕已排版 → 短邊一半＋6', () => {
        assert.equals(66, readyHaloRadius({ width: 120, height: 140 }));
        assert.equals(96, readyHaloRadius({ width: 200, height: 180 }));
    });

    // ── 4. 退出鈕位移冪等 ──────────────────────────────

    suite.test('退出鈕位移：遠離設定鈕（退出在右側則往右推）', () => {
        const r = nudgeExitX(null, 500, 400, 28);
        assert.equals(528, r.x);
        const l = nudgeExitX(null, 300, 400, 28);
        assert.equals(272, l.x);
    });

    suite.test('退出鈕位移：重複套用結果不累加（冪等）', () => {
        const first = nudgeExitX(null, 500, 400, 28);
        // 模擬 _onAfterBuildReady 重入：節點位置已是上次結果，但 state 沿用基準
        const second = nudgeExitX(first.state, first.x, 400, 28);
        const third = nudgeExitX(second.state, second.x, 400, 28);
        assert.equals(528, second.x);
        assert.equals(528, third.x);
        assert.equals(500, third.state.baseX);
    });

    // ── 4b. 結束回合確認提示版面：貼在按鈕上方、右緣對齊、夾在可視範圍內 ──

    const BTN = { cx: 800, cy: -300, width: 200, height: 60 };
    const SCREEN = { minX: -960, maxX: 960 };

    suite.test('提示版面：貼在結束回合鈕上方（y = 按鈕頂緣 + 間距 + 提示半高）', () => {
        const l = endTurnHintLayout(BTN, SCREEN);
        assert.equals(-300 + 30 + END_TURN_HINT_GAP + END_TURN_HINT_HEIGHT / 2, l.y);
        assert.isTrue(l.y > BTN.cy + BTN.height / 2);
    });

    suite.test('提示版面：右緣對齊結束回合鈕右緣（不靠中心對齊）', () => {
        const l = endTurnHintLayout(BTN, SCREEN);
        assert.equals(BTN.cx + BTN.width / 2, l.x + l.width / 2);
    });

    suite.test('提示版面：靠右邊界時夾住，右緣不超出可視範圍', () => {
        // 按鈕貼近螢幕右緣：右對齊後會超出，必須往左收回
        const nearRight = { cx: 940, cy: -300, width: 200, height: 60 };
        const l = endTurnHintLayout(nearRight, SCREEN);
        assert.isTrue(l.x + l.width / 2 <= SCREEN.maxX - END_TURN_HINT_MARGIN + 1e-9);
        assert.equals(SCREEN.maxX - END_TURN_HINT_MARGIN, l.x + l.width / 2);
    });

    suite.test('提示版面：靠左邊界時夾住，左緣不超出可視範圍', () => {
        const nearLeft = { cx: -940, cy: -300, width: 200, height: 60 };
        const l = endTurnHintLayout(nearLeft, SCREEN);
        assert.equals(SCREEN.minX + END_TURN_HINT_MARGIN, l.x - l.width / 2);
    });

    suite.test('提示版面：寬度不超過上限，窄螢幕時縮成可視寬度減留白', () => {
        const wide = endTurnHintLayout(BTN, SCREEN);
        assert.equals(END_TURN_HINT_MAX_WIDTH, wide.width);
        const narrow = endTurnHintLayout(BTN, { minX: -150, maxX: 150 });
        assert.equals(300 - END_TURN_HINT_MARGIN * 2, narrow.width);
        assert.isTrue(narrow.x - narrow.width / 2 >= -150 + END_TURN_HINT_MARGIN - 1e-9);
        assert.isTrue(narrow.x + narrow.width / 2 <= 150 - END_TURN_HINT_MARGIN + 1e-9);
    });

    // ── 4c. 結束回合提示不遮可點按鈕（計謀／出陣／奧義）──
    // 幾何取自 assets/resources/ui-spec/layouts/action-command-main.json（ActionCommandRoot 360×156，右下錨定）：
    // 原點在根節點左下，y 向上。EndTurn 200×76 右下；Ultimate 128×128 左 14 下 14；
    // Tactics 84×72 右 116 上 0；Duel 108×72 右 0 上 0。
    const ROOT_W = 360;
    const ROOT_H = 156;
    const endTurnRect: EndTurnHintRect = { cx: ROOT_W - 100, cy: 38, width: 200, height: 76 };
    const ultimateRect: EndTurnHintRect = { cx: 14 + 64, cy: 14 + 64, width: 128, height: 128 };
    const tacticsRect: EndTurnHintRect = { cx: ROOT_W - 116 - 42, cy: ROOT_H - 36, width: 84, height: 72 };
    const duelRect: EndTurnHintRect = { cx: ROOT_W - 54, cy: ROOT_H - 36, width: 108, height: 72 };
    const avoidRects = [tacticsRect, duelRect, ultimateRect];
    // 根節點右緣距螢幕右緣 12；螢幕寬（設計單位）＝實寬 × 1080 / 實高（fitHeight 換算）
    const viewportBounds = (screenW: number, screenH: number) => {
        const designW = (screenW * 1080) / screenH;
        return { minX: ROOT_W - (designW - 12), maxX: ROOT_W };
    };
    const VIEWPORTS: Array<[string, number, number]> = [['812x375', 812, 375], ['1920x1080', 1920, 1080]];

    suite.test('幾何前提：舊版「貼正上方」位置確實會與計謀／出陣相交（問題可重現）', () => {
        const old = endTurnHintLayout(endTurnRect, viewportBounds(1920, 1080), END_TURN_HINT_HEIGHT);
        const oldRect = { cx: old.x, cy: old.y, width: old.width, height: END_TURN_HINT_HEIGHT };
        assert.isTrue(rectsOverlap(oldRect, tacticsRect) || rectsOverlap(oldRect, duelRect));
    });

    for (const [label, w, h] of VIEWPORTS) {
        suite.test(`提示位置不與計謀／出陣／奧義按鈕相交（${label}）`, () => {
            const l = endTurnHintPlacement(endTurnRect, avoidRects, viewportBounds(w, h), END_TURN_HINT_HEIGHT);
            const rect = { cx: l.x, cy: l.y, width: l.width, height: END_TURN_HINT_HEIGHT };
            for (const r of [tacticsRect, duelRect, ultimateRect, endTurnRect]) {
                assert.isFalse(rectsOverlap(rect, r));
            }
        });

        suite.test(`提示位置仍在可視範圍內且高於結束回合鈕（${label}）`, () => {
            const b = viewportBounds(w, h);
            const l = endTurnHintPlacement(endTurnRect, avoidRects, b, END_TURN_HINT_HEIGHT);
            assert.isTrue(l.x - l.width / 2 >= b.minX - 1e-9);
            assert.isTrue(l.x + l.width / 2 <= b.maxX + 1e-9);
            assert.isTrue(l.y - END_TURN_HINT_HEIGHT / 2 >= endTurnRect.cy + endTurnRect.height / 2);
        });
    }

    suite.test('提示位置：無遮擋時維持貼結束回合鈕上方（不無謂移動）', () => {
        const free = [{ cx: -5000, cy: 0, width: 10, height: 10 }];
        const b = viewportBounds(1920, 1080);
        const l = endTurnHintPlacement(endTurnRect, free, b, END_TURN_HINT_HEIGHT);
        assert.equals(endTurnHintLayout(endTurnRect, b, END_TURN_HINT_HEIGHT).y, l.y);
    });

    suite.test('幾何判定：貼邊不算相交，重疊才算', () => {
        const a = { cx: 0, cy: 0, width: 10, height: 10 };
        assert.isFalse(rectsOverlap(a, { cx: 10, cy: 0, width: 10, height: 10 }));
        assert.isTrue(rectsOverlap(a, { cx: 9, cy: 0, width: 10, height: 10 }));
    });

    // ── 5. 接線（源碼層）：元件確實改用上述純函式，不再硬寫像素或預設半徑 ──

    suite.test('接線：結束回合提示走 endTurnHintPlacement（避開按鈕）並以底板＋子節點文字建立', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/ActionCommandComposite.ts'), 'utf8');
        assert.contains(src, 'endTurnHintPlacement(');
        assert.contains(src, "'TacticsBtn', 'DuelBtn', 'UltimateBtn'");
        assert.contains(src, "getChildByName('Text')");
        assert.contains(src, 'roundRect(');
        assert.isFalse(src.includes('endNode.position.y + endHeight / 2 + 26'));
    });

    suite.test('結束回合提示熱區：縮小的戰場畫面（812x375，約 0.36）下至少 48 螢幕 px', () => {
        const small = endTurnHintHitHeight(0.36);
        assert.greaterOrEqual(END_TURN_HINT_TOUCH_MIN_CSS_PX / 0.36, small);
        assert.isTrue(small * 0.36 >= END_TURN_HINT_TOUCH_MIN_CSS_PX - 1e-9);
        assert.equals(END_TURN_HINT_HEIGHT, endTurnHintHitHeight(1));
        assert.equals(END_TURN_HINT_HEIGHT, endTurnHintHitHeight(0));
    });

    suite.test('結束回合提示加大熱區後仍貼在結束回合鈕上方、不蓋按鈕與計謀鈕', () => {
        const btn = { cx: 0, cy: -100, width: 120, height: 64 };
        const tactics = { cx: -150, cy: -100, width: 80, height: 64 };
        const bounds = { minX: -400, maxX: 400 };
        const h = endTurnHintHitHeight(0.36);
        const layout = endTurnHintPlacement(btn, [tactics], bounds, h);
        const hint = { cx: layout.x, cy: layout.y, width: layout.width, height: h };
        const btnTop = btn.cy + btn.height / 2;
        assert.isTrue(layout.y - h / 2 >= btnTop - 1e-9);
        assert.isFalse(rectsOverlap(hint, btn));
        assert.isFalse(rectsOverlap(hint, tactics));
    });

    suite.test('結束回合提示避開按鈕向上加高的觸控判定區（TouchHit）', () => {
        const btn = { cx: 0, cy: -100, width: 120, height: 64 };
        const tacticsPos = { x: -80, y: 0 };
        const hitArea = childRectInParent(tacticsPos, 1, { cx: 0, cy: 20, width: 100, height: 140 });
        const h = endTurnHintHitHeight(0.36);
        const layout = endTurnHintPlacement(btn, [hitArea], { minX: -400, maxX: 400 }, h);
        assert.isFalse(rectsOverlap({ cx: layout.x, cy: layout.y, width: layout.width, height: h }, hitArea));
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/ActionCommandComposite.ts'), 'utf8');
        assert.contains(src, "getChildByName('TouchHit')");
    });

    suite.test('接線：結束回合提示用 endTurnHintHitHeight 換算熱區並重置文字位置', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/ActionCommandComposite.ts'), 'utf8');
        assert.contains(src, 'endTurnHintHitHeight(currentScreenCssScale())');
        assert.contains(src, 'textNode.setPosition(');
    });

    suite.test('接線：HUD 退出鈕走 nudgeExitX，不再硬寫位移 28', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/BattleHUDComposite.ts'), 'utf8');
        assert.contains(src, 'nudgeExitX(');
        assert.isFalse(src.includes('dir * 28'));
    });

    suite.test('接線：奧義光環半徑走 readyHaloRadius，尺寸無效時不用預設 128', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/ActionCommandComposite.ts'), 'utf8');
        assert.contains(src, 'readyHaloRadius(');
        assert.isFalse(src.includes('?? 128'));
    });

    return suite;
}
