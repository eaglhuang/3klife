# 「一週劇情」資料格式提案（1226-f）

雲端組 B 線／1226-f／提案，**未寫任何遊戲程式**。
依據：原型 `origin/cloud/E-proto` 的 `docs/prototypes/cloud/e11-week.html`；程式現況看 `origin/cloud/stack-1226-e`。
目標：第一週（張飛與趙雲）做進遊戲後，之後的故事只加資料、不改程式。

## 0. 結論

1. 一則故事＝一個 JSON 檔（`life-week.v1`），放 `assets/resources/data/life-weeks/`，另在索引檔列一行。
2. 條件用現成的條件語言（`shared/foundation/Condition.ts`），不另寫判斷器。
3. 結局紀錄可走現成的劇情框架（`story-config.json`＋存檔欄位 `storyMeta`），**不用新增存檔欄位**；它會隨存檔上傳。前提見第 5 節。
4. 程式要做一次的部分：讀檔、舞台繪製、點選流程、回顧頁、入口。之後加故事只加資料。兩個例外：出現**新的**姿勢或動效要改程式；換上新武將要補那位的素材資料（2.6）。
5. 原型除了選項和結局短句外沒有台詞，格式不需要台詞也能演完一週。

## 1. 原型在做什麼（要能表達的內容）

- 七天。第 1、3、5 天各二選一，第一個選項算「一起」、第二個算「自己」。
- 交情從 2 起算，「一起」+1、「自己」−1，顯示範圍 −1～5，畫成兩個酒碗的距離。
- 第 2、4、6 天依之前的選擇換站位與道具；第 5 天的站位隨交情遠近。
- 四種結局：三次都一起＝睡過頭；一次都沒有＝一個人贏；其餘看第 5 天：一起＝平手喝一碗，自己＝平手扶著走。8 種選法分布為 1、1、3、3。
- 回顧頁列出七天縮圖，三個選擇可直接改，後面立刻重算。

## 2. 格式

### 2.1 最外層

| 欄位 | 說明 |
|---|---|
| `schema`、`id` | `life-week.v1`；id 只用小寫英數與底線 |
| `titleKey` | 標題翻譯鍵 |
| `cast` | 角色代號 → 武將 id（`generals.json` 的 id，如 `zhang-fei`）。內文只用代號 `a`、`b`，**換人只改這裡** |
| `requires` | `minAge`、`seasons`（1～4）。「擁有全部 cast」固定要求，不必寫；另需條件可加 `when`（可查的事實：`season`、`flag`；要查別的得在播放器加一個事實） |
| `tags` | 內容標記，如 `alcohol`、`romance`；有標記的檢查器要求 `minAge` ≥ 18 |
| `meter` | 交情條的起點與上下限 |
| `fallbackSceneId` | 找不到場景圖時用的場景 |
| `days[]` | 每天：`day`、`variants[]`、選擇日另有 `choice` |
| `endings[]` | 結局：`id`、`when`、`shortKey`（回顧頁短句）、`meterShow`、`variants[]`；最後一個不寫 `when` 當保底 |

### 2.2 畫面版本（variant）

同一天由上往下挑**第一個** `when` 成立的版本，最後一個不寫 `when`。
每個版本：`sceneId`（`life-scenes.json` 的 id）、`time`（morning／noon／dusk／night）、`actors[]`、`props[]`、`fx`、`captionKey`。
`actors`、`props` 裡的單一元素也能帶 `when`，用在「只多一個酒罈」這種小差異，不必複製整個版本。

