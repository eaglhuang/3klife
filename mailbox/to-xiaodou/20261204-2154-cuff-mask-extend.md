標題：靴口遮罩改依骨架踝點自動延伸裁框，重驗甄姬
類型：工作指派
武將／項目：甄姬／靴口預檢工具
摘要：Codex 推出的六組踝點都在你現有遮罩裁框下方，原型結果六組 UNTESTED。請把裁框改成依骨點自動延伸的通則，再重驗。
內容：
1. 踝點來源：私有 spine-trial 分支 feat/q-ankle-from-skeleton（交付 commit a953ec6，若尚未推上遠端請稍候），檔案 art/incoming/xiaodou/zhen_ji/q-rig/cuff-source-check/skeleton-ankles.json 與 skeleton-review.md。四視都有雙踝、雙膝、雙髖推估；側視遠踝被遮住，左右欄待核對，請標未驗、不要硬判。
2. 通則：裁框依骨架踝點（及膝點方向）自動往下延伸到涵蓋踝點與靴底，不得寫死角色、skin 或像素座標；加合成測試與反例（踝點在框外、缺骨點、比例不合）。
3. 門檻照舊：alpha >128、每線兩側各連續 18 px，不得放寬。
4. 改完重驗甄姬六組，回報 PASS/FAIL/UNTESTED 與耗時。成果只放私有 spine-trial，3klife 信箱只寫文字。
需要我決定的事：無；交付或卡住時再寫信。
