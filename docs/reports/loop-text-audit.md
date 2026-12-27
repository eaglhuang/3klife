# 重複世界觀文字盤點（只盤點，不改句子）

判準：重複是整個三國時代重來一次、武將偶爾似曾相識；不是每天同一時間重複。下面列出讀起來像「每天同一時間發生同一件事」的句子。
範圍：assets/resources/data、assets/scripts 內建中文、i18n-src、i18n-requests 的繁中字串（外語版未查），以及線索總表。以關鍵詞比對後人工判讀，沒有逐句通讀全部台詞。

## 一、明確寫成每天同一時辰（4 句）

| 檔:行 | 原句 |
|---|---|
| assets/resources/data/dialogue/npc-pool/zh-TW/innkeeper.json:1 | 街口賣豆腐的又在吆喝了，每天這個時辰準時，比更鼓還準。 |
| assets/resources/data/dialogue/npc-pool/zh-TW/storyteller.json:1 | 那邊挑擔的大哥走過，每天都是這個時辰，準得很。 |
| assets/resources/data/dialogue/npc-pool/zh-TW/gate_guard.json:1 | 你好，城門每天這個時辰都是這樣，沒什麼特別的事。 |
| assets/resources/data/lobby-lines/zh-TW/idle.json:2267 | 窗外那隻鳥每天同一個時辰來，比好多人都準時。 |

## 二、邊緣：動物的每日習慣，可讀成日常也可讀成循環（7 句）

| 檔:行 | 原句 |
|---|---|
| assets/resources/data/dialogue/lines-1210-teahouse.json:1286 | 茶館後巷那隻老貓，每天準時來討桂花糕，比更夫還守時。 |
| assets/resources/data/lobby-lines/zh-TW/idle.json:104 | 窗邊那隻小鳥又來了，天天準時報到呢。 |
| assets/resources/data/lobby-lines/zh-TW/idle.json:752 | 窗邊那隻麻雀天天來，我看牠比我還準時。 |
| assets/resources/data/lobby-lines/zh-TW/idle.json:1386 | 廊下那隻麻雀又來了，每天準時報到呢。 |
| assets/resources/data/lobby-lines/zh-TW/idle.json:1896 | 那邊屋簷有隻鳥，每天都停在同一個位置。 |
| assets/resources/data/lobby-lines/zh-TW/idle.json:2156 | 牆角那隻貓又來了，天天準時報到。 |
| assets/resources/data/lobby-lines/zh-TW/idle.json:2675 | 牆角那隻貓，每天準時來曬太陽，比我還規律。 |

npc-pool 的台詞檔整個壓在一行，行號都是 1，請用原句搜尋。

## 三、線索卡

遊戲內的線索卡只有 CL-03、CL-63（本批定稿），兩張都沒有寫成每天重複。其餘編號只在線索總表裡（不在遊戲 repo；本機副本 /tmp/claude-0/s/630551815126/scratchpad/wk/clues.md），表內是描述、不是顯示文字。

| 位置 | 編號 | 原句 | 判讀 |
|---|---|---|---|
| clues.md:12 | CL-02 | 靜立擦刀時，身後長髯隨風展開的輪廓像兩片收斂的暗綠羽翼。 | 不是每日重複 |
| clues.md:14 | CL-04 | 戰馬群在場邊躁動時，只要他走近並輕撫鞍革，馬兒會立刻安靜伏首。 | 不是每日重複 |
| clues.md:71 | CL-61 | 隔了半年抬頭望天，發現一朵捲雲的邊緣缺口與某個午後一模一樣。 | 半年後的重現，不是每日 |
| clues.md:72 | CL-62 | 兩位街坊爭執昨天那場雨究竟是中午還是傍晚下的，兩人說著說著都笑著算了。 | 兩人記憶不一致，不是每日 |
| clues.md:73 | CL-63 | 烤餅攤主不自覺每次都在太陽正偏一寸時喊出完全相同節奏的叫賣聲。 | 是：這是舊版描述，遊戲內已換成定稿，總表仍是舊句 |
| clues.md:74 | CL-64 | 剛醒來失憶那日，口袋裡竟躺著一枚觸感溫熱、沒有刻任何漢代文字的小圓片。 | 不是每日重複 |
| clues.md:76 | CL-66 | 黃月英偷偷記下城外風向每滿一季就在某個夜裡瞬間轉靜一整息。 | 每季固定一次的週期現象，不是每天，但方向相近，請留意 |

## 四、夢話、舊宅、失憶

- 夢話／夢見：大廳閒聊與路人台詞裡有多句「昨晚夢到…」，都是單次的夢，沒有寫成每天同一個夢或同一時間。
- 舊宅：找不到任何含「舊宅」的已寫文字（路人台詞只有夢見老屋、老屋簷的燕子，非每日重複）。
- 失憶／不記得過去：初見台詞（recruit-lines/zh-TW/first_meet_protagonist.json）與招呼台詞都是身分稱呼，沒有每日重複。

## 五、看過但判定不算

- npc-pool-1217/storyteller.json「明日同一時辰，我在這兒等你。」是約定時間。
- 「價錢跟昨天一樣」「酒價跟昨天一樣」是物價。
- 諜報任務的「掌櫃每晚…」是監視對象的作息。
