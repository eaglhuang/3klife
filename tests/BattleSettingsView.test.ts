/**
 * BattleSettingsView — 戰場設定面板純邏輯（PROG-2-1890）
 *
 * 覆蓋：音訊偏好讀取與防呆、開關文字、撤退兩段式確認與慢速確認。
 *
 * Unity 對照：像測 OptionsMenu ViewModel，不需要場景或 UI。
 */
import { assert, TestSuite } from './TestRunner';
import { readReduceMotionPref } from '../assets/scripts/battle/shared/KillSpFlyPlan';
import {
    audioToggleText, hitStopToggleKey, loadReduceMotionPref, mergeJuicePrefsRaw, onReduceMotionChanged, parseAudioPrefs, reduceMotionToggleKey,
    saveJuicePrefs, saveReduceMotionPref, toggleReduceMotionPref, withReduceMotion, retreatButtonText, retreatClick, toggleHitStopPref,
    computeSettingsPanelLayout, SETTINGS_BUTTON_MIN_CSS_PX, SETTINGS_PANEL_MAX_HEIGHT_RATIO,
    BATTLE_CONTROL_PREFS_KEY, parseBattleControlPrefs, withBattleControlPrefs, loadBattleControlPrefs, saveBattleControlPrefs,
} from '../assets/scripts/core/systems/BattleSettingsView';
import { DEFAULT_JUICE_PREFS, JUICE_PREFS_KEY } from '../assets/scripts/battle/shared/BattleJuice';
import * as fs from 'fs';
import * as path from 'path';

