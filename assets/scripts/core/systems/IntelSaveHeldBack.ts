/**
 * 打聽情報與假消息的兩個選填存檔欄位只留本機、不上傳（2026-12-28 裁定：伺服器不動）。
 * 拿掉的條件：同步伺服器白名單收了這兩欄；拿掉的方法：清空陣列。
 */
export const INTEL_SAVE_HELD_BACK_ROOTS: readonly string[] = Object.freeze(['intelBought', 'falseIntel']);
