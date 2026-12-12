const SevenZip=require('/home/hatch/workspace/nen-giai-nen-app/resources/js/7zz.umd.js');
const fs=require('fs');
(async()=>{
 let out=[]; const sz=await SevenZip({wasmBinary:fs.readFileSync('/home/hatch/workspace/nen-giai-nen-app/resources/js/7zz.wasm'),print:t=>out.push(t),printErr:t=>out.push(t)});
 const run=(a)=>{out=[];let c;try{c=sz.callMain(a)}catch(e){c=e.status}return{code:c,text:out.join('\n')}};
 sz.FS.mkdir('/w');sz.FS.chdir('/w');
 sz.FS.writeFile('a.txt',new TextEncoder().encode('hello world '.repeat(1000)));
 for(const args of [
   ['a','-t7z','-m0=PPMd','-mmem=64m','ppmd.7z','a.txt'],
   ['a','-t7z','-m0=LZMA2','-md=32m','-ms=16m','-mf=BCJ','-mmt=2','lzma.7z','a.txt'],
   ['a','-ttar','x.tar','a.txt'],
   ['a','-tbzip2','x.tar.bz2','x.tar'],
   ['a','-txz','x.tar.xz','x.tar'],
   ['a','-t7z','-mf=Delta','delta.7z','a.txt'],
 ]){ const r=run(args); console.log(args.join(' '), '=> code',r.code, r.code?r.text.split('\n').slice(-3).join(' | '):''); }
 console.log(sz.FS.readdir('/w').filter(f=>f!=='.'&&f!=='..').map(f=>f+':'+sz.FS.stat('/w/'+f).size).join(', '));
 for(const f of ['ppmd.7z','lzma.7z','x.tar.bz2','x.tar.xz','delta.7z']){
   const r=run(['t',f]); console.log('test',f,r.code);
 }
})();
