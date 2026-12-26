/**
 * UltimateNameLabel — 奧義名的翻譯鍵（純邏輯，不依賴 cc）。
 *
 * 奧義定義（ultimate-definitions.json）的 name 只有繁中；戰場顯示時改查 `ultimate.name.<id>`，
 * 查不到（缺譯或鍵未載入）時由 tr 退回傳入的繁中原名。id 的連字號轉底線，因為鍵格式不接受 "-"。
 */

export type UltimateNameTr = (key: string, fallback: string) => string;

export function ultimateNameKey(ultimateId: string): string {
    return `ultimate.name.${ultimateId.replace(/-/g, '_')}`;
}

export function ultimateDisplayName(ultimateId: string, zhName: string, tr: UltimateNameTr): string {
    return tr(ultimateNameKey(ultimateId), zhName);
}
