# 未滿 18 取圖：學府檔成年圖路徑轉交單

狀態：**未套用、未編譯。** 依據 r65 乾淨分支（cloud/v66-r65）與補丁 f2-0645-minor-art.patch。

## 先更正派工單的兩個前提

1. `core/systems/MinorArt.ts` 在 r65 不存在，只在補丁裡是新檔。它匯出：`isMinorArtAge`、`minorQKinds`、`minorArtPaths(id, kind, childPaths)`、`minorPathsIfMinor(age, id, kind, childPaths)`。
2. `isMinorGeneral`、`minorPathsOf`、`minorChildPaths`、`actualAgeOfId` 不在 MinorArt，而是補丁加在 `assets/scripts/ui/core/GeneralAvatarLoader.ts`。學府檔應從 `../core/GeneralAvatarLoader` 匯入。
3. `minorPathsOf` 的年齡來源是名冊的實際年齡（`actualAgeOfId`），不是呼叫端傳入的 `target.age`。

## A. AcademyMobileArt.ts 取成年圖的每一處

匯入來源：`../../core/systems/GeneralArtPaths`。檔內 `resolveGeneralPortraitResources`、`bustCandidates` 只有 import，**沒有任何呼叫**。檔頭註解第 8 行寫「bustCandidates → resolveGeneralPortraitResources」與實際程式不符。

| # | 檔:行 | 函式 | 原文 | 為何未滿 18 會拿到成年圖 | 改成什麼 |
|---|---|---|---|---|---|
| A1 | AcademyMobileArt.ts:148 | `studentHeroOf` | `return [\`${STUDENT_DIR}/student_${stage}_${g}_full\`, ...(own ? portraitCandidates(own) : []), studentShadowOf(target)];` | `own` 來自 `ownArtId`（只看 MODEST_SET）。武將在名單內時，`portraitCandidates(own)` 是成年立繪（`_config.portrait`）。未滿 18 也會走到這裡。 | 先算 `const minor = minorPathsOf(generalIdFromKey(id), 'full');`。若 `minor !== null`，回傳 `[學生圖, ...minor, shadow]`，不再放 `portraitCandidates(own)`。成年（minor 為 null）維持原樣。 |
| A2 | AcademyMobileArt.ts:162 | `studentHeadOf` | `return own ? avatarCandidates(own) : [];` | `avatarCandidates` 是成年頭像（`_config.avatar`）。 | 未滿 18：`if (own && isMinorGeneral(own)) return minorPathsOf(own, 'avatar') ?? [];`，之後才是原本的 `return own ? avatarCandidates(own) : [];`。未滿 18 回傳空陣列時不可退回成年頭像。 |
| A3 | AcademyMobileArt.ts:168 | `headOf` | `return [...qheadCandidates(general), ...avatarCandidates(general), avatarPlaceholderPath(gender)];` | `qheadCandidates` 是 Q 頭，可用。`avatarCandidates(general)` 是成年頭像，未滿 18 會拿到。`avatarPlaceholderPath` 是未知頭像，不算成年圖。 | 未滿 18：`const minor = isMinorGeneral(general);` 為真時，改為 `[...qheadCandidates(general), ...(minorPathsOf(general, 'avatar') ?? []), avatarPlaceholderPath(gender)]`，不放 `avatarCandidates(general)`。`minorPathsOf(…,'avatar')` 只回 Q 版，不含全身 chibi。成年維持原樣。 |
| A4 | AcademyMobileArt.ts:137 | `studentShadowOf` | `return portraitCandidates(SHADOW_BASE_ID[studentGenderOf(target?.gender)])[0];` | 剪影底圖固定是成年立繪（`zhuge-liang` 男 / `bu-lian-shi` 女），與該學員年齡無關。被壓暗後看不出是誰，但仍是成年圖路徑。 | **待總PM裁定。** 若裁定「一律不取成年圖」，需另找少年或 Q 版剪影底圖。本單不擅自改。 |

非成年圖（不用改）：
- `chibiOf`（AcademyMobileArt.ts:172）、`studentChibiOf`（:156）、`rivalChibiOf`（:201）：只取 `CHIBI_DIR`／學生 Q 版目錄，不取成年立繪。`studentChibiOf` 內的 `chibiOf(own)` 也是 Q 版。
- `studentChibiOf` 的學生目錄圖（`student_{stage}_{g}_chibi`）同樣不是成年圖。

## B. 其他學府四類檔的取圖位置（grep 結果）

只列出會決定「武將圖路徑」的呼叫點。全部經 AcademyMobileArt 的函式間接取圖，修 A1–A3 即一併修好。

| 檔:行 | 呼叫 | 說明 |
|---|---|---|
| AcademyMobileLayout.ts:21, 23, 455, 461 | `art.studentHeroOf`、`art.studentHeadOf` | 手機介面介面定義，走 MobileArt 物件。 |
| AcademyMobileLessonScene.ts:343 | `studentHeroOf(artId, student)` | 學員立繪後備。 |
| AcademyMobileLessonScene.ts:358 | `headOf(id)` | 陪練頭像後備，會經過 A3。 |
| AcademyMobileLessonScene.ts:341, 350 | `studentChibiOf`、`chibiOf` | Q 版，不用改。 |
| AcademyMobilePanels.ts:173 | `art.studentHeroOf(artId, target)` | 學員立繪。 |
| AcademyMobilePanels.ts:174 | `rivalChibiOf(...)` | 對手 Q 版，不用改。 |
| AcademyEnrollMobileLayout.ts:208 | `studentHeroOf(data.student.artId, target)` | 招募學員立繪，經過 A1。 |
| AcademyEnrollWideLayout.ts:90 | `studentHeroOf(data.student!.artId, target)` | 同上（寬版），經過 A1。 |
| AcademyFestivalLayout.ts:210, 212, 515 | `studentHeroOf`、`studentChibiOf`、`chibiOf` | 學員立繪經過 A1；Q 版不用改。 |
| AcademyRivalLayout.ts:99, 101 | `studentHeroOf`、`studentChibiOf`、`rivalChibiOf` | 學員立繪經過 A1。 |
| AcademyBurstScene.ts:346 | `studentChibiOf` | Q 版，不用改。 |
| AcademySessionPage.ts:77–78 | `studentHeadOf`、`mentorHeadOf: headOf` | 經過 A2、A3。 |
| AcademyWideSessionLayout.ts | 無 | grep 無取圖呼叫。 |
| AcademyLessonTimeline.ts:227, 285 | `lessonPortraitGrid` | 只排版，接收外部傳入的 actors，本身不取路徑。 |

其他 AcademyMobile*.ts（Fx、Palette、Skin、Types、EventChoices）：grep 無武將圖路徑。

## 待總PM裁定

1. A4 剪影底圖（成年立繪 `zhuge-liang`、`bu-lian-shi`）是否也算「一律不取成年圖」。
2. 未滿 18 的判定以名冊實際年齡為準（`actualAgeOfId`），`target.age` 不作為依據。

## 未套用、未編譯
本單只列出位置與改法，沒有改任何原始碼，也沒有跑編譯或測試。
