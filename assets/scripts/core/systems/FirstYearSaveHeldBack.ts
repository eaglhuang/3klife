/**
 * 「新版第一年存檔」標記在同步伺服器認得它之前只留本機、不上傳。
 * 舊版白名單遇到 409 衝突不會拆欄，整批本機變更會被伺服器版本蓋掉。
 *
 * 拿掉的條件：正式同步伺服器已部署含 `firstYearRework`（boolean）的白名單
 * （server/schema/sync06-patch-whitelist.ts）。拿掉的方法：把陣列清空，
 * 或刪掉本檔與 ServiceLoader.wireCloudSave 裡的引用。
 */
export const FIRST_YEAR_SAVE_HELD_BACK_ROOTS: readonly string[] = Object.freeze(['firstYearRework']);
