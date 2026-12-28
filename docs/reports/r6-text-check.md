# r6 新增文字檢查（HEAD~1..HEAD，唯讀）

## 結論
- 撞鍵：沒有。r6 新增或改動的 544 列申請（新鍵 538），與其他申請檔、主檔、parts（四語）比對都沒有重複。`node tools_node/i18n-requests-check.js`：10277 筆，0 錯誤，310 警告。
- 超寬：zh-TW 0、zh-CN 0；en 76、ja 68 列超過 maxWidth（檢查器只給警告）。
- 幣名：新增文字裡沒有用寶石、玉璧、靈石指貨幣；zh-TW 是「靈玉」，zh-CN「灵玉」、ja「霊玉」、en「jade」。
- 未成年：有必修。成年武將對「未成年當家」仍會講邀酒、婚嫁句。

## 必修
原因：GeneralLineService.ts:57 只呼叫 isLineBlockedFor(說話者, 句子)。說話者成年時，只有列在 minor-line-marks.json 的 householdInvite 才會因當家未成年被擋。下列句子不在該清單（以程式邏輯推得，沒有進遊戲實跑）。前提是該武將的實際年齡滿 18。

### 邀酒（3 句）
| 檔:行 | 句子 | 建議 |
|---|---|---|
| assets/resources/data/daily-lobby-1217/zhang-fei.json:44 | 你這人夠意思！俺記著，改天請你喝一壇！ | 加入 householdInvite（zh-CN/en/ja 版本一併加） |
| assets/resources/data/daily-lobby-1217/yan-liang.json:32 | 改天一起喝兩碗，我請客。 | 同上 |
| assets/resources/data/daily-lobby-1217/sun-yi.json:45 | 你這人上道！改天我請你喝兩碗！ | 同上 |

### 婚嫁、對玩家示好（4 句）
| 檔:行 | 句子 | 問題 | 建議 |
|---|---|---|---|
| assets/resources/data/daily-lobby-1217/xu-yun-qi.json:31 | 夫君，外貌不重要，你說對不對？ | 直接叫玩家「夫君」 | 改成不稱夫君，或當家未成年時擋下 |
| assets/resources/data/daily-lobby-1217/mu-huanghou-wu.json:39 | 我嫁過兩任夫君，這回換我自己選，好說。 | 招募時說出，讀起來像挑玩家當下一任 | 改句或擋下 |
| assets/resources/data/daily-lobby-1217/wang-tao.json:30 | 聘禮我收了，這話我說到做到。 | 暗示玩家下了聘 | 同上 |
| assets/resources/data/daily-lobby-1217/wang-tao.json:37 | 聘禮我收下了，但先說好，打架我站前面。 | 同上 | 同上 |

修法注意：householdInvite 目前放的是邀酒句；婚嫁句要擋「當家未成年」，需放進同一清單或另加判斷。

## 請人判斷（未列必修）
- assets/resources/data/daily-lobby-1217/xiahou-ling-nv.json:22「輸贏無常，妾身的心意不會變。」偏示愛。
- assets/resources/data/daily-lobby-1217/xu-shi.json:33「有你在身邊，妾身這顆心才放得下。」偏示愛。
- assets/resources/data/daily-lobby-1217/zhu-bao.json:42「這份情意，我可得掂量著好好回報。」收禮語境，可能只是謝意。
- assets/resources/data/daily-lobby-1217/xu-yun-qi.json:7、:54 與 xiao-qiao.json:18、:39、:53 的「夫君」讀作她們自己的丈夫；若遊戲裡玩家就是其夫，需同樣處理。

## 超寬明細
格式：鍵　上限　各語寬度。建議交譯者縮短；版面是否自動換行沒查（信件內文、劇情句可能會換行，標題與按鈕風險較高）。

### i18n-requests/PROG-first-year-final-text-1229a.translations.json
- ui.ceremony.roast.first_year（申請檔:250）　上限 44　en 46、ja 49

