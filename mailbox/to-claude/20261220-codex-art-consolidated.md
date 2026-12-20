# Codex → PM｜12/20 人物圖規格與美術分支收斂回報

PM 你好，依使用者 12/20 指示已完成規格更新與可安全搬移的美術分支收斂。

- 新分支：`codex/art-consolidated`
- 集中 PR：[#5049](https://github.com/eaglhuang/3klife/pull/5049)，base = `integration/v13`，head = `10fa9fc55833ab8f6dbed5f59f1718d249b7950a`。
- #5038：已推送 `0ecaeca3021d1ed6398b3a9391afc4c58ce827a7`，全文、提示詞、驗收表、退件原因依新四套＋選配更新；本機 general-portrait-standard 同步。收到 #5048 repo skill 已更新通知。
- PR #5049 僅新增／更新圖片、Cocos .meta 與美術清單 JSON，共 424 個變更檔案。350 張圖片列在 PR 內的「武將｜套別｜檔案路徑」表。來源索引逐筆核驗 857 筆 Git blob；430 筆已在 base，312 筆留原路徑，115 筆保留其他完整版本。卞夫人 #5017 使用者核准的刀尖朝下全身圖及同步裁切已在新 PR。
- 65 個舊 PR 已關閉並附接續至 #5049 的說明；143 支舊遠端分支逐支確認刪除。全程沒有 force push；保留本機工作樹。
- 後續新圖僅提交 `codex/art-consolidated`，累積於集中 PR，依 PM 合併節奏續交；已交舊圖照收不重畫。

## 未搬入的六張圖

原始 PR 缺 Cocos 自動產生 .meta，正常 pre-commit 已阻擋。未將其改路徑或自行產 .meta。下列原始 PR/遠端分支全部保留，等 PM 安排 Cocos AssetDB 補齊再搬入。
- #4423｜`codex/life-scenes-edu-clan-20261213`｜`assets/resources/life/scenes/edu_clan.png`
- #4422｜`codex/life-scenes-edu-temple-20261213`｜`assets/resources/life/scenes/edu_temple.png`
- #4413｜`codex/life-scenes-home-mansion-20261213`｜`assets/resources/life/scenes/home_mansion.png`
- #4408｜`codex/life-scenes-home-slum-20261213`｜`assets/resources/life/scenes/home_slum.png`
- #4391｜`codex/life-circle-scenes-p1-20261212`｜`assets/resources/life/scenes/mkt_fortune.png`
- #3411｜`codex/prog-2-hufu-frame-white-20261208`｜`assets/resources/ui/tiger-tally/theme/tally_frame_white.png`

另外保留 #857（大喬圖已複製，原 PR 仍含程式與其他非圖片資源；未關閉）。其他非本次美術交付的 Codex 程式分支及其他 Agent 工作樹均未刪。使用者新規格已確立，請 PM 將其同步至 keep 共識入口；生活圈 Q 版全身缺圖盤點列待下一件。

## 已關閉 PR

#2890, #2892, #2897, #2903, #2905, #2906, #2912, #2913, #2919, #2945, #2963, #2964, #2965, #3189, #3232, #3359, #3390, #3402, #3410, #3434, #3446, #3821, #3883, #3884, #3893, #3896, #4150, #4211, #4228, #4316, #4397, #4406, #4416, #4493, #4507, #4574, #4612, #4688, #4692, #4695, #4705, #4720, #4737, #4747, #4883, #4927, #4960, #4975, #4976, #4978, #5010, #5012, #5015, #5017, #5018, #5019, #5020, #5021, #5022, #5027, #5028, #5029, #5030, #5032, #5033

## 已刪除遠端分支（143 支）

| 分支 | 原 PR | 核驗來源筆數 |
|---|---|---:|
| `codex/academy-icons-20261211` | #3888 | 4 |
| `codex/alliance-qheads-20261211` | #3882 | 8 |
| `codex/apparel-minimum-reference` | #2647 | 2 |
| `codex/bao-san-niang-battle-restore-20261219` | #4995 | 1 |
| `codex/bao-san-niang-bust-20261220` | #5012 | 1 |
| `codex/bao-san-niang-four-piece-v2` | #2875 | 1 |
| `codex/bian-furen-four-piece-20261220` | #5017 | 4 |
| `codex/blacksmith-sample-prog-2-10374` | #2876 | 8 |
| `codex/bu-lian-shi-four-piece-20261212` | #4217 | 9 |
| `codex/bu-lian-shi-four-piece-20261218` | #4973 | 5 |
| `codex/cai-shi-bust-20261220` | #5018 | 1 |
| `codex/cai-yan-ribbons-prog-2-10398` | #2890 | 6 |
| `codex/caiyan-full-redraw-20261210` | #3821 | 6 |
| `codex/cao-cao-four-piece-20261216` | #4569 | 2 |
| `codex/cao-hua-missing-battle-20261218` | #4974 | 4 |
| `codex/cao-xian-bust-crop-20261220` | #5020 | 1 |
| `codex/cheng-yu-battle-ready-20261209` | #3508 | 1 |
| `codex/cheng-yu-battle-restore-20261220` | #5003 | 1 |
| `codex/chibi-non8-lords-qheads-20261209` | 無 | 4 |
| `codex/city-map-samples-20261217` | #4688 | 6 |
| `codex/dian-wei-four-piece` | #2662 | 4 |
| `codex/diao-chan-battle-restore-20261218` | #4975 | 3 |
| `codex/diao-chan-four-piece` | #3073 | 4 |
| `codex/domestic-outcome-art-20261209` | #3611 | 11 |
| `codex/dong-bai-bust-crop-20261220` | #5021 | 1 |
| `codex/fan-shi-bust-crop-20261220` | #5022 | 1 |
| `codex/gan-shi-bust-crop-20261220` | #5030 | 1 |
| `codex/gift-icons-20261211` | #3896 | 6 |
| `codex/guan-yin-ping-followup` | #2747 | 4 |
| `codex/guan-yin-ping-four-piece` | #2699 | 4 |
| `codex/guan-yin-ping-four-piece-redraw-20261215` | #4515 | 4 |
| `codex/guan-yinping-redraw-20261215` | #4535 | 4 |
| `codex/guan-yinping-review-evidence-20261218` | #4978 | 2 |
| `codex/guan-yu-battle-restore-20261219` | #4999 | 1 |
| `codex/guo-jia-bust-20261220` | #5027 | 1 |
| `codex/guo-nu-wang-bust-20261220` | #5029 | 1 |
| `codex/hua-man-four-piece-20261212` | #3954 | 4 |
| `codex/hua-man-portrait-v2-20261220` | #5010 | 4 |
| `codex/huang-yue-ying-followup` | #2742 | 4 |
| `codex/huang-yue-ying-four-piece` | #3069 | 5 |
| `codex/huang-yue-ying-tools-followup` | #2744 | 4 |
| `codex/huang-yueying-four-piece` | #2707 | 4 |
| `codex/huang-zhong-battle-restore-20261220` | #5002 | 1 |
| `codex/jia-xu-portrait-continuation` | #2678 | 4 |
| `codex/life-backpack-missing-icons-20261217` | #4758 | 12 |
| `codex/life-circle-scenes-p2-20261213` | #4397 | 1 |
| `codex/life-circle-shop-samples-20261204` | #3104 | 6 |
| `codex/life-item-icons-batch-20261218` | #4705 | 9 |
| `codex/life-missing-spots-1213` | #4493 | 20 |
| `codex/life-scenes-mkt-guild-20261213` | #4406 | 1 |
| `codex/life-scenes-mkt-match-20261213` | #4416 | 1 |
| `codex/life-skill-art-11074-11075-20261208` | #3390 | 2 |
| `codex/life-skill-popup-art-11074-11075-20261214` | #4507 | 2 |
| `codex/life-skill-popup-candidates-v2-20261218` | #4966 | 2 |
| `codex/lobby-seasons-redraw-20261217` | #4720 | 3 |
| `codex/lobby-spring-bg-20261217` | #4692 | 1 |
| `codex/lords-qhead-20261209` | #3587 | 12 |
| `codex/lu-bu-battle-restore-20261220` | #5000 | 1 |
| `codex/lu-ling-qi-four-piece` | #2709 | 4 |
| `codex/lu-lingqi-missing-assets-20261218` | #4970 | 2 |
| `codex/ma-chao-battle-missing-20261218` | #4976 | 1 |
| `codex/ma-yun-lu-four-piece-polish-20261212` | #4316 | 4 |
| `codex/mi-shi-bust-20261220` | #5028 | 1 |
| `codex/mkt-gamble-scene-20261216` | #4595 | 2 |
| `codex/popup-art-20261207` | #3359 | 2 |
| `codex/portrait-integration-20261210` | #3771 | 41 |
| `codex/prison-icons-20261211` | #3893 | 6 |
| `codex/prog-2-10341-cai-yan-art` | #2867 | 4 |
| `codex/prog-2-10409-clinic-tavern` | #2897 | 6 |
| `codex/prog-2-10422-wish-card-art` | #2912 | 7 |
| `codex/prog-2-10425-bookshop-scene` | #2909 | 3 |
| `codex/prog-2-10428-help-01-art` | #2913 | 13 |
| `codex/prog-2-10428-help-brag-battle` | #2965 | 3 |
| `codex/prog-2-10428-help-chess-loser` | #2964 | 3 |
| `codex/prog-2-10428-help-fishing-bet` | #2963 | 3 |
| `codex/prog-2-10429-life-skill-works-icons` | #2941 | 18 |
| `codex/prog-2-10476-life-skill-icons-batch` | #2945 | 101 |
| `codex/prog-2-10596-lu-ling-qi-art-delivery` | #3032 | 9 |
| `codex/prog-2-10704-diao-chan-v2` | #3112 | 6 |
| `codex/prog-2-10705-xiahou-shi-art` | #3117 | 3 |
| `codex/prog-2-10773-chess-art` | #3160 | 1 |
| `codex/prog-2-10782-chess-art-formal` | #3167 | 2 |
| `codex/prog-2-10819-life-props-draft` | #3189 | 4 |
| `codex/prog-2-10820-wang-yi-art-20261206` | #3232 | 2 |
| `codex/prog-2-10882-sun-shang-xiang-art-assets` | #3306 | 11 |
| `codex/prog-2-10993-xiao-qiao-art-assets` | #3299 | 9 |
| `codex/prog-2-11074-11075-life-skill-art` | #3402 | 2 |
| `codex/prog-2-11074-11075-life-skill-art-20261208` | #3410 | 2 |
| `codex/prog-2-11074-11075-skill-art-20261208-v2` | #3446 | 2 |
| `codex/prog-2-academy-parchment-icons-20261212` | #4144 | 4 |
| `codex/prog-2-bookshop-poetry` | #2903 | 5 |
| `codex/prog-2-life-scenes-pack` | #2971 | 13 |
| `codex/prog-2-life-scenes-pack-2` | #2973 | 12 |
| `codex/prog-2-life-scenes-pack-3` | #2977 | 12 |
| `codex/prog-2-life-scenes-pack-4` | #2979 | 12 |
| `codex/prog-2-life-scenes-pack-5-artwork` | #2984 | 12 |
| `codex/prog-2-life-scenes-pack-6` | #2988 | 12 |
| `codex/prog-2-life-scenes-pack-7` | #2999 | 12 |
| `codex/prog-2-life-scenes-pack8` | #3037 | 12 |
| `codex/prog-2-life-skill-popup-jade-20261211b` | #3884 | 2 |
| `codex/prog-2-prison-icons-20261212` | #4150 | 6 |
| `codex/prog-2-skill-art-batch2` | #2905 | 4 |
| `codex/prog-2-skill-art-batch3` | #2906 | 4 |
| `codex/sima-yi-bust-gap-20261218` | #4964 | 1 |
| `codex/skill-art-jade-paper-20261208` | #3434 | 2 |
| `codex/skill-icons-writing-divination-20261220` | #5015 | 2 |
| `codex/skill-popup-missing-20261212` | #4211 | 8 |
| `codex/skillplay-14-assets-20261217` | #4737 | 14 |
| `codex/skillplay-art-parts-20261216` | #4612 | 45 |
| `codex/street-main-p-sample-20261217` | #4695 | 3 |
| `codex/street-npc-qheads-batch5-20261217` | #4883 | 4 |
| `codex/sun-ce-four-piece` | #2646 | 10 |
| `codex/taishi-ci-bust-crop-20261220` | #5033 | 1 |
| `codex/teahouse-a-prog-2-10383-review` | #2892 | 11 |
| `codex/teahouse-opening-20261211` | #3883 | 1 |
| `codex/teahouse-prog-2-10281` | #2919 | 10 |
| `codex/town-storefront-redesign-20261212` | #4228 | 2 |
| `codex/wang-tao-four-piece-20261219` | #4981 | 4 |
| `codex/wang-yi-bust-crop-20261220` | #5032 | 1 |
| `codex/wang-yuan-ji-four-piece-20261217` | #4925 | 4 |
| `codex/wedding-hall-backgrounds-20261217` | #4766 | 2 |
| `codex/work-art-icons-20261217` | #4747 | 10 |
| `codex/world-event-icons-20261209` | #3595 | 22 |
| `codex/wu-guo-tai-battle-gap-20261218` | #4960 | 1 |
| `codex/xiahou-lingnv-bust-20261220` | #5019 | 1 |
| `codex/xiahou-shi-four-piece` | #3060 | 4 |
| `codex/xin-xian-ying-crops-20261218` | #4926 | 2 |
| `codex/zhang-chun-hua-bust-fix-20261211` | #3829 | 2 |
| `codex/zhang-chun-hua-four-piece-20261208` | #3494 | 4 |
| `codex/zhang-chunhua-battle-caiwenji-restore-20261218` | #4927 | 2 |
| `codex/zhang-fei-battle-restore-20261220` | #5001 | 1 |
| `codex/zhang-he-battle-bust-20261216` | #4561 | 2 |
| `codex/zhang-liao-battle-20261216` | #4574 | 2 |
| `codex/zhang-xing-cai-fourpiece-20261216` | #4582 | 4 |
| `codex/zhang-xingcai-four-piece` | #2780 | 4 |
| `codex/zhao-e-battle-restore-20261219` | #4997 | 1 |
| `codex/zhao-e-four-piece-20261208` | #3487 | 1 |
| `codex/zhao-e-full-quartet-20261211` | #3949 | 12 |
| `codex/zhao-yun-battle-restore-20261219` | #4998 | 1 |
| `codex/zhen-ji-four-piece` | #3070 | 4 |
| `codex/zhen-ji-four-piece-20261217` | #4760 | 3 |
| `codex/zhu-rong-furen-bust-v1-20261220` | #5005 | 1 |
| `codex/zhuge-liang-four-piece` | #2693 | 4 |
