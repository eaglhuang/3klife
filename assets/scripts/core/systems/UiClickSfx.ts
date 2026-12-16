// 全域按鈕點擊音效掛點：只掛一次在場景根節點上，所有 cc.Button 的點擊都會冒泡到這裡。
// 戰場場景不掛（戰場按鈕自有音效，避免重複）；音量與靜音由 AudioSystem.playSfx 統一處理。
import { Button, Director, Node, director } from 'cc';
import type { AudioSystem } from './AudioSystem';
import { createIntervalGate, UI_CLICK_MIN_INTERVAL_MS } from './UiSfxTable';

const BATTLE_SCENE_NAME = 'BattleScene';

let installed = false;
// 連點節流：80ms 內重複點擊只響一次，避免爆音。
const clickGate = createIntervalGate(UI_CLICK_MIN_INTERVAL_MS);

function isBattleScene(name: string | undefined): boolean {
    return name === BATTLE_SCENE_NAME;
}

/** 從觸點節點往上找第一個 Button；找到且可互動才算點擊。 */
function findInteractableButton(target: Node | null): boolean {
    let node: Node | null = target;
    while (node) {
        const button = node.getComponent(Button);
        if (button) return button.enabled && button.interactable;
        node = node.parent;
    }
    return false;
}

function attachToScene(audio: AudioSystem): void {
    const scene = director.getScene();
    if (!scene) return;
    if (isBattleScene(scene.name)) return;
    // 觸點實際落在的節點（冒泡到場景根時 target 仍是最深的那個節點）
    scene.on(Node.EventType.TOUCH_END, (event: { target?: unknown }) => {
        const target = (event.target as Node | null | undefined) ?? null;
        if (findInteractableButton(target) && clickGate(Date.now())) audio.playUiSfx('ui.click');
    }, null);
}

/** 安裝全域點擊音效；可重複呼叫，只會註冊一次場景監聽。 */
export function installUiClickSfx(audio: AudioSystem): void {
    if (installed) return;
    installed = true;
    if (typeof director?.on === 'function') {
        director.on(Director.EVENT_AFTER_SCENE_LAUNCH, () => attachToScene(audio));
    }
    attachToScene(audio);
}
