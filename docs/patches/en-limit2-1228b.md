# 英文限寬放寬（第二支）1228b

清單：`git show 5b69967411:docs/i18n-reports/en-cannot-fit-1228.md`（74 鍵）。放寬 71、沒動 3。版面依程式碼判定，未實機看。

套用順序：cloud/stack-1228-b（a7d55c6ccf）→ cloud/B-intel 的 en-limit-1228b.patch → 本 patch。

縮字改動：底排支援槽名字與詳情卡名字／職稱（`BattleSupportRowComposite`，下限 minFontPx 10）、敵方軍師 chip（下限 65% 字級）先縮字，仍放不下才照舊截字加省略號；戰況面板軍師預報由 CLAMP 改 SHRINK。

學府四類檔：沒有需要改的。

| 鍵 | 結果 | 限寬 | 版面依據／原因 |
|---|---|---|---|
| `ui.portrait.menu.item.settings` | 放寬 | 3→4 | 直式大廳選單整列寬（makeLabel SHRINK）；更多頁字級有 fit |
| `ui.epiphany.yes` | 沒動 | 3 | 底上已是 3，Learn 寬 2.5 已放得下 |
| `orientation.demo.landscape` | 放寬 | 4→5 | 開發示範頁；底部按鈕最寬 360，字放得下 |
| `battle.strategist.unassigned` | 放寬 | 6→7 | 軍師摘要條換行並隨內容長高（RESIZE_HEIGHT） |
| `life.find.name.zhangbaoenemy` | 沒動 | 4 | 寬 12.5：同上，名牌縮字偏小。建議譯文改短 |
| `life.find.name.hefurenmei` | 沒動 | 6 | 寬 14：戰場名牌（186 寬、字 24、再縮 0.7）要縮到約一半，偏小；軍師 chip 到下限仍會截字。建議譯文改短 |
| `life.find.name.houzhanghuanghou` | 放寬 | 6→10 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.zhangliangenemy` | 放寬 | 4→6 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.wangshuang` | 放寬 | 4→6 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.angmuliushi` | 放寬 | 6→8 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.xianbeigongzhu` | 放寬 | 6→8 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.zhangchangpu` | 放寬 | 5→7 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.xuyunqi` | 放寬 | 5→7 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.huangquan` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.chengbing` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.zhangjue` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.zhangxian` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.yuanshang` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.zhangning` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.zhenjiang` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.wuhuangongzhu` | 放寬 | 6→8 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.shanyuenvshou` | 放寬 | 7→9 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.gongsunyuan` | 放寬 | 5→6 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.dongguiren` | 放寬 | 5→6 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.tengfanglan` | 放寬 | 5→6 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.jinhuansanjie` | 放寬 | 6→7 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.xiqianggongzhu` | 放寬 | 6→7 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.nanxiongnugongzhu` | 放寬 | 7→8 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.liuzhang` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.kongrong` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.panzhang` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.wangping` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.guanxing` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.caozhang` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.manchong` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.wanglang` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.zhangxiu` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.tianfeng` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.dongzhao` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.jiangwan` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.quancong` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.guanning` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.sunsheng` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.lingtong` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.pengyang` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.zhangbao` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.yanliang` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.jianyong` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.tianchou` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.zhangnan` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.fengshi` | 放寬 | 4→5 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.xuelingyun` | 放寬 | 5→6 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.gongsunzan` | 放寬 | 5→6 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.maohuanghou` | 放寬 | 5→6 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.quanhuijie` | 放寬 | 5→6 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.xiahoulingnv` | 放寬 | 6→7 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `life.find.name.jingaizhang` | 放寬 | 7→8 | 戰場名牌／立繪暫代名／載入頁／單挑／手機 HUD 已是 SHRINK，找人頁 SHRINK 換行；支援槽與軍師 chip 本次加縮字 |
| `prisonerDisposal.sub.imprison` | 放寬 | 13→17 | 選項副字框高 96、SHRINK 換行 |
| `world.map.card.province` | 放寬 | 2→4 | 城池說明卡欄位名，UxPainter SHRINK |
| `season_show.kind.city_captured` | 放寬 | 4→4.5 | 季末字卡與事件演出標題皆 SHRINK |
| `world.city.xianbeizhai` | 放寬 | 4→6 | 地圖城名是無固定框的 Label（避讓按字數估寬，偏寬估）；城池名單、說明卡 SHRINK／自動縮字 |
| `world.city.shanyuezhai` | 放寬 | 4→6 | 地圖城名是無固定框的 Label（避讓按字數估寬，偏寬估）；城池名單、說明卡 SHRINK／自動縮字 |
| `world.city.nanzhai` | 放寬 | 4→5.5 | 地圖城名是無固定框的 Label（避讓按字數估寬，偏寬估）；城池名單、說明卡 SHRINK／自動縮字 |
| `world.city.qiangying` | 放寬 | 4→5 | 地圖城名是無固定框的 Label（避讓按字數估寬，偏寬估）；城池名單、說明卡 SHRINK／自動縮字 |
| `world.frontier.xiongnu` | 放寬 | 3→3.5 | 地圖部族名是無固定框的 Label；資訊卡自動縮字 |
| `world.frontier.xianbei` | 放寬 | 3→3.5 | 地圖部族名是無固定框的 Label；資訊卡自動縮字 |
| `world.frontier.shanyue` | 放寬 | 3→3.5 | 地圖部族名是無固定框的 Label；資訊卡自動縮字 |
| `world.city.pengcheng` | 放寬 | 4→4.5 | 地圖城名是無固定框的 Label（避讓按字數估寬，偏寬估）；城池名單、說明卡 SHRINK／自動縮字 |
| `world.city.guangling` | 放寬 | 4→4.5 | 地圖城名是無固定框的 Label（避讓按字數估寬，偏寬估）；城池名單、說明卡 SHRINK／自動縮字 |
| `world.city.zhongshan` | 放寬 | 4→4.5 | 地圖城名是無固定框的 Label（避讓按字數估寬，偏寬估）；城池名單、說明卡 SHRINK／自動縮字 |
| `world.city.xiangping` | 放寬 | 4→4.5 | 地圖城名是無固定框的 Label（避讓按字數估寬，偏寬估）；城池名單、說明卡 SHRINK／自動縮字 |
| `world.city.jiangzhou` | 放寬 | 4→4.5 | 地圖城名是無固定框的 Label（避讓按字數估寬，偏寬估）；城池名單、說明卡 SHRINK／自動縮字 |
| `world.city.xiangyang` | 放寬 | 4→4.5 | 地圖城名是無固定框的 Label（避讓按字數估寬，偏寬估）；城池名單、說明卡 SHRINK／自動縮字 |
| `world.city.jiangling` | 放寬 | 4→4.5 | 地圖城名是無固定框的 Label（避讓按字數估寬，偏寬估）；城池名單、說明卡 SHRINK／自動縮字 |

套在 a7d55c6ccf＋en-limit-1228b 之上。全套 23613 過／4 紅：tally_frame_white 與 3 個缺圖類。版面只依程式判定。
