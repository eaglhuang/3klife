# 缺立繪敵將改用本人 Q 版圖（0a148d3311，worktree wt-zn，底 cloud/stack-1228-b，未 push）
規則：敵方主將沒有 Spine（或載不起來）時，替身先用本人 _chibi；還在載、清單沒有、載失敗都用 generic。我方、小兵、Spine 只是還在載的敵將不變。
染色／翻面／高度（230×0.7）沿用；寬依本人圖比例（dian_wei、ma_chao 近正方，比替身寬約一倍）。
A 只有 _chibi（格上＋場邊都改，11）：ding_furen lai_ying_er pan_shu tang_ji xiahou_hui xu_yun_qi xue_lingyun zhang_chang_pu zhang_ning zhao_furen_wu zou_shi
B 有立繪／頭像、無 Spine（26）：場邊預設不用站牌，原顯示 generic、現改本人 chibi；格上仍是站牌（僅載入中短暫改）。
  bao_san_niang bu_lian_shi cai_yan cao_cao cao_hua cao_jie dian_wei dong_bai gan_ning guo_nu_wang hua_man huang_zhong liu_bei
  ma_chao pang_tong sun_lu_ban sun_lu_yu sun_quan xiahou_dun xiahou_shi yu_jin zhang_chun_hua zhang_he zhang_liao zhen_ji zhou_yu
另：有 Spine 的 8 將（趙雲 張飛 關羽 呂布 大喬 諸葛亮 太史慈 司馬懿）只有 Spine 載失敗時才改。
染紅（離線用 PIL 相乘看過全部圖，沒有壞掉）：白衣／銀髮轉粉（zhen_ji da_qiao zhuge_liang xiahou_shi 等），綠衣變暗偏橄欖（guan_yu liu_bei pang_tong）；generic 本來也如此。
驗證：tsc 0 錯；UnitChibiPlaceholder 11 過、拿掉接線會紅；引用 UnitRenderer 的套件共 30 個全過。格上接線只有原始碼比對測試。
沒驗到：實機截圖（大小、翻面後面向、武器左右反、寬圖是否壓到鄰格）；清單載入與圖檔釋放的實機行為。

> 底 04319f7eb0；套用順序 zhangning-chibi → yellow-turban-food。合併全測 23046 過／1 紅（底頭既有：框圖檔案守門）／4 略。格上主將仍先用立繪站牌，本人 Q 版圖只在站牌載入中或載不到時出現；場邊主將預設改用本人 Q 版圖。
