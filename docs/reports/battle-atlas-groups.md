# 戰場靜態圖集分組建議（關閉引擎動態合圖之後）

## 依 12/27 使用者規則更正後的清單（以本節為準，下面是原分析）
規則：武將頭像**不做圖集**（一張一張載、離開就放掉）；圖集只給每次都一起出現的小圖；繪製次數上限 200，沒超過就不必做。

**現在該做的：0 組。** 先在實機量戰場最高繪製次數，**超過 200 才**照下列順序做：
| 順位 | 組 | 每次都一起出現？ | 推估省 | 圖集 |
|---|---|---|---|---|
| 1 | 按鈕底板（ui/premium 三態＋pill 10 張） | 是（戰場按鈕常駐） | 0～2 次（字拉到上層才有感） | 512×512 |
| — | 傷害字 jia＋pu | 兩張一起載，但只在飄字時畫 | 0～5 次 | 512×256 |

傷害字只有在飄字是繪製高峰主因時才做。**不做**：虎符手牌（每局只出 4 張，不是每次同一批）、行動鈕雜項（多半看不到）、頭像、徽章與 porcelain（本來就是圖集）。
超過 200 時更該先處理的是**文字**（推估多 50～80 次，圖集補不了）。

另：「頭像離開就放掉」目前沒做到——ui/core/GeneralAvatarLoader.ts:92 的 loadSpriteFrame 沒有對應歸還（只有 borrowGeneralPortrait :198-203 有 release）。讀碼。

基準：cloud/stack-1228-a 6c06a3ff3，只讀碼。沒有實機或編輯器量測，draw call 與引擎行為一律是推估或推定。

## 結論
1. **最大的洞不是小圖，是文字。** `Label.CacheMode.BITMAP` 靠動態合圖才能併批（推定，把握高）。關掉後，兵力數字（UnitRenderer.ts:3340）、名牌（:3557、:3581）、面板字（BattleLabelBatcher.ts:69）都變成一字一批，推估多 50～80 次，靜態圖集補不回來。
   建議關合圖的同時，把單位數字改成 BMFont（和徽章圖集同層）或 `CacheMode.CHAR`。
   注意：CHAR 模式不吃粗體、全場共用一張 1024² 字圖，滿了會缺字（見 dynamic-atlas-growth.md）。
2. **建議先做兩組**：A 傷害字（jia、pu）、B 按鈕底板（ui/premium）。圖集共 1.5 MB，推估只省 0～7 次。
3. 虎符手牌打包效益小（約省 4 次），又要改碼；34 張卡圖全打包要 8 MB，不建議。
4. 徽章圖集、porcelain 圖集本身已是手工圖集，**不要再放進 .pac**（切格座標會錯）。
5. Spine 頁圖在本工作樹完全沒有（私有美術、.gitignore），藍紅同名檔**無法比對**。

