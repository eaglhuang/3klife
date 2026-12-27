/**
 * FateLoreVisibility — 命紋、命鏡、命格、命相（含英靈命相）的顯示總開關（使用者 12/26 定案：改成長線彩蛋，暫不揭露）。
 * 只藏不刪：程式、資料、存檔欄位都照舊；要揭露時把 visible 改成 true。
 */
export const FATE_LORE_FLAGS = { visible: false };

const HIDDEN_FATE_TERMS = /命紋|命鏡|命格|命相/;

/** 開關關著、而且這段字提到命紋類詞：不可上畫面 */
export function fateLoreBlocked(text: string | null | undefined): boolean {
    return !FATE_LORE_FLAGS.visible && !!text && HIDDEN_FATE_TERMS.test(text);
}

/** 台詞／提示池用：拿掉不可上畫面的句子 */
export function visibleFateLines<T extends string>(lines: readonly T[]): T[] {
    return lines.filter((line) => !fateLoreBlocked(line));
}

/** 只有一句、抽不掉時改口：命格／命相改說資質，「命鏡」「命紋」字樣拿掉 */
export function rewordFateLore(text: string): string {
    if (!fateLoreBlocked(text)) return text;
    return text.replace(/命格|命相/g, '資質').replace(/命紋|命鏡(：)?/g, '');
}
