const zip=require('/home/hatch/workspace/nen-giai-nen-app/resources/js/zip.min.js');
(async()=>{
 zip.configure({useWebWorkers:false});
 const files=[]; let seed=7; const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648};
 for(let i=0;i<40;i++){
   let t=''; for(let j=0;j<30000;j++) t+='từ'+Math.floor(rnd()*1000)+' ';
   files.push({name:'f'+i+'.txt',data:new TextEncoder().encode(t)});
 }
 for(const mode of ['seq','par']){
   const t=Date.now();
   const w=new zip.ZipWriter(new zip.BlobWriter('application/zip'),{level:6});
   if(mode==='seq'){ for(const f of files) await w.add(f.name,new zip.Uint8ArrayReader(f.data)); }
   else await Promise.all(files.map(f=>w.add(f.name,new zip.Uint8ArrayReader(f.data))));
   const b=await w.close();
   const r=new zip.ZipReader(new zip.BlobReader(b));
   const es=await r.getEntries(); await r.close();
   console.log(mode, Date.now()-t,'ms', b.size, 'entries',es.length,'first/last',es[0].filename,es[es.length-1].filename);
 }
})();
