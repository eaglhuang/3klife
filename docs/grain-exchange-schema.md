# 成品換糧草兌換表 schema 說明（grain-exchange.v1）

> 對應檔案：`assets/resources/data/grain-exchange.provisional.json`（PROG-2-12119）。全部數值暫定，待 PM 裁決。糧倉畫面之後只讀此檔，不改程式。

## 用途

每一種市場成品（來源 `market-goods-provisional.json`，每技能一種，共 52 種）換成府庫糧草的數量，分四季。糧草就是府庫軍糧（`military.food`）。

## 頂層欄位

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `schema` | string | 固定 `grain-exchange.v1`。 |
| `provisional` | bool | 暫定旗標，`true` 表示待 PM 裁決。 |
| `_comment` | string | 人讀註解。 |
| `baseRule` | object | 基礎糧價規則，見下。 |
| `seasonMultiplier` | object | 季節倍率，鍵為 `spring` `summer` `autumn` `winter`。 |
| `exchangeMultiplier` | number | 全表倍率，一次調整全部成品。目前 `1.0`。 |
| `minGrain` | int | 換算結果的下限，避免換成 0。目前 `1`。 |
| `items` | array | 52 筆成品兌換資料。 |

### baseRule

- `foodSource`：食物取 `grainValue`（市場成品表的食物糧值，`grainValue > 0`）。
- `nonFoodSource`：非食物取 `basePrice`。
- `nonFoodFactor`：非食物換算係數，`baseGrain = round(basePrice × nonFoodFactor)`，目前 `0.4`。

## items 單筆

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `goodId` | string | 成品 id，對應 market-goods 的 `goods[].id`。 |
| `skillId` | string | 來源技能 id。 |
| `category` | string | 成品分類（沿用市場成品表）。 |
| `name` | object | 四語系名稱 `zh-TW` `zh-CN` `en` `ja`，沿用市場成品表。 |
| `source` | `"grainValue"` \| `"basePrice"` | 本筆基礎糧值取自哪個欄位。 |
| `basePrice` | int | 市場基準價（參考用）。 |
| `baseGrain` | int | 基礎糧值（未乘季節前）。 |
| `grainBySeason` | object | 四季各自可換糧草數，已乘季節倍率與全表倍率、四捨五入、不小於 `minGrain`。 |

## 換算公式

```
baseGrain      = source 欄位值（食物 grainValue；非食物 round(basePrice × nonFoodFactor)）
grainBySeason[s] = max(minGrain, round(baseGrain × seasonMultiplier[s] × exchangeMultiplier))
```

季節倍率的意思：秋收糧多、糧價便宜，成品換得少（0.8）；冬糧少、糧價貴，換得多（1.2）。

## 讀取端注意

- 以 `goodId` 查表；`grainBySeason` 以當季鍵取值。
- `provisional` 為 `true` 時，UI 不得把數值當成正式值對外承諾。
- 新增成品時只加 `items` 一筆，並同步 `market-goods-provisional.json`，不改公式。
- 與金糧比率（`gold-grain-rate.provisional.json`）的互換關係不在本表內，由 PM 另行裁決。
