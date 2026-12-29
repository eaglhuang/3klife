# 未滿 18 取圖：轉交單（r41 第二輪）

## 已接
- 咽喉：GeneralAvatarLoader 全部 borrow/load（含 chibi、bust、femaleStandIn、generalHeadArtPaths）與 GeneralArt.load（GeneralArtView、GeneralArtSlot）。未滿 18 只走少年路徑，沒有回 null（load 系列回剪影）。
- GeneralArtView：未滿 18 且沒有少年圖 → 掛 YouthStandIn（寫名字圓形，名字 resolveYouthName，不印 id）；換人／成年／clear／銷毀清掉；SeasonAdvanced 訂閱，只有未滿 18 才重刷，onDestroy 解除。
- LifeProtoScene 6722 + LifeActorHead.pickHeadWithParents(minor)：未滿 18 時自己與父母的成年路徑都當不存在。
- CeremonyScriptAssembler 280/287：上屆魁首／新人王若名冊上未滿 18，頭像改 qhead（hostAvatarPath）；成年或查不到不變。消費端對 speakerAvatar 的路徑格式未確認，請看一眼。

## 判斷不改（依據）
- LifeProtoScene:3589 成親頁：成親入口由 AdultGate／BREEDING_MIN_AGE 擋未成年，對象不會是未滿 18 → 不改。
- LifeStreetCivilianLayer:42 qheadTexturePath：只取 Q 頭，不是成年圖；未滿 18 也可用 → 不改。
- LifeVenueFigureArt:8 chibiPathOf：只取 Q 版全身，不是成年圖 → 不改。
- LifeLayerUi:64 actorHeadPaths 解構只取 qhead／chibi（跳過 avatars）→ 不改。

## 仍非本機可改（轉交）
- ui/coreux/AcademyMobileArt.ts（學府禁改）、ui/core/AcademyMentorHeadIds.ts（自動產生清單）、ui/world/anim/WorldMapQFaces.ts（ui/world 禁改）。
- LobbyScene 3781、8522、8557、8866、13437：走咽喉，未滿 18 無少年圖時 null → 只剩剪影，未接 YouthStandIn（禁改檔）。
- 其他用 borrowInto 且只拿 borrow 回傳值的共用 helper（ui/core/AvatarBorrows.ts borrowInto）：沒有 id，無法掛名字，仍只剪影。完整呼叫端清單見 /tmp/claude-0/s/897071581321/scratchpad/audit/out/r41-callers.txt。
