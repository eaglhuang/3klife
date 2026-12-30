/**
 * AutoPauseMoments — 自動代打關鍵時刻暫停的判斷與開關（PROG-2-11158）
 *
 * Unity 對照：測 AutoPilot 的 Breakpoint 偵測器，不需要場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { AUTO_PAUSE_MAX_PER_KIND, AutoPauseGate, autoPausePromptLayout, isAutoPauseDanger } from '../assets/scripts/core/systems/AutoPauseMoments';
import { AUTO_PAUSE_KEY, loadAutoPausePref, toggleAutoPausePref } from '../assets/scripts/core/systems/BattleSettingsView';

export function createAutoPauseMomentsSuite(): TestSuite {
    const suite = new TestSuite('AutoPauseMoments (自動代打暫停 PROG-2-11158)');

    suite.test('開關預設關，切換後存檔', () => {
        const g = globalThis as any;
        const prev = g.localStorage;
        const store = new Map<string, string>();
        g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
        try {
            assert.equals(false, loadAutoPausePref());
            store.set(AUTO_PAUSE_KEY, 'yes');
            assert.equals(false, loadAutoPausePref());
            assert.equals(true, toggleAutoPausePref());
            assert.equals(false, toggleAutoPausePref());
        } finally {
            g.localStorage = prev;
        }
    });

    suite.test('危急：敵軍進到前兩排或城寨剩三成以下', () => {
        assert.equals(false, isAutoPauseDanger({ enemyDepths: [2, 7], fortressHp: 100, fortressMaxHp: 100 }));
        assert.equals(true, isAutoPauseDanger({ enemyDepths: [1], fortressHp: 100, fortressMaxHp: 100 }));
        assert.equals(true, isAutoPauseDanger({ enemyDepths: [], fortressHp: 30, fortressMaxHp: 100 }));
        assert.equals(false, isAutoPauseDanger({ enemyDepths: [], fortressHp: 0, fortressMaxHp: 0 }));
    });

    suite.test('同一狀況只問一次，解除後再發生才問，且有每場上限', () => {
        const gate = new AutoPauseGate();
        const on = { ultimateReady: true, danger: false };
        const off = { ultimateReady: false, danger: false };
        assert.equals('ultimate', gate.next(on));
        assert.equals(null, gate.next(on));
        for (let i = 1; i < AUTO_PAUSE_MAX_PER_KIND; i++) {
            gate.rearm(off);
            assert.equals('ultimate', gate.next(on));
        }
        gate.rearm(off);
        assert.equals(null, gate.next(on));
        gate.reset();
        assert.equals('ultimate', gate.next(on));
    });

    suite.test('兩個狀況同時成立只暫停一次', () => {
        const gate = new AutoPauseGate();
        const both = { ultimateReady: true, danger: true };
        assert.equals('ultimate', gate.next(both));
        assert.equals(null, gate.next(both));
    });

    suite.test('提示窗在 812×375 按鈕實高 ≥48 且不超框', () => {
        for (const [w, h] of [[812, 375], [667, 375], [568, 320], [1920, 1080]]) {
            const s = Math.min(w / 1920, h / 1080);
            const lay = autoPausePromptLayout(s);
            assert.isTrue(lay.buttonHeight * s >= 48, `${w}x${h} 按鈕太矮`);
            assert.isTrue(lay.cardWidth * s <= w && lay.cardHeight * s <= h, `${w}x${h} 超框`);
        }
    });

    suite.test('四語系文字齊全且不出現 AI／系統，設定面板有開關', () => {
        const root = path.join(__dirname, '..');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const j = JSON.parse(fs.readFileSync(path.join(root, `assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
            for (const k of ['settings.autopause.on', 'settings.autopause.off', 'autopause.ultimate.title', 'autopause.ultimate.hint', 'autopause.danger.title',
                'autopause.danger.hint', 'autopause.duel.title', 'autopause.duel.hint', 'autopause.continue', 'autopause.takeover']) {
                const v = j[`battle.${k}`];
                assert.isTrue(!!v && !/\bAI\b|系統|系统|システム/.test(v), `${lang} battle.${k}`);
            }
        }
        const layout = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/ui-spec/layouts/battle-settings-main.json'), 'utf8'));
        const btn = layout.root.children[0].children[1].children.find((c: any) => c.name === 'BtnAutoPause');
        assert.isTrue(!!btn && btn.height >= 48);
    });

    return suite;
}
