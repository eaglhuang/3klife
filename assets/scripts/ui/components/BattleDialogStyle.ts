// @spec-source → 戰場右側 UI 重設計規格 §3.1 統一按鈕語彙；PROG-2-10290（戰場面板統一深金風）
/**
 * BattleDialogStyle — 戰場彈出面板（設定、奧義選擇、兵種資訊）共用的按鈕換裝
 *
 * 版型檔裡的按鈕原本各自貼不同的貼圖（米白、紅色圓叉），和戰場上其他按鈕不同風格。
 * 這裡把按鈕節點換成 BattleButtonStyle（Graphics 繪製，不佔圖集記憶體），顏色全走 BattleButtonTheme。
 * 只負責「換外觀」，點擊事件與文字內容維持原本的節點，所以既有接線不用改。
 *
 * Unity 對照：把 Button 的 Image 換成共用的 ThemedButton，OnClick 不變。
 */
import { Button, Label, Node, Sprite, UITransform } from 'cc';
import { BattleButtonStyle, type BattleButtonOptions } from './BattleButtonStyle';

export interface DialogButtonOptions {
    variant: BattleButtonOptions['variant'];
    material?: BattleButtonOptions['material'];
    fontSize?: number;
    bold?: boolean;
    /** i18n key；給了就讓語系切換時自動重寫文字（不給則保留節點原有文字） */
    captionKey?: string;
    /** 節點下找不到文字時，自建一個符號字（例如關閉鈕的 ✕）；符號不是語言文字，不走 i18n */
    glyph?: string;
}

/** 找按鈕下的第一個 Label（不含 BattleButtonStyle 自己建的 BtnBody 內的節點之外的重複）。 */
function findLabel(node: Node): Label | null {
    const direct = node.getComponent(Label);
    if (direct) return direct;
    for (const child of node.children) {
        if (child.name === 'BtnBody') continue;
        const label = child.getComponent(Label);
        if (label) return label;
    }
    return null;
}

/**
 * 把按鈕節點換成戰場統一外觀。節點沒有尺寸（單元測試的假節點）時什麼都不做，回傳 null。
 * 重複呼叫安全：BattleButtonStyle.attach 只會更新選項。
 */
export function styleBattleDialogButton(node: Node | null | undefined, opts: DialogButtonOptions): BattleButtonStyle | null {
    if (!node || !node.getComponent(UITransform)) return null;
    // 原本貼的底圖關掉；Button 只保留點擊，不再用貼圖切換狀態（狀態由 BattleButtonStyle 的觸控事件畫）
    const sprite = node.getComponent(Sprite);
    if (sprite) sprite.enabled = false;
    const button = node.getComponent(Button);
    if (button) button.transition = Button.Transition.NONE;
    let label = findLabel(node);
    if (!label && opts.glyph) {
        const glyphNode = new Node('Glyph');
        glyphNode.layer = node.layer;
        glyphNode.parent = node;
        glyphNode.addComponent(UITransform);
        label = glyphNode.addComponent(Label);
        label.string = opts.glyph;
    }
    return BattleButtonStyle.attach(node, {
        variant: opts.variant,
        material: opts.material,
        label,
        fontSize: opts.fontSize ?? 20,
        bold: opts.bold ?? true,
        captionKey: opts.captionKey,
        insetX: 2,
        insetY: 2,
    });
}
