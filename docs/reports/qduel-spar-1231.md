# 玩家切磋 ?qduel=1 接線與結算 (qduel-spar-1231)

## 結果
大街圓形選單「切磋」在 ?qduel=1 下可玩：選模式（認真／點到為止）→ 派己方武將 → 對方接受或拒絕 → Q 頭演出 → 結果彈窗。道場入口未接。

## 友好收手一律平手（已重現，待總PM確認）
- DuelSim 原判定（20,000 seed）：強vs弱 平手 99.8%；同強 100%；張飛vs關羽 100%。
- DuelSpar 新規則（先把對方打到收手線者勝；無命中才平手）：強vs弱 a 100%／b 0%／平 0%；同強 a 49.5%／b 50.5%／平 0%；張飛vs關羽 a 30.8%／b 69.2%／平 0%。
- DuelSim 未改。測試：強者勝率 >150/200、平手 ≤5%。

## 接受與次數
- 接受率＝對方對己方友誼/100＋checkDuelInvite 修正（輕傷 −20%、演武場 +20%），夾在 0～1，用 seed 擲骰。拒絕：不扣次數、不結算，顯示拒絕文字。
- 次數用 GameSession.consumeDuelInteraction（新增，與閒置互動共用額度）；季序 currentSeasonIndex（新增）。

## 受傷與寫回
- 友好受傷：life-duel.json sparFriendlyInjuryChance＝0（待裁示；派工稿的 10% 與 QLIFE-01 6.4.1 衝突）。
- 寫回：沒有寫回通道，結果只看勝負（文字已照實寫）。
- 好感：本版不加（上限 20 找不到；現行 life_auto_greet 未動）。信物：不發。

## 新增／修改（patch 11 檔）
- core/life/duel/DuelSpar.ts、DuelSparFlow.ts（純邏輯流程，注入 view）
- ui/life/cocos/DuelSparPanel.ts（ui/kit 彈窗、DuelStageView 共用一份、播完隱藏）、DuelSparTextZh.ts（繁中後備）
- ui/life/cocos/LifeCityMapPanel.ts（?qduel=1 才掛入口）、LifeRadialMenuHost.ts（可選 onDuelSpar）
- core/managers/GameSession.ts（consumeDuelInteraction、currentSeasonIndex）
- i18n-requests/qduel-spar-1231.json（21 鍵，validator OK）
- tests/LifeDuelSpar.test.ts（10 項）、tests/LifeDuelSparFlow.test.ts（5 項，假 view 走完全流程）

## 驗證
- tsc -p tsconfig.test.json --noEmit：0 錯。
- 聚焦：LifeDuelSpar 10/10、LifeDuelSparFlow 5/5、LifeDuel 16/16、I18nMissingKeys 4/4、UiSelfDrawGuard 4/4。
- docs/patches/qduel-spar-1231a.patch 對乾淨 r13 git apply --check 通過。

## 缺口
- 道場頁入口未接；對手須在名冊內（他國武將不在名冊則不開）；選將列表最多 8 人、無翻頁。
- 面板 destroy 未掛到場景銷毀；演出用預設頭像。

## 自查
① 有得選：是（模式、己方武將）② 有回應：是（拒絕、結果彈窗）③ 接得上：部分（大街已接，道場未接）④ 可以調：是（life-duel.json 係數、DuelSpar 規則）
