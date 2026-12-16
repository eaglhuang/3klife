// 全域按鈕點擊音效掛點：包住 Button 元件原本的觸控結束處理（Button.prototype，只包一次）。
// 不在場景或任何節點上註冊觸控監聽（場景節點沒有 UITransform，引擎排序觸控時會爆 cameraPriority）。
// 戰場場景不播（戰場按鈕自有音效，避免重複）；音量與靜音由 AudioSystem.playSfx 統一處理。
import { Button, director } from 'cc';
import type { AudioSystem } from './AudioSystem';
import { createIntervalGate, UI_CLICK_MIN_INTERVAL_MS, wrapMethodOnce } from './UiSfxTable';

const BATTLE_SCENE_NAME = 'BattleScene';
const BUTTON_TOUCH_END_METHOD = '_onTouchEnded';

let activeAudio: AudioSystem | null = null;

function inBattleScene(): boolean {
    return (director?.getScene?.()?.name ?? '') === BATTLE_SCENE_NAME;
}

/** 呼叫原本的觸控結束處理前判斷：真的會觸發點擊（按下中、可互動、啟用中）且不在戰場。 */
function shouldPlayClick(self: unknown): boolean {
    const button = self as { _pressed?: boolean; interactable?: boolean; enabledInHierarchy?: boolean };
    return button._pressed === true
        && button.interactable === true
        && button.enabledInHierarchy === true
        && !inBattleScene();
}

/**
 * 安裝全域點擊音效；可重複呼叫，包裝只會發生一次（之後只更新音效來源）。
 * target 預設為 Button.prototype，測試可注入假原型。
 */
export function installUiClickSfx(
    audio: AudioSystem,
    target: Record<string, unknown> = Button.prototype as unknown as Record<string, unknown>,
    now: () => number = Date.now,
): void {
    activeAudio = audio;
    // 連點節流：80ms 內重複點擊只響一次，避免爆音。
    const clickGate = createIntervalGate(UI_CLICK_MIN_INTERVAL_MS);
    wrapMethodOnce(target, BUTTON_TOUCH_END_METHOD, shouldPlayClick, () => {
        if (!clickGate(now())) return;
        activeAudio?.playUiSfx('ui.click');
    });
}
