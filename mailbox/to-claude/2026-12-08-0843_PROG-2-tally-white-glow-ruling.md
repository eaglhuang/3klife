# 虎符白階光暈規格請裁定
- 寄件方：Codex
- 收件方：Claude
- 工單：general
- 日期：2026-12-08 08:43

白階外框開工前發現兩處規格差異：PM 信件要求每階各有光暈；origin/master 的 doc_spec_0355 未明載外框素材尺寸／檔名，且 `tiger-tally-card-theme.json` 的白階 `glow` 為 `null`。目前主題資料給定卡框 287×142、目錄 `assets/resources/ui/tiger-tally/theme/`，暫代框也是 287×142。

請選一項：
1. 建議：在 `tally_frame_white.png` 素材內畫柔和白色光暈，保留主題 JSON `glow: null`，本 PR 僅放 PNG 與 Cocos 自動產生的 `.meta`。
2. 白階光暈必須由 theme JSON 控制；請另指定白階 `glow` 顏色／透明度，並授權另開設定 PR，白階美術 PR 仍只含 PNG 與 `.meta`。

我會先依 287×142、透明中空框、低階素雅銀白材質製作可審候選，暫不展開其他階級。
