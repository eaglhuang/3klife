# 虎符主動戰法規格草案（1230）

路徑未註明者皆在 `assets/scripts/` 下。
依據：`docs/reports/tally-active-skill-1230.md`；原始碼以 `afb396dd18`（`origin/pkg/1229-a`）為準。本文件只是草案，不改程式。

## 通則

1. 施放者＝裝該虎符的部隊（名將專屬虎符也一樣），不是主將。派發器目前不收部隊：`battle/runtime/BattleSkillDispatcher.ts:633-638` 只拿部隊的陣營，實際施放者仍由 `casterGeneralOf`（`battle/runtime/BattleSkillDispatcher.ts:143-145`）回傳主將；要先改成以部隊施放（含部隊攻擊力與位置）才能照本表跑，否則範圍招會大量 no-target。
2. 時機＝部隊上場後，第一次出現合法目標時施放。合法目標依 targetMode：單體敵＝攻擊範圍內有存活敵軍；範圍（周圍 8 格）／直線（3 格）＝範圍內至少一名敵軍；反擊類（麒麟符）＝本場第一次有友軍被近戰攻擊。
3. 每場每張一次，施放後本場不再觸發。被動卡不適用。
4. 電腦敵軍同規則：敵方裝虎符的部隊，同樣條件施放。現況兩側都沒有呼叫端（`battle/controllers/BattleController.ts:2012` 只有定義，`assets/scripts` 內無其他呼叫），所以目前電腦也不會放。
5. 數量：目錄實算 40 張（`core/config/TallyCardCatalog.ts`：手寫 6＋規格 32＋裁定 2），報告寫的 41 多算了一張。規格 34 條扣掉「白馬」（以手寫白馬義從 `tiger-tally-bai-ma` 佔位，`core/config/TallyCardCatalog.ts:358-360`）與「梟姬」（手寫卡 `:296`）共 32，`:346-349` 跳過。殼（`BattleSkillProfiles.ts:801-812`）與懸空 id 由 `isBattleSkillImplemented`（`BattleSkillProfiles.ts:831`）擋下或放行，見表。

試算類別（表內「類」欄）：
- **類S**（單體傷害／單體效果）：名冊 `roster/y4.json`，關卡 T3／T5／T8（同報告），手牌指定該卡 1★；A（放手牌不觸發）與 B（放手牌＋觸發）同種子配對，每格 n≥300。指標：勝率差、放出率、首次放出回合、回合數。分辨 10 點約需每臂 330 場，分辨 5 點約需 1300 場。
- **類A**（範圍／直線／擊退／連結）：同類S，另加「敵前排 3 單位以上同線或同範圍」的關卡；加測 no-target 比例與每次施放擊中敵數。須先過通則 1，否則結果被 no-target 壓低。
- **類F**（友軍反擊／增益）：挑友軍會被近戰攻擊的關卡；指標：反擊觸發次數、友軍存活率、勝率。
- **殼**：不跑勝率。只做 smoke：施放回 `not-implemented`、不扣 SP／TP、不進執行器。效果定案後改 S／A／F。
- **懸空**：無 profile。先決定併入或補 profile，再跑。
- **被動**：不在本表試算，由 TallyPassive 測試覆蓋。

## 一覽表（40 張，依 TallyCardCatalog 排序）