- `actors`：`who`（角色代號）、`x`（水平位置百分比）、`pose[]`、`mood`、`moodX`（心情圖不在人物頭上時才寫，如「睡過頭」結局）。
- 朝向：`a` 面向右、`b` 預設鏡像面向左；`turned`＝`b` 不鏡像（背過去），原型用在冷淡的兩幕。素材原始朝向不同的武將由 2.6 的表修正。
- `pose` 名稱取自原型：`down`、`faceDown`、`slump`、`hop`、`in`（走進來）、`out`、`walkOff`（走出畫面）、`lean`、`far`（站遠）、`turned`、`noWeapon`。
- `mood`：`sleepy`、`glum`、`angry`、`happy`、`drunk`、`fire`、`tender`（原型已畫的七種）。
- `props`：`icon`（圖示代號）、`x`、`h`（高度，原型的百分比數字）、`rot`、`lift`（相對地面線的百分比，負值＝往下）、`faded`、`front`（畫在最前層，如桌上酒碗）。
- 圖示代號另放一張共用表：`wine`、`wood`、`horse`、`bowl` → 倉庫圖路徑；`weapon:a`／`weapon:b`＝該角色的兵器（查 2.6），換人兵器跟著換。原型的酒、木料、馬、矛四張圖倉庫都有；`bowl` 是原型用樣式畫的，需補一張圖或由程式畫。
- `fx`：`toss_wine`、`snore`、`walk_off`。

### 2.3 選擇、交情與條件

- `choice.options[]`：`id`（第一週固定 `together`／`solo`）、`labelKey`、`icon`、`meter`（加減值）。選項數不限定 2。
- 條件寫法就是現有的 `all`／`any`／`not`／`flag`／`compare`。播放器提供的事實：
  - 旗標 `pick.<天>.<選項id>`
  - 數值 `meter`、`count.<選項id>`（只算當天之前的選擇）
- 「能不能回頭改」：所有畫面都是**由已選清單即時算出來**的，改任一天只要換清單重算。原型有兩個入口：逐日畫面的上一天鈕、回顧頁的三組按鈕，都照做。
- 原型左上角「昨天／前天＋上次選的圖示」由播放器自動顯示；選擇日相隔超過 2 天時只畫圖示、不寫字。
- 結局紀錄：**第一次走到結局畫面時寫一次**；之後在回顧頁改出別的結局，再走到結局畫面時也各寫一次（見第 5 節）。

### 2.4 翻譯鍵

- 每則故事：`life.week.<id>.title`、`.end.<結局>`、`.end.<結局>.short`。
- 共用：`life.week.common.*`（選項名、下一天、看這週、再過一週、這一週、昨天、前天）。
- 四語：zh-TW、zh-CN、en、ja。正式做時走 `i18n-requests/` 申請；建議**缺任一語言的任一鍵，整則故事不出現**（比現行小劇場嚴格：小劇場是部分缺字仍可上、缺語系退回 zh-TW）。
- 性別代詞：選項帶 `genderOf: "b"` 時，播放器依那位的性別在 `labelKey` 後接 `.he`／`.she`（兩個鍵都要申請）。**播放器第一版就要做**，否則換成女性伙伴會出現「他」。

下表「找他喝酒、陪他去、拉他喝」三項帶 `genderOf`，表中寫的是 `.he`；`.she` 版要由企劃提供。
以下 zh-TW 文字全部照抄原型 `e11-week.html`，不是本文件新寫的；鍵名是建議。

| 鍵 | zh-TW（原型） |
|---|---|
| life.week.zf_zy.title | 張飛與趙雲的一週 |
| life.week.common.drink_invite／train_alone | 找他喝酒／自己加練 |
| life.week.common.go_along／stay_train | 陪他去／留下練 |
| life.week.common.drink_pull／train_late | 拉他喝／熄燈前練 |
| life.week.zf_zy.end.drunk／.short | 兩個都睡過頭／睡過頭 |
| life.week.zf_zy.end.alone／.short | 贏了，一個人／一個人贏 |
| life.week.zf_zy.end.drink／.short | 平手，喝一碗／平手喝一碗 |
| life.week.zf_zy.end.again／.short | 扶著走，下次再比／平手扶著走 |
| life.week.common.next／see_week／again／recap／yesterday／before | 下一天／看這週／再過一週／這一週／昨天／前天 |

