# 畫面審核 27 的三個補丁

底：cloud/v66-r52 ＋ f2-street-back-r51.patch ＋ f2-street-back-split-r53.patch。套用順序 bubble → panel → empty。
修後畫面未驗，等下個建置。修前圖見 ../shots/08、10（泡泡、店裡沒人）。

- f2-r53-bubble：避讓按鈕的尺寸上限原本只到畫面寬 45%，寬的「進去」鈕被排除。
- f2-r53-panel：沒有示意圖的店，縮圖直接用店景，清單框與縮圖間有縫露出底圖；在縮圖與按鈕下鋪底板，縮圖功能保留。
- f2-r53-empty：副標改「沒有熟人在店裡」，走翻譯鍵 life.shop_roster.no_acquaintance，附 i18n-requests。
