# 一週劇情怎麼寫（life-week.v1，給寫稿的人）

12/26，B 線。完整規格與整週範例見 docs/design/life-week-format-1226f.md。這份只講怎麼填。

決定事項：一週一次看完、只記結局；少年三人各要有可看的一則。

## 檔案最外層

| 欄位 | 怎麼填 |
|---|---|
| `schema` | 固定 `"life-week.v1"` |
| `id` | 小寫英文、數字、底線；不可重複 |
| `titleKey` | 標題鍵，如 `life.week.<id>.title` |
| `cast` | 代號→武將 id，如 `{"a":{"generalId":"zhao-yun"}}`；可以只有一位。內文只用代號。第一位請放自家少年；**至少一位要在玩家名冊**，其他可以是街上訪客 |
| `requires` | `{"minAge":15,"seasons":[1,2,3,4]}` |
| `tags` | 有酒寫 `alcohol`、有感情寫 `romance`；有任一個 `minAge` 必須 18。少年劇情不要有 |
| `meter` | 交情條，如 `{"start":2,"min":-1,"max":5}` |
| `fallbackSceneId` | 填 `mkt_street` |
| `days` | 第 1～6 天（天數可少，要從 1 連號） |
| `endings` | 結局；由上往下挑第一個成立的，**最後一個不寫 `when`** |

## 每一天

- `day`：天數。
- `variants`：畫面版本，由上往下挑第一個 `when` 成立的，**最後一個不寫 `when`**。
- `choice`（只有要選的日子寫）：`{"options":[…]}`，放兩個（畫面只排得下兩顆）。

選項欄位：`id`（如 `together`、`solo`）、`labelKey`、`icon`（`wine`、`wood`、`horse`）、`meter`（加減交情）、`genderOf`（選填，文字需要分他／她時寫角色代號）。

條件：前面選過什麼寫 `pick.<天>.<選項id>`；次數寫 `count.<選項id>`；交情寫 `meter`。

## 畫面版本（站位）

| 欄位 | 怎麼填 |
|---|---|
| `sceneId` | `mil_arena`、`mil_barracks`、`mil_city`、`mkt_inn`、`mkt_tavern`、`mkt_street` 等生活圈場景 |
| `time` | `morning`／`noon`／`dusk`／`night` |
| `actors` | `{"who":"a","x":36}`；`x` 是由左到右的百分比（建議 15～85，兩人差 30 以上） |
| `props` | `{"icon":"wood","x":60,"h":11,"rot":0,"lift":0}`；`h` 是高度百分比，`lift` 是離地百分比 |
| `captionKey` | 旁白一句的翻譯鍵（選填） |

`pose`、`mood`、`fx` 可以照規格填，**但第一版畫面只畫頭像、位置和道具，姿勢、表情、特效還看不到**。劇情不要靠它們才看得懂。

## 讓武將開口：`says`

寫在畫面版本（variant）裡，**一個畫面最多兩句**。需要套 life-week-ui-1228a-v2.patch 才認得。引用的句子任一查不到，整則故事不出現。

```json
"says": [
  {"who": "a", "lib": "greet", "stage": "friend", "index": 0},
  {"who": "b", "lib": "skill", "skill": "fishing", "part": "start"}
]
```

| `lib` | 來源（assets/resources/data/） | 另外要填 |
|---|---|---|
| `greet`、`request`、`thanks` | affinity-lines/<語言>/<lib>.json | `stage`：stranger／acquaint／friend／close；`index`：第幾句（0 起） |
| `mission_done`、`mission_fail` | 同上 | 只填 `index` |
| `skill` | life-skill-lines/<語言>/<技能>.json | `skill`：技能名；`part`：start／good／fail_or_idle |

- `who` 是角色代號，說的一定是那位本人的台詞。
- 寫稿時打開 zh-TW 的檔案，用那位武將的 id 找句子，確認語氣合場景。這些庫的四語是現成的，不用另外翻。
- 性格通用句目前只有三種彈窗專用（少年三選一、問卦、血脈樹），不適合拿來演劇情；沒有本人台詞的地方請改用旁白。
- 不要自己新寫武將台詞。

## 翻譯鍵

標題、選項、旁白、結局都填鍵名；另附一張「鍵名｜繁中」表給翻譯。鍵名：`life.week.<id>.…`。四語任一缺字，整則不出現。
結局欄位：`id`、`when`、`shortKey`（短句鍵）、`meterShow`（數字或 `"single"`）、`variants`。

## 交稿後要我做的

每個結局在 story-config.json 加一筆紀錄、把 id 加進 data/life-weeks/index.json。寫稿的人不用管。

## 最小範例（少年趙雲，一個選擇、兩個結局）

```json
{
 "schema": "life-week.v1",
 "id": "youth_zy",
 "titleKey": "life.week.youth_zy.title",
 "cast": {"a": {"generalId": "zhao-yun"}},
 "requires": {"minAge": 15, "seasons": [1, 2, 3, 4]},
 "meter": {"start": 2, "min": -1, "max": 5},
 "fallbackSceneId": "mkt_street",
 "days": [
  {"day": 1,
   "choice": {"options": [
    {"id": "together", "labelKey": "life.week.youth_zy.go", "icon": "wood", "meter": 1},
    {"id": "solo", "labelKey": "life.week.youth_zy.rest", "icon": "horse", "meter": -1}]},
   "variants": [{"sceneId": "mil_arena", "time": "morning", "actors": [{"who": "a", "x": 50}],
                 "says": [{"who": "a", "lib": "greet", "stage": "acquaint", "index": 1}]}]},
  {"day": 2,
   "variants": [
    {"when": {"kind": "flag", "key": "pick.1.together"}, "sceneId": "mil_arena", "time": "dusk",
     "actors": [{"who": "a", "x": 40}], "props": [{"icon": "wood", "x": 62, "h": 12}]},
    {"sceneId": "mil_barracks", "time": "dusk", "actors": [{"who": "a", "x": 50}]}]}
 ],
 "endings": [
  {"id": "trained", "when": {"kind": "flag", "key": "pick.1.together"},
   "shortKey": "life.week.youth_zy.end.trained", "meterShow": 4,
   "variants": [{"sceneId": "mil_arena", "time": "dusk", "actors": [{"who": "a", "x": 50}],
                 "captionKey": "life.week.youth_zy.end.trained"}]},
  {"id": "rested", "shortKey": "life.week.youth_zy.end.rested", "meterShow": "single",
   "variants": [{"sceneId": "mkt_street", "time": "noon", "actors": [{"who": "a", "x": 50}],
                 "captionKey": "life.week.youth_zy.end.rested"}]}
 ]
}
```

## 12/26 追加（套 life-week-roommates-1228a.patch 後可用）

- 不綁定武將的故事：`cast` 寫 `"@youth"`（開局三選一那位少年）與 `"@peer"`（另一位少年候選，劇中當同齡、不改存檔）；`requires` 加 `"maxAge":17`。
- 選項可寫 `noteKey`：選完後下一天先顯示這句結果。
- 結局可寫 `titleKey`（結局名稱）；結局那一幕的 `captionKey` 優先於 `shortKey`。

## 12/26 晚：線索編號與少年故事代入

- 檔案最外層可寫 `"clueId": ""`（線索編號，之後照線索總表填；留空或不寫都可以，不進存檔）。
- 新劇情先不寫，等線索總表。
- `@youth`／`@peer` 現在代入「六位學員裡交情最深的兩位」（套 life-week-six-youths-1228a.patch；第二位與第一位同性別），只在第一年春天出現。上面寫「開局三選一」的說法作廢。
