/**
 * BattleButtonFeedback.test.ts — 戰場按鈕點擊音與按壓回饋、戰敗音（PROG-2-11206）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { buttonPressPlan } from '../assets/scripts/battle/views/BattleButtonFeedback';
import { BATTLE_AUDIO_CUE, BATTLE_AUDIO_CLIP_MAP } from '../assets/scripts/battle/shared/BattleAudio';

const base = { width: 200, height: 80, interactable: true, reduceMotion: false, hasOwnPressVisual: false };
const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

export function createBattleButtonFeedbackSuite(): TestSuite {
    const suite = new TestSuite('BattleButtonFeedback (戰場按鈕回饋)');

    suite.test('一般按鈕：出聲也縮放', () => {
        const plan = buttonPressPlan(base);
        assert.isTrue(plan.sound && plan.scale);
    });

    suite.test('減少動態或自帶按壓外觀：只出聲不縮放', () => {
        for (const over of [{ reduceMotion: true }, { hasOwnPressVisual: true }]) {
            const plan = buttonPressPlan({ ...base, ...over });
            assert.isTrue(plan.sound && !plan.scale, JSON.stringify(over));
        }
    });

    suite.test('停用中的按鈕與全螢幕遮罩：不出聲不縮放', () => {
        for (const over of [{ interactable: false }, { width: 1920, height: 1080 }]) {
            const plan = buttonPressPlan({ ...base, ...over });
            assert.isTrue(!plan.sound && !plan.scale, JSON.stringify(over));
        }
    });

    suite.test('戰敗音不和單位倒下同檔，且不受每秒上限擋掉', () => {
        const defeat = BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.battleDefeat];
        assert.isTrue(defeat !== BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitDie]);
        const exempt = JSON.parse(read('assets/resources/data/battle-audio.json')).sfxThrottle.exemptClips as string[];
        assert.isTrue(exempt.includes(defeat));
        assert.isTrue(exempt.includes(BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.uiClick]));
    });

    suite.test('BattleScene 唯一掛載處：進場安裝、離場移除', () => {
        const src = read('assets/scripts/battle/views/BattleScene.ts');
        assert.isTrue(src.includes('installBattleButtonFeedback(this.getCanvasNode())'));
        assert.isTrue(src.includes('uninstallBattleButtonFeedback();'));
    });

    return suite;
}
