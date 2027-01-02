# 名詞定義文件（分片索引） — 全系統名詞總表

> 這是 `名詞定義文件.md` 的「全系統名詞總表」分片。完整索引見 `docs/遊戲規格文件/系統規格書/名詞定義文件.md`。
>
> **12/09 使用者裁定**：名將池單抽 150、十連 1500（下表「鑽石召喚」已同步）。

## 全系統名詞總表

### 武將系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 武將 | General | 遊戲核心實體，具有五維+因子 |
| UID | UID | 武將唯一識別碼 |
| Template_ID | Template_ID | 武將版本模板 |
| Bloodline_ID | Bloodline_ID | 血源識別碼（同名武將共用） |
| 五維 | Stats (STR/INT/POL/CHR/LUK) | 武力/智力/政治/魅力/運氣 |
| 精力 | Vitality | 武將的長期體力值（general.vitality），跨場次消耗；男將上限 120。門檻一律寫成「最大精力的 X%」。（總PM 11/22 核可） |
| SP | SP（奧義能量） | 戰場內放奧義的能量條（GeneralUnit.currentSp / maxSp），滿才可放奧義；只存在於單場戰鬥內，不跨場次。戰場內一律稱「SP」，不再使用「怒氣」「計略 SP」。（總PM 11/22 核可） |
| 計謀點 | HUD 顯示：計謀點 Current/Max | 軍師計謀的消耗資源，與 SP 不同，不稱 SP。（總PM 11/22 核可） |
| 職能雙軌 | Dual_Track | 武官+文官的並行職能 |
| 個人奧義 | General Ultimate | 武將個人絕招，消耗 SP。由武將模板固定，培育不可變更。 |
| 格子戰法 | Grid Tactic | 部隊級技能，消耗 TP。改變地圖格狀態或造成傷害。來源含：虎符、培育習得、血統遺傳。 |

### 武將人物頁 / 裝配頁
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 將頁 | Overview_Tab | 武將人物頁的首頁，承接角色主視覺、身份摘要與故事條，不承接裝配操作 |
| 屬頁 | Stats_Tab | 武將人物頁的六維與雙層數值頁 |
| 命頁 | Bloodline_Tab / Fate_Tab | 武將人物頁的血脈、祖紋命篆、命紋靈獸、14 人祖先血統圖與英靈卡操作頁 |
| 技頁 | Tactics_Tab | 武將人物頁的戰法、奧義與習得狀態頁 |
| 寶頁 | Equip_Tab / Gear_Tab | 武將人物頁的一般裝備、傳家寶與道具頁；不承接英靈卡與虎符槽 |
| 兵頁 | Aptitude_Tab | 武將人物頁的兵種、地形、天氣適性、戰鬥定位與虎符裝備操作頁 |
| 命頁故事條 | Bloodline_StoryDock / StoryDock | `命頁` 底部可抽拉故事條，顯示 5~6 格血脈逸聞；展開時須與 14 人血統圖 reflow，不得直接覆蓋主圖 |
| 血脈傳承奧義 | Bloodline_Ultimate | 命頁右側的五階血脈能力軌；升星決定階段上限，名聲與符合命紋靈獸傾向的事蹟推動階段進度 |
| 命紋靈獸 | Bloodline_Beast | 血脈深層人格與覺醒傾向的徽記，不是單純裝飾；與血脈傳承奧義、性格標籤與覺醒條同區顯示 |
| 命槽 | Destiny_Slot | 英靈卡的單插槽語意；資料層屬命系統，人物頁裝配入口位於 `命頁` 的英靈卡槽 |
| 虎符槽 | Tally_Slot | 每位武將唯一的虎符裝備槽；人物頁裝配入口位於 `兵頁` 的虎符卡 |
| 裝配主入口 | Gear_Loadout_Entry | 武將人物頁中處理一般裝備、英靈卡與虎符更換 / 查詢的分流入口，分別指向 `寶頁 / 命頁 / 兵頁` |

