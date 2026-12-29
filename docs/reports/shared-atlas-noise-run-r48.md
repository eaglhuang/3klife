# 小兵共用圖集 改前／改後 比較
種子 20261228（mulberry32）；小兵數應為 40（僅供參考，不作判死）；Chromium：/opt/pw-browsers/chromium
時點為固定秒數（載入後等 90 秒→open（open 前小兵為 0 時最多再等 60 秒）；點戰法後等 2.5 秒→ult_start，再等 12 秒→ult_after；點代打後等 1 秒點確認（無確認框），再等 120 秒→result；點再來一場後等 60 秒→again）。
截圖未凍結，像素差異含時序雜訊。
未知貼圖：只記錄，數字照出；僅當未知貼圖佔現存貼圖超過 5% 才標不可信（該格寫明比例）。
未知貼圖格式與來源（依次數排序，見 result.json 的 unknown）：
- before texStorage2D target=0xde1 ifmt=0x822e fmt=null type=null 16x16 el=- 來源：storage ×1
- after texStorage2D target=0xde1 ifmt=0x822e fmt=null type=null 16x16 el=- 來源：storage ×1

| 視窗 | 時點 | 繪製中位/最高 改前 | 繪製中位/最高 改後 | 貼圖MB 改前 | 貼圖MB 改後 | 像素差異% | 狀態 |
|---|---|---|---|---|---|---|---|
| portrait | open | 209 / 209 | 209 / 209 | 47.88 | 47.88 | 2.2011% | 改前:未知貼圖 1 次，現存 1/469（0.21%）；改後:未知貼圖 1 次，現存 1/469（0.21%） |
| portrait | ult_start | 209 / 209 | 209 / 209 | 47.88 | 47.88 | 2.1196% | 改前:未知貼圖 1 次，現存 1/469（0.21%）；改後:未知貼圖 1 次，現存 1/469（0.21%） |
| portrait | ult_after | 209 / 209 | 209 / 209 | 47.88 | 47.88 | 2.1692% | 改前:未知貼圖 1 次，現存 1/469（0.21%）；改後:未知貼圖 1 次，現存 1/469（0.21%） |
| portrait | result | 435 / 435 | 436 / 436 | 68.129 | 68.129 | 8.9254% | 改前:未知貼圖 1 次，現存 1/775（0.13%）；改後:未知貼圖 1 次，現存 1/775（0.13%） |
| portrait | again | 196 / 196 | 196 / 196 | 67.601 | 67.601 | 32.5477% | 改前:未知貼圖 1 次，現存 1/625（0.16%）；改後:未知貼圖 1 次，現存 1/625（0.16%） |
| landscape | open | 191 / 191 | 191 / 191 | 43.511 | 43.511 | 6.0876% | 改前:未知貼圖 1 次，現存 1/467（0.21%）；改後:未知貼圖 1 次，現存 1/467（0.21%） |
| landscape | ult_start | FAIL | FAIL | FAIL | FAIL | FAIL: 兩邊未都成功，略過比對 | 改前:未設定點擊目標 ult（landscape 視窗；文件只給 390×844 直向座標）；改後:未設定點擊目標 ult（landscape 視窗；文件只給 390×844 直向座標） |
| landscape | ult_after | FAIL | FAIL | FAIL | FAIL | FAIL: 兩邊未都成功，略過比對 | 改前:未設定點擊目標 ult（landscape 視窗；文件只給 390×844 直向座標）；改後:未設定點擊目標 ult（landscape 視窗；文件只給 390×844 直向座標） |
| landscape | result | FAIL | FAIL | FAIL | FAIL | FAIL: 兩邊未都成功，略過比對 | 改前:未設定點擊目標 proxy（landscape 視窗；文件只給 390×844 直向座標）；改後:未設定點擊目標 proxy（landscape 視窗；文件只給 390×844 直向座標） |
| landscape | again | FAIL | FAIL | FAIL | FAIL | FAIL: 兩邊未都成功，略過比對 | 改前:未設定點擊目標 again（landscape 視窗；文件只給 390×844 直向座標）；改後:未設定點擊目標 again（landscape 視窗；文件只給 390×844 直向座標） |

## 斷批來源前十（每個視窗×時點）
- before portrait open：compressed×6200、HTMLCanvasElement×3286、program-switch×1736、storage:256x1×1178、storage:64x64×186、storage:6x88×62
- before portrait ult_start：compressed×6200、HTMLCanvasElement×3286、program-switch×1736、storage:256x1×1178、storage:64x64×186、storage:6x88×62
- before portrait ult_after：compressed×6200、HTMLCanvasElement×3286、program-switch×1736、storage:256x1×1178、storage:64x64×186、storage:6x88×62
- before portrait result：compressed×18361、HTMLCanvasElement×4148、program-switch×1647、storage:256x1×1159、storage:64x64×183、storage:12x6×122、storage:6x88×61、storage:862x1024×61、storage:30x290×61
- before portrait again：compressed×6208、HTMLCanvasElement×3328、program-switch×1344、storage:256x1×1152、storage:64x64×192、storage:6x88×64
- before landscape open：compressed×6300、program-switch×2079、HTMLCanvasElement×1890、storage:256x1×1197、storage:64x64×189、storage:6x88×63
- before landscape ult_start：FAIL 未設定點擊目標 ult（landscape 視窗；文件只給 390×844 直向座標）
- before landscape ult_after：FAIL 未設定點擊目標 ult（landscape 視窗；文件只給 390×844 直向座標）
- before landscape result：FAIL 未設定點擊目標 proxy（landscape 視窗；文件只給 390×844 直向座標）
- before landscape again：FAIL 未設定點擊目標 again（landscape 視窗；文件只給 390×844 直向座標）
- after portrait open：compressed×6400、HTMLCanvasElement×3392、program-switch×1792、storage:256x1×1216、storage:64x64×192、storage:6x88×64
- after portrait ult_start：compressed×6200、HTMLCanvasElement×3286、program-switch×1736、storage:256x1×1178、storage:64x64×186、storage:6x88×62
- after portrait ult_after：compressed×6100、HTMLCanvasElement×3233、program-switch×1708、storage:256x1×1159、storage:64x64×183、storage:6x88×61
- after portrait result：compressed×18361、HTMLCanvasElement×4148、program-switch×1647、storage:256x1×1159、storage:64x64×183、storage:12x6×122、storage:6x88×61、storage:862x1024×61、storage:30x290×61
- after portrait again：compressed×6111、HTMLCanvasElement×3276、program-switch×1323、storage:256x1×1134、storage:64x64×189、storage:6x88×63
- after landscape open：compressed×6100、program-switch×2013、HTMLCanvasElement×1830、storage:256x1×1159、storage:64x64×183、storage:6x88×61
- after landscape ult_start：FAIL 未設定點擊目標 ult（landscape 視窗；文件只給 390×844 直向座標）
- after landscape ult_after：FAIL 未設定點擊目標 ult（landscape 視窗；文件只給 390×844 直向座標）
- after landscape result：FAIL 未設定點擊目標 proxy（landscape 視窗；文件只給 390×844 直向座標）
- after landscape again：FAIL 未設定點擊目標 again（landscape 視窗；文件只給 390×844 直向座標）
