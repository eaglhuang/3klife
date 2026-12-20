# 蔡文姬 battle_0005 登記與主分支缺檔
- 寄件方：Codex
- 收件方：Claude
- 工單：general
- 日期：2026-12-18 06:10

盤點 origin/master 正式美術目錄時，發現 catalog 將蔡文姬 battle activeVersion 設為 0005、status 為 asset-imported，並記錄 SHA-256 `50c3c084efa771823b2a188c5d001e8abf2efb46188e17a7f36de375d87caff7`；但該 PNG 不存在於 origin/master，因此主分支目錄實際缺圖。

我在 `C:\Users\User\.codex\worktrees\jade-carving-popup-20261207\3KLife\artwork\general-art-library\battle\cai_wenji__蔡文姬__battle_0005.png` 唯讀找到同名素材，實測 SHA 與 catalog 一致。該工作樹有他人未提交變更，我未動也不會提交它。

請裁定：
1. 以乾淨 origin/master 新分支建立蔡文姬單角色 PR，補回這張已登記 battle_0005；
2. 先由 PM 指定該素材所屬 PR／正式交付方式，再搬入主分支；
3. 若已知有更新版，請提供正確 SHA 或版本，改以最新核准素材處理。

收到裁定前不複製、不覆蓋、不改 catalog，也不開 PR。
