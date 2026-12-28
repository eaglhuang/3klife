# 官職／將階改漢代武官名：對照表（待核准）

底 cloud/v66-r25。只交對照表與四語用字，沒改遊戲程式與數值。

實際是兩條梯子，共 11 階（不是 10）：主公官職 5 階（郡守、州牧在這條），武將將階 6 階。兩條用字不重複；「太守」保留給各城的官。

## 主公官職（`ui.officer.tier_N.title`）

| 階 | 舊名 | 新名 | 史實依據 |
|---|---|---|---|
| 1 | 鄉里義士 | 屯長 | 漢軍編制部、曲、屯，屯置屯長 |
| 2 | 縣府佐官 | 別部司馬 | 領別營兵的司馬，孫堅、劉備都任過 |
| 3 | 郡守 | 中郎將 | 秩比二千石的領兵官，盧植以北中郎將討黃巾 |
| 4 | 州牧 | 前將軍 | 前後左右將軍位次上卿，董卓、關羽任過 |
| 5 | 霸府重臣 | 大將軍 | 漢代武官之首，何進任此職 |

## 武將將階（`ui.rank.title.N`）

| 階 | 舊名 | 新名 | 史實依據 |
|---|---|---|---|
| 0 | 牙門草莽 | 隊率 | 屯下分隊，一隊之長 |
| 1 | 裨將校尉 | 裨將軍 | 漢末常見的副將號（原名是兩個職稱黏在一起） |
| 2 | 偏將軍 | 偏將軍（不變） | 關羽曾受拜偏將軍 |
| 3 | 雜號將軍 | 討虜將軍 | 雜號將軍的實例，孫權受拜此號（原名是類別不是官名） |
| 4 | 四征四鎮將軍 | 鎮軍將軍 | 漢末魏晉的重號將軍（原名是一組職稱的統稱） |
| 5 | 上將軍 | 上將軍（不變） | 古稱，漢代非常設；保留當最高階 |

史實依據是我憑既有知識寫的，沒有逐條翻書核對，建議企劃過一眼。

## 核准後要改的地方
`data/officer-tiers.json` 的 `title`、`OfficerDisplay.ts` 的 `OFFICER_TIER_TITLES`、`GeneralRankProgress.ts` 的 `GENERAL_RANK_TITLES`、四語系檔這 11 個鍵（舊名備援字與相關測試要一起改）。
劇情／台詞裡提到「州牧」的句子（如劉焉）是史實人物的官職，不動。

## 四語用字（鍵名不變）
沒有交 `i18n-requests` 申請檔：這些鍵已經在語系檔裡，檢查工具不允許重複申請。核准後直接改四個語系檔的值。

| 鍵 | 繁中 | 簡中 | 英 | 日 |
|---|---|---|---|---|
| `ui.officer.tier_1.title` | 屯長 | 屯长 | Platoon Chief | 屯長 |
| `ui.officer.tier_2.title` | 別部司馬 | 别部司马 | Detached Major | 別部司馬 |
| `ui.officer.tier_3.title` | 中郎將 | 中郎将 | Gentleman-General | 中郎将 |
| `ui.officer.tier_4.title` | 前將軍 | 前将军 | General of the Van | 前将軍 |
| `ui.officer.tier_5.title` | 大將軍 | 大将军 | General-in-Chief | 大将軍 |
| `ui.rank.title.0` | 隊率 | 队率 | Squad Leader | 隊率 |
| `ui.rank.title.1` | 裨將軍 | 裨将军 | Lieutenant General | 裨将軍 |
| `ui.rank.title.3` | 討虜將軍 | 讨虏将军 | General Who Attacks Rebels | 討虜将軍 |
| `ui.rank.title.4` | 鎮軍將軍 | 镇军将军 | General Who Guards the Army | 鎮軍将軍 |
