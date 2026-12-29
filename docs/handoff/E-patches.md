# E 線補丁清單（自動比對，2026-12-29，對象 cloud/v66-r42＝559b4b5f87b259311893d02d81a6126ee9d3a983）

欄位讀法：
- 狀態「已併」＝能在 r42 反向套用；「可直接套」＝能正向套用；「正反都套不上」**不代表沒併**（多半是隊長併入時解過衝突或之後又改過），要看內容才能定。
- 底＝補丁改動前的檔案內容全部吻合的最新分支（完整 SHA）；是比對推得，不是當時的紀錄。「無相符分支」＝多半是疊在前一份補丁上的增量版，或底不在現有分支。「只新增檔」＝不挑底。
- 除系列檔（名稱帶 b/c、fix2…、p2…、stage2）要照順序疊以外，其餘是單一功能一份。dc-84 是完整版，取代 dc-79／80／82。

| 補丁 | 狀態 | 底 |
|---|---|---|
| academy-debate-blue-1228 | 對 r42 正反都套不上 | 56c07a5ffc3dee76b76ea110b21f7e353ed4a856 test/stack-1226-e |
| academy-landscape-blue-1228 | 對 r42 正反都套不上 | 無相符分支 |
| academy-token-note-and-cleanup-1228 | 對 r42 正反都套不上 | 無相符分支 |
| ami-letter-bag-1228a | 對 r42 正反都套不上 | 56c07a5ffc3dee76b76ea110b21f7e353ed4a856 test/stack-1226-e |
| ami-letter-bag-1228b | 對 r42 正反都套不上 | 56c07a5ffc3dee76b76ea110b21f7e353ed4a856 test/stack-1226-e |
| ami-ten-letters-1228b | 對 r42 正反都套不上 | 無相符分支 |
| ami-ten-letters-flow-test-1228b | 已併 | 只新增檔 |
| back-refused-v66 | 已併 | ed1a692afe3a82f7e50a1bf00ad8407d2c57ed89 cloud/v65-no-wipe |
| battle-resume-fix-1228b | 對 r42 正反都套不上 | 無相符分支 |
| battle-resume-fix2-1228b | 對 r42 正反都套不上 | 無相符分支 |
| battle-resume-fix3-1228b | 對 r42 正反都套不上 | 無相符分支 |
| battle-resume-fix4-1228b | 對 r42 正反都套不上 | 無相符分支 |
| battle-resume-fix5-1228c | 對 r42 正反都套不上 | 無相符分支 |
| battle-resume-quick-1228b | 對 r42 正反都套不上 | 無相符分支 |
| battle-resume-switch-1228b | 對 r42 正反都套不上 | 無相符分支 |
| battle-resume-ui-1228a | 對 r42 正反都套不上 | 無相符分支 |
| ceremony-replay-1229a | 對 r42 正反都套不上 | 無相符分支 |
| claim-noshared-v65 | 對 r42 正反都套不上 | 無相符分支 |
| clock-rollback-1229a | 已併 | 無相符分支 |
| cover-timeout-1228a | 對 r42 正反都套不上 | 無相符分支 |
| cover-timeout-20s-1228a | 已併 | 無相符分支 |
| cover-timeout-save-retry-1228a | 對 r42 正反都套不上 | 無相符分支 |
| dc-01-silver-v65 | 對 r42 正反都套不上 | 無相符分支 |
| dc-02-hold-v65 | 對 r42 正反都套不上 | 無相符分支 |
| dc-02-prisoner-bundle-v65 | 對 r42 正反都套不上 | 無相符分支 |
| dc-03-prisoner-v65 | 對 r42 正反都套不上 | ed1a692afe3a82f7e50a1bf00ad8407d2c57ed89 cloud/v65-no-wipe |
| dc-04-epiphany-v65 | 已併 | ed1a692afe3a82f7e50a1bf00ad8407d2c57ed89 cloud/v65-no-wipe |
| dc-05-grocery-v65 | 對 r42 正反都套不上 | 無相符分支 |
| dc-06-joborder-v65 | 對 r42 正反都套不上 | 無相符分支 |
| dc-07-kaimeng-v65 | 對 r42 正反都套不上 | 無相符分支 |
| dc-08-extreme-v65 | 對 r42 正反都套不上 | 無相符分支 |
| dc-09-claim-v66 | 對 r42 正反都套不上 | 無相符分支 |
| dc-10-gacha-v66 | 對 r42 正反都套不上 | 無相符分支 |
| dc-11-encounter-v66 | 已併 | 無相符分支 |
| dc-12-market-v66 | 已併 | 無相符分支 |
| dc-13-origin-v66 | 已併 | ed1a692afe3a82f7e50a1bf00ad8407d2c57ed89 cloud/v65-no-wipe |
| dc-14-lord-v66 | 對 r42 正反都套不上 | 無相符分支 |
| dc-15-crashtests-v66 | 已併 | 只新增檔 |
| dc-16-ransom-v66 | 已併 | 無相符分支 |
| dc-17-shopgame-v66 | 已併 | 無相符分支 |
| dc-18-more-tests-v66 | 已併 | 只新增檔 |
| dc-19-dupcard-v65 | 對 r42 正反都套不上 | 無相符分支 |
| dc-19-dupcard-v66 | 對 r42 正反都套不上 | 無相符分支 |
| dc-20-pending-choice | 已併 | ed1a692afe3a82f7e50a1bf00ad8407d2c57ed89 cloud/v65-no-wipe |
| dc-21-life-street-day | 對 r42 正反都套不上 | 無相符分支 |
| dc-22-limited-pity-on | 已併 | 無相符分支 |
| dc-23-season-friendship-calc | 對 r42 正反都套不上 | 只新增檔 |
| dc-24-outing-two-tabs | 對 r42 正反都套不上 | 無相符分支 |
| dc-25-monthly-card-clock | 已併 | 無相符分支 |
| dc-26-season-friendship-wired | 對 r42 正反都套不上 | 無相符分支 |
| dc-27-season-ledger-adapter | 對 r42 正反都套不上 | 無相符分支 |
| dc-28-tea-brewing | 對 r42 正反都套不上 | 只新增檔 |
| dc-29-season-cap-bypass | 已併 | 無相符分支 |
| dc-30-life-figure-story | 對 r42 正反都套不上 | 只新增檔 |
| dc-31-tea-panel-entry | 對 r42 正反都套不上 | 無相符分支 |
| dc-32-figure-story-r6 | 對 r42 正反都套不上 | 無相符分支 |
| dc-32-figure-story-r7 | 對 r42 正反都套不上 | 無相符分支 |
| dc-33-back-top-right | 已併 | ed1a692afe3a82f7e50a1bf00ad8407d2c57ed89 cloud/v65-no-wipe |
| dc-34-sortie-name-pick | 對 r42 正反都套不上 | ed1a692afe3a82f7e50a1bf00ad8407d2c57ed89 cloud/v65-no-wipe |
| dc-35-mentor-reaction | 對 r42 正反都套不上 | 無相符分支 |
| dc-36-preview-only | 已併 | 無相符分支 |
| dc-37-granary-board | 對 r42 正反都套不上 | 無相符分支 |
| dc-38-morale-warning | 對 r42 正反都套不上 | ed1a692afe3a82f7e50a1bf00ad8407d2c57ed89 cloud/v65-no-wipe |
| dc-39-feature-intro | 對 r42 正反都套不上 | 無相符分支 |
| dc-40-ally-call | 對 r42 正反都套不上 | ed1a692afe3a82f7e50a1bf00ad8407d2c57ed89 cloud/v65-no-wipe |
| dc-41-ally-call-go | 已併 | 無相符分支 |
| dc-42-visit-digest | 對 r42 正反都套不上 | ed1a692afe3a82f7e50a1bf00ad8407d2c57ed89 cloud/v65-no-wipe |
| dc-43-idle-hints | 對 r42 正反都套不上 | 無相符分支 |
| dc-44-keepsake-shelf | 對 r42 正反都套不上 | 無相符分支 |
| dc-45-year-wrap | 對 r42 正反都套不上 | 無相符分支 |
| dc-46-sandtable | 對 r42 正反都套不上 | 無相符分支 |
| dc-46b-sandtable-entry | 已併 | 無相符分支 |
| dc-46c-sandtable-fame | 對 r42 正反都套不上 | 無相符分支 |
| dc-47-academy-age-seed | 可直接套 | 只新增檔 |
| dc-48-gift-hint | 已併 | 無相符分支 |
| dc-49-matchmaker-dialog | 對 r42 正反都套不上 | 無相符分支 |
| dc-51-treasure-codex | 對 r42 正反都套不上 | ed1a692afe3a82f7e50a1bf00ad8407d2c57ed89 cloud/v65-no-wipe |
| dc-55-codex-tabs | 對 r42 正反都套不上 | 無相符分支 |
| dc-61-command-rating | 對 r42 正反都套不上 | 無相符分支 |
| dc-62-command-bonus-hook | 對 r42 正反都套不上 | c04cd9af5b48840e3ce533cb0cb396825bf9d861 cloud/v66-r19 |
| dc-63-rating-shares-battle-input | 對 r42 正反都套不上 | 無相符分支 |
| dc-64-sweep-fixes | 已併 | 801f1e7a658e87980329facb72b28378eb1c1b57 cloud/v66-r23 |
| dc-65-fast-forward-mail | 已併 | fec4bc3208cb2cd938f03c629a8393108f1fb7c1 cloud/v66-r25 |
| dc-66-result-details | 已併 | 801f1e7a658e87980329facb72b28378eb1c1b57 cloud/v66-r23 |
| dc-67-pow-four | 對 r42 正反都套不上 | 7d9f886d33b96dce484ad82c51b9cee2f7d5803e cloud/v66-r24 |
| dc-68-rank-titles | 對 r42 正反都套不上 | 只新增檔 |
| dc-70-city-upgrade-draft | 對 r42 正反都套不上 | fec4bc3208cb2cd938f03c629a8393108f1fb7c1 cloud/v66-r25 |
| dc-71-opening-story | 對 r42 正反都套不上 | e360dd229bd65678ad54af794065f1218cdb7745 cloud/v66-r30 |
| dc-72-opening-lines | 對 r42 正反都套不上 | 無相符分支 |
| dc-73-opening-go | 對 r42 正反都套不上 | 無相符分支 |
| dc-74-opening-upgrade | 對 r42 正反都套不上 | 無相符分支 |
| dc-75-opening-bonus | 對 r42 正反都套不上 | 無相符分支 |
| dc-76-spring-turban | 對 r42 正反都套不上 | 無相符分支 |
| dc-77-live-tutor | 對 r42 正反都套不上 | 無相符分支 |
| dc-78-pow-rulings | 對 r42 正反都套不上 | a3dc1db14b51b985ec7dd13d08487267f133ee88 cloud/v66-r34 |
| dc-79-cloud-sim | 可直接套 | 只新增檔 |
| dc-80-cloud-sim | 可直接套 | 只新增檔 |
| dc-81-seedling-mentor | 已併 | e2b6ae75ec9cc95dc8a388f527179d3d054bd7aa cloud/v66-r37 |
| dc-82-cloud-sim | 可直接套 | 只新增檔 |
| dc-84-accept | 可直接套 | 只新增檔 |
| district-mood-1228b | 對 r42 正反都套不上 | 無相符分支 |
| district-mood-weather-1228b | 對 r42 正反都套不上 | 無相符分支 |
| district-mood-wire-1228b | 對 r42 正反都套不上 | 無相符分支 |
| district-p1-core-1228a | 對 r42 正反都套不上 | 只新增檔 |
| district-p2-data-1228a | 對 r42 正反都套不上 | 只新增檔 |
| district-p2b-layout-1228a | 對 r42 正反都套不上 | 無相符分支 |
| district-p3-shared-view-1228a | 對 r42 正反都套不上 | 無相符分支 |
| district-p4-resources-1228a | 對 r42 正反都套不上 | 無相符分支 |
| district-p5-road-rules-1228a | 對 r42 正反都套不上 | 無相符分支 |
| district-p6-four-zones-1228a | 對 r42 正反都套不上 | 無相符分支 |
| dojo-owner-avatar-1227b | 對 r42 正反都套不上 | 56c07a5ffc3dee76b76ea110b21f7e353ed4a856 test/stack-1226-e |
| double-charge-v65 | 對 r42 正反都套不上 | 無相符分支 |
| dup-card-repro-v65 | 對 r42 正反都套不上 | 只新增檔 |
| equip-slot-blue-1227b | 對 r42 正反都套不上 | 無相符分支 |
| equip-slot-look-1227b | 對 r42 正反都套不上 | 無相符分支 |
| first-year-pancake-1228b | 對 r42 正反都套不上 | 無相符分支 |
| first-year-spring-steps-1228b | 對 r42 正反都套不上 | 無相符分支 |
| fu-merge-v66 | 對 r42 正反都套不上 | 無相符分支 |
| full-bleed-pages-1228b | 對 r42 正反都套不上 | 無相符分支 |
| full-bleed-sample-1228b | 對 r42 正反都套不上 | 無相符分支 |
| gacha-free-pull-v65 | 對 r42 正反都套不上 | 無相符分支 |
| gacha-pool-tests-v66 | 可直接套 | 只新增檔 |
| hall-map-fx-layer | 對 r42 正反都套不上 | 56c07a5ffc3dee76b76ea110b21f7e353ed4a856 test/stack-1226-e |
| hardcoded-zh-1228b | 對 r42 正反都套不上 | 無相符分支 |
| hide-mailbox-opening-1227a | 對 r42 正反都套不上 | 無相符分支 |
| lang-and-caravan-1228a | 對 r42 正反都套不上 | 無相符分支 |
| life-shop-reopen-test | 可直接套 | 只新增檔 |
| lineage-compare-1228a | 對 r42 正反都套不上 | 無相符分支 |
| loading-page-layout-1227a | 對 r42 正反都套不上 | 56c07a5ffc3dee76b76ea110b21f7e353ed4a856 test/stack-1226-e |
| loading-page-locale-1227a | 對 r42 正反都套不上 | 無相符分支 |
| loading-page-on-hero-art-1227a | 對 r42 正反都套不上 | 無相符分支 |
| lobby-entry-popups | 對 r42 正反都套不上 | 無相符分支 |
| lobby-icon-snow-1228a | 對 r42 正反都套不上 | 無相符分支 |
| lobby-landscape-overlap-1227b | 對 r42 正反都套不上 | 無相符分支 |
| lobby-thumb-1228a | 已併 | 無相符分支 |
| mailbox-porcelain-1228a | 已併 | 無相符分支 |
| mailbox-view-manual | 對 r42 正反都套不上 | 56c07a5ffc3dee76b76ea110b21f7e353ed4a856 test/stack-1226-e |
| opening-letter-readable-1227b | 對 r42 正反都套不上 | 無相符分支 |
| opening-retry-1228b | 已併 | 無相符分支 |
| outing-roster-1228b | 對 r42 正反都套不上 | 無相符分支 |
| pair-dialogue-load | 對 r42 正反都套不上 | 無相符分支 |
| pair-dialogue-names | 已併 | 56c07a5ffc3dee76b76ea110b21f7e353ed4a856 test/stack-1226-e |
| phone-interrupt-v66 | 對 r42 正反都套不上 | 無相符分支 |
| r16-dc-48-49-51 | 對 r42 正反都套不上 | 無相符分支 |
| r16-dc-54-dead-buttons | 已併 | 無相符分支 |
| r16-dc-55-codex-tabs | 已併 | 無相符分支 |
| r16-dc-56-map-buttons | 已併 | 無相符分支 |
| r16-dc-57-battle-buttons | 對 r42 正反都套不上 | 1330590caa7423878d407f5cc23d517377bd955d cloud/v66-r18 |
| r16-dc-58-street-buttons | 已併 | 1330590caa7423878d407f5cc23d517377bd955d cloud/v66-r18 |
| r16-dc-60-academy-buttons | 已併 | 無相符分支 |
| r17-dc-59-dojo-buttons | 已併 | 54cee8098abf735babab507c221581da2f85cd8c cloud/v66-r17 |
| reading-page-1227b | 對 r42 正反都套不上 | 56c07a5ffc3dee76b76ea110b21f7e353ed4a856 test/stack-1226-e |
| rematch-owner-1229a | 對 r42 正反都套不上 | 無相符分支 |
| reschedule-3spots | 已併 | 無相符分支 |
| resonance-bonus-plus | 已併 | 56c07a5ffc3dee76b76ea110b21f7e353ed4a856 test/stack-1226-e |
| resonance-screen | 對 r42 正反都套不上 | 56c07a5ffc3dee76b76ea110b21f7e353ed4a856 test/stack-1226-e |
| resume-gaps-v65 | 對 r42 正反都套不上 | 無相符分支 |
| resume-on-v65 | 已併 | 無相符分支 |
| resume-stuck-v65 | 對 r42 正反都套不上 | 無相符分支 |
| save-failed-notice-v66 | 對 r42 正反都套不上 | 無相符分支 |
| save-volatile-guard-v66 | 對 r42 正反都套不上 | 無相符分支 |
| season-card-popup-1228b | 對 r42 正反都套不上 | 無相符分支 |
| season-index-1228a | 對 r42 正反都套不上 | 無相符分支 |
| season-interrupt-1229a | 對 r42 正反都套不上 | 無相符分支 |
| season-npc-once-1229a | 已併 | 無相符分支 |
| season-plate-tap-1228b | 對 r42 正反都套不上 | 無相符分支 |
| season-turn-save-1229a | 對 r42 正反都套不上 | 無相符分支 |
| season-wrap-layout | 對 r42 正反都套不上 | 無相符分支 |
| season-wrap-mail-1227b | 對 r42 正反都套不上 | 無相符分支 |
| season-wrap-stage1 | 對 r42 正反都套不上 | 只新增檔 |
| season-wrap-stage2 | 對 r42 正反都套不上 | 無相符分支 |
| sortie-weather-label-1228b | 對 r42 正反都套不上 | 無相符分支 |
| street-panels-rotate-1228a | 對 r42 正反都套不上 | 無相符分支 |
| tally-equip | 對 r42 正反都套不上 | 無相符分支 |
| tap-text-size-1228a | 對 r42 正反都套不上 | 無相符分支 |
| teen-trio-art-1228a | 對 r42 正反都套不上 | 無相符分支 |
| title-and-hint-1227c | 對 r42 正反都套不上 | 無相符分支 |
| today-three-card-v2 | 對 r42 正反都套不上 | 無相符分支 |
| today-three-layer | 對 r42 正反都套不上 | 7e5b1fe1d3fcb8673cdfe0fb981f6a64114647ef test/stack-1226-d |
| today-three-uibutton | 對 r42 正反都套不上 | 無相符分支 |
| turn-safety-reschedule | 對 r42 正反都套不上 | 7e5b1fe1d3fcb8673cdfe0fb981f6a64114647ef test/stack-1226-d |
| two-tabs-resume-v66 | 對 r42 正反都套不上 | 無相符分支 |
| weather-day-refresh-1228b | 對 r42 正反都套不上 | 無相符分支 |
| weather-readability-fix-1228b | 對 r42 正反都套不上 | 無相符分支 |
