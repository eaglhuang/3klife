# 第一、二年畫面文字過長風險（v66 76cb31fa8b，只列不改）

量法：以翻譯申請裡各鍵的 `maxWidth`（中日字 1、英數 0.5、{0} 算 1）當框寬，拿實際出貨字串（主翻譯檔，沒有才用申請譯文）去量。**沒實機看畫面**；沒有 maxWidth 的舊鍵量不到。10176 鍵有預算，超寬 566 筆（zh 12／en 305／ja 249）。

超寬不一定被裁：任務畫面文字是縮字（SHRINK），劇情彈窗是換行加縮字；下面前 20 名挑的是窄標題、按鈕、標籤，裁切或縮到很小的機會最大。排序是人工依玩家遇到的機會與超出比例。

| # | 鍵 | 畫面 | 語 | 寬／預算 | 超出 | 現在 | 建議短句（寬） |
|---|---|---|---|---|---|---|---|
| 1 | `save.restore.done` | 標題設定：還原完成 | ja | 20／11 | 9 | 復元しました。まもなく再読み込みします… | 復元完了。再読込中…（10） |
| 2 | `life.find.name.zhangbaoenemy` | 找人清單的名字 | en | 12.5／4 | 8.5 | Zhang Bao (Yellow Turban) | Zh. Bao（3.5） |
| 3 | `save.restore.confirm.title` | 標題設定：確認還原 | ja | 14／8 | 6 | 前回のゲームを復元しますか？ | 元に戻しますか？（8） |
| 4 | `ui.portrait.rotate.title` | 直拿提示標題 | ja | 14／8 | 6 | スマホを横向きにしてください | 横向きにしてね（7） |
| 5 | `ui.portrait.menu.item.rankingBoard` | 直版選單 | ja | 7／4 | 3 | 風雲ランキング | 番付（2） |
| 6 | `ui.portrait.menu.item.backup` | 直版選單 | ja | 10／6 | 4 | セーブのバックアップ | バックアップ（6） |
| 7 | `save.restart.confirm.title` | 標題設定：重新開始 | ja | 12／8 | 4 | 最初からやり直しますか？ | 最初からやる？（7） |
| 8 | `ui.settings.restore.toBackup` | 設定：還原說明 | ja | 12／8 | 4 | バックアップに置き換わる | 控えに置換（5） |
| 9 | `tactic.name.tactic_tpl_zhao_yun_immortal` | 戰法清單 | en | 16.5／8 | 8.5 | Immortal White Horse Silver Spear | Silver Spear（6） |
| 10 | `ui.domestic.raise.no` | 內政：按鈕 | ja | 7／4 | 3 | もう少し考える | 再考する（4） |
| 11 | `ui.bresult.exp.up` | 戰鬥結算 | ja | 7／4 | 3 | レベルアップ！ | 昇級！（3） |
| 12 | `ui.yearEnd.lot.tube` | 歲末求籤 | ja | 4／2 | 2 | おみくじ | 籤（1） |
| 13 | `ui.gacha.brief.toDestiny` | 轉蛋：天命商店入口 | en | 14／11 | 3 | Tap to open the Destiny Shop | Open Destiny Shop（8.5） |
| 14 | `ui.gacha.brief.toSupport` | 轉蛋：教官卡兌換 | en | 14／11 | 3 | Tap to exchange mentor cards | Exchange mentor cards（10.5） |
| 15 | `ui.gacha.err.tickets` | 轉蛋：失敗提示 | en | 12.5／9 | 3.5 | Summon ticket draw failed | Ticket draw failed（9） |
| 16 | `ui.mission.ux.recon_first` | 任務：按鈕 | ja | 8／6 | 2 | まず探りを入れる | 先に偵察（4） |
| 17 | `ui.mission.ux.back_board` | 任務：按鈕 | ja | 8／6 | 2 | 任務ボードへ戻る | 任務一覧へ（5） |
| 18 | `ui.portrait.rotate.continue` | 直拿提示按鈕 | ja | 7／5 | 2 | それでも続ける | このまま（4） |
| 19 | `ui.academy.school_event.school_rnd_20.title` | 學府事件標題 | ja | 10／8 | 2 | 川へこっそり抜け出す | 川へ抜け出し（6） |
| 20 | `ui.daily.none` | 每日派遣：空狀態 | ja | 11／8 | 3 | 今日は新しい知らせなし | 本日は知らせなし（8） |

## 現在看不到、開開關前要先處理
- 第二年學府四封信（`year2-letters.json` enabled=false）：超寬 40 筆，最嚴重 `ui.year2_letter.winter.ami_a` en 42.5／14（約 3 倍），回信選項按鈕多為 2～3 倍。
- 第一年初見新句（`firstYearMeetLines`=false）：超寬 52 筆（en／ja 約 2 倍）；彈窗會換行，風險中低。

## 其他大宗（未逐筆列）
任務內容 `mission.def.*` 76 筆、街上名師台詞 `mentorline.*`／`mission.line.*` 119 筆：多為長句，會換行或縮字。
