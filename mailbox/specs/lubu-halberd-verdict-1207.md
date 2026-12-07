# 呂布長戟浮空：程式端補救可行性裁定（1207）

結論：純美術端問題，不開 PR。

理由：
1. 戰場端目前完全沒有骨骼存取層。origin/master 的 assets/scripts/battle 內找不到 findBone、骨骼 x/y/rotation 寫入；UnitPresentationConfig.mountedConfig 只有 footOffset 與動畫 clip 名稱。要做「握點偏移」得新建整套骨骼後處理（動畫更新後、世界變換前改骨），屬新功能。
2. 病因未經引擎內驗證。調查筆記把 idle 的 spear translate (-11,-10.8)、rot 0 當成絕對值；Spine 時間軸的 translate/rotate 是相對 setup 的增量，idle 實際約等於 setup（戟向上），與截圖相符，筆記「根部落鞍附近」的推論不成立。真正偏差應是 r_hand／r_upper 與 spear 相對位置（右臂無前臂骨）或 setup 本身，屬綁骨。
3. 每武將、每動畫的偏移量只能靠實看畫面逐一試值，且 walk／gallop／attack_spear 各動畫的戟位差異大，單一固定偏移會在別的動畫穿幫，等於用程式掩蓋資產錯誤，之後美術修好還得拆。

建議：美術端補 r_fore 前臂骨並以 setup 握點重 key r_hand；先在引擎強制 setup pose 截圖確認再修。
