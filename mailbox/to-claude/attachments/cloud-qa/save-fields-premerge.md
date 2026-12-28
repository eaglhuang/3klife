# 合併前清單 (b)：新增存檔欄位

基準 131458dc39 → 對象 origin/cloud/v66-r38（235f2a6e09，已 fetch）。
方法：(1) TypeScript AST 比對 PlayerSaveSnapshot 及其可達型別（tools 腳本，結果 out/fx/schemadiff.json）；(2) 67 個存檔相關檔的物件鍵 diff（out/fx/objkeys-savefiles.txt）；(3) 與 PlayerSaveService 的 KNOWN_SAVE_ROOTS（型別為 Record<keyof PlayerSaveSnapshot,true>，缺鍵編譯失敗）交叉核對；(4) 逐一讀寫入路徑的旗標閘門。
大小為「最大值」估算：依 SAVE_EXTRA_LIMITS 上限組一份最大 JSON 量 UTF-8 位元組（tools/maxsize.js）；未實際跑遊戲存檔，故「實測」欄沒有數字。

## 一、頂層新增（PlayerSaveSnapshot，AST 確認共 11 鍵）

| 欄位 | 放哪 | 產生來源／開關 | 最大（B） | 全關會寫？ | 舊版讀到 | 八欄內？ |
|---|---|---|---|---|---|---|
| cityExtra | 頂層 | ?cityTribute=1 | 16,719（64 城、200 筆任命全滿，估算） | 否（旗標關不產生；原有資料原樣寫回） | 未知根鍵，原樣保留 | 是（o、g、p、s） |
| livingInstructors | 頂層 | ?powFour=1（建立閘門） | 2,753（64 人） | 否（無資料不寫） | 同上 | 是（活教官） |
| mounts | 頂層 | ?mount=1（mountOn） | 4,241（40 匹） | 否 | 同上 | 是（坐騎，含 h） |
| prisonerFameClaimed | 頂層 | ?personalSortie=1 或 ?powFour=1 | 8,601（200 人） | 否 | 同上 | 是（放走俘虜名聲已領） |
| cityDev | 頂層（字串） | ?cityTribute=1；旗標關時有舊值仍原樣寫回 | 8,192（程式硬上限 CITY_DEV_MAX_CHARS，字元數；內容多為 ASCII） | 否（旗標關且無舊值） | 同上 | **部分**：`@` 段（同季計數＝同季活動次數）在八欄；城規模與經驗段**紅** |
| intelBought | 頂層（IntelMemo[]） | 無旗標閘門（未見 Flagged 判斷）；玩家買過情報就寫 | 未量：每季每勢力一筆，換季清空；約 勢力數 × 單筆大小（單筆未量） | **會寫**（有買過就寫） | 同上 | **紅** |
| falseIntel | 頂層（PlantedIntel[]） | 無旗標閘門；有假消息就寫 | 未量：換季清空，約 勢力數 × ~100B（估） | **會寫** | 同上 | **紅** |
| progressSeq | 頂層 `{n, at}` | 無；每次存檔都寫（stampSaveFields） | 59 | **會寫** | 同上（舊版不蓋章，新版以 isPristineSave 判斷「不可信」） | **紅** |
| pristine | 頂層（布林） | 無；每次存檔都寫（剛開的新局才 true） | 17 | **會寫**（值為 false 也寫） | 同上 | **紅** |
| heirCards | 頂層 `{mentor[], spirit[]}` | 無旗標；有教官卡／英靈卡就寫（本機卡的副本） | 未定：mentor 每張約 3.5KB（內含 generalSnapshot，依名冊均值估）；spirit 未量（無 generalSnapshot，估 <1KB）；**張數查不到** | **會寫**（有卡就寫） | 同上 | **紅** |
| unificationSeen | 頂層（只寫 true） | 無；看過統一結局才寫 | 24 | 看過才寫（非全關問題） | 同上 | **紅** |

八欄對照：城任命＝cityExtra.o；城成長＝cityExtra.g；打探過與次數＝cityExtra.s；同季活動次數＝cityDev 的 `@` 段；上季金糧＝cityExtra.p；活教官＝livingInstructors；坐騎＝mounts；放走俘虜名聲已領＝prisonerFameClaimed。

## 二、巢狀（型別與寫入路徑）

