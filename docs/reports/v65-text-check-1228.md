# v65 候選版畫面文字唯讀檢查

範圍：第一年新流程（FirstYearGoals、Year1*、FirstYearFlow 等）、續戰、大爆發。比對基準 fe7aeec738..HEAD。
路徑相對於 /tmp/claude-0/s/630551815126/scratchpad/wt-v65 。未改動任何檔案。以下皆為靜態檢查，未實機看畫面。

## 一、v65 公開前該修

### 1. 第一年開場信：相鄰兩段講同一件事
- 位置：assets/scripts/core/systems/OpeningLetter.ts:74-77、assets/scripts/ui/scenes/LobbyScene.ts:4658、assets/resources/i18n/zh-TW.json:1131
- 原文（實際畫面相鄰兩段）：「門外有六個少年在吵架，吵的是誰先撿到我的。」／「六位少年已經在門口吵著誰先報到。準備好了，就按下：推開大門。」
- 問題：新版信文改成「醒來」版後，程式仍只把最後一段（「先出去看看吧。反正餅也吃完了。」）換成舊的結尾，結果六少年吵架連講兩次，語氣也不接。四語都一樣（en／ja／zh-CN 還會夾一段繁中，見第 4 項）。
- 建議：改 copy.letter.opening.ending_first_year 與程式後備字，例如「先出去看看吧。反正餅也吃完了。準備好了，就按下：推開大門。」，三語譯文一起改。

### 2. 舊詞「推進季節」（按鈕用字是「推進一季」）
- assets/resources/i18n/zh-TW.json:12573 year1.first.year_end.advance「推進季節」（這就是首年目標卡的按鈕，Year1GoalsPanel.ts:66）→「推進一季」
- zh-TW.json:12571 year1.first.season_done「…或推進季節」→「…或推進一季」
- assets/scripts/core/systems/FirstYearGoals.ts:114、115、116、120、121（後備字）
- assets/scripts/ui/core/Year1GoalsController.ts:106、107、113、115、116、117（後備字）
- i18n-src/lobby.zh-TW.json:84、86 及同檔其他 year1.first.*
- i18n-requests/first-year-focus-done-1228b.json（season_done、season_done_short、year_end.advance）；PROG-first-year-final-text-1229a.json（winter_gift_v2、winter_gift_short_v2、season_done_worked、season_done_worked_short）
- zh-CN 對應「推进季节」→「推进一季」（main、i18n-src、translations）。
- 只改 main 不夠：尚未併入的鍵畫面吃的是程式後備字，兩邊都要改。

### 3. 申請檔仍是舊字，併入時會蓋掉新字（主檔優先於程式後備）
| 鍵 | 申請檔 | 申請檔現值 | 程式現值 |
|---|---|---|---|
| ui.opening.intro.p2_first_year | PROG-first-year-final-text-1229a.json:285 | 「你是不是又在回味那段三國舊作？…全息頭盔…」 | 「不知道睡了多久，好像做了一個很長的夢。…」（NewPlayerOpening.ts:65） |
| ui.ceremony.roast.first_year | 同上 :250 | 「評審團擦了擦眼鏡…」 | 「評審團揉了揉眼睛…」（FirstYearText.ts:39） |
| shopChoose.jade.short | PROG-gems-name-1228b.json:5 | 「靈玉不夠，沒有買成」 | 「靈玉不足，沒有買成」（ShopChooseController.ts:132） |
| shopChoose.jade.cant | 同上 :26 | 「靈玉不夠」 | 「靈玉不足」（:192） |
- 各自的 translations（en／ja／zh-CN）也還是舊內容（p2 仍講舊遊戲與頭盔；zh-CN roast 仍「擦了擦眼镜」、jade 仍「灵玉不够」）。建議連同譯文一起改。
- 目前 zh-TW 畫面顯示的是程式新字，沒有立即壞掉；但 v65 前若跑翻譯併入就會退回舊字。

