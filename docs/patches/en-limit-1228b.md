# 英文 maxWidth 太小 298 鍵處理表

- 放寬＝只改 i18n-requests 的 maxWidth；改縮字＝放寬 maxWidth，另改版面碼；沒動＝maxWidth 不變。
- 合計：放寬 198、改縮字 41、沒動 59。另 ui.epiphany.yes 2→3（不在 298 內；「學／Learn」鈕）。
- maxWidth 是全語系共用的翻譯預算（checker 只拿它比 zhTW 與 sidecar 譯文），執行期不讀它，中文字串沒改、版面不變；改縮字的換行只在字串不含中日韓字時啟用。
- 版面判定是讀版面碼加字寬估算（ASCII 約 0.5～0.58 em），沒有實機截圖。倍數是相對原字級。
- 不需改學府四類檔（AcademyMobile*、AcademyLessonTimeline、AcademySessionPage、AcademyWideSessionLayout）。

| 鍵 | 結果 | maxWidth | 原因 |
|---|---|---|---|
| `life.horse.captured` | 放寬 | 14→21 | 馬市卡片內文換行＋SHRINK，兩到五行放得下 |
| `life.horse.failed` | 放寬 | 14→24 | 馬市卡片內文換行＋SHRINK，兩到五行放得下 |
| `life.horse.no_clue` | 放寬 | 27→45 | 馬市卡片內文換行＋SHRINK，兩到五行放得下 |
| `life.horse.tier_low` | 放寬 | 23→47 | 馬市卡片內文換行＋SHRINK，兩到五行放得下 |
| `life.stable.empty` | 放寬 | 28→52 | 馬廄內文換行＋SHRINK |
| `mentorline.cai_yan.reason` | 沒動 | 18 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.cao_pi.reason` | 沒動 | 18 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.cao_zhi.reason` | 沒動 | 22 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.chen_qun.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.deng_ai.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.dian_wei.reason` | 沒動 | 20 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.diao_chan.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.gan_ning.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.guan_xing.reason` | 沒動 | 18 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.guan_yin_ping.reason` | 沒動 | 20 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.guo_jia.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.huang_yue_ying.reason` | 沒動 | 21 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.huang_zhong.reason` | 沒動 | 20 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.jia_xu.reason` | 沒動 | 22 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.jiang_wei.reason` | 沒動 | 18 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.liu_bei.reason` | 沒動 | 21 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.lu_meng.reason` | 沒動 | 21 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.lu_su.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.pang_tong.reason` | 沒動 | 22 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.sima_shi.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.sima_yi.reason` | 沒動 | 22 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.sun_ce.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.sun_jian.reason` | 沒動 | 22 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.sun_quan.reason` | 沒動 | 21 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.taishi_ci.reason` | 沒動 | 21 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.wei_yan.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.xiahou_dun.reason` | 沒動 | 23 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.xu_shu.reason` | 沒動 | 22 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.xu_zhu.reason` | 沒動 | 22 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.xun_you.reason` | 沒動 | 22 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.yuan_shao.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.zhang_bao.reason` | 沒動 | 18 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.zhang_fei.reason` | 沒動 | 18 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.zhang_jue.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.zhao_yun.reason` | 沒動 | 26 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.zhou_tai.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.zhou_yu.reason` | 沒動 | 19 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.zhuge_jin.reason` | 沒動 | 21 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `mentorline.zhuge_liang.reason` | 沒動 | 23 | 師承原因目前沒有任何畫面顯示（GeneralMentorLine 只顯示老師名），無版面可判定 |
| `world.map.anim.stamp.drought` | 放寬 | 1→2 | 天災字樣無固定框，不會裁切 |
| `world.map.anim.stamp.flood` | 放寬 | 1→3 | 天災字樣無固定框，不會裁切 |
| `world.map.anim.stamp.harvest` | 放寬 | 1→3 | 天災字樣無固定框，不會裁切 |
| `world.map.anim.stamp.locust` | 放寬 | 1→2 | 天災字樣無固定框，不會裁切 |
| `world.map.anim.stamp.plague` | 放寬 | 1→2 | 天災字樣無固定框，不會裁切 |
| `battle.ally.arrived_lanes` | 放寬 | 20→22 | 戰報列自動換行增高 |
| `season_show.kind.city_attacked` | 放寬 | 5→7 | 季報秀卡片／標題單行 SHRINK，470 寬放得下 |
| `season_show.kind.general_captured` | 放寬 | 5→6 | 季報秀卡片／標題單行 SHRINK，470 寬放得下 |
| `season_show.kind.general_died` | 放寬 | 5→6 | 季報秀卡片／標題單行 SHRINK，470 寬放得下 |
| `season_show.kind.other` | 放寬 | 5→6 | 季報秀卡片／標題單行 SHRINK，470 寬放得下 |
| `season_show.kind.price_surge` | 放寬 | 5→6 | 季報秀卡片／標題單行 SHRINK，470 寬放得下 |
| `season_show.reveal.confirmed` | 放寬 | 10→13 | 卡片與對話泡 原本就有 SHRINK 自動縮字，原字級或兩行內放得下 |
| `season_show.talk.insult.0.0` | 放寬 | 11→13 | 卡片與對話泡 原本就有 SHRINK 自動縮字，原字級或兩行內放得下 |
| `season_show.talk.insult.0.1` | 放寬 | 12→14 | 卡片與對話泡 原本就有 SHRINK 自動縮字，原字級或兩行內放得下 |
| `season_show.talk.insult.1.0` | 放寬 | 12→15 | 卡片與對話泡 原本就有 SHRINK 自動縮字，原字級或兩行內放得下 |
| `season_show.talk.peace.0.0` | 放寬 | 17→20 | 卡片與對話泡 原本就有 SHRINK 自動縮字，原字級或兩行內放得下 |
| `season_show.talk.peace.1.0` | 放寬 | 10→11 | 卡片與對話泡 原本就有 SHRINK 自動縮字，原字級或兩行內放得下 |
| `season_show.talk.persuade.0.1` | 放寬 | 12→14 | 卡片與對話泡 原本就有 SHRINK 自動縮字，原字級或兩行內放得下 |
| `ui.academy.school_event.school_rnd_13.desc` | 放寬 | 40→54 | 事件頁情境 uxFitText 換行，下限 16，放得下 |
| `ui.academy.school_event.school_rnd_15.desc` | 放寬 | 40→59 | 事件頁情境 uxFitText 換行，下限 16，放得下 |
| `ui.academy.school_event.school_rnd_17.desc` | 放寬 | 40→60 | 事件頁情境 uxFitText 換行，下限 16，放得下 |
| `ui.academy.school_event.school_rnd_20.desc` | 放寬 | 40→51 | 事件頁情境 uxFitText 換行，下限 16，放得下 |
| `ui.academy.school_event.school_rnd_25.desc` | 放寬 | 40→47 | 事件頁情境 uxFitText 換行，下限 16，放得下 |
| `ui.academy.school_event.school_rnd_25.title` | 放寬 | 8→12 | 事件頁標題 fitLine 單行，下限 16，放得下 |
| `ui.academy.school_event.school_rnd_26.desc` | 放寬 | 40→49 | 事件頁情境 uxFitText 換行，下限 16，放得下 |
| `ui.academy.school_event.school_rnd_27.desc` | 放寬 | 40→56 | 事件頁情境 uxFitText 換行，下限 16，放得下 |
| `ui.academy.school_event.school_rnd_28.desc` | 放寬 | 40→43 | 事件頁情境 uxFitText 換行，下限 16，放得下 |
| `ui.academy.school_event.school_rnd_30.desc` | 放寬 | 40→57 | 事件頁情境 uxFitText 換行，下限 16，放得下 |
| `ui.academy.school_event.school_rnd_31.desc` | 放寬 | 40→49 | 事件頁情境 uxFitText 換行，下限 16，放得下 |
| `ui.academy.school_event.school_rnd_32.title` | 放寬 | 8→11 | 事件頁標題 fitLine 單行，下限 16，放得下 |
| `ui.portrait.rotate.hint` | 放寬 | 18→21 | 轉向提示 900 寬內一行放得下（戰鬥版字級為寬度 4.2%，也放得下） |
| `life.play.painting2.zone` | 改縮字 | 7→13 | 150 寬標籤單行只剩 0.46 倍；英文改兩行框高 60，約 0.83 倍 |
| `life.street.act.default.r1` | 改縮字 | 18→31 | 彈窗回話列 312 寬單行只剩約 0.35 倍；英文換行（框高 120 夠三行）原字級 26 |
| `life.street.act.mkt_bookshop.r1` | 改縮字 | 18→34 | 彈窗回話列 312 寬單行只剩約 0.35 倍；英文換行（框高 120 夠三行）原字級 26 |
| `life.street.act.mkt_clinic.r2` | 改縮字 | 18→31 | 彈窗回話列 312 寬單行只剩約 0.35 倍；英文換行（框高 120 夠三行）原字級 26 |
| `life.street.act.mkt_gamble.r1` | 改縮字 | 18→20 | 彈窗回話列 312 寬單行只剩約 0.35 倍；英文換行（框高 120 夠三行）原字級 26 |
| `life.street.act.mkt_inn.r1` | 改縮字 | 18→29 | 彈窗回話列 312 寬單行只剩約 0.35 倍；英文換行（框高 120 夠三行）原字級 26 |
| `world.frontier.recent.invade` | 放寬 | 2→4 | 城市資訊卡依最寬行縮字且有下限，放得下 |
| `world.frontier.recent.peace` | 放寬 | 2→6 | 城市資訊卡依最寬行縮字且有下限，放得下 |
| `world.frontier.recent.prefix` | 沒動 | 2 | 近況行用 recent.line 組句，這個鍵沒人讀 |
| `world.frontier.recent.raid` | 放寬 | 2→4 | 城市資訊卡依最寬行縮字且有下限，放得下 |
| `world.frontier.recent.repelled` | 放寬 | 3→7 | 城市資訊卡依最寬行縮字且有下限，放得下 |
| `world.frontier.recent.revolt` | 放寬 | 2→5 | 城市資訊卡依最寬行縮字且有下限，放得下 |
| `world.frontier.recent.tribute` | 放寬 | 2→7 | 城市資訊卡依最寬行縮字且有下限，放得下 |
| `life.street_shop.pick_skill` | 放寬 | 16→20 | 資訊窗內文先換行再縮字 |
| `life.practice.soloHint` | 改縮字 | 20→22 | 直屏場景台詞條單行約 0.88 倍；低於 0.8 倍時同一段程式會改兩行 |
| `life.practice.standIn` | 改縮字 | 20→26 | 直屏場景台詞條單行約 0.64 倍；英文改兩行原字級 |
| `save.restart.done` | 放寬 | 17→27 | 設定確認頁內文換行＋uxFitText，放得下 |
| `save.restart.fail.BACKUP_FAILED` | 放寬 | 50→71 | 設定確認頁內文換行＋uxFitText，放得下 |
| `save.restart.fail.CLEAR_FAILED` | 放寬 | 28→53 | 設定確認頁內文換行＋uxFitText，放得下 |
| `save.restart.fail.NO_SAVE` | 放寬 | 15→29 | 設定確認頁內文換行＋uxFitText，放得下 |
| `save.restart.working` | 放寬 | 8→13 | 設定確認頁內文換行＋uxFitText，放得下 |
| `save.restore.confirm.body_nocur` | 放寬 | 43→62 | 設定確認頁內文換行＋uxFitText，放得下 |
| `save.restore.fail.BACKUP_INVALID` | 放寬 | 20→43 | 設定確認頁內文換行＋uxFitText，放得下 |
| `save.restore.fail.NO_BACKUP` | 放寬 | 10→15 | 設定確認頁內文換行＋uxFitText，放得下 |
| `save.restore.fail.RESTORE_FAILED` | 放寬 | 21→38 | 設定確認頁內文換行＋uxFitText，放得下 |
| `save.restore.working` | 放寬 | 8→12 | 設定確認頁內文換行＋uxFitText，放得下 |
| `life.practice.casual.hint` | 沒動 | 30 | 程式沒有讀這個鍵，無版面可判定 |
| `life.practice.casual.note` | 改縮字 | 30→49 | 結算註記單行約 0.65 倍；英文改兩行，約 0.8 倍以上 |
| `ui.season_digest.street_hint` | 沒動 | 18 | 程式沒有讀這個鍵，無版面可判定 |
| `domestic.line.alone.Brave.1` | 放寬 | 18→32 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.alone.Loyal.1` | 放寬 | 23→34 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.alone.Playful.1` | 放寬 | 17→33 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.alone.Wise.1` | 放寬 | 22→40 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.mid.Brave.1` | 放寬 | 14→30 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.mid.Loyal.1` | 放寬 | 18→27 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.mid.Playful.1` | 放寬 | 19→39 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.mid.Wise.1` | 放寬 | 17→37 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.strong.Brave.1` | 放寬 | 19→38 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.strong.Loyal.1` | 放寬 | 22→35 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.strong.Playful.1` | 放寬 | 19→39 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.strong.Wise.1` | 放寬 | 22→40 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.weak.Brave.1` | 放寬 | 21→31 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.weak.Loyal.1` | 放寬 | 24→35 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.weak.Playful.1` | 放寬 | 24→31 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.arms.weak.Wise.1` | 放寬 | 20→34 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.mid.Brave.1` | 放寬 | 16→26 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.mid.Loyal.1` | 放寬 | 18→26 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.mid.Playful.1` | 放寬 | 21→44 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.mid.Wise.1` | 放寬 | 12→27 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.strong.Brave.1` | 放寬 | 20→37 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.strong.Loyal.1` | 放寬 | 21→48 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.strong.Playful.1` | 放寬 | 23→40 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.strong.Wise.1` | 放寬 | 25→41 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.weak.Brave.1` | 放寬 | 22→42 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.weak.Loyal.1` | 放寬 | 24→28 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.weak.Playful.1` | 放寬 | 22→32 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.commerce.weak.Wise.1` | 放寬 | 24→33 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.mid.Brave.1` | 放寬 | 16→19 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.mid.Loyal.1` | 放寬 | 18→31 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.mid.Playful.1` | 放寬 | 17→30 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.mid.Wise.1` | 放寬 | 17→30 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.strong.Brave.1` | 放寬 | 21→31 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.strong.Loyal.1` | 放寬 | 21→36 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.strong.Playful.1` | 放寬 | 22→40 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.strong.Wise.1` | 放寬 | 23→31 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.weak.Brave.1` | 放寬 | 22→33 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.weak.Loyal.1` | 放寬 | 21→35 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.weak.Playful.1` | 放寬 | 24→33 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.diplomacy.weak.Wise.1` | 放寬 | 18→23 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.mid.Brave.1` | 放寬 | 16→29 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.mid.Loyal.1` | 放寬 | 23→46 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.mid.Playful.1` | 放寬 | 19→32 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.mid.Wise.1` | 放寬 | 20→40 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.strong.Brave.1` | 放寬 | 21→44 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.strong.Loyal.1` | 放寬 | 24→41 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.strong.Playful.1` | 放寬 | 21→42 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.strong.Wise.1` | 放寬 | 23→41 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.weak.Brave.1` | 放寬 | 22→32 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.weak.Loyal.1` | 放寬 | 22→34 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.weak.Playful.1` | 放寬 | 26→35 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.farming.weak.Wise.1` | 放寬 | 23→28 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.mid.Brave.1` | 放寬 | 16→20 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.mid.Loyal.1` | 放寬 | 16→26 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.mid.Playful.1` | 放寬 | 16→29 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.mid.Wise.1` | 放寬 | 16→27 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.strong.Brave.1` | 放寬 | 17→27 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.strong.Loyal.1` | 放寬 | 21→41 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.strong.Playful.1` | 放寬 | 23→41 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.strong.Wise.1` | 放寬 | 26→50 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.weak.Brave.1` | 放寬 | 24→36 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.weak.Loyal.1` | 放寬 | 25→37 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.weak.Playful.1` | 放寬 | 26→40 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `domestic.line.scouting.weak.Wise.1` | 放寬 | 18→25 | 選人列對話框換行＋SHRINK；含最長代入名字估算，橫屏最小 27、直屏最小 22（原 32，手機約 11px） |
| `ui.domestic.auto.desc` | 改縮字 | 15→37 | 單行會縮到 0.4～0.66 倍；英文改兩行（框高 60）後約 0.78 倍 |
| `ui.domestic.auto.title` | 放寬 | 4→8 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.magistrate.none` | 放寬 | 7→13 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.magistrate.title` | 改縮字 | 4→9 | 橫屏格子標題單行只剩 0.58 倍；英文改兩行（框高 112、上移到 12）約 0.82 倍；直屏與選人列單行 0.9 倍以上 |
| `ui.domestic.main.doneLineNoAmount` | 放寬 | 17→23 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.main.hint` | 放寬 | 15→23 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.pick.nobody` | 放寬 | 6→10 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.pick.status.academy` | 放寬 | 3→4 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.pick.status.captive` | 放寬 | 2→4 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.pick.status.childOnly` | 放寬 | 3→5 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.pick.status.current` | 放寬 | 2→4 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.pick.status.mentor` | 放寬 | 3→5 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.pick.whoOut` | 放寬 | 12→18 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.raise.empty.Wise` | 放寬 | 19→31 | 舉手條換行＋SHRINK，代入後兩行內，約 0.84 倍以上 |
| `ui.domestic.raise.self.Playful` | 放寬 | 20→23 | 舉手條換行＋SHRINK，代入後兩行內，約 0.84 倍以上 |
| `ui.domestic.raise.self.Wise` | 放寬 | 20→33 | 舉手條換行＋SHRINK，代入後兩行內，約 0.84 倍以上 |
| `ui.domestic.raise.why.fame` | 放寬 | 14→26 | 舉手條換行＋SHRINK，代入後兩行內，約 0.84 倍以上 |
| `ui.domestic.raise.why.food1` | 放寬 | 13→21 | 舉手條換行＋SHRINK，代入後兩行內，約 0.84 倍以上 |
| `ui.domestic.raise.why.food2` | 放寬 | 15→20 | 舉手條換行＋SHRINK，代入後兩行內，約 0.84 倍以上 |
| `ui.domestic.raise.why.gold` | 放寬 | 14→22 | 舉手條換行＋SHRINK，代入後兩行內，約 0.84 倍以上 |
| `ui.domestic.raise.why.goldAny` | 放寬 | 8→14 | 舉手條換行＋SHRINK，代入後兩行內，約 0.84 倍以上 |
| `ui.domestic.raise.why.troops1` | 放寬 | 13→23 | 舉手條換行＋SHRINK，代入後兩行內，約 0.84 倍以上 |
| `ui.domestic.reason.arms` | 放寬 | 6→10 | 代入選人列台詞，同 domestic.line（直屏最小 22） |
| `ui.domestic.reason.commerce` | 放寬 | 6→10 | 代入選人列台詞，同 domestic.line（直屏最小 22） |
| `ui.domestic.reason.diplomacy` | 放寬 | 8→19 | 代入選人列台詞，同 domestic.line（直屏最小 22） |
| `ui.domestic.reason.farming` | 放寬 | 6→11 | 代入選人列台詞，同 domestic.line（直屏最小 22） |
| `ui.domestic.task.commerce` | 放寬 | 2→4 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.task.diplomacy` | 放寬 | 2→5 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.task.farming` | 放寬 | 2→4 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.task.scouting` | 放寬 | 2→4 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.tile.assign` | 放寬 | 2→3 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.tile.noGovernor` | 放寬 | 4→8 | 格子／選人列標籤 原本就有 SHRINK 自動縮字，放得下或最低約 0.8 倍 |
| `ui.domestic.tile.suggested` | 放寬 | 2→4 | 緞帶 96 寬單行 SHRINK，最低約 0.7 倍 |
| `ui.domestic.toast.alreadyDone` | 放寬 | 7→12 | Toast 會自動換行 |
| `ui.domestic.toast.blocked` | 放寬 | 8→20 | Toast 會自動換行 |
| `ui.domestic.toast.full` | 放寬 | 13→19 | Toast 會自動換行 |
| `ui.domestic.toast.lost` | 放寬 | 17→34 | Toast 會自動換行 |
| `ui.gacha.result.tap_hint` | 放寬 | 18→24 | 橫屏 400×48 框換行＋SHRINK，約 0.8 倍；直屏不顯示 |
| `mission.def.DIP_ALLIANCE_NEIGHBOR.short` | 改縮字 | 20→40 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.DIP_HOSTAGE_RANSOM.short` | 改縮字 | 20→32 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.DIP_RIVAL_SUMMIT.short` | 改縮字 | 20→26 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.DOM_COMMERCE_02.short` | 改縮字 | 20→27 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.DOM_ELITE_02.short` | 改縮字 | 20→32 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.DOM_WELL_REPAIR.short` | 改縮字 | 20→35 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.ESP_FORGED_LETTER.short` | 改縮字 | 20→35 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.ESP_MARKET_SPY.short` | 改縮字 | 20→33 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.ESP_SPY_RING.short` | 改縮字 | 20→25 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.EXP_NORMAL_01.short` | 改縮字 | 20→37 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.MIL_ARMORY_DRILL.short` | 改縮字 | 20→32 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.MIL_BEACON_PATROL.short` | 改縮字 | 20→24 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.MIL_ELITE_01.short` | 改縮字 | 20→29 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.MIL_RECRUIT_SCOUT.short` | 改縮字 | 20→21 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.MIL_RIVER_WATCH.short` | 改縮字 | 20→30 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.ROM_LANTERN_FESTIVAL.short` | 改縮字 | 20→29 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `mission.def.ROM_MOON_POEM.short` | 改縮字 | 20→35 | 任務榜卡片原本換行縮字（約 0.8 倍）；詳情頁單行只剩約 0.55 倍，改兩行原字級 31 |
| `ui.mission.ux.intel_0` | 改縮字 | 17→27 | 情報提示單行只剩 0.62～0.76 倍；英文改兩行，最低約 0.8 倍 |
| `ui.mission.ux.intel_90` | 改縮字 | 17→25 | 情報提示單行只剩 0.62～0.76 倍；英文改兩行，最低約 0.8 倍 |
| `life.play.herbal2.hint` | 放寬 | 44→76 | 玩法說明卡換行縮字（下限 12 CSS px） |
| `life.play.carpentry2.hint` | 放寬 | 44→65 | 玩法說明卡換行縮字（下限 12 CSS px） |
| `ui.dispatch.hint` | 放寬 | 20→26 | 派遣頁 UxPainter SHRINK，最低約 0.83 倍 |
| `ui.dispatch.noOne` | 放寬 | 24→26 | 派遣頁 UxPainter SHRINK，最低約 0.83 倍 |
| `ui.dispatch.reward` | 放寬 | 9→12 | 派遣頁 UxPainter SHRINK，最低約 0.83 倍 |
| `ui.dispatch.sub` | 放寬 | 12→13 | 派遣頁 UxPainter SHRINK，最低約 0.83 倍 |
| `ui.mailbox.hint` | 放寬 | 28→38 | 信箱列／提示放得下（提示換兩行） |
| `ui.mailbox.kind.DEFY_LETTER` | 放寬 | 3→4 | 信箱列／提示放得下（提示換兩行） |
| `ui.mailbox.note.chronicleSub` | 放寬 | 10→17 | 信箱列／提示放得下（提示換兩行） |
| `ui.mailbox.why.COMPLAIN_IDLE` | 放寬 | 8→15 | 信箱列／提示放得下（提示換兩行） |
| `ui.yearEnd.lot.tube` | 沒動 | 2 | 抽籤後直屏小籤筒的簽牌只有約 25 單位寬，英文放不下也無法靠縮字保持可讀；需改版面或換短詞 |
| `ui.chronicle.gossip.Brave.0` | 改縮字 | 21→38 | 直屏單行只剩約 0.5 倍；英文改兩行，字級 13、最低約 12 |
| `ui.chronicle.gossip.Brave.1` | 改縮字 | 22→29 | 直屏單行只剩約 0.5 倍；英文改兩行，字級 13、最低約 12 |
| `ui.chronicle.gossip.Loyal.0` | 改縮字 | 21→27 | 直屏單行只剩約 0.5 倍；英文改兩行，字級 13、最低約 12 |
| `ui.chronicle.gossip.Loyal.1` | 改縮字 | 20→28 | 直屏單行只剩約 0.5 倍；英文改兩行，字級 13、最低約 12 |
| `ui.chronicle.gossip.Playful.0` | 改縮字 | 22→34 | 直屏單行只剩約 0.5 倍；英文改兩行，字級 13、最低約 12 |
| `ui.chronicle.gossip.Playful.1` | 改縮字 | 23→39 | 直屏單行只剩約 0.5 倍；英文改兩行，字級 13、最低約 12 |
| `ui.chronicle.gossip.Wise.0` | 改縮字 | 23→38 | 直屏單行只剩約 0.5 倍；英文改兩行，字級 13、最低約 12 |
| `ui.chronicle.gossip.Wise.1` | 改縮字 | 23→36 | 直屏單行只剩約 0.5 倍；英文改兩行，字級 13、最低約 12 |
| `ui.chronicle.named.mi_furen` | 改縮字 | 21→38 | 直屏單行只剩約 0.5 倍；英文改兩行，字級 13、最低約 12 |
| `ui.chronicle.named.zhang_fei` | 改縮字 | 23→41 | 直屏單行只剩約 0.5 倍；英文改兩行，字級 13、最低約 12 |
| `ui.chronicle.named.zhuge_liang` | 改縮字 | 22→35 | 直屏單行只剩約 0.5 倍；英文改兩行，字級 13、最低約 12 |
| `ui.chronicle.trend.dongzhuo` | 放寬 | 37→56 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.gongsunzan` | 放寬 | 28→44 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.kongrong` | 放寬 | 27→41 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.liubiao` | 放寬 | 27→38 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.liuzhang` | 放寬 | 34→44 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.lvbu` | 放寬 | 32→41 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.mateng` | 放寬 | 34→44 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.nanman` | 放寬 | 34→46 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.none` | 放寬 | 28→41 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.shu` | 放寬 | 37→45 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.sunjian` | 放寬 | 30→40 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.taoqian` | 放寬 | 29→43 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.wei` | 放寬 | 37→57 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.wu` | 放寬 | 30→47 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.chronicle.trend.yuan` | 放寬 | 35→50 | 天下大事框換行縮字（直屏最低約 14，下限 13） |
| `ui.settings.autoPause` | 放寬 | 8→10 | 設定頁文字 原本就有 SHRINK 自動縮字，最低約 0.9 倍 |
| `ui.settings.backup.sub` | 放寬 | 10→11 | 設定頁文字 原本就有 SHRINK 自動縮字，最低約 0.9 倍 |
| `ui.settings.import.where` | 放寬 | 20→25 | 設定頁文字 原本就有 SHRINK 自動縮字，最低約 0.9 倍 |
| `ui.settings.restart.sub` | 放寬 | 10→18 | 設定頁文字 原本就有 SHRINK 自動縮字，最低約 0.9 倍 |
| `ui.settings.restore.load` | 放寬 | 14→17 | 設定頁文字 原本就有 SHRINK 自動縮字，最低約 0.9 倍 |
| `ui.settings.restore.swap` | 放寬 | 14→18 | 設定頁文字 原本就有 SHRINK 自動縮字，最低約 0.9 倍 |
| `ui.newbie.guide.lobby.1` | 沒動 | 23 | newbie-guide.json 目前沒有程式載入，無版面可判定 |
| `ui.origin.opening.blacksmith.name` | 沒動 | 2 | origin-openings.json 目前沒有程式載入，無版面可判定 |
| `ui.origin.opening.carpenter.name` | 沒動 | 2 | origin-openings.json 目前沒有程式載入，無版面可判定 |
| `ui.origin.opening.healer.name` | 沒動 | 2 | origin-openings.json 目前沒有程式載入，無版面可判定 |
| `ui.origin.opening.healer.npc` | 沒動 | 2 | origin-openings.json 目前沒有程式載入，無版面可判定 |
| `ui.origin.opening.knight_errant.name` | 沒動 | 2 | origin-openings.json 目前沒有程式載入，無版面可判定 |
| `ui.origin.opening.merchant.name` | 沒動 | 2 | origin-openings.json 目前沒有程式載入，無版面可判定 |
| `ui.origin.opening.soldier.name` | 沒動 | 2 | origin-openings.json 目前沒有程式載入，無版面可判定 |
| `ui.season.transition.winter.10` | 沒動 | 12 | seasonTransitionLine 沒有任何呼叫端，無版面可判定 |
| `ui.yearEnd.lot.24.p1` | 放寬 | 4→6 | 籤詩換行 uxFitText，放得下 |
| `ui.deployForm.unit.MEDIC` | 放寬 | 2→3 | 布陣卡片 UxPainter SHRINK，只多 1 格 |
| `ui.deployForm.unit.SHIELD` | 放寬 | 2→3 | 布陣卡片 UxPainter SHRINK，只多 1 格 |
| `ui.deployForm.unit.SIEGE` | 放寬 | 2→3 | 布陣卡片 UxPainter SHRINK，只多 1 格 |
| `ui.shopHome.warehouse` | 放寬 | 2→3 | 倉庫入口標籤 SHRINK，放得下 |
| `ui.general.ux.locked` | 放寬 | 1→2 | PremiumButton 依寬度縮字，放得下 |
| `ui.academy.flow.enroll.need_token_season` | 放寬 | 26→31 | 入學頁提示換行，uxFitText 下限 11，放得下 |
| `ui.academy.frozen_modal.body` | 放寬 | 30→49 | 確認窗內文換行＋SHRINK，約 0.95 倍 |
| `academy.stat_delta.cap_stat` | 放寬 | 4→5 | 雷達圖小字無固定框，只比中文多約 1 格 |
| `battle.hud.morale_meter` | 放寬 | 2→3 | Rally 放得進 32 寬（字級 11） |
| `ui.hanchi.mark.shiming` | 沒動 | 2 | 荷池才藝會尚未接畫面，無版面可判定 |
| `ui.hanchi.skill.cha` | 沒動 | 1 | 荷池才藝會尚未接畫面，無版面可判定 |
| `ui.hanchi.skill.hua` | 沒動 | 1 | 荷池才藝會尚未接畫面，無版面可判定 |
| `ui.hanchi.skill.qin` | 沒動 | 1 | 荷池才藝會尚未接畫面，無版面可判定 |
| `ui.hanchi.skill.shu` | 沒動 | 1 | 荷池才藝會尚未接畫面，無版面可判定 |
| `ui.hanchi.skill.wu` | 沒動 | 1 | 荷池才藝會尚未接畫面，無版面可判定 |
| `ui.season_digest.daily` | 放寬 | 22→38 | 信箱信紙內文換行 uxFitText，放得下 |
| `ui.season_digest.offer` | 放寬 | 20→33 | 信箱信紙內文換行 uxFitText，放得下 |
| `tactic.name.tactic_tpl_zhao_yun_immortal` | 沒動 | 8 | 程式沒有讀 tactic.name.* 的地方，無版面可判定 |
| `ui.battle.end_turn.not_deployed_red` | 放寬 | 8→12 | 置中 Toast 自動換行 |
| `ui.general.stat.capped` | 放寬 | 1→2 | 數值後綴只多 1 格 |

底：cloud/stack-1228-b（套得上 a7d55c6ccf；全套跑在較早一版頭上：23457 過／1 紅 tally_frame_white）。換行縮字沒有新增測試，版面未實機看。