## 一、戰場同時出現的圖（手機直拿、橫拿用同一套，只差版面）
路徑省略 assets/resources/。「實例」是一般局面的估計。α＝實際有透明像素。
| 檔名 | 尺寸／α | 實例 | 載入者 | meta | 已在圖集 |
|---|---|---|---|---|---|
| sprites/battle/battle_badge_atlas | 400×240 有 | 每單位 3（圓章、剪影、血條）＋卡 4×2 | TroopTypeBadge.ts:92 | 非九宮、packable=false | 本身是圖集 |
| ui/premium/btn_main_n,p,d | 112×120 有 | 鈕合計約 6～8，同時一態 | PremiumKit.ts:83 → UISkinResolver.ts:201 | 九宮左右 48、packable | 否 |
| ui/premium/btn_sub_n,p,d | 112×120 有 | 同上 | 同上 | 九宮左右 48、packable | 否 |
| ui/premium/sq_main_n,p,d | 96×96 有 | 同上 | 同上 | 九宮 34、packable | 否 |
| ui/premium/pill_walnut | 300×88 有 | 0～2 | 同上 | 九宮左右 44、packable | 否 |
| ui/premium/rim_main | 112×120 有 | 掃光遮罩 | PremiumSheen.ts:54 | 九宮、packable | 否（**不可打包**） |
| ui/porcelain/panel_atlas | 512×256 有 | 底板 2～8 | BattlePhoneHud.ts:548、807；BattleButtonStyle.ts:354 | packable=false | 本身是圖集 |
| ui/porcelain/porcelain_atlas | 1024×512 有 | 危險鈕 0～1 | PremiumKit.ts:83 | packable=false | 本身是圖集 |
| ui/tiger-tally/theme/tally_frame_placeholder | 287×142 有 | 4（另加光暈） | TigerTallyComposite.ts:1074 | **texture 型**、repeat | 否 |
| ui/tiger-tally/theme/brushed-128 | 128×128 無 | 4（TILED） | 同檔 :1089 | texture 型、repeat | 否 |
| ui/tiger-tally/card-art/talisman/01～34 | 287×142 有 | 4 | 同檔 :1177 | texture 型 | 否 |
| ui/tiger-tally/card-art/troops（退路圖） | 287×142 無 | 0～4 | 同檔 :77 | 非九宮、packable | 否 |
| sprites/generals/avatars/*（237 張） | 256×256 有 | HUD 2、支援列 ≤3、奧義鈕 1 | BattleHUD.ts:407；BattleSupportRowComposite.ts:466、591 | 非九宮、packable | 否（2 張只有 meta） |
| dmgFont/bmfont/jia_0、pu_0 | 500×500 有（內容 482×99） | 飄字 0～10 | BattleSceneLoader.ts:134-135 | 非九宮、packable、trim | 否 |
| sprites/battle/action_*（8 張） | 72²／116² 有 | 行動鈕各 1；多半被 BattleButtonStyle 蓋掉（推定） | skins/action-command-default.json | 非九宮、packable | 否 |

- 不進圖集：背景（textures/bg_*）、vfx_core 貼圖（全是 texture 型，多給 shader 取樣；現有 auto-atlas.pac 收不到，推定）、結算／奧義演出大圖。
- 偶發才出現：mission_icon_sheet（戰況面板銀幣）、generic_chibi（缺 Spine 時）、portrait_*_placeholder、shadow_01（彈窗）。
- **缺圖（只有 meta）**：tally_frame_{white,green,blue,purple,gold,red,rainbow}、tally_seal_* 7 張（外框全退回佔位框）。
- **整個不存在**：sprites/battle/decal/*（TileVisualBinding.ts:25-28）。
- topbar_bg、bar_hp_* 屬舊版 battle-hud-main 皮膚；現行 battle-hud-screen 只引用頭像與漸層色塊（推定不出現）。

## 二、分組（2px 間距，pack_est.py 以簡單排列裝箱估算）
| 組 | 內容 | 圖集 | 使用率 | 原本各自 | 建議 |
|---|---|---|---|---|---|
| A 飄字層 | jia_0、pu_0（trim 後） | 512×256＝0.5 MB | 73% | 約 1.9 MB（兩張 500²，整張上傳） | **做** |
| B 按鈕底板 | btn_main／sub／sq_main 各 3 態＋pill（10 張） | 512×512＝1 MB | 51% | 0.51 MB | **做** |
| C 手牌 | 佔位框＋當局 4 張卡圖 | 512×1024＝2 MB | 39% | 0.78 MB | 靜態 .pac 無法「只放當局 4 張」 |
| C' 手牌全收 | 佔位框＋34 卡圖＋troops | 1024×2048＝8 MB | 70% | 只載到的約 0.8 MB | 不建議 |
| D 行動鈕雜項 | action_*、血條、稀有度章、佔位頭像（16 張） | 512×512＝1 MB | 45% | 0.45 MB | 低優先，先確認看得到 |

- ui/premium 整夾 21 張 sprite-frame 一起打會變 512×1024（2 MB，45%）；只打 10 張要另開子資料夾並改 premium-kit-default.json 路徑。
- 頭像不打包：237 張依武將動態載入，整包約 4 頁 2048²（64 MB），且 AvatarFrame.ts:104 有 Mask，本來就斷批。
- brushed 是 TILED＋repeat，留單張。

## 三、resources.load 的圖打進 .pac（Cocos 3.8，以下都是推定，需建置驗證）
- .pac 只收**同資料夾與子資料夾**的 SpriteFrame；texture 型的圖（手牌框、卡圖）要先改 meta 成 sprite-frame。
- 載 `…/spriteFrame` 會拿到指向圖集的 SpriteFrame，可用。載 `/texture` 或 ImageAsset 拿到的是原圖（或因「移除圖集內原圖」選項而失敗）；保留原圖則包體與記憶體重複。
- `preferTextureFallback: true` 會**先載 Texture2D**（ResourceManager.ts:286），手牌框／卡圖打了圖集也用不到（TallyCardPainter.ts:78、203；TigerTallyComposite.ts:1181）。
- 在 resources 下的 .pac，建置後任一張被載入就整頁進記憶體；`filterUnused` 要關，避免動態載入的圖被濾掉。
- `allowRotation` 要關：TallyCardPainter 的 cropTo 依 `art.rect` 裁切，沒處理旋轉。
- 會壞的地方：
  - 徽章圖集：TroopTypeBadge.ts 以 `base.texture`＋絕對座標切格，打包後全錯（要加 `base.rect` 偏移）。
  - porcelain：PremiumKit.ts:110 同樣用絕對座標。
  - rim_main：當 shader 遮罩取 UV，打包後錯位，要移出該資料夾。

## 四、繪製次數（推估）
假設：單位 24 隊、手牌 4 張、按鈕 8 顆、飄字 8 個（jia／pu 混雜）、面板可見字約 30 個。相鄰且同貼圖、同材質才併批；中間夾 Label、Graphics、Mask、Spine 就斷。
| 項目 | 算法 | 關合圖後、靜態圖集省下 |
|---|---|---|
| A 飄字 | 字型切換約 4～6 次 → 1 批 | 0～5 |
| B 按鈕底板 | 每顆鈕是「底板→字→圖示」，相鄰兩底板很少 | 0～2（要把鈕上的字拉到上層才有感） |
| C 手牌 | 每張 框→卡圖 由 2 批變 1；brushed、徽章仍切開 | 0～4 |
| 單位徽章 | 已同在徽章圖集（BadgeBatchLayers 分層） | 0（不受關合圖影響） |
| 文字（反向） | 每個 BITMAP Label 一批：單位 24＋面板約 30 | **多 50～80**（改 BMFont／CHAR 後可收回大半） |

A＋B 合計省 0～7 次；加 C 約 0～11 次。

## 五、記憶體（推估，RGBA8888）
| 狀態 | 合圖用量 |
|---|---|
| 原本動態合圖 | 最多 5×16＝80 MB（實際頁數未量） |
| A＋B | 1.5 MB；原單張合計約 2.4 MB，原圖移除時淨省約 0.9 MB |
| A＋B＋D | 2.5 MB |
| 再加 C' | 10.5 MB |
關掉動態合圖後，原圖各自的貼圖照常存在；省下的是合圖頁那份複本。每個 BITMAP／NONE Label 仍有自己的小貼圖。

## 六、小兵與騎兵 Spine 頁圖（另列；資料來自任務卡與程式註解，非實檔）
| 類別 | 頁數／尺寸 | 依據 |
|---|---|---|
| 小兵 9 種×藍紅（spear、bow、shield、infantry、engineer、medic、navy、elite_infantry、elite_shield） | 各 1 頁 512²，共 18 頁 18 MB | PROG-2-10566、UnitPresentationConfig.ts 的 SOLDIER_ART |
| 同上併成共用圖集 spine-shared/soldiers_sheet | 1 頁 2048×1396 約 10.9 MB | PROG-2-10566；SpineSharedAtlas.ts:12（騎兵除外） |
| 騎兵掛馬（藍、紅各一），舊版 | 16 頁 512²＝16 MB | PROG-2-10157、SpineAtlasMerge.ts:4 |
| 騎兵掛馬，重打包後 | `<atlas名>_pack_1/2`，2 頁 1024²＝8 MB | PROG-2-10157（需推回 spine-trial，否則同步會蓋回舊版） |
| 藍騎兵舊版另共用 | soldier_cavalry_blue_1/2、mount_horse_sheet_1/2，尺寸未知 | PROG-2-10157 |

- **圖檔缺**：assets/resources/spine/ 整個沒有（只剩 spine.meta，連頁圖 meta 也沒有），spine-shared/ 同樣沒有。
- **藍紅 mount_horse_bay_1～4 是否相同：未知。** 沒有可列的共用清單，可省 MB 不估成事實。若四張都是 512² 且相同，上限約 4 MB。
- 若本機是重打包版，騎手與馬混在同一頁，藍紅整頁幾乎不可能相同；要省得把馬的部件獨立成一頁再重打包（推定）。
- 就算位元組相同，Cocos 兩個資料夾是兩個資產、仍載兩份；要讓兩份 .atlas 指向同一張圖才省得到。
- 有美術的機器上跑：`python3 -I spine_dup.py <…/assets/resources/spine>`（列頁數、尺寸、sha256 相同組與可省 MB）。

腳本（同資料夾）：pnginfo.py（尺寸／透明／meta）、pack_est.py（裝箱估算）、spine_dup.py。
