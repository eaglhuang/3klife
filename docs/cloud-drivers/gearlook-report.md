# ?gearLook=1：裝備的兵器看得見（底：cloud/v66-r26＋dc-67＋兩個合併補丁）

只在預覽版有效（走 `PreviewUrl.previewSearch()`），預設關；關著時畫面、掉落、演出都和原本一樣。
補丁：`docs/patches/gearlook-r26.patch`。

## 一、原本兵器圖從哪來

| 位置 | 原本顯示什麼 |
|---|---|
| 戰場 | **沒有兵器圖**。兵器只是一個類別（blade／sword／spear／bow／cast，來自 `generals.json` 的 `weapon`），拿來畫程式繪製的攻擊特效、選音效、弓手放箭。立繪、Spine 身上的兵器是畫死在圖裡的。 |
| 武將詳情頁 | 裝備分頁的「武器」格：有穿裝備就顯示 `sprites/items/` 的裝備圖，沒穿顯示通用齒輪。立繪上的兵器同樣畫死在圖裡。 |
| 其他（本次沒動） | 生活週劇情固定用 `gear_refined_steel_spear`；猜謎圖有 `guandao`、`halberd`；切磋小劇場自己畫一把簡化劍；Q 版符號圖集有劍、槍小圖。 |

## 二、武器裝備定義 × 有沒有圖

| 定義 id | 名稱 | 品質 | 圖 | 演出類別 | 開關開時會不會掉 |
|---|---|---|---|---|---|
| GEAR_WEAPON_RING_POMMEL_SABER | 環首刀 | N | `gear_ring_saber` | blade | 會 |
| GEAR_WEAPON_STEEL_SPEAR | 百鍊鋼槍 | R | `gear_refined_steel_spear` | spear | 會 |
| GEAR_WEAPON_TWIN_SWORDS | 雌雄雙股劍 | SR | `gear_male_female_swords` | sword | 會 |
| GEAR_WEAPON_GREEN_DRAGON_GLAIVE | 青龍偃月刀 | SSR | **缺** | blade | 不會 |
| GEAR_WEAPON_PLACEHOLDER | 武器（占位） | 無 | 缺 | 無 | 本來就不掉 |

**缺的圖**：武器只缺青龍偃月刀。猜謎用的 `life/riddle-icons/guandao.png` 是猜謎圖示，沒有拿來充當裝備圖。
非武器另缺赤兔馬、孟德新書、傳國玉璽（開關開時這三類整類不掉）。

## 三、開關開時的行為

- 唯一來源是 `core/systems/GearLook.ts` 的 `weaponLookOfGear`／`shownWeaponOf`。
- 戰場：我方主將穿著武器時，名牌左邊掛那件的圖；攻擊特效、音效、是否放箭改照那件的類別（例如弓手換上環首刀就不放箭）。敵將不受影響。
- 沒穿武器：完全照原本的兵器，名牌旁不掛圖（原本的兵器沒有單獨的圖）。
- 穿青龍偃月刀（舊存檔或開關關著時拿到的）：演出照 blade，名牌旁沒有圖。
- 詳情頁：武器格本來就以身上那件為準，改成和戰場走同一個函式，畫面結果不變。立繪上畫的兵器不會跟著換。
- 掉落池：打仗掉落、俘虜／斬將繳獲都不再出青龍偃月刀，也不出名馬、古書、秘寶。已經拿到的不動。
- 池子空了：該次回 `NO_DROP`（不掉、不報錯、不寫入）。現有資料下 N、R、SR、SSR 四個品質過濾後都還有東西，打仗（N／R）和俘虜（SR）不會遇到。
- `gear-acquisition.json` 的 `excludedSlots` 沒改，照舊另外生效。

沒改：存檔欄位、`SAVE_VERSION`、價格付費、`RuleVersion.ts`、翻譯檔、戰鬥數值與勝負規則。
沒有新的玩家文字，所以沒有新翻譯鍵，也沒有開 `i18n-requests` 申請檔。

## 四、驗證

- 新增 `tests/GearLook.test.ts`。
- `tsc -p tsconfig.test.json --noEmit` 0 錯。
- 裝備、兵器、戰場演出相關加 I18nMissingKeys、UiSelfDrawGuard：147 個檔、1048 項全過（全套沒跑）。
- `check-resource-bypass.js`、`check-api-bypass.js` 通過。
- **沒目視**：名牌旁兵器圖的位置、大小、有沒有擋到狀態圖示或鄰格，橫拿直拿都沒看過；換裝後的特效也沒看過。
- 新增的兩個 `.ts` 沒有附 `.meta`，Cocos 開專案時會自動產生。