| 位置 | 新增 | 說明 | 八欄？ |
|---|---|---|---|
| mounts[] | id、y、h（MountRecord） | 頂層 mounts 的內容 | 是 |
| cityExtra.<城> | o、g、p、s | 每城鍵全可省；o 短碼 36 進位，g 固定 20 字，p 兩數字 | 是 |
| progressSeq | n、at | 同上 | 紅 |
| heirCards | mentor[]、spirit[] | 卡片 `generalSnapshot`（GeneralConfig）為既有型別 | 紅 |
| roster[]（GeneralConfig） | troopInput | **不入存檔**：只在 GameSession.getBattleConfig（約 10616 行）組出給戰場，不寫回名冊；型別註解也寫「不寫回名冊」 | 不適用 |
| missionSave（MissionSaveV2） | 無新鍵；`generalStates.injuredUntil` 既有欄位現在多一個寫入來源（切磋輕重傷，injureGeneral）；MissionEventKind 多一個值 'injure' | 型別（AST）未變。舊版讀到新事件種類未查 | 否（既有欄位新寫入來源，屬「新值」，待裁） |
| generalMind（GeneralMindSave） | 無 | AST 確認型別未變；core/mind 無變更 | — |
| rivals（RivalWorld／NationState） | 無 | AST 確認未變；RivalGrowth 狀態註明「不存檔」（GameSession 約 7351 行） | — |
| journalEntries | 無 | 型別未變 | — |
| intelBought[]／falseIntel[] 內部 | 只是既有型別的整包寫入 | IntelMemo 型別未變（AST） | 紅 |

## 三、非「存檔欄位」但進入存檔／本機的鍵（備查）

- 整局備份 companions 新增 10 個既有本機鍵：mentor_cards、spirit_cards、generals_archive_l5、compact_ancestors、pending_delete_queue、branch_summaries、compaction_log、breeding_quota_records、battle_logs_recent、battle_logs_quarterly。這些不是新增的鍵，而是現在也進 .bak／.restart 等備份；大小未量。
- 本機新鍵：heir_cards_parked（卡片停放）、player.save.lineage-archive（傳承歸檔）、player.save.retired（重新開始紀錄）、player.save.slot.a／.slot.b（僅 ?saveGuard=1 預覽模式才寫）。
- 雲端：CloudSaveSync 的 WORLD_OWNED_ROOTS 把上面 11 個頂層鍵（含 intelBought、falseIntel）排除在上傳之外，只能從同一份本機存檔補回。SaveExtraFields 註解也寫「送伺服器前一律不送」。

## 四、舊版讀到會怎樣

- 基底版本已有 unknownSaveFields（PlayerSaveService 約 862／926 行）：未知頂層鍵原樣保留、寫回，不會因舊版而丟。這是上表「舊版讀到」欄的主要依據。
- 舊版不會蓋 progressSeq／pristine，新版判斷新局時以 progressSeq.at 比對 savedAt，舊版改過的檔視為不可信。
- 未查：舊版讀取 MissionEventKind 'injure'、舊版讀取 companions 的新鍵（舊備份缺鍵時的行為）。

## 五、紅欄彙整（不在八欄內）

1. cityDev 的城規模與經驗段（?cityTribute=1）
2. intelBought、falseIntel（只留本機，不上傳）
   - 裁定記錄：IntelSaveHeldBack.ts 註解「2026-12-28 裁定：伺服器不動」，裁定人未寫；docs/city-interface.md 第 48 行「不送伺服器」。
3. progressSeq、pristine、heirCards、unificationSeen
   - 裁定記錄：**查不到**。repo 內 docs 與程式註解沒有這四欄的裁定紀錄（搜尋 progressSeq、heirCards、unificationSeen、八欄、同意 皆無相關條目）。
4. missionSave 的 'injure' 事件與 injuredUntil 新寫入來源：查不到裁定紀錄。

## 六、查不到／未做

- 未實跑遊戲存檔，所有大小為上限估算，沒有實測數字。
- heirCards 的實際卡片張數、intelBought 單筆大小與勢力數：查不到。
- intel 買情報是否有旗標閘門：只查了 IntelService、IntelSave，沒有發現 Flagged；其他入口未逐一確認。
- 八欄的原始同意文件：repo 內查不到，依題目所述對照。
