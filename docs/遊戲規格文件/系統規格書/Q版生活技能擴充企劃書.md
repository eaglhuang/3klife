<!-- doc_id: doc_spec_1591 -->
# Q版生活技能擴充企劃書（草案）

> 狀態：企劃草案（PM 數值暫定）。本文件只定方向與清單，不改程式與 JSON。
> 任務卡：PROG-2-10935。資料來源：`assets/resources/data/life-skill-catalog.json`、`life-skill-works.json`、`life-skill-practice-mini.json`。

## 0. 摘要

- 現有 `life-skill-catalog.json` 已有 **50 項**技能，本表新增 **50 項**，合計 **100 項**，遠超「至少 50 項」目標。PM 可依開發量砍半。
- 成品（作品）目前只有 **6 項**有定義（鐵匠、釀酒、釣魚、下棋、採藥、彈琴，見 `life-skill-works.json`）。其餘 44 項缺成品，本表第 1 節給出建議成品名。
- 練習小遊戲目前只定義 **5 種**型態（tap、hold_release、tap_or_swipe、select_two、drag_stroke）。本表新增 **13 種**簡單型態，多數技能復用既有型態。
- 「裝籃、斟茶」等舊稿提到的型態在 repo 內查無定義，本文件視為新設計（斟茶歸入 `pour_fill`，裝籃歸入 `sort_pick`）。

## 1. 現有技能盤點（50 項）

分類沿用 catalog 的 8 類：工藝 craft、飲食 food、山水 nature、文藝 letters、醫藥 medicine、雅樂 music、武藝 martial、市井 market。
「成品」欄標 **（現有）** 者已在 works 表定義，其餘為建議名。「小遊戲」欄標 **（現有）** 者已在 mini 表定義，其餘為建議型態，待 PM 確認。

