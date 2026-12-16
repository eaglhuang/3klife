// @spec-source → 直式大廳 B 版 ☰ 面板的分組資料（純資料，不碰 cc，測試用）
export type LobbyPortraitMenuItemId =
    | 'domestic' | 'recruitHall' | 'sandtable' | 'governorHall'
    | 'honorWall' | 'rankingBoard' | 'clan' | 'dailyReport'
    | 'settings' | 'backup';

export interface LobbyPortraitMenuGroup {
    readonly titleKey: string;
    readonly titleZh: string;
    readonly items: readonly { readonly id: LobbyPortraitMenuItemId; readonly key: string; readonly zh: string }[];
}

/** ☰ 面板的分組與順序（純資料，測試用） */
export const LOBBY_PORTRAIT_MENU_GROUPS: readonly LobbyPortraitMenuGroup[] = [
    {
        titleKey: 'ui.portrait.menu.group.domestic', titleZh: '內政',
        items: [
            { id: 'domestic', key: 'ui.portrait.menu.item.domestic', zh: '內政' },
            { id: 'recruitHall', key: 'ui.portrait.menu.item.recruitHall', zh: '招賢館' },
            { id: 'sandtable', key: 'ui.portrait.menu.item.sandtable', zh: '天下沙盤' },
            { id: 'governorHall', key: 'ui.portrait.menu.item.governorHall', zh: '太守府' },
        ],
    },
    {
        titleKey: 'ui.portrait.menu.group.records', titleZh: '紀錄',
        items: [
            { id: 'honorWall', key: 'ui.portrait.menu.item.honorWall', zh: '榮譽牆' },
            { id: 'rankingBoard', key: 'ui.portrait.menu.item.rankingBoard', zh: '風雲榜' },
            { id: 'clan', key: 'ui.portrait.menu.item.clan', zh: '世家總覽' },
            { id: 'dailyReport', key: 'ui.portrait.menu.item.dailyReport', zh: '日報' },
        ],
    },
    {
        titleKey: 'ui.portrait.menu.group.system', titleZh: '設定與存檔',
        items: [
            { id: 'settings', key: 'ui.portrait.menu.item.settings', zh: '設定' },
            { id: 'backup', key: 'ui.portrait.menu.item.backup', zh: '存檔備份' },
        ],
    },
];

/** i18n 缺譯（回傳鍵名本身）時退回中文預設 */
export function portraitMenuText(t: (key: string) => string, key: string, zh: string): string {
    const v = t(key);
    return !v || v === key ? zh : v;
}

