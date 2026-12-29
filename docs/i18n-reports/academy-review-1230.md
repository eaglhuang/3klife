# 學府 i18n 審查（分支 origin/pkg/1230-a，檔案 assets/resources/i18n/{zh-TW,en,ja}.json）

掃描 1850 鍵（ui.academy.* 與 academy.*；三語鍵集相同）。寬度：ASCII 0.5、其他 1、{n} 與標籤佔 1。
短字串 = 鍵含 title/btn/label/tab/name/opt/confirm 等，或繁中寬 ≤10。A1 繁中寬>10；A2 英寬>1.6×繁；A3 日寬>1.5×繁且多 ≥2。

## 一、寬度問題（依嚴重度排序，共 606 鍵）

| 鍵 | 繁 | 現行英 | 現行日 | 問題 | 建議 |
|---|---|---|---|---|---|
| ui.academy.flow.season.SE_AUTUMN_OSMANTHUS.title | 桂花落滿地，同窗搶著釀酒 | Osmanthus blossoms carpet the ground and classmates scramble to brew wine | 金木犀が一面に散り、同級生たちが酒造りに大わらわ | A1、A2、A3 | 繁縮至寬≤10（現12）；英縮至寬≤19.2（現36.5）；日縮至寬≤18.0（現24） |
| ui.academy.flow.season.SE_AUTUMN_LEAF_RAKE.title | 落葉堆成山，掃地老僕先睡著了 | Fallen leaves pile up like mountains and the old sweeper has dozed off | 落ち葉が山になり、掃除の老人はうとうと寝てしまった | A1、A2、A3 | 繁縮至寬≤10（現14）；英縮至寬≤22.4（現35）；日縮至寬≤21.0（現25） |
| ui.academy.flow.season.SE_AUTUMN_HARVEST_DUTY.title | 秋收缺人手，先生點名找你 | Harvest season is short-handed and the master calls your name | 秋の収穫で人手不足、先生が名指しであなたを呼ぶ | A1、A2、A3 | 繁縮至寬≤10（現12）；英縮至寬≤19.2（現30.5）；日縮至寬≤18.0（現23） |
| ui.academy.flow.season.SE_WINTER_NEW_YEAR_DEBT.title | 年關將近，同窗跟你借壓歲錢 | The year is ending and a classmate asks to borrow your lucky money | 年の瀬、同級生がお年玉を貸してくれと言ってくる | A1、A2、A3 | 繁縮至寬≤10（現13）；英縮至寬≤20.8（現33）；日縮至寬≤19.5（現23） |
| ui.academy.flow.season.SE_AUTUMN_CRAB_FEAST.title | 螃蟹宴上，同學搶走最大那隻 | At the crab feast a classmate snatches the biggest crab | カニの宴で、同級生が一番大きなカニを持っていってしまった | A1、A2、A3 | 繁縮至寬≤10（現13）；英縮至寬≤20.8（現27.5）；日縮至寬≤19.5（現28） |
| ui.academy.flow.season.SE_WINTER_HOT_POT.title | 冬至火鍋，你的碗被夾得精光 | At the winter solstice hot pot your bowl gets cleaned out | 冬至の鍋で、あなたの器があっという間に空っぽにされた | A1、A2、A3 | 繁縮至寬≤10（現13）；英縮至寬≤20.8（現28.5）；日縮至寬≤19.5（現26） |
| ui.academy.chronicle.desc.lz_gate_close | 【杜門閉關】：遁隱自省，諸邪不侵。 | [Shut Gate]: withdrawn in reflection, shielded from misfortune. | 【杜門閉関】：隠れて自省し、あらゆる災いを寄せつけない。 | A1、A2、A3 | 繁縮至寬≤10（現17）；英縮至寬≤27.2（現31.5）；日縮至寬≤25.5（現28） |
| ui.academy.int.hint.choice | 選定後不可取消，點選一項後按下確認 | Pick one option, then press confirm. This cannot be undone. | 一つ選んで決定を押してください。決定後は取り消せません。 | A1、A2、A3 | 繁縮至寬≤10（現17）；英縮至寬≤27.2（現29.5）；日縮至寬≤25.5（現28） |
| ui.academy.flow.season.SE_AUTUMN_MOON_POEM.title | 中秋夜，學長逼你即興作詩 | On Mid-Autumn night a senior forces you to improvise a poem | 中秋の夜、先輩に即興で詩を作れと迫られる | A1、A2、A3 | 繁縮至寬≤10（現12）；英縮至寬≤19.2（現29.5）；日縮至寬≤18.0（現20） |
| ui.academy.flow.season.SE_WINTER_BRAZIER.title | 火盆快熄了，柴只剩一根 | The brazier is nearly out and only one log is left | 火鉢の火がもう消えそう、薪は残り一本だけ | A1、A2、A3 | 繁縮至寬≤10（現11）；英縮至寬≤17.6（現25）；日縮至寬≤16.5（現20） |
| ui.academy.tacticreplace.title | 戰法已滿，要換掉哪一個？ | Tactic slots are full. Which one should be replaced? | 戦法がいっぱいです。どれと入れ替えますか？ | A1、A2、A3 | 繁縮至寬≤10（現12）；英縮至寬≤19.2（現26）；日縮至寬≤18.0（現21） |
| ui.academy.flow.season.SE_WINTER_FROZEN_INK.title | 硯台結冰，墨汁凍成一塊 | The inkstone freezes and the ink sets into a lump | 硯が凍りつき、墨が一塊になってしまった | A1、A2、A3 | 繁縮至寬≤10（現11）；英縮至寬≤17.6（現24.5）；日縮至寬≤16.5（現19） |
| ui.academy.ledger.use.facility | 升學堂 | Upgrade school hall | 学堂をレベルアップ | A2、A3 | 英縮至寬≤4.8（現9.5）；日縮至寬≤4.5（現9） |
| ui.academy.flow.int.title | {0}：選定後不可取消，請作答 | {0}: choices cannot be undone once confirmed | {0}：決定後は取り消せません。選択してください | A1、A2、A3 | 繁縮至寬≤10（現12.5）；英縮至寬≤20.0（現21）；日縮至寬≤18.8（現21.5） |
| ui.academy.flow.season.SE_AUTUMN_KITE.title | 秋風太大，風箏直接飛走了 | A gust of autumn wind carried off your kite | 秋風が強すぎて、凧が飛んでいってしまった | A1、A2、A3 | 繁縮至寬≤10（現12）；英縮至寬≤19.2（現21.5）；日縮至寬≤18.0（現20） |
| ui.academy.flow.season.SE_WINTER_ICE_SLIDE.title | 結冰的池塘上，有人在溜冰 | Someone is ice-skating on the frozen pond | 凍った池の上で、誰かがスケートをしている | A1、A2、A3 | 繁縮至寬≤10（現12）；英縮至寬≤19.2（現20.5）；日縮至寬≤18.0（現20） |
| ui.academy.outingmenu.dest.hill.desc | 騎馬散心 | Ride out and clear your head | 馬で気晴らしに駆ける | A2、A3 | 英縮至寬≤6.4（現14）；日縮至寬≤6.0（現10） |
| ui.academy.flow.yc.btn_debate | 出牌 | Play cards | カードを出す | A2、A3 | 英縮至寬≤3.2（現5）；日縮至寬≤3.0（現6） |
| ui.academy.deck.sum_label | 編組合計效果（教官到專長課時） | Lineup total effect (when an instructor joins a specialty class) | 編成の合計効果（教官が専門の授業に入った時） | A1、A2 | 繁縮至寬≤10（現15）；英縮至寬≤24.0（現32） |
| ui.academy.flow.season.SE_STUDY_CIRCLE.b | 裝忙溜回宿舍 | Pretend to be busy and slip away | 忙しいふりをしてこっそり抜ける | A2、A3 | 英縮至寬≤9.6（現16）；日縮至寬≤9.0（現15） |
| ui.academy.outing.winter_05.title | 河上望冰 | Looking at the ice on the river | 川辺で氷を眺める | A2、A3 | 英縮至寬≤6.4（現15.5）；日縮至寬≤6.0（現8） |
| ui.academy.chronicle.desc.yz_skirmish_win | 胡騎犯邊，擊退來敵 | Nomad horsemen raided the border; the enemy was driven back | 胡騎が国境を侵したが、敵を撃退した | A2、A3 | 英縮至寬≤14.4（現29.5）；日縮至寬≤13.5（現17） |
| ui.academy.gradTitle.luoyang.C | 太學新生 | Luoyang Academy Newcomer | 洛陽太学の新入生 | A2、A3 | 英縮至寬≤6.4（現12）；日縮至寬≤6.0（現8） |
| ui.academy.ledger.source.summer | 夏訓 | Summer study | 夏季講習 | A2、A3 | 英縮至寬≤3.2（現6）；日縮至寬≤3.0（現4） |
| ui.academy.outing.winter_06.title | 堆雪人 | Building a snowman | 雪だるま作り | A2、A3 | 英縮至寬≤4.8（現9）；日縮至寬≤4.5（現6） |
| ui.academy.summercampview.policy.YOUXUE.name | 遊學 | Travel Study | 諸国遊学 | A2、A3 | 英縮至寬≤3.2（現6）；日縮至寬≤3.0（現4） |
| ui.academy.chronicle.desc.yz_skirmish_lose | 胡騎犯邊，失利而還 | Nomad horsemen raided the border; we withdrew in defeat | 胡騎が国境を侵し、敗れて引き返した | A2、A3 | 英縮至寬≤14.4（現27.5）；日縮至寬≤13.5（現17） |
| ui.academy.gradTitle.jiangdong.S | 江東督首 | Jiangdong Commander Foremost | 江東督府の筆頭 | A2、A3 | 英縮至寬≤6.4（現14）；日縮至寬≤6.0（現7） |
| ui.academy.gradTitle.luoyang.A | 太學高才 | Luoyang Academy Distinguished | 洛陽太学の俊英 | A2、A3 | 英縮至寬≤6.4（現14.5）；日縮至寬≤6.0（現7） |
| ui.academy.gradTitle.luoyang.S | 太學狀元 | Luoyang Academy Top Scholar | 洛陽太学の首席 | A2、A3 | 英縮至寬≤6.4（現13.5）；日縮至寬≤6.0（現7） |
| ui.academy.outing.autumn_06.title | 茶館聽琴 | Listening to a qin at the teahouse | 茶館で琴を聴く | A2、A3 | 英縮至寬≤6.4（現17）；日縮至寬≤6.0（現7） |
| ui.academy.flow.season.SE_LANTERN_FESTIVAL.a | 猜燈謎 | Solve lantern riddles | 灯謎を解く | A2、A3 | 英縮至寬≤4.8（現10.5）；日縮至寬≤4.5（現5） |
| ui.academy.flow.season.SE_RAINY_BOOKHOUSE.a | 抄書抄到手抽筋 | Copy books until your hand cramps | 写本を書き写して手がつりそうになる | A2、A3 | 英縮至寬≤11.2（現16.5）；日縮至寬≤10.5（現17） |
| ui.academy.flow.season.SE_AUTUMN_HARVEST_DUTY.b | 負責記帳，算到眼花 | Keep the books and go cross-eyed over the sums | 帳簿係を引き受け、計算で目がチカチカする | A2、A3 | 英縮至寬≤14.4（現23）；日縮至寬≤13.5（現20） |
| ui.academy.flow.tactic.TACA_12 | 圍魏救趙 | Besiege Wei, Save Zhao | 魏を囲み趙を救う | A2、A3 | 英縮至寬≤6.4（現11）；日縮至寬≤6.0（現8） |
| ui.academy.outing.autumn_03.title | 秋市採買 | Autumn market shopping | 秋の市場で買い物 | A2、A3 | 英縮至寬≤6.4（現11）；日縮至寬≤6.0（現8） |
| ui.academy.progress_review.milestone.summerCamp | 夏訓 | Summer Camp | 夏期講習 | A2、A3 | 英縮至寬≤3.2（現5.5）；日縮至寬≤3.0（現4） |
| ui.academy.gradTitle.youzhou.S | 幽州武魁 | Youzhou Martial Champion | 幽州武道の筆頭 | A2、A3 | 英縮至寬≤6.4（現12）；日縮至寬≤6.0（現7） |
| ui.academy.outing.summer_04.title | 廟會看戲 | Opera at the temple fair | 縁日の芝居見物 | A2、A3 | 英縮至寬≤6.4（現12）；日縮至寬≤6.0（現7） |
| ui.academy.flow.season.SE_WINTER_SNOW_SHOVEL.title | 一夜大雪，宿舍門被埋住了 | A huge snowfall overnight buries the dormitory door | 一晩で大雪、寮の扉が埋もれてしまった | A1、A2 | 繁縮至寬≤10（現12）；英縮至寬≤19.2（現25.5） |
| ui.academy.deck.course | {0}課 | {0} class | {0}の授業 | A2、A3 | 英縮至寬≤2.4（現3.5）；日縮至寬≤2.2（現3.5） |
| ui.academy.outing.summer_06.title | 後園看錦鯉 | Watching koi in the back garden | 裏庭で鯉を眺める | A2、A3 | 英縮至寬≤8.0（現15.5）；日縮至寬≤7.5（現8） |
| ui.academy.season_event.SE_WINTER_FROZEN_INK.opt_1 | 賭一把用冰碴磨墨寫大字（五成神來之筆，五成滿手墨） | Gamble: grind icy ink, write big | 賭けて氷墨で大書き（五割で神筆） | A1 | 繁縮至寬≤10（現25） |
| ui.academy.gradTitle.luoyang.B | 太學生員 | Luoyang Academy Student | 洛陽太学の生員 | A2、A3 | 英縮至寬≤6.4（現11.5）；日縮至寬≤6.0（現7） |
| ui.academy.summercampview.reason.finished | 本季夏訓已完成 | Summer study is finished this season | 今季の夏季講習は終了しました | A2、A3 | 英縮至寬≤11.2（現18）；日縮至寬≤10.5（現14） |
| ui.academy.outingmenu.dest.market.desc | 逛市集、聽閒話 | Browse the stalls and listen to gossip | 市場をぶらつき、噂話を聞く | A2、A3 | 英縮至寬≤11.2（現19）；日縮至寬≤10.5（現13） |
| ui.academy.progress_review.gain | 近 {0} 回合五維合計增加 {1} | Last {0} turns: the five stats rose by {1} in total | 直近{0}ターン：五能力の合計 +{1} | A1、A2 | 繁縮至寬≤10（現11.5）；英縮至寬≤18.4（現23.5） |
| ui.academy.graduation_event.GRAD_GATE_LOOK_BACK.line | 晨光灑在書院匾額上，你整了整衣襟，準備踏出學府。 | Dawn lights the plaque. Robe fixed, you set out. | 朝日が書院の額を照らす。襟を正し、学府を発つ。 | A1 | 繁縮至寬≤10（現24） |
| ui.academy.season_event.SE_WINTER_ICE_SLIDE.opt_1 | 賭一把表演溜冰絕活（六成全場喝采，四成摔進冰窟） | Gamble: show off a skating trick | 賭けて氷上芸を披露（六割で大喝采） | A1 | 繁縮至寬≤10（現24） |
| ui.academy.deck.list_title | 可選卡 | Available cards | 選べるカード | A2、A3 | 英縮至寬≤4.8（現7.5）；日縮至寬≤4.5（現6） |
| ui.academy.ux.deck_list_title | 可選卡 | Available Cards | 選べるカード | A2、A3 | 英縮至寬≤4.8（現7.5）；日縮至寬≤4.5（現6） |
| ui.academy.flow.season.SE_LOST_PURSE.a | 送還失主 | Return it to the owner | 持ち主に届ける | A2、A3 | 英縮至寬≤6.4（現11）；日縮至寬≤6.0（現7） |
| ui.academy.campus.acad_27.cha_fail | 下成和局收棋散步 | A draw; packed up and took a walk | 引き分けに終わり、石を片づけて散歩した | A2、A3 | 英縮至寬≤12.8（現16.5）；日縮至寬≤12.0（現19） |
| ui.academy.flow.season.SE_AUTUMN_CRAB_FEAST.b | 讓出大螃蟹，改啃蟹腳 | Give up the big crab and gnaw on the legs instead | 大きいカニは譲って、脚をかじることにする | A2、A3 | 英縮至寬≤16.0（現24.5）；日縮至寬≤15.0（現20） |
| ui.academy.outing.spring_05.title | 茶館聽說書 | Storytelling at the teahouse | 茶館で講談を聞く | A2、A3 | 英縮至寬≤8.0（現14）；日縮至寬≤7.5（現8） |
| ui.academy.summercampselect.title | 夏訓方針 | Summer Training Focus | 夏季講習の方針 | A2、A3 | 英縮至寬≤6.4（現10.5）；日縮至寬≤6.0（現7） |
| ui.academy.flow.int.kind.SEASON_EVENT | 季事件 | Seasonal event | 季節イベント | A2、A3 | 英縮至寬≤4.8（現7）；日縮至寬≤4.5（現6） |
| ui.academy.flow.enroll.err.save | 存檔失敗，入學未成立 | Save failed; enrollment was not completed. | セーブに失敗したため入学は成立しませんでした | A2、A3 | 英縮至寬≤16.0（現21）；日縮至寬≤15.0（現22） |
| ui.academy.school_event.school_rnd_28.opt.plan_team | 分工，擀皮的擀皮、包的包 | Split it: roll and wrap | 分担して皮を延ばす人と包む人に分かれる | A1、A3 | 繁縮至寬≤10（現12）；日縮至寬≤18.0（現19） |
| ui.academy.school_event.school_rnd_13.title | 風箏卡樹 | Kite in the Tree | 凧が木に引っかかる | A2、A3 | 英縮至寬≤6.4（現8）；日縮至寬≤6.0（現9） |
| ui.academy.outing.winter_03.title | 圍爐煮茶 | Tea by the brazier | 囲炉裏で茶を煮る | A2、A3 | 英縮至寬≤6.4（現9）；日縮至寬≤6.0（現8） |
| ui.academy.chronicle.kind.ancestral_coming_of_age | 弱冠先祖遺風覺醒 | Ancestral Legacy Awakens (Coming of Age) | 先祖の遺風が目覚める（弱冠） | A2、A3 | 英縮至寬≤12.8（現20）；日縮至寬≤12.0（現14） |
| ui.academy.season_event.SE_WINTER_SNOW_SHOVEL.opt_1 | 賭一把包下整條街的雪（六成大力士，四成累趴） | Gamble: shovel the whole street | 賭けて通り全部の雪かき（六割で怪力） | A1 | 繁縮至寬≤10（現22） |
| ui.academy.chronicle.desc.coming_of_age_tactic | 領悟 {0} | Comprehended {0} | {0}を会得した | A2、A3 | 英縮至寬≤4.8（現7）；日縮至寬≤4.5（現5.5） |
| ui.academy.flow.season.SE_STUDY_CIRCLE.title | 讀書會缺人手 | The Study Group Needs Bodies | 勉強会は人手不足らしい | A2、A3 | 英縮至寬≤9.6（現14）；日縮至寬≤9.0（現11） |
| ui.academy.flow.sess.summer_start | 開始夏訓 | Start summer camp | 夏季合宿を始める | A2、A3 | 英縮至寬≤6.4（現8.5）；日縮至寬≤6.0（現8） |
| ui.academy.flow.season.SE_DRILL_FIELD.b | 站旁邊假裝內行 | Stand nearby looking knowledgeable | そばで玄人ぶって見物する | A2、A3 | 英縮至寬≤11.2（現17）；日縮至寬≤10.5（現12） |
| ui.academy.inherit.title_midterm | 第 {0} 回合・期中先祖感應 | Turn {0} · Midterm Ancestral Resonance | 第{0}ターン・中間先祖感応 | A1、A2 | 繁縮至寬≤10（現11.5）；英縮至寬≤18.4（現18.5） |
| ui.academy.ux.season_event_title | 本季事件 | This Season's Event | 今季のできごと | A2、A3 | 英縮至寬≤6.4（現9.5）；日縮至寬≤6.0（現7） |
| ui.academy.flow.season.SE_LANTERN_FESTIVAL.b | 幫忙搭燈棚 | Help build the stalls | 灯籠棚の設営を手伝う | A2、A3 | 英縮至寬≤8.0（現10.5）；日縮至寬≤7.5（現10） |
| ui.academy.outingmenu.dest.tutor.desc | 該教官羈絆大幅增加 | Greatly deepens your bond with that instructor | その教官との絆が大きく深まる | A2、A3 | 英縮至寬≤14.4（現23）；日縮至寬≤13.5（現14） |
| ui.academy.flow.season.SE_LAMP_NIGHT.a | 點燈偷偷再讀兩頁 | Light the lamp for two more pages | 灯りをつけてこっそりあと二頁読む | A2、A3 | 英縮至寬≤12.8（現16.5）；日縮至寬≤12.0（現16） |
| ui.academy.deck.slot_empty | 點右側卡片 加入此槽 | Tap a card on the right to add it here | 右側のカードをタップして この枠に入れる | A2、A3 | 英縮至寬≤15.2（現19）；日縮至寬≤14.2（現19.5） |
| ui.academy.flow.season.SE_AUTUMN_OSMANTHUS.a | 搶先佔位，當場學釀酒 | Grab a spot and learn to brew right there | 真っ先に場所を取って、その場で醸造を習う | A2、A3 | 英縮至寬≤16.0（現20.5）；日縮至寬≤15.0（現20） |
| ui.academy.outingmenu.dest.teahouse.desc | 喝茶聽說書、遇名士 | Tea, storytelling, maybe a famous scholar | 茶を飲み語りを聞く、名士に出会う | A2、A3 | 英縮至寬≤14.4（現20.5）；日縮至寬≤13.5（現16） |
| ui.academy.flow.season.SE_WINTER_NEW_YEAR_DEBT.a | 借他，還不還以後再說 | Lend it, and worry about paying it back later | 貸してやる、返すかどうかは後で考える | A2、A3 | 英縮至寬≤16.0（現22.5）；日縮至寬≤15.0（現18） |
| ui.academy.season_event.SE_AUTUMN_HARVEST_DUTY.opt_1 | 賭一把扛下全部麻袋（七成變壯，三成閃到腰） | Gamble: haul every sack (70%) | 賭けて袋を全部担ぐ（七割で筋肉増） | A1 | 繁縮至寬≤10（現21） |
| ui.academy.chronicle.kind.opportunity_missed | 機遇錯過 | Fortune Passed | 季初の機縁を見送り | A2、A3 | 英縮至寬≤6.4（現7）；日縮至寬≤6.0（現9） |
| ui.academy.flow.season.SE_CHESS_MATCH.a | 接招（輸了別哭） | Accept (no crying if you lose) | 受けて立つ（負けても泣かないこと） | A2、A3 | 英縮至寬≤12.8（現15）；日縮至寬≤12.0（現17） |
| ui.academy.flow.season.SE_HERB_SHOP.b | 回舍歇息 | Go back and rest | 宿舎に戻って休む | A2、A3 | 英縮至寬≤6.4（現8）；日縮至寬≤6.0（現8） |
| ui.academy.flow.season.SE_HERB_SHOP.title | 藥鋪抓藥 | At the Herb Shop | 薬屋で薬を求める | A2、A3 | 英縮至寬≤6.4（現8）；日縮至寬≤6.0（現8） |
| ui.academy.school_event.school_rnd_19.title | 蚊子夜讀 | Mosquito Reading | 蚊だらけの夜勉強 | A2、A3 | 英縮至寬≤6.4（現8）；日縮至寬≤6.0（現8） |
| ui.academy.chronicle.desc.jd_parade_b | 舟師操演尚欠火候 | The fleet drill still needs polish | 水軍の操練はまだ熟練が足りない | A2、A3 | 英縮至寬≤12.8（現17）；日縮至寬≤12.0（現15） |
| ui.academy.school_event.school_rnd_15.opt.help_cook | 幫忙洗鍋收拾 | Help wash pots and tidy up | 鍋を洗い片付けを手伝う | A2、A3 | 英縮至寬≤9.6（現13）；日縮至寬≤9.0（現11） |
| ui.academy.flow.tactic.TACA_08 | 無為而治 | Rule by Non-Action | 無為にして治む | A2、A3 | 英縮至寬≤6.4（現9）；日縮至寬≤6.0（現7） |
| ui.academy.outing.preview.encounter | 可能遇見 | Possible encounter | 出会いの可能性 | A2、A3 | 英縮至寬≤6.4（現9）；日縮至寬≤6.0（現7） |
| ui.academy.flow.tactic.TACA_03 | 和稀泥 | Smooth It Over | 丸く収める | A2、A3 | 英縮至寬≤4.8（現7）；日縮至寬≤4.5（現5） |
| ui.academy.flow.season.SE_DRILL_FIELD.title | 校場有人在耍大刀 | Someone Is Swinging a Big Blade | 校庭で誰かが大刀を振り回している | A2、A3 | 英縮至寬≤12.8（現15.5）；日縮至寬≤12.0（現16） |
| ui.academy.school_event.school_rnd_17.opt.say_lucky | 笑著說是亂擺的 | Laugh and say it was random | 笑って適当に構えただけと言う | A2、A3 | 英縮至寬≤11.2（現13.5）；日縮至寬≤10.5（現14） |
| ui.academy.flow.season.SE_CHESS_MATCH.title | 同窗拉你下棋 | A Classmate Wants a Match | 同窓生に対局を挑まれた | A2、A3 | 英縮至寬≤9.6（現12.5）；日縮至寬≤9.0（現11） |
| ui.academy.campus.acad_19.lea_fail | 平穩結束晨操 | Finished drill without fuss | 朝稽古を無難に終えた | A2、A3 | 英縮至寬≤9.6（現13.5）；日縮至寬≤9.0（現10） |
| ui.academy.season_event.SE_AUTUMN_CRAB_FEAST.opt_1 | 賭一把搶最大隻螃蟹（五成到手，五成被夾） | Gamble: grab the biggest crab | 賭けて一番大きい蟹へ（五割で確保） | A1 | 繁縮至寬≤10（現20） |
| ui.academy.stage.fx.unlock | {0} 可以出彩圈了 | {0} can now spark rainbows | {0} が虹の輪を出せるようになった | A2、A3 | 英縮至寬≤11.2（現12）；日縮至寬≤10.5（現15） |
| ui.academy.flow.season.SE_MARKET_TRIP.a | 直奔書肆，錢包發抖 | Beeline for the bookshop, wallet trembling | まっすぐ書肆へ、財布が震える | A2、A3 | 英縮至寬≤14.4（現21）；日縮至寬≤13.5（現14） |
| ui.academy.chronicle.kind.ancestral_midterm | 期中先祖遺風覺醒 | Ancestral Legacy Awakens (Midterm) | 先祖の遺風が目覚める（中間） | A2、A3 | 英縮至寬≤12.8（現17）；日縮至寬≤12.0（現14） |
| ui.academy.campus.acad_23.int_fail | 費了點功夫才查明原委 | Took some effort to learn what happened | 少々手間取って、ようやく原因が判明した | A2、A3 | 英縮至寬≤16.0（現19.5）；日縮至寬≤15.0（現19） |
| ui.academy.flow.season.SE_DRILL_FIELD.a | 衝下去秀兩招 | Charge in and show off | 駆け下りて一手見せつける | A2、A3 | 英縮至寬≤9.6（現11）；日縮至寬≤9.0（現12） |
| ui.academy.flow.season.SE_KITCHEN_HELP.b | 回房抄寫筆記 | Go back and copy notes | 部屋に戻ってノートを写す | A2、A3 | 英縮至寬≤9.6（現11）；日縮至寬≤9.0（現12） |
| ui.academy.midtermbar.remaining_done | 期中考已到 | Midterm exam is here | 期中考査の時期です | A2、A3 | 英縮至寬≤8.0（現10）；日縮至寬≤7.5（現9） |
| ui.academy.school_event.school_rnd_16.opt.run_back | 自己跑回去拿米 | Run back and fetch the rice | 自分で走って米を取りに戻る | A2、A3 | 英縮至寬≤11.2（現13.5）；日縮至寬≤10.5（現13） |
| ui.academy.longzhong.season.name | 隆中工造季 | Longzhong Craft Season | 隆中工造シーズン | A2、A3 | 英縮至寬≤8.0（現11）；日縮至寬≤7.5（現8） |
| ui.academy.flow.season.SE_DEBATE_HALL.a | 上台立論 | Take the floor | 壇上で論を立てる | A2、A3 | 英縮至寬≤6.4（現7）；日縮至寬≤6.0（現8） |
| ui.academy.int.btn.witness | 見證 | Witness | 見届ける | A2、A3 | 英縮至寬≤3.2（現3.5）；日縮至寬≤3.0（現4） |
| ui.academy.oppview.confirm | 收下 | Take it | 受け取る | A2、A3 | 英縮至寬≤3.2（現3.5）；日縮至寬≤3.0（現4） |
| ui.academy.outing.preview.title | 外出預覽 | Outing Preview | 外出のプレビュー | A2、A3 | 英縮至寬≤6.4（現7）；日縮至寬≤6.0（現8） |
| ui.academy.prayer.star.2 | 辰星 | Mercury | シンセイ | A2、A3 | 英縮至寬≤3.2（現3.5）；日縮至寬≤3.0（現4） |
| ui.academy.prayer.star.4 | 歲星 | Jupiter | サイセイ | A2、A3 | 英縮至寬≤3.2（現3.5）；日縮至寬≤3.0（現4） |
| ui.academy.flow.season.SE_GHOST_STORY.b | 早早熄燈睡覺 | Blow out the lamp early | 早々に灯りを消して寝る | A2、A3 | 英縮至寬≤9.6（現11.5）；日縮至寬≤9.0（現11） |
| ui.academy.chronicle.desc.yc_evt_critic_lose | 舌戰群儒未竟全功 | The debate did not fully succeed | 群儒との舌戦は完勝には至らず | A2、A3 | 英縮至寬≤12.8（現16）；日縮至寬≤12.0（現14） |
| ui.academy.chronicle.kind.summer_camp_end | 夏訓結束 | Summer Camp Ends | 夏期講習の終了 | A2、A3 | 英縮至寬≤6.4（現8）；日縮至寬≤6.0（現7） |
| ui.academy.flow.season.SE_LANTERN_FESTIVAL.title | 元宵燈會 | Lantern Festival | 元宵の灯籠祭り | A2、A3 | 英縮至寬≤6.4（現8）；日縮至寬≤6.0（現7） |
| ui.academy.school_event.school_rnd_22.opt.change_route | 乾脆換條路走 | Simply take another route | いっそ別の道に変える | A2、A3 | 英縮至寬≤9.6（現12.5）；日縮至寬≤9.0（現10） |
| ui.academy.oppview.effect.skillPointsNote | 一次性加入學識點 | Added to your study points at once | すぐに学識点へ加算されます | A2、A3 | 英縮至寬≤12.8（現17）；日縮至寬≤12.0（現13） |
| ui.academy.graduation.shop_empty | 目前沒有可買的戰法 | No tactics available to buy right now | 今は購入できる戦法がありません | A2、A3 | 英縮至寬≤14.4（現18.5）；日縮至寬≤13.5（現15） |
| ui.academy.school_event.school_rnd_17.opt.ask_fix | 請教官幫忙矯正 | Ask instructor to correct me | 教官に構えを直してもらう | A2、A3 | 英縮至寬≤11.2（現14）；日縮至寬≤10.5（現12） |
| ui.academy.flow.enroll.err.no_mentor | 沒有可用的教官 | No instructor is available. | 利用できる教官がいません | A2、A3 | 英縮至寬≤11.2（現13.5）；日縮至寬≤10.5（現12） |
| ui.academy.school_event.school_rnd_21.opt.give_mentor | 留一塊孝敬教官 | Save a piece for instructor | 一切れを教官に取っておく | A2、A3 | 英縮至寬≤11.2（現13.5）；日縮至寬≤10.5（現12） |
| ui.academy.school_event.school_rnd_24.opt.group_study | 拉大家組隊互考 | Team up and quiz each other | 皆を集めて問題を出し合う | A2、A3 | 英縮至寬≤11.2（現13.5）；日縮至寬≤10.5（現12） |
| ui.academy.chronicle.kind.opportunity_granted | 機遇習得 | Fortune Learned | 季初の機縁習得 | A2、A3 | 英縮至寬≤6.4（現7.5）；日縮至寬≤6.0（現7） |
| ui.academy.year2.prayer.none | 女神祈禱：尚未結算 | Goddess prayer: not settled yet | 女神の祈り：まだ精算されていません | A2、A3 | 英縮至寬≤14.4（現15.5）；日縮至寬≤13.5（現17） |
| ui.academy.flow.enroll.err.no_child | 請先選擇子嗣 | Choose a child first. | 先に子を選んでください | A2、A3 | 英縮至寬≤9.6（現10.5）；日縮至寬≤9.0（現11） |
| ui.academy.flow.season.SE_GHOST_STORY.a | 膽大聽到最後 | Stay brave to the end | 最後まで肝を据えて聞く | A2、A3 | 英縮至寬≤9.6（現10.5）；日縮至寬≤9.0（現11） |
| ui.academy.campus.acad_04.lea_fail | 勉強跟上最後一拍 | Barely caught the last beat | 最後の一拍にどうにか間に合った | A2、A3 | 英縮至寬≤12.8（現13.5）；日縮至寬≤12.0（現15） |
| ui.academy.school_event.school_rnd_27.opt.watch_view | 靠著石頭看風景 | Lean on a rock, enjoy view | 岩にもたれて景色を眺める | A2、A3 | 英縮至寬≤11.2（現13）；日縮至寬≤10.5（現12） |
| ui.academy.flow.yc.debate_title | 清談大會：選 {0} 張策論牌（已選 {1} 張） | Debate: pick {0} essay cards ({1} chosen) | 清談大会：策論カードを{0}枚選択（{1}枚選択中） | A1 | 繁縮至寬≤10（現18） |
| ui.academy.season_event.SE_AUTUMN_KITE.opt_1 | 賭一把放高風箏（六成衝天，四成斷線） | Gamble: fly it sky-high (60%) | 賭けて高く揚げる（六割で急上昇） | A1 | 繁縮至寬≤10（現18） |
| ui.academy.season_event.SE_GAMBLE_CLIFF_HERB.opt_1 | 爬上去採（五成大豐收，五成滑一嘴泥） | Climb up (50% big haul) | 登って摘む（五割で大収穫） | A1 | 繁縮至寬≤10（現18） |
| ui.academy.season_event.SE_GAMBLE_DICE_SUPPER.opt_1 | 跟他賭！（五成吃到撐，五成請到破產） | Bet! (50% free supper) | 勝負！（五割でただ飯） | A1 | 繁縮至寬≤10（現18） |
| ui.academy.season_event.SE_GAMBLE_NIGHT_WALL.opt_1 | 鑽出去逛夜市（六成開眼界，四成被抓） | Sneak out (60% fun night) | 抜け出して夜市へ（六割で成功） | A1 | 繁縮至寬≤10（現18） |
| ui.academy.flow.season.SE_RAINY_BOOKHOUSE.b | 煮茶看雨，假裝很文青 | Brew tea and watch the rain like a poet | 茶を淹れて雨を眺め、詩人を気取る | A2、A3 | 英縮至寬≤16.0（現19.5）；日縮至寬≤15.0（現16） |
| ui.academy.school_event.school_rnd_18.opt.dig_ditch | 帶頭挖溝把水引走 | Lead digging a drain ditch | 先頭に立って溝を掘り水を逃がす | A2、A3 | 英縮至寬≤12.8（現13）；日縮至寬≤12.0（現15） |
| ui.academy.deck.list_empty | 目前沒有可選的卡 | No cards to choose right now | 今は選べるカードがありません | A2、A3 | 英縮至寬≤12.8（現14）；日縮至寬≤12.0（現14） |
| ui.academy.festivalpage.title.stage2 | 風華次席 | Second Honors! | 風華の第二席！ | A2、A3 | 英縮至寬≤6.4（現7）；日縮至寬≤6.0（現7） |
| ui.academy.flow.tactic.TACA_01 | 識人慧眼 | Eye for Talent | 人物を見抜く眼 | A2、A3 | 英縮至寬≤6.4（現7）；日縮至寬≤6.0（現7） |
| ui.academy.festivalpage.toRank | 看名次 | See Ranking | 順位を見る | A2、A3 | 英縮至寬≤4.8（現5.5）；日縮至寬≤4.5（現5） |
| ui.academy.flow.season.SE_ELDER_TALK.title | 學長拉你聊天 | A Senior Wants to Chat | 先輩に呼び止められた | A2、A3 | 英縮至寬≤9.6（現11）；日縮至寬≤9.0（現10） |
| ui.academy.school_event.school_rnd_19.opt.burn_herb | 去點艾草熏蚊子 | Burn mugwort for mosquitoes | ヨモギを焚いて蚊を燻す | A2、A3 | 英縮至寬≤11.2（現13.5）；日縮至寬≤10.5（現11） |
| ui.academy.school_event.school_rnd_30.opt.tell_funny | 講自己最糗的一次 | Tell my most awkward moment | 自分の一番恥ずかしい話をする | A2、A3 | 英縮至寬≤12.8（現13.5）；日縮至寬≤12.0（現14） |
| ui.academy.campus.acad_06.int_fail | 勉強寫完，表現平穩 | Barely finished; a steady showing | どうにか書き終え、出来は無難 | A2、A3 | 英縮至寬≤14.4（現16.5）；日縮至寬≤13.5（現14） |
| ui.academy.festivalpage.title.stage3 | 風華三席 | Third Honors! | 風華の第三席！ | A2、A3 | 英縮至寬≤6.4（現6.5）；日縮至寬≤6.0（現7） |
| ui.academy.school_event.school_rnd_14.title | 新生問路 | Lost Freshman | 新入生の道案内 | A2、A3 | 英縮至寬≤6.4（現6.5）；日縮至寬≤6.0（現7） |
| ui.academy.flow.season.SE_HORSE_TRIAL.title | 馬場有匹脾氣很大的馬 | The Grumpiest Horse in the Stable | 馬場にものすごく機嫌の悪い馬がいる | A2、A3 | 英縮至寬≤16.0（現16.5）；日縮至寬≤15.0（現17） |
| ui.academy.school_event.school_rnd_29.opt.boil_water | 去燒熱水來化冰 | Boil hot water to melt it | 湯を沸かして氷を溶かす | A2、A3 | 英縮至寬≤11.2（現12.5）；日縮至寬≤10.5（現11） |
| academy.grad.shop_btn | 買戰法 | Buy Tactic | 戦法を買う | A2、A3 | 英縮至寬≤4.8（現5）；日縮至寬≤4.5（現5） |
| ui.academy.ledger.next.enough | 學識點足夠，可升級 | Enough Study points to upgrade | 学識点は十分です。昇級できます | A2、A3 | 英縮至寬≤14.4（現15）；日縮至寬≤13.5（現15） |
| ui.academy.ledger.use.tactic | 買戰法 | Buy tactic | 戦法を習得 | A2、A3 | 英縮至寬≤4.8（現5）；日縮至寬≤4.5（現5） |
| ui.academy.tacticreplace.newLabel | 新戰法 | New tactic | 新しい戦法 | A2、A3 | 英縮至寬≤4.8（現5）；日縮至寬≤4.5（現5） |
| ui.academy.ux.see_result | 看結果 | See Result | 結果を見る | A2、A3 | 英縮至寬≤4.8（現5）；日縮至寬≤4.5（現5） |
| ui.academy.school_event.school_rnd_21.opt.write_back | 先坐下來認真回信 | Sit down and reply properly | まず座って真剣に返事を書く | A2、A3 | 英縮至寬≤12.8（現13.5）；日縮至寬≤12.0（現13） |
| ui.academy.event_page.effect.bond | {0}好感 {1} | {0} affinity {1} | {0}の好感度 {1} | A2、A3 | 英縮至寬≤5.6（現6）；日縮至寬≤5.2（現5.5） |
| ui.academy.mobile.burstTotal | {0}總增益 | {0} Total Gain | {0}の合計上昇 | A2、A3 | 英縮至寬≤5.6（現6）；日縮至寬≤5.2（現5.5） |
| ui.academy.oppview.effect.statNote | 屬性一次性提升 | Attribute raised at once | 能力がすぐに上がります | A2、A3 | 英縮至寬≤11.2（現12）；日縮至寬≤10.5（現11） |
| ui.academy.school_event.school_rnd_20.opt.take_blame | 一個人扛下責任 | Take all the blame alone | 一人で責任を引き受ける | A2、A3 | 英縮至寬≤11.2（現12）；日縮至寬≤10.5（現11） |
| ui.academy.deck.detail_none | 點一張卡看詳細內容 | Tap a card to see its details | カードをタップすると詳細を表示 | A2、A3 | 英縮至寬≤14.4（現14.5）；日縮至寬≤13.5（現15） |
| ui.academy.flow.season.SE_LAMP_NIGHT.title | 半夜翻來覆去睡不著 | Tossing and Turning at Midnight | 真夜中に寝返りを打ってばかり | A2、A3 | 英縮至寬≤14.4（現15.5）；日縮至寬≤13.5（現14） |
| ui.academy.season_event.SE_GAMBLE_SECRET_DISH.opt_2 | 偷改配方（五成絕品，五成冒黑煙） | Tweak recipe (50% a hit) | 秘伝を改良（五割で絶品） | A1 | 繁縮至寬≤10（現16） |
| ui.academy.season_event.SE_GAMBLE_SPEECH.opt_1 | 硬上！（五成全場鼓掌，五成忘詞） | Go for it! (55% applause) | 挑む！（五割強で拍手喝采） | A1 | 繁縮至寬≤10（現16） |
| ui.academy.season_event.SE_GAMBLE_STRAY_PONY.opt_1 | 偷騎一圈（五成帥氣，五成摔草堆） | Sneak a ride (50% dashing) | こっそり乗る（五割でかっこよく） | A1 | 繁縮至寬≤10（現16） |
| ui.academy.school_event.school_rnd_19.opt.go_sleep | 不讀了，早點睡 | Give up and sleep early | 読むのをやめて早く寝る | A2、A3 | 英縮至寬≤11.2（現11.5）；日縮至寬≤10.5（現11） |
| ui.academy.lineageentry.familyArt.none | 家學奧義：尚未取得 | Family Ultimate: not obtained | 家学の奥義：まだ得ていません | A2、A3 | 英縮至寬≤14.4（現14.5）；日縮至寬≤13.5（現14） |
| ui.academy.festivalpage.tag.self | 你 | You | あなた | A3 | 日縮至寬≤1.5（現3） |
| ui.academy.flow.name.longzhong | 隆中草廬 | Longzhong Thatched Cottage | 隆中草廬 | A2 | 英縮至寬≤6.4（現13） |
| ui.academy.flow.season.SE_GAMBLE_PLANK_BRIDGE.title | 河水暴漲，獨木橋就在眼前晃啊晃 | Flooded River, One Plank | 増水した川と丸木橋 | A1 | 繁縮至寬≤10（現15） |
| ui.academy.flow.season.SE_GAMBLE_WELL_WISH.title | 古井邊有人說，丟銅板許願會靈驗 | Coin-Wishing Well | 古井戸に銅貨を投げると叶うとか | A1 | 繁縮至寬≤10（現15） |
| ui.academy.luoyang.classic.CHUNQIU | 春秋 | Spring and Autumn | 春秋 | A2 | 英縮至寬≤3.2（現8.5） |
| ui.academy.luoyang.classic.LIZHI | 周禮 | Rites of Zhou | 周礼 | A2 | 英縮至寬≤3.2（現6.5） |
| ui.academy.luoyang.classic.SHANGSHU | 尚書 | Book of Documents | 尚書 | A2 | 英縮至寬≤3.2（現8.5） |
| ui.academy.luoyang.classic.YIJING | 易經 | Book of Changes | 易経 | A2 | 英縮至寬≤3.2（現7.5） |
| ui.academy.luoyang.rank.5 | 五品明經 | Classics Scholar, Fifth Rank | 五品明経 | A2 | 英縮至寬≤6.4（現14） |
| ui.academy.luoyang.rank.7 | 七品秀才 | Talented Scholar, Seventh Rank | 七品秀才 | A2 | 英縮至寬≤6.4（現15） |
| ui.academy.outing.autumn_01.title | 秋日登高 | Climbing the hill in autumn | 秋の山登り | A2 | 英縮至寬≤6.4（現13.5） |
| ui.academy.outing.autumn_02.title | 撿楓葉 | Gathering maple leaves | 紅葉拾い | A2 | 英縮至寬≤4.8（現11） |
| ui.academy.outing.autumn_05.title | 桂花飄香 | Osmanthus in the back garden | 裏庭の金木犀 | A2 | 英縮至寬≤6.4（現14） |
| ui.academy.outing.spring_03.title | 春日上香 | Spring prayers at the temple | 春のお参り | A2 | 英縮至寬≤6.4（現14） |
| ui.academy.outing.spring_06.title | 後園賞花 | Blossom viewing in the back garden | 裏庭で花見 | A2 | 英縮至寬≤6.4（現17） |
| ui.academy.outing.summer_02.title | 夜市吃冰 | Shaved ice at the night market | 夜市でかき氷 | A2 | 英縮至寬≤6.4（現15） |
| ui.academy.outing.summer_05.title | 茶館納涼 | Cooling off at the teahouse | 茶館で涼む | A2 | 英縮至寬≤6.4（現13.5） |
| ui.academy.progress_review.milestone.comingOfAge | 弱冠禮 | Coming-of-Age Ceremony | 成人の儀 | A2 | 英縮至寬≤4.8（現11） |
| ui.academy.season_event.SE_GAMBLE_BOOK_STALL.opt_1 | 猜！（四成中獎，六成買普通書） | Guess! (40% jackpot) | 当てる！（四割で大当たり） | A1 | 繁縮至寬≤10（現15） |
| ui.academy.season_event.SE_GAMBLE_CRICKET_BET.opt_1 | 押牠贏！（四成翻倍，六成認賠） | Back it! (45% big win) | 勝ちに賭ける（四割強で勝利） | A1 | 繁縮至寬≤10（現15） |
| ui.academy.season_event.SE_GAMBLE_FORTUNE_STICK.opt_2 | 抽籤！（五成上上籤，五成大凶） | Draw! (50% great luck) | 引く！（五割で大吉） | A1 | 繁縮至寬≤10（現15） |
| ui.academy.season_event.SE_GAMBLE_PLANK_BRIDGE.opt_1 | 衝過去！（六成過關，四成落水） | Dash across! (60% safe) | 駆け抜ける！（六割で成功） | A1 | 繁縮至寬≤10（現15） |
| ui.academy.season_event.SE_GAMBLE_PLANK_BRIDGE.title | 河水暴漲，獨木橋就在眼前晃啊晃 | Flooded River, One Plank | 増水した川と丸木橋 | A1 | 繁縮至寬≤10（現15） |
| ui.academy.season_event.SE_GAMBLE_POP_QUIZ.opt_1 | 憑直覺猜（五成矇對，五成矇錯） | Guess it (50% lucky) | 勘で答える（五割で正解） | A1 | 繁縮至寬≤10（現15） |
| ui.academy.season_event.SE_GAMBLE_WELL_WISH.opt_1 | 丟！（四成開竅，六成水濺一身） | Toss it! (40% enlightened) | 投げる！（四割でひらめく） | A1 | 繁縮至寬≤10（現15） |
| ui.academy.season_event.SE_GAMBLE_WELL_WISH.title | 古井邊有人說，丟銅板許願會靈驗 | Coin-Wishing Well | 古井戸に銅貨を投げると叶うとか | A1 | 繁縮至寬≤10（現15） |
| ui.academy.season_event.SE_WINTER_NEW_YEAR_DEBT.opt_2 | 把口袋翻出來給他看，一文都沒有 | Turn pockets out, broke | ポケットを裏返し一文なし | A1 | 繁縮至寬≤10（現15） |
| ui.academy.summercampview.policy.WEN.name | 文院 | Literary Academy | 学問所 | A2 | 英縮至寬≤3.2（現8） |
| ui.academy.ux.grad_stats_title | 五維 | Five Abilities | 五能力 | A2 | 英縮至寬≤3.2（現7） |
| ui.academy.chronicle.kind.graduation | 大考結業 | Graduation Exam Completed | 大考修了 | A2 | 英縮至寬≤6.4（現12.5） |
| ui.academy.flow.season.SE_GAMBLE_BOOK_STALL.title | 書攤老闆說猜中孤本就整套送你 | Rare Book Guessing Game | 古書屋「孤本を当てたら全巻進呈」 | A1 | 繁縮至寬≤10（現14） |
| ui.academy.flow.season.SE_GAMBLE_NIGHT_WALL.title | 半夜睡不著，發現圍牆有個破洞 | A Hole in the Wall | 夜中に塀の穴を発見 | A1 | 繁縮至寬≤10（現14） |
| ui.academy.flow.season.SE_GAMBLE_POP_QUIZ.title | 隨堂小考，只剩最後一題不會寫 | One Quiz Question Left | 小テストで一問だけ分からない | A1 | 繁縮至寬≤10（現14） |
| ui.academy.flow.season.SE_GAMBLE_SECRET_DISH.title | 食堂大叔神秘兮兮說有道獨門菜 | The Cook's Secret Dish | 食堂のおじさんの秘伝料理 | A1 | 繁縮至寬≤10（現14） |
| ui.academy.season_event.SE_AUTUMN_LEAF_RAKE.title | 落葉堆成山，掃地老僕先睡著了 | Leaves Pile Up | 落ち葉の山、掃除番は居眠り | A1 | 繁縮至寬≤10（現14） |
| ui.academy.season_event.SE_GAMBLE_BOOK_STALL.title | 書攤老闆說猜中孤本就整套送你 | Rare Book Guessing Game | 古書屋「孤本を当てたら全巻進呈」 | A1 | 繁縮至寬≤10（現14） |
| ui.academy.season_event.SE_GAMBLE_NIGHT_WALL.title | 半夜睡不著，發現圍牆有個破洞 | A Hole in the Wall | 夜中に塀の穴を発見 | A1 | 繁縮至寬≤10（現14） |
| ui.academy.season_event.SE_GAMBLE_POP_QUIZ.title | 隨堂小考，只剩最後一題不會寫 | One Quiz Question Left | 小テストで一問だけ分からない | A1 | 繁縮至寬≤10（現14） |
| ui.academy.season_event.SE_GAMBLE_SECRET_DISH.title | 食堂大叔神秘兮兮說有道獨門菜 | The Cook's Secret Dish | 食堂のおじさんの秘伝料理 | A1 | 繁縮至寬≤10（現14） |
| ui.academy.chronicle.desc.graduation | 修業圓滿 | Academy course completed | 修業を終えた | A2 | 英縮至寬≤6.4（現12） |
| ui.academy.event.seal.school | 學 | School | 学 | A2 | 英縮至寬≤1.6（現3） |
| ui.academy.event.seal.season | 書 | Season | 季 | A2 | 英縮至寬≤1.6（現3） |
| ui.academy.flow.int.kind.COMING_OF_AGE | 弱冠禮 | Coming-of-age rite | 弱冠の礼 | A2 | 英縮至寬≤4.8（現9） |
| ui.academy.flow.name.luoyang | 洛陽太學 | Luoyang Imperial Academy | 洛陽太学 | A2 | 英縮至寬≤6.4（現12） |
| ui.academy.flow.tactic.TACA_13 | 陣中陣 | Array within Array | 陣中の陣 | A2 | 英縮至寬≤4.8（現9） |
| ui.academy.flow.tactic.TACA_16 | 神兵相授 | Gift of the Divine Blade | 神兵相伝 | A2 | 英縮至寬≤6.4（現12） |
| ui.academy.luoyang.classic.SHIJING | 詩經 | Book of Odes | 詩経 | A2 | 英縮至寬≤3.2（現6） |
| ui.academy.outing.summer_03.title | 林蔭乘涼 | Cooling off in the shade | 林陰で涼む | A2 | 英縮至寬≤6.4（現12） |
| ui.academy.summercampview.policy.WU.name | 武館 | Martial Hall | 道場 | A2 | 英縮至寬≤3.2（現6） |
| ui.academy.chronicle.desc.yc_epiphany | {0}傾囊相授 {1} | {0} taught all of {1} | {0}が奥義 {1} を惜しみなく伝授した | A3 | 日縮至寬≤8.2（現15） |
| ui.academy.flow.season.SE_GAMBLE_CLIFF_HERB.title | 後山懸崖上長了一株稀有藥草 | Rare Herb on a Cliff | 裏山の崖に珍しい薬草 | A1 | 繁縮至寬≤10（現13） |
| ui.academy.flow.season.SE_GAMBLE_CRICKET_BET.title | 同學的蟋蟀要出戰，拉你押注 | Cricket Fight Bet | 友達のコオロギ対決、賭けに誘われた | A1 | 繁縮至寬≤10（現13） |
| ui.academy.flow.season.SE_GAMBLE_DICE_SUPPER.title | 同學約你擲骰子，賭一頓宵夜 | Dice Bet for Supper | 夜食を賭けたサイコロ勝負 | A1 | 繁縮至寬≤10（現13） |
| ui.academy.season_event.SE_AUTUMN_CRAB_FEAST.title | 螃蟹宴上，同學搶走最大那隻 | Crab Feast Grab | 蟹の宴で大物争奪 | A1 | 繁縮至寬≤10（現13） |
| ui.academy.season_event.SE_GAMBLE_CLIFF_HERB.title | 後山懸崖上長了一株稀有藥草 | Rare Herb on a Cliff | 裏山の崖に珍しい薬草 | A1 | 繁縮至寬≤10（現13） |
| ui.academy.season_event.SE_GAMBLE_CRICKET_BET.title | 同學的蟋蟀要出戰，拉你押注 | Cricket Fight Bet | 友達のコオロギ対決、賭けに誘われた | A1 | 繁縮至寬≤10（現13） |
| ui.academy.season_event.SE_GAMBLE_DICE_SUPPER.title | 同學約你擲骰子，賭一頓宵夜 | Dice Bet for Supper | 夜食を賭けたサイコロ勝負 | A1 | 繁縮至寬≤10（現13） |
| ui.academy.season_event.SE_STUDY_CIRCLE.opt_1 | 硬著頭皮加入（至少有點心） | Join in (snacks!) | 仕方なく参加（お菓子あり） | A1 | 繁縮至寬≤10（現13） |
| ui.academy.season_event.SE_WINTER_HOT_POT.title | 冬至火鍋，你的碗被夾得精光 | Winter Hotpot Raid | 冬至の鍋、器が空っぽ | A1 | 繁縮至寬≤10（現13） |
| ui.academy.season_event.SE_WINTER_NEW_YEAR_DEBT.title | 年關將近，同窗跟你借壓歲錢 | Classmate Wants Cash | お年玉を借りたいと言われる | A1 | 繁縮至寬≤10（現13） |
| ui.academy.season_event.SE_WINTER_SNOW_SHOVEL.opt_2 | 從窗戶爬出去，順便堆個雪人 | Climb out, snowman! | 窓から出て雪だるま作り | A1 | 繁縮至寬≤10（現13） |
| ui.academy.traitreplace.title | 特質格已滿，要換掉哪一個？ | Traits full. Replace which? | 特性枠が満杯。どれと交換？ | A1 | 繁縮至寬≤10（現13） |
| ui.academy.chronicle.kind.luoyang_promote | 官聲晉升 | Official Rank Promotion | 官聲昇進 | A2 | 英縮至寬≤6.4（現11.5） |
| ui.academy.outing.spring_04.title | 山坡踏青 | Spring walk on the hill | 丘で春の散歩 | A2 | 英縮至寬≤6.4（現11.5） |
| ui.academy.outing.autumn_04.title | 銀杏寺 | The ginkgo temple | 銀杏の寺 | A2 | 英縮至寬≤4.8（現8.5） |
| ui.academy.flow.yc.event.EVT_FINAL_STRATEGY.title | 終考：王佐之策 | Final Exam: Strategy of a Royal Advisor | 最終試験：王佐の策 | A2 | 英縮至寬≤11.2（現19.5） |
| ui.academy.flow.tactic.TACA_07 | 五禽養息 | Five Animals Breathing | 五禽の養生 | A2 | 英縮至寬≤6.4（現11） |
| ui.academy.longzhong.gate.BRIGHT | 景門 | Bright Gate | 景門 | A2 | 英縮至寬≤3.2（現5.5） |
| ui.academy.outing.summer_01.title | 夏日戲水 | Splashing in the river | 夏の川遊び | A2 | 英縮至寬≤6.4（現11） |
| ui.academy.outing.winter_01.title | 年貨大街 | New Year market street | 年の市通り | A2 | 英縮至寬≤6.4（現11） |
| ui.academy.outingmenu.dest.hill.name | 郊野 | Countryside | 郊外 | A2 | 英縮至寬≤3.2（現5.5） |
| ui.academy.outingmenu.dest.market.name | 集市 | Marketplace | 市場 | A2 | 英縮至寬≤3.2（現5.5） |
| ui.academy.flow.season.SE_GAMBLE_SPEECH.title | 教官點名要你上台即興演講 | Surprise Stage Speech | 教官が突然スピーチを指名 | A1 | 繁縮至寬≤10（現12） |
| ui.academy.school_event.school_rnd_31.opt.plan_route | 先畫路線，找出最安全的路 | Plan the safest route first | まずルートを描き最も安全な道を探す | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_AUTUMN_HARVEST_DUTY.title | 秋收缺人手，先生點名找你 | Harvest Needs You | 秋の収穫に駆り出される | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_AUTUMN_KITE.opt_2 | 坐在樹下看它飛，揮手道別 | Wave from the tree | 木陰で見送り手を振る | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_AUTUMN_KITE.title | 秋風太大，風箏直接飛走了 | The kite flew off! | 凧が風に飛ばされた | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_AUTUMN_MOON_POEM.opt_1 | 硬擠一句：月亮圓得像饅頭 | Moon is a round bun | 月は饅頭のように丸い、と詠む | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_AUTUMN_MOON_POEM.title | 中秋夜，學長逼你即興作詩 | Moon Poem Time | 中秋の夜、即興で詩を | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_AUTUMN_OSMANTHUS.title | 桂花落滿地，同窗搶著釀酒 | Osmanthus Rush | 金木犀が散り、酒造り争奪戦 | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_GAMBLE_SECRET_DISH.opt_1 | 老老實實洗碗，學好基本功 | Wash dishes first | 皿洗いで基本を学ぶ | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_GAMBLE_SPEECH.title | 教官點名要你上台即興演講 | Surprise Stage Speech | 教官が突然スピーチを指名 | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_HORSE_TRIAL.opt_2 | 先問馬倌：牠今天心情好嗎 | Ask groom its mood | 馬番に機嫌を聞く | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_WINTER_FROZEN_INK.opt_2 | 改用冰塊磨墨，字寫得直抖 | Grind ice, shaky ink | 氷で墨を磨り字が震える | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_WINTER_ICE_SLIDE.title | 結冰的池塘上，有人在溜冰 | Someone's Skating | 池で氷滑りをする人 | A1 | 繁縮至寬≤10（現12） |
| ui.academy.season_event.SE_WINTER_SNOW_SHOVEL.title | 一夜大雪，宿舍門被埋住了 | Buried Dorm Door | 大雪で扉が埋まる | A1 | 繁縮至寬≤10（現12） |
| ui.academy.chronicle.kind.yc_evt_final_strategy | 終考：王佐之策 | Final Exam: Strategy of a Sage Advisor | 終考：王佐の策 | A2 | 英縮至寬≤11.2（現19） |
| ui.academy.inherit.title_rite | 第 {0} 回合・弱冠先祖感應 | Turn {0} · Coming-of-Age Resonance | 第{0}ターン・元服先祖感応 | A1 | 繁縮至寬≤10（現11.5） |
| ui.academy.flow.tactic.TACA_11 | 奇正之變 | Orthodox and Surprise | 奇正の変 | A2 | 英縮至寬≤6.4（現10.5） |
| ui.academy.chronicle.desc.summer_camp_end | 避暑講學告一段落 | The summer lecture session came to an end | 夏季講学が一区切りついた | A2 | 英縮至寬≤12.8（現20.5） |
| ui.academy.festivalpage.title.round | 第 {0} 回合（共 {1} 回合） | Round {0} of {1} | 第{0}ラウンド（全{1}） | A1 | 繁縮至寬≤10（現11） |
| ui.academy.school_event.school_rnd_22.opt.trace_thief | 先查是誰在偷、為什麼偷 | Find who steals, and why | まず誰が何故盗むのか調べる | A1 | 繁縮至寬≤10（現11） |
| ui.academy.school_event.school_rnd_31.opt.rescue_run | 拿著繩子直接衝上去接人 | Run up with a rope for them | 縄を持って駆け上がり迎えに行く | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_AUTUMN_LEAF_RAKE.opt_2 | 趁機把落葉堆起來跳進去 | Dive in the leaves | 落ち葉の山にダイブ | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_AUTUMN_MOON_POEM.opt_2 | 裝作想家，嘆氣嘆了三聲 | Sigh, look homesick | ため息三つで望郷ぶり | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_AUTUMN_OSMANTHUS.opt_2 | 幫忙掃花，順便偷吃一顆 | Sweep, sneak a bite | 掃除しつつ一つつまむ | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_CHESS_MATCH.opt_2 | 說自己正在盤算天下大勢 | Say: busy plotting | 天下の大計を練っていると言う | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_GAMBLE_NIGHT_WALL.opt_2 | 乖乖回房間蓋好棉被睡覺 | Go back to bed | おとなしく寝る | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_GAMBLE_POP_QUIZ.opt_2 | 老老實實寫上「不知道」 | Write "no idea" | 正直に「不明」と書く | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_GAMBLE_SPEECH.opt_2 | 把麥克風推給旁邊的同學 | Pass it to a pal | 隣の同級生に押し付ける | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_GAMBLE_STRAY_PONY.opt_2 | 乖乖幫小馬刷毛順便聊天 | Brush the pony | おとなしくブラッシング | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_HORSE_TRIAL.opt_1 | 跳上去，祈禱不被甩下來 | Hop on and pray | 飛び乗って祈る | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_WINTER_BRAZIER.opt_2 | 悄悄藏起來，留著烤番薯 | Hide it, roast yams | こっそり隠して焼き芋用に | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_WINTER_BRAZIER.title | 火盆快熄了，柴只剩一根 | Low Coals, One Log | 炭が尽きかけ、薪は一本 | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_WINTER_FROZEN_INK.title | 硯台結冰，墨汁凍成一塊 | Frozen Inkstone | 硯が凍って墨も固まる | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_WINTER_HOT_POT.opt_1 | 回頭一筷子，夾回一塊肉 | Snatch one back | 箸で一切れ取り返す | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_WINTER_HOT_POT.opt_2 | 默默再煮一鍋，誰也不讓 | Cook a second pot | もう一鍋作って守る | A1 | 繁縮至寬≤10（現11） |
| ui.academy.season_event.SE_WINTER_ICE_SLIDE.opt_2 | 站在岸邊替大家加油喊話 | Cheer from the bank | 岸から声援を送る | A1 | 繁縮至寬≤10（現11） |
| ui.academy.ceremony.stat.lea | 統率 | Leadership | 統率力 | A2 | 英縮至寬≤3.2（現5） |
| ui.academy.chronicle.person.xun-shuang | 荀爽 | Xun Shuang | 荀爽 | A2 | 英縮至寬≤3.2（現5） |
| ui.academy.longzhong.gate.CLOSE | 杜門 | Close Gate | 杜門 | A2 | 英縮至寬≤3.2（現5） |
| ui.academy.longzhong.gate.DEATH | 死門 | Death Gate | 死門 | A2 | 英縮至寬≤3.2（現5） |
| ui.academy.longzhong.gate.SHOCK | 驚門 | Shock Gate | 驚門 | A2 | 英縮至寬≤3.2（現5） |
| ui.academy.luoyang.rank.1 | 一品三公之選 | Three Excellencies, First Rank | 一品三公の選 | A2 | 英縮至寬≤9.6（現15） |
| ui.academy.luoyang.rank.9 | 九品寒士 | Commoner, Ninth Rank | 九品寒士 | A2 | 英縮至寬≤6.4（現10） |
| ui.academy.trait.governance.name | 治政 | Governance | 内政 | A2 | 英縮至寬≤3.2（現5） |
| ui.academy.ux.deck_filter_peer | 同窗 | Classmates | 同窓 | A2 | 英縮至寬≤3.2（現5） |
| ui.academy.ux.stat_name.lea | 統率 | Leadership | 統率力 | A2 | 英縮至寬≤3.2（現5） |
| ui.academy.chronicle.desc.coming_of_age_trait | 承襲先祖門風 {0} | Inherited ancestral family style {0} | 先祖の家風{0}を継承した | A2 | 英縮至寬≤11.2（現17） |
| ui.academy.event.foot.season | 本季僅此一次 | Happens only once this season | 今季はこの一回のみ | A2 | 英縮至寬≤9.6（現14.5） |
| ui.academy.gradTitle.longzhong.S | 隆中策士魁首 | Longzhong Strategist Foremost | 隆中の策士筆頭 | A2 | 英縮至寬≤9.6（現14.5） |
| ui.academy.outing.spring_01.title | 春風放紙鳶 | Kite flying by the river | 春風の凧あげ | A2 | 英縮至寬≤8.0（現12） |
| ui.academy.ceremony.title | 結業典禮 | Graduation Ceremony | 卒業式 | A2 | 英縮至寬≤6.4（現9.5） |
| ui.academy.flow.tactic.TACA_05 | 注疏大全 | Complete Commentary | 注疏の大全 | A2 | 英縮至寬≤6.4（現9.5） |
| ui.academy.flow.tactic.TACA_10 | 虛實相生 | Feint and Substance | 虚実相生 | A2 | 英縮至寬≤6.4（現9.5） |
| ui.academy.chronicle.desc.lz_craft_repeating_crossbow | 完成發明【諸葛連弩】 | Completed invention: [Zhuge Repeating Crossbow] | 発明を完成：【諸葛連弩】 | A2 | 英縮至寬≤16.0（現23.5） |
| ui.academy.flow.season.SE_KITCHEN_HELP.title | 廚房缺人手 | The Kitchen Needs Hands | 厨房の人手不足 | A2 | 英縮至寬≤8.0（現11.5） |
| ui.academy.ceremony.section.factors | 結業因子 | Graduation Factors | 卒業因子 | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.ceremony.stat.int | 智力 | Intellect | 知力 | A2 | 英縮至寬≤3.2（現4.5） |
| ui.academy.ceremony.title.talent | 稱號「才高」 | Title: "Exceptional Talent" | 称号「才高」 | A2 | 英縮至寬≤9.6（現13.5） |
| ui.academy.chronicle.kind.longzhong_craft | 機巧工造 | Mechanism Crafting | 機巧工造 | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.chronicle.kind.youzhou_charge | 白馬衝陣 | White Horse Charge | 白馬衝陣 | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.deck.remove | 移出編組 | Remove from lineup | 編成から外す | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.festivalpage.title.stage | 風華首席 | Festival Champion! | 風華の首席！ | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.flow.season.SE_HERB_SHOP.a | 跟老大夫認藥 | Learn herbs from the doctor | 老医師に薬を教わる | A2 | 英縮至寬≤9.6（現13.5） |
| ui.academy.flow.title_enroll | 學府入學 | Academy Enrollment | 学府入学 | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.flow.yc.event.EVT_YINGSHUI_GATHERING.title | 潁水文會偶遇 | Yingshui Literary Gathering | 潁水文会の出会い | A2 | 英縮至寬≤9.6（現13.5） |
| ui.academy.gradTitle.jiangdong.C | 江東新進 | Jiangdong Newcomer | 江東の新進 | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.gradTitle.longzhong.B | 隆中門生 | Longzhong Disciple | 隆中の門人 | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.gradTitle.yingchuan.S | 潁水清談魁首 | Champion of Yingshui Debate | 潁水清談の筆頭 | A2 | 英縮至寬≤9.6（現13.5） |
| ui.academy.graduation.title | 學府結業 | Academy Graduation | 学府卒業 | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.longzhong.gate.HARM | 傷門 | Harm Gate | 傷門 | A2 | 英縮至寬≤3.2（現4.5） |
| ui.academy.longzhong.gate.LIFE | 生門 | Life Gate | 生門 | A2 | 英縮至寬≤3.2（現4.5） |
| ui.academy.longzhong.gate.OPEN | 開門 | Open Gate | 開門 | A2 | 英縮至寬≤3.2（現4.5） |
| ui.academy.longzhong.gate.REST | 休門 | Rest Gate | 休門 | A2 | 英縮至寬≤3.2（現4.5） |
| ui.academy.longzhong.invention.REPEATING_CROSSBOW | 諸葛連弩 | Repeating Crossbow | 諸葛連弩 | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.opportunity.title | 季初機遇 | Season Opportunity | 季初の機遇 | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.oppview.title | 季初機遇 | Season Opportunity | 季初の機遇 | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.prayer.title.TITLE_JUELUN | 絕倫 | Unrivaled | 絶倫 | A2 | 英縮至寬≤3.2（現4.5） |
| ui.academy.school_event.school_rnd_13.opt.climb | 自己爬上去解 | Climb up and free it myself | 自分で登って外す | A2 | 英縮至寬≤9.6（現13.5） |
| ui.academy.trait.naval_commander.name | 水戰 | Naval War | 水戦 | A2 | 英縮至寬≤3.2（現4.5） |
| ui.academy.ux.midterm_policy_title | 本期方針 | This Term's Policy | 今期の方針 | A2 | 英縮至寬≤6.4（現9） |
| ui.academy.ux.midterm_seg_top | 優等 | Excellent | 優秀 | A2 | 英縮至寬≤3.2（現4.5） |
| ui.academy.ux.stat_name.int | 智力 | Intellect | 知力 | A2 | 英縮至寬≤3.2（現4.5） |
| ui.academy.chronicle.desc.lz_craft | 完成發明 {0} | Completed invention: {0} | 発明を完成：{0} | A2 | 英縮至寬≤8.0（現11） |
| ui.academy.chronicle.kind.coming_of_age | 弱冠加冠禮 | Coming-of-Age Ceremony | 弱冠の加冠礼 | A2 | 英縮至寬≤8.0（現11） |
| ui.academy.ledger.next.need | 下一級需要 {0} 點 | Needs {0} points for the next level | 次の段階まで {0} 点必要 | A2 | 英縮至寬≤12.0（現16.5） |
| ui.academy.chronicle.kind.yc_evt_shuijing_question | 水鏡先生之問 | Master Shuijing's Question | 水鏡先生の問い | A2 | 英縮至寬≤9.6（現13） |
| ui.academy.chronicle.kind.yc_evt_yingshui_gathering | 潁水文會偶遇 | Chance Meeting at Yingshui | 潁水文会の出会い | A2 | 英縮至寬≤9.6（現13） |
| ui.academy.flow.yc.event.EVT_SHUIJING_QUESTION.title | 水鏡先生之問 | Master Shuijing's Question | 水鏡先生の問い | A2 | 英縮至寬≤9.6（現13） |
| ui.academy.school_event.school_rnd_19.opt.endure | 忍著繼續讀完 | Bear it and finish reading | 我慢して読み終える | A2 | 英縮至寬≤9.6（現13） |
| ui.academy.festivalpage.skip | 跳過 | Skip | スキップ | A3 | 日縮至寬≤3.0（現4） |
| ui.academy.festivalpage.start | 開賽 | Start | 開始する | A3 | 日縮至寬≤3.0（現4） |
| ui.academy.flow.yc.btn_skip | 略過 | Skip | スキップ | A3 | 日縮至寬≤3.0（現4） |
| ui.academy.gradscr.skip | 跳過 | Skip | スキップ | A3 | 日縮至寬≤3.0（現4） |
| ui.academy.int.btn.choose | 就這個 | Confirm | これに決める | A3 | 日縮至寬≤4.5（現6） |
| ui.academy.mobile.menu | 選單 | Menu | メニュー | A3 | 日縮至寬≤3.0（現4） |
| ui.academy.prayer.achv.CROSS_PASS | 越關 | Passed | 関門越え | A3 | 日縮至寬≤3.0（現4） |
| ui.academy.prayer.star.1 | 熒惑 | Mars | ケイワク | A3 | 日縮至寬≤3.0（現4） |
| ui.academy.prayer.star.3 | 太白 | Venus | タイハク | A3 | 日縮至寬≤3.0（現4） |
| ui.academy.prayer.star.5 | 鎮星 | Saturn | チンセイ | A3 | 日縮至寬≤3.0（現4） |
| ui.academy.rivalpage.verdict.draw | 平手 | Draw | 引き分け | A3 | 日縮至寬≤3.0（現4） |
| ui.academy.school_event.school_rnd_18.opt.join_fight | 衝進去一起摔 | Dive in and wrestle | 飛び込んで一緒に組み合う | A3 | 日縮至寬≤9.0（現12） |
| ui.academy.school_event.school_rnd_20.title | 偷溜去河邊 | River Sneak-Off | 川へこっそり抜け出す | A3 | 日縮至寬≤7.5（現10） |
| ui.academy.stage.course.friendship | 友情訓練 | Friendship | 友情トレーニング | A3 | 日縮至寬≤6.0（現8） |
| ui.academy.ux.grad_accept | 收下 | Accept | 受け取る | A3 | 日縮至寬≤3.0（現4） |
| ui.academy.chronicle.kind.luoyang_impeach | 士林清議 | Scholars' Censure | 士林の清議 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.chronicle.kind.yc_last_stand | 背水立論 | Last Stand Debate | 背水の立論 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.flow.name.jiangdong | 江東督府 | Jiangdong Command | 江東督府 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.flow.name.yingchuan | 潁川書院 | Yingchuan Academy | 潁川書院 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.flow.tactic.TACA_14 | 琴音亂心 | Unsettling Zither | 心乱す琴の音 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.gradTitle.jiangdong.B | 江東練士 | Jiangdong Trainee | 江東の錬士 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.gradTitle.longzhong.A | 隆中高士 | Longzhong Scholar | 隆中の高士 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.gradTitle.longzhong.C | 隆中初客 | Longzhong Visitor | 隆中の初客 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.gradTitle.yingchuan.B | 潁川學子 | Yingchuan Scholar | 潁川の学徒 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.int.trait_seed | 先祖門風 | Ancestral Bearing | 先祖の家風 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.outing.preview.visitedLast | 上次去過 | Visited last time | 前回訪問 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.progress_review.milestone.graduation | 結業考評 | Graduation Review | 卒業考査 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.ux.deck_resonance_off | 未達門檻 | Threshold not met | 条件未達 | A2 | 英縮至寬≤6.4（現8.5） |
| ui.academy.chronicle.desc.yc_debate_setback | 心力不濟，辯難受挫 | Drained of spirit, the debate faltered | 心力が足りず、論難に敗れた | A2 | 英縮至寬≤14.4（現19） |
| academy.guide.energy.title | 精力不夠了 | Running low on energy | 気力が足りない | A2 | 英縮至寬≤8.0（現10.5） |
| ui.academy.flow.lobby.menu_resume | 學府修業中 | Academy (in progress) | 学府（修業中） | A2 | 英縮至寬≤8.0（現10.5） |
| ui.academy.jiangdong.formation.WARSHIP_RAM | 艨艟衝鋒陣 | Warship Ram Formation | 艨艟衝鋒陣 | A2 | 英縮至寬≤8.0（現10.5） |
| ui.academy.flow.season.SE_BROKEN_BRUSH.b | 削竹自己做筆 | Carve a brush from bamboo | 竹を削って筆を作る | A2 | 英縮至寬≤9.6（現12.5） |
| ui.academy.school_event.school_rnd_25.opt.give_mentor | 交給教官處理 | Hand it to the instructor | 教官に渡して任せる | A2 | 英縮至寬≤9.6（現12.5） |
| ui.academy.outingmenu.seasonLeft | 本季剩餘 {0} 次 | Outings left this season: {0} | 今季の残り外出 {0} 回 | A2 | 英縮至寬≤10.4（現13.5） |
| ui.academy.factordraw.writeback.blue | 寫入傳承：{0}資質 | Written to lineage: {0} potential | 伝承に記録：{0}の資質 | A2 | 英縮至寬≤12.0（現15.5） |
| ui.academy.event.foot.school | 本次修業僅此一次 | Happens only once this study term | この修業期間で一度きり | A2 | 英縮至寬≤12.8（現16.5） |
| ui.academy.rankboard.more | 還有 {0} 筆未顯示 | {0} more not shown | ほか {0} 件は表示されていません | A3 | 日縮至寬≤11.2（現14.5） |
| ui.academy.flow.season.SE_ELDER_TALK.a | 趕緊掏出筆記本請教 | Whip out your notebook | 大急ぎで手帳を取り出して教えを請う | A3 | 日縮至寬≤13.5（現17） |
| ui.academy.awakenview.title | 天賦覺醒 | Talent Awakening | 天賦覚醒 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.ceremony.factor.color.green | 綠因子 | Green Factor | 緑の因子 | A2 | 英縮至寬≤4.8（現6） |
| ui.academy.ceremony.stat.pol | 政治 | Politics | 政治力 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.ceremony.stat.str | 武力 | Strength | 武勇 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.chronicle.desc.ly_promote | 晉升為{0}品 | Promoted to rank {0} | {0}品に昇進 | A2 | 英縮至寬≤7.2（現9） |
| ui.academy.chronicle.kind.injury_healed | 傷勢痊癒 | Injury Recovered | 負傷の回復 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.chronicle.kind.jiangdong_parade | 長江大閱兵 | Great Yangtze Review | 長江大閲兵 | A2 | 英縮至寬≤8.0（現10） |
| ui.academy.chronicle.kind.midterm_met | 期中達標 | Midterm Goal Met | 中間目標達成 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.chronicle.kind.yc_master_endorsement | 名士評語 | Scholar's Review | 名士の評語 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.chronicle.kind.youzhou_ambush | 堅壁設伏 | Fortified Ambush | 堅壁設伏 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.chronicle.person.chen-qun | 陳群 | Chen Qun | 陳群 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.encounter.garden.title | 後園小聚 | Garden gathering | 裏庭の集い | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.encounter.hill.title | 山坡偶遇 | Hillside meeting | 丘での出会い | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.encounter.market.title | 集市邂逅 | Market encounter | 市場の出会い | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.enrollpage.ancestor_tag | 先祖 | Ancestor | 先祖 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.enrollpage.help_title | 入學說明 | Enrollment Guide | 入学の説明 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.factordraw.color.green | 綠因子 | Green Factor | 緑の因子 | A2 | 英縮至寬≤4.8（現6） |
| ui.academy.factordraw.target.lifespan | 壽命 | Lifespan | 寿命 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.festivalpage.continue | 繼續 | Continue | 次へ | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.festivalpage.reward.affinity | 好感 | Affinity | 好感度 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.flow.name.youzhou | 幽州演武堂 | Youzhou Martial Hall | 幽州演武堂 | A2 | 英縮至寬≤8.0（現10） |
| ui.academy.flow.season.SE_GHOST_STORY.title | 夜半鬼故事 | Midnight Ghost Story | 夜更けの怪談 | A2 | 英縮至寬≤8.0（現10） |
| ui.academy.flow.season.SE_NEW_STUDENT.a | 一路帶他走到講堂 | Walk him all the way to the hall | 講堂まで付き添う | A2 | 英縮至寬≤12.8（現16） |
| ui.academy.flow.settle.mentor_bonus | 含師承共鳴加成 {0}% | Includes Mentor Resonance bonus {0}% | 師弟共鳴ボーナス {0}% 込み | A2 | 英縮至寬≤13.6（現17） |
| ui.academy.flow.tactic.TACA_04 | 經義正名 | Define the Terms | 経義の正名 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.flow.tactic.TACA_06 | 春秋筆法 | Annals Brushwork | 春秋の筆法 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.gradTitle.jiangdong.A | 江東俊才 | Jiangdong Gifted | 江東の俊才 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.gradTitle.yingchuan.A | 潁川才俊 | Yingchuan Talent | 潁川の俊才 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.gradTitle.yingchuan.C | 潁川初學 | Yingchuan Novice | 潁川の初学 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.graduation.shop_balance | 剩餘學識點 {0} | Knowledge points left: {0} | 残り学識ポイント {0} | A2 | 英縮至寬≤9.6（現12） |
| ui.academy.graduation.stat_total | 五維總和 {0} | Five-ability total {0} | 五能力合計 {0} | A2 | 英縮至寬≤8.0（現10） |
| ui.academy.int.btn.graduate | 結業 | Graduate | 修了 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.int.midterm.NOURISH.name | 養精蓄銳 | Nourish and Rest | 英気を養う | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.jiangdong.formation.TOWER_FORTRESS | 樓船固守方陣 | Tower Fortress Formation | 楼船固守方陣 | A2 | 英縮至寬≤9.6（現12） |
| ui.academy.mark.yingchuan | 潁川清談印記 | Yingchuan Discourse Mark | 潁川清談の印 | A2 | 英縮至寬≤9.6（現12） |
| ui.academy.mobile.lock_debate | 先清談 | Debate first | 先に清談 | A2 | 英縮至寬≤4.8（現6） |
| ui.academy.outing.place.teahouse | 茶館 | Teahouse | 茶屋 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.outing.spring_02.title | 逛春日集市 | Spring market stroll | 春の市場めぐり | A2 | 英縮至寬≤8.0（現10） |
| ui.academy.outingmenu.dest.teahouse.name | 茶館 | Teahouse | 茶屋 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.outingmenu.reason.tutorBond | 羈絆未達門檻 | Bond not high enough yet | 絆がまだ足りません | A2 | 英縮至寬≤9.6（現12） |
| ui.academy.prayer.title.TITLE_GUANJUE | 冠絕 | Peerless | 冠絶 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.rivalpage.continue | 繼續 | Continue | 次へ | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.rivalpage.verdict.lose | 惜敗 | So Close | 惜敗 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.school_event.school_rnd_15.title | 清明留校 | Qingming Stay-In | 清明に居残り | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.school_event.school_rnd_17.title | 老兵架式 | Veteran's Stance | 老兵の構え | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.school_event.school_rnd_27.title | 重陽登高 | Double 9th Climb | 重陽の登高 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.stage.fx.success | 訓練成功 | Training success | 修練成功 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.summercampview.policy.BALANCED.name | 均衡 | Balanced | 均等 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.trait.TRT_SAIWAI_BAIZHAN.name | 塞外百戰 | Frontier Veteran | 塞外百戦 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.trait.strategy.name | 謀略 | Strategy | 知略 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.ux.deck_filter_famous | 名士 | Scholars | 有識者 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.ux.deck_resonance | 師承共鳴 | Mentor Resonance | 師承の共鳴 | A2 | 英縮至寬≤6.4（現8） |
| ui.academy.ux.stat_name.pol | 政治 | Politics | 政治力 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.ux.stat_name.str | 武力 | Strength | 武勇 | A2 | 英縮至寬≤3.2（現4） |
| ui.academy.deck.sum_none | 尚未放入任何卡 | No cards placed yet | まだカードが入っていません | A3 | 日縮至寬≤10.5（現13） |
| ui.academy.event.effect_none | 沒有明顯變化 | No clear change | はっきりした変化はない | A3 | 日縮至寬≤9.0（現11） |
| ui.academy.factordraw.writeback.red | 寫入傳承：壽命因子 | Written to lineage: lifespan factor | 伝承に記録：寿命の因子 | A2 | 英縮至寬≤14.4（現17.5） |
| ui.academy.campus.acad_15.lea_fail | 練習平平穩穩結束 | Practice ended without incident | 稽古は無難に終わった | A2 | 英縮至寬≤12.8（現15.5） |
| ui.academy.lineageentry.kaimeng.locked | 開蒙：結業後開放 | Kaimeng: opens after graduation | 開蒙：卒業後に解放 | A2 | 英縮至寬≤12.8（現15.5） |
| ui.academy.flow.season.SE_BLAMED_SEAL.b | 笑著打圓場帶過 | Smooth it over with a laugh | 笑ってごまかす | A2 | 英縮至寬≤11.2（現13.5） |
| ui.academy.flow.season.SE_BROKEN_BRUSH.a | 換一支新筆重寫 | Buy a new brush and rewrite | 新しい筆で書き直す | A2 | 英縮至寬≤11.2（現13.5） |
| ui.academy.rankboard.title | 學府結業風雲榜 | Academy Graduation Rankings | 学府卒業風雲榜 | A2 | 英縮至寬≤11.2（現13.5） |
| ui.academy.school_event.school_rnd_15.opt.eat_together | 陪教官坐著吃完 | Sit and eat with instructor | 教官と並んで食べきる | A2 | 英縮至寬≤11.2（現13.5） |
| ui.academy.school_event.school_rnd_16.title | 野炊少了米 | Picnic, No Rice | ピクニックで米切れ | A3 | 日縮至寬≤7.5（現9） |
| ui.academy.school_event.school_rnd_23.title | 月餅分不均 | Uneven Mooncakes | 月餅が割り切れない | A3 | 日縮至寬≤7.5（現9） |
| ui.academy.campus.acad_24.lea_fail | 安穩通過檢查 | Passed the check safely | 無事に検査を通った | A2 | 英縮至寬≤9.6（現11.5） |
| ui.academy.mark.longzhong | 隆中奇謀印記 | Longzhong Strategy Mark | 隆中奇策印記 | A2 | 英縮至寬≤9.6（現11.5） |
| ui.academy.progress_review.title | 學府進度回顧 | Academy Progress Review | 学府進捗レビュー | A2 | 英縮至寬≤9.6（現11.5） |
| ui.academy.secretgrant.old_strategist.name | 老軍師的夜談 | Old Strategist by Night | 老軍師の夜話 | A2 | 英縮至寬≤9.6（現11.5） |
| ui.academy.chronicle.kind.midterm_missed | 期中未達標 | Midterm Goal Missed | 中間目標未達 | A2 | 英縮至寬≤8.0（現9.5） |
| ui.academy.deck.title | 支援卡編組 | Support Card Lineup | 支援カード編成 | A2 | 英縮至寬≤8.0（現9.5） |
| ui.academy.flow.season.SE_ELDER_TALK.b | 聽他把當年勇講第三遍 | Hear his glory days for the third time | 昔の武勇伝を三度目まで聞く | A2 | 英縮至寬≤16.0（現19） |
| ui.academy.flow.sess.ledger_open | 學識點帳本 | Study Points Ledger | 学識点の帳簿 | A2 | 英縮至寬≤8.0（現9.5） |
| ui.academy.ledger.title | 學識點帳本 | Study Points Ledger | 学識点の台帳 | A2 | 英縮至寬≤8.0（現9.5） |
| ui.academy.flow.season.SE_MARKET_TRIP.b | 跟著小販吆喝看熱鬧 | Follow the hawkers and gawk | 物売りの掛け声につられて見物する | A3 | 日縮至寬≤13.5（現16） |
| ui.academy.flow.settle.no_gain | 本回合五維沒有變化 | No stat change this turn. | このターンの能力変化はありません | A3 | 日縮至寬≤13.5（現16） |
| ui.academy.school_event.school_rnd_23.opt.eat_it | 說我吃，你們別吵了 | I'll eat it, stop arguing | 私が食べるから喧嘩はやめてと言う | A3 | 日縮至寬≤13.5（現16） |
| ui.academy.school_event.school_rnd_26.opt.pick_one | 老實說最喜歡兵法課 | Say tactics class is my fave | 兵法の授業が一番好きと正直に言う | A3 | 日縮至寬≤13.5（現16） |
| ui.academy.stage.goal.grade | 衝刺 {0} 級 | Aim for rank {0} | {0} ランクを目指す | A3 | 日縮至寬≤6.8（現8） |
| ui.academy.flow.season.SE_AUTUMN_LEAF_RAKE.a | 默默把整條路掃乾淨 | Quietly sweep the whole path clean | 黙って道全体をきれいに掃く | A2 | 英縮至寬≤14.4（現17） |
| ui.academy.chronicle.kind.resonance | 重大共鳴 | Major Resonance | 大きな共鳴 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.chronicle.kind.talent_awaken | 天賦覺醒 | Talent Awakened | 才能の目覚め | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.chronicle.kind.train_failed | 訓練失敗 | Training Failed | 訓練の失敗 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.chronicle.kind.train_sprain | 操練扭傷 | Training Sprain | 稽古の捻挫 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.chronicle.kind.yc_debate | 潁水清談 | Yingshui Debate | 潁水の清談 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.flow.int.kind.RESONANCE | 重大共鳴 | Major resonance | 大共鳴 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.flow.tactic.TACA_09 | 裝病誘敵 | Feigned Illness | 仮病の誘い | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.flow.tactic.TACA_15 | 連環巧計 | Chain Stratagem | 連環の妙計 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.flow.title_session | 學府修業 | Academy Studies | 学府修業 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.gradTitle.youzhou.B | 幽州健兒 | Youzhou Warrior | 幽州の健児 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.gradTitle.youzhou.C | 幽州新兵 | Youzhou Recruit | 幽州の新兵 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.int.midterm.BALANCE.name | 補強均衡 | Balanced Growth | 弱点の補強 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.outing.winter_02.title | 寺廟撞鐘 | The temple bell | 寺の鐘つき | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.stage.fx.fail | 訓練失手 | Training failed | 修練失敗 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.ux.grad_ancestor | 傳承對象 | Legacy Ancestor | 継承の相手 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.ux.grad_return | 回到學府 | Back to Academy | 学府に戻る | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.ux.grad_tactics | 獲得戰法 | Tactics Learned | 習得した戦法 | A2 | 英縮至寬≤6.4（現7.5） |
| ui.academy.flow.season.SE_LOST_PURSE.title | 拾得失物 | A Lost Purse | 落とし物を拾う | A3 | 日縮至寬≤6.0（現7） |
| ui.academy.rivalpage.title.final | 期末比試 | Final Duel | 期末テスト対決 | A3 | 日縮至寬≤6.0（現7） |
| ui.academy.rivalpage.title.midterm | 期中比試 | Midterm Duel | 中間テスト対決 | A3 | 日縮至寬≤6.0（現7） |
| ui.academy.season_event.SE_LOST_PURSE.title | 拾得失物 | Purse! | 落とし物を拾う | A3 | 日縮至寬≤6.0（現7） |
| ui.academy.campus.acad_28.title | 去郊外河堤踏青 | An Outing on the Riverbank | 郊外の川堤で野遊び | A2 | 英縮至寬≤11.2（現13） |
| ui.academy.mobile.burstMentor | 教官 +{0} | Instructor +{0} | 教官 +{0} | A2 | 英縮至寬≤5.6（現6.5） |
| ui.academy.school_event.school_rnd_14.opt.lead_way | 親自帶他走一趟 | Walk them there personally | 自分で案内してあげる | A2 | 英縮至寬≤11.2（現13） |
| ui.academy.session.mentor | 教官：{0} | Instructor: {0} | 教官：{0} | A2 | 英縮至寬≤5.6（現6.5） |
| ui.academy.chronicle.desc.lineage_burst_none | 這次先人遺風沒有湧現 | No ancestral legacy stirred this time | 今回は先人の遺風は現れなかった | A2 | 英縮至寬≤16.0（現18.5） |
| ui.academy.lineageentry.factor.written | 結業因子：已寫回傳承 | Graduation factors: written to legacy | 卒業因子：継承に書き戻し済み | A2 | 英縮至寬≤16.0（現18.5） |
| ui.academy.summercampview.policy.BALANCED.desc | 五維平均加成，不冒險 | Even boost to all five stats, no risk | 五能力を均等に強化。リスクなし | A2 | 英縮至寬≤16.0（現18.5） |
| academy.guide.welcome.title | 歡迎來到學府 | Welcome to the Academy | 学府へようこそ | A2 | 英縮至寬≤9.6（現11） |
| ui.academy.ceremony.factor.color.blue | 藍因子 | Blue Factor | 青の因子 | A2 | 英縮至寬≤4.8（現5.5） |
| ui.academy.chronicle.person.pang-degong | 龐德公 | Pang Degong | 龐德公 | A2 | 英縮至寬≤4.8（現5.5） |
| ui.academy.factordraw.color.blue | 藍因子 | Blue Factor | 青の因子 | A2 | 英縮至寬≤4.8（現5.5） |
| ui.academy.flow.sess.midterm_proj | 預估 {0} | Projected {0} | 予想 {0} | A2 | 英縮至寬≤4.8（現5.5） |
| ui.academy.flow.sess.phase.CULMINATION | 大成期 | Culmination | 大成期 | A2 | 英縮至寬≤4.8（現5.5） |
| ui.academy.luoyang.rank.3 | 三品公卿子弟 | Noble Heir, Third Rank | 三品公卿子弟 | A2 | 英縮至寬≤9.6（現11） |
| ui.academy.midtermbar.projected | 預估 {0} | Projected {0} | 予想 {0} | A2 | 英縮至寬≤4.8（現5.5） |
| ui.academy.summercampview.status.inProgress | 修習中 | In progress | 修練中 | A2 | 英縮至寬≤4.8（現5.5） |
| ui.academy.ux.deck_threshold | 門檻 {0} | Threshold {0} | 条件 {0} | A2 | 英縮至寬≤4.8（現5.5） |
| ui.academy.flow.sess.prayer_overflow | 溢出轉成學識點 +{0} | Overflow became study points +{0} | あふれた分が学識点に +{0} | A2 | 英縮至寬≤13.6（現15.5） |
| ui.academy.flow.enroll.err.failed | 入學失敗：{0} | Enrollment failed: {0} | 入学に失敗：{0} | A2 | 英縮至寬≤8.8（現10） |
| ui.academy.chronicle.desc.midterm_choice | 選定方針 {0} | Chose policy {0} | 方針「{0}」を選んだ | A3 | 日縮至寬≤7.5（現8.5） |
| ui.academy.campus.acad_07.title | 射藝考核遇上側風 | Crosswind at the Archery Test | 弓術考査に横風 | A2 | 英縮至寬≤12.8（現14.5） |
| ui.academy.campus.acad_22.title | 總彩排走位轉太快 | Turning Too Fast at Rehearsal | 総稽古の回りが速すぎ | A2 | 英縮至寬≤12.8（現14.5） |
| ui.academy.flow.season.SE_OVERSLEPT.a | 一路狂奔趕上晨課 | Sprint to catch morning class | 朝の授業へ全力で走る | A2 | 英縮至寬≤12.8（現14.5） |
| academy.guide.mentorGlow.title | 教官的默契 | Instructor in sync | 教官との息 | A2 | 英縮至寬≤8.0（現9） |
| ui.academy.chronicle.kind.yc_evt_xun_library | 荀氏藏書閣 | Xun Family Library | 荀氏の蔵書閣 | A2 | 英縮至寬≤8.0（現9） |
| ui.academy.flow.yc.event.EVT_XUN_LIBRARY.title | 荀氏藏書閣 | Xun Family Library | 荀氏の蔵書閣 | A2 | 英縮至寬≤8.0（現9） |
| ui.academy.school_event.school_rnd_29.opt.smash_ice | 用槍尾把冰敲碎 | Smash ice with spear butt | 槍の石突で氷を砕く | A2 | 英縮至寬≤11.2（現12.5） |
| ui.academy.ux.grad_title | 學府結業成績單 | Academy Graduation Report | 学府修了成績表 | A2 | 英縮至寬≤11.2（現12.5） |
| academy.grad.more | 看全部 | See All | すべて見る | A3 | 日縮至寬≤4.5（現5） |
| ui.academy.midterm.status.reachable | 可達標 | Reachable | 達成見込み | A3 | 日縮至寬≤4.5（現5） |
| ui.academy.outingmenu.reason.seasonLimit | 本季外出次數已用完 | No outings left this season | 今季の外出回数は使い切りました | A3 | 日縮至寬≤13.5（現15） |
| ui.academy.rivalpage.diff.lose | {0}比你多 {1} 分 | {0} leads by {1} | {0}が{1}点リードしました | A3 | 日縮至寬≤9.0（現10） |
| ui.academy.schoolselect.status.open | 可進入 | Open | 入学できる | A3 | 日縮至寬≤4.5（現5） |
| ui.academy.awakenview.times | 一生可覺醒 {0}／{1} 次 | Awakened {0}/{1} times in a lifetime | 生涯の覚醒 {0}/{1} 回 | A2 | 英縮至寬≤14.4（現16） |
| ui.academy.deck.slot_locked_shrine | 祠堂 4 級開放 | Opens at Shrine level 4 | 祠堂レベル4で開放 | A2 | 英縮至寬≤10.4（現11.5） |
| ui.academy.campus.acad_08.title | 放榜前的無聲緊張 | Silent Nerves Before Results | 発表前の静かな緊張 | A2 | 英縮至寬≤12.8（現14） |
| ui.academy.ceremony.section.prayer | 女神祈禱 | Goddess Prayer | 女神の祈り | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.chronicle.kind.goddess_prayer | 女神祈禱 | Goddess Prayer | 女神の祈祷 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.chronicle.kind.midterm_choice | 期中考評 | Midterm Review | 中間考評 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.chronicle.kind.yc_debate_setback | 清談受挫 | Debate Setback | 清談の挫折 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.chronicle.person.guo-jia | 郭嘉 | Guo Jia | 郭嘉 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.deck.confirm | 確定編組 | Confirm lineup | 編成を確定 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.flow.canteen.short | 食堂 | Canteen | 食堂 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.flow.int.kind.MIDTERM | 期中考評 | Midterm review | 中間考査 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.flow.season.SE_BROKEN_BRUSH.title | 斷了的筆 | A Broken Brush | 折れた筆 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.flow.season.SE_DEBATE_HALL.b | 當聽眾記筆記 | Listen and take notes | 聴き役で筆記する | A2 | 英縮至寬≤9.6（現10.5） |
| ui.academy.flow.sess.ledger_none | 尚無紀錄 | No records yet | 記録なし | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.flow.sess.same_school | 同校加成 ×{0} | Same-school bonus ×{0} | 同校ボーナス ×{0} | A2 | 英縮至寬≤9.6（現10.5） |
| ui.academy.flow.settle.confirm | 確認 | Confirm | 確認 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.gradscr.tag.int | 謀士預備 | Future Advisor | 謀士候補 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.gradscr.tag.lea | 統帥預備 | Future Marshal | 統帥候補 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.gradscr.tag.str | 猛將預備 | Future Warlord | 猛将候補 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.int.midterm.STRENGTH.name | 強項深耕 | Focus Strength | 強みの伸長 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.int.tactic_unknown | 未知戰法 | Unknown tactic | 未知の戦法 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.jiangdong.season.guest_lecture | 客座名師巡講 | Guest Scholar Lecture | 客員名師巡講 | A2 | 英縮至寬≤9.6（現10.5） |
| ui.academy.ledger.source.midterm | 期中考評 | Midterm review | 中間考査 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.ledger.source.prayer | 女神祈禱 | Goddess Prayer | 女神の祈り | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.longzhong.invention.EIGHT_FORMATION_TABLE | 八陣演武沙盤 | Eight Formation Table | 八陣演武の砂盤 | A2 | 英縮至寬≤9.6（現10.5） |
| ui.academy.longzhong.season.guest_lecture | 客座名師巡講 | Guest Scholar Lecture | 客員名師巡講 | A2 | 英縮至寬≤9.6（現10.5） |
| ui.academy.longzhong.trait.TIANGONG.name | 巧匠天工 | Master Artisan | 匠の天工 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.luoyang.season.guest_lecture | 客座名師巡講 | Guest Scholar Lecture | 客員名師巡講 | A2 | 英縮至寬≤9.6（現10.5） |
| ui.academy.mobile.card_earth | 地利 | Terrain | 地の利 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.mobile.preview_mentor | 教官 +{0}% | Instructor +{0}% | 教官 +{0}% | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.mobile.wide_leave_sub | 進度保留 | Progress saved | 進行は保持 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.outingmenu.recuperate.name | 靜心療養 | Quiet Recovery | 静養 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.prayer.achv.STAR_RESONANCE | 星輝共鳴 | Star Resonance | 星輝の共鳴 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.prayer.title | 女神祈禱 | Goddess Prayer | 女神の祈祷 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.progress_review.milestone.midterm | 期中考評 | Midterm Review | 期中考査 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.rankboard.grade.A | A 級 | Grade A | A級 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.rankboard.grade.B | B 級 | Grade B | B級 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.rankboard.grade.C | C 級 | Grade C | C級 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.rankboard.grade.S | S 級 | Grade S | S級 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.school_event.school_rnd_13.opt.cut_line | 剪線，風箏不要了 | Cut the line, ditch the kite | 糸を切って凧は諦める | A2 | 英縮至寬≤12.8（現14） |
| ui.academy.school_event.school_rnd_16.opt.split_share | 把乾糧平均分一分 | Split the dry rations evenly | 乾物の食糧を均等に分ける | A2 | 英縮至寬≤12.8（現14） |
| ui.academy.school_event.school_rnd_24.opt.all_night | 通宵猛背 | Cram all night | 徹夜で猛暗記 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.school_event.school_rnd_32.opt.write_thanks | 認真寫一長串感謝 | Write a long, sincere thanks | 心を込めて長い感謝を書く | A2 | 英縮至寬≤12.8（現14） |
| ui.academy.secretgrant.quiet_scholar.name | 藏書閣的舊卷 | Old Scroll in Archive | 蔵書閣の古い巻 | A2 | 英縮至寬≤9.6（現10.5） |
| ui.academy.stage.course.rainbow | 彩圈 | Rainbow | 虹 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.tacticreplace.giveUp | 放棄 | Give up | やめる | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.trait.TRT_QIAOJIANG_TIANGONG.name | 巧匠天工 | Master Artisan | 天工の匠 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.trait.military_commander.name | 統軍 | Command | 統率 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.trait.righteousness.name | 忠義 | Loyalty | 忠義 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.ux.event_once | 本季僅此一次 | Only once this season | 今季限りの機会 | A2 | 英縮至寬≤9.6（現10.5） |
| ui.academy.ux.five_stats | 五維能力 | Five Abilities | 五能力 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.ux.grad_strength | 實力 | Current | 現在値 | A2 | 英縮至寬≤3.2（現3.5） |
| ui.academy.ux.midterm_title | 期中考評 | Midterm Review | 中間考査 | A2 | 英縮至寬≤6.4（現7） |
| ui.academy.youzhou.season.guest_lecture | 客座名師巡講 | Guest Scholar Lecture | 客員名師巡講 | A2 | 英縮至寬≤9.6（現10.5） |
| ui.academy.deck.detail_boost | 專長課加成　+{0}% | Specialty class bonus  +{0}% | 専門課の加成　+{0}% | A2 | 英縮至寬≤12.0（現13） |
| ui.academy.flow.season.SE_RAINY_BOOKHOUSE.title | 大雨把你困在書樓 | Rained In at the Library | 大雨で書楼に閉じ込められた | A3 | 日縮至寬≤12.0（現13） |
| ui.academy.flow.sess.log_empty | 選擇訓練或休息。 | Choose to train or rest. | 訓練か休息を選んでください | A3 | 日縮至寬≤12.0（現13） |
| ui.academy.awakenview.chance | 覺醒機率 {0}% | Awakening chance {0}% | 覚醒確率 {0}% | A2 | 英縮至寬≤8.8（現9.5） |
| ui.academy.event.effect | 預估效果：{0} | Estimated effect: {0} | 予想効果：{0} | A2 | 英縮至寬≤8.8（現9.5） |
| ui.academy.flow.enroll.tokens | 入學令 {0} 張 | Admission tokens: {0} | 入学令 {0} 枚 | A2 | 英縮至寬≤8.8（現9.5） |
| ui.academy.graduation.traits_none | 新解鎖特質：無 | New trait unlocked: None | 新解放特性：なし | A2 | 英縮至寬≤11.2（現12） |
| ui.academy.school_event.school_rnd_13.opt.call_help | 喊趙雲教官幫忙 | Call Instructor Zhao Yun | 趙雲教官に助けを呼ぶ | A2 | 英縮至寬≤11.2（現12） |
| ui.academy.flow.season.SE_BLAMED_SEAL.title | 印章蓋錯了 | Wrong Seal | 判を押し間違えた | A3 | 日縮至寬≤7.5（現8） |
| ui.academy.school_event.school_rnd_24.title | 考前抱佛腳 | Last-Minute Cram | 試験前の一夜漬け | A3 | 日縮至寬≤7.5（現8） |
| ui.academy.season_event.SE_BLAMED_SEAL.title | 印章蓋錯了 | Bad stamp | 印を押し間違えた | A3 | 日縮至寬≤7.5（現8） |
| ui.academy.stage.fx.skip | 點一下跳過 | Tap to skip | タップでスキップ | A3 | 日縮至寬≤7.5（現8） |
| ui.academy.event_page.effect.bond_self | 教官好感 {0} | Instructor bond {0} | 教官の好感 {0} | A2 | 英縮至寬≤8.0（現8.5） |
| ui.academy.lineageentry.btn.enter | 進入傳承頁 | Enter Legacy Page | 継承ページへ | A2 | 英縮至寬≤8.0（現8.5） |
| ui.academy.oppview.empty | 這一季沒有可挑的機遇 | No opportunity to pick this season | 今季は選べる機遇がありません | A2 | 英縮至寬≤16.0（現17） |
| ui.academy.summercampselect.pick | 選這個方針 | Choose this focus | この方針にする | A2 | 英縮至寬≤8.0（現8.5） |
| ui.academy.chronicle.desc.injury_healed_time | 傷勢隨時間痊癒了 | The injury healed over time | 負傷は時間とともに癒えた | A2 | 英縮至寬≤12.8（現13.5） |
| ui.academy.school_event.school_rnd_15.opt.read_alone | 拿著糰子回房讀書 | Take the cakes back to read | 団子を持って部屋で読書 | A2 | 英縮至寬≤12.8（現13.5） |
| ui.academy.school_event.school_rnd_17.opt.say_dream | 老實說是夢裡學的 | Say I learned it in a dream | 正直に夢で習ったと言う | A2 | 英縮至寬≤12.8（現13.5） |
| ui.academy.school_event.school_rnd_22.opt.guard_road | 加派人手守住糧道 | Add more guards on the road | 人手を増やして糧道を守る | A2 | 英縮至寬≤12.8（現13.5） |
| ui.academy.settle.mentor | 師恩 Lv.{0}，加成 +{1}% | Mentor Gratitude Lv.{0}, bonus +{1}% | 師恩 Lv.{0}、ボーナス +{1}% | A2 | 英縮至寬≤15.2（現16） |
| ui.academy.ceremony.factor.color.red | 紅因子 | Red Factor | 赤の因子 | A2 | 英縮至寬≤4.8（現5） |
| ui.academy.chronicle.kind.yc_train_setback | 強行苦讀受挫 | Forced Study Setback | 無理な苦学の挫折 | A2 | 英縮至寬≤9.6（現10） |
| ui.academy.deck.slot_empty_readonly | 空槽位 | Empty slot | 空きの枠 | A2 | 英縮至寬≤4.8（現5） |
| ui.academy.factordraw.color.red | 紅因子 | Red Factor | 赤の因子 | A2 | 英縮至寬≤4.8（現5） |
| ui.academy.flow.sess.aptitude | 適性 {0} | Aptitude {0} | 適性 {0} | A2 | 英縮至寬≤4.8（現5） |
| ui.academy.flow.sess.phase.FOUNDATION | 建基期 | Foundation | 基礎期 | A2 | 英縮至寬≤4.8（現5） |
| ui.academy.mark.jiangdong | 江東水師印記 | Jiangdong Fleet Mark | 江東水軍印記 | A2 | 英縮至寬≤9.6（現10） |
| ui.academy.mark.youzhou | 幽州鐵騎印記 | Youzhou Cavalry Mark | 幽州鉄騎印記 | A2 | 英縮至寬≤9.6（現10） |
| ui.academy.midterm.status.nearMiss | 差一點 | Close call | あと一歩 | A2 | 英縮至寬≤4.8（現5） |
| ui.academy.mobile.burstBanner | 大爆發 | Mega Burst | 大爆発 | A2 | 英縮至寬≤4.8（現5） |
| ui.academy.oppview.effect.skillPoints | 學識點 +{0} | Study points +{0} | 学識点 +{0} | A2 | 英縮至寬≤7.2（現7.5） |
| ui.academy.prayer.ring.WHITE | 白光環 | White Ring | 白の輪 | A2 | 英縮至寬≤4.8（現5） |
| ui.academy.rivalpage.diff.draw.even | 你和{0}同分 | You tied with {0} | {0}と同点です | A2 | 英縮至寬≤7.2（現7.5） |
| ui.academy.ux.deck_empty_slot | 空槽位 | Empty slot | 空き枠 | A2 | 英縮至寬≤4.8（現5） |
| ui.academy.ux.midterm_policy_pick | 三選一 | Choose one | 一つ選ぶ | A2 | 英縮至寬≤4.8（現5） |
| ui.academy.school_event.school_rnd_23.opt.cut_equal | 拿尺量，切成一樣大 | Use a ruler, cut them equal | 定規で測って同じ大きさに切る | A3 | 日縮至寬≤13.5（現14） |
| ui.academy.flow.sess.midterm_proj_none | 預估：尚無趨勢 | Projected: no trend yet | 予想：まだ傾向なし | A2 | 英縮至寬≤11.2（現11.5） |
| ui.academy.flow.sess.prayer_clipped | 總量上限扣除 {0} | Trimmed by total cap: {0} | 総量上限で減少 {0} | A2 | 英縮至寬≤11.2（現11.5） |
| ui.academy.lineageentry.kaimeng.ready | 開蒙：可以開始 | Kaimeng: ready to begin | 開蒙：始められます | A2 | 英縮至寬≤11.2（現11.5） |
| ui.academy.midtermbar.projected_none | 預估：尚無趨勢 | Projected: no trend yet | 予想：まだ傾向なし | A2 | 英縮至寬≤11.2（現11.5） |
| ui.academy.chronicle.kind.master_hint | 師承提示 | Mentor's Hint | 師からの助言 | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.chronicle.kind.season_event | 學府事件 | Academy Event | 学府の出来事 | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.deck.add | 加入編組 | Add to lineup | 編成に加える | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.flow.season.SE_NEW_STUDENT.b | 把指路木牌讓他看 | Point him to the signboard | 案内板を指さして教える | A2 | 英縮至寬≤12.8（現13） |
| ui.academy.flow.tactic.TACA_02 | 薦賢連線 | Referral Line | 推挙の縁 | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.gradTitle.youzhou.A | 幽州精銳 | Youzhou Elite | 幽州の精鋭 | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.gradscr.tag.warrior | 武官路線 | Military Path | 武官コース | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.help.session.title | 修業說明 | Academy Guide | 修業の説明 | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.inherit.default_ancestor | 宗族先祖 | Clan Ancestor | 宗族の先祖 | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.prayer.frame.2 | 女神降臨 | Goddess Comes | 女神の降臨 | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.prayer.frame.3 | 學子祈禱 | Students Pray | 学子の祈り | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.prayer.frame.5 | 教官與支援卡加持 | Instructors & Support Buff | 教官・サポート加護 | A2 | 英縮至寬≤12.8（現13） |
| ui.academy.school_event.school_rnd_14.opt.draw_map | 畫張簡單地圖給他 | Draw a simple map for them | 簡単な地図を描いて渡す | A2 | 英縮至寬≤12.8（現13） |
| ui.academy.ux.grad_traits | 獲得特質 | Traits Earned | 獲得した特性 | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.youzhou.mode.RECON | 邊境巡哨 | Border Patrol | 辺境巡哨 | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.youzhou.mode.REGULAR | 常規操練 | Regular Drill | 常規訓練 | A2 | 英縮至寬≤6.4（現6.5） |
| ui.academy.graduation.traits | 新解鎖特質：{0} | New trait unlocked: {0} | 新解放特性：{0} | A2 | 英縮至寬≤10.4（現10.5） |