### 2.5 找不到素材時的退路

| 缺什麼 | 怎麼辦 |
|---|---|
| Q 版全身圖 | **建議第一版直接不出現**（原型的躺、趴、收兵器用頭像演不出來）。目前 `generals.json` 274 位中只有 45 位有 Q 版圖 |
| 場景圖 | `fallbackSceneId`；再沒有用 `mkt_street` |
| 道具圖 | 不畫那件道具；選項按鈕缺圖就只顯示文字 |
| 表情、姿勢、動效代號不認得 | 略過該項，照常演（檢查器會先擋） |
| 翻譯缺 | 整則不出現 |
| 武將沒擁有、被俘、已故、未成年 | 整則不出現；看到一半發生就關閉，不寫紀錄 |

JSON 本身壞掉時比照現有做法：略過壞的那一則、記 log，不讓畫面壞掉。

### 2.6 每位武將要有的素材資料（共用表，不在故事檔裡）

`{ "zhang-fei": { "weaponIcon": …, "hideWeaponClip": […], "facesLeft": false } }`

- `weaponIcon`：`weapon:a／b` 用的兵器圖。缺＝那件道具不畫。
- `hideWeaponClip`：`noWeapon` 用的遮罩。原型那塊多邊形是照張飛的圖手調的，**不能套別人**；缺＝兵器留著照演。
- `facesLeft`：原圖朝向相反時才寫。

所以「換人不改程式」成立的前提是這張表有那位的資料；沒有也能演，只是少兵器、不收矛。

## 3. 範例

### 3.1 張飛與趙雲整週

人物站位、姿勢、心情、道具照原型抄。`x`、`lift` 是從原型的樣式換算的近似值。

