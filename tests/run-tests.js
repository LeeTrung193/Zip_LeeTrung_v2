// Kiểm thử tự động: định dạng nén + parity .rev
const zip=require('/home/hatch/workspace/nen-giai-nen-app/resources/js/zip.min.js');
const SevenZip=require('/home/hatch/workspace/nen-giai-nen-app/resources/js/7zz.umd.js');
const fs=require('fs'),crypto=require('crypto');
let pass=0,fail=0;
const check=(name,cond)=>{console.log((cond?'PASS':'FAIL')+' '+name);cond?pass++:fail++};
const xor=(bufs)=>{const len=Math.max(...bufs.map(b=>b.length));const out=new Uint8Array(len);
  for(const b of bufs)for(let i=0;i<b.length;i++)out[i]^=b[i];return out};
(async()=>{
 zip.configure({useWebWorkers:false});
 const data=new TextEncoder().encode('hồ sơ quảng bị '.repeat(5000));
 // ZIP mật khẩu
 const w=new zip.ZipWriter(new zip.BlobWriter('application/zip'),{level:6,password:'matkhau',encryptionStrength:3});
 await w.add('thư mục/báo cáo.txt',new zip.Uint8ArrayReader(data));
 const zb=await w.close();
 let wrongBlocked=false;
 try{const r=new zip.ZipReader(new zip.BlobReader(zb),{password:'sai'});
   const es=await r.getEntries();await es[0].getData(new zip.Uint8ArrayWriter());await r.close();}
 catch(e){wrongBlocked=true}
 check('ZIP sai mật khẩu bị chặn',wrongBlocked);
 const r2=new zip.ZipReader(new zip.BlobReader(zb),{password:'matkhau'});
 const es2=await r2.getEntries();
 const back=await es2[0].getData(new zip.Uint8ArrayWriter(),{checkSignature:true});
 await r2.close();
 check('ZIP đúng mật khẩu + tên tiếng Việt',Buffer.from(back).equals(Buffer.from(data))&&es2[0].filename.includes('báo cáo'));
 // .rev parity: mất 1 phần dựng lại đúng
 const parts=[crypto.randomBytes(1000),crypto.randomBytes(800),crypto.randomBytes(1200)];
 const parity=xor(parts);
 const rebuilt=xor([parity,parts[0],parts[2]]).slice(0,parts[1].length);
 check('.rev dựng lại phần bị mất',Buffer.from(rebuilt).equals(parts[1]));
 // 7Z qua WASM
 let out=[];const sz=await SevenZip({wasmBinary:fs.readFileSync('/home/hatch/workspace/nen-giai-nen-app/resources/js/7zz.wasm'),print:t=>out.push(t),printErr:t=>out.push(t)});
 const run=a=>{out=[];let c;try{c=sz.callMain(a)}catch(e){c=e.status}return c};
 sz.FS.mkdir('/w');sz.FS.chdir('/w');sz.FS.writeFile('a.txt',data);
 check('7Z tạo',run(['a','-t7z','-mx=5','-mmt=on','x.7z','a.txt'])===0);
 check('7Z kiểm tra',run(['t','x.7z'])===0);
 check('TAR tạo',run(['a','-ttar','x.tar','a.txt'])===0);
 check('TAR.XZ tạo',run(['a','-txz','x.tar.xz','x.tar'])===0);
 console.log(`\n${pass} đạt, ${fail} hỏng`);
 process.exit(fail?1:0);
})();
