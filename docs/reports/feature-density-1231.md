# 功能量統計（底 fe7aeec738 + v66 r11 補丁）

## 方法與限制
- 底版 fe7aeec738，套 v66-on-fe7aeec738-r11.patch：--3way 無衝突，1233 檔已 staged。工作樹 scratchpad/h-feat（未推送、未改數值）。
- 軌跡：tests/TenYearPlayDriver.ts，TEN_YEARS=10，依序跑 4 組（1 個程序）。未插樁，直接讀驅動既有的 can／done／events 紀錄。
- 「至少 4 出身」未達成：驅動沒有接開場「先選地區、再選出身」（ui/coreux/OriginRegionOpening.ts 註明待大廳接線）。實際 4 組為 FY 開關 × 種子（0/1 × 20261227/2）。
- 種子 2 與預設幾乎相同（153／163 對 154／163），變體獨立性低。
- 「有選擇的事」：done 中屬內政、季事件、任務派遣、出征、年終守城、開獎、抓周、送學府、提親、改派主將、結緣、領地升級、大街相遇（FY），以及確認框。驅動自動代選的照算。
- 工具：tools_node/cloud-sim/feature-density.ts（讀 TEN_OUT JSON，只讀）。
- 4 組皆 40 季、stuck=null、errors=0；每組 153–163 件，全體平均約 3.9 件／季。

## 1. 有選擇的事（4 組平均，逐年）
- Y1 4.6｜Y2 4.5｜Y3 3.9｜Y4 3.4｜Y5 3.4｜Y6 4.5｜Y7 4.1｜Y8 3.5｜Y9 4.1｜Y10 3.5
- 季最多：6-4、9-4（5.5）。季最少：4-2、4-3、5-2、5-3、8-3（3.0）。
- 行會雜差在 4 組全部 no_job 被擋，計數為 0。大街相遇只在 FY 組出現。

## 2. 最空 5 季（年-季，平均件數）
- 4-2、4-3、5-2、5-3、8-3，皆 3.0。另有 9-2、9-3、10-2、10-3 同為 3.0（並列）。
- 內容相同：內政、手藝修習、季事件、任務派遣。無出征（無新關、子嗣未上陣），無結緣，無年終守城。

## 3. 驅動走不到或未計入（可主動做，不混算）
- 硬跳過、未計入：年終典禮、結業演出、俘虜處置、頓悟小卡、戰法表現、俘虜擒將、盟軍、戰前場景計策（驅動直接略過）。
- 學府每回合選擇（五屬性 TRAIN 固定輪替、事件選 A、辯論前三張）未計數，學府季因此低估。
- 提親只按接受；確認框只按第一鈕。這兩處的選擇未算到拒絕路徑。
- 玩家主動點的：食肆、市集、茶館、教官池、糧倉、出身地區選擇（上述旗標未開或未接）。

## 4. 預設關閉功能盤點（只建議，不改數值）
- FALSE_INTEL_ENABLED（計中計）core/systems/FalseIntelService.ts:9，需暗線 false_intel_channel。建議填 4-2、4-3、5-2、5-3、8-3 的選國決定。風險：改下季諸侯狀態，需數值與存檔欄位審查。
- LIFE_GRANARY_ENABLED（糧倉）ui/life/LifeGranaryModel.ts:15。建議填 5-2、5-3 的換糧決定。風險：食物換糧草比例需數值審；註明只組合現有命令、不增存檔欄位。
- WORLD_REPORT_ENABLED（諸侯戰報，?worldSeasonReport=1）core/world/WorldReportFlags.ts:10。只看不選，補「見聞」不補件數。風險低，僅畫面。
- ACADEMY_EVENT_POPUP_ENABLED／ACADEMY_MIDTERM_SCREEN_ENABLED ui/core/AcademyPopupWire.ts:21、23。只作用於學府季，空段無學府，不建議用於空段。
- SEASON_RANDOM_EVENTS_SHOW core/world/SeasonShowCycle.ts:23（季末亂數易主、攻城）。風險高，會改城旗，不建議。
- SEASON_WRAP_PAGE_ENABLED core/systems/SeasonWrap.ts:10；DEFAULT_INSTRUCTOR_GACHA_ENABLED core/gacha/InstructorGachaService.ts:17。尚未接畫面或正式流程，不建議。
- ?teaBrew=1（core/systems/life/TeaBrewFlag.ts:1）只在預覽模式有效，僅供 QA。
- 其餘 ?figureStory=1、?battleWeatherShared=1 與 MINGJING／ALBUM／SESSION 等 _ON 常數，多為畫面殼或預覽，未列入建議。

## 結論
- 空段集中在第 4、5、8、9、10 年的春夏，主因是無新關、無子嗣上陣。最適合補的是 FALSE_INTEL（有選國決定），其次糧倉。
- 任何開啟都會改玩法數值或存檔，需另案審核，本次未動。
