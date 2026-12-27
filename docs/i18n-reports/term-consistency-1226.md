# 四語術語一致性稽核

範圍：`assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json` 與 `parts/`。每語系合併後 19,125 鍵。以 zh-TW 值「包含該詞」選鍵，再用字串規則判定譯法。本次只新增本報告，未修改語系檔。

## 結論

- 共檢查 29 詞：指定 20 詞（「玉/玉璧」合併計；教官與教官券、代打與委任分開計），另加武將、主將、軍師、糧草、黃金、銀兩、大廳、太守府、府庫。府庫幾近一致。
- 需要處理的有 19 詞：奧義、虎符、玉璧、結義、出征、教官、教官券、主公、戰報、代打、委任、武將、主將、軍師、糧草、黃金、銀兩、大廳、太守府。
- zh-CN 在術語上沒有分歧；問題集中在 en，其次是 ja。
- 最優先三項：年終典禮「玉璧」實為靈玉、教官的 en 譯名（29 鍵用 Instructor／Tutor）、出征的 en／ja 譯名。

## 閱讀方式

- 「現有各種譯法」為鍵數；一鍵同時出現兩種譯法時兩邊都計，所以合計可能大於總鍵數。
- 「皆不符」＝找不到任何已知譯法（改寫、省略、代名詞，或誤譯），需人工看。
- 「影響鍵數」＝用了其他譯法且未出現建議譯法的鍵數，不含「皆不符」。其中部分是合理意譯，屬上限而非待改清單。
- zh-CN：下列各詞全部照字形轉簡，沒有譯法分歧，故表中每詞只列一行彙總。

## 總表