```json
{
 "schema": "life-week.v1",
 "id": "zf_zy",
 "titleKey": "life.week.zf_zy.title",
 "cast": {"a": {"generalId": "zhang-fei"}, "b": {"generalId": "zhao-yun"}},
 "requires": {"minAge": 18, "seasons": [1, 2, 3, 4]},
 "tags": ["alcohol"],
 "meter": {"start": 2, "min": -1, "max": 5},
 "fallbackSceneId": "mkt_street",
 "days": [
  {
   "day": 1,
   "choice": {
    "options": [
     {"id": "together", "labelKey": "life.week.common.drink_invite", "icon": "wine", "meter": 1, "genderOf": "b"},
     {"id": "solo", "labelKey": "life.week.common.train_alone", "icon": "wood", "meter": -1}
    ]
   },
   "variants": [
    {
     "sceneId": "mil_arena",
     "time": "morning",
     "actors": [{"who": "a", "x": 36, "pose": ["down", "noWeapon"], "mood": "angry"}, {"who": "b", "x": 76, "mood": "happy"}],
     "props": [{"icon": "weapon:a", "x": 62, "h": 30, "rot": -48, "lift": 20}]
    }
   ]
  },
  {
   "day": 2,
   "variants": [
    {
     "when": {"kind": "flag", "key": "pick.1.together"},
     "sceneId": "mil_barracks",
     "time": "morning",
     "actors": [{"who": "a", "x": 22, "pose": ["slump", "noWeapon"], "mood": "drunk"}, {"who": "b", "x": 79, "pose": ["slump"], "mood": "drunk"}],
     "props": [{"icon": "wine", "x": 50, "h": 19, "rot": -86, "lift": -7}]
    },
    {
     "sceneId": "mil_barracks",
     "time": "morning",
     "actors": [{"who": "a", "x": 32, "pose": ["hop"], "mood": "fire"}, {"who": "b", "x": 86, "pose": ["far"]}],
     "props": [{"icon": "wood", "x": 60, "h": 11}, {"icon": "wood", "x": 68, "h": 9, "lift": 4}]
    }
   ]
  },
  {
   "day": 3,
   "choice": {
    "options": [
     {"id": "together", "labelKey": "life.week.common.go_along", "icon": "horse", "meter": 1, "genderOf": "b"},
     {"id": "solo", "labelKey": "life.week.common.stay_train", "icon": "wood", "meter": -1}
    ]
   },
   "variants": [
    {
     "when": {"kind": "flag", "key": "pick.1.together"},
     "sceneId": "mil_city",
     "time": "morning",
     "actors": [{"who": "a", "x": 24, "mood": "tender"}, {"who": "b", "x": 66, "pose": ["in"], "mood": "happy"}],
     "props": [{"icon": "horse", "x": 88, "h": 16}, {"icon": "wine", "x": 46, "h": 13, "lift": -5}]
    },
    {
     "sceneId": "mil_city",
     "time": "morning",
     "actors": [{"who": "a", "x": 26, "mood": "fire"}, {"who": "b", "x": 72, "pose": ["far", "turned"], "mood": "glum"}],
     "props": [{"icon": "horse", "x": 88, "h": 16}, {"icon": "wood", "x": 48, "h": 11}, {"icon": "wood", "x": 56, "h": 9, "lift": 4}]
    }
   ]
  },
  {
   "day": 4,
   "variants": [
    {
     "when": {"all": [{"kind": "flag", "key": "pick.3.together"}, {"kind": "flag", "key": "pick.1.together"}]},
     "sceneId": "mil_city",
     "time": "dusk",
     "actors": [{"who": "a", "x": 30, "pose": ["in", "lean"], "mood": "happy"}, {"who": "b", "x": 70, "pose": ["in", "lean"], "mood": "happy"}],
     "props": [{"icon": "horse", "x": 88, "h": 13, "faded": true}]
    },
    {
     "when": {"kind": "flag", "key": "pick.3.together"},
     "sceneId": "mil_city",
     "time": "dusk",
     "actors": [{"who": "a", "x": 22, "pose": ["in"], "mood": "tender"}, {"who": "b", "x": 76, "pose": ["in"], "mood": "tender"}],
     "props": [{"icon": "horse", "x": 50, "h": 13, "faded": true}]
    },
    {
     "when": {"kind": "flag", "key": "pick.1.together"},
     "sceneId": "mil_barracks",
     "time": "dusk",
     "actors": [{"who": "a", "x": 26, "pose": ["noWeapon"], "mood": "happy"}, {"who": "b", "x": 76, "pose": ["in"], "mood": "happy"}],
     "props": [{"icon": "wood", "x": 50, "h": 11, "faded": true}, {"icon": "wood", "x": 58, "h": 9, "lift": 4, "faded": true}],
     "fx": "toss_wine"
    },
    {
     "sceneId": "mil_barracks",
     "time": "dusk",
     "actors": [{"who": "a", "x": 28, "mood": "glum"}, {"who": "b", "x": 68, "pose": ["walkOff"]}],
     "props": [{"icon": "wood", "x": 50, "h": 11, "faded": true}, {"icon": "wood", "x": 58, "h": 9, "lift": 4, "faded": true}]
    }
   ]
  },
  {
   "day": 5,
   "choice": {
    "options": [
     {"id": "together", "labelKey": "life.week.common.drink_pull", "icon": "wine", "meter": 1, "genderOf": "b"},
     {"id": "solo", "labelKey": "life.week.common.train_late", "icon": "wood", "meter": -1}
    ]
   },
   "variants": [
    {
     "sceneId": "mil_barracks",
     "time": "night",
     "actors": [
      {"who": "a", "x": 28},
      {"who": "b", "x": 70, "when": {"kind": "compare", "fact": "meter", "op": ">=", "value": 2}},
      {"who": "b", "x": 84, "pose": ["far"], "when": {"kind": "compare", "fact": "meter", "op": "<", "value": 2}}
     ],
     "props": [
      {"icon": "wine", "x": 50, "h": 9, "faded": true, "when": {"kind": "compare", "fact": "meter", "op": ">=", "value": 3}},
      {"icon": "wood", "x": 10, "h": 11, "faded": true, "when": {"kind": "compare", "fact": "count.solo", "op": ">=", "value": 1}},
      {"icon": "wood", "x": 18, "h": 9, "lift": 4, "faded": true, "when": {"kind": "compare", "fact": "count.solo", "op": ">=", "value": 2}}
     ]
    }
   ]
  },
  {
   "day": 6,
   "variants": [
    {
     "when": {"all": [{"kind": "flag", "key": "pick.5.together"}, {"kind": "compare", "fact": "meter", "op": ">=", "value": 2}]},
     "sceneId": "mil_arena",
     "time": "morning",
     "actors": [{"who": "a", "x": 24, "pose": ["slump"], "mood": "sleepy"}, {"who": "b", "x": 76, "pose": ["slump"], "mood": "sleepy"}],
     "props": [
      {"icon": "wine", "x": 40, "h": 8, "rot": -78},
      {"icon": "wine", "x": 50, "h": 8, "rot": 12},
      {"icon": "wine", "x": 60, "h": 8, "rot": 84},
      {"icon": "wine", "x": 45, "h": 8, "rot": -20, "lift": 3},
      {"icon": "wine", "x": 55, "h": 8, "rot": 70, "lift": 3}
     ]
    },
    {
     "when": {"kind": "flag", "key": "pick.5.together"},
     "sceneId": "mil_arena",
     "time": "morning",
     "actors": [{"who": "a", "x": 21, "pose": ["slump"], "mood": "sleepy"}, {"who": "b", "x": 80, "pose": ["slump", "far"], "mood": "sleepy"}],
     "props": [
      {"icon": "wine", "x": 40, "h": 8, "rot": -78},
      {"icon": "wine", "x": 50, "h": 8, "rot": 12},
      {"icon": "wine", "x": 60, "h": 8, "rot": 84},
      {"icon": "wine", "x": 45, "h": 8, "rot": -20, "lift": 3},
      {"icon": "wine", "x": 55, "h": 8, "rot": 70, "lift": 3}
     ]
    },
    {
     "when": {"kind": "compare", "fact": "meter", "op": ">=", "value": 2},
     "sceneId": "mil_arena",
     "time": "morning",
     "actors": [{"who": "a", "x": 24, "pose": ["hop"], "mood": "fire"}, {"who": "b", "x": 78, "pose": ["in"], "mood": "happy"}],
     "props": [{"icon": "wood", "x": 45, "h": 13, "lift": -4}, {"icon": "wood", "x": 58, "h": 10, "lift": 4}]
    },
    {
     "sceneId": "mil_arena",
     "time": "morning",
     "actors": [{"who": "a", "x": 24, "pose": ["hop"], "mood": "fire"}, {"who": "b", "x": 82, "pose": ["far", "turned"], "mood": "glum"}],
     "props": [{"icon": "wood", "x": 45, "h": 13, "lift": -4}, {"icon": "wood", "x": 58, "h": 10, "lift": 4}]
    }
   ]
  }
 ],
 "endings": [
  {
   "id": "drunk",
   "when": {"kind": "compare", "fact": "count.together", "op": "==", "value": 3},
   "shortKey": "life.week.zf_zy.end.drunk.short",
   "meterShow": 5,
   "variants": [
    {
     "sceneId": "mkt_inn",
     "time": "night",
     "actors": [
      {"who": "b", "x": 62, "pose": ["down", "faceDown"], "mood": "sleepy", "moodX": 81},
      {"who": "a", "x": 38, "pose": ["down", "noWeapon"], "mood": "sleepy", "moodX": 19}
     ],
     "props": [
      {"icon": "wine", "x": 18, "h": 6, "rot": -80, "lift": -9},
      {"icon": "wine", "x": 34, "h": 6, "rot": 10, "lift": -9},
      {"icon": "wine", "x": 50, "h": 6, "rot": 86, "lift": -9},
      {"icon": "wine", "x": 66, "h": 6, "rot": -15, "lift": -9},
      {"icon": "wine", "x": 82, "h": 6, "rot": 72, "lift": -9}
     ],
     "fx": "snore",
     "captionKey": "life.week.zf_zy.end.drunk"
    }
   ]
  },
  {
   "id": "alone",
   "when": {"kind": "compare", "fact": "count.together", "op": "==", "value": 0},
   "shortKey": "life.week.zf_zy.end.alone.short",
   "meterShow": "single",
   "variants": [
    {
     "sceneId": "mil_arena",
     "time": "dusk",
     "actors": [{"who": "a", "x": 50, "mood": "glum"}],
     "props": [{"icon": "weapon:a", "x": 82, "h": 7, "rot": 86, "lift": -2, "faded": true}],
     "captionKey": "life.week.zf_zy.end.alone"
    }
   ]
  },
  {
   "id": "drink",
   "when": {"kind": "flag", "key": "pick.5.together"},
   "shortKey": "life.week.zf_zy.end.drink.short",
   "meterShow": 5,
   "variants": [
    {
     "sceneId": "mkt_tavern",
     "time": "dusk",
     "actors": [{"who": "a", "x": 31, "pose": ["noWeapon"], "mood": "happy"}, {"who": "b", "x": 69, "mood": "happy"}],
     "props": [
      {"icon": "bowl", "x": 39, "h": 5, "lift": -6, "front": true},
      {"icon": "wine", "x": 50, "h": 13, "lift": -6, "front": true},
      {"icon": "bowl", "x": 61, "h": 5, "lift": -6, "front": true}
     ],
     "captionKey": "life.week.zf_zy.end.drink"
    }
   ]
  },
  {
   "id": "again",
   "shortKey": "life.week.zf_zy.end.again.short",
   "meterShow": 4,
   "variants": [
    {
     "sceneId": "mil_arena",
     "time": "dusk",
     "actors": [{"who": "a", "x": 40, "pose": ["lean", "noWeapon"], "mood": "tender"}, {"who": "b", "x": 60, "pose": ["lean"], "mood": "tender"}],
     "props": [{"icon": "weapon:a", "x": 14, "h": 24, "rot": 74, "lift": -7}, {"icon": "weapon:b", "x": 26, "h": 24, "rot": 96, "lift": -7}],
     "fx": "walk_off",
     "captionKey": "life.week.zf_zy.end.again"
    }
   ]
  }
 ]
}```