## 二、用語與自然度問題（人工讀過，依嚴重度）

| 嚴重度 | 鍵 | 繁 | 現行英 | 現行日 | 問題 | 建議 |
|---|---|---|---|---|---|---|
| 高 | ui.academy.event.stat.knowledge、ui.academy.mobile.knowledge、ui.academy.festivalpage.reward.knowledge、ui.academy.season_event 相關 reward 鍵、ui.academy.graduation.shop_balance | 學識點 | Learning / Study Pts / Study Pt / Study points / Knowledge points | 学識点 | 同一概念英文至少 5 種譯法；「Learning」與「學識點」語意不符 | 統一 Study Points |
| 高 | ui.academy.mobile.energy、ui.academy.ux.effect_energy、ui.academy.ux.energy_line、ui.academy.event.stat.energy | 精力 | Energy | 活力／気力／体力／精力 混用 | 日文同一概念多種譯法 | 統一 気力 |
| 高 | ui.academy.ceremony.stat.cha、ui.academy.ux.stat_name.cha、ui.academy.event.stat.cha | 魅力 | Charm / CHA | 人望／魅力／魅力値 混用 | 日文同一屬性三種譯法，「人望」語意偏移 | 統一 魅力 |
| 高 | ui.academy.ux.stat_short.cha／int／lea／pol／str | 魅／智／統／政／武 | CHA／INT／LEA／POL／STR | 望／知／率／治／武 | 日文縮寫把雙字詞拆成單字（魅力→望、統率→率、政治→治），單獨顯示語意不明 | 改為與 stat_name 對應的單字（魅／知／統／政／武） |
| 高 | ui.academy.flow.season.SE_BROKEN_BRUSH.title 與 ui.academy.season_event.SE_BROKEN_BRUSH.title | 斷了的筆 | A Broken Brush ／ Brush! | 折れた筆 | 同一事件兩組英文標題，「Brush!」生硬且不一致 | 統一 A Broken Brush |
| 高 | ui.academy.flow.yc.event.EVT_FINAL_STRATEGY.title 與 ui.academy.chronicle.kind.yc_evt_final_strategy | 終考：王佐之策 | Final Exam: Strategy of a Royal Advisor ／ Strategy of a Sage Advisor | 最終試験：王佐の策 ／ 終考：王佐の策 | 同一事件英文不一致（Royal／Sage） | 統一 Strategy of a Sage Advisor |
| 中 | ui.academy.inherit.title_rite | 第 {0} 回合・弱冠先祖感應 | Turn {0} · Coming-of-Age Resonance | 第{0}ターン・元服先祖感応 | 日文「元服」與同檔其他鍵「弱冠の加冠礼／弱冠の礼」不一致 | 改 弱冠 |
| 中 | ui.academy.ux.grad_mentor、ui.academy.deck.kind.mentor、ui.academy.session.mentor 等 | 教官／師承對象 | Mentor／Instructor／Instr. 混用 | 教官／師匠 混用 | 同一角色三種英文、兩種日文 | 統一 Instructor；日文統一 教官 |
| 中 | ui.academy.int.midterm.BALANCE.name | 補強均衡 | Balanced Growth | 弱点の補強 | 日文只保留「補強」，與 Balanced 語意不完全對應 | 日文改 バランスの補強 |
| 中 | ui.academy.ledger.use.tactic | 買戰法 | Buy tactic | 戦法を習得 | 「買」譯成「習得（學會）」，與 graduation 購買語意不符 | 日文改 戦法を購入 |
| 中 | ui.academy.midterm.status.*、ui.academy.ux.midterm_seg_low | 未達標 | Missed／Below／Not yet／Failed | 未達／未達成 | 同一狀態多種英文 | 統一 Missed |
| 中 | ui.academy.flow.sess.mood.LOW | 低落 | Off | 不調 | 英文 "Off" 易被誤讀為關閉 | 改 Low |
| 中 | ui.academy.mobile.decide、ui.academy.mobile.confirm_again、ui.academy.flow.settle.confirm | 決定／確認 | Pick／Tap to Confirm／Confirm | 決定／確認 混用 | 同類按鈕語意與英文不統一 | 按鈕統一 Confirm |
| 中 | ui.academy.outing.autumn_04.title | 銀杏寺 | The ginkgo temple | 銀杏の寺 | 同系列標題冠詞與大小寫不一致（其他多為 Title Case 無冠詞） | 改 Ginkgo Temple |
| 低 | ui.academy.prayer.stat.*（rayer.stat） | 統率／政治 | Lead／Policy | 統率力／政治力 | 英文 Lead／Policy 與 ceremony.stat 的 Leadership／Politics 不一致 | 統一 Leadership／Politics |
| 低 | ui.academy.mobile.lock_debate | 先清談 | Debate first | 先に清談 | 英文略生硬 | 可保留，或改 Debate First |
| 低 | ui.academy.ux.effect_up、ui.academy.ux.effect_down | 增益格式 | "{0} +" ／ "{0} -" | "{0}：+" ／ "{0} −" | 日文全形冒號與英文格式不一致 | 統一 "{0}+" 格式 |
| 低 | ui.academy.graduation_event.GRAD_BANQUET.opt_1 | 敬每位教官一杯 | Toast Instr. | 教官に献杯 | 按鈕文字用縮寫 Instr. | 改 Toast Each Instructor（寬度允許時） |
| 低 | ui.academy.graduation_event.GRAD_GATE_LOOK_BACK.line | 晨光灑在書院匾額上… | Dawn lights the plaque… | 朝日が書院の額を照らす… | 英文省略主詞、電報式，與中文語氣不一致 | 改完整句，例：Morning light falls on the academy plaque. |

## 三、未檢查範圍與限制

- 本次已人工閱讀：全部被機械旗標的鍵（606）的繁／英／日，以及所有未被旗標的短字串（650）。
- 未逐句讀完：長句內文（body／desc／line 等非短字串，約 1,200 鍵）僅依寬度規則檢查，未逐句審讀自然度。
- A2 規則對 2–4 字的繁中標籤會大量命中（英文詞本身較寬），屬規則的結構性結果，建議人工判斷是否放寬。
- 分支：origin/pkg/1230-a（2026-12-28 17:27，比 origin/pkg/1229-a 新）。來源檔案為該分支的合併後 JSON（與 parts/ 應一致；未逐檔比對 parts）。
- 工作樹未改動、未切分支、未 commit。暫存於 /tmp/claude-0/s/590036988004/scratchpad/acad/。