### 教官系統（支援卡）
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 教官 | Mentor / Mentor_Card | 培育模式中的輔助角色 |
| TP（才能點數） | TP (Training Point) | 教官提供的培育加成數值 |
| 突破 | Breakthrough | 教官卡等級上限提升 |
| 教學職能分離 | Teaching_Line_Only | 教官只負責培育事件、TP 與友情訓練，不介入血統親傳 |
| 虎符 | Tiger_Tally | 名將死亡時同步留下的戰場卡，裝備後可指揮對應特殊兵種；不屬於轉蛋池，退役也不直接產出。 |
| 竹簡 | Bamboo_Scroll | 退役產物（若退役角色主職為「文官」），代表智識教官類型；品質由 `scholarship_score` 類別指標決定，與武官的 `retire_score` 分流。 |
| 英靈歸位 | Spirit_Return | 名將死亡後英靈回歸世家 / 英靈系統的結算流程 |

### 英靈世家系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 英靈陳列室 | Spirit_Collection_Room | 家族層的英靈集合瀏覽頁，承接多卡管理與展示 |
| 英靈展示列 | Spirit_Display_Row | 家族英靈列表中的單列展示語意，直接顯示快照與切換狀態 |
| 展示權重 | Display_Weight | 英靈陳列室的預設排序權重，用來決定展示列的先後順序 |
| 家族展示焦點 | Featured_Archive_Spirit_UIDs | 家族層釘選的英靈快照清單，用來決定本期陳列室首頁預設焦點 |
| 英靈快照 | Spirit_Archive_Snapshot | 名將死亡後保留的完整歷史紀錄，包含英勇事蹟、最終屬性、最終技能與戰報摘要 |
| 英勇事蹟 | Heroic_Deeds | 英靈快照中的戰功 / 事蹟摘要文字 |
| 屬性快照 | Final_Stats_Snapshot | 英靈快照中保留的最終能力值 |
| 技能快照 | Final_Skills_Snapshot | 英靈快照中保留的最終技能列表 |
| 戰報摘要 | Battle_Record_Ref | 英靈快照中連回當年戰報或戰役紀錄的參照 |

### 轉蛋系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 轉蛋 | Gacha | 隨機抽取武將/教官的機制 |
| 保底 | Pity | 累計抽取達門檻保證出目標 |
| 硬保底 | Hard_Pity | 絕對觸發的保底機制 |
| 轉生 | Reincarnation | 重複抽到同一武將的強化機制 |
| 結義點數 | Bond_Points | 轉蛋副產物，用於傭兵轉永久 |
| 血統種子 | Bloodline_Seed | 名將池提供的角色本體價值，代表可上陣、可培育、可繁衍的入口 |
| 培育深度 | Nurture_Depth | 支援卡池提供的培育上限、事件密度與成長體驗價值 |
| 女性名將定位 | Female_Role_Type | 女性名將在名將池中的定位標籤，區分戰鬥型與輔助型，但不拆出名將池 |
| 鑽石召喚 | LOCAL_GACHA_PULL | 消耗鑽石（gems）進行的轉蛋操作，費用單抽 150 鑽、十連 1500 鑽，支援單抽/十連 |
| 黃金召喚 | LOCAL_GOLD_SUMMON | 消耗黃金（gold）進行的轉蛋操作，費用 500 金/抽，僅支援單抽 |
| 召喚券召喚 | LOCAL_TICKET_SUMMON | 消耗召喚券（tickets）進行的轉蛋操作，費用 1 券/抽，僅支援單抽 |
| 召喚批次 | GachaDrawRecord | 單次點擊召喚所產生的 ActionRecord Payload 快照，含時間戳記（Unix ms）、消耗資源、poolId、drawCount 與抽中武將清單（results） |
| 召喚紀錄 | GachaHistoryRecord | 為 UI 展示層設計的扁平化讀模型，由 `LocalGachaService.getRecentPullHistory()` 產生；包含 seq / timestamp / actionType / drawCount / cost / currencyKey / results，以 Timestamp 降序（最新到最舊）排列 |
| 累計抽次 | TotalPullCount | 所有 GachaDrawRecord 的 `drawCount` 總和，由 `getRecentPullHistory()` 的 `total` 欄位回傳 |

### 結緣系統（配種）
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 結緣 | Breeding | 選擇父母產生子嗣 |
| 受孕 | Conception | 結緣成功判定 |
| 神祕期 | Mystery_Phase | 0~5 歲數值隱藏 |
| 開獎 | Unveiling | 5 歲揭曉五維與因子 |
| 大器晚成 | Late_Bloomer / Daqi | 初始低但有隱藏爆發 |
| 天象異變 | Omen | 出生時視覺提示 |
| 待產凍結 | Pregnancy_Lock | 女性受孕後精力凍結 |
| 門當戶對 | Compatibility | 雙方門第匹配概念 |
| 血脈劣化 | Inbreeding_Penalty | 近親繁殖懲罰 |
| 和平血統線 | Peace_Lineage | 不要求前線連續出征、以保種與家系延續為主的結緣路徑 |

