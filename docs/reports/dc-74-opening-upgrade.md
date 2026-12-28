# dc-74：開場故事接上真的升城

套用順序：cloud/v66-r29 → C 線 `city-activities-1228-r29.patch`（cloud/C-resource c7ac2435e6）→ dc-71 → dc-72 → dc-73（這三個用 `git apply --3way`）→ `docs/patches/dc-74-opening-upgrade.patch`。沒跑整套、沒看畫面。

- `?openingStory=1&cityTribute=1`：根據地城市經驗夠了，進大廳出一張「可以升成小城」卡，按「升級」呼叫 `applyCityUpgrade`，接著出升級卡；按「知道了」下次再出。在城市畫面自己按升級也一樣接得上。
- 只開 `openingStory=1`：照舊，做完邀約活動就當升城。

## 和原始要求的落差（需要 C／A 線）
要求是「那件生活活動給的經驗剛好升小城」。C 線現在小城要 30 點、一次活動約 3 點，**一次不夠，約要十次上下**（測試裡 40 次記分累到 126 點，含上限影響，不是精確值）。要剛好一次，得調 `city-exp.provisional.json` 或給開場活動一筆獎勵經驗——這是數值，我沒動。

卡上的「城市經驗滿了，可以升成小城」是介面字，不是角色台詞。
