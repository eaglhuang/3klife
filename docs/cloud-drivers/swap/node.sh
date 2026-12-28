# source 用：NODE_TS <工作樹> <mode> <in> <out>
SWAP_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd); S=$(cd "$SWAP_DIR/../.." && pwd)
NODE_TS() { mkdir -p "$S/out/jscache"; (cd "$1" && timeout 200 node -r "$S/harness/tscache.js" -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -e "require('./tests/zzSwap.ts').run(process.argv[1],process.argv[2],process.argv[3]).then(()=>process.exit(0)).catch(e=>{process.stderr.write(String(e.stack).slice(0,1500)+'\n');process.exit(1)})" "$2" "$3" "$4"); }