驗證（用暫存腳本跑，沒有進倉庫）：8 種選法 × 7 天，場景、時段、姿勢（含背向）、心情、道具種類與高度、結局與原型的 `scene()`／`ending()` 一致，差異 0；
條件用倉庫現有的 `Condition` 評估器跑。**沒有比**水平座標、旋轉、離地高度、交情條與回顧頁行為，也**沒有實際畫出畫面**。

### 3.2 換兩位武將（極短）

只換 `cast`、`id` 和天數內容，程式不動。選項與結局文字**借用第一週的鍵**，只為了證明格式，不是正式內容。

```json
{
 "schema": "life-week.v1",
 "id": "gy_hz",
 "titleKey": "life.week.zf_zy.title",
 "cast": {"a": {"generalId": "guan-yu"}, "b": {"generalId": "huang-zhong"}},
 "requires": {"minAge": 18, "seasons": [1, 2, 3, 4]},
 "tags": ["alcohol"],
 "meter": {"start": 2, "min": -1, "max": 5},
 "fallbackSceneId": "mkt_street",
 "days": [
  {
   "day": 1,
   "choice": {
    "options": [
     {"id": "together", "labelKey": "life.week.common.drink_invite", "icon": "wine", "meter": 1, "genderOf": "b"},
     {"id": "solo", "labelKey": "life.week.common.train_alone", "icon": "wood", "meter": -1}
    ]
   },
   "variants": [{"sceneId": "mil_arena", "time": "morning", "actors": [{"who": "a", "x": 36}, {"who": "b", "x": 76}]}]
  }
 ],
 "endings": [
  {
   "id": "drink",
   "when": {"kind": "flag", "key": "pick.1.together"},
   "shortKey": "life.week.zf_zy.end.drink.short",
   "meterShow": 5,
   "variants": [
    {
     "sceneId": "mkt_tavern",
     "time": "dusk",
     "actors": [{"who": "a", "x": 31, "mood": "happy"}, {"who": "b", "x": 69, "mood": "happy"}],
     "props": [{"icon": "wine", "x": 50, "h": 13, "lift": -6}],
     "captionKey": "life.week.zf_zy.end.drink"
    }
   ]
  },
  {
   "id": "alone",
   "shortKey": "life.week.zf_zy.end.alone.short",
   "meterShow": "single",
   "variants": [{"sceneId": "mil_arena", "time": "dusk", "actors": [{"who": "a", "x": 50, "mood": "glum"}], "captionKey": "life.week.zf_zy.end.alone"}]
  }
 ]
}```

