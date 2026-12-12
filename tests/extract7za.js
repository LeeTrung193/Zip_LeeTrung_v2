const SevenZip=require('/home/hatch/workspace/nen-giai-nen-app/resources/js/7zz.umd.js');
const fs=require('fs');
(async()=>{
 let out=[]; const sz=await SevenZip({wasmBinary:fs.readFileSync('/home/hatch/workspace/nen-giai-nen-app/resources/js/7zz.wasm'),print:t=>out.push(t),printErr:t=>out.push(t)});
 const run=a=>{out=[];let c;try{c=sz.callMain(a)}catch(e){c=e.status}return{code:c,text:out.join('\n')}};
 sz.FS.mkdir('/w');sz.FS.chdir('/w');
 sz.FS.writeFile('extra.7z',fs.readFileSync('/home/hatch/workspace/nen-giai-nen-app/vendor/7zip/extra.7z'));
 console.log(run(['l','-slt','extra.7z']).text.split('\n').filter(l=>l.startsWith('Path =')).join('\n'));
 console.log('extract code',run(['x','-y','extra.7z']).code);
 const walk=(d,p='')=>{for(const f of sz.FS.readdir(d)){if(f==='.'||f==='..')continue;const fp=d+'/'+f;const st=sz.FS.stat(fp);if(sz.FS.isDir(st.mode))walk(fp,p+f+'/');else console.log(p+f,st.size)}};
 walk('/w');
 for(const cand of ['/w/x64/7za.exe','/w/7za.exe']){
   try{const data=sz.FS.readFile(cand);fs.writeFileSync('/home/hatch/workspace/nen-giai-nen-app/vendor/7zip/7za.exe',Buffer.from(data));console.log('saved',cand,data.length);break}catch(e){}
 }
 try{const lic=sz.FS.readFile('/w/License.txt');fs.writeFileSync('/home/hatch/workspace/nen-giai-nen-app/vendor/7zip/License.txt',Buffer.from(lic));console.log('license saved')}catch(e){console.log('no license file')}
})();