| id | 名稱 | 分類 | 成品 | 小遊戲 |
| --- | --- | --- | --- | --- |
| smithing | 鐵匠 | 工藝 | 粗鐵短刀／百鍊鋼劍／寒光寶劍／龍紋名劍（現有） | tap（現有） |
| cooking_brew | 釀酒 | 飲食 | 家常小菜／農家濁酒／鮮香烤肉／陳年佳釀（現有） | tap_or_swipe（現有，mini 表鍵為 cooking，對應待確認） |
| fishing | 釣魚 | 山水 | 小溪鯽魚／肥美鯉魚／河中大鱸／傳說金鱗魚（現有） | hold_release（現有） |
| chess_art | 下棋 | 文藝 | 隨手小畫／手抄棋譜／山水字畫／傳世棋譜（現有） | sequence_recall（建議） |
| herbal | 採藥 | 醫藥 | 草藥小包／安神方／養氣藥方／回春秘方（現有） | select_two（現有） |
| music_tea | 彈琴 | 雅樂 | 清茶一盞／小調曲譜／雅韻茶品／絕響名曲（現有） | rhythm_beat（建議） |
| weaving | 紡織刺繡 | 工藝 | 繡帕 | thread_trace（建議） |
| carpentry | 木工機關 | 工藝 | 機關木盒 | puzzle_logic（建議） |
| horse_care | 養馬相馬 | 山水 | 良駒評譜 | sort_pick（建議） |
| farming | 屯田耕種 | 山水 | 穀穗 | rhythm_beat（建議） |
| hunting | 狩獵 | 山水 | 獵獲野味 | aim_throw（建議） |
| poetry | 詩賦對句 | 文藝 | 詩稿 | pair_match（建議） |
| divination | 卜卦觀星 | 文藝 | 卦象簽 | sequence_recall（建議） |
| acupuncture | 針灸推拿 | 醫藥 | 針灸包 | sort_pick（建議） |
| sword_dance | 舞劍 | 雅樂 | 劍舞譜 | rhythm_beat（建議） |
| archery | 騎射 | 武藝 | 箭靶中靶紀錄 | aim_throw（建議） |
| spear_drill | 槍棒操演 | 武藝 | 操槍譜 | rhythm_beat（建議） |
| storytelling | 說書說唱 | 市井 | 說書本子 | sequence_recall（建議） |
| trading | 行商議價 | 市井 | 貨單 | haggle_slider（建議） |
| snacks | 點心小吃 | 飲食 | 點心盒 | pour_fill（建議） |
| carving | 雕刻 | 工藝 | 木雕擺件 | rub_circle（建議） |
| dyeing | 染布 | 工藝 | 染布 | pour_fill（建議） |
| pottery | 陶藝 | 工藝 | 陶碗 | heat_keep（建議） |
| rope | 編繩 | 工藝 | 結繩裝飾 | thread_trace（建議） |
| tofu | 做豆腐 | 飲食 | 豆腐 | rhythm_beat（建議） |
| pickling | 醃菜 | 飲食 | 醃菜罈 | sort_pick（建議） |
| noodles | 煮麵 | 飲食 | 湯麵 | pour_fill（建議） |
| tea_roast | 炒茶 | 飲食 | 炒青茶 | heat_keep（建議） |
| woodcutting | 砍柴 | 山水 | 柴捆 | rhythm_beat（建議） |
| beekeeping | 養蜂 | 山水 | 蜂蜜 | sort_pick（建議） |
| foraging | 採野菜 | 山水 | 野菜籃 | sort_pick（建議） |
| stargazing | 觀星 | 山水 | 星圖 | pair_match（建議） |
| calligraphy | 寫字 | 文藝 | 字帖 | drag_stroke（現有） |
| riddles | 猜謎 | 文藝 | 燈謎 | puzzle_logic（建議） |
| painting | 繪畫 | 文藝 | 畫卷 | drag_stroke（建議） |
| seal_carving | 篆刻 | 文藝 | 印章 | drag_stroke（建議） |
| bonesetting | 接骨 | 醫藥 | 夾板 | stack_balance（建議） |
| decoction | 煎藥 | 醫藥 | 藥湯 | heat_keep（建議） |
| midwife | 接生 | 醫藥 | 襁褓 | sort_pick（建議） |
| massage | 推拿 | 醫藥 | 藥油 | rub_circle（建議） |
| flute | 吹笛 | 雅樂 | 竹笛曲 | rhythm_beat（建議） |
| drumming | 擊鼓 | 雅樂 | 鼓譜 | rhythm_beat（建議） |
| singing | 唱曲 | 雅樂 | 曲譜 | rhythm_beat（建議） |
| puppetry | 演偶戲 | 雅樂 | 偶人 | sequence_recall（建議） |
| wrestling | 角力 | 武藝 | 角力獎牌 | balance_row（建議） |
| staff | 使棍 | 武藝 | 棍譜 | tap（建議） |
| dagger | 擲刀 | 武藝 | 飛刀 | aim_throw（建議） |
| street_stall | 擺攤 | 市井 | 攤位 | stack_balance（建議） |
| ferrying | 撐船 | 市井 | 渡船紀錄 | balance_row（建議） |
| appraisal | 估價 | 市井 | 估價單 | haggle_slider（建議） |

## 2. 練習小遊戲型態

| 型態 | 玩法（一句話） | 狀態 | 用於 |
| --- | --- | --- | --- |
| tap | 節奏點擊，準點打中目標次數 | 現有 | smithing |
| hold_release | 按住蓄力，在區間內放手 | 現有 | fishing |
| tap_or_swipe | 三回合反應，超時或錯誤扣分 | 現有 | cooking_brew |
| select_two | 四選二辨識正確材料 | 現有 | herbal |
| drag_stroke | 沿筆順虛線拖曳三筆 | 現有 | calligraphy |
| rhythm_beat | 跟著節拍點擊，連擊加分 | 新增 | music, farming, 舞劍 |
| thread_trace | 沿線條拖曳，不碰邊線 | 新增 | 編織、繩結 |
| stack_balance | 點擊放置方塊，疊到不倒 | 新增 | 瓦、橋、盆景 |
| pour_fill | 按住注入，停在刻度線 | 新增 | 斟茶、注餡、注湯 |
| heat_keep | 按住維持火候在綠區 | 新增 | 煮鹽、烤爐 |
| rub_circle | 畫圈摩擦，累積亮度 | 新增 | 磨玉、研墨 |
| sort_pick | 晃動的物件中挑出合格的 | 新增 | 採摘、驗貨 |
| pair_match | 翻牌配對 | 新增 | 算盤、星圖 |
| sequence_recall | 看一遍順序，照順序點回 | 新增 | 卜卦、戲法 |
| aim_throw | 瞄準後放手拋擲 | 新增 | 騎射、擲刀 |
| balance_row | 左右搖桿保持船身居中 | 新增 | 撐船、龍舟 |
| puzzle_logic | 推動方塊，解出機關（肉鴿式小解謎，一關約 30 秒） | 新增 | 木工、猜謎、斷案 |
| haggle_slider | 滑桿壓價，落在對方可接受區 | 新增 | 議價、估價 |

