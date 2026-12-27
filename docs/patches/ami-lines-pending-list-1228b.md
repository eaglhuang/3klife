# ami-lines-pending-list-1228b

基底：origin/cloud/stack-1228-b e6f776bf66（已含 first-year-copy-final-1228b）＋底提交 c2f3ec4906（first-year-copy-keys-1228b，該頭沒有）。
本任務提交：1af3ff3b72（worktree：/tmp/claude-0/s/630551815126/scratchpad/wt-ami3，未 push）。.patch 只含本提交。

## 阿米三句
- 名帖畫面台詞區：一封未開＝arrive＋open；開到一半＝open；全開＝done。取代原本的旁白與 ui.ami_bag.ami_line 鍵位。
- 十張總覽：done 放在提示條（全部打開、略過、關閉、逐封看完都會到這頁）。
- 翻不出字的句子拿掉；三句全空時回到原旁白／「都看完了」，總覽不出提示條。
- 沒有新彈窗、沒有計時器，彈窗名額與存檔未動。

## 待寫放行名單
- tools_node/pending-text-allowlist.json，目前 entries 空白。格式：
  {"key":"翻譯鍵","switch":{"file":"assets/resources/data/x.json","path":"enabled"},"reason":"…"}
- 只放行翻譯表／申請檔裡該鍵；程式字串、資料檔內文照擋。畫面照樣不顯示。
- 開關值只有 false 放行；true、讀不到、非布林、沒綁開關都失敗。開關要是資料檔裡的值（程式常數、網址參數綁不了）。
- 鍵已不含待寫或不存在：警告（開關已開者仍失敗）。
- cl03/cl63 沒有列入，打包檢查目前照舊失敗（4 處）。日後要列：file=assets/resources/data/season-story-events.json、path=enabled。

## 要實機看（本次未在 Cocos 實機或預覽看過）
- 直拿小手機（360x640、320x568）：名帖畫面台詞區變高（最多三成），看名帖頭像是否太小、字是否被縮太小。
- 橫拿（667x375）：左欄寬 150，arrive＋open 兩句約 45 字，看字級。
- 總覽提示條（高 44）：done 句在窄螢幕會換兩行；卡片會變矮，320 寬直拿可能進入兩列的矮卡樣式。
- 翻牌演出中按略過、看到一半關遊戲重進：台詞照常、不卡。
- 非繁中語系的長譯文（譯文未併入前顯示中文）。

套用順序：先 first-year-copy-keys-1228b，再本支（底 e6f776bf66）。
