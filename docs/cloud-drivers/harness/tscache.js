// 與 ts-node --transpile-only 相同的轉譯，加上依內容雜湊的磁碟快取
const fs=require('fs'),path=require('path'),crypto=require('crypto');const R=process.cwd();const ts=require(R+'/node_modules/typescript');const D=__dirname+'/../out/jscache/';
const cfg=ts.getParsedCommandLineOfConfigFile(R+'/tsconfig.test.json',{},{...ts.sys,onUnRecoverableConfigFileDiagnostic(){}}).options;const o={...cfg,sourceMap:false,inlineSourceMap:false,declaration:false,outDir:undefined,noEmit:false};
require.extensions['.ts']=(m,f)=>{const s=fs.readFileSync(f,'utf8');const h=crypto.createHash('sha1').update(f+'\0'+s).digest('hex');let j;try{j=fs.readFileSync(D+h,'utf8')}catch{j=ts.transpileModule(s,{fileName:f,compilerOptions:o}).outputText;const t=D+h+'.'+process.pid;fs.writeFileSync(t,j);fs.renameSync(t,D+h);}m._compile(j,f);};
