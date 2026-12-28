# 併翻譯檔時用：申請檔裡的舊句 → 程式現行句

併入主檔前請把下列申請檔改成新句，否則主檔會蓋掉程式裡的新字。en／ja／zh-CN 譯文也是舊內容，需重譯。

| 鍵 | 申請檔（i18n-requests/） | 舊句（申請檔現值） | 新句（程式現值） |
|---|---|---|---|
| `ui.opening.intro.p2_first_year` | PROG-first-year-final-text-1229a | 「你是不是又在回味那段三國舊作？…我們為你備好了夢境觀測位與全息頭盔…」（全句見檔案約 285 行） | 「不知道睡了多久，好像做了一個很長的夢。\n夢裡有人一直喊你的名字，醒來卻忘了。」 |
| `ui.ceremony.roast.first_year` | 同上 | 「評審團擦了擦眼鏡：……」 | 「評審團揉了揉眼睛：「今年先坐台下鼓掌。別急，台階我已經幫你擦好了，明年上來踩！」」 |
| `shopChoose.jade.short` | PROG-gems-name-1228b | 「靈玉不夠，沒有買成」 | 「靈玉不足，沒有買成」 |
| `shopChoose.jade.cant` | 同上 | 「靈玉不夠」 | 「靈玉不足」 |

開場信：隊長已建議改結尾句 `copy.letter.opening.ending_first_year` 為「先出去看看吧。準備好了，就按下：推開大門。」，**先前推的 `v65-opening-letter-dup.patch` 不要套**。