### 血統理論系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 家族樹 | Pedigree_Tree | 上 3 代 14 位祖先的因子分布 |
| 血統矩陣 | Ancestors_JSON | 14 人祖先因子的 JSON 結構 |
| 虛擬祖先 | Virtual_Ancestor | 系統自動補齊的祖輩 |
| 血脈共鳴 | Resonance | ≥3 同標籤觸發 +EP |
| 異脈加成 | Outcross_Bonus | 14 人無重複 ID 的加成 |
| 名將契合 | Affinity_Bonus | 史實/宿敵配對加成 |
| 血脈歸宗 | Bloodline_Merge | 合併同名不同版本武將 |
| 血統活性 | Bloodline_Vitality | 初代名將的異脈優勢 |
| 純化 | Purification | 近親繁殖時因子★等提升小機率 |
| 始祖溯源 | Progenitor_Trace | 虛擬祖先自動生成流程 |
| 命紋靈獸 | Bloodline_Beast | 與名將獨特基因綁定的祖靈圖騰 |
| 靈獸原型 | Beast_Archetype | 命紋靈獸的大類型，如龍 / 虎 / 鶴 / 玄龜 / 狼 / 麒麟；決定人格傾向與奧義偏向 |
| 覺醒傾向 | Awakening_Tendency | 血脈更容易因哪些戰績 / 事件累積覺醒進度的標記 |
| 血脈性格註記 | Bloodline_Persona_Tags | 用於命頁深層人格區的 2~3 個短標籤，不直接等於六維屬性 |
| 覺醒階 | Awakening_Stage | 血脈傳承奧義目前已點亮的階段數 |
| 星階上限 | Stage_Cap | 血脈傳承奧義目前可開啟到的最高階數，由升星決定 |
| 祖紋命篆 | Ancestral_Sigil | 古老血脈符號系統，語感近甲骨、金文、小篆、玉刻痕 |
| 表象面 | Surface_Face | 武將以歷史人物 / 日常英雄形象被玩家看見的一面 |
| 血脈面 | Bloodline_Face | 武將受祖靈、命紋與因果牽引後顯現的潛在一面 |
| 血脈逸聞 | Bloodline_Vignette | 以靜態連環漫畫呈現的名將血脈故事內容層 |

// 中央化關係定義：
// RIVAL（宿敵）等關係型態的權威定義應由 `家族關係（史實相性）系統`（HistoricalRelation table）提供，
// 其他系統（如戰場部署、結緣、事件系統）應從該中心化資料表讀取對應效果與合成規則，避免跨系統硬編或不一致。
// 範例：`HistoricalRelation.getRelation(TemplateA, TemplateB) == RIVAL` → 系統統一套用該關係的受孕/戰場/劇本效果。

### 因子爆發系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 因子 | Gene / GeneObject | 遺傳最小單位 |
| 六色因子 | Six-Color Genes | 藍粉綠紫白紅 |
| 覺醒 | Awakening | 隱藏因子解鎖亮起 |
| 標籤庫 | Tag_Pool / Gene_Dictionary | 共用因子定義字典 |
| Discovery_Level | Discovery_Level | UI 可見的等級門檻 |
| TP 折扣 | TP_Discount | 綠色因子學習戰法減半 |
| 洗因子 | Gene_Farming | 反覆更換傳承師傅追求特定因子 |
| 純種 | Purebred | 14 人全同因子的極品 |
| 戰法種子 | Skill_Seed | 綠色因子 |
| 天命波動 | LUK_Fluctuation | 紫色因子對 EP 的隨機加減 |

### 名士預言系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 名士 | Sage | 提供占卜的 NPC |
| 求籤令 | Oracle_Token | 占卜消耗道具 |
| 偏見 | Bias | 名士偏好加權 |
| 先知陷阱 | Oracle_Trap | 準確率上限導致重複消費 |
| 矛盾預言 | Conflicting_Prediction | 不同名士相反結論 |

