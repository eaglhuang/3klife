# 翻譯管理員 1224 PR1

## 併入內容
- life-story 84、life-work 79、life-why 50、life-city-qheads 159、life-shop 4、life-sign-closed 1、slot-skip 5、life-fullbody 29、店內泡泡 6。
- 手機戰場 14 條（#5318 的 `battle-phone-hud-1222.json` 鍵；只收四語，沒有帶入它的申請檔與程式）。
- 「教官券」：`battle.result.firstBattleTickets`、`item.name.mentorTickets`（en 用 Mentor Ticket）。
- 店名：`life.scene.mkt_tavern`、`life.sign.mkt_tavern` 由「酒館」改「酒樓」。

## 給 #5318 作者
- 它的申請檔仍寫「連線券」；併入前請把 `item.name.mentorTickets` 的 zhTW 改成「教官券」，否則申請檢查會對不上。

## 超寬
- `life.marriage.guest` 的 en「Guest」（2.5／上限 2）。

## zh-TW 原文疑點（未改）
- `life.work.story.mkt_tavern.great.3`、`ok.3`：「壇」應為「罈」。
- `life.story.grudge_after_quarrel.actor.0` 用「賬」，他處用「帳」。
- `life.cityq.hero.huang_zhong.3`：「吃我一記箭靶」疑為「一記利箭」。
- 部分台詞寫死「他」或假設男性（`life.story.jealous_after_gift.*`、`life.work.story.mkt_tavern.flop.2`、`life.work.mkt_smithy.flop.2`）。
- `life.throw.zone.tav`、`ui.chronicle.named.zhang_fei` 仍寫「酒館」，本批未改。

## 測試
- `tsc -p tsconfig.test.json`：0 錯；分片漂移、申請檢查、編碼檢查通過。
- `npm run test:unit`：20198 過、0 失敗、4 略過。
