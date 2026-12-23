// @spec-source → 教官卡圖鑑（PROG-2-12645）
/** AlbumText — 教官卡圖鑑的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12645.json 與這張表同值（測試會比對）。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const ALBUM_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'instructor.album.title': '教官圖鑑',
    'instructor.album.sub': '點卡片看詳情',
    'instructor.album.demo': '測試資料，不是你的存檔',
    'instructor.album.progress': '{0} / {1}',
    'instructor.album.shards': '碎片',
    'instructor.album.empty': '沒有符合的教官卡',
    'instructor.album.close': '關閉',
    'instructor.album.supportList': '支援卡',
    'instructor.album.help.title': '圖鑑說明',
    'instructor.album.help.1': '亮的是已經抽到的卡，暗的還沒有。',
    'instructor.album.help.2': '星星是目前的星等，重複抽到會升星。',
    'instructor.album.help.3': '碎片是所有卡共用的一個總數；目前還沒有存檔欄位，所以先顯示「—」。',
    'instructor.album.help.4': '紅顏池的卡不在教官池，持有紀錄還沒接進圖鑑。',
    'instructor.album.owned': '已擁有',
    'instructor.album.notOwned': '還沒有',
    'instructor.album.unknown': '持有紀錄還沒接進圖鑑',
    'instructor.album.acq.instructor': '在教官池抽卡取得',
    'instructor.album.acq.heroine': '在紅顏池取得，不在教官池',
    'instructor.album.acq.other': '取得方式還沒定',
} as const);

export type AlbumTextKey = keyof typeof ALBUM_TEXT;
export type AlbumT = UxT<AlbumTextKey>;

export function albumText(lookup?: UxLookup): AlbumT {
    return uxText(ALBUM_TEXT, lookup);
}
