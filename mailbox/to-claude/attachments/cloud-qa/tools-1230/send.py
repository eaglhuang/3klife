# usage: send.py <local md> <mail filename> <commit msg> [local attachment=name ...]; adds new files under mailbox/to-claude on branch mailbox
import json,subprocess,sys
files=[{"path":"mailbox/to-claude/"+sys.argv[2],"content":open(sys.argv[1]).read()}]
for a in sys.argv[4:]:
    l,n=a.split('=');files.append({"path":"mailbox/to-claude/attachments/cloud-qa/"+n,"content":open(l).read()})
a={"owner":"eaglhuang","repo":"3klife","branch":"mailbox","message":sys.argv[3]+"\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_01BQsUKXKbVH5vLGDPUTFuwc","files":files}
o=subprocess.run(["curl","-sS","-m","90","-H","Content-Type: application/json","-H","Accept: application/json, text/event-stream","-d","@-","https://api.githubcopilot.com/mcp/"],input=json.dumps({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"push_files","arguments":a}}),capture_output=True,text=True)
print(o.stdout[-420:],o.stderr)