| 詞（zh-TW 鍵數） | 語言 | 現有各種譯法（鍵數） | 建議統一 | 影響鍵數 |
|---|---|---|---|---|
| 奧義（60） | zh-CN | 奥义 60 | 維持現狀 | 0 |
| 奧義 | en | Ultimate 49、art 4、Secret technique 2、Ougi 2、Secret 1；皆不符 2 | Ultimate | 9 |
| 虎符（59） | zh-CN | 虎符 59 | 維持現狀 | 0 |
| 虎符 | en | Tally 49、Tiger Tally 11 | Tally（首次介紹或物品說明可用 Tiger Tally） | 10 |
| 靈玉（13） | zh-CN | 灵玉 13 | 維持現狀 | 0 |
| 靈玉 | en | Gems 13 | Gems（已一致） | 0 |
| 玉璧（13） | zh-CN | 玉璧 13 | 維持現狀 | 0 |
| 玉璧 | en | jade 8、Jade Disc 3、disc 1；皆不符 1 | 年終典禮貨幣改 Gems（見說明）；工藝品用 Jade Disc | 9（含 disc/jade） |
| 玉璧 | ja | 玉璧 11、ぎょくへき 1；皆不符 1 | 貨幣跟隨決定（建議 霊玉）；工藝品用 玉璧 | 1（僅假名 1 鍵；貨幣改名另計） |
| 結義（36） | zh-CN | 结义 36 | 維持現狀 | 0 |
| 結義 | en | Oath 25、Sworn 16、Pact 2；皆不符 1 | 名詞 Oath、形容 Sworn（兩者並存可接受） | 0 |
| 結義 | ja | 契り 19、義兄弟 7、誓い 5、結義 5、義盟 2、義の友 1；皆不符 1 | 系統詞「契り」；桃園結義固定「桃園の誓い」 | 3（另需把「桃園の契り」改「桃園の誓い」） |
| 姻緣（5） | zh-CN | 姻缘 5 | 維持現狀 | 0 |
| 姻緣 | en | Romance 1、Love 1、Match 1、Married/Marriage 1；皆不符 1 | 依語境（求籤 Romance、婚姻狀態 Married）；標題宜用 Bonds & Marriage | 0（僅標題 1 鍵） |
| 姻緣 | ja | 縁談 2、縁結び 1、縁組 1、既婚 1 | 依語境，不強制統一 | 0 |
| 紀事（2） | zh-CN | 纪事 2 | 維持現狀 | 0 |
| 紀事 | en | Chronicle 1、Aftermath 1 | Chronicle；「戰後紀事」保留 Aftermath | 0 |
| 戰法（76） | zh-CN | 战法 76 | 維持現狀 | 0 |
| 戰法 | en | Tactic 74、Skill 2；皆不符 2 | Tactic | 0（2 鍵為「技能」語境） |
| 戰法 | ja | 戦法 74；皆不符 2 | 戦法；場景戰法建議改「場面戦法」 | 0（另有「場面効果」2 鍵） |
| 軍令狀（2） | zh-CN | 军令状 2 | 維持現狀 | 0 |
| 軍令狀 | en | War Pledge 2 | War Pledge（已一致） | 0 |
| 出征（40） | zh-CN | 出征 40、出战 1 | 維持現狀 | 0 |
| 出征 | en | Sortie 14、March 9、Battle/Go/Lead troops 8、Expedition 6、Campaign 3、Deploy 3；皆不符 2 | 按鈕／名詞 Sortie；對白動詞可用 March | 15（含可接受的意譯） |
| 出征 | ja | 出陣 30、出征 8、遠征 1、出撃 1；皆不符 1 | 出陣 | 9 |
| 換將（4） | zh-CN | 换将 4 | 維持現狀 | 0 |
| 換將 | en | Swap 4 | Swap（已一致） | 0 |
| 換將 | ja | 交代 4 | 交代（已一致） | 0 |
| 酒樓（14） | zh-CN | 酒楼 14 | 維持現狀 | 0 |
| 酒樓 | en | Tavern 13、Inn 1；皆不符 1 | Tavern | 0（Inn 為「客棧」） |
| 酒樓 | ja | 酒楼 13、酒場 1 | 酒楼（「酒樓茶館客棧」分類可用 酒場） | 0 |
| 教官（102） | zh-CN | 教官 102 | 維持現狀 | 0 |
| 教官 | en | Mentor 65、Instructor 26、Tutor 3；皆不符 10 | Mentor | 27 |
| 教官 | ja | 教官 95、指導官 2、師匠/先生 1；皆不符 5 | 教官 | 2 |
| 教官券（4） | zh-CN | 教官券 4 | 維持現狀 | 0 |
| 教官券 | en | Mentor Ticket 2、Ticket（省略） 2 | Mentor Ticket（窄欄位若放不下需另議） | 2 |
| 教官券 | ja | 教官チケット 2、教官券 1、券（省略） 1 | 教官チケット | 2 |
| 主公（158） | zh-CN | 主公 158 | 維持現狀 | 0 |
| 主公 | en | my lord 70、Lord 62、you/your 20；皆不符 16 | 對白 my lord、敘述 the lord；you 可接受 | 0（皆不符者需逐鍵看） |
| 主公 | ja | 殿 63、主君 43、主公 28；皆不符 24 | 對白稱呼「殿」、敘述／UI「主君」 | 28（「主公」28 鍵） |
| 戰報（18） | zh-CN | 战报 18 | 維持現狀 | 0 |
| 戰報 | en | Report 6、Battle Report 5、Log 4、Season Report 2、Battle Highlights 1 | Battle Report／Report；僅戰場 HUD 小按鈕保留 Log | 4（4 鍵用 Log，其中 2 鍵是 HUD 可保留） |
| 戰報 | ja | 戦報 18 | 戦報（已一致） | 0 |
| 小報（3） | zh-CN | 小报 3 | 維持現狀 | 0 |
| 小報 | en | Gazette 2、issue 1 | Gazette | 0 |
| 小報 | ja | 新聞 2；皆不符 1 | 三国新聞（已一致） | 0 |
| 代打（6） | zh-CN | 代打 6 | 維持現狀 | 0 |
| 代打 | en | Autoplay 5、Auto-deploy 1、Auto（其他） 1 | Autoplay | 1 |
| 代打 | ja | オート 3、おまかせ 2、自動代打 1 | おまかせ（與按鈕一致） | 4 |
| 委任（12） | zh-CN | 委任 12 | 維持現狀 | 0 |
| 委任 | en | Delegate/Delegation 8、Assign 1、Proxy 1、Auto 1、handle 1 | Delegate（不可用 Auto，會與代打混淆） | 4（handle 1 鍵為自然句可保留） |
| 委任 | ja | 委任 11、任せ 2 | 委任 | 0 |
| 武將（212） | zh-CN | 武将 212 | 維持現狀 | 0 |
| 武將 | en | General 136、Officer 26、Hero 21、Warrior 1、Commander 1；皆不符 29 | General | 47（泛指「大家」的句子可保留意譯） |
| 武將 | ja | 武将 194、将 8；皆不符 15 | 武将（複合詞中的「将」可接受） | 0 |
| 主將（97） | zh-CN | 主将 97 | 維持現狀 | 0 |
| 主將 | en | Commander 47、(main/primary) General 31、Lead 16、Officer 2；皆不符 6 | Commander | 44 |
| 主將 | ja | 主将 92；皆不符 5 | 主将 | 0 |
| 軍師（22） | zh-CN | 军师 22 | 維持現狀 | 0 |
| 軍師 | en | Strategist 14、Advisor 8 | Strategist | 8 |
| 糧草（96） | zh-CN | 粮草 96 | 維持現狀 | 0 |
| 糧草 | en | Grain 59、Provisions 16、Supplies 16、Food 13；皆不符 2 | Grain（資源名） | 35 |
| 糧草 | ja | 兵糧 82、糧草 9、食糧/食料 1；皆不符 5 | 兵糧 | 9 |
| 黃金（89） | zh-CN | 黄金 89 | 維持現狀 | 0 |
| 黃金 | en | Gold 89 | Gold（已一致） | 0 |
| 黃金 | ja | 金 63、黄金 25、金貨 2 | 資源名統一「金」（目前多數） | 26 |
| 銀兩（101） | zh-CN | 银两 101 | 維持現狀 | 0 |
| 銀兩 | en | Silver 100；皆不符 1 | Silver（已一致） | 0 |
| 銀兩 | ja | 銀 53、銀両 48 | 銀両 | 53 |
| 大廳（34） | zh-CN | 大厅 34 | 維持現狀 | 0 |
| 大廳 | en | Hall 18、Lobby 14；皆不符 2 | 導覽目的地 Lobby；建築／房間（幕府大廳等）保留 Hall | 18（含可保留的 Hall） |
| 大廳 | ja | 広間/大広間 16、ロビー 9、ホール 7、本営 1；皆不符 2 | 導覽目的地 ロビー；建築／房間用 広間 | 23（含可保留的 広間） |
| 太守府（11） | zh-CN | 太守府 11 | 維持現狀 | 0 |
| 太守府 | en | Governor Hall 5、Governor('s) Office 3、Governor's Hall/Residence/其他 1；皆不符 2 | Governor's Office | 6 |
| 府庫（39） | zh-CN | 府库 39 | 維持現狀 | 0 |
| 府庫 | en | Treasury 35、Vault 1、Storehouse/Depot 1；皆不符 3 | Treasury | 1 |
| 府庫 | ja | 府庫 36、蔵/倉 1；皆不符 3 | 府庫（已一致） | 0 |
| 城池血量（0） | 三語 | zh-TW 中沒有任何鍵含此詞 | 不適用 | 0 |
| 玉（其他單字用法，63） | en／ja | en：jade 46；皆不符 17；ja：玉 57；皆不符 6 | 非單一術語，不統一 | 0 |

## 少數譯法的例鍵

### 奧義

- en
  - Secret（1）：`lineage.burst.hint.secret`
  - Secret technique（2）：`ui.academy.oppview.slotFull`、`ui.academy.oppview.skillUnknown`
  - Ougi（2）：`ui.academy.finalalloc.ougi.locked_no_skill`、`ui.academy.finalalloc.ougi.locked_grade_too_low`
  - art（4）：`ui.academy.gradscr.lineage.family_btn`、`ui.academy.lineageentry.familyArt.none`、`ui.academy.lineageentry.familyArt.active`、`ui.academy.lineageentry.familyArt.inherited`
  - 皆不符（2）：`combo.rule.ultimate`、`combo.battle.ultimate`

### 虎符

- en
  - Tiger Tally（10）：`UI_TALLY_GET`、`UI_SPIRIT_TALLY_CAST`、`life.script.afterlife`、`ui.fate.retire_weapon`

### 玉璧

- en
  - disc（1）：`life.work.work_jade_carving_4.desc`
  - jade（8）：`ui.ceremony.reward`、`ui.ceremony.claimed`、`ui.ceremony.act2.top3`、`ui.ceremony.act1.intro`
  - 皆不符（1）：`ui.ceremony.roast.1`
- ja
  - ぎょくへき（1）：`life.play.appraisal.r1`
  - 皆不符（1）：`ui.ceremony.roast.1`

### 結義

- en
  - 皆不符（1）：`oath.noteNotReady`
- ja
  - 義の友（1）：`life.routine.rt_youth_03.alt`
  - 義盟（2）：`life.file.grudge.O`、`SWORN.TITLE.TRIPLE.10.NAME`
  - 皆不符（1）：`oath.noteNotReady`

### 姻緣

- en
  - 皆不符（1）：`life.throw.mtc.fb.l1`

### 戰法

- en
  - 皆不符（2）：`ui.academy.shop.spend_tactic`、`battle.tally.bai-ma.lore.body`
- ja
  - 皆不符（2）：`battle.gambit.default.desc`、`battle.gambit.default.label`

### 出征

- en
  - Campaign（3）：`ui.mission.block.on-sortie`、`ui.domestic.raise.why.food2`、`ui.general.quip.zhang-yi-shu`
  - Deploy（3）：`oath.swornPartner`、`sortie.issue.SAME_BLOODLINE`、`prisonerDisposal.res.joined_sub`
  - Expedition（6）：`ui.hall.btn.expedition`、`ui.onboarding.sortie_hint`、`ui.onboarding.growth.label`、`ui.onboarding.growth.action`
  - Battle/Go/Lead troops（4）：`sortie.summary`、`ui.deployForm.btn.go`、`ui.general.quip.lv-dai`、`ui.general.ux.career_none`
  - 皆不符（2）：`scout.cancel`、`help.tip.ally.3`
- ja
  - 遠征（1）：`ui.academy.longzhong.trait.TIANGONG.desc`
  - 出撃（1）：`oath.swornPartner`
  - 出征（7）：`settle.head.pool`、`settle.sortie.pool`、`life.ultimate.noodles.desc`、`ui.battle.autoplay.no_sortie`
  - 皆不符（1）：`ui.general.quip.lv-dai`

### 酒樓

- en
  - 皆不符（1）：`life.routine.rt_prime_02.noon`

### 教官

- en
  - Tutor（3）：`ui.academy.outingmenu.dest.tutor.name`、`ui.academy.outingmenu.dest.tutor.desc`、`ui.academy.progress_review.tutor_label`
  - Instructor（24）：`ui.mission.block.mentor`、`ui.ceremony.board.mentor.desc`、`ui.general.overview.role.Mentor`、`ui.academy.hidden.reborn_old_soul.text`
  - 皆不符（10）：`instructor.album.empty`、`ui.academy.festival.r2.normal`、`ui.academy.campus.acad_05.scene`、`ui.academy.campus.acad_02.int_ok`
- ja
  - 指導官（2）：`ui.academy.deck.kind.mentor`、`ui.academy.ux.deck_filter_mentor`
  - 皆不符（5）：`instructor.album.empty`、`instructor.gacha.shard.use`、`ui.academy.campus.acad_05.scene`、`ui.academy.campus.acad_01.cha_ok`

### 教官券

- en
  - Ticket（省略）（2）：`instructor.gacha.cost.rule`、`instructor.gacha.confirm.ticket`
- ja
  - 教官券（1）：`instructor.gacha.confirm.ticket`
  - 券（省略）（1）：`instructor.gacha.cost.rule`

### 主公

- en
  - 皆不符（16）：`life.throw.lrd.fb.l1`、`ui.passerby.recruit.05`、`ui.seasonNews.item.birth`、`ui.general.quip.xu-huang`
- ja
  - 主公（28）：`help.tip.beauty.1`、`life.throw.zone.lrd`、`life.throw.lrd.fb.l1`、`life.throw.lrd.fb.name`
  - 皆不符（24）：`help.tip.war.1`、`ui.breed.child_born`、`ui.passerby.recruit.05`、`ui.avatarTalk.generic.4`

### 戰報

- en
  - Log（4）：`battle.log.toggle`、`battle.hud.fn.log`、`ui.bresult.btn.report`、`ui.bresult.report.title`

### 小報

- ja
  - 皆不符（1）：`ui.seasonNews.roast.good.Playful`

### 代打

- en
  - Auto-deploy（1）：`battle.log.auto_sortie`
- ja
  - 自動代打（1）：`battle.log.auto_sortie`
  - オート（3）：`battle.duel.log.auto_accept`、`battle.duel.log.auto_reject`、`ui.battle.autoplay.no_sortie`

### 委任

- en
  - Assign（1）：`UI_HALL_TASK_ASSIGN`
  - Proxy（1）：`battle.hud.fn.delegate`
  - Auto（1）：`battle.log.delegate`
  - handle（1）：`UI_HALL_SCRIPT_AI_ASSIGN`

### 武將

- en
  - Warrior（1）：`ui.opening.youth_pick.career.general`
  - Hero（20）：`UI_NAV_GENERALS`、`ui.drawres.hint`、`ui.bag.where.job`、`ui.bag.note.pick`
  - Officer（26）：`oath.confirm`、`oath.ritualDone`、`oath.noteNoCandidate`、`ui.idleProposal.busy`
  - 皆不符（29）：`UI_DUEL_TITLE`、`duel.challenge`、`ui.general.name`、`life.street.hint`
- ja
  - 皆不符（15）：`UI_DUEL_TITLE`、`duel.challenge`、`ui.glossary.str.body`、`ui.glossary.int.body`

### 主將

- en
  - Officer（1）：`oath.swornPending`
  - Lead（16）：`scout.slotGap`、`scout.slotInfo`、`sortie.leadBusy`、`scout.loadoutHelp`
  - (main/primary) General（30）：`ui.feat.healthy`、`scout.loadoutHelp`、`ui.feat.noGeneralLost`、`scout.loadoutHelpDefault`
  - 皆不符（6）：`oathHall.lead`、`oathHall.leadNone`、`oathHall.noteNeedLead`、`battle.rotate.siege_cost`
- ja
  - 皆不符（5）：`battle.deploy.mode.general`、`ultimate.desc.ult_diao_chan_4`、`mission.def.ESP_TRAITOR_HUNT.s.a1cfd3d1`、`mission.def.ESP_TRAITOR_HUNT.s.e73bf45a`

### 軍師

- en
  - Advisor（8）：`battle.defeat.tip.time_up`、`battle.defeat.tip.no_sortie`、`battle.defeat.diagnosis_head`、`battle.strategist.unassigned`

### 糧草

- en
  - Food（10）：`sortie.summary`、`battle.log.turn`、`settle.sortie.pool`、`settle.aft.gain_food`
  - Provisions（16）：`ui.domestic.res.food`、`battle.log.food_empty`、`mission.story.6d2137b7`、`ui.mission.ux.recon_sub`
  - Supplies（12）：`toast.no_grain`、`battle.log.restart`、`battle.deploy_failed`、`battle.log.turn_start`
  - 皆不符（2）：`mission.story.e4e18b74`、`mission.def.DOM_FAMINE_RELIEF.s.c785cacb`
- ja
  - 食糧/食料（1）：`life.ultimate.tofu.desc`
  - 糧草（9）：`ui.treasury.outlook`、`ui.listing.grainDelist`、`life.bank.exchange_body`、`life.bank.exchange_done`
  - 皆不符（5）：`mission.story.7cf61d1b`、`TEABREW.comment.good.04`、`world.event.intel_scout_report.headline`、`mission.def.DOM_FAMINE_RELIEF.s.e3fa802b`

### 黃金

- ja
  - 金貨（2）：`UI_SHOP_TAB_GOLD`、`UI_TALLY_BREAKTHROUGH_COST`
  - 黄金（24）：`prisonChoose.gold`、`battle.pow.recruit`、`ui.payroll.balance`、`ui.governor.ux.cost`

### 銀兩

- en
  - 皆不符（1）：`life.encounter_street.earn_failed`
- ja
  - 銀（53）：`help.tip.intel.1`、`help.tip.grocery.1`、`life.wallet.silver`、`ui.ceremony.reward`

### 大廳

- en
  - Hall（18）：`UI_HALL_TITLE`、`prisonChoose.back`、`ui.hall.board.title`、`UI_HALL_THEME_SWITCH`
  - 皆不符（2）：`ui.bresult.btn.prepare`、`life.praise.archery.loyal.male.1`
- ja
  - ホール（7）：`prisonChoose.back`、`ui.lobby.mount.failed`、`prisonerDisposal.back`、`prisonerDisposal.done`
  - 広間/大広間（16）：`UI_HALL_TITLE`、`sortie.emptyHint`、`ui.hall.board.title`、`UI_HALL_THEME_SWITCH`
  - 皆不符（2）：`ui.bresult.btn.prepare`、`life.praise.archery.loyal.male.1`

### 太守府

- en
  - Governor's Hall/Residence/其他（1）：`ui.domestic.raise.why.gold`
  - Governor Hall（5）：`dev.unlock.rank3`、`ui.governor.title`、`dev.group.unlock_rank`、`ui.reward.source.daily_supply`
  - 皆不符（2）：`ui.onboarding.daily.desc`、`life.routine.rt_prime_02.morning`

### 府庫

- en
  - Vault（1）：`ui.bresult.dest.treasury`
  - 皆不符（3）：`life.job.library.off`、`life.bank.exchange_done`、`life.job.library.working`
- ja
  - 皆不符（3）：`life.job.library.off`、`life.bank.exchange_done`、`life.job.library.working`

### 補充：「桃園の契り」與「桃園の誓い」並存

用「桃園の契り」的有 1 鍵：`oath.ritualTitle`。

## 刻意保留的差異（不要機械取代）

- **玉 與 靈玉、玉璧**：玉雕、玉佩、玉璽、玉花驄等是工藝品、信物或專有名詞，與貨幣無關。
- **代打 與 委任**：兩個功能，按鈕並列，譯名必須不同。
- **戰報**：戰場 HUD 的「Log」是空間受限的紀錄按鈕；戰後面板才是 Report。
- **大廳**：「回大廳」是畫面導覽，「幕府大廳」等是場所名稱。
- **主公**：日文「殿」用於當面稱呼，「主君」用於旁述，是敬語差異。
- **姻緣、紀事**：籤詩、婚姻狀態、戰後段落標題語意不同。
- **出征**：對白中的 march／deploy 是動詞用法。
- **酒樓／客棧**：Tavern 與 Inn 是不同場所。
- **武將、主將**：主將是一隊的指揮者，不等於武將；建議 General 與 Commander 分開使用。

## 需要先決定的事（比用詞統一更重要）

1. **年終典禮的「玉璧」其實是靈玉。** `assets/scripts/ui/scenes/lobby/LobbySeasonPanels.ts` 把 `outcome.gems` 代入 `ui.ceremony.claimed`（「玉璧 +{2}」），`core/systems/YearEndCeremonyReward.ts` 入帳的幣別是 `gems`。en 目前寫 Jade，玩家會以為是另一種貨幣。建議 zh-TW 源文改「靈玉」後三語跟進（en 依規定為 Gems）。其他典禮鍵用的 `reward.jade` 欄位推定相同，但本次只追到 `ui.ceremony.claimed` 的實際入帳。
2. **`life.praise.*` 的 en／ja 疑似整批錯位。** 共 80 鍵；抽看 16 鍵，只有 1 鍵語意相符，其餘像是別鍵的譯文（例：`life.praise.fishing.loyal.male.1` 講釣大魚，en 卻是練槍時想著主公的命令）。這不是術語問題，建議另開任務整批核對。
3. **zh-CN 殘留繁體。** 用少量繁體字抽查即有 13 鍵（例：`life.play.jade_carving.line.start`、`HORSE.longwen.desc`）。只是下限，未做完整掃描。

螢幕文字規定：四語系值中未發現獨立的「AI」字樣（鍵名含 AI 不影響顯示）；本報告建議譯法均未使用。

## 可靠度與限制

- 鍵數由腳本以固定規則計算，可重現；譯法變體以抽樣與檢視「皆不符」清單整理，未逐鍵通讀。
- 選鍵用子字串比對，可能把複合詞一起算入（例如「虎符精華」算入虎符、「太守府」不含單獨的「太守」）。
- 判定只看該鍵是否出現某譯法，無法確認那個字是否就是在譯該詞。例如 Lord、General、Hall、金 可能指句中別的東西，這幾列的數字僅供參考。
- 專名清楚的詞（靈玉、虎符、奧義、戰法、教官、軍師）可靠度高。
- 僅稽核語系檔，未檢查程式或資料表中寫死的文字，也未檢查欄寬。