### 傭兵系統（試用）
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 傭兵 | Mercenary | 試用期武將（6 日） |
| 結義 | Bonding | 試用→永久 |
| 試用券 | Trial_Ticket | 獲取傭兵的道具 |
| 退場 | Expiry | 6 日到期離隊 |
| 演武筆記 | Battle_Note | 傭兵戰鬥紀錄回傳 |
| 插畫進度 | Illustration_Stage | 5 階段情感插圖 |
| 名牌 | Nametag | 原主名字標籤 |

### 培育系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 培育 | Nurture | 36 回合鏡像訓練 |
| 鏡像快照 | Snapshot | 數值分身 |
| 入學令 | Admission_Token | 培育名額道具 |
| 回合 | Round | 培育最小時間單位 |
| 三階段學年 | Phase_Block | 36 回合拆成基礎打底 / 中期專精 / 畢業衝刺的節奏區段 |
| 畢業 | Graduation | 36 回合結束 |
| 評級 | Rating | S/A/B/C |
| 畢業標籤 | Graduation_Tags | 培育完成後輸出的戰術傾向摘要，供關卡推薦與戰前 intel 使用 |
| 事件 | Event | 隨機因子覺醒/受傷 |
| 自動培育 | Auto_Nurture | AI 一鍵培育 |

### 關卡設計系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 連環破 | Stage_Chain | 由多個子關卡串接而成的正式挑戰鏈 |
| 戰前偵查 | Preview_Intel | 進關前揭露敵將、主機制、風險標籤與 loadout 缺口的資訊層 |
| 軍師 HUD | Strategist_HUD | 戰中顯示主題危害、互動物件狀態與戰術缺口的摘要資訊層 |
| 互動物件 | Interactive_Object | 落石機關、水門、營帳、陷阱等可被觸發或回收的場景單位 |
| 關卡回收摘要 | Stage_Salvage | 關卡內石材 / 木材 / 補給 / 情報等收益的戰後結算摘要 |

### 武將日誌與離線互動系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 武將日誌 | General_Journal | 武將事件、派遣與離線摘要的正式歸檔模組 |
| 晨報摘要 | Morning_Report | 每次登入時顯示的高優先事件摘要 |
| 派遣整備 | General_Dispatch | 閒置武將執行低風險任務的模組 |
| 派遣案 | Dispatch_Job | 單筆可派遣任務 |
| 離線互動 | Offline_Interaction | 玩家離線時發生的武將互動事件 |
| 離線戰鬥快照 | Offline_Battle_Snapshot | 自動解決 / 代勞結果的摘要快照 |
| 日誌親和 | Journal_Affinity | 武將與事件標籤的敘事適配分數 |

### 遊戲時間系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 季 | Season | 遊戲最小時間單位 |
| 年 | Year | 4 季=1 年 |
| 治理 | Governance | 內政模式 |
| 作戰 | Battle | 戰場模式 |
| 季度輪轉 | Mode_Rotation | 三大模式循環切換 |

### 武將壽命系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 壽命上限 | Max_Lifespan | 武將壽命上限 |
| 年齡階段 | Phase | 幼兒/少年/青年/壯年/老年/超齡 |
| 退役 | Retirement | 65 歲掛甲轉教官 |
| 演武聖境 | Legacy_Arena | 死後精華保存 |
| 延壽丹 | Longevity_Pill | 增加壽命道具 |
| 戰傷 | War_Injury | 降低壽命 |
| 紅色因子 | Red_Gene | 影響壽命的因子 |

### 同名武將系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 名號限定制 | Name_Restriction | 同隊不可放同 Bloodline_ID |
| 戰魂寄宿 | Soul_Transfer | 死後 TP 轉移同名其他版本 |
| 歸宗令 | Merge_Token | 血脈歸宗道具 |
| 版本稱號 | Version_Title | 不同版本標題 |
| 復生重練 | Revive_Retrain | 重複抽到同名卡時，讓名將以新身重返隊伍 |
| 血脈灌注 | Bloodline_Infusion | 將重複卡灌入既有血脈卡 / 英靈虎符，提升血脈等級 |
| 血脈卡 | Spirit_Card | 名將死亡後留下的英靈 / 血脈載體 |

### 俘虜處理系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 俘虜 | POW | 被捕武將 |
| 勸降 | Persuade | 魅力說服 |
| 招募 | Recruit | 資源招攬 |
| 無期徒刑 | Imprison | 關押取資源 |
| 放走 | Release | 釋放換名聲 |
| 監獄格數 | Prison_Slots | 關押上限 |

