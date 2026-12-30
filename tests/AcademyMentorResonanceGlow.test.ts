/**
 * AcademyMentorResonanceGlow — 師承共鳴光暈判定（PROG-2-10517，包6 T3）
 */
import { TestSuite, assert } from './TestRunner';
import { resolveMentorResonanceGlow, MENTOR_RESONANCE_GLOW_COLOR, MENTOR_RESONANCE_HINT_KEY } from '../assets/scripts/ui/core/AcademyMentorResonanceGlow';
import type { AcademyMentorTrainEffect } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function effect(overrides: Partial<AcademyMentorTrainEffect> = {}): AcademyMentorTrainEffect {
    return {
        generalId: 'g_test',
        name: '測試教官',
        position: 'int',
        bondGain: 12,
        bondAfter: 84,
        resonance: true,
        bonusPct: 165,
        ...overrides,
    } as AcademyMentorTrainEffect;
}

export function createAcademyMentorResonanceGlowSuite(): TestSuite {
    const suite = new TestSuite('AcademyMentorResonanceGlow (PROG-2-10517)');

    suite.test('無現身教官（null／undefined）時光暈隱藏', () => {
        assert.isFalse(resolveMentorResonanceGlow(null).visible, 'null 應隱藏');
        assert.isFalse(resolveMentorResonanceGlow(undefined).visible, 'undefined 應隱藏');
    });

    suite.test('未觸發共鳴（resonance 為假）時光暈隱藏，加成維持 100', () => {
        const view = resolveMentorResonanceGlow(effect({ resonance: false, bonusPct: 100 }));
        assert.isFalse(view.visible);
        assert.equals<string | null>(null, view.color);
        assert.equals<string | null>(null, view.hintKey);
        assert.equals(view.bonusPct, 100);
    });

    suite.test('共鳴觸發時回傳橙色光暈、提示鍵與加成', () => {
        const view = resolveMentorResonanceGlow(effect());
        assert.isTrue(view.visible);
        assert.equals(view.color, '#FF8C1A');
        assert.equals(view.color, MENTOR_RESONANCE_GLOW_COLOR);
        assert.equals(view.hintKey, 'ui.academy.friendship_ready');
        assert.equals(view.hintKey, MENTOR_RESONANCE_HINT_KEY);
        assert.equals(view.bonusPct, 165);
    });

    suite.test('指定訓練格與效果位置相符時顯示，不符時隱藏', () => {
        const hit = resolveMentorResonanceGlow(effect({ position: 'int' }), 'int');
        assert.isTrue(hit.visible, '同格應顯示');
        const miss = resolveMentorResonanceGlow(effect({ position: 'int' }), 'str');
        assert.isFalse(miss.visible, '不同格應隱藏');
    });

    suite.test('省略訓練格時不比對位置，共鳴即顯示', () => {
        assert.isTrue(resolveMentorResonanceGlow(effect({ position: 'pol' })).visible);
    });

    return suite;
}
