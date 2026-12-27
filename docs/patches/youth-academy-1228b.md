# 六少年進學府（PROG-youth-academy-1228b，定案版：第二年春天開放）

底：origin/cloud/stack-1228-b c4fdc4985a。單一 commit，可單獨套用（不含任何未推的提交）。未 push。

## 行為（只在改造存檔；不加存檔欄位）
- 第一年：培育院的學府段落寫「明年春天開放」；點了出導引卡「學府明年春天開放」；底欄「培育」不直接跳學府；六少年不列入可選名單。
- 第二年起：大廳入口放行六少年。第二年春天「交情最深」（FriendshipService 友好度，本來就存檔；同分照六少年順序）的少年出導引卡來找，入學名單排最前。
- 學府結業：走 StarterYouthService.promoteYouthToAdult 轉成年版（年齡、數值照它的規則；學府練到較高的適性與血量保留）。
- 一般流程、舊存檔照舊只收子嗣。
- 劇情與按鈕文字留位：i18n-requests/PROG-youth-academy-1228b.json。
- 沒動學府四類檔、AcademyMobileArt、_settleYear1Goals、LifeStreetEntry、Year1GoalsController。

## 入學令
走真的 advanceSeason 四次到第二年春天：手上 3 枚（每季 1、上限 3）。發放數量沒改。

## 驗證
tests/FirstYearYouthAcademy.test.ts（真 LobbyScene 方法、控制器、GameSession、LocalApi，含 36 回合真結業）。
突變（不看第一年、不排序、不轉正）各自會紅。相關 13 個 Suite 綠、tsc 0 錯。全套沒跑。

## 沒涵蓋／限制
- 畫面節點是替身：直式入學頁、修業頁、結業頁、導引卡、培育院牌子沒實際畫。
- 來訪卡不記存檔：第二年春天入學前，大廳重建或換季會再出現；過了春天就不再出現。
- 友好度大家都是 0 時來的是名單第一位（趙雲）。
- 開場提示仍寫「現在就能入學府」，改造存檔下不成立。另一支未推的 a375d98db7 正在改這一行，本支沒碰。
- 同一支的 lobbyAcademyDoorOpen 不在這個底上；合併後套 wk/youth-academy-nextstep-followup.patch（改用共用的 sessionAcademyCandidateAges），沒在合併後重跑。
- 修好之前已結業的少年不回補轉正。
- 第一年打完黃巾後，六少年在第二年前無法靠學府取得一般出戰資格（定案的結果）。
