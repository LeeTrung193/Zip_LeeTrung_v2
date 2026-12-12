const zip=require('/home/hatch/workspace/nen-giai-nen-app/resources/js/zip.min.js');
const SevenZip=require('/home/hatch/workspace/nen-giai-nen-app/resources/js/7zz.umd.js');
const fs=require('fs'),crypto=require('crypto');
// dataset hỗn hợp ~12MB: văn bản, mã, dữ liệu lặp, ngẫu nhiên (ảnh/video giả)
const files=[];
const words='công an xã quảng bị an ninh trật tự văn bản hồ sơ báo cáo tháng năm đồng chí nhân dân '.split(' ');
let text=''; let seed=42; const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648};
for(let i=0;i<60000;i++) text+=words[Math.floor(rnd()*words.length)]+' ';
files.push({name:'van-ban.txt',data:new TextEncoder().encode(text)});
let code=''; for(let i=0;i<20000;i++) code+=`function fn${i%500}(x){return x*${i%97}+Math.sin(x);}\n`;
files.push({name:'ma-nguon.js',data:new TextEncoder().encode(code)});
const bin=new Uint8Array(3*1024*1024); for(let i=0;i<bin.length;i++) bin[i]=(i*7+(i>>8))%251;
files.push({name:'du-lieu.bin',data:bin});
files.push({name:'anh-video.bin',data:crypto.randomBytes(1*1024*1024)});
const total=files.reduce((s,f)=>s+f.data.length,0);
console.log('dataset MB',(total/1048576).toFixed(1));
(async()=>{
 zip.configure({useWebWorkers:false});
 for(const level of [1,5,9]){
   const t=Date.now();
   const w=new zip.ZipWriter(new zip.BlobWriter('application/zip'),{level});
   for(const f of files) await w.add(f.name,new zip.Uint8ArrayReader(f.data));
   const b=await w.close();
   console.log(`ZIP level ${level}: ${(b.size/1048576).toFixed(2)} MB, ${Date.now()-t} ms`);
 }
 let out=[]; const sz=await SevenZip({wasmBinary:fs.readFileSync('/home/hatch/workspace/nen-giai-nen-app/resources/js/7zz.wasm'),print:t=>out.push(t),printErr:t=>out.push(t)});
 const run=(a)=>{out=[];let c;try{c=sz.callMain(a)}catch(e){c=e.status}return c};
 sz.FS.mkdir('/w');sz.FS.chdir('/w');
 for(const f of files) sz.FS.writeFile(f.name,f.data);
 const names=files.map(f=>f.name);
 const cases=[
  ['7Z nhanh -mx=1',['a','-t7z','-mx=1','f.7z',...names]],
  ['7Z thường -mx=5',['a','-t7z','-mx=5','n.7z',...names]],
  ['7Z tốt -mx=9',['a','-t7z','-mx=9','b.7z',...names]],
  ['7Z ultra -mx=9 -md=128m -mfb=273 -ms=on',['a','-t7z','-mx=9','-md=128m','-mfb=273','-ms=on','u.7z',...names]],
  ['7Z PPMd',['a','-t7z','-m0=PPMd','-mmem=64m','-mx=9','p.7z',...names]],
  ['7Z BCJ',['a','-t7z','-mx=9','-mf=BCJ','j.7z',...names]],
 ];
 for(const [label,args] of cases){
   const t=Date.now(); const c=run(args);
   const outName=args[args.length-names.length-1];
   let size=0; try{size=sz.FS.stat('/w/'+outName).size}catch(e){}
   console.log(`${label}: code ${c}, ${(size/1048576).toFixed(2)} MB, ${Date.now()-t} ms`);
 }
 // tốc độ giải nén 7z ultra
 let t=Date.now(); run(['x','-y','-oout1','u.7z']); console.log('extract 7Z ultra ms',Date.now()-t);
 t=Date.now(); run(['x','-y','-oout2','f.7z']); console.log('extract 7Z fast ms',Date.now()-t);
})();
