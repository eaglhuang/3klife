# 系統卡：學府傳承（v2）

- **一句話說明這個系統**：負責兩學年 36 回合學府育成、六位同窗去留與拜年、道場 14 格傳承、血統圖／道場傳承圖雙軌並存、169 位開局小孩住城與姓名產生器字庫。
- **主規格**：`docs/planning/dojo-inheritance-spec.v0.3.md`（由總 PM 0529 附件-乙移入，總 PM 草稿待補正式 `doc_spec_` 編號；`道場傳承規格書-v0.4` 為未核准之提案，不可當現行）
- **程式在哪**：未查（待總 PM／程式補學府育成與姓名產生器檔案）
- **製作人決定**（皆附決策帳本編號）：
  - [D-370] **傳承與生小孩完全分開**：生小孩要提親、結婚，小孩有父母兩人；傳承是有小孩後在道場另找兩位傳承師傅，跟父母無關。
  - [D-451] **血統圖與道場傳承圖兩套並存**：血統圖給世家系統用（也看子孫表現）；道場傳承圖放武將頁頁籤（原「命」頁）。親生血統遺傳因子 11/28 已廢，維持不變；命鏡、命紋先藏起來不做頁面。
  - [D-371][D-372] 六位同學（趙雲、郭嘉、魯肅、黃月英、蔡文姬、孫尚香）肉體唯一，結業後遊學兩季，第 4 年夏天交情滿 70 才投靠。
  - [D-450] 六位同學每人兩套素材（少年版、長大版）；長大版保留不覆蓋，於 18 歲開春拜年使用。
  - [D-397] 孩子養成三層分工：父母打底（先天）、道場師傅塑骨（爆發力）、學府長肉。
  - [D-434][D-435][D-436] 每年問一次教育方向（六方向）；首子三年內必進取名畫面（骰子隨機）；慧眼識人一年三次押寶資質。
- **補充文件**（什麼時候要看）：
  - `docs/planning/classmates-6-destination-proposal.v1.md`：看六同學招募條件、離開預告與歷史去向時。
  - `docs/planning/classmates-6-newyear-2samples.v1.md`：看趙雲、黃月英開春拜年樣本時。
  - `data/planning/child-name-generator-pool.v2.json`：看姓名產生器正式字庫（單名 60 字／雙名前後各 40 字，60%／40%）時。
  - `data/planning/child-name-funny-relatives.v1.json`：看張飛等親友亂取男女各 20 個好笑名字時。
  - `data/planning/kids-169-residence-filled.v2.csv`：看 169 位開局小孩住城與理由欄時。
  - `docs/planning/child-annual-education-and-talents-spec.v1.1.md`：看小孩每年教育方向時。
- **關聯系統**：
  - **道具經濟**：消耗竹簡、教官心得、戰法筆記；極稀傳道令用於一生一次奧義傳承。
  - **存檔**：`talentRumors` 極簡版（3 B／筆）待製作人核准，核准前不實作。
  - **人際關係**：同窗與教官交情沿用 `FriendshipService`（D-409）。
- **已被取代（已過時）**：
  - `academy-legacy-system-card.v1.md` → `academy-legacy-system-card.v2.md`
  - `道場傳承規格書-v0.1.md`、`v0.2.md` → `dojo-inheritance-spec.v0.3.md`（現行草稿；`v0.4` 為提案）
  - `child-name-generator-pool-sample.v1.json`／`full.v1.json` → `child-name-generator-pool.v2.json`
  - `kids-169-residence-filled.v1.csv` → `kids-169-residence-filled.v2.csv`
  - `child-annual-education-and-talents-spec.v1.md` → `v1.1.md`
- **還沒決定**：
  - `道場傳承規格書-v0.4-變更.md` 是否升為正式版（總 PM 去問製作人）。
  - 武將頁原「命」頁改名（放置道場傳承圖之頁籤，D-451）。
  - 天賦樹要不要做、三階覺醒（D-397）。
  - 拜年台詞其餘 4 位同學（郭嘉、魯肅、蔡文姬、孫尚香）待 2 位樣本審過後續寫。
- **三題自我測驗（總入口 → 本卡 → 目標檔，皆 3 步內）**：
  1. 傳承師傅跟小孩父母有關係嗎？→ 總入口 → 學府傳承卡「製作人決定」→ 完全分開，另找兩位師傅（D-370）。
  2. 血統圖跟道場傳承圖要留哪一套？→ 總入口 → 學府傳承卡「製作人決定」→ 兩套並存，命鏡命紋先藏（D-451）。
  3. 道場傳承 v0.3 的因子與爆發力在哪？→ 總入口 → 學府傳承卡 → `dojo-inheritance-spec.v0.3.md`。
