<!-- doc_id: doc_other_4266 -->
# 生活圈城市地圖資料格式（life-city-map.v1）

資料檔：`assets/resources/data/life-city-map.<cityId>.json`。與引擎無關，所有城市共用同一格式；範本城為洛陽 `life-city-map.luoyang.json`。

## 三層導航
大地圖 → 分區（district）→ 景點（spot）→ 場景圖。分區 `kind`：`inner` 城內、`outer` 城外野地與城牆。

## 欄位
- `schema`：固定 `life-city-map.v1`。
- `cityId`（拼音小寫，如 luoyang）/`name`/`province`（han13 州 id，如 sili，來源 hall-map/han13-provinces.json）：城市代號、顯示名、所屬州。點城市進此檔的對應欄位 lifeMap 由 world-geo.v1.json 維護。
- `skeletonId`／`overrides`：共用骨架代號；各州或各城以 `overrides`（景點 id → 欄位覆寫）改寫骨架。
- `functionIndex`：預留，功能 id → 景點 id 陣列（依城市規劃書對照表填入）。
- `districts[]`：`id`、`name`、`kind`、`desc`、`neighbors`（相鄰分區 id）。
- `spots[]`：
  - `id`、`name`、`district`
  - `sceneId`：對應 `assets/resources/life/scenes/<sceneId>.png`；缺圖時 `status` 為 `preparing`，用占位圖。
  - `skills`：技能 id（取自 life-skill-catalog.json，52 項全部歸位，不重複要求）。
  - `functionIds`：預留，功能 id。
  - `status`：`open` 已有場景圖；`preparing` 籌備中（看得到、點得進去，內容待補）。
  - `adjacent`：同分區內相鄰景點 id。

## 規則
- 技能 id 必須存在於技能目錄，且 52 項都出現在某景點。
- 景點 id 全城唯一；`district`、`neighbors`、`adjacent` 必須指向存在的 id。
- 新增城市只加 JSON，不改程式。