| 戰法名（卡名 · tacticId · 來源行） | 誰放 | 何時放（合法目標） | 一場幾次 | 電腦怎麼用 | 效果 | 怎麼試算勝率 |
|---|---|---|---|---|---|---|
| 奔襲突破／鐵騎威懾（虎豹騎 · `tiger-tally-cavalry-shock` · TallyCardCatalog.ts:108，技能 `tiger-charge`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內 | 1 | 同通則 | 效果未實作（懸空：`tiger-charge` 無 profile，閘門放行、執行器查無規格）。卡面原文：第一輪未受阻可額外位移與傷害。與規格「虎豹」（`tally-charge`）重疊，建議併入後刪此卡，待定 | 不試（懸空）；併入後改類S |
| 堅陣不退／戰線錨定（陷陣營·手寫 · `tiger-tally-infantry-wall` · :146，技能 `shield-wall-slam`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內 | 1 | 同通則 | 效果未實作（懸空）。卡面原文：被迫迎擊時維持防線與反擊；部署於關鍵地塊時提高整排防守。與規格「陷陣」同名不同 id，待定保留哪張 | 不試（懸空） |
| 盾陣推進／拒止火力（大戟士 · `tiger-tally-shield-line` · :184，技能 `fortress-line`，目標模式 line） | 部隊 | 第一次有敵軍落在施放線上（線長待定） | 1 | 同通則 | 效果未實作（懸空）。卡面原文：維持盾牆前進壓縮射擊空間；抵近後削弱弓兵輸出。無規格對應，待定 | 不試（懸空） |
| 弩陣齊射／壓制掩護（連弩手 · `tiger-tally-archer-volley` · :222，技能 `volley-barrage`，目標模式 area） | 部隊 | 第一次有敵軍在範圍內（範圍待定） | 1 | 同通則 | 效果未實作（懸空）。卡面原文：短時間高密度箭雨；為前排創造推進窗口。與規格「元戎」重疊，待定 | 不試（懸空） |
| 騎射合一（白馬義從 · `tiger-tally-bai-ma` · :259，被動 `tiger-passive-bai-ma`） | 不適用（被動） | 部署即結算（戰鬥開始前，`battle/controllers/BattleController.ts:610`） | 不適用 | 同玩家 | 騎兵移動 +1，攻擊射程為弓兵射程（2 格）。規格殼 `tally-bai-ma-yi-cong` 無卡引用（孤兒） | 不在本表（被動） |
| 結姻連射（巾幗軍／梟姬符 · `tiger-tally-xiao-ji-fu` · :296，被動 `tiger-passive-jiao-ji`） | 不適用（被動） | 每次攻擊判定時 | 不適用 | 同玩家 | 與男性武將相鄰時，每次攻擊次數 +1。規格殼 `tally-xiao-ji` 無卡引用（孤兒） | 不在本表（被動） |
| 無視防禦（虎符：陷陣 · 陷陣營 · `tiger-tally-xian-zhen` · 規格:39，`tally-defense-pierce`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內（單體，前排優先） | 1 | 同通則 | 攻擊穿透 50% 防禦（profile：係數 1.0、str、穿透 0.5） | 類S |
| 精銳突擊（虎符：虎豹 · 曹魏虎豹騎 · `tiger-tally-hu-bao` · 規格:40，`tally-charge`） | 部隊 | 第一次有敵軍落在直線 3 格內（自動選 densest-line） | 1 | 同通則 | 衝鋒傷害 ×2（profile：chargeMultiplier 2.0，係數 1.0，直線 3 格，無距離衰減） | 類A（直線） |
| 山地特化（虎符：丹陽 · 丹陽精兵 · `tiger-tally-dan-yang` · 規格:41，`tally-dan-yang`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：山地移動 +2、攻擊 +20%。屬地形數值，建議改走被動，主動欄位待定 | 不試（殼） |
| 恐懼衝鋒（虎符：鐵騎 · 西涼鐵騎 · `tiger-tally-tie-qi` · 規格:42，`tally-tie-qi`） | 部隊 | 衝鋒命中時（待定） | 1 | 同通則 | 效果未實作。規格：衝鋒時周圍敵軍士氣 -20。建議：衝鋒命中後，周圍敵軍士氣 -20（範圍待定，走既有 morale 型） | 不試（殼） |
| 毒箭（虎符：無當 · 無當飛軍 · `tiger-tally-wu-dang` · 規格:43，`tally-poison-arrow`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內（單體） | 1 | 同通則 | 攻擊附帶持續中毒（profile：2 回合，每回合 dotMaxHpRatio 0.1）。注意：`core/systems/BattleSkillProfiles.ts:259` 註解寫 5%，數值為 10%，待核 | 類S（每回合中毒傷害另記） |
| 常山女（虎符：常山女 · 常山女騎 · `tiger-tally-changshan-nu` · 規格:44，`tally-changshan-nu`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：迴避 +30%、治療友軍能力。建議：迴避拆被動，治療另做主動，待定 | 不試（殼） |
| 藤甲（虎符：藤甲 · 藤甲兵 · `tiger-tally-teng-jia` · 規格:45，`tally-teng-jia`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：物理減傷 50%，但火攻 ×3。屬性型，建議改被動 | 不試（殼） |
| 攻城傷害 ×2、免疫恐懼（虎符：先登 · 先登死士 · `tiger-tally-xian-deng` · 規格:46，`tally-xian-deng`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：攻城傷害 ×2、免疫恐懼。免疫恐懼屬被動，攻城判定需先定義 | 不試（殼） |
| 突擊步兵（虎符：解煩 · 解煩軍 · `tiger-tally-jie-fan` · 規格:47，`tally-jie-fan`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：移動 +2、攻擊 +20%。屬性型，建議改被動 | 不試（殼） |
| 全隊魅力 +20、士氣不降（虎符：大喬 · 大喬親衛 · `tiger-tally-da-qiao` · 規格:48，`tally-da-qiao`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：全隊魅力 +20、士氣不降。戰場是否有「魅力」數值未確認，待定 | 不試（殼） |
| 水域特化（虎符：吳國 · 吳國水師 · `tiger-tally-wu-guo` · 規格:49，`tally-wu-guo`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：水域移動 +2、攻擊 +20%。屬性型，建議改被動 | 不試（殼） |
| 火計連環（虎符：都督 · 都督禁衛 · `tiger-tally-du-du` · 規格:50，`tally-fire-chain`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內（單體，前排優先） | 1 | 同通則 | 弩箭附帶標記，命中後引燃周圍草叢（profile：fire 標籤、hazardCross）。火計在雨／霧／雷暴禁用 | 類S；試算固定晴天，否則結果被天氣限制 |
| 恐懼光環（虎符：錦帆 · 錦帆游擊兵 · `tiger-tally-jin-fan` · 規格:51，`tally-jin-fan`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：周圍 1 格敵軍攻擊力下降；水上移動力與傷害增加。光環型，建議改被動 | 不試（殼） |
| 精銳護衛（虎符：白耳 · 白耳兵 · `tiger-tally-bai-er` · 規格:52，`tally-bai-er`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：剋制弓兵，替主將承傷，斷後時防禦 ×2。承傷需重導向，待定 | 不試（殼） |
| 連弩齊射（虎符：元戎 · 元戎弩兵 · `tiger-tally-yuan-rong` · 規格:53，`tally-yuan-rong`） | 部隊 | 第一次有敵軍在範圍內（範圍待定） | 1 | 同通則 | 效果未實作。規格：範圍傷害＋連擊，壓制步兵效率極高。建議：範圍傷害＋兩段（hitStageMultipliers），範圍與段數待定 | 不試（殼） |
| 巨型踐踏（虎符：南蠻 · 南蠻象兵 · `tiger-tally-nan-man` · 規格:54，`tally-nan-man`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：無視輕型步兵阻擋，攻擊附帶濺射傷害。建議：直線或相鄰格傷害＋濺射，待定 | 不試（殼） |
| 七進七出（龍膽符 · 常山龍騎 · `tiger-tally-long-dan` · 規格:57，`tally-long-dan`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：移動無視阻擋穿透障礙物，閃避後反擊。屬移動規則，待定 | 不試（殼） |
| 火燒連營（都督符 · 都督精弩 · `tiger-tally-du-du-fu` · 規格:58，`tally-du-du-fu`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內（單體） | 1 | 同通則 | 規格：普攻引燃目標及周圍 1 格。profile 不符：施放即燃燒目標 2 回合、每回合 3%，無周圍擴散（`core/systems/BattleSkillProfiles.ts:695-705`）。需先修 profile | 先修 profile，之後類S（另記燃燒傷害） |
| 威震華夏（忠義符 · 忠義鐵衛 · `tiger-tally-zhong-yi-fu` · 規格:59，`tally-wei-zhen-hua-xia`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內（單體） | 1 | 同通則 | 規格：首擊傷害 ×2，擊殺後回滿行動。profile 為「戰鬥第 1 回合傷害 ×2」（`core/systems/BattleSkillProfiles.ts:441`），與「首擊」語意待確認 | 類S（另記首擊與回合差異） |
| 長坂雄咆（當陽符 · 雷霆暴隊 · `tiger-tally-dang-yang-fu` · 規格:60，`tally-changban-root`） | 部隊 | 上場後第一次有敵軍在範圍內 | 1 | 同通則 | 規格：周圍敵軍恐懼並後退 1 格。profile 不符：`tally-changban-root` 是施放者自身定身 1 回合（`core/systems/BattleSkillProfiles.ts:184-190`）；`tally-changban-push` 是自身推開，都沒有對周圍敵軍施效果。需先修 | 先修 profile，之後類A |
| 百步穿楊（烈弓符 · 神射帥營 · `tiger-tally-lie-gong-fu` · 規格:61，`tally-hundred-steps`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內（單體，射程 +2） | 1 | 同通則 | 射程 +2，遠距目標爆擊 +50%。profile 的爆擊加成沒有距離門檻（`core/systems/BattleSkillProfiles.ts` 中 `critRateBonus: 0.5`），與「遠距」不符，待核 | 類S（另記遠距與近距爆擊率） |
| 強擊突刺（神威符 · 虎威神騎 · `tiger-tally-shen-wei-fu` · 規格:62，`tally-shen-wei`） | 部隊 | 第一次有敵軍落在直線 3 格內 | 1 | 同通則 | 衝鋒每格增加傷害，無視地形（profile：每格 +8%，上限 +40%，總倍率上限 1.8）。「無視地形」未見於 profile，待核 | 類A（直線） |
| 幼麒天算（麒麟符 · 天算禁軍 · `tiger-tally-qi-lin-fu` · 規格:63，`tally-counter-weak`） | 部隊 | 本場第一次有友軍被近戰攻擊（反應型，與通則 2 不同） | 1 | 同通則 | 反擊傷害加倍，附帶虛弱效果（profile：counterRatio 2、虛弱 1 回合、限近戰） | 類F |
| 裸衣決鬥（虎痴符 · 虎衛禁軍 · `tiger-tally-hu-chi-fu` · 規格:64，`tally-hu-chi`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：防禦減半，攻擊力翻倍。自身數值增益，待定 | 不試（殼） |
| 捨命護主（惡來符 · 鐵戟死士 · `tiger-tally-e-lai-fu` · 規格:65，`tally-e-lai`） | 部隊 | 同通則（待定） | 1 | 同通則 | 效果未實作。規格：替周圍友軍承傷，血低防高。承傷與白耳同類，待定 | 不試（殼） |
| 突襲止啼（止啼符 · 逍遙精騎 · `tiger-tally-zhi-ti-fu` · 規格:66，`tally-zhi-ti`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內（單體） | 1 | 同通則 | 對敵方後排兩列傷害 +50%。主動只做單體傷害，後排 ×1.5 由 TallyPassive 的 backRowDamage 結算（`core/systems/BattleSkillProfiles.ts` 註解） | 類S（目標需含後排單位） |
| 無雙亂舞（無雙符 · 并州狼騎 · `tiger-tally-wu-shuang-fu` · 規格:67，`tally-wushuang`） | 部隊 | 周圍 8 格內第一次有敵軍 | 1 | 同通則 | 範圍攻擊周圍 8 格並擊退（profile：AroundSelf，係數 1.0，擊退 1 格）。報告實測 no-target 六到八成，須先修通則 1 | 類A；先過通則 1 |
| 連環計（連環符 · 鳳雛軍 · `tiger-tally-lian-huan-fu` · 規格:68，`tally-link`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內（需 2 個敵軍在 1 格內才有效益） | 1 | 同通則 | 多個敵方單位受到的傷害同步（profile：連結半傷 0.5，半徑 1，最多 2 目標） | 類A（另記連結成立率） |
| 遺計定遼（奉孝符 · 鬼謀營 · `tiger-tally-feng-xiao-fu` · 規格:69，`tally-feng-xiao`） | 部隊 | 陣亡時觸發（非「第一次有目標」，待定） | 1 | 同通則（待定） | 效果未實作。規格：陣亡時引發全場敵軍混亂。屬陣亡觸發，需另定觸發條件，待定 | 不試（殼） |
| 鷹視狼顧（狼顧符 · 冥影衛 · `tiger-tally-lang-gu-fu` · 規格:70，`tally-lang-gu`） | 部隊 | 每回合（與「每場一次」衝突，待定） | 待定 | 同通則（待定） | 效果未實作。規格：每回合隨機使一名敵軍叛變。與通則 3 衝突，需另定次數 | 不試（殼） |
| 火神狩獵（火神符 · 烈火騎 · `tiger-tally-huo-shen-fu` · 規格:72，`tally-fire-god-hunt`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內（單體） | 1 | 同通則 | 騎乘巨獸，附帶火傷與擊退（profile：擊退 1 格，原格設火場，命中燃燒，不帶 fire 標籤故不受天氣限制） | 類S（另記火場格數） |
| 工甲連弩（工甲符 · 機關營 · `tiger-tally-gong-jia-fu` · 規格:73，`tally-gong-jia`） | 部隊 | 上場後第一次有存活敵軍在攻擊範圍內（單體） | 1 | 同通則 | 連擊時傷害提升，可穿透防禦（主動：係數 1.0、int；穿透 30% 與連擊增傷由 TallyPassive 結算） | 類S（A/B 分別記主動與被動貢獻） |
| 蠻勇（南蠻勇士·裁定 · `tiger-tally-nan-man-yong-shi` · 規格:91，殼 `tally-nan-man-yong-shi`） | 部隊 | 不適用（純數值） | 不適用 | 同通則 | 效果未實作（暫定）。規格：基礎攻防血較步兵高 10%，特殊戰法待定。純數值卡，主動不需要 | 不試；只驗數值與殼的 smoke |
| 豹突（南蠻豹騎·裁定 · `tiger-tally-nan-man-bao-qi` · 規格:92，殼 `tally-nan-man-bao-qi`） | 部隊 | 不適用（純數值） | 不適用 | 同通則 | 效果未實作（暫定）。規格：基礎攻防血較騎兵高 10%，特殊戰法待定 | 不試；只驗數值與殼的 smoke |

## 待確認（不影響表格）

- 目錄實算 40、報告 41：差在規格 33 vs 32（見通則 5）。報告引用的 `tally-active-skill-1230.md` 只在磁碟上，不在 `afb396dd18` 內，已依磁碟版核對內容。
- 目錄卡的 `targetMode` 與 `timing` 對規格 32 張都寫成 `self`／`start-of-battle`（`core/config/TallyCardCatalog.ts:442-445`），與 profile 不一致，派發時應以 profile 為準，需確認。
