// @spec-source → PROG-2-10137 戰報重點整理
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { BATTLE_BOTTOM_ROW_TOP_RATIO, battleLogBottomEdgeRatio, BATTLE_LOG_EXPANDED_HEIGHT_RATIO, BATTLE_LOG_TOP_RATIO, computeBattleLogHeights } from '../assets/scripts/shared/BattleLogExpand';
import { BattleHighlightTracker, buildBattleHighlights, outcomeReason } from '../assets/scripts/core/systems/BattleHighlights';

const ROOT = path.resolve(__dirname, '..');
const tr = (_k: string, fb: string, ...a: (string | number)[]): string => fb.replace(/\{(\d+)\}/g, (_m, i) => String(a[Number(i)]));
const perf = (dealt: number, taken: number, kills = 0) => ({ kills, damageDealt: dealt, damageTaken: taken, healingDone: 0 });

export function createBattleHighlightsSuite(): TestSuite {
    const suite = new TestSuite('BattleHighlights (戰報重點整理 PROG-2-10137)');

    suite.test('首功：累計各攻擊單位傷害，取最高', () => {
        const t = new BattleHighlightTracker();
        t.observePlayerDamage(30, 'u1', '虎豹騎');
        t.observePlayerDamage(20, 'u2', '弓兵');
        t.observePlayerDamage(25, 'u2', '弓兵');
        assert.equals('弓兵', t.topUnit()?.name);
        assert.equals(45, t.topUnit()?.damage);
    });

    suite.test('最強技能：無攻擊者傷害暫存，技能事件到來時歸戶；之後的新傷害不混入', () => {
        const t = new BattleHighlightTracker();
        t.observePlayerDamage(80, null, null);
        t.observePlayerSkill('火計');
        t.observePlayerDamage(50, null, null);
        t.observePlayerSkill('連弩');
        t.observePlayerSkill('空放');
        assert.equals('火計', t.topSkill()?.name);
        assert.equals(80, t.topSkill()?.damage);
        t.reset();
        assert.isTrue(t.topSkill() === null && t.topUnit() === null);
    });

    suite.test('三列重點：首功、最強技能、勝敗原因；沒資料就空陣列（維持原明細）', () => {
        const t = new BattleHighlightTracker();
        t.observePlayerDamage(40, 'u1', '虎豹騎');
        t.observePlayerDamage(90, null, null);
        t.observePlayerSkill('火計');
        const rows = buildBattleHighlights(t, perf(130, 20, 3), 'victory', false, tr);
        assert.equals(3, rows.length);
        assert.equals('勝因', rows[2].key);
        assert.isTrue(rows[0].value.includes('虎豹騎') && rows[0].value.includes('40'));
        assert.isTrue(rows[1].value.includes('火計') && rows[1].value.includes('90'));
        assert.isTrue(rows[2].value.includes('130') && rows[2].value.includes('20'));
        assert.equals(0, buildBattleHighlights(new BattleHighlightTracker(), perf(0, 0, 0), 'victory', false, tr).length);
        // 無傷害技能：最強技能整行隱藏，只剩首功與敗因，不列「沒有造成傷害的技能」
        const none = buildBattleHighlights(new BattleHighlightTracker(), perf(10, 5), 'defeat', false, tr);
        assert.equals(2, none.length);
        assert.equals('首功', none[0].key);
        assert.equals('敗因', none[1].key);
        assert.isFalse(none.some((r) => r.key === '最強技能' || r.value.includes('沒有造成傷害的技能')));
        assert.equals(1, buildBattleHighlights(new BattleHighlightTracker(), perf(10, 5), 'defeat', false, tr, true).length);
    });

    suite.test('勝敗原因分支：撤退、平手、勝（壓制／逆轉）、敗（接近／被壓制）', () => {
        assert.equals('ui.result.hl.reason.retreat', outcomeReason('defeat', perf(1, 9), true).key);
        assert.equals('ui.result.hl.reason.draw', outcomeReason('stalemate', perf(5, 5), false).key);
        assert.equals('ui.result.hl.reason.win_ahead', outcomeReason('victory', perf(9, 3), false).key);
        assert.equals('ui.result.hl.reason.win_close', outcomeReason('victory', perf(3, 9), false).key);
        assert.equals('ui.result.hl.reason.lose_close', outcomeReason('defeat', perf(9, 3), false).key);
        assert.equals('ui.result.hl.reason.lose_behind', outcomeReason('defeat', perf(3, 9), false).key);
    });

    suite.test('時限敗不列「主動撤退」（PROG-2-11121）：retreated 為 true 但 timeUp 時走敗因分支，真撤退仍列撤退', () => {
        assert.equals('ui.result.hl.reason.lose_behind', outcomeReason('defeat', perf(3, 9), true, true).key);
        assert.equals('ui.result.hl.reason.retreat', outcomeReason('defeat', perf(3, 9), true).key);
        const t = new BattleHighlightTracker();
        t.observePlayerDamage(10, 'u1', '弓兵');
        const timeUpRows = buildBattleHighlights(t, perf(10, 20), 'defeat', true, tr, false, true);
        const timeUpReason = timeUpRows[timeUpRows.length - 1];
        assert.equals('敗因', timeUpReason.key);
        assert.isFalse(timeUpReason.value.includes('主動撤退'), timeUpReason.value);
        assert.isTrue(timeUpReason.value.includes('兵力被壓制'), timeUpReason.value);
        const retreatRows = buildBattleHighlights(t, perf(10, 20), 'defeat', true, tr);
        assert.isTrue(retreatRows[retreatRows.length - 1].value.includes('主動撤退'));
    });

    suite.test('四語系字串齊全、版面有展開鈕、結算窗與戰場橋接已接線', () => {
        const keys = ['merit', 'merit.value', 'merit.none', 'skill', 'skill.value', 'skill.none', 'reason.win', 'reason.lose', 'reason.even',
            'reason.retreat', 'reason.draw', 'reason.win_ahead', 'reason.win_close', 'reason.lose_close', 'reason.lose_behind', 'expand', 'collapse'];
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
            for (const k of keys) assert.isTrue(typeof table[`ui.result.hl.${k}`] === 'string' && table[`ui.result.hl.${k}`].length > 0, `${lang} ${k}`);
        }
        const layout = fs.readFileSync(path.join(ROOT, 'assets/resources/ui-spec/layouts/result-popup-main.json'), 'utf8');
        assert.isTrue(layout.includes('BtnToggleDetail'));
        const popup = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/ResultPopupComposite.ts'), 'utf8');
        assert.isTrue(popup.includes('setHighlights') && popup.includes("'BtnToggleDetail'"));
        const bridge = fs.readFileSync(path.join(ROOT, 'assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        assert.isTrue(bridge.includes('buildBattleHighlights') && bridge.includes('observePlayerSkill'));
    });

    suite.test('日誌面板展開詳細戰報（PROG-2-10569）：高度走畫面比例 38%H，收合還原，不小於原高', () => {
        assert.equals(0.38, BATTLE_LOG_EXPANDED_HEIGHT_RATIO);
        const collapsed = computeBattleLogHeights(216, 44, 1080, false);
        assert.equals(216, collapsed.panel);
        assert.equals(172, collapsed.scroll);
        const expanded = computeBattleLogHeights(216, 44, 1080, true);
        assert.equals(410, expanded.panel);
        assert.equals(366, expanded.scroll);
        // 手機橫式（高 375）：38%H 小於原高時不縮，維持原高
        assert.equals(216, computeBattleLogHeights(216, 44, 375, true).panel);
        assert.equals(216, computeBattleLogHeights(216, 44, 375, false).panel);
        // 規格 §2.5：貼右側邊緣、頂緣 20%H；展開後底緣仍在底排頂緣 0.898H 之上，頂緣在畫面內
        assert.equals(0.2, BATTLE_LOG_TOP_RATIO);
        for (const H of [375, 720, 1080]) {
            const panel = computeBattleLogHeights(248, 76, H, true).panel;
            assert.isTrue(battleLogBottomEdgeRatio(panel, H) <= BATTLE_BOTTOM_ROW_TOP_RATIO + 1e-6 || panel <= 77, `H=${H} 底緣 ${battleLogBottomEdgeRatio(panel, H)}`);
        }
        // 給行高時捲動區吃整數行＋上下留白（最舊一行不被切）
        const snapped = computeBattleLogHeights(248, 76, 1080, true, 32);
        assert.equals(0, (snapped.scroll - 8 - 12) % 32);
        assert.equals(76 + snapped.scroll, snapped.panel);
    });

    suite.test('日誌位置與結算窗文字對齊規格：右緣＋20%H 錨點、📋 鈕、再來一場／返回首頁、VICTORY／DEFEAT 四語', () => {
        const layout = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/ui-spec/layouts/battle-log-main.json'), 'utf8'));
        const kids: any[] = layout.root.children;
        const panel = kids.find((k) => k.name === 'BattleLogPanel');
        assert.equals('20%', panel.widget.top);
        assert.equals(undefined, panel.widget.bottom);
        assert.isTrue(panel.widget.right <= 16, '貼右側邊緣');
        const toggle = kids.find((k) => k.name === 'BtnLogToggle');
        assert.isTrue(!!toggle && toggle.width * 720 / 1080 >= 47.9, '📋 鈕觸控 ≥48px（1280×720 等效）');
        const rows: Record<string, Record<string, string>> = {
            'zh-TW': { 'ui.result.victory': '大勝', 'ui.result.defeat': '敗北', 'ui.result.retry': '再來一場', 'ui.result.back_to_lobby': '返回首頁' },
            'en': { 'ui.result.victory': 'VICTORY', 'ui.result.defeat': 'DEFEAT' },
        };
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
            for (const [k, v] of Object.entries(rows[lang] ?? {})) assert.equals(v, table[k], `${lang} ${k}`);
            for (const k of ['ui.result.victory', 'ui.result.defeat', 'ui.result.retry', 'ui.result.back_to_lobby']) assert.isTrue(!!table[k] && !table[k].includes('[ZH-CN]'), `${lang} ${k}`);
        }
    });

    suite.test('日誌面板展開鈕接線：版面有 BtnExpandLog、四語系有 battle.log.expand／collapse', () => {
        const layout = fs.readFileSync(path.join(ROOT, 'assets/resources/ui-spec/layouts/battle-log-main.json'), 'utf8');
        assert.isTrue(layout.includes('BtnExpandLog') && layout.includes('battle.log.expand'));
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
            assert.isTrue(!!table['battle.log.expand'] && !!table['battle.log.collapse'], lang);
        }
        const comp = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/BattleLogComposite.ts'), 'utf8');
        assert.isTrue(comp.includes("'BtnExpandLog'") && comp.includes('computeBattleLogHeights'));
    });

    return suite;
}
