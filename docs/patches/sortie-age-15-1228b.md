# 出戰年齡 15（1228-b）

提交 6a8d1b8c15（worktree wt-r2，detached）。疊在 0e9934d29c（夜襲軍糧 40 那支，rebase 到 a1901618ea 後的新號；原 0b4d2abc94）上。
前六支改造提交上游已併（727735a2cc 起），rebase 用 `--onto origin/cloud/stack-1228-b 3066fab6d7` 略過。patch 只含本支。

## 改了什麼
- `BattleRoster.SORTIE_MIN_AGE = 15`，只在 `isUnderSortieAge` 判斷；新原因 `underage`（「未滿 15 歲」／「滿 15 歲才能出戰」）。
- `awaitsAcademy` 拿掉裡面的年齡比較，只看學府旗標與結業。
- 免年齡：劇情場特許（六少年守城、冬夜襲）、大廳任務（不是出戰）、舊存檔已出戰過（有 `lastDeployedSeason` 或勝敗平場次 > 0）。年齡不明不擋。
- 主將接任人選排除 `underage`；第一年新流程擋戰提示多一句年齡原因。
- 不加存檔欄位、不改 SAVE_VERSION／RuleVersion.ts；`rule-ver-fingerprint.js` 一致，沒有新增需升版的檔。

## 原有規則散在哪（行號為改動前）
| 位置 | 規則 |
|--|--|
|core/systems/BattleRoster.ts:147-153|needs-academy 旗標：15（academy-enroll-rules）＋學府結業|
|core/systems/BattleRoster.ts:157-160|子嗣未培育畢業不能出戰|
|data/academy-enroll-rules.json、nurture/AcademyEnrollRules.ts:18|入學／培育 15|
|core/services/NurtureService.ts:314、317|培育：少年 < enrollAge(15)、子嗣 < 15 擋|
|data/starter-youth-config.json、StarterYouthService.ts:58|少年 15 歲|
|data/starter-seedling-config.json、StarterSeedlingService.ts:52|少主 7 歲，帶 mystery-phase|
|core/systems/SpiritMcqRules.ts:13|政務指派 15（非出戰）|
|core/systems/BreedingSystem.ts:73／JobChange.ts:11／GeneralAging.ts:21|生育 20、轉職 20、退役 60（非出戰）|
|shared/rules/AgeGate.ts:5|婚戀與酒 18（非出戰）|
|shared/LifeSchedule.ts:22|ADULT_AGE=16，註解寫「未滿不喝酒、不出征、不打工」（作息用，非出戰閘）|
|core/systems/EnrollmentRites.ts:14、21|16 歲加冠（培育第 24 回合）、「少主十二開蒙」|
|FunStageLines.ts:23、SpeakerVoice.ts:21、LifeDuo100.ts:20|16（台詞與玩耍，非出戰）|

## 影響名單（真資料）
- generals.json 274 人全部 25 歲以上：沒有人改變。
- 開局三候選與六少年（15 歲）：沒有改變；六少年劇情場照樣能出戰。
- 開局少主（7 歲）：本來就不能出戰（未畢業），現在先顯示年齡原因。
- 親生子嗣（0 歲起）：本來就要培育畢業（培育已限 15），只多年齡原因。
- 配偶、尋訪女將（18／20 歲以上）：沒有改變。
- **由能變不能**：舊存檔裡未滿 15、沒有 needs-academy 旗標、已有培育評級、且從沒出戰過的子嗣。也因此暫時不能在大廳任務的武將選單裡選到（該選單沿用出戰清單）。
- **由不能變能**：沒有人。

## 限制
戰績只記主帥（`recordBattle([主將])`），只當過軍師／後勤官的舊檔未滿 15 孩子認不出「出戰過」，會被擋。要認得就得改戰後結算，本支未改。

## 學府結業那半
新角色（needs-academy）本來就有閘，沿用。抽卡武將、舊少年、舊畢業生沒有旗標；若一律要求結業，274 名模板武將全部不能出戰，所以沒硬加。

## 培育
現行培育下限就是 15（未滿 15 擋、滿 15 可），與「未滿 15 不能培育」一致，未改。若定案的「15 歲以下」是含 15，就衝突（15 可入學），請裁。

## 只指出的衝突
- 「16 領兵」：程式沒有這條；本支是 15＋結業，實際幾歲上陣看學府耗時。LifeSchedule 的 16 註解寫「不出征」，與 15 不一致。
- 「少主 12 開蒙」：EnrollmentRites 典禮句與血統里程碑規格寫 12 歲開蒙／入學，但培育與學府下限 15。

## 測試
- DeployAgeRule 加 14／15／16、例外、已出戰、真資料、原因文案；「5 歲舊畢業子嗣可出戰」改為要有出戰紀錄。
- BattleRoster.test 的畢業生樣本由 14 歲改 15 歲（原樣本在新定案下不能出戰）。
- tsc（tsconfig.test.json）0 錯。

套用順序：接在 first-year-goals2-1228b 之後（底 a1901618ea）。
