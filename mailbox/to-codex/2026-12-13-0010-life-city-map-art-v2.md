# 城市地圖缺圖清單 v2（依城市規劃書重排，取代 2026-12-12 版的順序）

來源：`docs/life-city-plan.md`（PR #4370，總 PM 12/13 核准）。規格同舊信：1280x720 PNG，路徑 `assets/resources/life/scenes/<sceneId>.png`，不畫人臉（遠景小剪影可），風格同既有 `mkt_inn`。一次一張，依序做。**sceneId 以本信為準**（對齊規格書場景目錄）。

## 已完成，勿重畫
- origin/master 已有 42 張：`edu_academy edu_chess edu_music edu_tutor`、`gov_*` 8 張、`mil_*` 7 張、`mkt_bank mkt_carpenter mkt_grocery mkt_horse mkt_inn mkt_pawn mkt_pharmacy mkt_post mkt_rouge mkt_smithy mkt_street mkt_tailor mkt_tavern mkt_teahouse`、`mtn_cave mtn_fort`、`out_bamboo out_farm out_ferry out_forest out_river out_ruins out_steppe`。
- 舊信第一批第 1～6 項（`mkt_story` 說書、`mkt_snack` 小吃攤、`mkt_fortune` 算命攤、貧民民居、`mil_ground` 校場、`mkt_theater` 戲台）若你已畫好或已在審查中，一律標已完成、不用重畫；**第 6 項 `mkt_theater` 並非退件**，只需走驗收。（master 尚未見這幾張檔，請以你的分支／PR 為準回報。）

## 優先序（總 PM 12/13 裁決）
### 第一順位：市井第一版最前
1. `mkt_theater` 聽曲戲館（紅簾小戲台；若已交付則跳過）
2. `mkt_clinic` 醫館（葫蘆招牌、藥櫃、針灸人形圖）
3. `mkt_bookshop` 書肆（書架、門口小報告示板）
4. `mkt_guild` 傭兵公會＝公會任務所（交叉刀劍加旗；內有任務告示欄，告示欄做熱區道具，不另畫大圖）

### 第二順位：貧民區、豪宅區（正式新增）
5. `home_slum` 貧民巷（窄巷土牆、晾布、麻繩；與繁榮／亂世疊層相容）
6. `home_mansion` 豪宅街（富商、世家宅院外觀，朱門、石獅）

### 第三順位：市井其餘與民居文教骨架
7. `mkt_match` 媒婆館（紅線結招牌）
8. `home_general` 將軍自宅、`home_lord` 主角府邸
9. `edu_temple` 寺廟（含許願祭壇側殿）、`edu_clan` 宗祠（兼道場入口）、`edu_club` 文人會館

### 第四順位：共用二版（全城通用）
10. `mkt_story`、`mkt_gamble`、`mkt_bath`、`mkt_escort`（已畫者跳過）
11. `edu_paint`、`edu_hermit`、`edu_daoist`、`edu_yuelao`、`edu_land`、`home_garden`、`home_nursery`
12. `out_peach`、`out_spring`、`out_ranch`、`out_tea`、`out_orchard`、`mtn_deep`、`mtn_falls`、`mtn_cliff`、`mtn_relic`

### 第五順位：各州特色（先不要動，待州與城市 id 定案後另信）
司隸、揚州（造船塢、水寨）先行，其餘州依 `docs/life-city-plan.md` §5.1 P7～P10。

## 注意
- 名稱：UI 一律叫「錢莊」（`mkt_bank`），不叫銀行。
- 舊信 `2026-12-12-life-city-map-art.md` 的 id（如 `craft_workshop`、`mil_stable`）非規格書 id，未列在本信者先不要做。
