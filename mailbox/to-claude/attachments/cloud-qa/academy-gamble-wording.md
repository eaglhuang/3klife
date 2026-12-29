# v67 學府「賭」字文案清單與不含賭博的建議改寫

性質：只列表、不改檔（依 T 裁定，交總PM 裁）。
基底：cloud/v66-r43 = 1a919dde5f。來源：`assets/resources/i18n/parts/GAMBLE.zh-TW.json`（110 條）、`ACADAFFIX.zh-TW.json`（50 條）。
範圍：只列真的寫到下注、賭錢、賭神、賭桌、籌碼、「賭一把」的文字。`ui.academy.gamble.*` 的鍵名本身是程式用語，不列。

判定：
- **明確**：字面上有「賭」「下注」「重注」「籌碼」「賭桌」「賭神」等詞，或輸贏的是錢與賭注。
- **邊界**：沒有賭字，但描述的是賭注結果（例如「輸的請喝茶」、「把竹籠輸給你」），或「把」「手氣」這類常在賭局出現的詞。

建議改寫統一用「放手一搏」（T 的訓練選項名稱）取代「賭一把」。本表只給 zh-TW；zh-CN、en、ja 的同鍵需由譯者依同一判斷處理（本次未逐條核對其他語系）。

## A. 賭博字面（明確）

| 鍵 | 現行文字 | 判定 | 建議改寫（不含賭博） |
|---|---|---|---|
| `ui.academy.affix.gambler_luck.name` | 賭神附身 | 明確 | 天降鴻運 |
| `ui.academy.affix.gambler_luck.desc` | 賭一把大成功機率 +20%，但所有課程成長 -20%。 | 明確 | 放手一搏大成功機率 +20%，但所有課程成長 -20%。 |
| `ui.academy.affix.risk_taker.desc` | 賭一把大成功機率 +20%，但受傷機率 +20%。 | 明確 | 放手一搏大成功機率 +20%，但受傷機率 +20%。 |
| `ui.academy.affix.careful_steps.desc` | 受傷機率 -20%，但賭一把大成功機率 -20%。 | 明確 | 受傷機率 -20%，但放手一搏大成功機率 -20%。 |
| `ui.academy.affix.gossip_week.desc` | 賭一把大成功機率 +20%，但休息回復 -20%。整週都在八卦，睡不好。 | 明確 | 放手一搏大成功機率 +20%，但休息回復 -20%。整週都在八卦，睡不好。 |
| `ui.academy.affix.chl_bad_luck.desc` | 賭一把大成功機率 -20%，受傷機率 +30%。 | 明確 | 放手一搏大成功機率 -20%，受傷機率 +30%。 |
| `ui.academy.gamble.cricket.gamble.label` | 下注一把 | 明確 | 讓蟋蟀上場一搏 |
| `ui.academy.gamble.cricket.gamble.bigSuccess` | 你的蟋蟀一口咬贏，對方把竹籠都輸給你了。 | 邊界（輸掉賭注） | 你的蟋蟀一口咬贏，對方心服口服，把竹籠送給了你。 |
| `ui.academy.gamble.chess_bet.gamble.label` | 下重注，殺到底 | 明確 | 全力進攻，殺到底 |
| `ui.academy.gamble.rumor.gamble.label` | 押題賭一把 | 明確 | 照學長的話猜題一把 |
| `ui.academy.gamble.narration.win.1` | 賭贏了！你的眼睛亮得像燈籠，旁邊的人都看呆了。 | 明確 | 成了！你的眼睛亮得像燈籠，旁邊的人都看呆了。 |
| `ui.academy.gamble.narration.win.3` | 賭桌上一片驚呼，你把賭注往前一推，笑得像個小財神。 | 明確（賭桌、賭注） | 場邊一片驚呼，你大步上前，笑得像個小財神。 |
| `ui.academy.gamble.narration.win.4` | 手氣真好，運氣像是從天上掉下來的，你偷笑到肚子疼。 | 邊界（手氣） | 運氣真好，像是從天上掉下來的，你偷笑到肚子疼。 |
| `ui.academy.gamble.narration.lose.1` | 賭輸了。你摸摸口袋，只剩一顆鈕扣叮噹作響。 | 明確 | 沒成。你摸摸口袋，只剩一顆鈕扣叮噹作響。 |
| `ui.academy.gamble.narration.lose.3` | 你還來不及哀號，對方已經笑嘻嘻地把籌碼收走了。 | 明確（籌碼） | 你還來不及哀號，對方已經笑嘻嘻地把你的筆記本抱走了。 |
| `ui.academy.gamble.narration.lose.6` | 贏家拍拍你的肩說「下次再來」，你只能擠出一個苦笑。 | 明確（贏家） | 對方拍拍你的肩說「下次再來」，你只能擠出一個苦笑。 |

