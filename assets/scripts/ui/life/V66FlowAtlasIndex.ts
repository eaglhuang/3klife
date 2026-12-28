/**
 * V66FlowAtlasIndex.ts — v66 小件圖集的索引與常數（無 cc 相依，供測試）。
 *
 * 資料來源：assets/resources/ui-atlas/v66-flow/v66_flow_atlas.json（由 tools_node/gen-v66-small-pieces.js 產生）。
 * 內容：先生補位、情報與糧倉、存檔同步、結拜 四組小件（29 件），2 倍尺寸；九宮格件帶 insets（2 倍 px）。
 * 取圖：v66FlowFrameOf(name) 命中回傳圖集檔名與子矩形；查無回傳 null，呼叫端退回散圖（經 ResourceManager）。
 * 常駐規則：不在此釋放；頁面離開由呼叫端依 tag 處理。
 */
import flowAtlasJson from '../../../resources/ui-atlas/v66-flow/v66_flow_atlas.json';

export const V66_FLOW_ATLAS_TAG = 'ui-atlas:v66-flow';
export const V66_FLOW_ATLAS_DIR = 'ui-atlas/v66-flow';

export interface V66FlowFrame {
    readonly sheet: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly insets?: readonly number[];
}

const FRAMES: Readonly<Record<string, V66FlowFrame>> = flowAtlasJson.frames;

/** 小件名稱 → 子矩形；查無回傳 null。 */
export function v66FlowFrameOf(name: string): V66FlowFrame | null {
    return Object.prototype.hasOwnProperty.call(FRAMES, name) ? FRAMES[name] : null;
}

/** 圖集檔的資源路徑（不含副檔名），供 ResourceManager 載入。 */
export function v66FlowSheetPath(frame: V66FlowFrame): string {
    return `${V66_FLOW_ATLAS_DIR}/${frame.sheet.replace(/\.png$/i, '')}`;
}
