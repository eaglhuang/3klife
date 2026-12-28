結論（3694ad5ec2）：傅肜併傅彤未見遺失、重讀不重加、本季額度不會重置；但合併會**多扣**本季額度（2 項），另有 1 項無害殘渣。
重現：`./run.sh`（約 1.5 分，結束碼 1；自建 v64/r5 工作樹用完移除）。結果 result.txt；假資料以 y05 注入「兩人都有／只有傅肜」，經 v64 存過一次再用。
1.【中】季帳相加、好感取高：r5 本季傅彤 +12、傅肜 +8（各剩 8／12）→r7 好感 83（只含傅肜的 +8），季帳 20、剩 0。FuMergeMigration.ts:36 SUM_ROOTS 含 friendshipSeason、:84-86 merge()。僅 r5 檔會發生（r5 併人開關關著、有季帳；v64 無此欄）。
2.【中】行為次數逐欄取最大：傅彤本季 warm 對話 1/3、傅肜兩年前 3/3 → 合併成「本季 3/3」，本季可做 2 次變 0 次。FuMergeMigration.ts:86（season、count 各自取高）；判定在 FriendshipActionEngine.ts:115。v64、r5 檔都會。
3.【低】配對鍵 fu-shou|fu-tong 變成 fu-tong|fu-tong（自己配自己）留在 friendshipPairs；查 getPair 與生活圈讀法不會讀到它（推論，未開畫面）。
實測通過（v64→r7、r5→r7，各讀存三次）：名冊只剩一位傅彤；好感、榮譽、傳記、事蹟、大事、生活技、庫存、私財、戰魂碎片、戰法、裝備都在（同欄兩件武器時傅肜那件卸回倉庫不刪）；第 2、3 次讀存除 savedAt 外不變。
殘留：player.save（commandOutbox 除外）、其他 store、名冊鏡像無 fu-shou/傅肜；commandOutbox、OFFLINE_ACTION_LOGS 原文保留（前者為註解明寫的設計）。lordDict 的 `~fu-merged` 是刻意占位。
季額度：r5 只花傅肜（剩 8）→r7 傅彤剩 8；v64 檔進 r7 季帳從 0 起（舊版沒有上限，屬設計）。
原五份存檔（`./base.sh`）：y01 兩份零違規；y05/y10/y30 因本身有傅肜而列差異（base-v64.txt、base-r5.txt）；改名後再比（base-renamed.txt）只剩傅彤基礎值/天生戰法、名冊順序、上述原文保留。主將可出戰、console.error=0。
限制（未測）：雲端衝突套用路徑、真引擎/UI、換季後續玩；手動注入的資料不保證玩家實際走得出每一種組合。
