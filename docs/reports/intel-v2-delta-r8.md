# r8 用的打聽情報差額補丁

底：v66-on-fe7aeec738-r8。套 `docs/patches/intel-v2-delta-r8.patch`（`git apply --3way`）即等於 `intel-v2-r7`；**不要在 r8 上直接套 intel-v2-r7**。

r8 內含的是舊版打聽情報：「下一季」少加 1，看到的是錯的那一季。這包修掉它，並加上同季不重複扣款與假情報。內容、開關、暫定值、待裁見 `intel-v2-r7.md`。`i18n-short-r7.patch` 在 r8 上檢查可直接套。

驗證（r8＋本包）：`IntelShop` 8、`FalseIntelService` 4、`WorldStageDirector` 16、`IterableSpreadGuard`、`UiSelfDrawGuard`、`I18nMissingKeys` 綠。**r8 上沒跑全套與型別檢查。**
