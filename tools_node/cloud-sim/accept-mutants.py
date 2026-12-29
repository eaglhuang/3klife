# 驗收自查：故意弄壞遊戲一處，accept.sh 必須回非 0。在丟棄用的工作樹根目錄執行，跑完用 git checkout -- assets 還原。
# 用法：python3 -I tools_node/cloud-sim/accept-mutants.py fame|throw|hole|act
#       SEEDS=2 CONFIGS=off sh tools_node/cloud-sim/accept.sh . <新的輸出目錄>
import sys,re
p='assets/scripts/core/managers/GameSession.ts'
s=open(p,encoding='utf-8').read()
m=sys.argv[1]
def rep(a,b):
    global s
    assert s.count(a)==1,(a,s.count(a)); s=s.replace(a,b)
if m=='fame':   # 讀檔漏掉名聲
    rep("this._fame = clampResource('fame', normalizeFame(snapshot.resources?.fame));","")
if m=='throw':  # 第 3 年夏換季拋錯
    rep("if (this.isAcademyActive) throw new AcademyFrozenError();","if (this.gameTime.currentYear === 3 && this.gameTime.currentSeason === 2) throw new Error('MUTANT-Y3S2');\n        if (this.isAcademyActive) throw new AcademyFrozenError();")
if m=='hole':   # 讀檔弄丟「鍵名以 at 結尾」的欄位
    rep("    public async applySnapshot(snapshot: PlayerSaveSnapshot): Promise<void> {\n","    public async applySnapshot(snapshot: PlayerSaveSnapshot): Promise<void> {\n        for (const g of (snapshot as any).roster ?? []) for (const x of Object.values(g.skillMeta ?? {}) as any[]) x.at = 0;\n")
if m=='act':    # 第 3 年夏「打探」拋錯
    a=re.search(r"\n    (public )?scoutCity\([^\n]*\{\n",s); assert a
    s=s[:a.end()]+"        if (this.gameTime.currentYear === 3 && this.gameTime.currentSeason === 2) throw new Error('MUTANT-ACT');\n"+s[a.end():]
open(p,'w',encoding='utf-8').write(s)