### 4. en／ja／zh-CN：第一年與續戰大量字串沒併入主翻譯檔（若這三語對外可選）
- 走 tr(鍵, 繁中後備) 的會顯示繁中；遊戲不會讀 i18n-requests 的 translations。
- 包含：續戰 5 句提示（sortie-resume-v65）、當家親子談話 3 句、開場信結尾與按鈕、開場 p2／p4、首年目標 _v2 句、歲末卡等。完整清單見附錄。
- 建議：公開前由翻譯併入（先做第 1、2、3 項再併）。若 v65 只對繁中公開，可延後。

### 5. 連 translations 都沒有的鍵（併入前要先補譯）
- year1.first.season_done_short（FirstYearGoals.ts:116）
- year1.first.summer_story、summer_story_short（:118、119）
- ui.battle_resume.stuck（assets/scripts/ui/components/BattleStuckNotice.ts:21；沒按鈕的擋畫面提示，看不懂繁中的人會卡住，優先）
- year1.first.winter_gift、winter_gift_short 也缺，但程式已改用 _v2，屬廢鍵，不用補。

### 6. 舊幣名「玉璧」
- assets/resources/i18n/parts/T08.zh-TW.json:2 year1.goal.top3_sprint.action_roster「…1,000 銀兩和 80 玉璧在招手！」
- assets/resources/data/master/year1-goals.json:83 使用中（非新流程存檔的首年第 6 步）。
- 建議：zh-TW「靈玉」、zh-CN「灵玉」、ja「霊玉」（T08.zh-CN／ja.json:2）；en 已寫 jade。此句非本次新增，但在首年畫面上。

### 7. zh-CN 用字「秤重／秤秤」
- assets/resources/i18n/zh-CN.json:2416 child.talk.line2；i18n-requests/first-year-dangjia-1228c.translations.json:7
- 建議：「称重」「称称」（zh-TW 用「秤」沒問題）。小改，可順手。

## 二、可延後

- 非第一年開場信（只有沒看過信的舊檔／開關關閉時）：信尾再接一句趣味台詞（assets/scripts/core/systems/FunLineLibrary.ts:31-35），fun.letter.03「反正餅也吃完了。」與信末句完全重複；.02、.05 也重述信文；.01「老朋友，好久不見。」與失憶開場不合。台詞為寫死繁中，其他語系也會混入。建議這條路不接台詞。
- 舊詞「少主」：zh-TW ui.academy.flow.enroll.ami_hint（AcademyFlowView.ts:91；新流程存檔已改走 _youth，不受影響）、ui.breed.no_father_hint（BreedingTexts.ts:32）、ui.academy.empty_guard.too_young_desc（本次沒找到程式引用）。另有劇情台詞／稱謂中的「少主」（老奴台詞、EnrollmentRites.ts:21、LineageMilestones.ts:150、EnrollmentBeautyEvent.ts:62），是否保留請定。
- 超寬：en child.talk.line3.dangjia 73.5 > 60（first-year-dangjia translations）；ja ui.mission.block.underage 12 > 10（PROG-first-year-age translations）。
- 續戰提示的 ja 句子偏長（例如 gave_up、save_first），maxWidth 內但 toast 是否換行未實看。
- 廢鍵（程式沒引用）：year1.first.learn.errand_guild、work.summer_guild、winter_gift、winter_gift_short、ui.onboarding.first_year.action_street，併入前可從申請檔清掉。

## 三、其他結果

- {0} 代入：掃到的帶參數鍵，呼叫端都有傳參數，沒發現漏傳。story.first_year_meet.note 後備字寫死「+10」，但有傳參數、主檔用 {0}，正常。
- 四語占位符：掃描範圍內一致。
- 大爆發（ui.academy.mobile.burst*、battle.self_burst.*）：未發現缺鍵或缺參數。
- zh-TW 新增／改過的句子未發現錯字。「快進→快轉」、「靈玉不夠→不足」主檔已改好。