`titleKey` 這裡也借用第一週的，正式故事要自己的標題鍵。
這個短例只證明「換 `cast` 能讀、能走完」，**沒有**演到兵器、收矛和第 2～6 天那些姿勢；那部分看 2.6 的素材表。

## 4. 檢查腳本規則（建議做成一個測試，讀全部故事檔）

**錯誤（擋下）**

1. 結構：`schema`、`id` 唯一且符合字元規則；`day` 從 1 連號；每天至少一個版本。
2. 斷鏈：`cast` 的武將 id 在 `generals.json`；`sceneId` 在 `life-scenes.json`；`icon`、`pose`、`mood`、`fx`、`time`、`who` 都在清單內；圖檔存在。
3. 條件：種類認得；`pick.<天>.<id>` 指向更早的選擇日且該選項存在。
4. 保底：每天最後一個版本與最後一個結局不帶 `when`。
5. 到不了：把所有選法列舉一遍（第一週 8 種；超過 4096 種就報錯要求拆分），每個結局、每個版本、每個帶 `when` 的元素至少出現一次。
6. 缺鍵：所有翻譯鍵在四語都有且非空；沒有內嵌中文欄位。
7. 性別與畫面：帶 `genderOf` 的鍵 `.he`／`.she` 都在；任何選法下每個畫面至少有一位人物。
8. 年齡：cast 裡每一位在資料中的 `age` ≥ `minAge`；`tags` 含 `alcohol`／`romance` 時 `minAge` ≥ 18（目前 `generals.json` 274 位的 `age` 都 ≥ 18）。
9. 紀錄：每個結局在 `story-config.json` 有對應條目（採第 5 節方案時）。

