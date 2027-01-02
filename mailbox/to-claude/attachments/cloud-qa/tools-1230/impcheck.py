#!/usr/bin/env python3
# 用法: python3 -I impcheck.py <checkout 目錄>；檢查 assets/scripts 內相對匯入的檔案與名稱是否真的存在（抓測試與 tsc 測試設定都沒涵蓋的畫面檔）
import os,re,sys
root=os.path.abspath(sys.argv[1]);S=os.path.join(root,'assets/scripts');cache={}
def strip(s):
    s=re.sub(r'/\*.*?\*/','',s,flags=re.S);return re.sub(r'(?m)^\s*//.*$','',s)
def res(b,p):
    q=os.path.normpath(os.path.join(os.path.dirname(b),p))
    for x in (q+'.ts',q+'.d.ts',q+'/index.ts',q if q.endswith(('.ts','.json','.js')) else ''):
        if x and os.path.isfile(x): return x
def names(t):
    r={}
    for x in t.split(','):
        x=x.strip()
        if not x: continue
        x=re.sub(r'^type\s+','',x);a=re.split(r'\s+as\s+',x);r[a[-1]]=a[0]
    return r
def exps(f):
    if f in cache: return cache[f]
    cache[f]=e=set()
    s=strip(open(f,encoding='utf8').read())
    for m in re.finditer(r'export\s+(?:declare\s+)?(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(?:const\s+enum|function\*?|class|const|let|var|interface|type|enum|namespace)\s+([A-Za-z_$][\w$]*)',s): e.add(m[1])
    for m in re.finditer(r'export\s+(?:const|let|var)\s*\{([^}]*)\}',s): e|={x.split(':')[-1].strip() for x in m[1].split(',')}
    if re.search(r'export\s+default',s): e.add('default')
    for m in re.finditer(r"export\s+(?:type\s+)?\{([^}]*)\}",s): e|=set(names(m[1]))
    for m in re.finditer(r"export\s+\*\s+from\s+['\"]([^'\"]+)",s):
        g=res(f,m[1])
        if g: e|=exps(g)
        else: e.add('*')
    for m in re.finditer(r"export\s+\*\s+as\s+(\w+)",s): e.add(m[1])
    return e
bad=0;n=0
for d,_,fs in os.walk(S):
    for f in fs:
        if not f.endswith('.ts') or f.endswith('.d.ts'): continue
        p=os.path.join(d,f);s=strip(open(p,encoding='utf8').read())
        for m in re.finditer(r"(?:import\s+(?:type\s+)?|export\s+(?:type\s+)?(?=[{*]))([^'\";]*?)\s*from\s*['\"](\.[^'\"]+)['\"]",s):
            n+=1;g=res(p,m[2])
            if not g: print('NOFILE',os.path.relpath(p,root),m[2]);bad+=1;continue
            if g.endswith(('.json','.js')): continue
            b=re.search(r'\{([^}]*)\}',m[1]);E=exps(g)
            if '*' in E: continue
            for v in (names(b[1]).values() if b else []):
                if v not in E: print('NONAME',os.path.relpath(p,root),v,'<-',m[2]);bad+=1
print('imports',n,'bad',bad)
