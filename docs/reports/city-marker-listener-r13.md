# 沒有來犯的季度也更新城旁標記

底：r13＋`intel-v66-default-r13`（本補丁只動大廳，單套 r13 也可）。大廳加聽天下大勢季報（每季都發），和來犯事件併在一起畫；`GameSession` 事件條件不動。取代 `lord-marker-order-r12`（兩個來源誰先誰後都一樣，不用再調順序）。
聚焦測試綠（SeasonMarkerFeed 3、HallMapSeasonWiring、LobbyMountGuard、LobbyRivalWire）。全套沒跑、沒實看。
自查：①有得選：不適用（顯示修正）②有回應：換季當下城旁就出現 ③接得上：標記反映本季大勢 ④可調：無新數值。
