# 新畫面版面量測（只開 cityTribute，其他預設；直屏 720×1280、橫屏 1280×720；zh-TW／zh-CN／en／ja）

方法：假引擎；文字寬為估算（非字型實測）；測試環境 css 比例為 1。量測檔在 base-check/tests（BaseCheckLayout、CityLayoutMeasure、CommandLettersLayoutM），未進補丁。

## 已修（紅 → 綠）
- 城池收益總表：版面常數是 css px，畫面卻餵設計 px，縮放時列高、合計列被壓。修：新增 cityTributeTableLayoutAt（以 css 排版、幾何換回設計 px），總表改用它。補丁 docs/patches/ui-city-table-scale-r44.patch。紅測試 CityTableLayoutScale（縮放 0.375／0.5／0.667 × 兩方向）。
  - 限制：測試環境比例為 1，量測檔仍會報「行高 42 > 框 30」，這一項是量測檔的行高算法，未查清，未修。

## 未修，需 T 決定或另案
1. 返回鍵位置（④）：外交頁、統兵評價彈窗的返回鍵在左側或左下；這是共用的 uxHeader（ui/coreux/UxDraw.ts:208）與彈窗 kit 的 back 位置，改它會動很多頁。
2. 缺譯（①）：
   - ui.rival.ux.besieging_mark、besieging、siege_lifted 在四個語系檔都沒有（en／ja／zh-CN 直接顯示中文）。
   - ui.command_rating.* 全部不在語系檔（zh-CN 會顯示繁體，en／ja 顯示中文）。
   - 城池收益總表約 24 個鍵、升級小卡「ready_card」、升級確認框的標題與 gain 行在 en／ja 缺譯（i18n-requests/1228-c-city-tribute-table.json 還在待翻）。
3. 縮字（②，SHRINK，不是切掉）：
   - 監獄：optPersuadeSub、optRecruitSub、optImprisonSub、dispSpeech、dispTroops、btnDispBackLabel 在 en／ja 超框，靠縮字。
   - 書信：泡泡本文縮到 91–95%；en 直屏的送禮鈕字縮到約 64%（太小）。
4. 外交「送禮」場景：量測寫法錯（用了不存在的鍵），未量完。
5. 城池總表的確認框與升級小卡：量測為 ✅（僅 en 缺譯）。
6. 未量：心事信（request）按鈕、真頭像、英文真故事句、外交 letterPopup／結果頁／情報窗、監獄頓悟與斬首窗。

## 別組
- Academy* 類檔未碰。
