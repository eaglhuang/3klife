# 學府教官卡十連載圖對照表

十連結果畫面的教官卡改用武將既有頭像。資料來源：`assets/resources/data/instructor-card-art-map.json`（程式讀這份）。
同一武將的其他姿勢、舊版或換衣版，只要臉與身材一樣，就算同一人（使用者裁定）。
沒有對應武將的 sage 類卡保留剪影。美術庫 `artwork/general-art-library` 只讀，本表沒有改動它。

| 教官卡 id | 名稱 | 武將 id | 使用的版本檔（引擎內） | 來源 | 備註 |
| --- | --- | --- | --- | --- | --- |
| SUP_SIMA_HUI | 司馬徽 | — | — | — | 保留剪影 |
| SUP_PANG_DEGONG | 龐德公 | — | — | — | 保留剪影 |
| SUP_ZHENG_XUAN | 鄭玄 | — | — | — | 保留剪影 |
| SUP_LU_ZHI | 盧植 | — | — | — | 保留剪影 |
| SUP_MA_RONG | 馬融 | — | — | — | 保留剪影 |
| SUP_HUA_TUO | 華佗 | hua-tuo | hua_tuo_avatar.png | 引擎既有頭像（＝美術庫 activeVersion 0002） | 可配圖 |
| SUP_ZUO_CI | 左慈 | zuo-ci | zuo_ci_avatar.png | 引擎既有頭像（＝美術庫 activeVersion 0002） | 可配圖 |
| SUP_GUAN_LU | 管輅 | — | — | — | 保留剪影 |
| SUP_SUN_WU | 孫武 | — | — | — | 保留剪影 |
| SUP_SUN_BIN | 孫臏 | — | — | — | 保留剪影 |
| SUP_WU_QI | 吳起 | — | — | — | 保留剪影 |
| SUP_GUAN_YU | 關羽·夜讀 | guan-yu | guan_yu_avatar.png | 引擎既有頭像（＝美術庫 0002 舊版；activeVersion 為 0003） | 可配圖 |
| SUP_ZHUGE_LIANG | 諸葛亮·草廬 | zhuge-liang | zhuge_liang_avatar.png | 引擎既有頭像（＝美術庫 0003 舊版；activeVersion 為 0005） | 可配圖 |
| SUP_XU_SHU | 徐庶·單福 | xu-shu | xu_shu_avatar.png | 引擎既有頭像（＝美術庫 activeVersion 0002） | 可配圖 |
| SUP_ZHOU_YU | 周瑜·曲有誤 | zhou-yu | zhou_yu_avatar.png | 引擎既有頭像（＝美術庫 activeVersion 0002） | 可配圖 |
| SUP_LV_MENG | 呂蒙·三日不見 | lu-meng | lu_meng_avatar.png | 引擎既有頭像（＝美術庫 activeVersion 0002） | 可配圖 |
| SUP_SIMA_YI | 司馬懿·病假中 | sima-yi | sima_yi_avatar.png | 引擎既有頭像（＝美術庫 activeVersion 0002） | 可配圖 |
| SUP_ZHANG_FEI | 張飛·畫室 | zhang-fei | zhang_fei_avatar.png | 引擎既有頭像（＝美術庫 0002 舊版；activeVersion 為 0003） | 可配圖 |
| SUP_ZHAO_YUN | 趙雲·全勤獎 | zhao-yun | zhao_yun_avatar.png | 引擎既有頭像（＝美術庫 0002 舊版；activeVersion 為 0003） | 可配圖 |
| SUP_CAI_WENJI | 蔡文姬 | cai-yan | cai_yan_avatar.png | 引擎既有頭像；美術庫各版本檔皆與之不同 | 可配圖 |
| SUP_HUANG_YUEYING | 黃月英 | huang-yue-ying | huang_yue_ying_avatar.png | 引擎既有頭像（＝美術庫 0002 舊版；activeVersion 為 0008） | 可配圖 |
| SUP_DIAO_CHAN | 貂蟬·連環計 | diao-chan | diao_chan_avatar.png | 引擎既有頭像（＝美術庫 0002 舊版；activeVersion 為 0005） | 可配圖 |
| SUP_SUN_SHANGXIANG | 孫尚香·娘家班 | sun-shang-xiang | sun_shang_xiang_avatar.png | 引擎既有頭像；美術庫各版本檔皆與之不同 | 可配圖 |
| SUP_ZHEN_MI | 甄宓·洛神 | zhen-ji | zhen_ji_avatar.png | 引擎既有頭像（＝美術庫 0002 舊版；activeVersion 為 0006） | 可配圖 |
| SUP_ZHURONG | 祝融夫人·烤肉攤 | zhu-rong-furen | zhu_rong_furen_avatar.png | 引擎既有頭像（＝美術庫 activeVersion 0001） | 可配圖 |

## 說明

- 「來源」比對的是引擎頭像檔與美術庫各版本檔的內容（hash）。標示「＝美術庫 activeVersion」者最新；標示「舊版」者，美術庫現行版較新，引擎檔尚未同步。
- 引擎頭像是遊戲各處既有使用的檔案，本次沿用，未複製美術庫檔案。若要改用美術庫 activeVersion，需複製對應版本檔進引擎，屬另案。
- 程式端：`assets/scripts/core/systems/InstructorCardArt.ts`（解析）、`GeneralAvatarLoader.ts` 的 `resolveGachaArtId`、`GachaFlowCoordinator.ts` 的十連卡面與主立繪載圖。
- 測試：`tests/InstructorCardArt.test.ts`。
