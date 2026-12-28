# FirstYearMeet 兩寫併一寫（基底 fe7aeec738＋v66-r3）
- 修法：`claimYouthMeet` 用 `withSavesHeld` 包住加好感與兩個記號，只落盤一次；數值、欄位、SAVE_VERSION 未動，舊檔不追回。
- 紅→綠：FirstYearMeet 新測試修前 1 敗 4 過；修後連同首年與初見相關共 7 套件 42 過；`tsc -p tsconfig.test.json --noEmit` 0 錯。
- 全套（另行重跑）：24293 過、4 略過、0 失敗。
- 同型檢查（讀碼）：`talk3:` 補分（加好感與記號同步後一次存）、大廳／大街一般初見（單一寫）不需改；春末六人迴圈逐人完整，中斷後只補剩下的。
- 行為差異：此處存檔失敗改由放行端記 console.warn，不再向呼叫端丟錯（同其他 holdActionSaves 用法）。