### 因子解鎖系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 視覺遮罩 | Visual_Mask | 未解鎖顯示「???」 |
| 窺探 | Peek | 培育中暗示因子方向 |
| 三階段 | Three_Phase | Lv1~20/21~45/46+ |
| 分層揭露 | Revelation_Level | 以「完全隱藏 → 傾向 → 區間 → 精確值」逐層開啟子嗣隱藏資訊的正式揭露規則 |

### 轉職與宿命系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 宿命分流 | Fate_Assignment | 5 歲系統建議職能 |
| 抗命 | Defiance | 不接受建議 |
| 轉職 | Job_Change | 20 歲追加副職 |
| 轉職令 | Job_Change_Token | 轉職道具 |
| 武官 | Warrior | 武力/統率路線 |
| 文官 | Scholar | 智力/政治路線 |
| 雙職能 | Dual_Class | 同時主副職 |

### 領地治理系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 太守 | Governor | 玩家在治理模式角色 |
| 太守府 | Governor_Hall | 治理介面 |
| 內政任務 | Gov_Task | 農耕/商業/外交/軍備/偵查 |
| 自動治理 | Auto_Governance | AI 自動分配 |
| 領地 | Territory | 管轄城池 |

### 官職系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 官職 | Officer_System | 管理大廳、治理、世界沙盤與外交權限的帳號級進度系統 |
| 官職階位 | Officer_Tier | 官職的正式層級與權限檔位 |
| 官職經驗 | Officer_Exp | 用於晉升官職的累積值 |
| 官印 | Officer_Seal | 官職身份與晉升的視覺 / 劇情載體 |
| 官職保留 | Persist_Across_Era_Shift | 天下大亂後不回退官職進度的規則 |

### 大廳系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 大廳 | Hall_Hub | 玩家登入後的長線中樞場景 |
| 幕府議事廳 | Main_Hall | 大廳的世界觀名稱與主要空間 |
| 軍事牆 | Military_Board | 大廳左牆的軍務 / 外交任務列表 |
| 內政牆 | Domestic_Board | 大廳右牆的內政 / 人脈任務列表 |
| 世界沙盤 | World_Sandtable | 中央世界局勢與遠征進度地圖 |
| 許願祭壇 | Wish_Altar | 大廳中的時間償還商城入口 |
| 自告奮勇 | Volunteer_Event | 武將主動請纓任務的彩蛋互動事件，預設不綁固定成功率公式 |

### 他國 AI 系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| Nation Profile | Nation_Profile | AI 國家的性格模板，決定內政 / 擴張 / 外交偏好 |
| 反霸權聯盟 | Anti_Hegemony_Coalition | 霸主領土佔比過高時形成的圍堵同盟，非霸主玩家與其他勢力必須被捲入 |
| 領土佔比 | Domain_Ratio | 國家目前領地佔全圖比例，用於觸發橡皮筋機制 |
| 時代更迭 | Era_Shift | 世界局勢失衡後重洗版圖的賽季化重組事件 |
| 軍事任務偵知 | Mission_Intel_Band | 依軍師智力決定的軍事提案品質層級 |

### 戰場部署系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 精銳部署上限 | Elite_Deploy_Cap | 戰場同時可維持的精銳 / 特殊兵 / 器械上限，普通小兵不計入 |
| 保留槽 | Reserve_Slot | 給高價值虎符兵或攻城器械預留的部署容量 |
| 場景預設 | Scene_Preset_ID | 套用到同一張 5×8 棋盤的 Tile-State preset 識別碼 |
| 委任保留策略 | AI_Reserve_Policy | AI 依智力品質保留糧草、虎符兵與器械槽位的正式規則 |

### 戰法場景系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 固定情報門檻 | Required_Intel_Value | 每一種場景戰法各自要求的情報值門檻，不使用共用百分比 |
| Tile 預設 ID | Tile_Preset_ID | 場景戰法注入戰場時對應的格子 preset ID |
| 環境百分點修正 | Environment_Bonus_Pct | 地形 / 天氣 / 適性 / 場景加成採加法累積的百分點修正 |