**提醒（不擋）**：角色缺 Q 版圖（整則不會出現）或缺 2.6 的素材資料；某選擇改了之後七天畫面完全沒差（玩家看不出有選到）。

注意：資料裡的 `age` 是靜態值；遊戲裡武將會老、會過世，**執行時還要再查一次當下年齡與是否在隊**。
另外程式裡有兩種成年門檻（趣味台詞 16、家族與合擊 18），本格式建議一律 18。

## 5. 存檔欄位

**先要使用者決定一件事：一週是「一次看完」（原型是這樣，約一兩分鐘），還是「跟著遊戲日每天看一段」？**

| 做法 | 要新增的存檔欄位 | 限制 |
|---|---|---|
| 一次看完（建議，同原型） | **0 個**：中途離開就從頭看 | 無 |
| 跟著遊戲日推進 | **至少 1 個**（建議 `lifeWeek: { id, day, picks }`，選填、版號不升）——**要使用者與 Duet 點頭** | 伺服器白名單要一起加 |

結局收藏（看過哪些結局）可用現成的劇情框架：每個結局在 `story-config.json` 加一筆只寫旗標的劇本，看完時 `story.trigger`，
`refId` 用目前累計季數去重。旗標 `life.week.<id>.end.<結局>` 存在既有的 `storyMeta`。一筆長這樣：