### i18n-requests/PROG-hardcoded-gacha-1230a.translations.json
- ui.gacha.result.hero_desc_default（申請檔:47）　上限 14　en 23、ja 16
- ui.gacha.result.hero_desc_fallback（申請檔:54）　上限 19　en 28.5、ja 22
- ui.gacha.err.history（申請檔:68）　上限 10　en 11
- ui.gacha.err.tickets（申請檔:82）　上限 9　en 12.5
- ui.gacha.err.heroine（申請檔:89）　上限 11　en 12.5
- ui.gacha.err.mentor（申請檔:96）　上限 11　en 13
- ui.gacha.err.limited（申請檔:103）　上限 11　en 13
- ui.gacha.brief.toSupport（申請檔:159）　上限 11　en 14、ja 12
- ui.gacha.brief.toDestiny（申請檔:166）　上限 11　en 14
- ui.gacha.hero.support（申請檔:236）　上限 15　en 15.5
- ui.gacha.banner.redFace（申請檔:271）　上限 13　en 13.5

### i18n-requests/PROG-hardcoded-shop-1230a.translations.json
- shopMain.notice.short（申請檔:47）　上限 18　en 20.5
- shopMain.notice.error（申請檔:68）　上限 21　ja 25

### i18n-requests/PROG-story-lines-1229b.translations.json
- ui.year2_letter.spring.title（申請檔:6）　上限 10　en 22.5、ja 12
- ui.year2_letter.spring.body（申請檔:13）　上限 89　en 160、ja 137
- ui.year2_letter.spring.reply_a（申請檔:20）　上限 12　en 24、ja 22
- ui.year2_letter.spring.reply_b（申請檔:27）　上限 13　en 26、ja 29
- ui.year2_letter.spring.ami_a（申請檔:34）　上限 13　en 22、ja 22
- ui.year2_letter.spring.ami_b（申請檔:41）　上限 12　en 23、ja 22
- ui.year2_letter.summer.title（申請檔:48）　上限 4　en 5.5、ja 7
- ui.year2_letter.summer.body（申請檔:55）　上限 85　en 162.5、ja 154
- ui.year2_letter.summer.reply_a（申請檔:62）　上限 16　en 26、ja 29
- ui.year2_letter.summer.reply_b（申請檔:69）　上限 14　en 29.5、ja 29
- ui.year2_letter.summer.ami_a（申請檔:76）　上限 15　en 32.5、ja 26
- ui.year2_letter.summer.ami_b（申請檔:83）　上限 14　en 31、ja 28
- ui.year2_letter.autumn.title（申請檔:90）　上限 6　en 15、ja 14
- ui.year2_letter.autumn.body（申請檔:97）　上限 81　en 181.5、ja 132
- ui.year2_letter.autumn.reply_a（申請檔:104）　上限 16　en 37.5、ja 27
- ui.year2_letter.autumn.reply_b（申請檔:111）　上限 15　en 40、ja 29
- ui.year2_letter.autumn.ami_a（申請檔:118）　上限 13　en 24、ja 24
- ui.year2_letter.autumn.ami_b（申請檔:125）　上限 14　en 26.5、ja 22
- ui.year2_letter.winter.title（申請檔:132）　上限 7　en 17.5、ja 11
- ui.year2_letter.winter.body_child（申請檔:139）　上限 83　en 190.5、ja 151
- ui.year2_letter.winter.body（申請檔:146）　上限 79　en 182、ja 138
- ui.year2_letter.winter.reply_a（申請檔:153）　上限 13　en 30、ja 17
- ui.year2_letter.winter.reply_b（申請檔:160）　上限 14　en 35.5、ja 23
- ui.year2_letter.winter.ami_a（申請檔:167）　上限 14　en 42.5、ja 35
- ui.year2_letter.winter.ami_b（申請檔:174）　上限 13　en 27、ja 22
- story.first_year_meet.line.zhao-yun.1（申請檔:181）　上限 14　en 29、ja 24
- story.first_year_meet.line.zhao-yun.2（申請檔:188）　上限 14　en 29、ja 25
- story.first_year_meet.line.huang-yue-ying.1（申請檔:195）　上限 16　en 35、ja 25
- story.first_year_meet.line.huang-yue-ying.2（申請檔:202）　上限 12　en 24.5、ja 23
- story.first_year_meet.line.guo-jia.1（申請檔:209）　上限 15　en 34、ja 25
- story.first_year_meet.line.guo-jia.2（申請檔:216）　上限 13　en 23.5、ja 28
- story.first_year_meet.line.cai-yan.1（申請檔:223）　上限 15　en 25.5、ja 20
- story.first_year_meet.line.cai-yan.2（申請檔:230）　上限 15　en 34、ja 22
- story.first_year_meet.line.lu-su.1（申請檔:237）　上限 14　en 31.5、ja 30
- story.first_year_meet.line.lu-su.2（申請檔:244）　上限 15　en 30.5、ja 29
- story.first_year_meet.line.sun-shang-xiang.1（申請檔:251）　上限 13　en 27.5、ja 18
- story.first_year_meet.line.sun-shang-xiang.2（申請檔:258）　上限 15　en 31.5、ja 22
- story.first_year_meet.first_year.ahui-nan（申請檔:265）　上限 15　en 32、ja 25
- story.first_year_meet.first_year.fei-shi（申請檔:272）　上限 15　en 28.5、ja 24
- story.first_year_meet.first_year.fu-tong（申請檔:279）　上限 15　en 30.5、ja 27
- story.first_year_meet.first_year.guan-xing（申請檔:286）　上限 15　en 35、ja 27
- story.first_year_meet.first_year.liu-yan（申請檔:293）　上限 16　en 35、ja 28
- story.first_year_meet.first_year.lu-ling-qi（申請檔:300）　上限 16　en 33、ja 26
- story.first_year_meet.first_year.luo-xian（申請檔:307）　上限 15　en 25.5、ja 24
- story.first_year_meet.first_year.ma-liang（申請檔:314）　上限 16　en 30、ja 26
- story.first_year_meet.first_year.peng-yang（申請檔:321）　上限 16　en 21、ja 23
- story.first_year_meet.first_year.xu-shu（申請檔:328）　上限 16　en 28、ja 34
- story.first_year_meet.first_year.xun-yu（申請檔:335）　上限 15　en 26.5、ja 30
- story.first_year_meet.first_year.yu-fan（申請檔:342）　上限 16　en 35、ja 24
- story.first_year_meet.first_year.zhang-bao-enemy（申請檔:349）　上限 17　en 30.5、ja 24
- story.first_year_meet.first_year.zhang-xian（申請檔:356）　上限 15　en 32.5、ja 28
- ui.season_story.audit.1.title（申請檔:363）　上限 4　en 9.5、ja 7
- ui.season_story.audit.1.body（申請檔:370）　上限 28　en 60.5、ja 50.5
- ui.season_story.audit.2.title（申請檔:377）　上限 4　en 9.5、ja 7
- ui.season_story.audit.2.body（申請檔:384）　上限 31　en 59.5、ja 47.5
- ui.season_story.audit.3.title（申請檔:391）　上限 4　en 9.5、ja 7
- ui.season_story.audit.3.body（申請檔:398）　上限 32　en 66、ja 56.5
- ui.season_story.audit.4.title（申請檔:405）　上限 4　en 9.5、ja 7
- ui.season_story.audit.4.body（申請檔:412）　上限 30　en 69、ja 53.5
- ui.season_story.audit.5.title（申請檔:419）　上限 4　en 9.5、ja 7
- ui.season_story.audit.5.body（申請檔:426）　上限 32　en 67、ja 57.5
- ui.season_story.audit.6.title（申請檔:433）　上限 4　en 9.5、ja 7
- ui.season_story.audit.6.body（申請檔:440）　上限 33　en 62、ja 58.5

## 範圍與沒查
- 已查：i18n-requests（_ 開頭兩檔只掃用字，沒查超寬與撞鍵）、assets/resources/data 與 assets/scripts 新增字串、parts/BTLSTATUS 四語改動（只查撞鍵）。
- 酒、戀愛、賭以關鍵字掃描加人工看命中句，沒有逐句通讀；沒用關鍵字的隱晦句可能漏掉。賭：沒看到賭博內容（「輸贏」都指勝負）。
- 沒查：資料檔文字的寬度（沒有 maxWidth）、ui-spec 版面、各武將在遊戲中的實際年齡、實機畫面、測試（依指示沒跑全套，也沒跑 MinorLineGate）。
- 腳本：同資料夾 r6chk.js、ext.js、gate.js。