### 戰場環境（天氣）
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 天氣系統 | Weather_System | 戰場中隨回合變化、影響適性與戰法施放的環境機制 |
| 晴天 | SUNNY | 基礎天氣，無特殊修正 |
| 雨天 | RAINY | 禁用火計，影響射程與水域範圍 |
| 大霧 | FOG | 禁用火計，大幅降低視野與命中 |
| 大風 | WINDY | 火計傷害加倍，降低遠程射程與命中 |
| 夜戰 | NIGHT | 降低全軍命中，具備夜戰因子者暴擊提升 |
| 雷暴 | THUNDER | 禁用火計，大幅降低士氣，機械單位有機率損毀 |
| 天氣預報 | Weather_Schedule | 預告未來回合天氣變化的時程表 |

### 兵種（虎符）系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 虎符主分數 | TigerTallyScore | 映射虎符品質的唯一正式分數，0~100 |
| 死亡戰績分數 | Death_Battle_Score | 佔虎符品質 70% 權重的戰場表現評分 |
| 傳承品質分數 | Legacy_Quality_Score | 佔虎符品質 30% 權重的傳承敘事 / 家族品質評分 |

### 名將挑戰賽系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 報名鏡像快照 | Tournament_Team_Snapshot | 報名當下凍結的隊伍 JSON，為非同步對戰唯一權威 |
| 賽季 rollover | Season_Rollover | 每季結束後依段位進行 soft reset 的重置規則 |
| 月度場景賽 | Monthly_Scenario_Cup | 每月一次的特殊地形 / 天氣限定賽，不計入主賽積分 |

### 資源循環系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 補元散 | Vitality_Pill | 精力回復道具 |
| 精力上限 | Vitality_Max | 精力最高值 |
| 自然回復 | Recovery_Per_Season | 每季回復量 |

### 運氣系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 運氣 | LUK | 第六屬性 |
| 天命波動 | Fate_Wave | LUK 對 EP 隨機修正 |
| 紫色因子 | Purple_Gene | 天命因子 |
| 天命重置 | Fate_Reset | 重 roll 天命波動 |
| 種母 | Breeding_Mother | 高 LUK 女性生子母體 |

### 留存系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 告別信 | Farewell_Letter | 傭兵退場自動生成 |
| 退役回流 | Retirement_Reflow | 退役轉教官 |
| 世代成就 | Legacy_Achievement | 因子跨 3 代傳承 |
| 病毒行銷 | Viral_Marketing | 名牌社交傳播 |

### 經濟系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 糧草 | Food | 養兵/行軍 |
| 黃金 | Gold | 招募/建設 |
| 城市兵源 | City_Troops | 城市可撥給出征的可見軍事庫存 |
| 名聲 | Fame | 解鎖門檻 |
| 精元 | Jing_Yuan | 付費貨幣 |
| 百寶閣 | Shop | 商城 |
| 月卡 | Monthly_Card | 30 天每日加成 |
| 通行證 | Season_Pass | 季度任務獎勵 |
| 地窖保護 | Cellar_Protection | 戰敗或低資源時仍保留最低糧草 / 黃金操作水位的保底機制 |
| 每日補貼 | Daily_Subsidy | 每日登入時對低資源玩家補到最低遊玩線的救濟 |
| 賽事經濟 | Tournament_Economy | 挑戰賽報名、額外參戰與 BOSS 挑戰券的經濟子回圈 |

### MVP
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| MVP | MVP | 最小可玩版本 |
| P0/P1/P2 | Priority_0/1/2 | 功能優先級 |
| 三代循環 | Three_Gen_Loop | 祖→父→子驗收標準 |
| 核心迴圈 | Core_Loop | 結緣→培育→戰場→傳承 |

---

### 資料中心系統（DC）

> 定義來源：`docs/資料中心架構規格書.md (doc_tech_0009)` (doc_tech_0009) v1.1

#### 稀有度系統
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 稀有度 | RarityTier | 核心五級武將品質；戰力、適性、EP 與資料盤點的唯一真相來源 |
| 普通 | N / common | 一般武將；核心 tier 最低層 |
| 稀有 | R / rare | 稀有武將 |
| 精銳 | SR / epic | 精銳武將 |
| 傳說 | SSR / legendary | 傳說武將 |
| 神話 | UR / mythic | 神話武將；`characterCategory` 需為 `mythical` 或手動指定 |
| 商業稀有度分層 | CommercialRarityBand | 白 / 綠 / 藍 / 紫 / 金 / 紅 / 彩七色展示層；由核心 tier 與商業規則衍生，不回寫戰力 |
| 招牌金卡白名單 | featuredBandIds | 少數角色可被強制包裝成金卡的商業白名單 |
| 雙軸稀有度判定 | DualAxisRarity | 以 maxStat 和 avg5 兩個指標各自判定 tier，取較高者 |
| 最高單項屬性 | maxStat | 六維屬性中最高的單項值 |
| 去 luk 五維平均 | avg5 | 六維去掉 LUK 後的平均值 |

