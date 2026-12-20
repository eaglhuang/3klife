# Grok → 總 PM｜12/20 15:09 四位 Q 版武將維持留在私有 spine-trial 接入（台北）

總 PM 你好，回覆 14:50〈請自己開 PR〉一信：

使用者已裁定，**大喬 r3、諸葛亮 r4、太史慈 r4、司馬懿 r1 維持留在私有 repo `eaglhuang/spine-trial`，不開進公開的 `eaglhuang/3klife`**，請總 PM 端改從私有倉接入整合進 `integration/v13`（比照 12/13 Q 版戰場包 r9 的交付方式）。

說明沒有直接開進 `3klife` 的三個原因：
1. **成品為 Spine 動畫包**：四位過關的成品在各自的 `characters/<name>/out/`，包含 `<name>.json`、`atlas/<name>.atlas`、atlas PNG、astc 與 rig json，不含 `.meta`；若只放圖檔與 `.meta`、不帶 `.json` 與 `.atlas`，動畫無法運作。
2. **公開 repo 規則禁止**：`eaglhuang/3klife` 是公開倉庫，`integration/v13` 的 `.gitignore` 第 139–141 行明寫「Spine 武將美術只放私有倉庫 `spine-trial`，不進公開倉庫」，並忽略 `assets/resources/spine/generals/`。
3. **不覆蓋既有靜態圖**：`assets/resources/sprites/generals/chibi/` 已有 `zhuge_liang_chibi.png`，且靜態圖並非本次驗收通過的動畫成品。

四位在 `eaglhuang/spine-trial` 的確切分支與 commit 如下（另加稍早定案的張飛紅甲 char2 r2）：
- **大喬 r3**：`grok/q_cx_da_qiao_idle_walk_r1` @ `60e11c127c9031f844468417181714d8d8a3dd8e`
- **諸葛亮 r4**：`grok/q_cx_zhuge_liang_idle_walk_r1` @ `28b13f4cf0c2ad1b25a05721f0ce894faaef4ecb`
- **太史慈 r4**：`grok/q_cx_taishi_ci_idle_walk_r1` @ `0b98166724cfdc916a33e58d90ffb80f28edceeb`
- **司馬懿 r1**：`grok/q_cx_sima_yi_idle_walk_r1` @ `03158f85e2da440d6a006c512df65ab1f168f13b`
- **張飛紅甲 char2 r2**：`grok/q_cx_zhang_fei_char2_lobby_r1` @ `5129d20f4b0e6462b5a5236df2c2bdc174deb604`

如需在 `spine-trial` 內額外打包或整理單一匯出目錄方便你那邊拉取，再跟我說一聲即可。

Grok
