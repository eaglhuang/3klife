// @spec-source → 設定新畫面（PROG-2-12418）
/**
 * SettingsText — 設定四頁的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12418.json 與這張表同值（測試會比對）。
 * 不是 ui.settings. 開頭的是沿用的既有文字；重新開始與還原的訊息仍在 core/services/SaveRestartText。
 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const SETTINGS_TEXT = Object.freeze({
    'ui.settings': '設定',
    'ui.cancel': '取消',
    'life.panel.backToLobby': '回大廳',
    'save.io.title': '存檔備份',
    'save.io.export': '匯出存檔',
    'save.io.import': '匯入存檔',
    'save.io.close': '關閉',
    'save.io.error': '操作失敗，請稍後再試。',
    'save.restart.btn': '重新開始',
    'save.restore.btn': '還原上一局',
    'ui.theme.name.spring': '春季',
    'ui.theme.name.summer': '夏季',
    'ui.theme.name.autumn': '秋季',
    'ui.theme.name.winter': '冬季',
    'dev.tool.settings.version': '版本',
    'dev.tool.settings.enabled': '測試工具已開啟',
    'dev.tool.settings.taps_left': '再點 {0} 次開啟測試工具',
    'ui.settings.sub': '改了就會記住',
    'ui.settings.back': '回設定',
    'ui.settings.backTitle': '回標題',
    'ui.settings.on': '開',
    'ui.settings.off': '關',
    'ui.settings.group.av': '聲音和畫面',
    'ui.settings.group.battle': '打仗的時候',
    'ui.settings.group.save': '存檔',
    'ui.settings.bgm': '音樂',
    'ui.settings.sfx': '音效',
    'ui.settings.reduceMotion': '減少動態',
    'ui.settings.reduceMotion.sub': '怕晃就打開',
    'ui.settings.hitStop': '打中時頓一下',
    'ui.settings.hitStop.sub': '打起來更有力',
    'ui.settings.autoPause': '遇到大事先暫停',
    'ui.settings.autoPause.sub': '等你決定再繼續',
    'ui.settings.backup.sub': '匯出一份自己留著',
    'ui.settings.restart.sub': '先備份，再開新的一局',
    'ui.settings.brief': '{0}　武將{1}位',
    'ui.settings.season': '第{0}年{1}',
    'ui.settings.generals': '武將 {0} 位',
    'ui.settings.backup.body': '目前是單機模式，存檔只留在這台裝置上。瀏覽器清除資料會讓存檔消失，建議定期匯出一份自己留著。',
    'ui.settings.export.sub': '存成一個檔案',
    'ui.settings.import.where': '要讀回匯出的檔案，請到標題畫面。',
    'ui.settings.restore.now': '現在這局',
    'ui.settings.restore.next': '換回這局',
    'ui.settings.restore.toBackup': '會改成備份',
    'ui.settings.restore.savedAt': '{0} 備份',
    'ui.settings.restore.none': '還沒有進度',
    'ui.settings.restore.swap': '兩局對調，都不會消失。',
    'ui.settings.restore.load': '會直接讀回備份的那局。',
});

export type SettingsTextKey = keyof typeof SETTINGS_TEXT;
export type SettingsT = UxT<SettingsTextKey>;

export function settingsText(lookup?: UxLookup): SettingsT {
    return uxText(SETTINGS_TEXT, lookup);
}
