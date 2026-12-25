# 待修重現：俘虜連按兩次「確定」，第二名被處置

## 現象（讀碼＋控制器單元重現，沒有在 Cocos 裡重現）

放走俘虜後會跳「花 500 黃金學這招？」。詢問還沒回答時，`PrisonerDisposalController.confirm()` 停在 `settleEpiphanyOffer`，階段仍是 `choose`、選項仍是「放走」。再按一次「確定」，剛處置掉的那名已不在清單，`_resolve()` 改取下一名，第二名就照「放走」處置。只有 1 名俘虜時沒有效果。

畫面上為什麼會按得到第二次（小卡被俘虜頁蓋住）見 `docs/lobby-auto-popups-inventory.md` 的 S1；那部分只讀碼。

## 怎麼跑

```
npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tests/repro/PrisonerDoubleConfirm.repro.ts
```

目前預期：1 紅（2 名俘虜，實際處置了 `a:release,b:release`）、1 過（對照組）。

## 為什麼不會讓正常全測變紅

`tests/run-cli.ts` 只收 `tests/`、`ucuf`、`mission`、`world`、`unit/life` 底下的 `*.test.ts`。這支放在 `tests/repro/`、副檔名 `.repro.ts`。型別檢查（`tsc -p tsconfig.test.json`）仍會檢查它。

## 修好之後

建議在 `confirm()` 加忙碌旗標（`try/finally` 解除）。兩案都綠後，搬成 `tests/PrisonerDoubleConfirm.test.ts`（匯入路徑少一層、刪掉檔尾的直接執行段），就會進全測。