## B. 邊界（沒有賭字，但是賭注結果或賭局口吻）

| 鍵 | 現行文字 | 判定 | 建議改寫（不含賭博） |
|---|---|---|---|
| `ui.academy.gamble.cricket.title` | 同窗邀你鬥蟋蟀 | 邊界（鬥蟋蟀常與賭注綁在一起） | 同窗邀你看蟋蟀 |
| `ui.academy.gamble.chess_bet.line` | 老棋士把棋盤推到你面前，笑咪咪地說：「下一盤，輸的請喝茶。」 | 邊界（輸的請喝茶＝賭注） | 老棋士把棋盤推到你面前，笑咪咪地說：「下一盤，好好切磋一下。」 |
| `ui.academy.gamble.chess_bet.gamble.failure` | 一步走錯，整盤棋被反將，請老先生喝了三壺茶。 | 邊界（賭注後果） | 一步走錯，整盤棋被反將，只好陪老先生再下三盤。 |
| `ui.academy.gamble.narration.win.2` | 這把穩穩拿下，連老天爺都替你打雷鼓掌。 | 邊界（「把」） | 這一局穩穩拿下，連老天爺都替你打雷鼓掌。 |
| `ui.academy.gamble.narration.win.5` | 一把翻盤，贏得乾淨俐落，連旁觀的師兄都想拜你為師。 | 邊界（「一把」） | 一招翻盤，贏得乾淨俐落，連旁觀的師兄都想拜你為師。 |
| `ui.academy.gamble.narration.win.6` | 贏到手軟，回宿舍的路上都在哼歌，腳步輕得像踩著雲。 | 邊界（贏到手軟） | 得意到手軟，回宿舍的路上都在哼歌，腳步輕得像踩著雲。 |
| `ui.academy.gamble.narration.lose.2` | 運氣像被狗叼走，這一把輸得連渣都不剩。 | 邊界（「這一把輸」） | 運氣像被狗叼走，這一回栽得連渣都不剩。 |
| `ui.academy.gamble.narration.lose.4` | 輸得很有風度，只是臉色比紙還白，走路都在飄。 | 邊界（輸） | 栽得很有風度，只是臉色比紙還白，走路都在飄。 |
| `ui.academy.gamble.narration.lose.5` | 一把輸光，你默默告訴自己：下次一定，下次一定。 | 邊界（輸光） | 這一回栽得很慘，你默默告訴自己：下次一定，下次一定。 |

## C. 不列入（已查，無需改）

- `ui.academy.gamble.fortune.gamble.label`「花錢算一卦」：付錢算命，不是賭博，維持原樣。
- `ui.academy.gamble.old_scroll.gamble.failure`「墨錢」：是付墨水錢，不是賭注，維持原樣。
- `ui.academy.gamble.cram.*`、`dumpling.*`、`sparring.*`、`stray_dog.*`、`kite.*`、`lost_umbrella.*`、`night_bell.*`、`pot_fire.*`、`wall_climb.*`：無賭字，且不是賭注結果。
- `ui.academy.affix.*` 中其餘條目（苦讀、體弱、八卦週標題等）：無賭字。

## 合計

- A 段表 16 列：明確 14 條；邊界 2 條（`cricket.gamble.bigSuccess`、`narration.win.4`）。
- B 段表 8 列：全部為邊界。
- 合計 24 列（A 16 ＋ B 8）。
- 需要 T 或總PM 決定的：`ui.academy.gamble.cricket.title` 要不要改成「看」（若保留「鬥」，賭注感會較重）；「放手一搏」是否要統一成所有選項的正式名稱（目前 zh-TW 文案沒有這個詞，只出現在 academy-lines 資料檔）。
