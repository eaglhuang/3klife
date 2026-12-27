# 武將頭像框與奧義鈕元件規格（甲款：寶藍名牌＋浮雕金環）

使用者 12/27 09:50 選定（決策庫 20261227-0943）。UI 製作組量產成共用元件；UIUX 審。
素材與預覽：`side-session-notes/local_6dd55677-4550-4196-81b7-35c99dbc1848/` 的 `頭像框素材-甲-1227/`（23 張透明 PNG）與 `頭像框素材-甲-預覽-1227.jpg`。
素材放進 `assets/resources/ui/avatar-frame/`，經共用資源管理器載入與釋放。

## 一、頭像框
`d` ＝ 圓框直徑（css px）。尺寸只用四階，不自訂：

| 階 | d | 用在 |
|---|---|---|
| S | 44 | 清單列、名單籤（可點的最小值） |
| M | 56 | 卡片、對話泡旁 |
| L | 72 | 詳情頂部、編制格 |
| XL | 96 | 人物主頁、領獎 |

由下到上：
1. 頭像：圓形遮罩直徑 0.845d；裁切沿用 `AvatarFrameModel`。
2. 性別線（女性才有）：`frame_female_line`，邊長 1.406d。
3. 框：`frame_{rarity}`，邊長 1.406d（圖內含陰影與傳說／神話光暈）。
4. 等級角標（數字 >0 且 d≥48 才顯示，沿用現行規則）：`badge_{rarity}`，直徑 b＝max(16, 0.235d)，節點邊長 b/0.75，中心在圓心右下 (0.36d, 0.33d)；數字用 Label，字級 max(12, 0.17d)。

## 二、等階怎麼分
| rarity | 環 | 光暈 |
|---|---|---|
| common | 銅 | 無 |
| rare | 銀 | 無 |
| epic | 金 | 無 |
| legendary | 亮金 | 暖金 |
| mythic | 五色流轉 | 淡紫 |

## 三、奧義鈕
圓 70，名牌 90×30 掛在圓下緣（疊入 2），整體 90×98 css；**整塊都可點**。字不壓在臉上。
由下到上（座標以圓心為原點，y 向上為正）：
1. `ult_glow_ready`（只有可放）：92×92。
2. 頭像：圓遮罩直徑 0.815×70。
3. 性別線：`frame_female_line`，邊長 70×1.406×0.978。
4. `ult_ring_{rarity}`：92×92。
5. 集氣條 `ult_gauge_{state}`：92×92，Sprite FILLED／RADIAL，中心 (0.5,0.5)，起點正上方 (fillStart 0.25)，順時針 (fillRange＝−比例)。
6. 角標：同上，直徑 19，中心 (26, 24)。
7. 名牌 `nameplate_{state}`：節點 98×40，中心 (0, −50)。
8. 狀態 Label：**一行**，15 css，中心 (0, −48)；超過寬 82 縮字，最小 12。名牌上**不放招名**（使用者 12/27 選 B，決策庫 20261227-1131；招名見第三之二節）。

| 狀態 | 名牌 | 集氣條 | 頭像亮度 | 名牌字 | 點了 |
|---|---|---|---|---|---|
| ready 可放 | 紅 | 金、滿圈、外光 | 100% | 可發動 | 發動 |
| charge 集氣中 | 寶藍 | 青、依 SP | 90% | SP 62% | 提示還差多少 |
| used 已用 | 鐵灰 | 不顯示 | 45% | 已使用 | 不反應 |

文字走翻譯鍵；招名沿用現有鍵。名牌的字由呼叫端給（精力不足等現行字樣照舊，外觀用 charge）。
`used` 目前戰鬥資料沒有獨立欄位：元件要支援，什麼時候傳由戰場組決定，沒有就不傳。

## 三之二、招名橫幅
| 何時出現 | 停多久 |
|---|---|
| 轉成可放的那一刻 | 1.6 秒後淡出 |
| 長按 0.35 秒以上 | 按著就顯示，放開收起，**不發動** |
| 發動時 | 現有演出已有招名就不再疊一個；沒有才顯示 1.0 秒 |

- 位置：橫幅下緣在圓鈕上緣上方 8；水平對齊鈕中心，超出安全區就往內推（左右各留 16）。
- 寬＝字寬＋32，最小 120、最大 240；字 18 css，最多兩行，仍超出才縮字（最小 14）。
- 底：`nameplate_ready` 九宮格（圖內邊距：左右 42、上 39、下 51 px），深紅金邊；字金色描邊。
- 不擋觸控；同時只有一條。由 `UiUltButton` 自己持有並蓋在鄰近元件上。

## 四、做法
- 版面數字放不 import cc 的純函式（給 d 或 state，回各層位置與大小）；只有元件 import cc。單元測試不開 Cocos。
- 節點可重複 update，不重建；換武將只換貼圖。
- 驗收：375×812、812×375 實拍，四階尺寸×五等階、奧義鈕三狀態與招名橫幅（中、英各一，英文挑最長的招名），和預覽圖並排交 UIUX。

## 五、接口
- 頭像框：**沿用現有 `ui/components/AvatarFrame.ts` 的接口**（建構、`render`、`setTap`、`resize`、`clear`、`AvatarFrameView` 都不改），只把內部 Graphics 畫法換成素材；`dim`、`nameOverlay` 照舊。呼叫端不用改。
- 奧義鈕：新增共用元件 `ui/kit/UiUltButton.ts`。吃 `{generalId, rarityTier, level, gender, state, gauge(0~1), name（橫幅用招名）, label（名牌字）, castBanner（發動時要不要由元件顯示招名；演出已有招名就傳 false）}`，只回點擊事件（長按在元件內處理）。`BattlePhoneHud` 由戰場組換上去。

## 六、要換掉的頭像框（依 origin/cloud/stack-1228-a 盤點）
**換內部就跟著換（已用 AvatarFrame）**：BattlePhoneHud、GeneralPickerSheet、LordInteractionPanel、YearReportPage、AcademyEnrollPage、AcademyFormationPage、LifeFindPage、OutingPanel。

**各自畫的，改用 AvatarFrame，舊畫法同一提交刪掉**：
| 檔 | 備註 |
|---|---|
| ui/core/LobbyPortraitHud.ts | 大廳主將頭像金環 |
| ui/scenes/LobbyScene.ts（約 3396、7680、7973） | 三處圓遮罩 |
| ui/core/PopupGeneralSpeaker.ts | 對話頭像金框 |
| ui/core/AvatarTalkBubble.ts | 對話泡頭像 |
| ui/kit/UiSpeech.ts | 共用對話泡；改一次全部受惠，先做 |
| ui/components/GeneralRingAvatar.ts | 換完整檔刪除（含旗標分支） |
| ui/components/GeneralNameTag.ts | 印章圓頭像 |
| ui/components/CeremonyPodiumView.ts | 領獎台 |
| ui/components/ResultPopupComposite.ts、VictoryResultComposite.ts | 戰報、勝敗；先跟戰場組說一聲 |

**不換**（地圖標記或特效，不是頭像框）：WorldMapCityLayer 城主臉、LifeStreetBigHead、LifeCityQHeadLayer、AcademyBurstScene。

順序：素材＋AvatarFrame 內部 → UiSpeech → UiUltButton → 其餘各頁。盤點沒逐一量尺寸，換的時候就近取四階。
