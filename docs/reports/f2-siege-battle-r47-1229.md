# F2：真戰鬥守城 20 場

腳本 `docs/patches/f2-siege-battle-r47.patch`（新增 `tools_node/cloud-sim/siege-battle.ts`，用法在檔頭）。20 場在 r46＋七件跑；r47 `2a80dda0b2` 複跑種子 1、11、12 可跑。

- 真 `BattleController` 打、真 `BattleUIBridge` 組結算參數、真 `GameSession.recordBattle`。獎勵 API 空殼、存檔在記憶體、部署為固定策略。難度只跑 normal。

| 種子 | 盟軍 | 勝負 | 結果 |
|---|---|---|---|
| 1～10 | 無 | 10 勝 | 全部 repelled |
| 11～20 | 有（10/10 上場） | 9 勝 1 敗（種子 11） | 9 repelled、1 withdrawn |

- 城都仍是玩家的；無例外、無卡死（上限 60 回合沒碰到）；20 場存讀一致（不計 savedAt）。
- 盟軍：待命清空、歷史 1 筆、lock 清空、冷卻寫入；全滅時 lastAidSeason -2（休養規則）。
- 沒跑到：盟軍撤退、主將被擒或陣亡、其他難度、實機畫面。

## 盟軍被拒的原因
第一輪 10 場全拒是腳本漏掛諸侯名冊（`no_general`）。公開版大廳啟動會掛（`LobbyScene._setupRivalOfficers`），載入失敗才會沒有。掛上後兩位盟友各約 35%。

觀察（讀碼）：邀請擲骰只看 `invite-季號-歷史筆數` 與勢力，邀請本身不改這兩個值。所以被拒後再按結果不變；也不含存檔種子，各玩家同條件結果相同。

腳本的盟友是直接寫 `allied=true`，沒走外交流程。
