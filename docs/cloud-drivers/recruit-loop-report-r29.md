# 抓人→勸降→穿裝→出征→讀檔走查（r29，2572e98dde）

假引擎，不是真機，沒目視。開關：`?personalSortie=1&gearDrop=1&prisonerGear=1&powFour=1&gearBind=1&gearLook=1`＋`PREVIEW=true`＋`applyFirstYearEntry()`。路徑省略 `assets/scripts/`。

| 步驟 | 結果 | 位置 |
|---|---|---|
| 1 親自指揮抓人 | 通。抓到曹仁（40% 由獎勵種子 17 決定必中），掉裝二選一拿到環首刀 | `ui/scenes/LobbyScene.ts:10310`、`battle/views/BattleUIBridge.ts:3178` |
| 1 處置窗直接按勸降 | 通。23.3%，亂數固定 0；曹仁加入 | `core/managers/GameSession.ts:6524` |
| 2 進名冊 | 通。陣營「我軍」 | `GameSession.ts:6591` |
| 3 斬首 | 通。黃蓋：倉庫 1→2（雌雄雙股劍），結果頁有寫。另試荀彧沒中 5%，倉庫不變（照規則） | `GameSession.ts:12482` |
| 4 穿裝、換裝 | 通。先穿環首刀，換雌雄劍有確認窗，舊刀分解（N 不退） | `ui/components/character-ds3/CharacterDs3EquipChild.ts:114` |
| 4 編進出征 | 通（下一季）。換主將選曹仁 | `ui/core/SortieRosterStrip.ts` |
| 5 穿裝後打一場 | 通，贏。兵器圖節點有掛；直接呼叫 `syncGeneralWeaponBadge`，沒跑戰場畫面 | `battle/views/GeneralWeaponBadge.ts:19` |
| 6 新 GameSession 讀回 | 通。名冊、裝備與格位、關押張遼、陣亡黃蓋完全一致 | `GameSession.ts:13833` |

## 修了一處

斬掉的黃蓋會在自家大廳走動：斬首會把他以「陣亡」寫進名冊（`GameSession.ts` `_executeCaptive`），但 `hallCandidates()`（:9679）沒濾陣亡。已濾掉並加測試。補丁 `docs/patches/recruit-loop-r29.patch`。

## 只列不改

- **詳情頁「蜀漢 先鋒」、名冊「我軍」**：同一個 `faction: 'player'` 有兩張對照表，`ui/components/GeneralDetailOverviewMapper.ts:176` 寫「蜀漢」，`ui/core/FactionDisplay.ts:11` 寫「我軍」。「先鋒」是職能（role=Combat）。這次曹仁詳情頁一樣顯示「蜀漢」。要統一成哪個詞請裁。

## 走法與替代（沒走到的也在這）

- 固定值：存檔代號 `npc-2t`；獎勵種子 17／3／40；戰鬥亂數 1000–1002。
- `creditOfficerExp` 升官開征伐；戰鬥代打後交給真的 `_settleRosterBattle`；回大廳用重建大廳元件代替換場。
- 假引擎補丁：`cc.instantiate` 改真複製；場景根補尺寸（否則裝備彈窗按鈕沒字）；頭像列拖曳改設捲動值（孫堅在下面幾排）；換主將按座標送觸碰。
- 沒走到：真機畫面與觸控範圍、戰場上的兵器圖位置與特效、場景真正重載、監獄內招降與斬首。