## 3. 新增 50 項（擴充候選）

分類採用士、農、工、商、文、武、雜七分。已與現有 50 項比對，名稱與玩法無重複；「寫家書」與「寫字」近似，建議併入寫字作成品變體，不單獨新增（標 ※）。

| id | 名稱 | 七分 | 成品（基礎單價帶，銅錢） | 小遊戲 | 對個性／台詞／傳承 | 三國依據 | 插圖提示（不畫人臉） |
| --- | --- | --- | --- | --- | --- | --- | --- |
| bamboo_weaving | 編竹器 | 工 | 竹籃（低 10–40） | thread_trace | 手巧；台詞愛說「篾條要順」；傳承加巧手 | 漢代竹編器物常見 | 竹籃擺在矮桌上，邊緣編紋清楚 |
| mill_grinding | 推磨 | 農 | 麵粉（低） | rhythm_beat | 耐力；台詞愛數圈數；傳承加耐心 | 石磨為漢代普遍農具 | 石磨與一袋麵粉，磨盤有木柄 |
| threshing | 打穀 | 農 | 穀米（低） | rhythm_beat | 豪邁；台詞「這把力氣夠」 | 農事打穀為常態 | 脫粒桶與散落的稻穗 |
| irrigation | 修水渠 | 農 | 水閘模型（中 40–150） | puzzle_logic | 謀略；台詞愛盤算水路 | 屯田需水利，如鄧艾開渠 | 小型木閘門與水道模型 |
| salt_making | 煮鹽 | 工 | 粗鹽（中） | heat_keep | 耐性；台詞「火要慢」 | 河東池鹽、海鹽煮製 | 陶鍋與白色鹽塊 |
| ink_making | 製墨 | 工 | 墨錠（中） | rub_circle | 沉靜；台詞愛聞墨香 | 漢魏製墨已見記載 | 墨錠與研臺，墨色深淺分明 |
| paper_making | 造紙 | 工 | 宣紙（中） | drag_stroke | 細緻；台詞「紙要薄而韌」 | 蔡倫改進造紙 | 紙簾與晾曬的紙張 |
| bronze_casting | 鑄銅 | 工 | 銅鼎（高 150–500） | pour_fill | 豪邁；台詞愛講器物紋飾 | 青銅禮器鑄造 | 銅鼎與澆鑄的陶范 |
| roof_tile | 砌瓦 | 工 | 瓦片（低） | stack_balance | 穩重；台詞「一片壓一片」 | 漢代瓦當普遍 | 疊放的灰瓦與瓦當 |
| bridge_building | 架橋 | 工 | 木橋模型（高） | stack_balance | 謀略；台詞愛量尺寸 | 木橋為當時常見營建 | 小型木橋模型 |
| cart_repair | 修車 | 工 | 車輪（中） | puzzle_logic | 巧手；台詞愛拆裝 | 車輛為軍用與民用要件 | 車輪與輻條拆件 |
| shoe_making | 製鞋 | 工 | 布鞋（低） | thread_trace | 溫和；台詞「鞋底要納密」 | 麻鞋、布履為平民常服 | 一雙布鞋與針線 |
| lantern_making | 紮燈籠 | 工 | 紙燈籠（低） | drag_stroke | 雅緻；台詞愛配色 | 元宵燈市 | 紙燈籠與竹骨架 |
| kite_making | 紮風箏 | 雜 | 風箏（低） | hold_release | 好動；台詞「風再大一點」 | 紙鳶為民間玩具 | 竹骨紙鳶升空 |
| fan_making | 製團扇 | 工 | 團扇（低） | drag_stroke | 雅緻；台詞愛搖扇 | 團扇為漢代常見器物 | 圓形團扇與扇骨 |
| jewelry | 打首飾 | 工 | 金簪（高） | sort_pick | 精細；台詞「金要挑純的」 | 金銀飾為貴族常見 | 金簪與小型工具 |
| jade_polish | 磨玉 | 工 | 玉佩（高） | rub_circle | 沉靜；台詞愛摸玉紋 | 玉佩為佩飾傳統 | 玉佩與磨砂 |
| crossbow | 製弩 | 武 | 弩機（高） | hold_release | 謹慎；台詞「扳機要穩」 | 弩為漢代軍器 | 弩機與箭矢 |
| map_drawing | 繪輿圖 | 文 | 輿圖（中） | drag_stroke | 謀略；台詞愛標地名 | 地圖為行軍必備 | 卷軸地圖與筆 |
| abacus | 算帳 | 商 | 帳本（低） | pair_match | 精明；台詞「一文不差」 | 算籌、算盤為記帳工具 | 算盤與帳冊 |
| money_exchange | 錢莊兌錢 | 商 | 錢票（中） | haggle_slider | 精明；台詞愛比價 | 錢幣流通與兌換 | 錢票與錢串 |
| tea_house | 茶館待客 | 商 | 茶點單（低） | pour_fill | 好客；台詞「茶熱著呢」 | 茶肆為市井場所 | 茶壺與點心單 |
| fortune_slip | 求籤解籤 | 雜 | 籤詩（低） | sequence_recall | 神秘；台詞愛留懸念 | 廟祝求籤民俗 | 竹籤筒與籤詩紙條 |
| cricket_fight | 鬥蟋蟀 | 雜 | 蟋蟀罐（中） | sort_pick | 好勝；台詞「這隻有氣勢」 | 宋代以後民俗，漢代已見玩蟲 | 陶罐與小蟲 |
| kickball | 蹴鞠 | 武 | 皮球（低） | aim_throw | 活潑；台詞「踢這一腳」 | 蹴鞠為漢代軍中操練 | 皮球與球門 |
| chariot | 駕戰車 | 武 | 戰車模型（中） | balance_row | 豪邁；台詞愛吆喝馬 | 戰車為春秋至漢的主力 | 戰車模型與韁繩 |
| fire_arrow | 火箭 | 武 | 火箭（中） | heat_keep | 膽大；台詞「火候要準」 | 火攻為戰史常見手法 | 箭頭綁布與火盆 |
| pharmacy_scale | 戥秤 | 雜 | 藥材秤（中） | sort_pick | 細心；台詞愛稱重 | 戥秤為藥鋪標準秤 | 小戥秤與藥材 |
| almanac | 造曆 | 文 | 曆書（高） | sequence_recall | 博學；台詞愛算日子 | 曆法為朝廷大事 | 曆書與日晷 |
| dice | 擲骰 | 雜 | 骰子（低） | hold_release | 好賭但有分寸；台詞「點數看天」 | 六博、骰子為漢代遊戲 | 木骰子與碗 |
| juggling | 耍丸 | 雜 | 耍丸道具（低） | rhythm_beat | 活潑；台詞「再拋一個」 | 百戲雜耍有記載 | 彩球與綢帶 |
| magic_trick | 變戲法 | 雜 | 戲法道具（中） | sequence_recall | 機靈；台詞愛留包袱 | 百戲中的幻術 | 戲法盒與小布 |
| letter_writing | 寫家書 | 文 | 家書（低） | sort_pick | 掛念家人；台詞「家裡還好嗎」 | 書信往來為常態 | ※ 併入寫字作變體 |
| garden | 造園 | 工 | 盆景（高） | stack_balance | 雅緻；台詞愛講石頭 | 園林與盆景傳統 | 小型盆景與假山石 |
| flower_arrange | 插花 | 文 | 瓶花（中） | stack_balance | 雅緻；台詞「花要有高低」 | 文人雅事 | 花瓶與數枝花 |
| incense | 製香 | 雜 | 線香（低） | heat_keep | 沉靜；台詞愛聞香 | 香料與焚香習俗 | 香盒與細香條 |
| hair_dressing | 梳頭髮飾 | 雜 | 髮飾（低） | thread_trace | 溫柔；台詞愛換簪子 | 漢代髮飾常見 | 木梳與髮簪 |
| mooncake | 做月餅 | 雜 | 月餅（低） | pour_fill | 好客；台詞「餡要飽滿」 | 中秋餅食習俗（民俗） | 圓餅模與月餅 |
| steamed_bun | 蒸饅頭 | 雜 | 饅頭（低） | heat_keep | 踏實；台詞「蒸三刻鐘」 | 蒸餅為北方主食 | 蒸籠與白饅頭 |
| roast_duck | 烤鴨 | 雜 | 烤鴨（中） | heat_keep | 好吃；台詞愛嚐味道 | 烤肉為宴席菜 | 烤爐與金黃烤鴨 |
| maltose | 熬麥芽糖 | 雜 | 麥芽糖（低） | heat_keep | 耐心；台詞「要拉得出絲」 | 飴糖為古代甜食 | 鍋與金色糖塊 |
| herding | 放牧 | 農 | 羊乳（低） | sort_pick | 溫厚；台詞愛數羊 | 牧業為北方常見 | 羊群與木欄 |
| silkworm | 養蠶 | 農 | 蠶絲（中） | sort_pick | 細緻；台詞「桑葉要新鮮」 | 蠶桑為農家重事 | 蠶架與桑葉 |
| rice_planting | 插秧 | 農 | 稻穗（低） | rhythm_beat | 勤勞；台詞愛數行 | 水稻種植為南方常態 | 水田與秧苗 |
| well_digging | 挖井 | 農 | 井水（低） | hold_release | 耐力；台詞「挖深一點」 | 鑿井為聚落基本工程 | 井欄與木轆轤 |
| dragon_boat | 龍舟 | 武 | 龍舟模型（中） | balance_row | 好勝；台詞愛喊號子 | 競渡為端午習俗（民俗） | 龍舟模型與槳 |
| arbitration | 斷案 | 文 | 判詞（中） | puzzle_logic | 機敏；台詞「證據在這裡」 | 地方官斷案 | 公文與證物 |
| courier | 驛站送信 | 商 | 信件（低） | thread_trace | 腳程快；台詞「送到了」 | 驛傳制度 | 信封與驛站馬鈴 |
| sword_polish | 磨劍 | 工 | 磨亮劍（中） | rub_circle | 沉著；台詞愛吹刃 | 兵器保養 | 劍與磨石 |
| tea_horse | 茶馬互市 | 商 | 茶磚（高） | haggle_slider | 精明；台詞「換匹好馬」 | 茶馬互市為史實 | 茶磚與馬匹（不畫人） |