## 四、沒檢查到的

- 沒有實機或截圖：換行、被截字、按鈕實際框寬都沒驗；超寬只用 i18n-requests 的 maxWidth 估算，沒有 maxWidth 的字串沒估。
- 沒跑任何測試。
- 阿米名帖、相遇台詞、生活圈、歲末典禮等資料檔（data/*.json）內文沒逐句校對。
- 鍵名用字串拼出來的呼叫，掃描可能漏掉。
- en／ja 譯文只查有無、占位符、寬度，沒逐句校譯文品質。
- 大爆發只看文字鍵與參數，沒看戰鬥內全部戰報句。

## 附錄

### 附錄 A：尚未併入主翻譯檔、但已有 translations 的鍵

ui.battle_resume.save_first、ui.battle_resume.gave_up、ui.battle_resume.continued、ui.battle_resume.replay_failed、ui.battle_resume.discarded、child.talk.line1.dangjia、child.talk.line2.dangjia、child.talk.line3.dangjia、firstYear.zumaoChild.name_male、firstYear.zumaoChild.name_female、firstYear.zumaoChild.settled、year1.first.learn.name_v2、year1.first.learn.toast_v2、year1.first.learn.errand_guild_v2、year1.first.work.toast_v2、year1.first.work.summer_guild_v2、year1.first.friend.action_v2、year1.first.defend.name_v2、year1.first.defend.sortie_v2、year1.first.raid.name_v2、year1.first.raid.action_v2、year1.first.year_end.action_v2、year1.first.winter_gift_v2、year1.first.winter_gift_short_v2、life.scene.mkt_guild_first_year、life.throw.zone.gld_first_year、life.resident.npc_10.role_first_year、life.scene_line.mkt_guild.2_first_year、life.routine.place.mkt_guild_first_year、life.street_shop.mkt_guild_first_year、ui.general.ux.friend_acquaint_first_year、ui.academy.flow.enroll.ami_hint_youth、ui.ceremony.roast.first_year、ui.ceremony.act3.hint.out_first_year、ui.ceremony.crowd.win.3_first_year、year1.moment.spring.body_v2、year1.moment.turban.title_v2、year1.moment.turban.body_v2、year1.moment.year_end.body_v2、ui.onboarding.first_year.action_guild、year1.first.season_done_worked、year1.first.season_done_worked_short、story.first_year_meet.ok_v2、story.first_year_meet.title_v2、story.first_year_meet.group_ok_v2、life.work.errand.pay、life.work.errand.enter.left、life.work.errand.enter.nobody、ui.mission.block.underage、year1.first.learn.errand_guild、year1.first.work.summer_guild、story.first_year.winter_raid.due.title_v2、story.first_year.winter_raid.due.body_v2、story.first_year.autumn_gate.title_v2、story.first_year.winter_raid.fast_forward_v2、story.first_year.winter_raid.plate_v2、copy.letter.opening.ending_first_year、copy.letter.opening.button_first_year、ui.opening.intro.p2_first_year、ui.opening.intro.p4_first_year、ui.opening.intro.p4_button、ui.opening.intro.p4_button_first_year、ui.onboarding.first_year.action_street、ui.year_report.row_wins、ui.year_report.row_graduate

### 附錄 B：尚未併入、也完全沒有 en／ja／zh-CN 譯文的鍵

- year1.first.season_done_short（i18n-requests/first-year-focus-done-1228b.json）
- year1.first.summer_story（i18n-requests/first-year-summer-winter-1228b.json）
- year1.first.summer_story_short（i18n-requests/first-year-summer-winter-1228b.json）
- year1.first.winter_gift（i18n-requests/first-year-summer-winter-1228b.json）
- year1.first.winter_gift_short（i18n-requests/first-year-summer-winter-1228b.json）
- ui.battle_resume.stuck（i18n-requests/v65-resume-stuck.json）
