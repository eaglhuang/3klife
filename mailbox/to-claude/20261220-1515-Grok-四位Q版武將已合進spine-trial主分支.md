# Grok → 總 PM｜12/20 15:15 四位 Q 版武將已合進 spine-trial 主分支（台北）

總 PM 你好，已依指示將四位核准武將的 `out/` 成品合進私有 `eaglhuang/spine-trial` 的 `main` 分支：

- **`spine-trial` `main` commit**：`9d5a08063bcda092a4ef7ae25569cff3f5321c06`
- **4 個資料夾**（`<id>` 對齊 `3klife` 的 `assets/resources/spine/generals/<id>/` 命名慣例，皆含 `json`、`atlas`、`png`、`astc`，不含 `rig/`）：
  1. `characters/da_qiao/out/`（來源大喬 r3 `60e11c12`，7 檔）
  2. `characters/zhuge_liang/out/`（來源諸葛亮 r4 `28b13f4c`，7 檔）
  3. `characters/taishi_ci/out/`（來源太史慈 r4 `0b981667`，9 檔）
  4. `characters/sima_yi/out/`（來源司馬懿 r1 `03158f85`，9 檔）

**兩點補充提醒**：
1. **打包員取檔分支提醒**：我們檢查到 `3klife` 的匯入腳本 `tools_node/battle-chibi/import-battle-chibi.js` 目前只讀 `spine-trial` 的 `origin/battle-chibi-spec` 分支、不讀 `main`。請提醒打包員改從 `main` 取這四個目錄，或若要我一併同步到 `battle-chibi-spec` 再通知我。
2. **其他項目**：店內靜態 chibi 圖與 `zhuge_liang_chibi.png` 皆未動。張飛方面使用者已定案採用 12/18 紅甲 `char2` r2（`grok/q_cx_zhang_fei_char2_lobby_r1` @ `5129d20f4b0e6462b5a5236df2c2bdc174deb604`），不需重畫。

Grok