## 4. 優先順序（先做 10 項）

選擇原則：一、已有資料或小遊戲；二、可復用既有型態；三、插圖是單一物件，容易畫。

1. smithing（鐵匠）：已有成品與 tap。
2. fishing（釣魚）：已有成品與 hold_release。
3. herbal（採藥）：已有成品與 select_two。
4. calligraphy（寫字）：已有 drag_stroke，併入「寫家書」變體。
5. cooking_brew（釀酒）：已有成品與 tap_or_swipe，mini 表鍵待對齊。
6. fan_making（製團扇）：復用 drag_stroke，插圖是單一扇子。
7. kite_making（紮風箏）：復用 hold_release，插圖單純。
8. lantern_making（紮燈籠）：復用 drag_stroke，插圖單純。
9. mooncake（做月餅）：pour_fill 為新增最簡型態，插圖是餅模。
10. abacus（算帳）：pair_match 為新增最簡型態，插圖是算盤。

## 5. 影響欄的設計規則

- 個性：每項對應一個既有 tag（耐心、專注、力氣、巧手、好客、沉靜、豪邁、機敏等），練習次數累積後加傾向。
- 台詞：每項至少一句口頭禪，寫進 `life-skill-scene-lines.json`，玩家可見文字白話繁中，不出現「AI」「系統」。
- 傳承：成品的品質等級（粗製、良品、精品、極品）影響傳承加成，沿用 `life-skill-works.json` 的 tierByLevel。

## 6. 插圖繪製通則（給 Codex）

- 每項彈出插圖只畫一個主物件加一小段場景，不畫人臉，手可以入鏡但不特寫。
- 現有 50 項未寫單句提示者，統一用「{成品名}單體特寫，背景為{分類}場景小景，Q版比例，不畫人臉」。
- 新增 50 項的單句提示見第 3 節最後一欄。

## 7. 待 PM 決定

- 單價帶金額（目前為銅錢區間暫定）。
- 現有 50 項是否全部保留，或只留前 10 項進第一批。
- chess_art 與 music_tea 的小遊戲型態（目前為建議）。
- cooking_brew 的 mini 表鍵 cooking 與技能 id 的對應。
