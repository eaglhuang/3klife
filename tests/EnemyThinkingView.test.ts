/**
 * EnemyThinkingView — 敵方回合「敵軍行動中…」提示（doc_ui_0001 §4.5，PROG-2-1891）
 *
 * 覆蓋：句尾點數循環、無效時間輸入保護、呼吸透明度範圍合理。
 *
 * Unity 對照：像測 Loading 指示器的 ViewModel，不需要場景或 UI。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ENEMY_THINKING_BREATH, ENEMY_THINKING_DOT_STEP_SEC, enemyThinkingLine, enemyThinkingSpeedNote, enemyThinkingText,
} from '../assets/scripts/core/systems/EnemyThinkingView';

export function createEnemyThinkingViewSuite(): TestSuite {
    const suite = new TestSuite('EnemyThinkingView (敵軍行動中提示 doc_ui_0001 §4.5)');

    suite.test('句尾點數一、二、三點循環', () => {
        assert.equals('敵軍行動中.', enemyThinkingText(0));
        assert.equals('敵軍行動中..', enemyThinkingText(ENEMY_THINKING_DOT_STEP_SEC));
        assert.equals('敵軍行動中...', enemyThinkingText(ENEMY_THINKING_DOT_STEP_SEC * 2));
        assert.equals('敵軍行動中.', enemyThinkingText(ENEMY_THINKING_DOT_STEP_SEC * 3));
    });

    suite.test('負數或 NaN 視為剛開始', () => {
        assert.equals('敵軍行動中.', enemyThinkingText(-5));
        assert.equals('敵軍行動中.', enemyThinkingText(NaN));
    });

    suite.test('呼吸透明度範圍在 0~255 且最低值仍看得見', () => {
        assert.equals(true, ENEMY_THINKING_BREATH.minOpacity >= 100);
        assert.equals(true, ENEMY_THINKING_BREATH.maxOpacity <= 255);
        assert.equals(true, ENEMY_THINKING_BREATH.minOpacity < ENEMY_THINKING_BREATH.maxOpacity);
    });

    suite.test('倍率大於 1 才標示加速，取一位小數', () => {
        assert.equals(' · 加速 ×1.5', enemyThinkingSpeedNote(1.5));
        assert.equals(' · 加速 ×2.0', enemyThinkingSpeedNote(2));
        assert.equals(' · 加速 ×1.3', enemyThinkingSpeedNote(1.25 + 0.04));
    });

    suite.test('倍率為 1、負數、NaN 不標示', () => {
        assert.equals('', enemyThinkingSpeedNote(1));
        assert.equals('', enemyThinkingSpeedNote(0.5));
        assert.equals('', enemyThinkingSpeedNote(NaN));
        assert.equals('', enemyThinkingSpeedNote(Infinity));
    });

    suite.test('完整提示列 = 點數循環 + 加速標示', () => {
        assert.equals('敵軍行動中. · 加速 ×1.5', enemyThinkingLine(0, 1.5));
        assert.equals('敵軍行動中... · 加速 ×1.5', enemyThinkingLine(ENEMY_THINKING_DOT_STEP_SEC * 2, 1.5));
        assert.equals(enemyThinkingText(1), enemyThinkingLine(1, 1));
    });

    return suite;
}
