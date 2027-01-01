# 系統卡：學府傳承（v1）

- **一句話說明這個系統**：負責 36 回合學府育成、六位同窗去留與拜年、道場 14 格傳承、169 位開局小孩住城與姓名產生器字庫。
- **主規格**：`道場傳承規格書-v0.3-因子與爆發力.md`（現行正式版；`v0.4` 標「提案，等製作人決定」）
- **程式在哪**：未查（待總 PM／程式補學府育成與姓名產生器檔案）
- **製作人決定**：
  - [待補編號] 六位同學固定為：趙雲、郭嘉、魯肅、黃月英、蔡文姬、孫尚香（純友情線，每季 +0.25 歲自然成長）。
  - [待補編號] 孩子姓名產生器定案為單名各 60 字、雙名前後嚴格分離各 40 字（單名 60%／雙名 40%，拿掉現代字）。
  - [待補編號] 169 位開局小孩無明確籍貫者依勢力均勻分散至非首都城並標「推定」。
  - [待補編號] 未滿 18 歲角色端莊，不涉酒、不談戀愛、不評外貌身材、不提主公年紀。
- **補充文件**（什麼時候要看）：
  - `docs/planning/classmates-6-destination-proposal.v1.md`：看六同學招募條件、離開預告與歷史去向時。
  - `docs/planning/classmates-6-newyear-2samples.v1.md`：看趙雲、黃月英開春拜年樣本時。
  - `data/planning/child-name-generator-pool.v2.json`：看姓名產生器正式字庫與 100 真隨機全名時。
  - `data/planning/child-name-funny-relatives.v1.json`：看張飛等親友亂取男女各 20 個好笑名字時。
  - `data/planning/kids-169-residence-filled.v2.csv`：看 169 位開局小孩住城與理由欄時。
  - `docs/planning/child-annual-education-and-talents-spec.v1.1.md`：看小孩每年教育方向時。
- **關聯系統**：
  - **道具經濟**：消耗竹簡、教官心得、戰法筆記；極稀傳道令用於一生一次奧義傳承。
  - **存檔**：`talentRumors` 極簡版（3 B／筆）待製作人核准，核准前不實作。
  - **人際關係**：同窗與教官交情沿用 `FriendshipService`。
- **已被取代（已過時）**：
  - `道場傳承規格書-v0.1.md`、`v0.2.md` → `v0.3-因子與爆發力.md`（現行）
  - `child-name-generator-pool-sample.v1.json`／`full.v1.json` → `child-name-generator-pool.v2.json`
  - `kids-169-residence-filled.v1.csv` → `kids-169-residence-filled.v2.csv`
  - `child-annual-education-and-talents-spec.v1.md` → `v1.1.md`
- **還沒決定**：
  - `道場傳承規格書-v0.4-變更.md` 是否升為正式版（總 PM 去問製作人）。
  - 存檔極簡版 `talentRumors` 等欄位待製作人核准。
  - 拜年台詞其餘 4 位同學（郭嘉、魯肅、蔡文姬、孫尚香）待 2 位樣本審過後續寫。
- **三題自我測驗（總入口 → 本卡 → 目標檔，皆 3 步內）**：
  1. 學府六同學有哪六位？→ 總入口 → 學府傳承卡「製作人決定」→ 趙雲／郭嘉／魯肅／黃月英／蔡文姬／孫尚香。
  2. 姓名產生器單名與雙名配比？→ 總入口 → 學府傳承卡「製作人決定」→ 單名 60%／雙名 40%。
  3. 張飛幫小孩亂取的好笑名在哪？→ 總入口 → 學府傳承卡 → `child-name-funny-relatives.v1.json`。