export function createBattleSettingsViewSuite(): TestSuite {
    const suite = new TestSuite('BattleSettingsView (戰場設定面板 PROG-2-1890)');

    suite.test('音訊偏好：沒有存檔或格式錯誤時全部開啟', () => {
        assert.equals(false, parseAudioPrefs(null).bgmMuted);
        assert.equals(false, parseAudioPrefs('not json').sfxMuted);
        const p = parseAudioPrefs('{"bgmMuted":true}');
        assert.equals(true, p.bgmMuted);
        assert.equals(false, p.sfxMuted);
    });

    suite.test('開關文字依靜音狀態顯示開或關', () => {
        assert.equals('音樂：開', audioToggleText('bgm', false));
        assert.equals('音效：關', audioToggleText('sfx', true));
    });

    suite.test('撤退：第一次只待確認，第二次才生效', () => {
        const first = retreatClick(null, 1000);
        assert.equals(false, first.confirmed);
        assert.equals(1000, first.armedAt);
        const second = retreatClick(first.armedAt, 4000);
        assert.equals(true, second.confirmed);
        assert.equals(null, second.armedAt);
        assert.equals(true, retreatButtonText(true) !== retreatButtonText(false));
    });

    suite.test('撤退：慢速點擊不會被隱藏期限吞掉', () => {
        const late = retreatClick(1000, 61000);
        assert.equals(true, late.confirmed);
        assert.equals(null, late.armedAt);
    });

    suite.test('命中頓格開關（PROG-2-10266）：預設開、切換只動頓格、鍵名對應開關狀態', () => {
        assert.equals(true, DEFAULT_JUICE_PREFS.hitStop);
        const off = toggleHitStopPref({ hitStop: true, cameraShake: true });
        assert.equals(false, off.hitStop);
        assert.equals(true, off.cameraShake);
        assert.equals(true, toggleHitStopPref(off).hitStop);
        assert.equals('battle.settings.hitstop.on', hitStopToggleKey(true));
        assert.equals('battle.settings.hitstop.off', hitStopToggleKey(false));
    });

    suite.test('命中頓格開關：四語系鍵齊備、面板版面有 BtnHitStop', () => {
        const root = path.join(__dirname, '..');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const j = JSON.parse(fs.readFileSync(path.join(root, `assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
            for (const k of ['battle.settings.hitstop.on', 'battle.settings.hitstop.off']) assert.isTrue(typeof j[k] === 'string' && j[k].length > 0, `${lang} 缺 ${k}`);
        }
        assert.isTrue(fs.readFileSync(path.join(root, 'assets/resources/ui-spec/layouts/battle-settings-main.json'), 'utf8').includes('BtnHitStop'));
    });

    suite.test('減少動態（PROG-2-11011）：寫入保留打擊感欄位，打擊感存檔也保留減少動態', () => {
        const raw = withReduceMotion('{"hitStop":false,"cameraShake":true}', true);
        assert.isTrue(readReduceMotionPref(raw), '寫入後讀得到 true');
        assert.equals(false, JSON.parse(raw).hitStop, '頓格欄位不被覆蓋');
        assert.isFalse(readReduceMotionPref(withReduceMotion(raw, false)), '可再關閉');
        assert.isTrue(readReduceMotionPref(withReduceMotion('壞掉的字串', true)), '壞存檔從空物件重建');
        assert.isTrue(readReduceMotionPref(withReduceMotion('[1,2]', true)), '陣列存檔視為空');
        const merged = JSON.parse(mergeJuicePrefsRaw('{"reduceMotion":true}', { hitStop: false, cameraShake: true }));
        assert.equals(true, merged.reduceMotion, '存打擊感不清掉 reduceMotion');
        assert.equals(false, merged.hitStop);
        assert.equals('battle.settings.reducemotion.on', reduceMotionToggleKey(true));
        assert.equals('battle.settings.reducemotion.off', reduceMotionToggleKey(false));
    });

    suite.test('減少動態：切換寫回 localStorage 並即時通知、可取消訂閱', () => {
        const g = globalThis as any;
        const prev = g.localStorage;
        const store = new Map<string, string>();
        g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
        const seen: boolean[] = [];
        const off = onReduceMotionChanged((v) => seen.push(v));
        try {
            assert.isFalse(loadReduceMotionPref(), '預設關閉');
            assert.isTrue(toggleReduceMotionPref(), '第一次切換為開');
            assert.isTrue(loadReduceMotionPref(), '已寫回');
            assert.isTrue(readReduceMotionPref(store.get(JUICE_PREFS_KEY)), '存在打擊感同一把 key');
            saveJuicePrefs({ hitStop: false, cameraShake: true });
            assert.isTrue(loadReduceMotionPref(), '改頓格不會把減少動態洗掉');
            assert.isFalse(toggleReduceMotionPref(), '第二次切換為關');
            assert.equals('true,false', seen.join(','), '每次切換都即時通知');
            off();
            saveReduceMotionPref(true);
            assert.equals(2, seen.length, '取消訂閱後不再通知');
        } finally {
            off();
            g.localStorage = prev;
        }
    });

    suite.test('減少動態：無 localStorage 時不拋錯、仍通知；四語系鍵與版面按鈕齊備且高度 ≥48', () => {
        const g = globalThis as any;
        const prev = g.localStorage;
        g.localStorage = undefined;
        const seen: boolean[] = [];
        const off = onReduceMotionChanged((v) => seen.push(v));
        try {
            assert.isFalse(saveReduceMotionPref(true), '存不進去回 false');
            assert.equals(1, seen.length, '仍通知本次執行內的監聽者');
        } finally {
            off();
            g.localStorage = prev;
        }
        const root = path.join(__dirname, '..');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const j = JSON.parse(fs.readFileSync(path.join(root, `assets/resources/i18n/${lang}.json`), 'utf8')) as Record<string, string>;
            for (const k of ['battle.settings.reducemotion.on', 'battle.settings.reducemotion.off']) assert.isTrue(typeof j[k] === 'string' && j[k].length > 0, `${lang} 缺 ${k}`);
        }
        const layout = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/ui-spec/layouts/battle-settings-main.json'), 'utf8'));
        const body = layout.root.children[0].children[1];
        const btn = body.children.find((c: any) => c.name === 'BtnReduceMotion');
        assert.isTrue(!!btn && btn.height >= 48, '面板有減少動態按鈕且觸控高度 ≥48');
    });

    suite.test('設定面板：812×375 與 1920×1080 按鈕實高 ≥48 CSS px、面板實際總高 ≤ 螢幕高 92%', () => {
        for (const [w, h] of [[812, 375], [1920, 1080], [667, 375], [1280, 720], [568, 320]]) {
            const s = Math.min(w / 1920, h / 1080);
            const k = Math.min(2, Math.max(1, 0.6 / s)); // 與 BattleSettingsComposite 的 readablePanelScale(0.6) 一致
            const lay = computeSettingsPanelLayout({ realPerDesign: s, k, screenRealHeight: h, buttonCount: 7 });
            assert.isTrue(lay.buttonHeight * k * s >= SETTINGS_BUTTON_MIN_CSS_PX - 1e-9, `${w}x${h} 按鈕實高 ${lay.buttonHeight * k * s}`);
            assert.isTrue(lay.cardHeight * k * s <= h * SETTINGS_PANEL_MAX_HEIGHT_RATIO + 1e-9, `${w}x${h} 面板實高 ${lay.cardHeight * k * s}`);
            assert.isTrue(lay.cardWidth * k * s <= w, `${w}x${h} 面板寬度在螢幕內`);
        }
    });

    suite.test('設定面板：1920×1080 維持設計高 52 單欄；812×375 七鍵改兩欄', () => {
        const big = computeSettingsPanelLayout({ realPerDesign: 1, k: 1, screenRealHeight: 1080, buttonCount: 7 });
        assert.equals(52, big.buttonHeight);
        assert.equals(1, big.columns);
        const s = 375 / 1080;
        const small = computeSettingsPanelLayout({ realPerDesign: s, k: 0.6 / s, screenRealHeight: 375, buttonCount: 7 });
        assert.equals(2, small.columns);
        assert.equals(52, computeSettingsPanelLayout({ realPerDesign: 0, k: 0, buttonCount: 7 }).buttonHeight);
    });

    suite.test('戰鬥控制偏好（跨場保存）：沒存檔、格式錯誤或倍率不合法時預設 x1、自動關', () => {
        assert.equals(1, parseBattleControlPrefs(null).speed);
        assert.equals(false, parseBattleControlPrefs(null).autoPlay);
        assert.equals(1, parseBattleControlPrefs('not json').speed);
        assert.equals(1, parseBattleControlPrefs('{"speed":3,"autoPlay":"yes"}').speed);
        assert.equals(false, parseBattleControlPrefs('{"speed":3,"autoPlay":"yes"}').autoPlay);
        assert.equals(2, parseBattleControlPrefs('{"speed":2,"autoPlay":true}').speed);
        assert.equals(true, parseBattleControlPrefs('{"speed":2,"autoPlay":true}').autoPlay);
    });

    suite.test('戰鬥控制偏好：只改倍率時保留自動代打與其他欄位', () => {
        const raw = withBattleControlPrefs(null, { autoPlay: true });
        const next = withBattleControlPrefs(raw, { speed: 2 });
        assert.equals(2, parseBattleControlPrefs(next).speed);
        assert.equals(true, parseBattleControlPrefs(next).autoPlay);
        const kept = JSON.parse(withBattleControlPrefs('{"future":7}', { speed: 2 }));
        assert.equals(7, kept.future);
    });

    suite.test('戰鬥控制偏好：存入與讀回走同一把 key，無 localStorage 時不拋錯', () => {
        const g = globalThis as any;
        const prev = g.localStorage;
        const store = new Map<string, string>();
        g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
        try {
            assert.equals(1, loadBattleControlPrefs().speed);
            assert.equals(false, loadBattleControlPrefs().autoPlay);
            assert.isTrue(saveBattleControlPrefs({ speed: 2 }));
            assert.isTrue(saveBattleControlPrefs({ autoPlay: true }));
            assert.isTrue(store.has(BATTLE_CONTROL_PREFS_KEY));
            assert.equals(2, loadBattleControlPrefs().speed);
            assert.equals(true, loadBattleControlPrefs().autoPlay);
            assert.isTrue(saveBattleControlPrefs({ autoPlay: false }));
            assert.equals(2, loadBattleControlPrefs().speed);
            assert.equals(false, loadBattleControlPrefs().autoPlay);
        } finally {
            g.localStorage = prev;
        }
        g.localStorage = undefined;
        try {
            assert.equals(1, loadBattleControlPrefs().speed);
            assert.equals(false, loadBattleControlPrefs().autoPlay);
            assert.isFalse(saveBattleControlPrefs({ speed: 2 }));
        } finally {
            g.localStorage = prev;
        }
    });

    return suite;
}
