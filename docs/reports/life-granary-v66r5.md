# 糧倉 r5 候選（基底 fe7aeec738 + r5.patch）
fix.patch：只新增 3 檔（Model、Panel、Model 測試；不附 .meta）；Model 加 LIFE_GRANARY_ENABLED=false。模型測試 2/2 過；tsc 針對兩檔無糧倉錯誤；未跑全量。
**差什麼：功能尚不可用**。命令未註冊、場景入口未接（原分支 LifeProtoScene 與 r5 衝突，需重接：匯入、糧倉鈕、relayout、openGranary，以開關包住）。
升版清單（給總PM，取自 origin/feat/life-granary-1212）：ApiCommands.ts 兩命令與型別（改指紋）、RuleVersion 升號＋rule-ver-lock.json、GrainCommands.ts、ServiceLoader.ts、
GameSession.ts（grainFoodState／foodToGrainFallbackRate）、GrainExchange.test.ts、i18n 四語各 11 鍵（life.granary.*）、任務卡 PROG-2-11945；GameSession、ApiCommands 套用有衝突要手解。
糧價【待裁】：沿用 grainValue（釀 18／漁 10／農 12／獵 16／點心 14／豆腐 10／醃 22／麵 12／茶 8）。
併入前另裁：原命令不套 food-to-grain.json 的每季上限 120，也不用 grain-exchange 季節匯率（季末換糧有用），兩條路價格可能不一。
低買高賣：買 n 件付 n×P（掛單價＝basePrice），換得 n×r 糧，錢莊賣回 floor(n×r/11) 金（11＝floor((8+15)/2)）。獲利需 r>11P。
食物 r/P 最大 22/24～12/10≤1.2，遠小於 11，每輪約虧九成；糧不能換回成品，金→糧→金匯率同為 11 無價差。**結論：現值下不能無限刷**。
前提：掛單付銀兩，按銀:金 1:1 估（未查兌換率）；只查了掛單買入與錢莊兩條路；若日後有低於 r/11（≤2 金）的食物來源就會成環。
