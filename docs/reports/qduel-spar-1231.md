# 玩家切磋 ?qduel=1 接線與結算 (qduel-spar-1231，修正版)

## 結果
大街圓形選單「切磋」在 PREVIEW＋?qduel=1 下可玩：選模式→派己方（分頁）→對方接受或拒絕→真武將頭像演出（有名字）→結果彈窗。道場入口未接。

## 修正對照
1. 旗標：qDuelEnabled(PREVIEW, search)（core/life/duel/DuelSparFlow.ts），與其他預覽開關同寫法。
2. 銷毀：流程狀態在 SparFlowRunner，屬於 DuelSparPanel 實例。destroy() 會 reset、放掉待決彈窗與演出。呼叫點：LifeCityMapPanel.ts:169（close）、:200（onDestroy），皆經 disposeSpar()（:603）。測試：待決中 reset 後流程以 null 結束、可重開。
3. 無法開：startSpar 回 false（對手不在名冊或無可派武將）→ LifeRadialMenuHost 退回原本好感＋動畫。
4. 演出：DuelStageView 可選 avatars（shared/.../DuelStageView.ts），用 QHeadView.setAvatar 畫真 Q 頭；沒有 Q 頭圖的用彩色方塊，兩人名字寫在舞台上方。頭像用面板自己的池，還回時 clearFaceFrames。
5. 選將：每頁 6 人，上一頁／下一頁按鈕（sparPickPage 測試）。
6. 畫面文字：模式說明寫「這場不影響傷勢與好感」；結果寫「只看勝負，傷勢與好感未寫回」。

## 規則（沿前版）
- 友好：先把對方打到收手線者勝，無命中才平手（DuelSim 原判定：強vs弱平 99.8%；修正後 a 100%／平 0%；同強 49.5/50.5/平 0%；張飛vs關羽 a 30.8/b 69.2）。待總PM確認。DuelSim 未改。
- 接受率＝友誼/100＋checkDuelInvite 修正；拒絕不扣次數、不結算。
- 友好受傷係數 life-duel.json sparFriendlyInjuryChance＝0（待裁示）。寫回無通道；好感、信物不加不發。

## 新增／修改
- core/life/duel/DuelSpar.ts、DuelSparFlow.ts；ui/life/cocos/DuelSparPanel.ts、DuelSparTextZh.ts；LifeCityMapPanel.ts、LifeRadialMenuHost.ts；shared/presentation/duel/cocos/DuelStageView.ts（avatars）；GameSession.ts（consumeDuelInteraction、currentSeasonIndex）；life-duel.json；i18n-requests/qduel-spar-1231.json（24 鍵）；tests 兩檔。

## 驗證
- tsc -p tsconfig.test.json --noEmit：0 錯。
- 聚焦：LifeDuelSpar 10/10、LifeDuelSparFlow 8/8、LifeDuel 16/16、I18nMissingKeys 4/4、UiSelfDrawGuard 4/4（未跑全套）。
- docs/patches/qduel-spar-1231a.patch 對乾淨 r13 git apply --check 通過。

## 缺口
- 道場入口未接；對手須在名冊內（他國武將不開，退回原行為）。
- 演出與頭像未在遊戲內實機截圖驗證；destroy 呼叫點是靜態確認，未在場景切換實測。
- i18n「知道了」與既有鍵同字（validator WARN，未影響結果）。

## 自查
① 有得選：是　② 有回應：是　③ 接得上：部分（大街已接，道場未接）　④ 可以調：是（係數、友好規則都在 DuelSpar.ts 與 life-duel.json）
