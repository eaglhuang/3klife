# usage: pushbr.py <branch> <base_sha_on_remote> <local_ref> [squash_from_ref "msg"] ; replays commits base-tree..local onto cloud/* branch via MCP, resumable
import json,subprocess,sys,os
R='/tmp/claude-0/s/823060252966/scratchpad/3k/repo'
def git(*a,b=False):
    o=subprocess.run(['git','-C',R,*a],capture_output=True); assert o.returncode==0,o.stderr.decode()[-300:]
    return o.stdout if b else o.stdout.decode().strip()
def mcp(name,args):
    o=subprocess.run(["curl","-sS","-m","110","-H","Content-Type: application/json","-H","Accept: application/json, text/event-stream","-d","@-","https://api.githubcopilot.com/mcp/"],input=json.dumps({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":name,"arguments":args}},ensure_ascii=False),capture_output=True,text=True)
    ok='"isError":true' not in o.stdout and '"result"' in o.stdout
    return ok,o.stdout[-300:]+o.stderr[-200:]
br=sys.argv[1]; assert br.startswith('cloud/')
steps=json.load(open(sys.argv[2])); st=sys.argv[3]; done=int(open(st).read()) if os.path.exists(st) else 0
lim=int(sys.argv[4])
for i,s in enumerate(steps[done:done+lim],done):
    fs=[];ds=[]
    for l in git('-c','core.quotepath=off','diff','--no-renames','--name-status',s['from'],s['to']).splitlines():
        k,p=l.split('\t'); 
        if k=='D':
            ds.append(p); continue
        fs.append({"path":p,"content":git('show',s['to']+':'+p,b=True).decode('utf-8')})
    if len(fs)==0 and len(ds)==1: ok,m=mcp('delete_file',{"owner":"eaglhuang","repo":"3klife","branch":br,"path":ds[0],"message":s['msg']})
    elif ds: sys.exit('mixed delete '+str(ds))
    else: ok,m=mcp('push_files',{"owner":"eaglhuang","repo":"3klife","branch":br,"message":s['msg'],"files":fs})
    if not ok: print('FAIL',i,m); sys.exit(1)
    open(st,'w').write(str(i+1)); print(i,len(fs),s['msg'].splitlines()[0][:60],flush=True)
