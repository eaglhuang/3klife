# 十年循環斷點盤點（唯讀，1231）

基準：fbad04cdd9 ＋ v66 r13 補丁。不看平衡。第 1 列經覆核改寫；券（#4）、道場（#6）、家族名聲（#5）、禮包（#10）、收藏庫（#8）的「無呼叫者」也覆核屬實。
方法：先以識別字計數找「匯出函式只剩定義、無呼叫者」，再對候選全 repo grep 確認；每列回頭看發放點與消費點。
缺項標記：①有得選（玩家找得到入口）②有回應（按了有結果／畫面）③接得上（結果回到主循環或存檔）④可以調（數值在資料檔）。

| # | 斷點 | 類型 | 缺項 | 檔:行 | 玩家看到什麼 | 最小補法（改哪裡／要不要先問） | 大小 |
|---|---|---|---|---|---|---|---|
| 1 | 美女大會舊版模組沒接線（天下大勢的選美有在跑） | 重複死碼 | — | core/systems/BeautyContest.ts、BeautyContestPrizes.ts 無呼叫者；實際在跑的是 WorldStageDirector.ts:21＋BeautyShowContest.ts、GameSession.ts 的 beauty_show | 玩家看得到天下大勢的選美；舊版的名聲、靈玉、券等獎勵拿不到 | 要先裁：舊版併入現行選美或刪除。不建議直接接第二套 | 中 |
| 2 | 傳承抽券整條鏈 | 有入口沒結果 | ②③ | core/systems/LineageCardGacha.ts:31,37,77,100；ui/components/lineage/LineageCardDrawEntry.ts 旗標；ui/components/lineage/LineageCardDrawOpener.ts:10 | 「抽傳承卡」按鈕會出現，按下只跳「池未定」提示，永遠抽不到 | 發券（成就）、扣券、抽卡三個函式都沒人呼叫。要先問：傳承卡池內容（企劃未定） | 大 |
| 3 | 名聲 0～100 與毀約 | 有寫好沒呼叫 | ①②③ | core/systems/diplomacy/AllianceTreaty.ts:263；core/systems/diplomacy/Renown.ts:55；ui/components/TreatyPanel.ts:86（只有結盟，沒有毀約） | 外交面板沒有毀約鈕，名聲不存在。onRenownChange 回呼沒有實作者 | 面板加毀約鈕，名聲值進存檔。要先問：存檔欄位；−30／−40 數值在 allianceTreatyTuning | 中 |
| 4 | 名將挑戰賽 BOSS 券 | 有寫好沒呼叫 | ②③ | core/systems/TournamentLocal.ts:435,443,449（券欄位 :187-188 已存在） | 挑戰 BOSS 沒有券的概念，每日券不發 | 每日 rollover 發券、挑戰時扣券、面板顯示。要先裁：BOSS 入口怎麼開 | 大（覆核：沒有 BOSS 入口，TournamentLocal.ts:11，需伺服器） |
| 5 | 家族名聲供養消耗 | 有寫好沒呼叫 | ①②③ | core/systems/ClanFame.ts:49,66（整檔無 importer） | 家族名聲不增不減，世家效果不降階 | 年末或季末接 settleClanFame。要先問：結算時點 | 中 |
| 6 | 道場信物彩頭與換積分 | 有寫好沒呼叫 | ②③ | core/systems/DojoSparModel.ts:34,93（整檔無 importer）；config 已有 assets/resources/data/dojo-spar-config.json | 切磋不押彩頭，信物沒有來源與去處 | 切磋入口呼叫 grantStarterTokens，結算用 wager，換積分接道場頁。要先確認 config 欄位 | 中 |
| 7 | 祖靈加護授予 | 有寫好沒呼叫 | ①②③ | core/systems/AncestorBlessing.ts:61；入口可接 ui/core/SpiritFamilyOverviewRoute.ts | 英靈卡無法授予加護 | 英靈頁加授予鈕。要先確認：成本來源與存檔欄位 | 中 |
| 8 | 收藏庫（懷念館） | 沒接線 | ①②③ | shared/collection/KeepsakeCollection.ts:92,104,138（無 importer）；入口候選 ui/life/cocos/BondCeremonyView.ts:218 | 羈絆儀式給的紀念物進不了任何收藏頁 | 接共用 COL 框架的 collection.unlock，規格明載不加存檔欄位，可直接做 | 中 |
| 9 | 名士好感 | 獎勵沒用途 | ①②③ | core/systems/SageFavor.ts:46,62（無呼叫者）；core/systems/SageDivination.ts:43-44（準確率寫死） | 名士好感沒有累積來源，準確率不隨好感變 | 占卜或送禮寫入 exp，預言讀 favorLevel。要先問：存檔欄位與準確率曲線 | 中 |
| 10 | 禮包組合 | 沒接線 | ①②③④ | core/systems/GiftBundle.ts:53（無呼叫者，無禮包資料檔） | 商店沒有禮包 | 要先問：禮包內容與價格（規格說由營運表提供） | 中 |
| 11 | 進階裝備欄解鎖 | 有寫好沒呼叫 | ①②③ | core/systems/GeneralBackpack.ts:48 | 名馬、古書、秘寶欄永遠鎖著 | 接購買或成就鈕。要先問：價格與成就條件 | 小 |
| 12 | 歲寒禮包（長壽） | 有寫好沒呼叫 | ②③ | core/systems/LongevityRules.ts:70 | 季末沒有禮包 | 季末結算呼叫。要先問：發放時點 | 小 |

**有寫好沒呼叫（僅列名，未逐一做玩家影響）**：claimMilestoneRewards（MilestoneRewards.ts:62，實際路徑在 GameSession.ts:4983，屬重複死碼）；awardTopTally（TigerTally.ts:84）；checkQuestRewards（shared/quest/QuestConfig.ts:91）；claimWanderingMaster（LineageRatingAndRebornModel.ts:74）；boxEarned／boxKindForToday／boxOdds（outing/MysteryBox.ts:59-71，OutingSession 改用 boxKindFor／rollBox）；advancePlayerUnlockState（UnlockPhase.ts:79）；applyLobbyHonorWallEntry（ui/components/LobbyEntryButtons.ts）。

**可直接開工、不需裁定的前 3 件**
1. 收藏庫接線（#8）：規格已定不加存檔欄位，接既有 collection 框架即可。
2. （原列名將挑戰賽券：覆核後不成立，沒有 BOSS 入口可扣券，見 boss-ticket-1231.md。）
3. 道場信物彩頭（#6）：config 檔已在，確認欄位後接切磋流程。

**沒查清**
- 後期（某年之後沒事做）：未能確認。僅見 ACADEMY_TOTAL_TURNS=36（core/systems/nurture/AcademyTypes.ts:47），資料檔的年份門檻欄位很少（約 20 處），需實機或進度模擬才能判定。
- 預覽旗標：只查到 LINEAGE_CARD_DRAW_ENABLED=true，其他旗標未盤點。
- docs/reports/feature-density-1231.md 與 content-y5-10-1231.md 在本 commit 不存在，未參照。
- UnlockPhase.advancePlayerUnlockState 是否由其他路徑取代，未確認。
- 各列的玩家可見描述是由程式推定，未跑畫面。