```json
{
 "id": "LIFE_WEEK_zf_zy_drunk",
 "kind": "bond",
 "trigger": {"event": "life.week.end", "when": null},
 "priority": 0,
 "repeatable": true,
 "start": "n1",
 "nodes": {"n1": {"type": "effects", "effects": [{"kind": "flag", "set": "life.week.zf_zy.end.drunk"}], "next": "end"}, "end": {"type": "end"}}
}```

- 已驗：上面兩週共 6 筆條目，現有的 `normalizeStoryConfig` 全部收下。
- 做的時候一定要注意三件事：
  1. `story.trigger` 只改記憶體（`GameSession.storyAuthority().setMeta` 只賦值），**看完要接著存檔**，否則關掉就沒了。
  2. `story-config.json` 由 `loadBloodlineRuleTables()` 才載入，大街入口與回顧頁要先 `await` 它。
  3. `storyMeta` 會上傳（`BSaveSlicer.ts` 的 story 分片、`story.trigger` 是 B 級命令）。伺服器端程式沒看到讀 `story-config.json`，照收客戶端內容；要不要接受請 Duet 確認。
- 副作用：這些紀錄劇本沒有觸發條件且可重複，會一直列在 `story.available`（目前沒看到畫面用它）；每次觸發占一筆 `done`（上限 200，與學府劇情共用），所以 `refId` 要用季數去重。
- **沒驗**：實際呼叫 `story.trigger`、存檔、讀檔回來、連線版。
- 沒看到 `RULE_VER` 指紋包含資料檔（它鎖的是 `shared/` 與 `localserver/` 的程式），但沒實測改 `story-config.json` 後跑測試。
- 這個做法由客戶端決定結局，**只適合不發獎勵的紀錄**。之後若要給獎勵，應改成讓權威端收三個選擇自己判結局。
- 不建議借用 `lifeStory`：每對只留 3 件、大事 20 件，紀錄會被擠掉；讀信頁也會找不到這個規則的句子。

## 6. 和大街、里程碑、回憶怎麼接

| 對象 | 現況（看到的） | 接法建議 | 需要生活圈組給的規格 |
|---|---|---|---|
| 大街 | 有小劇場徽章（`LifeTheaterBadge`）與場景、作息系統 | 兩人都在隊且條件成立時，大街出一個入口；點了開全螢幕播放，期間大街暫停 | 入口位置與樣子；多久出一次；同時符合多則怎麼挑；武將派駐、出征、忙碌算不算不能看 |
| 好感 | 有 `life_auto_*` 好感動作與每季上限 | 看完給一次小好感，沿用現有動作與上限，不改數值 | 要不要給；一起／自己結局是否不同 |
| 事件紀錄／信件 | `lifeStory` 記兩人事件，信件頁按規則 id 找句子 | 第一版**不寫** | 若要寫，需給信件句子（台詞由企劃寫） |
| 里程碑 | 武將詳情的生涯頁有里程碑；看起來是戰績類 | 第一版不接 | 要不要把「看過某結局」列進去、顯示在哪 |
| 回憶 | **沒找到**玩家可翻閱的回憶冊功能（`NpcMemory` 是 NPC 對話記憶，不是這個） | 重看入口讀第 5 節旗標 | 回憶放哪一頁、重看能不能改選、沒看過的結局要不要顯示輪廓 |

## 7. 要拍板的事

1. 一次看完，還是跟著遊戲日？（決定要不要新存檔欄位）
2. 結局紀錄走 `storyMeta` 可以嗎？（要 Duet 確認伺服器端）
3. 含酒的故事一律 18 歲以上？
4. 看完給不給好感？
5. 沒有 Q 版圖的武將，能不能用頭像上場，還是只有 45 位有圖的能當主角？
