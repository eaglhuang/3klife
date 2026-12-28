# ① 補走結果（fbad04cdd9＋r13＋fix-r13）
沒有發現當掉、掉資料或走不下去，所以沒有增量補丁。本輪沒改產品碼，也沒重跑全套。

## 孫輩（zzGrand.ts，讀 60 年存檔 saves/full-bag.json；沒有造任何資料）
- 第二代 57～60 歲結親生 3 個孫輩；換季到 16 歲。父母 65 歲強制退役，教官卡 6 張中有 5 張。
- 入學：先祖 6 人，先祖教官卡排最前並預選（含祖輩）。
- 一人結業（C）→ 可出戰 → 當主將、createGeneral、recordBattle 記到戰績。上陣這場是直接記 player-win，沒跑回合。
- 孫輩沒有傳承奧義、沒有 ultimateSlots。

## 培育覺醒奧義（zzUlt.ts，讀 y2 存檔）
造了兩樣：給一名張飛之女綠因子 gene_shout Lv5（4 子中沒人自然對得上）；戰場 SP 灌滿。
- 培育 36 回合覺醒 ult-zhang-fei-1；武將頁 buildSkills 顯示「當陽怒吼」（model 層，畫面像素沒看）。
- 培育畢業後仍是「not-graduated」，要再進學府（markNeedsAcademy，設計如此），共用掉 2 張入學令。26.5 歲可入學。
- 學府畢業、存讀檔後奧義仍在。
- 戰場：奧義鈕有「當陽怒吼」、非灰；triggerPlayerBattleSkill 在第 2 回合（場上有敵軍）回傳 true、SP 歸零。開場沒敵軍時回 false。敵軍 HP 未變，暈眩等效果沒逐項驗。

## 順帶事實（未改）
- 順序只能「先培育、後學府」：學府先畢業會寫 graduationRating，培育回 already-graduated，之後永遠不會覺醒。已併入 worksites 第 5 題（讀碼推論）。