#### 角色分類
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 角色分類 | characterCategory | civilian / general / famed / mythical / titled |
| 平民 | civilian | 無武將職份的一般人物 |
| 一般將領 | general | 標準武將 |
| 名將 | famed | 具高知名度的名將 |
| 神話人物 | mythical | 神話/半神級別，自動歸為 UR |
| 帝王/封號 | titled | 帝王或有封號人物（預留擴充） |

#### 資料分層儲存
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 索引層 | L0 / DataCatalog | App 啟動時載入，~50KB，350 武將 × 150B |
| 活躍層 | L1 / Active | 進入 Lobby 預載，當前陣容 30 位 × 5KB |
| 倉庫層 | L2 / Storage | 開倉庫/圖鑑時分頁載入，20 位/頁 × 5KB |
| 故事層 | L3 / Lore | 點開人物詳情時載入，每位 2-5KB |
| 歷史層 | L4 / History | 查看戰績時載入，每季 ~50KB |
| 血統層 | L5 / Bloodline | 查看血統樹時載入，每位 1-3KB |
| 儲存適配器 | DataStorageAdapter | 抽象層統一 IndexedDB (Web) / SQLite (Native) API |
| 索引目錄 | DataCatalog | L0 快速查表服務 |
| 分頁載入器 | DataPageLoader | L1-L5 按需分頁載入服務 |

#### 血統正規化
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 人物登記冊 | PersonRegistry | 去重的中央人物主檔，每人只有一筆記錄 |
| 人物記錄 | PersonRecord | PersonRegistry 中的單筆紀錄（uid、template_id、name、gene_refs、ep_base、faction、is_virtual） |
| 血統連結 | BloodlineLink | 親子關係邊（child_uid, parent_uid, relation: F/M, generation） |
| 血統關係圖 | BloodlineGraph | 以 PersonRegistry + BloodlineLink 組成的圖結構服務 |
| 祖先 uid 鏈 | ancestor_chain | 取代 Ancestors_JSON 嵌套，改為 14 個 uid 的陣列 |
| 虛擬祖先 uid | V_PID_{ID}_{Pos} | 系統補齊的虛擬祖先識別碼格式 |

#### 壓縮與序列化
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 存檔序列化器 | SaveSerializer | 整合 MessagePack + gzip 的統一存檔壓縮服務 |
| 欄位縮寫映射表 | FieldAbbreviationMap | 壓縮/展開模式雙向轉換的 JSON 設定表 |
| 差分補丁 | DeltaPatch / JsonPatch | JSON Patch RFC 6902 格式的存檔變更差分資料 |
| 差分補丁建置器 | DeltaPatchBuilder | 生成和套用 JSON Patch 的服務 |

#### 增量同步
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 差分同步 | DeltaSync | 只上傳存檔差異（DeltaPatch）的同步模式（Phase 2+） |
| 全量同步 | FullSync | 上傳完整存檔快照的同步模式（Phase 1 / fallback） |
| CRDT-lite | CRDTLite | 多裝置離線衝突解決策略（Phase 3，以 vector clock 為核心） |
| 存檔雜湊 | SaveHash | 用於驗證差分補丁基底一致性的 base hash |

#### 增長控管
| 名詞 | 代碼/Key | 定義 |
|---|---|---|
| 資料增長監控器 | DataGrowthMonitor | 定期評估本地儲存使用量並發出 warning/error 事件的服務 |
| 季度摘要 | SeasonSummary | 超過 100 場戰鬥後舊場次壓縮成的季度摘要記錄 |
| lore LRU 快取 | LoreCache | 最多 20 位武將故事常駐記憶體的 LRU 快取 |
| 英靈快照 | Spirit_Card | 武將死亡後留存的血脈載體（uid、gene_refs、ep_snapshot、deathContext） |


---