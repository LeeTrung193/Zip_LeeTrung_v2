/* Zip by LeeTrung v2.0 — by LeeTrung
   Phần mềm nén & giải nén file, chạy offline.
   Động cơ: zip.js (ZIP + AES-256) và 7-Zip WASM (7Z/TAR/GZ, giải nén RAR/ISO/CAB…).
   Giao diện quản lý file nén lấy cảm hứng từ các phần mềm lưu trữ kinh điển,
   nhưng thương hiệu, biểu tượng và mã nguồn là của riêng Zip by LeeTrung. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const IS_APP = typeof Neutralino !== 'undefined' && !!window.NL_PORT;
  if (IS_APP) { try { Neutralino.init(); } catch (e) { /* bỏ qua */ } }
  if (window.zip) zip.configure({ useWebWorkers: false });

  /* ================= tiện ích ================= */
  function fmtBytes(n) {
    if (n == null || isNaN(n)) return '—';
    try {
      if (localStorage.getItem('qba-exact-bytes') === '1') {
        return Math.round(n).toLocaleString('vi-VN') + ' B';
      }
    } catch (e) {}
    if (n < 1024) return n + ' B';
    const u = ['KB', 'MB', 'GB', 'TB']; let v = n / 1024, i = 0;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return v.toLocaleString('vi-VN', { maximumFractionDigits: v >= 100 ? 0 : 1 }) + ' ' + u[i];
  }
  function fmtDate(d) {
    if (!d) return '—';
    const dt = d instanceof Date ? d : new Date(d);
    if (isNaN(dt)) return '—';
    return dt.toLocaleDateString('vi-VN') + ' ' +
      dt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function baseName(p) { return String(p).split(/[\\/]/).filter(Boolean).pop() || ''; }
  function extOf(name) {
    const m = /\.([^.\\/]+)$/.exec(name || '');
    return m ? m[1].toLowerCase() : '';
  }
  function typeOf(name, isDir) {
    if (isDir) return 'Thư mục';
    const map = { pdf: 'PDF', doc: 'Word', docx: 'Word', xls: 'Excel', xlsx: 'Excel', csv: 'CSV',
      ppt: 'PowerPoint', pptx: 'PowerPoint', txt: 'Văn bản', jpg: 'Ảnh', jpeg: 'Ảnh', png: 'Ảnh',
      gif: 'Ảnh', bmp: 'Ảnh', mp4: 'Video', mkv: 'Video', avi: 'Video', mp3: 'Nhạc', wav: 'Nhạc',
      zip: 'File nén', '7z': 'File nén', rar: 'File nén', exe: 'Chương trình', msi: 'Bộ cài',
      html: 'Trang web', htm: 'Trang web' };
    const e = extOf(name);
    return map[e] || (e ? e.toUpperCase() : 'File');
  }
  function fileIcon(name, isDir) {
    if (isDir) return '📁';
    const map = { pdf: '📕', doc: '📘', docx: '📘', xls: '📗', xlsx: '📗', csv: '📗',
      ppt: '📙', pptx: '📙', txt: '📄', jpg: '🖼️', jpeg: '🖼️', png: '🖼️', gif: '🖼️',
      bmp: '🖼️', mp4: '🎬', mkv: '🎬', avi: '🎬', mp3: '🎵', wav: '🎵', zip: '📦',
      '7z': '📦', rar: '📦', tar: '📦', gz: '📦', exe: '⚙️', msi: '⚙️', html: '🌐', htm: '🌐' };
    return map[extOf(name)] || '📄';
  }
  let toastTimer = null;
  function toast(msg, isError) {
    const t = $('toast');
    t.textContent = msg;
    t.className = 'toast' + (isError ? ' error' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, isError ? 5600 : 3600);
  }
  function downloadBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function sha256Hex(blob) {
    const buf = await blob.arrayBuffer();
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  function addHistory(type, name, detail) {
    try {
      const h = JSON.parse(localStorage.getItem('qba-history') || '[]');
      h.unshift({ time: Date.now(), type, name, detail });
      localStorage.setItem('qba-history', JSON.stringify(h.slice(0, 60)));
    } catch (e) { /* bỏ qua */ }
  }
  let currentJob = null;
  function beginJob() {
    if (!currentJob) currentJob = { abort: new AbortController(), nativePid: null, cancelled: false };
    return currentJob;
  }
  function jobCancelled() { return !!(currentJob && currentJob.cancelled); }
  function throwIfCancelled() {
    if (jobCancelled()) { const e = new Error('Đã hủy tác vụ.'); e.name = 'AbortError'; throw e; }
  }
  document.addEventListener('DOMContentLoaded', () => {});
  function showProgress(title, text, pct) {
    beginJob();
    $('progressModal').hidden = false;
    $('progressTitle').textContent = title;
    $('progressText').textContent = text || 'Vui lòng chờ…';
    const fill = $('progressFill');
    if (pct == null) { fill.classList.add('indeterminate'); }
    else { fill.classList.remove('indeterminate'); fill.style.width = Math.min(100, Math.max(0, pct)) + '%'; }
  }
  function hideProgress() { $('progressModal').hidden = true; currentJob = null; }
  $('btnCancelJob').addEventListener('click', async () => {
    if (!currentJob) return;
    currentJob.cancelled = true;
    try { currentJob.abort.abort(); } catch (e) {}
    if (typeof SevenEngine !== 'undefined') SevenEngine.terminate();
    if (currentJob.nativePid && IS_APP) {
      try { await Neutralino.os.updateSpawnedProcess(currentJob.nativePid, 'exit'); } catch (e) {}
    }
    $('progressText').textContent = 'Đang hủy tác vụ…';
  });
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 10)));

  /* ================= trạng thái ================= */
  // staging item: {path,size,isDir,modified,getBlob,sourcePath}
  // archive entry: {path,size,packed,modified,crc,encrypted,isDir,zipEntry?}
  const state = {
    mode: 'staging',           // 'staging' | 'archive'
    staging: [],
    archive: null,             // {name,parts,format,entries,comment,sourcePath,zipReader}
    currentDir: '',
    selected: new Set(),       // đường dẫn các hàng đang chọn (hàng thư mục = 'dir/')
    sortKey: 'name', sortAsc: true,
    search: ''
  };
  const ARCHIVE_EXTS = ['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'iso', 'cab',
    'jar', 'apk', 'z01', 'z02', 'z03', 'z04', 'z05', '001', '002', '003', 'r00', 'r01'];
  function isArchiveName(name) { return ARCHIVE_EXTS.includes(extOf(name)); }
  function archiveFormatOf(name) {
    const e = extOf(name);
    if (e === 'zip' || /^z\d+$/.test(e) || ['jar', 'apk'].includes(e)) return 'zip';
    if (e === '7z' || /^\d{3}$/.test(e)) return '7z';
    if (e === 'rar' || /^r\d+$/.test(e)) return 'rar';
    return e || 'archive';
  }

  /* ================= động cơ 7-Zip (Web Worker) ================= */
  const SevenEngine = {
    worker: null, ready: null, seq: 0, pending: new Map(), onProgress: null,
    terminate() {
      if (this.worker) { try { this.worker.terminate(); } catch (e) {} }
      this.worker = null; this.ready = null;
      for (const [, p] of this.pending) {
        const e = new Error('Đã hủy tác vụ.'); e.name = 'AbortError'; p.reject(e);
      }
      this.pending.clear();
    },
    async init() {
      if (this.ready) return this.ready;
      this.ready = (async () => {
        let src, wasmBinary;
        if (window.__SEVENZIP_SRC__ && window.__SEVENZIP_WASM_B64__) {
          src = window.__SEVENZIP_SRC__;
          const bin = atob(window.__SEVENZIP_WASM_B64__);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          wasmBinary = bytes.buffer;
        } else {
          src = await (await fetch('js/7zz.umd.js')).text();
          wasmBinary = await (await fetch('js/7zz.wasm')).arrayBuffer();
        }
        const handler = `
          let sz=null, logLines=[];
          function collect(dir, base, out){
            let names=[]; try{ names=sz.FS.readdir(dir); }catch(e){ return; }
            for(const n of names){ if(n==='.'||n==='..') continue;
              const p=dir+'/'+n; const st=sz.FS.stat(p);
              if(sz.FS.isDir(st.mode)) collect(p, base, out);
              else { const data=sz.FS.readFile(p); out.push({path:p.slice(base.length+1), data:data.buffer}); }
            }
          }
          function rmrf(p){
            let st; try{ st=sz.FS.stat(p); }catch(e){ return; }
            if(sz.FS.isDir(st.mode)){ for(const n of sz.FS.readdir(p)){ if(n!=='.'&&n!=='..') rmrf(p+'/'+n); } sz.FS.rmdir(p); }
            else sz.FS.unlink(p);
          }
          function mkdirs(p){ const parts=p.split('/').filter(Boolean); let cur='';
            for(const s of parts){ cur+='/'+s; try{ sz.FS.mkdir(cur); }catch(e){} } }
          self.onmessage=async (ev)=>{
            const m=ev.data;
            if(m.type==='init'){
              try{
                sz=await SevenZip({ wasmBinary:m.wasmBinary,
                  print:(t)=>{ logLines.push(t); self.postMessage({type:'log',text:t}); },
                  printErr:(t)=>{ logLines.push(t); self.postMessage({type:'log',text:t}); } });
                self.postMessage({type:'ready'});
              }catch(e){ self.postMessage({type:'init-error',error:String(e&&e.message||e)}); }
              return;
            }
            if(m.type==='job'){
              logLines=[];
              try{
                try{ sz.FS.chdir('/'); }catch(e){}
                rmrf('/job'); mkdirs('/job/in'); mkdirs('/job/out'); mkdirs('/job/add');
                for(const f of m.inputs){
                  const full='/job/'+f.path;
                  mkdirs(full.slice(0, full.lastIndexOf('/')));
                  sz.FS.writeFile(full, new Uint8Array(f.data));
                }
                sz.FS.chdir(m.chdir || '/job');
                let code=0;
                for(const args of m.argsList){
                  try{ code=sz.callMain(args); }
                  catch(e){ code=(e && typeof e.status==='number') ? e.status : 1; }
                  if(code!==0) break;
                }
                let outputs=[];
                if(m.collectDir) collect(m.collectDir, m.collectDir, outputs);
                if(m.collectFiles) for(const p of m.collectFiles){
                  try{ const data=sz.FS.readFile(p); outputs.push({path:p.split('/').pop(), data:data.buffer}); }catch(e){}
                }
                if(m.collectFilter){ const re=new RegExp(m.collectFilter); outputs=outputs.filter(o=>re.test(o.path)); }
                self.postMessage({type:'done', id:m.id, code:code, log:logLines.join('\\n'), outputs:outputs},
                  outputs.map(o=>o.data));
              }catch(e){
                self.postMessage({type:'done', id:m.id, code:-1, log:logLines.join('\\n'),
                  error:String((e&&e.message)||(e&&e.status!=null?('exit '+e.status):e)), outputs:[]});
              }
            }
          };`;
        const blob = new Blob([src, '\n', handler], { type: 'text/javascript' });
        this.worker = new Worker(URL.createObjectURL(blob));
        await new Promise((resolve, reject) => {
          const onMsg = (ev) => {
            const m = ev.data;
            if (m.type === 'ready') { this.worker.removeEventListener('message', onMsg); resolve(); }
            else if (m.type === 'init-error') { this.worker.removeEventListener('message', onMsg); reject(new Error(m.error)); }
          };
          this.worker.addEventListener('message', onMsg);
          this.worker.postMessage({ type: 'init', wasmBinary }, [wasmBinary]);
        });
        this.worker.addEventListener('message', (ev) => {
          const m = ev.data;
          if (m.type === 'log') {
            if (this.onProgress) {
              const pct = /(\d{1,3})%/.exec(m.text);
              this.onProgress(pct ? Number(pct[1]) : null, m.text);
            }
          } else if (m.type === 'done') {
            const p = this.pending.get(m.id);
            if (p) { this.pending.delete(m.id); p(m); }
          }
        });
      })();
      return this.ready;
    },
    // inputs: [{path (tương đối /job), blob}] ; argsList: [[...],...]
    async run(inputs, argsList, opts) {
      opts = opts || {};
      await this.init();
      const prepared = [];
      const transfer = [];
      for (const inp of inputs) {
        const buf = await inp.blob.arrayBuffer();
        prepared.push({ path: inp.path, data: buf });
        transfer.push(buf);
      }
      const id = ++this.seq;
      this.onProgress = opts.onProgress || null;
      try {
        return await new Promise((resolve) => {
          this.pending.set(id, (m) => resolve({
            code: m.code, log: m.log || '', error: m.error || null,
            outputs: (m.outputs || []).map((o) => ({ path: o.path, blob: new Blob([o.data]) }))
          }));
          this.worker.postMessage({
            type: 'job', id, inputs: prepared, argsList,
            chdir: opts.chdir || null,
            collectDir: opts.collectDir || null,
            collectFiles: opts.collectFiles || null,
            collectFilter: opts.collectFilter || null
          }, transfer);
        });
      } finally { this.onProgress = null; }
    }
  };

  function parseSltListing(log) {
    // Tách phần danh sách file sau dòng '----------'
    const idx = log.lastIndexOf('\n----------');
    const body = idx >= 0 ? log.slice(idx) : log;
    const entries = [];
    let cur = null;
    for (const line of body.split('\n')) {
      const m = /^([^=]+) = (.*)$/.exec(line.trim());
      if (!m) continue;
      const key = m[1].trim(), val = m[2].trim();
      if (key === 'Path') { if (cur) entries.push(cur); cur = { path: val }; }
      else if (cur) cur[key] = val;
    }
    if (cur) entries.push(cur);
    return entries.filter((e) => e.path).map((e) => {
      const attrs = e.Attributes || '';
      const isDir = /^D/.test(attrs) || /d[rwx-]{9}/.test(attrs) || e.path.endsWith('/');
      return {
        path: e.path.replace(/\\/g, '/').replace(/\/$/, ''),
        size: Number(e.Size || 0),
        packed: e['Packed Size'] ? Number(e['Packed Size']) : null,
        modified: e.Modified ? new Date(e.Modified.replace(' ', 'T').slice(0, 19)) : null,
        crc: e.CRC || '',
        encrypted: e.Encrypted === '+',
        isDir
      };
    });
  }
  function parseArchiveHeader(log) {
    const head = {};
    const part = log.split('\n----------')[0];
    for (const line of part.split('\n')) {
      const m = /^([^=]+) = (.*)$/.exec(line.trim());
      if (m) head[m[1].trim()] = m[2].trim();
    }
    return head;
  }

  /* ================= hiển thị bảng file ================= */
  function currentEntries() {
    if (state.mode === 'archive' && state.archive) return state.archive.entries;
    return state.staging.map((i) => ({
      path: i.path.replace(/\/$/, ''), size: i.size, packed: null,
      modified: i.modified, crc: '', encrypted: false, isDir: i.isDir
    }));
  }
  function visibleRows() {
    const entries = currentEntries();
    if (state.search) {
      const q = state.search.toLowerCase();
      return entries.filter((e) => !e.isDir && e.path.toLowerCase().includes(q))
        .map((e) => ({ ...e, name: e.path, rowPath: e.path }));
    }
    const dir = state.currentDir; // '' hoặc 'a/b/'
    const rows = new Map();
    for (const e of entries) {
      const p = e.path;
      if (dir && !p.startsWith(dir)) continue;
      const rest = p.slice(dir.length);
      if (!rest) continue;
      const seg = rest.split('/')[0];
      const isFolderRow = rest.includes('/') || e.isDir;
      const rowPath = dir + seg + (isFolderRow ? '/' : '');
      if (!rows.has(rowPath)) {
        rows.set(rowPath, {
          name: seg, rowPath, path: dir + seg, isDir: isFolderRow,
          size: 0, packed: isFolderRow ? null : e.packed,
          modified: e.modified, crc: isFolderRow ? '' : e.crc,
          encrypted: !!e.encrypted, count: 0
        });
      }
      const row = rows.get(rowPath);
      if (!e.isDir) {
        row.size += e.size || 0;
        if (isFolderRow && e.packed != null) row.packed = (row.packed || 0) + e.packed;
        row.count++;
        if (e.encrypted) row.encrypted = true;
      }
      if (e.modified && (!row.modified || e.modified > row.modified)) row.modified = e.modified;
    }
    let list = [...rows.values()];
    const key = state.sortKey, dirSign = state.sortAsc ? 1 : -1;
    list.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      let va, vb;
      if (key === 'size') { va = a.size; vb = b.size; }
      else if (key === 'packed') { va = a.packed || 0; vb = b.packed || 0; }
      else if (key === 'ratio') { va = a.size ? (a.packed || 0) / a.size : 0; vb = b.size ? (b.packed || 0) / b.size : 0; }
      else if (key === 'type') { va = typeOf(a.name, a.isDir); vb = typeOf(b.name, b.isDir); }
      else if (key === 'modified') { va = a.modified ? +a.modified : 0; vb = b.modified ? +b.modified : 0; }
      else { va = a.name.toLowerCase(); vb = b.name.toLowerCase(); }
      return (va < vb ? -1 : va > vb ? 1 : 0) * dirSign;
    });
    return list;
  }

  function render() {
    const rows = visibleRows();
    const tbody = $('fileRows');
    const entries = currentEntries();
    const fileCount = entries.filter((e) => !e.isDir).length;
    const totalSize = entries.filter((e) => !e.isDir).reduce((s, e) => s + (e.size || 0), 0);
    const totalPacked = entries.filter((e) => !e.isDir).reduce((s, e) => s + (e.packed || 0), 0);

    // đường dẫn
    if (state.mode === 'archive' && state.archive) {
      $('pathBox').textContent = '📦 ' + state.archive.name +
        (state.currentDir ? '  ›  ' + state.currentDir.replace(/\/$/, '').replace(/\//g, '  ›  ') : '');
      $('modeBadge').textContent = 'FILE NÉN · ' + state.archive.format.toUpperCase();
      $('modeBadge').classList.add('archive');
    } else {
      $('pathBox').textContent = 'Danh sách chờ nén' +
        (state.currentDir ? '  ›  ' + state.currentDir.replace(/\/$/, '').replace(/\//g, '  ›  ') : '');
      $('modeBadge').textContent = 'CHỜ NÉN';
      $('modeBadge').classList.remove('archive');
    }
    $('btnUp').disabled = !state.currentDir;

    // hàng bảng
    let html = '';
    if (state.currentDir && !state.search) {
      html += '<tr data-row=".." class="up-row"><td class="name"><span class="ico">📁</span>..</td>' +
        '<td class="num muted">&lt;Thư mục trên&gt;</td><td></td><td></td><td class="muted">Thư mục</td><td></td><td></td></tr>';
    }
    const VIRTUAL = rows.length > 400 && !document.body.classList.contains('view-icons');
    let viewRows = rows, topPad = 0, botPad = 0;
    if (VIRTUAL) {
      const scroller = document.querySelector('.table-scroll');
      const ROW_H = 38;
      const start = Math.max(0, Math.floor((scroller ? scroller.scrollTop : 0) / ROW_H) - 10);
      const count = Math.ceil(((scroller ? scroller.clientHeight : 600)) / ROW_H) + 25;
      viewRows = rows.slice(start, start + count);
      topPad = start * ROW_H;
      botPad = Math.max(0, (rows.length - start - viewRows.length) * ROW_H);
      state._virtualRows = rows;
    }
    if (topPad) html += '<tr class="spacer"><td colspan="7" style="height:' + topPad + 'px;padding:0;border:none"></td></tr>';
    html += viewRows.map((r) => {
      const ratio = r.packed != null && r.size ? Math.round((r.packed / r.size) * 100) + '%' : '—';
      return '<tr data-row="' + esc(r.rowPath) + '"' + (state.selected.has(r.rowPath) ? ' class="selected"' : '') + '>' +
        '<td class="name" title="' + esc(r.path) + '"><span class="ico">' + fileIcon(r.name, r.isDir) + '</span>' +
        esc(r.name) + (r.isDir && r.count ? ' <span class="badge">' + r.count + ' file</span>' : '') + '</td>' +
        '<td class="num">' + (r.isDir && !r.count ? '—' : fmtBytes(r.size)) + '</td>' +
        '<td class="num muted">' + (r.packed != null ? fmtBytes(r.packed) : '—') + '</td>' +
        '<td class="num muted">' + ratio + '</td>' +
        '<td class="muted">' + typeOf(r.name, r.isDir) + '</td>' +
        '<td class="date">' + fmtDate(r.modified) + '</td>' +
        '<td class="crc">' + (r.encrypted ? '🔒 ' : '') + esc(r.crc || '') + '</td></tr>';
    }).join('');
    if (botPad) html += '<tr class="spacer"><td colspan="7" style="height:' + botPad + 'px;padding:0;border:none"></td></tr>';
    tbody.innerHTML = html;
    $('emptyState').hidden = rows.length > 0 || !!state.currentDir;

    // mũi tên sắp xếp
    document.querySelectorAll('#fileTable thead th').forEach((th) => {
      const base = th.textContent.replace(/ [▲▼]$/, '');
      th.textContent = base + (th.dataset.sort === state.sortKey ? (state.sortAsc ? ' ▲' : ' ▼') : '');
    });

    // trạng thái + nút
    const selFiles = selectedEntries();
    const selSize = selFiles.reduce((s, e) => s + (e.size || 0), 0);
    if (state.mode === 'archive') {
      $('statusLeft').textContent = state.archive.name;
      $('statusMid').textContent = fileCount.toLocaleString('vi-VN') + ' file · gốc ' + fmtBytes(totalSize) +
        (totalPacked ? ' · đã nén ' + fmtBytes(totalPacked) : '') +
        (selFiles.length ? ' · đang chọn ' + selFiles.length + ' file (' + fmtBytes(selSize) + ')' : '');
    } else {
      $('statusLeft').textContent = fileCount ? 'Sẵn sàng nén' : 'Sẵn sàng';
      $('statusMid').textContent = fileCount
        ? fileCount.toLocaleString('vi-VN') + ' file chờ nén · tổng ' + fmtBytes(totalSize) +
          (selFiles.length ? ' · đang chọn ' + selFiles.length + ' file' : '')
        : 'Kéo thả file vào để bắt đầu';
    }
    const hasStaging = state.staging.some((i) => !i.isDir);
    const hasArchive = state.mode === 'archive' && !!state.archive;
    $('toolCompress').disabled = !hasStaging && !hasArchive;
    $('toolExtract').disabled = !hasArchive;
    $('toolTest').disabled = !hasArchive;
    $('toolInfo').disabled = !hasArchive;
    $('toolView').disabled = !(hasArchive && selFiles.length === 1);
    $('toolDelete').disabled = !state.selected.size;
    $('toolRepair').disabled = !hasArchive;
    $('toolScan').disabled = !(hasArchive || hasStaging);
    $('toolComment').disabled = !(hasArchive || hasStaging);
    renderTree(entries);
  }
  function renderTree(entries) {
    const folders = new Map(); // path/ -> số file
    let totalFiles = 0;
    for (const e of entries) {
      if (!e.isDir) totalFiles++;
      const parts = e.path.split('/');
      const depth = e.isDir ? parts.length : parts.length - 1;
      for (let i = 1; i <= depth; i++) {
        const fp = parts.slice(0, i).join('/') + '/';
        if (!folders.has(fp)) folders.set(fp, 0);
        if (!e.isDir) folders.set(fp, folders.get(fp) + 1);
      }
    }
    const rootLabel = state.mode === 'archive' && state.archive ? '📦 ' + state.archive.name : '🗜️ Danh sách chờ nén';
    let html = '<div class="tree-item' + (!state.currentDir ? ' active' : '') + '" data-tree="">' +
      '<span>' + esc(rootLabel) + '</span><span class="cnt">' + totalFiles + '</span></div>';
    for (const fp of [...folders.keys()].sort()) {
      const depth = fp.split('/').filter(Boolean).length;
      html += '<div class="tree-item' + (state.currentDir === fp ? ' active' : '') + '" data-tree="' + esc(fp) +
        '" style="padding-left:' + (9 + depth * 16) + 'px" title="' + esc(fp) + '">' +
        '<span>📁 ' + esc(baseName(fp)) + '</span><span class="cnt">' + folders.get(fp) + '</span></div>';
    }
    if (!folders.size && !totalFiles) {
      html += '<div class="tree-item" style="color:var(--muted);cursor:default">Chưa có thư mục nào</div>';
    }
    $('treeBody').innerHTML = html;
    $('treeBody').querySelectorAll('[data-tree]').forEach((el) => {
      el.addEventListener('click', () => {
        state.currentDir = el.dataset.tree;
        state.selected.clear();
        render();
      });
    });
  }

  function selectedEntries() {
    const entries = currentEntries().filter((e) => !e.isDir);
    if (!state.selected.size) return [];
    return entries.filter((e) =>
      state.selected.has(e.path) ||
      [...state.selected].some((s) => s.endsWith('/') && e.path.startsWith(s)));
  }

  // chọn hàng / mở thư mục
  $('fileRows').addEventListener('click', (ev) => {
    const tr = ev.target.closest('tr[data-row]');
    if (!tr) return;
    const row = tr.dataset.row;
    if (row === '..') return;
    if (ev.ctrlKey || ev.metaKey) {
      state.selected.has(row) ? state.selected.delete(row) : state.selected.add(row);
    } else if (ev.shiftKey && state._lastRow) {
      const rows = visibleRows().map((r) => r.rowPath);
      const a = rows.indexOf(state._lastRow), b = rows.indexOf(row);
      if (a >= 0 && b >= 0) {
        state.selected.clear();
        rows.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((r) => state.selected.add(r));
      }
    } else {
      state.selected.clear(); state.selected.add(row);
    }
    state._lastRow = row;
    render();
  });
  let virtualTick = false;
  document.querySelector('.table-scroll').addEventListener('scroll', () => {
    if (!state._virtualRows || state._virtualRows.length <= 400 || virtualTick) return;
    virtualTick = true;
    requestAnimationFrame(() => { virtualTick = false; render(); });
  });
  // kéo file từ trong kho nén ra ngoài (Chrome/Edge: DownloadURL)
  let dragCache = null;
  $('fileRows').addEventListener('mousedown', async (ev) => {
    const tr = ev.target.closest('tr[data-row]');
    dragCache = null;
    if (!tr || state.mode !== 'archive' || !state.archive) return;
    const entry = state.archive.entries.find((e) => e.path === tr.dataset.row && !e.isDir);
    if (!entry || entry.size > 100 * 1024 * 1024) return;
    try {
      const blob = await extractEntryBlob(entry, state._archivePassword || '');
      dragCache = { path: entry.path, url: URL.createObjectURL(blob), type: blob.type || 'application/octet-stream' };
    } catch (e) {}
  });
  $('fileRows').addEventListener('dragstart', (ev) => {
    const tr = ev.target.closest('tr[data-row]');
    if (!tr) return;
    if (dragCache && dragCache.path === tr.dataset.row) {
      ev.dataTransfer.setData('DownloadURL',
        dragCache.type + ':' + baseName(dragCache.path) + ':' + dragCache.url);
    }
    ev.dataTransfer.setData('text/plain', tr.dataset.row);
    ev.dataTransfer.effectAllowed = 'copy';
  });
  $('fileRows').addEventListener('dblclick', async (ev) => {
    const trD = ev.target.closest('tr[data-row]');
    if (trD && state.mode === 'archive' && state.archive) {
      const entry = state.archive.entries.find((e) => e.path === trD.dataset.row && !e.isDir);
      if (entry && isArchiveName(entry.path)) {
        showProgress('Đang mở file nén lồng nhau', baseName(entry.path) + '…', null);
        try {
          const blob = await extractEntryBlob(entry, state._archivePassword || '');
          hideProgress();
          await openArchive([{ name: baseName(entry.path), blob }], null);
          toast('📦 Đã mở file nén lồng nhau: ' + baseName(entry.path));
        } catch (err) {
          hideProgress();
          toast('Không mở được file nén lồng nhau: ' + (err.message || err), true);
        }
        return;
      }
    }
    const tr = ev.target.closest('tr[data-row]');
    if (!tr) return;
    const row = tr.dataset.row;
    if (row === '..') { goUp(); return; }
    if (row.endsWith('/')) {
      state.currentDir = row; state.selected.clear(); render();
    } else if (state.mode === 'archive') {
      state.selected.clear(); state.selected.add(row); render(); viewSelected();
    }
  });
  function goUp() {
    if (!state.currentDir) return;
    const parts = state.currentDir.replace(/\/$/, '').split('/');
    parts.pop();
    state.currentDir = parts.length ? parts.join('/') + '/' : '';
    state.selected.clear(); render();
  }
  $('btnUp').addEventListener('click', goUp);
  document.querySelectorAll('#fileTable thead th[data-sort]').forEach((th) => {
    th.addEventListener('click', () => {
      if (state.sortKey === th.dataset.sort) state.sortAsc = !state.sortAsc;
      else { state.sortKey = th.dataset.sort; state.sortAsc = true; }
      render();
    });
  });
  $('searchBox').addEventListener('input', (e) => { state.search = e.target.value.trim(); render(); });

  /* ================= thêm file chờ nén ================= */
  function addStaging(newItems) {
    if (state.mode === 'archive' && !state.syncCollecting) {
      // Đang mở file nén: thêm thẳng vào file nén (như WinRAR)
      addToArchive(newItems);
      return;
    }
    const seen = new Set(state.staging.map((i) => i.path.toLowerCase()));
    let added = 0, skipped = 0;
    for (const it of newItems) {
      const key = it.path.toLowerCase();
      if (seen.has(key)) { skipped++; continue; }
      seen.add(key); state.staging.push(it); added++;
    }
    if (skipped) toast('Đã bỏ qua ' + skipped + ' mục trùng đường dẫn trong danh sách.');
    if (added) toast('Đã thêm ' + newItems.filter((i) => !i.isDir).length + ' file vào danh sách chờ nén.');
    render();
  }
  function browserFileItem(file, path) {
    return { path: path || file.webkitRelativePath || file.name, size: file.size, isDir: false,
      modified: file.lastModified ? new Date(file.lastModified) : null,
      sourcePath: null, getBlob: async () => file };
  }
  function appFileItem(path, relPath, size, modified) {
    return { path: relPath, size: size || 0, isDir: false, modified: modified || null,
      sourcePath: path,
      getBlob: async () => new Blob([await Neutralino.filesystem.readBinaryFile(path)]) };
  }
  async function pickFilesApp() {
    const paths = await Neutralino.os.showOpenDialog('Chọn file', { multiSelections: true });
    const items = [];
    for (const p of paths || []) {
      let size = 0, modified = null;
      try { const st = await Neutralino.filesystem.getStats(p); size = st.size; modified = new Date(st.modifiedAt); } catch (e) {}
      items.push(appFileItem(p, baseName(p), size, modified));
    }
    return items;
  }
  async function pickFolderApp() {
    const root = await Neutralino.os.showFolderDialog('Chọn thư mục');
    if (!root) return [];
    const items = [];
    async function walk(dirPath, prefix) {
      const entries = await Neutralino.filesystem.readDirectory(dirPath);
      for (const e of entries) {
        if (e.entry === '.' || e.entry === '..') continue;
        const full = dirPath.replace(/[\\/]+$/, '') + '/' + e.entry;
        const rel = prefix + '/' + e.entry;
        if (/dir/i.test(e.type)) {
          items.push({ path: rel + '/', size: 0, isDir: true, modified: null, sourcePath: full, getBlob: async () => null });
          await walk(full, rel);
        } else {
          let size = 0, modified = null;
          try { const st = await Neutralino.filesystem.getStats(full); size = st.size; modified = new Date(st.modifiedAt); } catch (err) {}
          items.push(appFileItem(full, rel, size, modified));
        }
      }
    }
    const rootName = baseName(root);
    items.push({ path: rootName + '/', size: 0, isDir: true, modified: null, sourcePath: root, getBlob: async () => null });
    await walk(root, rootName);
    return items;
  }
  async function itemsFromDataTransfer(dt) {
    const items = [];
    const entries = [...(dt.items || [])].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (!entries.length) return [...dt.files].map((f) => browserFileItem(f));
    async function walkEntry(entry, prefix) {
      if (entry.isFile) {
        const file = await new Promise((res, rej) => entry.file(res, rej));
        items.push(browserFileItem(file, prefix + entry.name));
      } else if (entry.isDirectory) {
        items.push({ path: prefix + entry.name + '/', size: 0, isDir: true, modified: null, sourcePath: null, getBlob: async () => null });
        const reader = entry.createReader();
        let batch;
        do {
          batch = await new Promise((res, rej) => reader.readEntries(res, rej));
          for (const child of batch) await walkEntry(child, prefix + entry.name + '/');
        } while (batch.length);
      }
    }
    for (const e of entries) await walkEntry(e, '');
    return items;
  }

  /* ================= hộp thoại chung ================= */
  function showInfo(title, html, footHtml) {
    $('infoTitle').textContent = title;
    $('infoBody').innerHTML = html;
    $('infoFoot').innerHTML = footHtml || '<button class="btn primary" data-close>Đóng</button>';
    $('infoModal').hidden = false;
  }
  function closeInfo() { $('infoModal').hidden = true; }
  document.querySelectorAll('[data-close]').forEach((b) => {
    b.addEventListener('click', () => { b.closest('.modal-backdrop').hidden = true; });
  });
  // nút đóng tạo động trong infoFoot
  $('infoFoot').addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeInfo();
  });
  function promptPassword(title, message) {
    return new Promise((resolve) => {
      showInfo(title,
        '<p style="margin-bottom:14px;line-height:1.6">' + esc(message) + '</p>' +
        '<label class="field"><span>Mật khẩu</span>' +
        '<input type="password" id="promptPw" autocomplete="off" placeholder="Nhập mật khẩu…"></label>',
        '<button class="btn" id="promptCancel">Hủy</button>' +
        '<button class="btn primary" id="promptOk">Đồng ý</button>');
      const input = $('promptPw');
      input.focus();
      const done = (val) => { closeInfo(); resolve(val); };
      $('promptOk').addEventListener('click', () => done(input.value));
      $('promptCancel').addEventListener('click', () => done(null));
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value); });
    });
  }
  function confirmDialog(title, message, okLabel) {
    return new Promise((resolve) => {
      showInfo(title, '<p style="line-height:1.65">' + message + '</p>',
        '<button class="btn" id="cfCancel">Hủy</button>' +
        '<button class="btn primary" id="cfOk">' + esc(okLabel || 'Đồng ý') + '</button>');
      $('cfOk').addEventListener('click', () => { closeInfo(); resolve(true); });
      $('cfCancel').addEventListener('click', () => { closeInfo(); resolve(false); });
    });
  }

  /* ================= mở file nén ================= */
  function sortParts(parts) {
    const rank = (name) => {
      const m = /\.(?:z|r)?(\d{2,3})$/i.exec(name);
      if (m && !/\.zip$/i.test(name) && !/\.7z$/i.test(name) && !/\.rar$/i.test(name)) return Number(m[1]);
      return 9999; // phần chính (.zip/.7z/.rar) xếp cuối với ZIP chia nhỏ, đầu với 7z.001 xử lý riêng
    };
    return parts.slice().sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
  }
  function firstPartName(parts, format) {
    if (format === '7z') {
      const p001 = parts.find((p) => /\.001$/i.test(p.name));
      if (p001) return p001.name;
    }
    if (format === 'rar') {
      const part1 = parts.find((p) => /\.part0*1\.rar$/i.test(p.name)) ||
        parts.find((p) => /\.rar$/i.test(p.name));
      if (part1) return part1.name;
    }
    return sortParts(parts)[0].name;
  }

  async function openArchive(parts, sourcePath) {
    if (!parts.length) return;
    parts = sortParts(parts);
    const mainName = parts.find((p) => /\.(zip|7z|rar|tar|gz|tgz|bz2|xz|zst|iso|cab|jar|apk)$/i.test(p.name));
    const displayName = mainName ? mainName.name : parts[0].name;
    const format = archiveFormatOf(displayName);
    showProgress('Đang mở file nén', displayName + '…');
    await nextFrame();
    try {
      let entries = [], comment = '', header = {}, zipReader = null;
      if (format === 'zip') {
        zipReader = parts.length > 1 && parts.some((p) => /\.z\d+$/i.test(p.name))
          ? new zip.ZipReader(new zip.SplitDataReader(parts.map((p) => new zip.BlobReader(p.blob))))
          : new zip.ZipReader(new zip.BlobReader(parts[0].blob));
        const list = await zipReader.getEntries();
        comment = zipReader.comment && zipReader.comment.length ? new TextDecoder('utf-8').decode(zipReader.comment) : '';
        entries = list.map((e) => ({
          path: e.filename.replace(/\/$/, ''), size: e.uncompressedSize || 0,
          packed: e.compressedSize != null ? e.compressedSize : null,
          modified: e.lastModDate || null,
          crc: e.signature != null ? (e.signature >>> 0).toString(16).toUpperCase().padStart(8, '0') : '',
          encrypted: !!e.encrypted, isDir: !!e.directory, zipEntry: e
        }));
        header = { Type: 'ZIP', 'Physical Size': String(parts.reduce((s, p) => s + p.blob.size, 0)) };
      } else {
        let password = '';
        for (let attempt = 0; attempt < 3; attempt++) {
          const first = firstPartName(parts, format);
          const args = ['l', '-slt'];
          if (password) args.push('-p' + password);
          args.push('in/' + first);
          const res = await SevenEngine.run(
            parts.map((p) => ({ path: 'in/' + p.name, blob: p.blob })), [args]);
          if (res.code === 0) {
            entries = parseSltListing(res.log);
            header = parseArchiveHeader(res.log);
            break;
          }
          const needPw = /password|encrypted/i.test(res.log);
          if (needPw && attempt < 2) {
            hideProgress();
            const pw = await promptPassword('🔒 File nén có mật khẩu',
              'File nén này mã hóa cả tên file. Hãy nhập mật khẩu để xem danh sách bên trong.');
            if (pw == null) { toast('Đã hủy mở file nén.'); return; }
            password = pw;
            showProgress('Đang mở file nén', displayName + '…');
            await nextFrame();
            continue;
          }
          throw new Error(needPw ? 'Sai mật khẩu.' :
            'Không đọc được file nén. File có thể bị hỏng, thiếu phần, hoặc định dạng chưa hỗ trợ.');
        }
        state._archivePassword = password || '';
      }
      if (state.archive && state.archive.zipReader) {
        try { await state.archive.zipReader.close(); } catch (e) {}
      }
      state.archive = { name: displayName, parts, format, entries, comment, header,
        sourcePath: sourcePath || null, zipReader };
      state.mode = 'archive';
      state.currentDir = ''; state.selected.clear(); state.search = ''; $('searchBox').value = '';
      render();
      const fc = entries.filter((e) => !e.isDir).length;
      toast('Đã mở ' + displayName + ': ' + fc.toLocaleString('vi-VN') + ' file' +
        (parts.length > 1 ? ' (' + parts.length + ' phần)' : ''));
      addHistory('Mở', displayName, fc + ' file · ' + format.toUpperCase());
    } catch (err) {
      console.error(err);
      toast(err.message || 'Không mở được file nén.', true);
    } finally { hideProgress(); }
  }

  async function pickArchiveApp() {
    const paths = await Neutralino.os.showOpenDialog(
      'Mở file nén (chọn tất cả các phần nếu file bị chia nhỏ)', {
        multiSelections: true,
        filters: [{ name: 'File nén', extensions: ['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'iso', 'cab', '001', 'z01'] },
          { name: 'Tất cả file', extensions: ['*'] }]
      });
    const parts = [];
    for (const p of paths || []) {
      parts.push({ name: baseName(p), blob: new Blob([await Neutralino.filesystem.readBinaryFile(p)]) });
    }
    return { parts, sourcePath: paths && paths.length === 1 ? paths[0] : null };
  }

  /* ================= hồ sơ nén ================= */
  const PRESET_PROFILES = [
    { name: 'Mặc định — ZIP thường', format: 'zip', level: 5, split: 0, solid: false, encryptNames: false },
    { name: 'Gửi Zalo / email — ZIP chia 10 MB', format: 'zip', level: 5, split: 10485760, solid: false, encryptNames: false },
    { name: 'Lưu trữ hồ sơ — 7Z nén tốt nhất', format: '7z', level: 9, split: 0, solid: true, encryptNames: false },
    { name: 'Bảo mật cao — 7Z mật khẩu + ẩn tên file', format: '7z', level: 7, split: 0, solid: true, encryptNames: true },
    { name: 'Đóng gói nhanh — ZIP không nén', format: 'zip', level: 0, split: 0, solid: false, encryptNames: false },
    { name: '⚡ Siêu tốc — ZIP nhanh nhất', format: 'zip', level: 1, split: 0, solid: false, encryptNames: false },
    { name: '⚡ Nhanh mà nhỏ — 7Z mức 1', format: '7z', level: 1, split: 0, solid: true, encryptNames: false },
    { name: '🏆 Nhỏ nhất — 7Z tối đa (chậm)', format: '7z', level: 9, split: 0, solid: true, encryptNames: false, dict: 128 }
  ];
  function loadProfiles() {
    let custom = [];
    try { custom = JSON.parse(localStorage.getItem('qba-profiles') || '[]'); } catch (e) {}
    return [...PRESET_PROFILES, ...custom.map((p) => ({ ...p, custom: true }))];
  }
  function fillProfileSelect() {
    const sel = $('cProfile');
    sel.innerHTML = loadProfiles().map((p, i) =>
      '<option value="' + i + '">' + esc(p.name) + '</option>').join('');
  }
  function applyProfile(p) {
    document.querySelectorAll('input[name=cFormat]').forEach((r) => { r.checked = r.value === p.format; });
    $('cLevel').value = String(p.level);
    $('cSplit').value = String(p.split || 0);
    $('cSolid').checked = !!p.solid;
    if (p.dict != null) $('cDict').value = String(p.dict);
    $('cEncryptNames').checked = !!p.encryptNames;
    syncCompressForm();
  }

  /* ================= hộp thoại nén ================= */
  const FORMAT_INFO = {
    zip: { ext: '.zip', hint: 'ZIP: phổ biến nhất, máy nào cũng mở được. Mật khẩu AES-256, tên file vẫn nhìn thấy được.' },
    '7z': { ext: '.7z', hint: '7Z: nén nhỏ hơn ZIP, mật khẩu AES-256 và ẩn được cả tên file. Máy nhận cần phần mềm đọc 7Z (Zip by LeeTrung, 7-Zip, WinRAR).' },
    targz: { ext: '.tar.gz', hint: 'TAR.GZ: quen thuộc với máy chủ/Linux. Không đặt mật khẩu, không chia nhỏ.' },
    tarbz2: { ext: '.tar.bz2', hint: 'TAR.BZ2: nén nhỏ hơn GZ, chậm hơn. Không đặt mật khẩu, không chia nhỏ.' },
    tarxz: { ext: '.tar.xz', hint: 'TAR.XZ: nén rất nhỏ (LZMA), chậm nhất. Không đặt mật khẩu, không chia nhỏ.' },
    tar: { ext: '.tar', hint: 'TAR: chỉ đóng gói, không nén. Không đặt mật khẩu, không chia nhỏ.' },
    sfx: { ext: '.html', hint: 'Tự giải nén: tạo 1 file .html, người nhận chỉ cần mở bằng trình duyệt là lấy được file, không cần cài phần mềm. Không đặt mật khẩu.' }
  };
  function compressFormat() {
    return document.querySelector('input[name=cFormat]:checked').value;
  }
  function syncCompressForm() {
    const f = compressFormat();
    $('cExt').textContent = FORMAT_INFO[f].ext;
    $('cFormatHint').textContent = FORMAT_INFO[f].hint;
    const noPassword = f.startsWith('tar') || f === 'sfx';
    $('cPassword').disabled = $('cPassword2').disabled = noPassword;
    $('cEncryptNames').disabled = f !== '7z';
    $('cSolid').disabled = f !== '7z';
    $('cSplit').disabled = f.startsWith('tar') || f === 'sfx';
    $('cCodec').disabled = $('cDict').disabled = $('cSolidBlock').disabled = $('cFilter').disabled = f !== '7z';
    $('cComment').disabled = f !== 'zip';
    checkCompressPassword();
    // lọc loại trừ + chế độ đường dẫn
    const excludePats = $('cExclude').value.split(/[;,]/).map((x) => x.trim()).filter(Boolean)
      .map((pat) => new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i'));
    let items = state.staging.filter((it) =>
      !excludePats.some((re) => re.test(baseName(it.path)) || re.test(it.path)));
    if ($('cPathMode').value === 'none') {
      const seen = new Map();
      items = items.filter((i) => !i.isDir).map((it) => {
        let bn = baseName(it.path);
        const n = (seen.get(bn) || 0) + 1; seen.set(bn, n);
        if (n > 1) bn = bn.replace(/(\.[^.]+)?$/, ' (' + n + ')$1');
        return Object.assign({}, it, { path: bn });
      });
    }
    const files = items.filter((i) => !i.isDir);
    if (!files.length) { toast('Không còn file nào sau khi loại trừ theo mẫu.', true); return; }
    const total = files.reduce((s, i) => s + (i.size || 0), 0);
    const perFile = $('cPerFile').checked && format !== 'sfx';
    const adv = { codec: $('cCodec').value,
      dictMb: Number($('cDict').value) || (format === '7z'
        ? Math.min(128, Math.max(16, (navigator.deviceMemory || 4) * 16)) : 0),
      solidBlock: $('cSolidBlock').value, filter: $('cFilter').value };
    const mediaExts = ['jpg','jpeg','png','mp4','mkv','mp3','zip','7z','rar','gz'];
    const mediaSize = files.filter((i) => mediaExts.includes(extOf(i.path)))
      .reduce((sum, i) => sum + (i.size || 0), 0);
    const smart = total && mediaSize / total > 0.7
      ? '<br>💡 <b>Gợi ý thông minh:</b> phần lớn dung lượng là ảnh/video/file đã nén — chọn mức “Lưu trữ” hoặc “Nhanh” để đỡ tốn thời gian, dung lượng gần như không đổi.'
      : (files.length >= 20
        ? '<br>💡 <b>Gợi ý thông minh:</b> nhiều file nhỏ — định dạng 7Z + nén đặc (solid) thường cho dung lượng nhỏ nhất.'
        : '');
    $('cSummary').innerHTML = 'Sẽ nén <b>' + files.length.toLocaleString('vi-VN') + ' file</b> · tổng dung lượng gốc <b>' +
      fmtBytes(total) + '</b>' + (state.selected.size
        ? ' · (đang chọn ' + selectedEntries().length + ' file trong danh sách — nén toàn bộ danh sách chờ)'
        : '') + smart;
  }
  function checkCompressPassword() {
    const bad = $('cPassword').value !== $('cPassword2').value;
    $('cPwWarn').hidden = !bad;
    return !bad;
  }
  function openCompressDialog() {
    const files = state.staging.filter((i) => !i.isDir);
    if (!files.length) {
      toast(state.mode === 'archive'
        ? 'Đang mở file nén. Muốn nén file mới, hãy kéo thả file vào danh sách chờ trước (đóng file nén ở menu Tệp).'
        : 'Chưa có file nào để nén. Hãy kéo thả file/thư mục vào cửa sổ trước.', true);
      return;
    }
    if (state.mode === 'archive') closeArchive();
    if (!$('cName').value.trim()) {
      const root = files[0].path.split('/')[0];
      $('cName').value = root.replace(/\.[^.]+$/, '') || 'file-nen';
    }
    fillProfileSelect();
    syncCompressForm();
    $('compressModal').hidden = false;
    $('cName').focus(); $('cName').select();
  }
  function closeArchive() {
    if (state.archive && state.archive.zipReader) {
      state.archive.zipReader.close().catch(() => {});
    }
    state.archive = null; state.mode = 'staging';
    state.currentDir = ''; state.selected.clear();
    render();
  }
  document.querySelectorAll('input[name=cFormat]').forEach((r) =>
    r.addEventListener('change', syncCompressForm));
  $('cPassword').addEventListener('input', checkCompressPassword);
  $('cPassword2').addEventListener('input', checkCompressPassword);
  $('cShowPw').addEventListener('change', (e) => {
    $('cPassword').type = $('cPassword2').type = e.target.checked ? 'text' : 'password';
  });
  $('cProfile').addEventListener('change', (e) => {
    const p = loadProfiles()[Number(e.target.value)];
    if (p) applyProfile(p);
  });
  $('btnSaveProfile').addEventListener('click', async () => {
    const name = await promptText('Lưu hồ sơ nén', 'Đặt tên cho cấu hình nén hiện tại để dùng lại lần sau:', 'Hồ sơ của tôi');
    if (!name) return;
    let custom = [];
    try { custom = JSON.parse(localStorage.getItem('qba-profiles') || '[]'); } catch (e) {}
    custom.push({ name, format: compressFormat(), level: Number($('cLevel').value),
      split: Number($('cSplit').value), solid: $('cSolid').checked, encryptNames: $('cEncryptNames').checked });
    try { localStorage.setItem('qba-profiles', JSON.stringify(custom)); } catch (e) {}
    fillProfileSelect();
    $('cProfile').value = String(loadProfiles().length - 1);
    toast('Đã lưu hồ sơ nén “' + name + '”.');
  });
  function promptText(title, message, placeholder) {
    return new Promise((resolve) => {
      showInfo(title,
        '<p style="margin-bottom:14px;line-height:1.6">' + esc(message) + '</p>' +
        '<label class="field"><span>Tên</span><input type="text" id="promptText" placeholder="' + esc(placeholder || '') + '"></label>',
        '<button class="btn" id="ptCancel">Hủy</button><button class="btn primary" id="ptOk">Lưu</button>');
      const input = $('promptText'); input.focus();
      $('ptOk').addEventListener('click', () => { const v = input.value.trim(); closeInfo(); resolve(v || null); });
      $('ptCancel').addEventListener('click', () => { closeInfo(); resolve(null); });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('ptOk').click(); });
    });
  }

  /* ---- tạo file nén theo định dạng ---- */
  async function buildZipArchive(name, level, split, password, comment, onProgress, items) {
    items = items || state.staging;
    const files = items.filter((i) => !i.isDir);
    const total = files.reduce((s, i) => s + (i.size || 0), 0);
    const opts = { level: Math.min(9, level), bufferedWrite: true };
    if (password) { opts.password = password; opts.encryptionStrength = 3; }
    let partWriters = null, writer;
    if (split > 0) {
      partWriters = [];
      async function* gen() {
        for (;;) { const w = new zip.BlobWriter('application/octet-stream'); partWriters.push(w); yield w; }
      }
      writer = new zip.ZipWriter(new zip.SplitDataWriter(gen(), split), opts);
    } else {
      writer = new zip.ZipWriter(new zip.BlobWriter('application/zip'), opts);
    }
    let done = 0;
    const addOne = async (it) => {
      if (it.isDir) { await writer.add(it.path); return; }
      const blob = await it.getBlob();
      throwIfCancelled();
      const mediaExts = ['jpg','jpeg','png','gif','webp','mp4','mkv','avi','mov','mp3','aac','zip','7z','rar','gz','xz','docx','xlsx','pptx'];
      await writer.add(it.path, new zip.BlobReader(blob), {
        lastModDate: it.modified || undefined,
        level: mediaExts.includes(extOf(it.path)) ? 0 : undefined,
        signal: currentJob ? currentJob.abort.signal : undefined
      });
      done += it.size || blob.size;
      onProgress(total ? (done / total) * 100 : 100, baseName(it.path));
    };
    // nén song song nhiều file cùng lúc (thứ tự trong file nén vẫn giữ nguyên)
    const CONC = Math.min(8, Math.max(2, navigator.hardwareConcurrency || 4));
    let idx = 0;
    const workers = Array.from({ length: Math.min(CONC, items.length) }, async () => {
      while (idx < items.length) { const it = items[idx++]; await addOne(it); }
    });
    await Promise.all(workers);
    const result = await writer.close(comment ? new TextEncoder().encode(comment) : undefined);
    if (split > 0) {
      const blobs = [];
      for (const w of partWriters) {
        try { const b = await w.getData(); if (b && b.size) blobs.push(b); } catch (e) {}
      }
      return blobs.map((blob, i) => ({
        blob,
        name: blobs.length === 1 ? name + '.zip'
          : (i < blobs.length - 1 ? name + '.z' + String(i + 1).padStart(2, '0') : name + '.zip')
      }));
    }
    return [{ name: name + '.zip', blob: result }];
  }

  async function build7zArchive(name, format, level, split, password, solid, encryptNames, onProgress, items, adv) {
    items = items || state.staging; adv = adv || {};
    const inputs = [];
    const roots = new Set();
    for (const it of items) {
      roots.add(it.path.replace(/\/$/, '').split('/')[0]);
      if (!it.isDir) inputs.push({ path: 'in/' + it.path, blob: await it.getBlob() });
    }
    const rootArgs = [...roots];
    let argsList, collectFilter = null;
    if (format === '7z') {
      const args = ['a', '-t7z', '-mx=' + level];
      if (level >= 9) args.push('-mfb=273');
      const codec = adv.codec || 'lzma2';
      if (codec === 'ppmd') {
        args.push('-m0=PPMd');
        if (adv.dictMb) args.push('-mmem=' + adv.dictMb + 'm');
      } else if (codec === 'copy') {
        args.push('-m0=Copy');
      } else {
        args.push('-m0=LZMA2');
        if (adv.dictMb) args.push('-md=' + adv.dictMb + 'm');
      }
      const solidBlock = adv.solidBlock || (solid ? 'on' : 'off');
      args.push('-ms=' + solidBlock);
      if (adv.filter && adv.filter !== 'auto' && adv.filter !== 'off') {
        args.push('-mf=' + (adv.filter === 'bcj' ? 'BCJ' : 'Delta'));
      }
      if (split > 0) args.push('-v' + split + 'b');
      if (password) { args.push('-p' + password); if (encryptNames) args.push('-mhe=on'); }
      args.push('../out/' + name + '.7z', ...rootArgs);
      argsList = [args];
    } else { // họ TAR: đóng TAR rồi nén lớp ngoài
      const tarMap = { targz: ['gzip', '.tar.gz'], tarbz2: ['bzip2', '.tar.bz2'],
        tarxz: ['xz', '.tar.xz'], tar: [null, '.tar'] };
      const [outer, ext] = tarMap[format] || tarMap.targz;
      argsList = [['a', '-ttar', '../out/' + name + '.tar', ...rootArgs]];
      if (outer) {
        argsList.push(['a', '-t' + outer, '-mx=' + Math.min(9, Math.max(1, level)),
          '../out/' + name + ext, '../out/' + name + '.tar']);
        collectFilter = '\\' + ext.replace('.', '\\.') + '$';
      }
    }
    const res = await SevenEngine.run(inputs, argsList, {
      chdir: '/job/in', collectDir: '/job/out', collectFilter,
      onProgress: (pct) => onProgress(pct, '')
    });
    if (res.code !== 0 || !res.outputs.length) {
      throw new Error('Nén thất bại. ' + (res.error || 'Động cơ nén báo lỗi.'));
    }
    return res.outputs
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((o) => ({ name: baseName(o.path), blob: o.blob }));
  }

  function sfxHtmlTemplate(archiveName, base64) {
    // File tự giải nén: chứa dữ liệu ZIP (không mật khẩu) + trình giải nén tối giản
    const script = `
      const B64=${JSON.stringify(base64)};
      function bytes(){const s=atob(B64);const u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u;}
      async function entries(){
        const u=bytes(),dv=new DataView(u.buffer);
        let eocd=-1;for(let i=u.length-22;i>=0;i--){if(dv.getUint32(i,true)===0x06054b50){eocd=i;break;}}
        if(eocd<0)throw new Error('Dữ liệu hỏng');
        const count=dv.getUint16(eocd+10,true);let off=dv.getUint32(eocd+16,true);const list=[];
        const dec=new TextDecoder('utf-8');
        for(let n=0;n<count;n++){
          const method=dv.getUint16(off+10,true),csize=dv.getUint32(off+20,true),
            nlen=dv.getUint16(off+28,true),elen=dv.getUint16(off+30,true),clen=dv.getUint16(off+32,true),
            lho=dv.getUint32(off+42,true);
          const name=dec.decode(u.slice(off+46,off+46+nlen));
          list.push({name,method,csize,lho});off+=46+nlen+elen+clen;
        }
        return {u,dv,list};
      }
      async function extractOne(u,dv,e){
        const nlen=dv.getUint16(e.lho+26,true),elen=dv.getUint16(e.lho+28,true);
        const start=e.lho+30+nlen+elen;const data=u.slice(start,start+e.csize);
        if(e.method===0)return new Blob([data]);
        const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return await new Response(stream).blob();
      }
      async function main(){
        const {u,dv,list}=await entries();
        const files=list.filter(e=>!e.name.endsWith('/'));
        document.getElementById('info').textContent=files.length+' file trong gói này';
        document.getElementById('list').innerHTML=files.map(e=>'<li>'+e.name.replace(/</g,'&lt;')+'</li>').join('');
        document.getElementById('btn').onclick=async()=>{
          const btn=document.getElementById('btn');btn.disabled=true;
          try{
            if(window.showDirectoryPicker){
              const root=await showDirectoryPicker({mode:'readwrite'});
              for(const e of files){
                const segs=e.name.split('/').filter(Boolean);let dir=root;
                for(const s of segs.slice(0,-1))dir=await dir.getDirectoryHandle(s,{create:true});
                const fh=await dir.getFileHandle(segs[segs.length-1],{create:true});
                const ws=await fh.createWritable();await ws.write(await extractOne(u,dv,e));await ws.close();
                btn.textContent='Đang giải nén: '+e.name;
              }
              btn.textContent='✔ Đã giải nén xong';
            }else{
              for(const e of files){
                const blob=await extractOne(u,dv,e);const a=document.createElement('a');
                a.href=URL.createObjectURL(blob);a.download=e.name.split('/').pop();a.click();
                await new Promise(r=>setTimeout(r,400));
              }
              btn.textContent='✔ Đã tải xuống các file';
            }
          }catch(err){btn.disabled=false;btn.textContent='Giải nén ngay';if(err.name!=='AbortError')alert('Lỗi: '+err.message);}
        };
      }
      main().catch(e=>{document.getElementById('info').textContent='Lỗi đọc gói: '+e.message;});
    `;
    return '<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + esc(archiveName) + ' — Gói tự giải nén</title>' +
      '<style>body{font-family:"Segoe UI",system-ui,sans-serif;background:#f4f1e8;color:#1d2a24;' +
      'display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:18px}' +
      '.card{background:#fffdf7;border:1px solid #e2ddcf;border-radius:18px;max-width:560px;width:100%;' +
      'padding:34px;box-shadow:0 18px 44px rgba(6,57,42,.16);text-align:center}' +
      'h1{color:#06392a;font-size:23px;margin:10px 0 6px;word-break:break-all}' +
      '.sub{color:#6b7a71;margin-bottom:18px}ul{text-align:left;max-height:240px;overflow:auto;' +
      'background:#fff;border:1px solid #e2ddcf;border-radius:12px;padding:14px 14px 14px 36px;line-height:1.7}' +
      'button{background:linear-gradient(180deg,#0e5c44,#0a4a36);color:#fff;border:none;font-size:17px;' +
      'font-weight:700;padding:15px 36px;border-radius:13px;cursor:pointer;margin-top:8px}' +
      'button:disabled{opacity:.55}.foot{color:#9db8aa;font-size:12.5px;margin-top:20px}</style></head>' +
      '<body><div class="card"><div style="font-size:52px">📦</div>' +
      '<h1>' + esc(archiveName) + '</h1><div class="sub" id="info">Đang đọc gói…</div>' +
      '<ul id="list"></ul><button id="btn">📤 Giải nén ngay</button>' +
      '<div class="foot">Gói tự giải nén tạo bởi Zip by LeeTrung · Mở bằng Chrome/Edge để chọn thư mục đích</div>' +
      '</div><script>' + script + '<\/script></body></html>';
  }
  async function blobToBase64(blob) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 32768) {
      s += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
    }
    return btoa(s);
  }

  async function saveParts(parts, suggestedName) {
    if (IS_APP) {
      const ext = extOf(suggestedName) || 'zip';
      const savePath = await Neutralino.os.showSaveDialog('Lưu file nén', {
        defaultPath: suggestedName,
        filters: [{ name: 'File nén', extensions: [ext] }, { name: 'Tất cả file', extensions: ['*'] }]
      });
      if (!savePath) return null;
      const dir = savePath.replace(/[\\/][^\\/]*$/, '');
      const chosenBase = baseName(savePath);
      for (const p of parts) {
        // giữ hậu tố phần (.z01, .7z.001…) nhưng đổi tên gốc theo nơi người dùng chọn
        let finalName = p.name;
        if (parts.length === 1) finalName = chosenBase;
        else {
          const origBase = parts[parts.length - 1].name.replace(/\.(zip|7z)$/i, '');
          const chosenRoot = chosenBase.replace(/\.(zip|7z)$/i, '');
          finalName = p.name.replace(origBase, chosenRoot);
        }
        await Neutralino.filesystem.writeBinaryFile(dir + '/' + finalName, await p.blob.arrayBuffer());
      }
      return savePath;
    }
    for (let i = 0; i < parts.length; i++) {
      downloadBlob(parts[i].blob, parts[i].name);
      if (parts.length > 1) await new Promise((r) => setTimeout(r, 450));
    }
    return suggestedName;
  }

  $('btnDoCompress').addEventListener('click', async () => {
    if (!checkCompressPassword()) { toast('Mật khẩu hai lần nhập chưa khớp nhau.', true); return; }
    const format = compressFormat();
    let name = ($('cName').value.trim() || 'file-nen')
      .replace(/[\\/:*?"<>|]/g, '-').replace(/\.(zip|7z|tar\.gz|html)$/i, '');
    if ($('cTimestamp').checked) {
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      name += '_' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
        '-' + pad(d.getHours()) + pad(d.getMinutes());
    }
    const level = Number($('cLevel').value);
    const split = Number($('cSplit').value);
    const password = $('cPassword').disabled ? '' : $('cPassword').value;
    // lọc loại trừ + chế độ đường dẫn
    const excludePats = $('cExclude').value.split(/[;,]/).map((x) => x.trim()).filter(Boolean)
      .map((pat) => new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i'));
    let items = state.staging.filter((it) =>
      !excludePats.some((re) => re.test(baseName(it.path)) || re.test(it.path)));
    if ($('cPathMode').value === 'none') {
      const seen = new Map();
      items = items.filter((i) => !i.isDir).map((it) => {
        let bn = baseName(it.path);
        const n = (seen.get(bn) || 0) + 1; seen.set(bn, n);
        if (n > 1) bn = bn.replace(/(\.[^.]+)?$/, ' (' + n + ')$1');
        return Object.assign({}, it, { path: bn });
      });
    }
    const files = items.filter((i) => !i.isDir);
    if (!files.length) { toast('Không còn file nào sau khi loại trừ theo mẫu.', true); return; }
    const total = files.reduce((s, i) => s + (i.size || 0), 0);
    const perFile = $('cPerFile').checked && format !== 'sfx';
    const adv = { codec: $('cCodec').value,
      dictMb: Number($('cDict').value) || (format === '7z'
        ? Math.min(128, Math.max(16, (navigator.deviceMemory || 4) * 16)) : 0),
      solidBlock: $('cSolidBlock').value, filter: $('cFilter').value };
    $('compressModal').hidden = true;
    showProgress('Đang nén', 'Chuẩn bị…', 0);
    await nextFrame();
    const t0 = performance.now();
    try {
      const onProgress = (pct, fileName) => showProgress('Đang nén',
        (fileName ? fileName + ' — ' : '') + (pct != null ? Math.round(pct) + '%' : 'đang xử lý…'), pct);
      const buildOne = async (arcName, arcItems) => {
        if (format === 'zip') {
          return buildZipArchive(arcName, level, perFile ? 0 : split, password,
            $('cComment').value.trim(), onProgress, arcItems);
        }
        if (format === 'sfx') {
          const zipParts = await buildZipArchive(arcName, level, 0, '', '', onProgress, arcItems);
          showProgress('Đang tạo gói tự giải nén', 'Đóng gói dữ liệu…', null);
          const html = sfxHtmlTemplate(arcName, await blobToBase64(zipParts[0].blob));
          return [{ name: arcName + '.html', blob: new Blob([html], { type: 'text/html' }) }];
        }
        return build7zArchive(arcName, format, level, perFile ? 0 : split, password,
          $('cSolid').checked, $('cEncryptNames').checked, onProgress, arcItems, adv);
      };
      let parts = null, nativeResult = null;
      const nativeEligible = IS_APP && !perFile && format !== 'sfx' &&
        items.length === state.staging.length && $('cPathMode').value === 'relative' &&
        !$('cComment').value.trim() && items.every((i) => i.sourcePath);
      if (nativeEligible && await detectNativeEngine()) {
        showProgress('Đang nén bằng động cơ gốc (đa luồng)', 'Chuẩn bị…', null);
        nativeResult = await nativeCompress(name, format, level, split, password, items, adv, onProgress);
        if (nativeResult && nativeResult.cancelled) {
          hideProgress(); toast('Đã hủy lưu file nén.'); return;
        }
        if (!nativeResult) nativeResult = null;
      }
      if (nativeResult) {
        parts = [];
      } else if (perFile) {
        parts = [];
        for (let i = 0; i < files.length; i++) {
          const arcName = files[i].path.split('/').pop().replace(/\.[^.]+$/, '') || 'file';
          showProgress('Đang nén từng file', (i + 1) + '/' + files.length + ': ' + arcName,
            i / files.length * 100);
          parts.push(...await buildOne(arcName, [files[i]]));
        }
      } else {
        parts = await buildOne(name, items);
      }
      const outSize = nativeResult ? nativeResult.outSize
        : parts.reduce((s, p) => s + p.blob.size, 0);
      const saved = nativeResult ? nativeResult.saved
        : await saveParts(parts, parts[parts.length - 1].name);
      hideProgress();
      if (!saved) { toast('Đã hủy lưu file nén.'); return; }
      if ($('cSha').checked && !nativeResult) {
        const lines = [];
        for (const p of parts) lines.push((await sha256Hex(p.blob)) + '  ' + p.name);
        const shaBlob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain' });
        if (IS_APP) {
          const dir = saved.replace(/[\\/][^\\/]*$/, '');
          await Neutralino.filesystem.writeBinaryFile(dir + '/' + name + '.sha256', await shaBlob.arrayBuffer());
        } else downloadBlob(shaBlob, name + '.sha256');
      }
      const ratio = total ? Math.round((1 - outSize / total) * 100) : 0;
      const secs = ((performance.now() - t0) / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
      toast('✅ Nén xong ' + (nativeResult ? 'bằng động cơ gốc đa luồng · ' : '') +
        ((nativeResult ? nativeResult.partsCount : parts.length) > 1
          ? (nativeResult ? nativeResult.partsCount : parts.length) + ' phần · ' : '') +
        fmtBytes(total) + ' → ' + fmtBytes(outSize) +
        (ratio > 0 ? ' (nhỏ hơn ' + ratio + '%)' : '') + ' · ' + secs + ' giây' +
        (password ? ' · 🔒 có mật khẩu' : ''));
      addHistory('Nén', nativeResult ? saved.split(/[\\/]/).pop()
        : (parts.length > 1 ? name + ' (' + parts.length + ' phần)' : parts[0].name),
        format.toUpperCase() + ' · ' + files.length + ' file · ' + fmtBytes(total) + ' → ' + fmtBytes(outSize) +
        (password ? ' · có mật khẩu' : ''));
      if ($('cDeleteAfter').checked) {
        if (IS_APP) {
          let removed = 0;
          for (const it of files) {
            if (it.sourcePath) {
              try { await Neutralino.filesystem.remove(it.sourcePath); removed++; } catch (e) {}
            }
          }
          if (removed) toast('Đã xóa ' + removed + ' file gốc sau khi nén.');
        } else {
          toast('Xóa file gốc sau khi nén chỉ thực hiện được trong bản .exe.', true);
        }
      }
      // mở luôn file vừa nén để kiểm tra như WinRAR
      if (!perFile && format !== 'sfx' && !nativeResult) {
        state._archivePassword = password;
        await openArchive(parts.map((p) => ({ name: p.name, blob: p.blob })),
          IS_APP && parts.length === 1 ? saved : null);
        if ($('cTestAfter').checked) await testArchive();
      } else if ($('cTestAfter').checked && perFile) {
        toast('Đã nén ' + parts.length + ' file nén riêng lẻ.');
      }
    } catch (err) {
      console.error(err);
      hideProgress();
      toast(err.message || 'Nén thất bại.', true);
    }
  });

  /* ================= giải nén ================= */
  function safeEntryPath(filename) {
    return filename.replace(/\\/g, '/').split('/')
      .filter((seg) => seg && seg !== '.' && seg !== '..').join('/');
  }
  function openExtractDialog() {
    if (state.mode !== 'archive' || !state.archive) {
      toast('Hãy mở một file nén trước (kéo thả file .zip/.7z/.rar vào cửa sổ, hoặc menu Tệp → Mở).', true);
      return;
    }
    const sel = selectedEntries();
    const all = state.archive.entries.filter((e) => !e.isDir);
    const target = sel.length ? sel : all;
    const total = target.reduce((s, e) => s + (e.size || 0), 0);
    $('xSummary').innerHTML = 'Giải nén <b>' + target.length.toLocaleString('vi-VN') + ' file</b> (' +
      fmtBytes(total) + ') từ <b>' + esc(state.archive.name) + '</b>' +
      (sel.length ? ' — chỉ những file đang chọn.' : ' — toàn bộ file nén.');
    $('xDestHint').textContent = IS_APP
      ? 'Bấm “Giải nén ngay”, phần mềm sẽ hỏi thư mục đích.'
      : (window.showDirectoryPicker
        ? 'Bấm “Giải nén ngay”, trình duyệt sẽ hỏi thư mục đích (Chrome/Edge).'
        : 'Trình duyệt này không chọn được thư mục đích, file sẽ tải xuống thư mục Downloads.');
    if (state._archivePassword) $('xPassword').value = state._archivePassword;
    $('extractModal').hidden = false;
  }
  $('xShowPw').addEventListener('change', (e) => {
    $('xPassword').type = e.target.checked ? 'text' : 'password';
  });

  async function checkDiskSpace(neededBytes) {
    try {
      if (IS_APP) {
        const res = await Neutralino.os.execCommand(
          'powershell -NoProfile -Command "(Get-PSDrive C).Free"');
        const free = Number(String((res && res.stdOut) || '').trim());
        if (free > 0 && neededBytes > free) {
          return confirmDialog('⚠️ Dung lượng đĩa không đủ',
            'Cần khoảng <b>' + fmtBytes(neededBytes) + '</b> nhưng ổ hệ thống chỉ còn trống <b>' +
            fmtBytes(free) + '</b>. Vẫn tiếp tục?', 'Vẫn tiếp tục');
        }
        return true;
      }
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        if (est.quota && neededBytes > est.quota - (est.usage || 0)) {
          return confirmDialog('⚠️ Dung lượng trống có thể không đủ',
            'Cần khoảng <b>' + fmtBytes(neededBytes) + '</b>. Vẫn tiếp tục?', 'Vẫn tiếp tục');
        }
      }
    } catch (e) {}
    return true;
  }
  async function makeWriter(mode) {
    // trả về async (relPath, blob) => 'written'|'skipped'
    if (IS_APP) {
      let dest = '';
      try { dest = localStorage.getItem('qba-fav-dest') || ''; } catch (e) {}
      if (dest) {
        try { await Neutralino.filesystem.getStats(dest); }
        catch (e) { dest = ''; }
      }
      if (!dest) dest = await Neutralino.os.showFolderDialog('Chọn thư mục để giải nén vào');
      if (!dest) return null;
      const ensured = new Set();
      async function ensureDir(dirPath) {
        if (ensured.has(dirPath)) return;
        const parent = dirPath.replace(/[\\/][^\\/]*$/, '');
        if (parent && parent !== dirPath && parent.length >= dest.length) await ensureDir(parent);
        try { await Neutralino.filesystem.createDirectory(dirPath); } catch (e) {}
        ensured.add(dirPath);
      }
      return async (relPath, blob, modified) => {
        const full = dest.replace(/[\\/]+$/, '') + '/' + relPath;
        const dir = full.replace(/[\\/][^\\/]*$/, '');
        if (dir !== dest) await ensureDir(dir);
        let target = full;
        const exists = async (p) => { try { await Neutralino.filesystem.getStats(p); return true; } catch (e) { return false; } };
        if (await exists(target)) {
          if (mode === 'skip') return 'skipped';
          if (mode === 'freshen') {
            try {
              const st = await Neutralino.filesystem.getStats(target);
              const destTime = st.modifiedAt || st.mtime || 0;
              if (!modified || modified.getTime() <= destTime) return 'skipped';
            } catch (e) { return 'skipped'; }
          }
          if (mode === 'rename') {
            let n = 1;
            for (;;) {
              const dot = full.lastIndexOf('.');
              target = dot > full.lastIndexOf('/')
                ? full.slice(0, dot) + ' (' + n + ')' + full.slice(dot) : full + ' (' + n + ')';
              if (!(await exists(target))) break;
              n++;
            }
          }
        }
        const tmp = target + '.zbltmp';
        await Neutralino.filesystem.writeBinaryFile(tmp, await blob.arrayBuffer());
        try { await Neutralino.filesystem.remove(target); } catch (e) {}
        await Neutralino.filesystem.move(tmp, target);
        return 'written';
      };
    }
    if (window.showDirectoryPicker) {
      let root;
      try { root = await window.showDirectoryPicker({ mode: 'readwrite' }); }
      catch (e) { return null; }
      return async (relPath, blob, modified) => {
        const segs = relPath.split('/');
        let dir = root;
        for (const seg of segs.slice(0, -1)) dir = await dir.getDirectoryHandle(seg, { create: true });
        let name = segs[segs.length - 1];
        const exists = async (n) => { try { await dir.getFileHandle(n); return true; } catch (e) { return false; } };
        if (await exists(name)) {
          if (mode === 'skip') return 'skipped';
          if (mode === 'freshen') {
            try {
              const fh0 = await dir.getFileHandle(name);
              const f0 = await fh0.getFile();
              if (!modified || modified.getTime() <= f0.lastModified) return 'skipped';
            } catch (e) { return 'skipped'; }
          }
          if (mode === 'rename') {
            let n = 1;
            for (;;) {
              const dot = name.lastIndexOf('.');
              const cand = dot > 0 ? name.slice(0, dot) + ' (' + n + ')' + name.slice(dot) : name + ' (' + n + ')';
              if (!(await exists(cand))) { name = cand; break; }
              n++;
            }
          }
        }
        const tmpName = name + '.zbltmp';
        const fh = await dir.getFileHandle(tmpName, { create: true });
        const ws = await fh.createWritable();
        await ws.write(blob); await ws.close();
        try {
          if (fh.move) await fh.move(name);
          else throw new Error('no move');
        } catch (e) {
          const fh2 = await dir.getFileHandle(name, { create: true });
          const ws2 = await fh2.createWritable();
          await ws2.write(blob); await ws2.close();
          try { await dir.removeEntry(tmpName); } catch (err) {}
        }
        return 'written';
      };
    }
    return async (relPath, blob) => {
      downloadBlob(blob, baseName(relPath));
      await new Promise((r) => setTimeout(r, 350));
      return 'written';
    };
  }

  async function extractEntryBlob(entry, password, onProgress, verify) {
    // ZIP qua zip.js; định dạng khác qua 7-Zip
    if (entry.zipEntry) {
      return entry.zipEntry.getData(new zip.BlobWriter(),
        { password: password || undefined, onprogress: onProgress, checkSignature: !!verify });
    }
    const first = firstPartName(state.archive.parts, state.archive.format);
    const args = ['x', '-oout', '-y'];
    if (password) args.push('-p' + password);
    args.push('in/' + first, entry.path);
    const res = await SevenEngine.run(
      state.archive.parts.map((p) => ({ path: 'in/' + p.name, blob: p.blob })),
      [args], { collectDir: '/job/out' });
    if (res.code !== 0 || !res.outputs.length) {
      throw new Error(/password/i.test(res.log)
        ? 'Sai mật khẩu giải nén.'
        : 'Không giải nén được file ' + entry.path + '.');
    }
    return res.outputs[0].blob;
  }

  $('btnDoExtract').addEventListener('click', async () => {
    const password = $('xPassword').value;
    const mode = document.querySelector('input[name=xMode]:checked').value;
    const stripRoot = $('xStripRoot').checked;
    const sel = selectedEntries();
    const all = state.archive.entries.filter((e) => !e.isDir);
    let target = sel.length ? sel : all;
    if (target.some((e) => e.encrypted) && !password) {
      toast('File nén có mật khẩu — hãy nhập mật khẩu giải nén trước.', true);
      $('xPassword').focus();
      return;
    }
    // mẫu file cấm giải nén (Cài đặt)
    let banned = [];
    try { banned = (localStorage.getItem('qba-banned') || '').split(/[;,]/).map((x) => x.trim()).filter(Boolean); } catch (e) {}
    if (banned.length) {
      const regs = banned.map((pat) => new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i'));
      const before = target.length;
      target = target.filter((e) => !regs.some((re) => re.test(baseName(e.path)) || re.test(e.path)));
      if (before !== target.length) toast('Đã bỏ qua ' + (before - target.length) + ' file khớp mẫu cấm giải nén.');
      if (!target.length) { toast('Không còn file nào để giải nén.', true); return; }
    }
    // quét an toàn trước khi giải nén
    if ($('xAutoScan').checked) {
      const dangerous = target.filter((e) => scanEntryRisk(e.path).length);
      if (dangerous.length) {
        const proceed = await confirmDialog('🦠 Phát hiện file nguy hiểm',
          'Có <b>' + dangerous.length + ' file</b> mang dấu hiệu rủi ro (thực thi/script/macro/đuôi kép):<br>' +
          dangerous.slice(0, 8).map((e) => '• ' + esc(e.path)).join('<br>') +
          (dangerous.length > 8 ? '<br>• …' : '') +
          '<br><br>Giải nén tiếp nhưng <b>loại bỏ các file nguy hiểm</b> này?',
          'Loại bỏ & giải nén phần còn lại');
        if (!proceed) { toast('Đã hủy giải nén vì lý do an toàn.'); return; }
        target = target.filter((e) => !dangerous.includes(e));
        if (!target.length) { toast('Toàn bộ file đều bị chặn, không giải nén gì.', true); return; }
      }
    }
    // giới hạn dung lượng giải nén (chống zip bomb)
    let maxGb = 10;
    try { maxGb = Number(localStorage.getItem('qba-max-extract-gb')) || 10; } catch (e) {}
    const totalSize = target.reduce((sum, e) => sum + (e.size || 0), 0);
    if (totalSize > maxGb * 1024 * 1024 * 1024) {
      const proceed = await confirmDialog('⚠️ Dung lượng giải nén rất lớn',
        'Tổng dung lượng sau giải nén là <b>' + fmtBytes(totalSize) + '</b>, vượt giới hạn ' + maxGb +
        ' GB trong Cài đặt. Đây có thể là file nén “bom” làm đầy ổ đĩa. Vẫn giải nén?',
        'Vẫn giải nén');
      if (!proceed) { toast('Đã hủy giải nén.'); return; }
    }
    const diskOk = await checkDiskSpace(totalSize);
    if (!diskOk) { toast('Đã hủy giải nén vì dung lượng trống có thể không đủ.', true); return; }
    let rootPrefix = '';
    if (stripRoot && target.length) {
      const first = target[0].path.split('/')[0];
      if (target.every((e) => e.path.startsWith(first + '/'))) rootPrefix = first + '/';
    }
    $('extractModal').hidden = true;
    if (IS_APP && state.archive.sourcePath && target.length === all.length &&
        !stripRoot && mode !== 'freshen' && await detectNativeEngine()) {
      let dest = '';
      try { dest = localStorage.getItem('qba-fav-dest') || ''; } catch (e) {}
      if (dest) {
        try { await Neutralino.filesystem.getStats(dest); } catch (e) { dest = ''; }
      }
      if (!dest) dest = await Neutralino.os.showFolderDialog('Chọn thư mục để giải nén vào');
      if (!dest) { toast('Đã hủy giải nén.'); return; }
      showProgress('Đang giải nén bằng động cơ gốc (đa luồng)', state.archive.name + '…', null);
      const t0n = performance.now();
      try {
        await nativeExtract(dest, mode, password, (pct) =>
          showProgress('Đang giải nén bằng động cơ gốc (đa luồng)', state.archive.name + '…', pct));
        hideProgress();
        const secsN = ((performance.now() - t0n) / 1000)
          .toLocaleString('vi-VN', { maximumFractionDigits: 1 });
        toast('✅ Đã giải nén ' + target.length + ' file (' + fmtBytes(totalSize) +
          ') trong ' + secsN + ' giây bằng động cơ gốc.');
        addHistory('Giải nén', state.archive.name, target.length + ' file · động cơ gốc');
      } catch (err) {
        hideProgress();
        toast(err.name === 'AbortError' ? 'Đã hủy giải nén.' : (err.message || 'Giải nén thất bại.'), err.name !== 'AbortError');
      }
      return;
    }
    const writeFile = await makeWriter(mode);
    if (!writeFile) { toast('Đã hủy giải nén.'); return; }
    showProgress('Đang giải nén', 'Chuẩn bị…', 0);
    await nextFrame();
    const t0 = performance.now();
    const total = target.reduce((s, e) => s + (e.size || 0), 0);
    let doneBytes = 0, written = 0, skipped = 0;
    try {
      if (state.archive.format !== 'zip') {
        // giải nén hàng loạt bằng 7-Zip trong một lượt
        const first = firstPartName(state.archive.parts, state.archive.format);
        const args = ['x', '-oout', '-y'];
        if (password) args.push('-p' + password);
        args.push('in/' + first);
        if (sel.length) args.push(...target.map((e) => e.path));
        showProgress('Đang giải nén', state.archive.name + '…', null);
        const res = await SevenEngine.run(
          state.archive.parts.map((p) => ({ path: 'in/' + p.name, blob: p.blob })),
          [args], { collectDir: '/job/out',
            onProgress: (pct) => showProgress('Đang giải nén', state.archive.name + '…', pct) });
        if (res.code !== 0) {
          throw new Error(/password/i.test(res.log)
            ? 'Sai mật khẩu giải nén. Hãy kiểm tra lại mật khẩu.'
            : 'Giải nén thất bại, file nén có thể bị hỏng hoặc thiếu phần.');
        }
        for (const out of res.outputs) {
          let rel = safeEntryPath(out.path);
          if (rootPrefix && rel.startsWith(rootPrefix)) rel = rel.slice(rootPrefix.length);
          if (!rel) continue;
          const r = await writeFile(rel, out.blob);
          r === 'skipped' ? skipped++ : written++;
          showProgress('Đang ghi file', rel, res.outputs.length ? (written + skipped) / res.outputs.length * 100 : 100);
        }
      } else {
        let eIdx = 0;
        const extractOne = async (e) => {
          throwIfCancelled();
          let rel = safeEntryPath(e.path);
          if (rootPrefix && rel.startsWith(rootPrefix)) rel = rel.slice(rootPrefix.length);
          if (!rel) return;
          const blob = await extractEntryBlob(e, password);
          const r = await writeFile(rel, blob, e.modified);
          r === 'skipped' ? skipped++ : written++;
          doneBytes += e.size || blob.size;
          showProgress('Đang giải nén', baseName(rel) + '…',
            total ? (doneBytes / total) * 100 : 100);
        };
        const CONC = Math.min(6, Math.max(2, navigator.hardwareConcurrency || 4));
        await Promise.all(Array.from({ length: Math.min(CONC, target.length) }, async () => {
          while (eIdx < target.length) { const e = target[eIdx++]; await extractOne(e); }
        }));
      }
      hideProgress();
      const secs = ((performance.now() - t0) / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
      toast('✅ Đã giải nén ' + written + ' file (' + fmtBytes(total) + ') trong ' + secs + ' giây' +
        (skipped ? ' · bỏ qua ' + skipped + ' file đã tồn tại' : ''));
      addHistory('Giải nén', state.archive.name, written + ' file · ' + fmtBytes(total));
    } catch (err) {
      console.error(err);
      hideProgress();
      toast(/password/i.test(String(err.message))
        ? 'Sai mật khẩu giải nén. Hãy kiểm tra lại mật khẩu.'
        : (err.message || 'Giải nén thất bại.'), true);
    }
  });

  /* ================= kiểm tra / xem / thông tin ================= */
  async function testArchive() {
    if (state.mode !== 'archive' || !state.archive) {
      toast('Hãy mở một file nén trước để kiểm tra.', true); return;
    }
    let password = state._archivePassword || '';
    const encrypted = state.archive.entries.some((e) => e.encrypted);
    if (encrypted && !password) {
      const pw = await promptPassword('🔒 Kiểm tra file nén có mật khẩu',
        'File nén có đặt mật khẩu. Nhập mật khẩu để kiểm tra toàn bộ dữ liệu bên trong.');
      if (pw == null) return;
      password = pw;
    }
    showProgress('Đang kiểm tra', state.archive.name + '…', null);
    await nextFrame();
    try {
      const files = state.archive.entries.filter((e) => !e.isDir);
      if (state.archive.format === 'zip') {
        let done = 0;
        for (const e of files) {
          await e.zipEntry.getData(new zip.Uint8ArrayWriter(),
            { password: password || undefined, checkSignature: true });
          done++;
          showProgress('Đang kiểm tra', done + '/' + files.length + ' file…', done / files.length * 100);
        }
      } else {
        const first = firstPartName(state.archive.parts, state.archive.format);
        const args = ['t'];
        if (password) args.push('-p' + password);
        args.push('in/' + first);
        const res = await SevenEngine.run(
          state.archive.parts.map((p) => ({ path: 'in/' + p.name, blob: p.blob })), [args],
          { onProgress: (pct) => showProgress('Đang kiểm tra', state.archive.name + '…', pct) });
        if (res.code !== 0) {
          throw new Error(/password/i.test(res.log) ? 'Sai mật khẩu.' : 'File nén có dấu hiệu hỏng dữ liệu.');
        }
      }
      hideProgress();
      toast('✔ ' + state.archive.name + ' nguyên vẹn: cả ' + files.length + ' file đều đọc được, không hỏng dữ liệu.');
      addHistory('Kiểm tra', state.archive.name, files.length + ' file nguyên vẹn');
    } catch (err) {
      hideProgress();
      toast(err.message || 'Kiểm tra thất bại.', true);
    }
  }

  async function viewSelected() {
    const sel = selectedEntries();
    if (state.mode !== 'archive' || sel.length !== 1) {
      toast('Hãy chọn đúng một file trong file nén để xem.', true); return;
    }
    const entry = sel[0];
    let password = state._archivePassword || '';
    if (entry.encrypted && !password) {
      const pw = await promptPassword('🔒 File có mật khẩu', 'Nhập mật khẩu để xem file “' + baseName(entry.path) + '”.');
      if (pw == null) return;
      password = pw;
    }
    showProgress('Đang mở file', baseName(entry.path) + '…', null);
    try {
      const blob = await extractEntryBlob(entry, password);
      hideProgress();
      const ext = extOf(entry.path);
      let body;
      if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'].includes(ext)) {
        body = '<img class="preview-img" src="' + URL.createObjectURL(blob) + '" alt="">';
      } else if (['txt', 'md', 'csv', 'log', 'json', 'xml', 'html', 'htm', 'ini', 'bat', 'ps1'].includes(ext) ||
                 blob.size < 512 * 1024 && blob.type.startsWith('text')) {
        const text = await blob.text();
        body = '<div class="preview-text">' + esc(text.slice(0, 200000)) + '</div>';
      } else {
        body = '<p style="line-height:1.7">File <b>' + esc(entry.path) + '</b> (' + fmtBytes(entry.size) +
          ') không xem trực tiếp được trong phần mềm.<br>Hãy bấm nút dưới để tải file này ra máy rồi mở bằng chương trình tương ứng.</p>';
      }
      const isText = ['txt','md','csv','log','json','xml','html','htm','ini','bat','ps1'].includes(ext) && blob.size < 1024 * 1024;
      showInfo('👁 ' + baseName(entry.path), body,
        (isText ? '<button class="btn" id="viewEdit">✏️ Sửa &amp; lưu lại vào file nén</button>' : '') +
        '<button class="btn" id="viewDownload">⬇ Tải file này ra</button>' +
        '<button class="btn primary" data-close>Đóng</button>');
      const editBtn = $('viewEdit');
      if (editBtn) editBtn.addEventListener('click', async () => {
        const text = await blob.text();
        const edited = await new Promise((resolve) => {
          showInfo('✏️ Sửa ' + baseName(entry.path),
            '<textarea id="editText" rows="16" style="width:100%;font-family:Consolas,monospace;font-size:13px">' +
            esc(text) + '</textarea>',
            '<button class="btn" id="edCancel">Hủy</button>' +
            '<button class="btn primary" id="edSave">Lưu vào file nén</button>');
          $('edSave').addEventListener('click', () => { const v = $('editText').value; closeInfo(); resolve(v); });
          $('edCancel').addEventListener('click', () => { closeInfo(); resolve(null); });
        });
        if (edited == null || edited === text) return;
        await replaceEntryInArchive(entry, new Blob([edited], { type: 'text/plain' }), password);
      });
      $('viewDownload').addEventListener('click', async () => {
        if (IS_APP) {
          const savePath = await Neutralino.os.showSaveDialog('Lưu file', { defaultPath: baseName(entry.path) });
          if (savePath) {
            await Neutralino.filesystem.writeBinaryFile(savePath, await blob.arrayBuffer());
            toast('Đã lưu ' + baseName(entry.path) + '.');
          }
        } else downloadBlob(blob, baseName(entry.path));
      });
    } catch (err) {
      hideProgress();
      toast(/password/i.test(String(err.message)) ? 'Sai mật khẩu.' : (err.message || 'Không mở được file.'), true);
    }
  }

  async function archiveInfo() {
    if (state.mode !== 'archive' || !state.archive) {
      toast('Hãy mở một file nén trước để xem thông tin.', true); return;
    }
    const a = state.archive;
    const files = a.entries.filter((e) => !e.isDir);
    const folders = a.entries.filter((e) => e.isDir).length;
    const total = files.reduce((s, e) => s + (e.size || 0), 0);
    const packed = files.reduce((s, e) => s + (e.packed || 0), 0);
    const physical = a.parts.reduce((s, p) => s + p.blob.size, 0);
    const encrypted = files.some((e) => e.encrypted);
    showProgress('Đang tính mã kiểm tra', a.name + '…', null);
    let sha = '';
    try { if (a.parts.length === 1) sha = await sha256Hex(a.parts[0].blob); } catch (e) {}
    hideProgress();
    const rows = [
      ['Tên file nén', a.name + (a.parts.length > 1 ? ' (' + a.parts.length + ' phần: ' +
        a.parts.map((p) => p.name).join(', ') + ')' : '')],
      ['Định dạng', a.format.toUpperCase() + (a.header.Type && a.header.Type.toLowerCase() !== a.format ? ' (' + a.header.Type + ')' : '')],
      ['Số file / thư mục', files.length.toLocaleString('vi-VN') + ' file · ' + folders + ' thư mục'],
      ['Dung lượng gốc', fmtBytes(total)],
      ['Dung lượng file nén', fmtBytes(physical) + (total ? ' · còn ' + Math.round(physical / total * 100) + '% so với gốc' : '')],
      ['Mật khẩu', encrypted ? '🔒 Có mã hóa' : 'Không'],
      ['Ghi chú trong file', a.comment || '—'],
      ['SHA-256', sha ? '<span style="font-family:Consolas,monospace;font-size:12px;word-break:break-all">' + sha + '</span>' : '— (file nhiều phần)']
    ];
    showInfo('ℹ️ Thông tin file nén',
      '<table class="info-table">' + rows.map((r) =>
        '<tr><td>' + esc(r[0]) + '</td><td>' + r[1] + '</td></tr>').join('') + '</table>');
  }

  /* ================= xóa / thêm vào file nén ================= */
  async function saveModifiedArchive(newBlob) {
    const a = state.archive;
    if (IS_APP && a.sourcePath) {
      await Neutralino.filesystem.writeBinaryFile(a.sourcePath, await newBlob.arrayBuffer());
      return a.sourcePath;
    }
    if (IS_APP) {
      const savePath = await Neutralino.os.showSaveDialog('Lưu file nén đã sửa', { defaultPath: a.name });
      if (!savePath) return null;
      await Neutralino.filesystem.writeBinaryFile(savePath, await newBlob.arrayBuffer());
      return savePath;
    }
    downloadBlob(newBlob, a.name);
    return a.name;
  }
  async function modifyArchive(args, extraInputs, successMsg, chdir) {
    const a = state.archive;
    if (!['zip', '7z'].includes(a.format) || a.parts.length > 1) {
      toast('Chỉ sửa trực tiếp được file nén ZIP/7Z một phần. File RAR và file chia nhỏ chỉ mở/giải nén được.', true);
      return false;
    }
    let password = state._archivePassword || '';
    if (a.entries.some((e) => e.encrypted) && !password) {
      const pw = await promptPassword('🔒 File nén có mật khẩu', 'Nhập mật khẩu để sửa file nén này.');
      if (pw == null) return false;
      password = pw;
    }
    showProgress('Đang sửa file nén', a.name + '…', null);
    await nextFrame();
    try {
      const fullArgs = [...args];
      if (password) fullArgs.push('-p' + password);
      const res = await SevenEngine.run(
        [{ path: 'in/' + a.name, blob: a.parts[0].blob }, ...(extraInputs || [])],
        [fullArgs], { chdir: chdir || null, collectFiles: ['/job/in/' + a.name] });
      if (res.code !== 0 || !res.outputs.length) {
        throw new Error(/password/i.test(res.log) ? 'Sai mật khẩu.' : 'Không sửa được file nén.');
      }
      const saved = await saveModifiedArchive(res.outputs[0].blob);
      hideProgress();
      if (!saved) { toast('Đã hủy lưu file nén đã sửa.'); return false; }
      toast(successMsg);
      await openArchive([{ name: a.name, blob: res.outputs[0].blob }],
        IS_APP ? saved : a.sourcePath);
      return true;
    } catch (err) {
      hideProgress();
      toast(err.message || 'Sửa file nén thất bại.', true);
      return false;
    }
  }
  async function deleteSelected() {
    if (!state.selected.size) { toast('Hãy chọn mục cần xóa trước.', true); return; }
    if (state.mode === 'staging') {
      const before = state.staging.filter((i) => !i.isDir).length;
      state.staging = state.staging.filter((i) =>
        ![...state.selected].some((s) => i.path === s || i.path.startsWith(s)));
      state.selected.clear();
      render();
      toast('Đã bỏ ' + (before - state.staging.filter((i) => !i.isDir).length) + ' file khỏi danh sách chờ nén.');
      return;
    }
    const targets = [...state.selected].map((s) => s.replace(/\/$/, ''));
    const ok = await confirmDialog('🗑 Xóa khỏi file nén',
      'Xóa <b>' + targets.length + ' mục</b> (' + esc(targets.slice(0, 5).join(', ')) +
      (targets.length > 5 ? '…' : '') + ') khỏi <b>' + esc(state.archive.name) + '</b>?<br>' +
      'File nén sẽ được ghi lại' + (IS_APP && state.archive.sourcePath ? ' ngay tại vị trí cũ.' : ' và tải/lưu thành bản mới.'),
      'Xóa ngay');
    if (!ok) return;
    await modifyArchive(['d', 'in/' + state.archive.name, ...targets], null,
      'Đã xóa ' + targets.length + ' mục khỏi ' + state.archive.name + '.');
    state.selected.clear(); render();
  }
  async function addToArchive(newItems) {
    const files = newItems.filter((i) => !i.isDir);
    if (!files.length) return;
    const ok = await confirmDialog('＋ Thêm vào file nén',
      'Thêm <b>' + files.length + ' file</b> vào <b>' + esc(state.archive.name) + '</b>?', 'Thêm ngay');
    if (!ok) return;
    const inputs = [];
    const roots = new Set();
    for (const it of newItems) {
      roots.add(it.path.replace(/\/$/, '').split('/')[0]);
      if (!it.isDir) inputs.push({ path: 'add/' + it.path, blob: await it.getBlob() });
    }
    await modifyArchive(['a', '../in/' + state.archive.name, ...roots], inputs,
      'Đã thêm ' + files.length + ' file vào ' + state.archive.name + '.', '/job/add');
  }

  /* ================= công cụ phụ ================= */
  async function sha256Tool() {
    if (state.mode === 'archive' && state.archive) {
      showProgress('Đang tính SHA-256', state.archive.name + '…', null);
      const lines = [];
      for (const p of state.archive.parts) lines.push((await sha256Hex(p.blob)) + '  ' + p.name);
      hideProgress();
      showInfo('🔏 Mã kiểm tra SHA-256',
        '<p style="margin-bottom:12px;line-height:1.6">Gửi kèm mã này để người nhận kiểm tra file có bị hỏng/thay đổi trên đường truyền không:</p>' +
        '<div class="preview-text">' + esc(lines.join('\n')) + '</div>',
        '<button class="btn" id="shaCopy">📋 Sao chép</button>' +
        '<button class="btn" id="shaSave">⬇ Lưu file .sha256</button>' +
        '<button class="btn primary" data-close>Đóng</button>');
      $('shaCopy').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(lines.join('\n')); toast('Đã sao chép mã SHA-256.'); }
        catch (e) { toast('Không sao chép được, hãy bôi đen rồi Ctrl+C.', true); }
      });
      $('shaSave').addEventListener('click', () => {
        downloadBlob(new Blob([lines.join('\n') + '\n'], { type: 'text/plain' }),
          state.archive.name.replace(/\.[^.]+$/, '') + '.sha256');
      });
      return;
    }
    toast('Hãy mở một file nén trước, hoặc tick “Kèm file mã kiểm tra SHA-256” khi nén.', true);
  }

  function profilesModal() {
    const profiles = loadProfiles();
    showInfo('🎛 Hồ sơ nén',
      '<p style="margin-bottom:10px;line-height:1.6">Hồ sơ là cấu hình nén lưu sẵn. Chọn hồ sơ trong hộp thoại nén, ' +
      'hoặc bấm “Dùng ngay” để mở hộp thoại nén với cấu hình đó.</p>' +
      profiles.map((p, i) =>
        '<div class="profile-row"><div class="grow"><b>' + esc(p.name) + '</b>' +
        '<div class="sub">' + p.format.toUpperCase() + ' · mức nén ' + p.level +
        (p.split ? ' · chia ' + fmtBytes(p.split) : '') + (p.solid ? ' · nén đặc' : '') +
        (p.encryptNames ? ' · ẩn tên file' : '') + '</div></div>' +
        '<button class="btn small" data-profile="' + i + '">Dùng ngay</button>' +
        (p.custom ? '<button class="btn small danger" data-delprofile="' + i + '">Xóa</button>' : '') +
        '</div>').join(''));
    $('infoBody').querySelectorAll('[data-profile]').forEach((b) => b.addEventListener('click', () => {
      closeInfo();
      openCompressDialog();
      $('cProfile').value = b.dataset.profile;
      applyProfile(loadProfiles()[Number(b.dataset.profile)]);
    }));
    $('infoBody').querySelectorAll('[data-delprofile]').forEach((b) => b.addEventListener('click', () => {
      const all = loadProfiles();
      const target = all[Number(b.dataset.delprofile)];
      let custom = [];
      try { custom = JSON.parse(localStorage.getItem('qba-profiles') || '[]'); } catch (e) {}
      custom = custom.filter((p) => p.name !== target.name);
      try { localStorage.setItem('qba-profiles', JSON.stringify(custom)); } catch (e) {}
      profilesModal();
    }));
  }

  function historyModal() {
    let h = [];
    try { h = JSON.parse(localStorage.getItem('qba-history') || '[]'); } catch (e) {}
    showInfo('🕘 Lịch sử thao tác',
      h.length ? h.map((it) =>
        '<div class="history-row"><span style="font-size:20px">' +
        (it.type === 'Nén' ? '🗜️' : it.type === 'Giải nén' ? '📤' : it.type === 'Kiểm tra' ? '✔' : '📂') + '</span>' +
        '<div class="grow"><b>' + esc(it.type) + ': ' + esc(it.name) + '</b>' +
        '<div class="sub">' + esc(it.detail || '') + '</div></div>' +
        '<span class="sub">' + fmtDate(it.time) + '</span></div>').join('')
        : '<p>Chưa có thao tác nào.</p>',
      (h.length ? '<button class="btn danger" id="histClear">Xóa lịch sử</button>' : '') +
      '<button class="btn primary" data-close>Đóng</button>');
    const clear = $('histClear');
    if (clear) clear.addEventListener('click', () => {
      try { localStorage.removeItem('qba-history'); } catch (e) {}
      historyModal();
    });
  }

  /* ---- tích hợp chuột phải Explorer (bản .exe) ---- */
  async function exePath() {
    // NL_PATH là thư mục chứa chương trình trong Neutralino
    const candidates = [];
    if (window.NL_PATH) candidates.push(window.NL_PATH.replace(/[\\/]+$/, '') + '\\ZipByLeeTrung.exe');
    if (window.NL_CWD) candidates.push(window.NL_CWD.replace(/[\\/]+$/, '') + '\\ZipByLeeTrung.exe');
    for (const c of candidates) {
      try { await Neutralino.filesystem.getStats(c); return c; } catch (e) {}
    }
    return candidates[0] || 'ZipByLeeTrung.exe';
  }
  async function contextMenuTool() {
    if (!IS_APP) {
      showInfo('🖱 Tích hợp chuột phải Explorer',
        '<p style="line-height:1.7">Tính năng này có trong <b>bản .exe</b> của Zip by LeeTrung: sau khi bật, ' +
        'bấm chuột phải vào file/thư mục trong Windows Explorer sẽ có thêm mục ' +
        '<b>“Nén bằng Zip by LeeTrung”</b> và <b>“Giải nén bằng Zip by LeeTrung”</b>, giống cách dùng quen thuộc của các phần mềm nén.</p>' +
        '<p style="line-height:1.7;margin-top:10px">Bản demo trên trình duyệt không can thiệp được vào Windows nên chưa bật được tại đây.</p>');
      return;
    }
    const exe = await exePath();
    const ok = await confirmDialog('🖱 Tích hợp chuột phải Explorer',
      'Thêm mục <b>“Nén bằng Zip by LeeTrung”</b> và <b>“Giải nén bằng Zip by LeeTrung”</b> vào menu chuột phải của Windows Explorer?<br><br>' +
      'Chỉ ghi vào tài khoản Windows hiện tại (HKCU), không cần quyền quản trị, gỡ bỏ được bất cứ lúc nào trong Cài đặt.<br>' +
      '<span style="color:#6b7a71">Chương trình: ' + esc(exe) + '</span>', 'Bật tích hợp');
    if (!ok) return;
    await setContextMenu(true, exe);
  }
  async function setContextMenu(enable, exe, silent) {
    const cmds = [];
    const q = (s) => '"' + s.replace(/"/g, '\\"') + '"';
    if (enable) {
      const entries = [
        ['HKCU\\Software\\Classes\\*\\shell\\ZipByLeeTrungCompress', 'Nén bằng Zip by LeeTrung', '--compress'],
        ['HKCU\\Software\\Classes\\Directory\\shell\\ZipByLeeTrungCompress', 'Nén bằng Zip by LeeTrung', '--compress'],
        ['HKCU\\Software\\Classes\\*\\shell\\ZipByLeeTrungExtract', 'Giải nén bằng Zip by LeeTrung', '--extract']
      ];
      for (const [key, label, flag] of entries) {
        cmds.push('reg add ' + q(key) + ' /ve /d ' + q(label) + ' /f');
        cmds.push('reg add ' + q(key) + ' /v Icon /d ' + q(exe) + ' /f');
        cmds.push('reg add ' + q(key + '\\command') + ' /ve /d ' +
          q('"' + exe + '" ' + flag + ' "%1"') + ' /f');
      }
    } else {
      for (const key of ['HKCU\\Software\\Classes\\*\\shell\\ZipByLeeTrungCompress',
                         'HKCU\\Software\\Classes\\Directory\\shell\\ZipByLeeTrungCompress',
                         'HKCU\\Software\\Classes\\*\\shell\\ZipByLeeTrungExtract']) {
        cmds.push('reg delete ' + q(key) + ' /f');
      }
    }
    try {
      for (const c of cmds) await Neutralino.os.execCommand(c);
      try { localStorage.setItem('qba-shell-optout', enable ? '0' : '1'); } catch (e) {}
      if (!silent) toast(enable
        ? '✅ Đã bật menu chuột phải. Thử bấm chuột phải vào một file trong Explorer nhé.'
        : 'Đã gỡ menu chuột phải của Zip by LeeTrung.');
      return true;
    } catch (err) {
      console.error(err);
      if (!silent) toast('Không ghi được vào Windows Registry. Hãy thử lại hoặc chạy chương trình từ thư mục cố định (ví dụ D:\\ZipByLeeTrung).', true);
      return false;
    }
  }
  async function registerFileAssociations(exe, silent) {
    const q = (x) => '"' + x.replace(/"/g, '\\"') + '"';
    const cmds = [
      'reg add ' + q('HKCU\\Software\\Classes\\ZipByLeeTrung.Archive') + ' /ve /d ' + q('File nén — Zip by LeeTrung') + ' /f',
      'reg add ' + q('HKCU\\Software\\Classes\\ZipByLeeTrung.Archive\\DefaultIcon') + ' /ve /d ' + q(exe + ',0') + ' /f',
      'reg add ' + q('HKCU\\Software\\Classes\\ZipByLeeTrung.Archive\\shell\\open\\command') + ' /ve /d ' + q('"' + exe + '" --extract "%1"') + ' /f'
    ];
    for (const ext of ['.zip', '.7z', '.rar', '.tar', '.gz', '.tgz', '.bz2', '.xz', '.zst', '.iso', '.cab']) {
      cmds.push('reg add ' + q('HKCU\\Software\\Classes\\' + ext + '\\OpenWithProgids') +
        ' /v ZipByLeeTrung.Archive /t REG_NONE /f');
    }
    try {
      for (const c of cmds) await Neutralino.os.execCommand(c);
      if (!silent) toast('✅ Đã đăng ký. Bấm đúp file nén, nếu Windows hỏi hãy chọn Zip by LeeTrung và tick “Luôn dùng”.');
      return true;
    } catch (err) {
      if (!silent) toast('Không đăng ký được vào Windows Registry.', true);
      return false;
    }
  }
  async function autoShellIntegration() {
    // cài đặt xong mở lần đầu (hoặc chương trình bị dời chỗ) là tự thêm menu chuột phải
    if (!IS_APP) return;
    try {
      if (localStorage.getItem('qba-shell-optout') === '1') return;
      const exe = await exePath();
      if (localStorage.getItem('qba-shell-path') === exe) return;
      const ok1 = await setContextMenu(true, exe, true);
      const ok2 = await registerFileAssociations(exe, true);
      if (ok1 && ok2) {
        localStorage.setItem('qba-shell-path', exe);
        toast('🖱 Đã tự động thêm “Nén bằng Zip by LeeTrung” vào menu chuột phải Explorer.');
      }
    } catch (e) {}
  }

  function settingsModal() {
    showInfo('⚙️ Cài đặt',
      '<div class="check-col" style="gap:14px">' +
      '<div><b>🖱 Menu chuột phải Explorer</b><div class="hint">Thêm “Nén bằng Zip by LeeTrung” / “Giải nén bằng Zip by LeeTrung” khi bấm chuột phải vào file, thư mục.</div>' +
      '<div style="margin-top:8px;display:flex;gap:9px"><button class="btn small" id="setCtxOn">Bật tích hợp</button>' +
      '<button class="btn small danger" id="setCtxOff">Gỡ tích hợp</button></div></div>' +
      '<div><b>🎨 Giao diện</b><div class="hint">Xanh Công an · Retro Hà Nội · Kính 3D trong suốt.</div>' +
      '<div style="margin-top:8px;display:flex;gap:9px;flex-wrap:wrap">' +
      '<button class="btn small" data-theme-btn="police">Xanh Công an</button>' +
      '<button class="btn small" data-theme-btn="retro">Retro Hà Nội</button>' +
      '<button class="btn small" data-theme-btn="glass">Kính 3D</button></div></div>' +
      '<div><b>🖼️ Hiển thị danh sách file</b><div class="hint">Kiểu xem, lưới ô, dung lượng chính xác từng byte và cỡ chữ bảng.</div>' +
      '<div class="grid3" style="margin-top:9px">' +
      '<label class="field"><span>Kiểu xem</span><select id="setViewMode">' +
      '<option value="details">Chi tiết (bảng)</option><option value="icons">Biểu tượng lớn</option></select></label>' +
      '<label class="field"><span>Cỡ chữ bảng</span><select id="setFontSize">' +
      '<option value="13">Nhỏ</option><option value="14.5">Vừa</option><option value="16">Lớn</option></select></label>' +
      '<label class="field"><span>Giới hạn dung lượng giải nén (GB)</span>' +
      '<input type="number" id="setMaxExtract" min="1" max="500" step="1"></label></div>' +
      '<div class="check-row">' +
      '<label class="check"><input type="checkbox" id="setGrid"> Hiện lưới ô bảng</label>' +
      '<label class="check"><input type="checkbox" id="setExact"> Dung lượng chính xác từng byte</label></div>' +
      '<label class="field" style="margin-top:10px"><span>Mẫu file cấm giải nén (cách nhau dấu ;)</span>' +
      '<input type="text" id="setBanned" placeholder="Ví dụ: *.exe; *.bat; *.scr"></label></div>' +
      '<div><b>🧰 Tùy biến thanh công cụ</b><div class="hint">Ẩn/hiện nút và chọn kích thước nút.</div>' +
      '<div class="check-row" id="setToolbarBtns" style="margin-top:9px"></div>' +
      '<label class="field" style="margin-top:10px"><span>Kích thước nút</span>' +
      '<select id="setToolbarSize"><option value="small">Nhỏ (mặc định)</option>' +
      '<option value="large">Lớn</option></select></label></div>' +
      '<div><b>🦠 Quét virus nâng cao</b><div class="hint">VirusTotal chỉ tra mã băm SHA-256 (không tải file lên). ClamAV dùng trong bản .exe nếu máy đã cài.</div>' +
      '<label class="field" style="margin-top:9px"><span>Khóa API VirusTotal</span>' +
      '<input type="password" id="setVtKey" placeholder="Dán khóa API của bạn"></label>' +
      '<label class="field"><span>Đường dẫn clamscan.exe (ClamAV, bản .exe)</span>' +
      '<input type="text" id="setClamPath" placeholder="C:\\Program Files\\ClamAV\\clamscan.exe"></label></div>' +
      '<div><b>💾 Sao lưu cài đặt</b><div class="hint">Xuất/nhập toàn bộ cài đặt, hồ sơ nén, giao diện, mục ưa thích.</div>' +
      '<div style="margin-top:8px;display:flex;gap:9px">' +
      '<button class="btn small" id="setExport">⬇ Xuất cài đặt</button>' +
      '<button class="btn small" id="setImport">⬆ Nhập cài đặt</button></div></div>' +
      '<div><b>📂 Mở mặc định các định dạng nén</b><div class="hint">Đăng ký Zip by LeeTrung mở file .zip, .7z, .rar, .tar, .gz khi bấm đúp (bản .exe). Windows có thể hỏi xác nhận lần đầu.</div>' +
      '<div style="margin-top:8px"><button class="btn small" id="setAssoc">Đăng ký mở mặc định</button></div></div>' +
      '<div><b>🎛 Hồ sơ nén</b><div class="hint">Quản lý các cấu hình nén lưu sẵn.</div>' +
      '<div style="margin-top:8px"><button class="btn small" id="setProfiles">Mở hồ sơ nén</button></div></div>' +
      '<div><b>🕘 Lịch sử</b><div class="hint">Xem/xóa lịch sử nén và giải nén trên máy này.</div>' +
      '<div style="margin-top:8px"><button class="btn small" id="setHistory">Xem lịch sử</button></div></div>' +
      '</div>');
    $('setCtxOn').addEventListener('click', () => { closeInfo(); contextMenuTool(); });
    $('setCtxOff').addEventListener('click', async () => {
      closeInfo();
      if (!IS_APP) { toast('Tính năng này chỉ có trong bản .exe.', true); return; }
      await setContextMenu(false);
    });
    $('infoBody').querySelectorAll('[data-theme-btn]').forEach((b) =>
      b.addEventListener('click', () => applyTheme(b.dataset.themeBtn)));
    try {
      $('setViewMode').value = localStorage.getItem('qba-view-mode') || 'details';
      $('setFontSize').value = localStorage.getItem('qba-font-size') || '14.5';
      $('setMaxExtract').value = localStorage.getItem('qba-max-extract-gb') || '10';
      $('setGrid').checked = localStorage.getItem('qba-gridlines') === '1';
      $('setExact').checked = localStorage.getItem('qba-exact-bytes') === '1';
      $('setBanned').value = localStorage.getItem('qba-banned') || '';
    } catch (e) {}
    const saveViewPrefs = () => {
      try {
        localStorage.setItem('qba-view-mode', $('setViewMode').value);
        localStorage.setItem('qba-font-size', $('setFontSize').value);
        localStorage.setItem('qba-max-extract-gb', String(Math.max(1, Number($('setMaxExtract').value) || 10)));
        localStorage.setItem('qba-gridlines', $('setGrid').checked ? '1' : '0');
        localStorage.setItem('qba-exact-bytes', $('setExact').checked ? '1' : '0');
        localStorage.setItem('qba-banned', $('setBanned').value.trim());
      } catch (e) {}
      applyViewPrefs();
  applyToolbarPrefs();
      render();
    };
    ['setViewMode','setFontSize','setMaxExtract','setGrid','setExact','setBanned']
      .forEach((id) => $(id).addEventListener('change', saveViewPrefs));
    try {
      const hidden = JSON.parse(localStorage.getItem('qba-toolbar-hidden') || '[]');
      $('setToolbarBtns').innerHTML = TOOLBAR_BUTTONS.map(([act, label]) =>
        '<label class="check"><input type="checkbox" data-tb="' + act + '"' +
        (hidden.includes(act) ? '' : ' checked') + '> ' + label + '</label>').join('');
      $('setToolbarSize').value = localStorage.getItem('qba-toolbar-size') || 'small';
      $('setVtKey').value = localStorage.getItem('qba-vt-key') || '';
      $('setClamPath').value = localStorage.getItem('qba-clam-path') || '';
    } catch (e) {}
    document.querySelectorAll('[data-tb]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const hidden = TOOLBAR_BUTTONS.map(([act]) => act)
          .filter((act) => !document.querySelector('[data-tb="' + act + '"]').checked);
        try { localStorage.setItem('qba-toolbar-hidden', JSON.stringify(hidden)); } catch (e) {}
        applyToolbarPrefs();
      });
    });
    $('setToolbarSize').addEventListener('change', () => {
      try { localStorage.setItem('qba-toolbar-size', $('setToolbarSize').value); } catch (e) {}
      applyToolbarPrefs();
    });
    $('setVtKey').addEventListener('change', () => {
      try { localStorage.setItem('qba-vt-key', $('setVtKey').value.trim()); } catch (e) {}
    });
    $('setClamPath').addEventListener('change', () => {
      try { localStorage.setItem('qba-clam-path', $('setClamPath').value.trim()); } catch (e) {}
    });
    $('setExport').addEventListener('click', () => {
      const data = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('qba-') && k !== 'qba-vt-key') data[k] = localStorage.getItem(k);
      }
      downloadBlob(new Blob([JSON.stringify({ app: 'Zip by LeeTrung', settings: data }, null, 2)],
        { type: 'application/json' }), 'ZipByLeeTrung-cai-dat.json');
      toast('Đã xuất cài đặt (không gồm khóa API VirusTotal).');
    });
    $('setImport').addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = '.json';
      input.addEventListener('change', async () => {
        try {
          const parsed = JSON.parse(await input.files[0].text());
          const data = parsed.settings || {};
          Object.entries(data).forEach(([k, v]) => {
            if (k.startsWith('qba-')) localStorage.setItem(k, v);
          });
          closeInfo();
          applyViewPrefs(); applyToolbarPrefs(); render();
          toast('✅ Đã nhập cài đặt. Một số mục có thể cần mở lại phần mềm để áp dụng hết.');
        } catch (err) { toast('File cài đặt không hợp lệ.', true); }
      });
      input.click();
    });
    $('setAssoc').addEventListener('click', async () => {
      closeInfo();
      if (!IS_APP) { toast('Tính năng này chỉ có trong bản .exe.', true); return; }
      await registerFileAssociations(await exePath(), false);
    });
    $('setProfiles').addEventListener('click', profilesModal);
    $('setHistory').addEventListener('click', historyModal);
  }

  function guideModal() {
    showInfo('📖 Hướng dẫn nhanh',
      '<div style="line-height:1.85">' +
      '<p><b>🗜️ Nén file:</b> kéo thả file/thư mục vào cửa sổ → bấm <b>Nén</b> → chọn định dạng (ZIP/7Z), mức nén, mật khẩu, chia nhỏ nếu cần → <b>Nén ngay</b>.</p>' +
      '<p><b>📤 Giải nén:</b> kéo thả file nén (.zip, .7z, .rar…) vào cửa sổ để xem bên trong → tick chọn file cần lấy (hoặc để trống là lấy tất cả) → bấm <b>Giải nén</b> → chọn thư mục đích.</p>' +
      '<p><b>👁 Xem nhanh:</b> bấm đúp vào file trong file nén để xem ảnh/văn bản mà không cần giải nén.</p>' +
      '<p><b>✏️ Sửa file nén:</b> đang mở file ZIP/7Z, kéo thả thêm file vào là thêm vào file nén; chọn mục rồi bấm <b>Xóa</b> (Del) để loại khỏi file nén.</p>' +
      '<p><b>🔒 Bảo mật:</b> đặt mật khẩu AES-256; với 7Z tick thêm “Mã hóa cả tên file” để người khác không xem được danh sách bên trong.</p>' +
      '<p><b>📨 Gửi file lớn:</b> chọn “Chia nhỏ” 10 MB để gửi qua Zalo/email; người nhận chọn tất cả các phần (.z01… + .zip hoặc .7z.001…) mở cùng lúc.</p>' +
      '<p><b>🪄 Trình thuật sĩ:</b> chưa quen thao tác thì bấm Trình thuật sĩ, phần mềm dẫn từng bước nén/giải nén/kiểm tra/quét.</p>' +
      '<p><b>🦠 Quét Virus:</b> kiểm tra dấu hiệu file thực thi, macro Office, đuôi file kép giả dạng trong file nén trước khi giải nén.</p>' +
      '<p><b>⌨️ Phím tắt:</b> Ctrl+O mở file nén · Alt+A nén · Alt+E giải nén · Alt+T kiểm tra · Ctrl+F tìm · Del xóa mục chọn.</p>' +
      '</div>');
  }
  function aboutModal() {
    showInfo('ℹ️ Về Zip by LeeTrung',
      '<div style="text-align:center;margin-bottom:14px"><div style="font-size:46px">🗜️</div>' +
      '<div style="font-weight:800;font-size:19px;color:#06392a;letter-spacing:1px">QB ARCHIVE</div>' +
      '<div style="color:#6b7a71">Phiên bản 2.0 · Tác giả: LeeTrung</div></div>' +
      '<div style="line-height:1.75">' +
      '<p>Phần mềm nén &amp; giải nén file chạy <b>offline hoàn toàn</b> trên máy, không gửi dữ liệu đi đâu.</p>' +
      '<p><b>Tạo được:</b> ZIP (mật khẩu AES-256, chia nhỏ, chú thích), 7Z (nén đặc, ẩn tên file), TAR.GZ, gói tự giải nén SFX (.html) — động cơ chạy trong luồng riêng, tự gợi ý định dạng/mức nén theo loại file.</p>' +
      '<p><b>Mở/giải nén được:</b> ZIP, 7Z, RAR/RAR5, TAR, GZ, BZ2, XZ, ZST, ISO, CAB và các file chia nhỏ; giải nén hàng loạt nhiều file cùng lúc.</p>' +
      '<p><b>An toàn:</b> kiểm tra toàn vẹn CRC32, quét dấu hiệu virus/macro Office (vbaProject.bin)/Trojan và gọi Windows Defender trong bản .exe, sửa chữa file nén hỏng, mã kiểm tra SHA-256.</p>' +
      '<p><b>Tiện ích:</b> Trình thuật sĩ hướng dẫn từng bước, menu chuột phải Explorer, đăng ký mở mặc định các định dạng nén, thư mục giải nén ưa thích, giao diện Retro Hà Nội / Kính 3D trong suốt với độ rõ mặc định 93% (trong suốt 7%).</p>' +
      '<p>Định dạng RAR là độc quyền của RARLAB nên Zip by LeeTrung chỉ <b>giải nén</b> RAR, không tạo file RAR — thay vào đó dùng 7Z cho hiệu quả nén tương đương hoặc tốt hơn.</p>' +
      '<p style="color:#6b7a71;font-size:13px;margin-top:10px">Động cơ nén: zip.js (BSD-3) và 7-Zip (LGPL) chạy trong chương trình. ' +
      'Zip by LeeTrung là phần mềm độc lập, không liên kết với WinRAR/RARLAB.</p></div>');
  }


  /* ---- giao diện (theme) ---- */
  const THEMES = { police: 'Xanh Công an', retro: 'Retro Hà Nội', glass: 'Kính 3D trong suốt' };
  function applyTheme(name, silent) {
    if (!THEMES[name]) name = 'police';
    if (name === 'police') document.body.removeAttribute('data-theme');
    else document.body.setAttribute('data-theme', name);
    try { localStorage.setItem('qba-theme', name); } catch (e) {}
    if (!silent) toast('Đã đổi giao diện: ' + THEMES[name] + '.');
  }
  try { applyTheme(localStorage.getItem('qba-theme') || 'police', true); } catch (e) {}

  /* ---- giải nén hàng loạt nhiều file nén ---- */
  let batchPickPassword = null;
  async function batchExtractTool() {
    const password = await new Promise((resolve) => {
      showInfo('📚 Giải nén hàng loạt',
        '<p style="line-height:1.65;margin-bottom:13px">Chọn <b>nhiều file nén cùng lúc</b> (.zip, .7z, .rar, .tar…), ' +
        'phần mềm giải nén lần lượt từng file vào thư mục riêng mang tên file nén đó, trong thư mục đích bạn chọn.</p>' +
        '<label class="field"><span>Mật khẩu chung (nếu các file nén có đặt, để trống nếu không)</span>' +
        '<input type="password" id="batchPw" autocomplete="off" placeholder="Mật khẩu…"></label>',
        '<button class="btn" id="batchCancel">Hủy</button>' +
        '<button class="btn primary" id="batchOk">Chọn các file nén…</button>');
      $('batchOk').addEventListener('click', () => { const v = $('batchPw').value; closeInfo(); resolve(v); });
      $('batchCancel').addEventListener('click', () => { closeInfo(); resolve(null); });
    });
    if (password == null) return;
    batchPickPassword = password;
    if (IS_APP) {
      try {
        const { parts } = await pickArchiveApp();
        // pickArchiveApp gộp các phần của 1 file; ở chế độ hàng loạt mỗi file là 1 file nén riêng
        await runBatchExtract(parts.map((p) => ({ name: p.name, blob: p.blob })), password);
      } catch (e) { toast('Không mở được hộp chọn file.', true); }
      batchPickPassword = null;
    } else {
      $('archiveInput').click();
    }
  }
  async function runBatchExtract(archives, password) {
    archives = archives.filter((a) => isArchiveName(a.name));
    if (!archives.length) { toast('Chưa chọn file nén nào.', true); return; }
    const writeFile = await makeWriter('rename');
    if (!writeFile) { toast('Đã hủy giải nén hàng loạt.'); return; }
    let okCount = 0, failCount = 0, fileTotal = 0;
    const failures = [];
    for (let i = 0; i < archives.length; i++) {
      const arc = archives[i];
      const folder = arc.name.replace(/\.(tar\.gz|tgz|zip|7z|rar|tar|gz|bz2|xz|zst|iso|cab)$/i, '');
      showProgress('Giải nén hàng loạt',
        '(' + (i + 1) + '/' + archives.length + ') ' + arc.name + '…', i / archives.length * 100);
      await nextFrame();
      try {
        const format = archiveFormatOf(arc.name);
        if (format === 'zip') {
          const reader = new zip.ZipReader(new zip.BlobReader(arc.blob));
          const entries = await reader.getEntries();
          for (const e of entries) {
            if (e.directory) continue;
            const blob = await e.getData(new zip.BlobWriter(), { password: password || undefined });
            const rel = safeEntryPath(e.filename);
            if (rel) { await writeFile(folder + '/' + rel, blob); fileTotal++; }
          }
          await reader.close();
        } else {
          const args = ['x', '-oout', '-y'];
          if (password) args.push('-p' + password);
          args.push('in/' + arc.name);
          const res = await SevenEngine.run([{ path: 'in/' + arc.name, blob: arc.blob }],
            [args], { collectDir: '/job/out' });
          if (res.code !== 0) throw new Error(/password/i.test(res.log) ? 'sai mật khẩu' : 'file hỏng/thiếu phần');
          for (const out of res.outputs) {
            const rel = safeEntryPath(out.path);
            if (rel) { await writeFile(folder + '/' + rel, out.blob); fileTotal++; }
          }
        }
        okCount++;
      } catch (err) {
        failCount++;
        failures.push(arc.name + ' (' + (/password/i.test(String(err.message)) ? 'sai mật khẩu' : 'không đọc được') + ')');
      }
    }
    hideProgress();
    toast('✅ Giải nén hàng loạt xong: ' + okCount + '/' + archives.length + ' file nén, ' +
      fileTotal + ' file bên trong' + (failCount ? ' · lỗi: ' + failures.join(', ') : ''),
      failCount > 0 && okCount === 0);
    addHistory('Giải nén hàng loạt', archives.length + ' file nén',
      okCount + ' thành công · ' + fileTotal + ' file' + (failCount ? ' · ' + failCount + ' lỗi' : ''));
  }


  /* ---- độ trong suốt cửa sổ (mặc định 7% = độ rõ 93%) ---- */
  function applyTransparency(pct, silent) {
    pct = Math.max(0, Math.min(40, Number(pct) || 0));
    document.documentElement.style.setProperty('--win-opacity', String(1 - pct / 100));
    $('transparencyRange').value = String(pct);
    $('transparencyVal').textContent = pct + '%';
    try { localStorage.setItem('qba-transparency', String(pct)); } catch (e) {}
    if (!silent) toast('Độ trong suốt: ' + pct + '% (độ rõ ' + (100 - pct) + '%).');
  }
  $('transparencyRange').addEventListener('input', (e) => applyTransparency(e.target.value, true));
  $('transparencyRange').addEventListener('change', (e) => applyTransparency(e.target.value));
  try {
    const savedT = localStorage.getItem('qba-transparency');
    applyTransparency(savedT == null ? 7 : Number(savedT), true);
  } catch (e) { applyTransparency(7, true); }

  /* ---- Trình thuật sĩ ---- */
  function wizardTool() {
    showInfo('🪄 Trình thuật sĩ',
      '<p style="line-height:1.65;margin-bottom:14px">Bạn muốn làm gì? Trình thuật sĩ sẽ dẫn từng bước.</p>' +
      '<div class="check-col" style="gap:13px">' +
      '<label class="check"><input type="radio" name="wz" value="compress" checked> 🗜️ Nén file / thư mục thành file nén</label>' +
      '<label class="check"><input type="radio" name="wz" value="extract"> 📤 Giải nén một file nén có sẵn</label>' +
      '<label class="check"><input type="radio" name="wz" value="test"> 🛡️ Kiểm tra file nén có hỏng không</label>' +
      '<label class="check"><input type="radio" name="wz" value="scan"> 🦠 Quét an toàn (virus/macro) trong file nén</label>' +
      '</div>',
      '<button class="btn" data-close>Hủy</button><button class="btn primary" id="wzNext">Tiếp tục →</button>');
    $('wzNext').addEventListener('click', async () => {
      const choice = document.querySelector('input[name=wz]:checked').value;
      closeInfo();
      if (choice === 'compress') {
        if (state.staging.some((i) => !i.isDir) && state.mode === 'staging') { openCompressDialog(); return; }
        toast('Bước 1: chọn file/thư mục cần nén. Kéo thả vào cửa sổ cũng được.');
        await actions.addFiles();
        if (state.staging.some((i) => !i.isDir)) openCompressDialog();
      } else {
        if (!(state.mode === 'archive' && state.archive)) {
          toast('Bước 1: chọn file nén cần ' + (choice === 'extract' ? 'giải nén.' : 'kiểm tra.'));
          await actions.open();
        }
        if (state.mode === 'archive' && state.archive) {
          if (choice === 'extract') openExtractDialog();
          else if (choice === 'test') testArchive();
          else virusScanTool();
        }
      }
    });
  }

  /* ---- Sửa chữa file nén ---- */
  async function repairTool() {
    if (state.mode !== 'archive' || !state.archive) {
      toast('Hãy mở file nén cần sửa chữa trước.', true); return;
    }
    const a = state.archive;
    const ok = await confirmDialog('🔧 Sửa chữa file nén',
      'Phần mềm sẽ đọc lại <b>' + esc(a.name) + '</b>, giữ những file còn đọc được và đóng gói lại thành file ZIP mới ' +
      '(<b>' + esc(a.name.replace(/\.[^.]+$/, '')) + '-da-sua.zip</b>). File gốc không bị thay đổi.<br>' +
      'Cách này cứu được phần dữ liệu còn nguyên khi file nén bị hỏng một phần; phần đã mất hẳn thì không khôi phục được.',
      'Sửa chữa ngay');
    if (!ok) return;
    let password = state._archivePassword || '';
    if (a.entries.some((e) => e.encrypted) && !password) {
      const pw = await promptPassword('🔒 File nén có mật khẩu', 'Nhập mật khẩu để sửa chữa file nén.');
      if (pw == null) return;
      password = pw;
    }
    showProgress('Đang sửa chữa', a.name + '…', null);
    await nextFrame();
    const files = a.entries.filter((e) => !e.isDir);
    const writer = new zip.ZipWriter(new zip.BlobWriter('application/zip'), { level: 5 });
    let recovered = 0; const lost = [];
    for (const e of files) {
      try {
        const blob = await extractEntryBlob(e, password, null, true);
        await writer.add(e.path, new zip.BlobReader(blob),
          { lastModDate: e.modified || undefined });
        recovered++;
      } catch (err) { lost.push(e.path); }
      showProgress('Đang sửa chữa', 'Đã cứu ' + recovered + '/' + files.length + ' file…',
        (recovered + lost.length) / files.length * 100);
    }
    const blob = await writer.close();
    hideProgress();
    if (!recovered) {
      toast('Không cứu được file nào — file nén hỏng nặng hoặc sai mật khẩu.', true);
      return;
    }
    const outName = a.name.replace(/\.[^.]+$/, '') + '-da-sua.zip';
    const saved = await saveParts([{ name: outName, blob }], outName);
    if (!saved) { toast('Đã hủy lưu file đã sửa.'); return; }
    showInfo('🔧 Kết quả sửa chữa',
      '<p style="line-height:1.75">Đã cứu <b>' + recovered + '/' + files.length + ' file</b> từ <b>' + esc(a.name) +
      '</b> và đóng gói lại thành <b>' + esc(outName) + '</b> (' + fmtBytes(blob.size) + ').' +
      (lost.length ? '<br><br>Không cứu được ' + lost.length + ' file:<br>' +
        lost.slice(0, 12).map((x) => '• ' + esc(x)).join('<br>') +
        (lost.length > 12 ? '<br>• …' : '') : '<br>Toàn bộ file còn nguyên vẹn.') + '</p>');
    addHistory('Sửa chữa', a.name, 'cứu ' + recovered + '/' + files.length + ' file');
  }

  /* ---- Quét an toàn / virus ---- */
  function scanEntryRisk(path) {
    const name = baseName(path).toLowerCase();
    const ext = extOf(name);
    const risks = [];
    if (name === 'vbaproject.bin') risks.push('Macro Office (vbaProject.bin) — kiểm tra nguồn gốc tài liệu');
    if (name === 'autorun.inf') risks.push('autorun.inf — tự chạy khi cắm USB/đĩa');
    if (['exe','scr','com','pif','msi','dll','sys','cpl'].includes(ext)) risks.push('File chương trình thực thi');
    if (['bat','cmd','ps1','vbs','js','jse','wsf','hta','reg'].includes(ext)) risks.push('Script chạy lệnh hệ thống');
    if (ext === 'lnk') risks.push('Shortcut — có thể trỏ tới lệnh độc');
    if (/\.(pdf|docx?|xlsx?|pptx?|jpg|png|txt)\.(exe|scr|bat|cmd|ps1|vbs|js|lnk)$/.test(name))
      risks.push('Đuôi file kép giả dạng tài liệu — dấu hiệu lừa đảo rõ rệt');
    if (/[\u202e\u200f]/.test(path)) risks.push('Tên file chứa ký tự đảo chiều (giả mạo đuôi file)');
    return risks;
  }

  async function inspectEntryDeep(entry) {
    // kiểm tra nội dung thật: EICAR, giả mạo định dạng, macro Office, file nén lồng nhau
    const risks = [];
    if (state.mode !== 'archive' || !state.archive) return risks;
    if (!entry.size || entry.size > 25 * 1024 * 1024) return risks;
    const ext = extOf(entry.path);
    const interesting = ['docx','docm','xlsx','xlsm','pptx','pptm','doc','xls','ppt','pdf','jpg','jpeg','png','txt','zip','7z','rar','jar','apk']
      .includes(ext) || scanEntryRisk(entry.path).length;
    if (!interesting) return risks;
    let blob;
    try { blob = await extractEntryBlob(entry, state._archivePassword || ''); }
    catch (e) { return risks; }
    const head = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
    const headText = new TextDecoder('latin1').decode(head);
    if (headText.includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE')) {
      risks.push('Chứa chuỗi kiểm tra virus EICAR');
    }
    const isMZ = head[0] === 0x4D && head[1] === 0x5A;
    if (isMZ && !['exe','dll','scr','sys','com'].includes(ext)) {
      risks.push('Nội dung là chương trình Windows (MZ) nhưng đuôi file là .' + (ext || '?') + ' — giả mạo định dạng');
    }
    const isPK = head[0] === 0x50 && head[1] === 0x4B;
    const officeExts = ['docx','docm','xlsx','xlsm','pptx','pptm'];
    if (isPK && officeExts.includes(ext)) {
      try {
        const r = new zip.ZipReader(new zip.BlobReader(blob));
        const inner = await r.getEntries();
        if (inner.some((i) => /vbaProject\.bin$/i.test(i.filename))) {
          risks.push('Tài liệu Office chứa macro (vbaProject.bin)');
        }
        await r.close();
      } catch (e) {}
    } else if (isPK && !['zip','jar','apk','epub','odt','ods','odp'].includes(ext)) {
      risks.push('File nén ZIP lồng bên trong, đuôi .' + (ext || '?'));
    }
    const isRar = headText.startsWith('Rar!');
    const is7z = head[0] === 0x37 && head[1] === 0x7A && head[2] === 0xBC && head[3] === 0xAF;
    if ((isRar || is7z) && !['rar','7z'].includes(ext)) {
      risks.push('File nén ' + (isRar ? 'RAR' : '7Z') + ' lồng bên trong, đuôi .' + (ext || '?'));
    }
    return risks;
  }
  async function virusScanTool() {
    const entries = currentEntries().filter((e) => !e.isDir);
    if (!entries.length) { toast('Chưa có file nào để quét. Hãy mở file nén hoặc thêm file vào danh sách.', true); return; }
    showProgress('Đang quét an toàn', entries.length + ' file…', null);
    await nextFrame();
    const findings = [];
    for (const e of entries) {
      const risks = scanEntryRisk(e.path).concat(await inspectEntryDeep(e));
      if (risks.length) findings.push({ path: e.path, risks: [...new Set(risks)] });
    }
    hideProgress();
    const targetName = state.mode === 'archive' && state.archive ? state.archive.name : 'Danh sách chờ nén';
    let body = '<p style="line-height:1.7;margin-bottom:12px">Đã quét <b>' + entries.length + ' file</b> trong <b>' +
      esc(targetName) + '</b> theo dấu hiệu rủi ro: file thực thi, script, macro Office (vbaProject.bin), ' +
      'autorun, shortcut, đuôi file kép giả dạng.</p>';
    if (!findings.length) {
      body += '<div class="summary">✅ Không phát hiện dấu hiệu rủi ro nào trong danh sách file.</div>';
    } else {
      body += '<div class="warn" style="margin:0 0 12px">⚠️ Phát hiện ' + findings.length +
        ' file cần chú ý. Không phải cứ có cảnh báo là virus — hãy chắc chắn về nguồn gốc trước khi mở/chạy.</div>' +
        findings.slice(0, 30).map((f) =>
          '<div class="profile-row"><span style="font-size:19px">🦠</span><div class="grow"><b>' + esc(f.path) +
          '</b><div class="sub">' + esc(f.risks.join(' · ')) + '</div></div></div>').join('') +
        (findings.length > 30 ? '<p class="hint">… và ' + (findings.length - 30) + ' file nữa.</p>' : '');
    }
    const canDefender = IS_APP && state.mode === 'archive' && state.archive && state.archive.sourcePath;
    body += '<p class="hint" style="margin-top:12px">' + (canDefender
      ? 'Bấm “Quét bằng Windows Defender” để quét sâu file nén này bằng trình diệt virus sẵn có của Windows.'
      : 'Quét sâu bằng Windows Defender có trong bản .exe khi mở file nén trực tiếp từ máy.') + '</p>';
    showInfo('🦠 Quét an toàn / Virus', body,
      (findings.length ? '<button class="btn danger" id="scanQuarantine">🧫 Cách ly ' + findings.length + ' file nguy hiểm</button>' : '') +
      (canDefender ? '<button class="btn" id="scanDefender">🛡️ Quét bằng Windows Defender</button>' : '') +
      '<button class="btn" id="scanVt">🌐 Tra VirusTotal</button>' +
      (IS_APP && state.mode === 'archive' && state.archive && state.archive.sourcePath
        ? '<button class="btn" id="scanClam">🦠 Quét bằng ClamAV</button>' : '') +
      '<button class="btn primary" data-close>Đóng</button>');
    const qBtn = $('scanQuarantine');
    if (qBtn) qBtn.addEventListener('click', () => { closeInfo(); quarantineFindings(findings); });
    addHistory('Quét an toàn', targetName, findings.length ? findings.length + ' cảnh báo' : 'không có cảnh báo');
    const vtBtn = $('scanVt');
    if (vtBtn) vtBtn.addEventListener('click', async () => {
      let key = '';
      try { key = localStorage.getItem('qba-vt-key') || ''; } catch (e) {}
      if (!key) {
        toast('Chưa có khóa API VirusTotal. Vào Cài đặt → Quét virus nâng cao để dán khóa (miễn phí tại virustotal.com).', true);
        return;
      }
      const targets = findings.length ? findings : entries.slice(0, 5).map((e) => ({ path: e.path }));
      showProgress('Đang tra VirusTotal', 'Chỉ gửi mã băm SHA-256, không tải file lên…', null);
      const lines = [];
      try {
        for (const f of targets.slice(0, 10)) {
          const entry = entries.find((e) => e.path === f.path);
          if (!entry) continue;
          const blob = state.mode === 'archive'
            ? await extractEntryBlob(entry, state._archivePassword || '')
            : await entry.getBlob();
          const hash = await sha256Hex(blob);
          const res = await fetch('https://www.virustotal.com/api/v3/files/' + hash,
            { headers: { 'x-apikey': key } });
          if (res.status === 404) { lines.push('• ' + f.path + ': VirusTotal chưa từng thấy file này.'); continue; }
          if (!res.ok) throw new Error('VirusTotal trả mã ' + res.status);
          const data = await res.json();
          const stats = data.data.attributes.last_analysis_stats || {};
          lines.push('• ' + f.path + ': ' + (stats.malicious || 0) + ' trình diệt báo độc, ' +
            (stats.suspicious || 0) + ' nghi ngờ, ' + (stats.harmless || 0) + ' an toàn.');
        }
        hideProgress();
        showInfo('🌐 Kết quả VirusTotal',
          '<p style="line-height:1.8">' + lines.map(esc).join('<br>') + '</p>');
      } catch (err) {
        hideProgress();
        toast('Không tra được VirusTotal: ' + (err.message || err) +
          ' (trình duyệt có thể chặn kết nối trực tiếp; bản .exe ổn định hơn).', true);
      }
    });
    const clamBtn = $('scanClam');
    if (clamBtn) clamBtn.addEventListener('click', async () => {
      let clam = '';
      try { clam = localStorage.getItem('qba-clam-path') || ''; } catch (e) {}
      if (!clam) {
        toast('Chưa cấu hình đường dẫn clamscan.exe. Vào Cài đặt → Quét virus nâng cao.', true);
        return;
      }
      closeInfo();
      showProgress('ClamAV đang quét', state.archive.name + '…', null);
      try {
        const res = await Neutralino.os.execCommand(
          quoteArg(clam) + ' --no-summary ' + quoteArg(state.archive.sourcePath));
        hideProgress();
        const out = ((res && (res.stdOut || res.stdErr)) || '').trim();
        showInfo('🦠 Kết quả ClamAV',
          '<div class="preview-text">' + esc(out.slice(-3000) || 'ClamAV đã quét xong.') + '</div>');
      } catch (err) {
        hideProgress();
        toast('Không gọi được ClamAV. Kiểm tra lại đường dẫn clamscan.exe trong Cài đặt.', true);
      }
    });
    const btn = $('scanDefender');
    if (btn) btn.addEventListener('click', async () => {
      closeInfo();
      showProgress('Windows Defender đang quét', state.archive.name + '…', null);
      try {
        const cmd = '"C:\\Program Files\\Windows Defender\\MpCmdRun.exe" -Scan -ScanType 3 -File "' +
          state.archive.sourcePath + '"';
        const res = await Neutralino.os.execCommand(cmd);
        hideProgress();
        const out = ((res && (res.stdOut || res.stdErr)) || '').trim();
        showInfo('🛡️ Kết quả Windows Defender',
          '<div class="preview-text">' + esc(out.slice(-3000) || 'Windows Defender đã quét xong, không có thông báo bất thường.') + '</div>');
      } catch (err) {
        hideProgress();
        toast('Không gọi được Windows Defender trên máy này.', true);
      }
    });
  }

  /* ---- Chú thích file nén ---- */
  async function commentTool() {
    if (state.mode === 'archive' && state.archive) {
      const a = state.archive;
      if (a.format !== 'zip') {
        showInfo('💬 Chú thích',
          '<p style="line-height:1.7">Chú thích gắn trong file chỉ hỗ trợ định dạng <b>ZIP</b>. ' +
          'File đang mở là ' + esc(a.format.toUpperCase()) + ' nên không gắn chú thích được.</p>');
        return;
      }
      const text = await new Promise((resolve) => {
        showInfo('💬 Chú thích trong file nén',
          '<label class="field"><span>Nội dung chú thích của ' + esc(a.name) + '</span>' +
          '<textarea id="commentText" rows="4" placeholder="Ví dụ: Hồ sơ tháng 12/2026 — Tổ An ninh">' +
          esc(a.comment || '') + '</textarea></label>' +
          '<p class="hint">Lưu chú thích sẽ ghi lại file nén' +
          (IS_APP && a.sourcePath ? ' ngay tại vị trí cũ.' : ' thành bản mới để bạn lưu/tải xuống.') + '</p>',
          '<button class="btn" id="cmCancel">Hủy</button><button class="btn primary" id="cmSave">Lưu chú thích</button>');
        $('cmSave').addEventListener('click', () => { const v = $('commentText').value; closeInfo(); resolve(v); });
        $('cmCancel').addEventListener('click', () => { closeInfo(); resolve(null); });
      });
      if (text == null) return;
      showProgress('Đang ghi chú thích', a.name + '…', null);
      try {
        const writer = new zip.ZipWriter(new zip.BlobWriter('application/zip'));
        await writer.appendZip(new zip.BlobReader(a.parts[0].blob));
        const blob = await writer.close(text ? new TextEncoder().encode(text) : undefined);
        const saved = await saveModifiedArchive(blob);
        hideProgress();
        if (!saved) { toast('Đã hủy lưu chú thích.'); return; }
        toast('Đã lưu chú thích vào ' + a.name + '.');
        await openArchive([{ name: a.name, blob }], IS_APP ? saved : a.sourcePath);
      } catch (err) {
        hideProgress();
        toast('Không ghi được chú thích: ' + (err.message || err), true);
      }
      return;
    }
    if (state.staging.some((i) => !i.isDir)) {
      openCompressDialog();
      setTimeout(() => $('cComment').focus(), 60);
      toast('Nhập chú thích ở ô cuối hộp thoại nén (chỉ định dạng ZIP).');
      return;
    }
    toast('Hãy mở file nén ZIP hoặc thêm file vào danh sách chờ nén trước.', true);
  }

  /* ---- SFX ---- */
  function sfxTool() {
    if (!state.staging.some((i) => !i.isDir) || state.mode === 'archive') {
      toast('SFX tạo gói tự giải nén từ danh sách chờ nén. Hãy kéo thả file vào danh sách trước, hoặc đóng file nén đang mở (menu Tập tin).', true);
      return;
    }
    openCompressDialog();
    document.querySelectorAll('input[name=cFormat]').forEach((r) => { r.checked = r.value === 'sfx'; });
    syncCompressForm();
  }

  /* ---- Thư mục giải nén ưa thích ---- */
  async function favDestTool() {
    let current = '';
    try { current = localStorage.getItem('qba-fav-dest') || ''; } catch (e) {}
    if (!IS_APP) {
      showInfo('⭐ Thư mục giải nén ưa thích',
        '<p style="line-height:1.7">Trong bản .exe, bạn chọn sẵn một thư mục đích ưa thích — ' +
        'mỗi lần giải nén phần mềm tự ghi vào đó, không hỏi lại. ' +
        'Bản demo trình duyệt bị giới hạn quyền truy cập thư mục nên mỗi lần giải nén vẫn hỏi thư mục đích.</p>');
      return;
    }
    const choice = await new Promise((resolve) => {
      showInfo('⭐ Thư mục giải nén ưa thích',
        '<p style="line-height:1.7;margin-bottom:10px">' + (current
          ? 'Hiện tại: <b>' + esc(current) + '</b><br>Giải nén sẽ tự ghi vào thư mục này.'
          : 'Chưa đặt thư mục ưa thích — mỗi lần giải nén phần mềm sẽ hỏi thư mục đích.') + '</p>',
        (current ? '<button class="btn danger" id="favClear">Bỏ thư mục ưa thích</button>' : '') +
        '<button class="btn" id="favCancel">Đóng</button>' +
        '<button class="btn primary" id="favPick">Chọn thư mục…</button>');
      $('favPick').addEventListener('click', () => { closeInfo(); resolve('pick'); });
      $('favCancel').addEventListener('click', () => { closeInfo(); resolve(null); });
      const clear = $('favClear');
      if (clear) clear.addEventListener('click', () => { closeInfo(); resolve('clear'); });
    });
    if (choice === 'clear') {
      try { localStorage.removeItem('qba-fav-dest'); } catch (e) {}
      toast('Đã bỏ thư mục giải nén ưa thích.');
    } else if (choice === 'pick') {
      const dir = await Neutralino.os.showFolderDialog('Chọn thư mục giải nén ưa thích');
      if (dir) {
        try { localStorage.setItem('qba-fav-dest', dir); } catch (e) {}
        toast('⭐ Từ nay giải nén sẽ tự ghi vào: ' + dir);
      }
    }
  }


  function applyViewPrefs() {
    try {
      document.body.classList.toggle('view-icons',
        localStorage.getItem('qba-view-mode') === 'icons');
      document.body.classList.toggle('gridlines',
        localStorage.getItem('qba-gridlines') === '1');
      const fs = localStorage.getItem('qba-font-size');
      if (fs) document.documentElement.style.setProperty('--table-font', fs + 'px');
    } catch (e) {}
  }
  applyViewPrefs();

  /* ---- kho giao diện màu ---- */
  const THEME_PRESETS = [
    { id: 'cong-an', name: 'Xanh Công an', sw: 'linear-gradient(135deg,#0a4a34,#d4af37)', base: 'cong-an' },
    { id: 'retro-hanoi', name: 'Retro Hà Nội', sw: 'linear-gradient(135deg,#f3e5cf,#b4552d)', base: 'retro' },
    { id: 'glass', name: 'Kính 3D trong suốt', sw: 'linear-gradient(135deg,#0f172a,#38bdf8)', base: 'glass' },
    { id: 'gold-black', name: 'Vàng Đen Hoàng Gia', sw: 'linear-gradient(135deg,#111,#d4af37)',
      vars: { '--green-900':'#17130a','--green-800':'#241d10','--green-700':'#3a2f18','--green-100':'#f3ead2','--gold':'#d4af37','--gold-light':'#f0d98c','--bg':'#14110b','--card':'#211c13','--panel2':'#1b1710','--hover':'#2a2317','--input-bg':'#17130d','--ink':'#f3ead2','--muted':'#b8a888','--line':'#453a24','--sel':'#3a2f18','--sel-border':'#d4af37' } },
    { id: 'cobalt', name: 'Xanh Cobalt', sw: 'linear-gradient(135deg,#1e3a8a,#60a5fa)',
      vars: { '--green-900':'#172554','--green-800':'#1e3a8a','--green-700':'#2563eb','--green-100':'#dbeafe','--gold':'#f59e0b','--gold-light':'#fcd34d','--sel':'#dbeafe','--sel-border':'#93c5fd' } },
    { id: 'royal-purple', name: 'Tím Hoàng Gia', sw: 'linear-gradient(135deg,#4c1d95,#c084fc)',
      vars: { '--green-900':'#2e1065','--green-800':'#4c1d95','--green-700':'#7c3aed','--green-100':'#ede9fe','--gold':'#f59e0b','--gold-light':'#fcd34d','--sel':'#ede9fe','--sel-border':'#c4b5fd' } },
    { id: 'rose', name: 'Hồng Hoa', sw: 'linear-gradient(135deg,#9f1239,#fda4af)',
      vars: { '--green-900':'#4c0519','--green-800':'#9f1239','--green-700':'#e11d48','--green-100':'#ffe4e6','--gold':'#f59e0b','--gold-light':'#fcd34d','--sel':'#ffe4e6','--sel-border':'#fda4af' } },
    { id: 'crimson', name: 'Đỏ Cờ', sw: 'linear-gradient(135deg,#7f1d1d,#ef4444)',
      vars: { '--green-900':'#450a0a','--green-800':'#991b1b','--green-700':'#dc2626','--green-100':'#fee2e2','--gold':'#facc15','--gold-light':'#fde68a','--sel':'#fee2e2','--sel-border':'#fca5a5' } },
    { id: 'amber', name: 'Cam Hổ Phách', sw: 'linear-gradient(135deg,#92400e,#fbbf24)',
      vars: { '--green-900':'#451a03','--green-800':'#92400e','--green-700':'#d97706','--green-100':'#fef3c7','--gold':'#b45309','--gold-light':'#f59e0b','--sel':'#fef3c7','--sel-border':'#fcd34d' } },
    { id: 'emerald', name: 'Ngọc Lục Bảo', sw: 'linear-gradient(135deg,#065f46,#34d399)',
      vars: { '--green-900':'#022c22','--green-800':'#065f46','--green-700':'#059669','--green-100':'#d1fae5','--gold':'#d4af37','--gold-light':'#f0d98c','--sel':'#d1fae5','--sel-border':'#6ee7b7' } },
    { id: 'jade', name: 'Ngọc Bích', sw: 'linear-gradient(135deg,#134e4a,#2dd4bf)',
      vars: { '--green-900':'#042f2e','--green-800':'#115e59','--green-700':'#0d9488','--green-100':'#ccfbf1','--gold':'#d4af37','--gold-light':'#f0d98c','--sel':'#ccfbf1','--sel-border':'#5eead4' } },
    { id: 'slate', name: 'Xám Đá', sw: 'linear-gradient(135deg,#1e293b,#94a3b8)',
      vars: { '--green-900':'#0f172a','--green-800':'#1e293b','--green-700':'#475569','--green-100':'#e2e8f0','--gold':'#38bdf8','--gold-light':'#7dd3fc','--sel':'#e2e8f0','--sel-border':'#94a3b8' } },
    { id: 'espresso', name: 'Nâu Cà Phê', sw: 'linear-gradient(135deg,#3f2d20,#b08968)',
      vars: { '--green-900':'#2b1d13','--green-800':'#4a3423','--green-700':'#7f5539','--green-100':'#ede0d4','--gold':'#ddb892','--gold-light':'#e6ccb2','--bg':'#f5efe8','--sel':'#ede0d4','--sel-border':'#b08968' } },
    { id: 'pure-white', name: 'Trắng Tinh Khiết', sw: 'linear-gradient(135deg,#ffffff,#cbd5e1)',
      vars: { '--green-900':'#334155','--green-800':'#475569','--green-700':'#64748b','--green-100':'#f1f5f9','--gold':'#0ea5e9','--gold-light':'#38bdf8','--bg':'#f8fafc','--card':'#ffffff','--sel':'#e0f2fe','--sel-border':'#7dd3fc' } }
  ];
  let themeCycleTimer = null;
  function applyThemePreset(preset) {
    const root = document.documentElement;
    const varNames = ['--green-900','--green-800','--green-700','--green-100','--gold','--gold-light',
      '--bg','--card','--panel2','--hover','--input-bg','--ink','--muted','--line','--sel','--sel-border'];
    varNames.forEach((v) => root.style.removeProperty(v));
    if (preset.base) {
      applyTheme(preset.base, true);
    } else {
      document.body.dataset.theme = 'cong-an';
      Object.entries(preset.vars || {}).forEach(([k, v]) => root.style.setProperty(k, v));
      try { localStorage.setItem('qba-theme-preset', preset.id); } catch (e) {}
    }
    toast('🎨 Giao diện: ' + preset.name);
  }
  function themesModal() {
    let current = '';
    try { current = localStorage.getItem('qba-theme-preset') || ''; } catch (e) {}
    const cycle = (() => { try { return localStorage.getItem('qba-theme-cycle') === '1'; } catch (e) { return false; } })();
    showInfo('🎨 Kho giao diện màu',
      '<div class="theme-grid">' + THEME_PRESETS.map((t) =>
        '<button class="theme-card' + (t.id === current ? ' active' : '') + '" data-theme-preset="' + t.id + '">' +
        '<div class="theme-swatch" style="background:' + t.sw + '"></div><b>' + esc(t.name) + '</b></button>'
      ).join('') + '</div>' +
      '<label class="check" style="margin-top:16px"><input type="checkbox" id="themeCycle"' +
      (cycle ? ' checked' : '') + '> Tự động đổi màu giao diện mỗi 10 giây</label>');
    document.querySelectorAll('[data-theme-preset]').forEach((el) => {
      el.addEventListener('click', () => {
        const preset = THEME_PRESETS.find((t) => t.id === el.dataset.themePreset);
        if (preset) applyThemePreset(preset);
        themesModal();
      });
    });
    $('themeCycle').addEventListener('change', (e) => {
      try { localStorage.setItem('qba-theme-cycle', e.target.checked ? '1' : '0'); } catch (err) {}
      startThemeCycle(e.target.checked);
    });
  }
  function startThemeCycle(on) {
    if (themeCycleTimer) { clearInterval(themeCycleTimer); themeCycleTimer = null; }
    if (!on) return;
    let i = 0;
    themeCycleTimer = setInterval(() => {
      applyThemePreset(THEME_PRESETS[i % THEME_PRESETS.length]);
      i++;
    }, 10000);
  }
  try {
    const savedPreset = THEME_PRESETS.find((t) => t.id === localStorage.getItem('qba-theme-preset'));
    if (savedPreset && savedPreset.vars) {
      Object.entries(savedPreset.vars).forEach(([k, v]) =>
        document.documentElement.style.setProperty(k, v));
    }
    if (localStorage.getItem('qba-theme-cycle') === '1') startThemeCycle(true);
  } catch (e) {}

  /* ---- mục ưa thích ---- */
  function loadFavorites() {
    try { return JSON.parse(localStorage.getItem('qba-favorites') || '[]'); } catch (e) { return []; }
  }
  function saveFavorites(list) {
    try { localStorage.setItem('qba-favorites', JSON.stringify(list)); } catch (e) {}
  }
  function favoritesModal() {
    const list = loadFavorites();
    const canAdd = state.mode === 'archive' && state.archive;
    showInfo('⭐ Mục ưa thích của tôi',
      (list.length ? list.map((f, i) =>
        '<div class="profile-row"><span style="font-size:19px">⭐</span><div class="grow"><b>' + esc(f.label) +
        '</b><div class="sub">' + esc(f.path || 'Bản demo trình duyệt chỉ nhớ tên') + '</div></div>' +
        '<button class="btn small" data-fav-open="' + i + '">Mở</button>' +
        '<button class="btn small danger" data-fav-del="' + i + '">Xóa</button></div>').join('')
        : '<p style="line-height:1.7">Chưa có mục ưa thích nào. Mở một file nén rồi bấm “Thêm file đang mở” để ghim tại đây.</p>'),
      (canAdd ? '<button class="btn" id="favAdd">➕ Thêm file đang mở</button>' : '') +
      '<button class="btn primary" data-close>Đóng</button>');
    const add = $('favAdd');
    if (add) add.addEventListener('click', () => {
      const list2 = loadFavorites();
      list2.unshift({ label: state.archive.name, path: state.archive.sourcePath || '' });
      saveFavorites(list2.slice(0, 30));
      favoritesModal();
    });
    document.querySelectorAll('[data-fav-del]').forEach((el) => {
      el.addEventListener('click', () => {
        const list2 = loadFavorites();
        list2.splice(Number(el.dataset.favDel), 1);
        saveFavorites(list2);
        favoritesModal();
      });
    });
    document.querySelectorAll('[data-fav-open]').forEach((el) => {
      el.addEventListener('click', async () => {
        const f = loadFavorites()[Number(el.dataset.favOpen)];
        closeInfo();
        if (!f) return;
        if (IS_APP && f.path) {
          try {
            const buf = await Neutralino.filesystem.readBinaryFile(f.path);
            await openArchive([{ name: f.label, blob: new Blob([buf]) }], f.path);
          } catch (err) { toast('Không mở được file ưa thích — có thể đã bị di chuyển.', true); }
        } else {
          toast('Bản demo trình duyệt không mở lại được file theo đường dẫn; bản .exe mở trực tiếp tại đây.');
          actions.open();
        }
      });
    });
  }

  /* ---- menu chuột phải trong bảng file ---- */
  document.addEventListener('contextmenu', (e) => {
    const tr = e.target.closest('#fileRows tr[data-row]');
    document.querySelectorAll('.context-menu').forEach((m) => m.remove());
    if (!tr) return;
    e.preventDefault();
    const path = tr.dataset.row;
    if (!state.selected.has(path)) { state.selected.clear(); state.selected.add(path); render(); }
    const entry = currentEntries().find((x) => x.path === path);
    const menu = document.createElement('div');
    menu.className = 'context-menu';
    menu.innerHTML =
      (entry && entry.isDir ? '<button data-ctx="openDir">📁 Mở thư mục</button>' : '') +
      (state.mode === 'archive' ? '<button data-ctx="extract">📤 Giải nén mục đã chọn…</button>' : '') +
      (state.mode === 'staging' ? '<button data-ctx="compress">🗜️ Nén danh sách này…</button>' : '') +
      '<button data-ctx="view">👁 Xem trước</button>' +
      '<button data-ctx="scan">🦠 Quét an toàn</button>' +
      '<button data-ctx="copyName">📋 Sao chép tên</button>' +
      '<hr><button data-ctx="delete">🗑 Xóa khỏi danh sách/file nén</button>';
    menu.style.left = Math.min(e.clientX, innerWidth - 260) + 'px';
    menu.style.top = Math.min(e.clientY, innerHeight - 300) + 'px';
    document.body.appendChild(menu);
    menu.querySelectorAll('[data-ctx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const act = btn.dataset.ctx;
        menu.remove();
        if (act === 'openDir') { state.currentDir = path; state.selected.clear(); render(); }
        else if (act === 'extract') openExtractDialog();
        else if (act === 'compress') openCompressDialog();
        else if (act === 'view') viewSelected();
        else if (act === 'scan') virusScanTool();
        else if (act === 'copyName') {
          try { await navigator.clipboard.writeText(path); toast('Đã sao chép: ' + path); }
          catch (err) { toast(path); }
        } else if (act === 'delete') actions.delete();
      });
    });
    setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }), 0);
  });


  /* ---- chọn tối ưu tự động theo loại file ---- */
  $('cSmart').addEventListener('click', () => {
    const files = state.staging.filter((i) => !i.isDir);
    if (!files.length) return;
    const total = files.reduce((sum, i) => sum + (i.size || 0), 0) || 1;
    const mediaExts = ['jpg','jpeg','png','gif','webp','mp4','mkv','avi','mov','mp3','aac','zip','7z','rar','gz','xz','docx','xlsx','pptx','pdf'];
    const exeExts = ['exe','dll','sys','ocx'];
    const mediaRatio = files.filter((i) => mediaExts.includes(extOf(i.path)))
      .reduce((sum, i) => sum + (i.size || 0), 0) / total;
    const exeRatio = files.filter((i) => exeExts.includes(extOf(i.path)))
      .reduce((sum, i) => sum + (i.size || 0), 0) / total;
    const setFormat = (v) => document.querySelectorAll('input[name=cFormat]')
      .forEach((r) => { r.checked = r.value === v; });
    let why;
    if (mediaRatio > 0.75) {
      setFormat('zip'); $('cLevel').value = '1';
      why = 'phần lớn là ảnh/video/file đã nén sẵn — ZIP mức nhanh nhất cho tốc độ cao nhất, dung lượng gần như không đổi dù nén mạnh.';
    } else if (exeRatio > 0.4) {
      setFormat('7z'); $('cLevel').value = '9'; $('cSolid').checked = true;
      $('cFilter').value = 'bcj'; $('cDict').value = '64';
      why = 'nhiều file chương trình — 7Z mức tốt nhất + bộ lọc BCJ cho dung lượng nhỏ nhất.';
    } else if (files.length >= 20) {
      setFormat('7z'); $('cLevel').value = '5'; $('cSolid').checked = true;
      $('cFilter').value = 'auto'; $('cDict').value = '32';
      why = 'nhiều file nhỏ — 7Z nén đặc (solid) mức thường cân bằng tốt nhất giữa tốc độ và dung lượng.';
    } else {
      setFormat('7z'); $('cLevel').value = '1'; $('cSolid').checked = true;
      why = 'dữ liệu hỗn hợp — 7Z mức 1 nhanh gần bằng ZIP mà file nhỏ hơn rõ rệt.';
    }
    syncCompressForm();
    toast('🤖 Đã chọn tối ưu: ' + why);
  });

  /* ---- đo tốc độ nén ---- */
  async function benchmarkTool() {
    const ok = await confirmDialog('⚡ Đo tốc độ nén',
      'Phần mềm sẽ tạo dữ liệu mẫu khoảng <b>5 MB</b> (văn bản, mã nguồn, dữ liệu nhị phân, dữ liệu ngẫu nhiên) ' +
      'rồi nén thử bằng 4 cấu hình để đo tốc độ và dung lượng ngay trên máy này. Mất vài giây.',
      'Bắt đầu đo');
    if (!ok) return;
    showProgress('Đang đo tốc độ nén', 'Tạo dữ liệu mẫu…', null);
    await nextFrame();
    let seed = 42;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const words = 'công an xã quảng bị an ninh trật tự văn bản hồ sơ báo cáo đồng chí nhân dân '.split(' ');
    let text = '';
    for (let i = 0; i < 60000; i++) text += words[Math.floor(rnd() * words.length)] + ' ';
    let code = '';
    for (let i = 0; i < 20000; i++) code += 'function fn' + (i % 500) + '(x){return x*' + (i % 97) + ';}\n';
    const bin = new Uint8Array(2 * 1024 * 1024);
    for (let i = 0; i < bin.length; i++) bin[i] = (i * 7 + (i >> 8)) % 251;
    const rand = new Uint8Array(1024 * 1024);
    crypto.getRandomValues(rand.subarray(0, 65536));
    for (let i = 65536; i < rand.length; i++) rand[i] = rand[i % 65536] ^ (i & 255);
    const mk = (path, data) => ({ path, size: data.length, isDir: false, modified: null,
      getBlob: async () => new Blob([data]) });
    const items = [mk('van-ban.txt', new TextEncoder().encode(text)),
      mk('ma-nguon.js', new TextEncoder().encode(code)),
      mk('du-lieu.bin', bin), mk('ngau-nhien.bin', rand)];
    const total = items.reduce((sum, i) => sum + i.size, 0);
    const cases = [
      ['⚡ ZIP nhanh nhất (mức 1)', () => buildZipArchive('bench', 1, 0, '', '', () => {}, items)],
      ['ZIP thường (mức 5)', () => buildZipArchive('bench', 5, 0, '', '', () => {}, items)],
      ['⚡ 7Z nhanh (mức 1, solid)', () => build7zArchive('bench', '7z', 1, 0, '', true, false, () => {}, items, {})],
      ['🏆 7Z tối đa (mức 9, từ điển 128 MB)', () => build7zArchive('bench', '7z', 9, 0, '', true, false, () => {}, items, { dictMb: 128, solidBlock: 'on' })]
    ];
    const rows = [];
    try {
      for (const [label, run] of cases) {
        showProgress('Đang đo tốc độ nén', label + '…', null);
        await nextFrame();
        const t0 = performance.now();
        const parts = await run();
        const secs = (performance.now() - t0) / 1000;
        const size = parts.reduce((sum, p) => sum + p.blob.size, 0);
        rows.push({ label, size, secs, mbps: total / 1048576 / secs });
      }
    } catch (err) {
      hideProgress();
      toast('Đo tốc độ thất bại: ' + (err.message || err), true);
      return;
    }
    hideProgress();
    const fastest = rows.reduce((a, b) => (b.secs < a.secs ? b : a));
    const smallest = rows.reduce((a, b) => (b.size < a.size ? b : a));
    showInfo('⚡ Kết quả đo tốc độ nén',
      '<p style="line-height:1.65;margin-bottom:12px">Dữ liệu mẫu <b>' + fmtBytes(total) +
      '</b> nén ngay trên máy này:</p>' +
      rows.map((r) =>
        '<div class="profile-row"><div class="grow"><b>' + esc(r.label) + '</b>' +
        '<div class="sub">' + fmtBytes(r.size) + ' (nhỏ hơn ' +
        Math.round((1 - r.size / total) * 100) + '%) · ' +
        r.secs.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' giây · ' +
        r.mbps.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' MB/giây</div></div>' +
        (r === fastest ? '<span class="badge">NHANH NHẤT</span>' : '') +
        (r === smallest ? '<span class="badge">NHỎ NHẤT</span>' : '') + '</div>').join('') +
      '<p class="hint" style="margin-top:12px">Kinh nghiệm: cần tốc độ chọn ZIP nhanh hoặc 7Z mức 1; ' +
      'cần file nhỏ nhất cho hồ sơ lưu trữ chọn 7Z tối đa. Ảnh/video đã nén sẵn thì mức nén cao không giúp nhỏ thêm.</p>');
    addHistory('Đo tốc độ nén', fmtBytes(total),
      'nhanh nhất ' + fastest.label + ' · nhỏ nhất ' + smallest.label);
  }

  /* ---- chuyển đổi định dạng file nén ---- */
  async function convertTool() {
    if (state.mode !== 'archive' || !state.archive) {
      toast('Hãy mở file nén cần chuyển đổi trước.', true); return;
    }
    const a = state.archive;
    const choice = await new Promise((resolve) => {
      showInfo('🔄 Chuyển đổi định dạng',
        '<p style="line-height:1.65;margin-bottom:12px">Chuyển <b>' + esc(a.name) + '</b> (' +
        esc(a.format.toUpperCase()) + ') sang định dạng:</p>' +
        '<div class="check-col">' +
        '<label class="check"><input type="radio" name="cvFmt" value="zip" checked> ZIP — tương thích mọi máy</label>' +
        '<label class="check"><input type="radio" name="cvFmt" value="7z"> 7Z — dung lượng nhỏ nhất</label>' +
        '<label class="check"><input type="radio" name="cvFmt" value="targz"> TAR.GZ — máy chủ/Linux</label>' +
        '</div>',
        '<button class="btn" id="cvCancel">Hủy</button><button class="btn primary" id="cvGo">Chuyển đổi</button>');
      $('cvGo').addEventListener('click', () => {
        const v = document.querySelector('input[name=cvFmt]:checked').value;
        closeInfo(); resolve(v);
      });
      $('cvCancel').addEventListener('click', () => { closeInfo(); resolve(null); });
    });
    if (!choice) return;
    let password = state._archivePassword || '';
    if (a.entries.some((e) => e.encrypted) && !password) {
      const pw = await promptPassword('🔒 File nén có mật khẩu', 'Nhập mật khẩu để chuyển đổi.');
      if (pw == null) return;
      password = pw;
    }
    showProgress('Đang chuyển đổi', a.name + '…', null);
    try {
      const items = [];
      for (const e of a.entries) {
        if (e.isDir) { items.push({ path: e.path, size: 0, isDir: true, modified: e.modified, getBlob: async () => null }); continue; }
        const blob = await extractEntryBlob(e, password);
        items.push({ path: e.path, size: blob.size, isDir: false, modified: e.modified,
          getBlob: async () => blob });
      }
      const base = a.name.replace(/\.(zip|7z|rar|tar\.gz|tgz|tar|gz|bz2|xz|zst|iso|cab)$/i, '');
      const parts = choice === 'zip'
        ? await buildZipArchive(base, 5, 0, '', '', () => {}, items)
        : await build7zArchive(base, choice, 5, 0, '', true, false, () => {}, items, {});
      const saved = await saveParts(parts, parts[0].name);
      hideProgress();
      if (!saved) { toast('Đã hủy lưu file chuyển đổi.'); return; }
      toast('✅ Đã chuyển ' + a.name + ' → ' + parts[0].name + ' (' + fmtBytes(parts[0].blob.size) + ').');
      addHistory('Chuyển đổi', a.name, '→ ' + parts[0].name);
    } catch (err) {
      hideProgress();
      toast('Chuyển đổi thất bại: ' + (err.message || err), true);
    }
  }

  /* ---- chia nhỏ / ghép file bất kỳ ---- */
  async function splitJoinTool() {
    const choice = await new Promise((resolve) => {
      showInfo('✂️ Chia nhỏ / ghép file',
        '<div class="check-col">' +
        '<label class="check"><input type="radio" name="sjMode" value="split" checked> Chia một file thành nhiều phần (.001, .002…)</label>' +
        '<label class="check"><input type="radio" name="sjMode" value="join"> Ghép các phần .001, .002… thành file gốc</label>' +
        '</div>' +
        '<label class="field" style="margin-top:14px"><span>Dung lượng mỗi phần khi chia</span>' +
        '<select id="sjSize"><option value="5242880">5 MB</option>' +
        '<option value="10485760" selected>10 MB — gửi Zalo/email</option>' +
        '<option value="26214400">25 MB</option><option value="104857600">100 MB</option></select></label>',
        '<button class="btn" id="sjCancel">Hủy</button><button class="btn primary" id="sjGo">Chọn file…</button>');
      $('sjGo').addEventListener('click', () => {
        const v = { mode: document.querySelector('input[name=sjMode]:checked').value,
          size: Number($('sjSize').value) };
        closeInfo(); resolve(v);
      });
      $('sjCancel').addEventListener('click', () => { closeInfo(); resolve(null); });
    });
    if (!choice) return;
    const pickFiles = (multiple) => new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file'; input.multiple = multiple;
      input.addEventListener('change', () => resolve([...input.files]));
      input.addEventListener('cancel', () => resolve([]));
      input.click();
    });
    if (choice.mode === 'split') {
      const [file] = await pickFiles(false);
      if (!file) return;
      const parts = [];
      for (let off = 0, i = 1; off < file.size; off += choice.size, i++) {
        parts.push({ name: file.name + '.' + String(i).padStart(3, '0'),
          blob: file.slice(off, off + choice.size) });
      }
      const saved = await saveParts(parts, parts[parts.length - 1].name);
      if (saved) {
        toast('✅ Đã chia ' + file.name + ' thành ' + parts.length + ' phần.');
        addHistory('Chia file', file.name, parts.length + ' phần');
      }
    } else {
      const files = await pickFiles(true);
      if (!files.length) return;
      files.sort((x, y) => x.name.localeCompare(y.name, 'vi', { numeric: true }));
      const base = files[0].name.replace(/\.\d{3}$/, '');
      const blob = new Blob(files);
      const saved = await saveParts([{ name: base, blob }], base);
      if (saved) {
        toast('✅ Đã ghép ' + files.length + ' phần thành ' + base + ' (' + fmtBytes(blob.size) + ').');
        addHistory('Ghép file', base, files.length + ' phần');
      }
    }
  }

  /* ---- kiểm chứng SHA-256 ---- */
  async function verifyHashTool() {
    const expected = await promptText('✅ Kiểm chứng SHA-256',
      'Dán mã SHA-256 cần đối chiếu, rồi chọn file để kiểm chứng:', 'Mã SHA-256 (64 ký tự)');
    if (!expected) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      showProgress('Đang tính SHA-256', file.name + '…', null);
      const actual = await sha256Hex(file);
      hideProgress();
      const match = actual.toLowerCase() === expected.trim().toLowerCase();
      showInfo(match ? '✅ Mã khớp — file nguyên vẹn' : '❌ Mã không khớp',
        '<p style="line-height:1.75">File: <b>' + esc(file.name) + '</b> (' + fmtBytes(file.size) + ')<br>' +
        'Mã thực tế: <span class="mono">' + actual + '</span><br>' +
        'Mã đối chiếu: <span class="mono">' + esc(expected.trim().toLowerCase()) + '</span></p>' +
        (match ? '<div class="summary">File không bị thay đổi hay hỏng trong quá trình gửi/lưu.</div>'
          : '<div class="warn" style="margin:0">File khác với bản gốc — có thể đã hỏng khi tải hoặc bị thay đổi. Đừng dùng file này.</div>'));
    });
    input.click();
  }


  /* ---- động cơ gốc 7za.exe (bản .exe): đa luồng, đọc/ghi thẳng trên đĩa ---- */
  let nativeEnginePath = null;
  async function detectNativeEngine() {
    if (!IS_APP) return null;
    if (nativeEnginePath) return nativeEnginePath;
    const exe = await exePath();
    const dir = exe.replace(/[\\/][^\\/]*$/, '');
    for (const cand of [dir + '\\7za.exe', dir + '\\engine\\7za.exe']) {
      try { await Neutralino.filesystem.getStats(cand); nativeEnginePath = cand; return cand; }
      catch (e) {}
    }
    return null;
  }
  const quoteArg = (a) => '"' + String(a).replace(/"/g, '\\"') + '"';
  function runNative(args, onProgress) {
    return (async () => {
      const engine = await detectNativeEngine();
      if (!engine) throw new Error('Không tìm thấy động cơ 7za.exe cạnh chương trình.');
      const cmd = quoteArg(engine) + ' ' + args.map(quoteArg).join(' ');
      return new Promise(async (resolve, reject) => {
        let log = '';
        const handler = (ev) => {
          const d = ev.detail || {};
          if (currentJob && d.id !== currentJob.nativePid) return;
          if (d.action === 'stdOut' || d.action === 'stdErr') {
            log += d.data || '';
            const pct = /(\d{1,3})%/.exec(d.data || '');
            if (onProgress) onProgress(pct ? Number(pct[1]) : null, (d.data || '').trim().split('\n').pop());
          } else if (d.action === 'exit') {
            Neutralino.events.off('spawnedProcess', handler);
            if (jobCancelled()) {
              const e = new Error('Đã hủy tác vụ.'); e.name = 'AbortError'; reject(e);
            } else resolve({ code: d.data, log });
          }
        };
        Neutralino.events.on('spawnedProcess', handler);
        try {
          const proc = await Neutralino.os.spawnProcess(cmd);
          if (currentJob) currentJob.nativePid = proc.pid;
        } catch (err) {
          Neutralino.events.off('spawnedProcess', handler);
          reject(err);
        }
      });
    })();
  }
  async function nativeCompress(name, format, level, split, password, items, adv, onProgress) {
    const roots = new Map();
    for (const it of items) {
      const top = it.path.split('/')[0];
      if (!roots.has(top)) {
        const rootItem = items.find((x) => x.path === top || x.path === top + '/');
        if (!rootItem || !rootItem.sourcePath) return null;
        roots.set(top, rootItem.sourcePath);
      }
    }
    const extMap = { zip: '.zip', '7z': '.7z', targz: '.tar.gz', tarbz2: '.tar.bz2', tarxz: '.tar.xz', tar: '.tar' };
    const typeMap = { zip: 'zip', '7z': '7z', targz: 'gzip', tarbz2: 'bzip2', tarxz: 'xz', tar: 'tar' };
    const savePath = await Neutralino.os.showSaveDialog('Lưu file nén (động cơ gốc, đa luồng)', {
      defaultPath: name + extMap[format]
    });
    if (!savePath) return { cancelled: true };
    const args = ['a', '-t' + typeMap[format], '-mx=' + level, '-mmt=on', '-bsp1', '-bso1', '-y'];
    if (format === '7z') {
      if (level >= 9) args.push('-mfb=273');
      if (adv && adv.dictMb) args.push(adv.codec === 'ppmd' ? '-mmem=' + adv.dictMb + 'm' : '-md=' + adv.dictMb + 'm');
      if (adv && adv.codec === 'ppmd') args.push('-m0=PPMd');
      if (adv && adv.codec === 'copy') args.push('-m0=Copy');
      args.push('-ms=' + ((adv && adv.solidBlock) || 'on'));
      if (adv && adv.filter === 'bcj') args.push('-mf=BCJ');
      if (adv && adv.filter === 'delta') args.push('-mf=Delta');
      if (password && $('cEncryptNames').checked) args.push('-mhe=on');
    }
    if (split > 0) args.push('-v' + split + 'b');
    if (password) args.push('-p' + password);
    if (format.startsWith('tar') && format !== 'tar') {
      // họ TAR nén hai lớp bằng động cơ gốc
      const tarPath = savePath.replace(/\.(tar\.)?(gz|bz2|xz)$/i, '.tar');
      const r1 = await runNative(['a', '-ttar', '-y', '-bsp1', tarPath, ...roots.values()], onProgress);
      throwIfCancelled();
      if (r1.code !== 0) throw new Error('Động cơ gốc đóng gói TAR thất bại (mã ' + r1.code + ').');
      const r2 = await runNative(['a', '-t' + typeMap[format], '-mx=' + level, '-mmt=on', '-y', '-bsp1', savePath, tarPath], onProgress);
      try { await Neutralino.filesystem.remove(tarPath); } catch (e) {}
      if (r2.code !== 0) throw new Error('Động cơ gốc nén thất bại (mã ' + r2.code + ').');
    } else {
      args.push(savePath, ...roots.values());
      const res = await runNative(args, onProgress);
      if (res.code !== 0) throw new Error('Động cơ gốc nén thất bại (mã ' + res.code + '). ' +
        res.log.split('\n').slice(-3).join(' '));
    }
    let outSize = 0, partsCount = 1;
    try {
      const st = await Neutralino.filesystem.getStats(savePath);
      outSize = st.size;
    } catch (e) {}
    if (split > 0) {
      const dir = savePath.replace(/[\\/][^\\/]*$/, '');
      const base = savePath.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
      try {
        const entries = await Neutralino.filesystem.readDirectory(dir);
        const parts = entries.filter((en) => en.entry.startsWith(base + '.'));
        partsCount = Math.max(1, parts.length);
        outSize = 0;
        for (const en of parts) {
          try { outSize += (await Neutralino.filesystem.getStats(dir + '/' + en.entry)).size; } catch (e) {}
        }
      } catch (e) {}
    }
    return { saved: savePath, outSize, partsCount };
  }
  async function nativeExtract(dest, mode, password, onProgress) {
    const ao = { overwrite: '-aoa', skip: '-aos', rename: '-aou' }[mode] || '-aou';
    const args = ['x', '-o' + dest, '-y', ao, '-bsp1', '-bso1'];
    if (password) args.push('-p' + password);
    args.push(state.archive.sourcePath);
    const res = await runNative(args, onProgress);
    if (res.code !== 0) {
      throw new Error(/password/i.test(res.log)
        ? 'Sai mật khẩu giải nén. Hãy kiểm tra lại mật khẩu.'
        : 'Động cơ gốc giải nén thất bại (mã ' + res.code + ').');
    }
  }

  /* ---- kiểm tra hệ thống ---- */
  async function diagnosticsTool() {
    const engine = await detectNativeEngine();
    let storage = '—';
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        storage = 'trống khoảng ' + fmtBytes((est.quota || 0) - (est.usage || 0));
      }
    } catch (e) {}
    const rows = [
      ['Phiên bản', 'Zip by LeeTrung 2.0'],
      ['Môi trường', IS_APP ? 'Bản .exe trên Windows' : 'Bản demo trên trình duyệt'],
      ['Động cơ nén gốc 7za.exe', IS_APP
        ? (engine ? '✅ Đã sẵn sàng: ' + engine : '⚠️ Chưa có cạnh chương trình — đang dùng động cơ WebAssembly')
        : 'Chỉ có trong bản .exe (demo dùng WebAssembly)'],
      ['Số nhân CPU', String(navigator.hardwareConcurrency || '—') + ' nhân (nén song song/đa luồng theo số nhân)'],
      ['Bộ nhớ thiết bị (ước tính)', navigator.deviceMemory ? navigator.deviceMemory + ' GB' : '—'],
      ['Dung lượng trống (ước tính)', storage],
      ['Hủy tác vụ', '✅ Có nút Hủy trong hộp tiến trình'],
      ['Ghi file an toàn', '✅ Ghi file tạm rồi đổi tên (mất điện giữa chừng không hỏng file đích)'],
      ['Menu chuột phải', IS_APP ? 'Tự đăng ký khi cài/mở lần đầu' : 'Chỉ có trong bản .exe']
    ];
    showInfo('🩺 Kiểm tra hệ thống & động cơ',
      rows.map(([k, v]) => '<div class="profile-row"><div class="grow"><b>' + esc(k) +
        '</b><div class="sub">' + esc(v) + '</div></div></div>').join('') +
      '<p class="hint" style="margin-top:12px">Bản .exe kèm động cơ gốc 7za.exe sẽ nén/giải nén đa luồng, ' +
      'đọc/ghi thẳng trên đĩa nên file vài GB không còn nạp hết vào bộ nhớ.</p>');
  }

  /* ---- một cửa sổ duy nhất: chọn nhiều file trong Explorer gộp vào một danh sách ---- */
  async function singleInstanceQueue() {
    if (!IS_APP || !window.NL_PATH) return false;
    const lockPath = window.NL_PATH.replace(/[\\/]+$/, '') + '\\.zbl-lock';
    const queuePath = window.NL_PATH.replace(/[\\/]+$/, '') + '\\.zbl-queue.json';
    const args = givenArgs || window.NL_ARGS || [];
    const hasTask = args.some((a) => a === '--compress' || a === '--extract');
    try {
      const st = await Neutralino.filesystem.getStats(lockPath);
      const age = Date.now() - (st.modifiedAt || 0);
      if (hasTask && age < 5000) {
        let queue = [];
        try { queue = JSON.parse(await Neutralino.filesystem.readFile(queuePath)); } catch (e) {}
        queue.push(args);
        await Neutralino.filesystem.writeFile(queuePath, JSON.stringify(queue));
        await Neutralino.app.exit();
        return true;
      }
    } catch (e) {}
    const beat = async () => {
      try { await Neutralino.filesystem.writeFile(lockPath, String(Date.now())); } catch (e) {}
    };
    beat();
    setInterval(beat, 2000);
    setInterval(async () => {
      try {
        const raw = await Neutralino.filesystem.readFile(queuePath);
        const queue = JSON.parse(raw);
        if (!queue.length) return;
        await Neutralino.filesystem.writeFile(queuePath, '[]');
        for (const qArgs of queue) await handleStartupArgs(qArgs);
        try { await Neutralino.window.focus(); } catch (e) {}
      } catch (e) {}
    }, 1500);
    return false;
  }


  async function rebuildArchiveWith(items, password) {
    const a = state.archive;
    const base = a.name.replace(/\.(zip|7z|rar|tar\.gz|tgz|tar|gz|bz2|xz|zst|iso|cab)$/i, '');
    const fmt = a.format === '7z' ? '7z' : 'zip';
    const parts = fmt === 'zip'
      ? await buildZipArchive(base, 5, 0, password || '', a.comment || '', () => {}, items)
      : await build7zArchive(base, '7z', 5, 0, password || '', true, false, () => {}, items, {});
    const saved = await saveModifiedArchive(parts[0].blob);
    if (!saved) return false;
    await openArchive([{ name: a.name, blob: parts[0].blob }], IS_APP ? saved : a.sourcePath);
    return true;
  }
  async function archiveItemsWithBlobs(password, skipPath) {
    const items = [];
    for (const e of state.archive.entries) {
      if (skipPath && e.path === skipPath) continue;
      if (e.isDir) {
        items.push({ path: e.path, size: 0, isDir: true, modified: e.modified, getBlob: async () => null });
      } else {
        const blob = await extractEntryBlob(e, password);
        items.push({ path: e.path, size: blob.size, isDir: false, modified: e.modified,
          getBlob: async () => blob });
      }
    }
    return items;
  }
  async function replaceEntryInArchive(entry, newBlob, password) {
    showProgress('Đang lưu lại vào file nén', baseName(entry.path) + '…', null);
    try {
      const items = await archiveItemsWithBlobs(password, entry.path);
      items.push({ path: entry.path, size: newBlob.size, isDir: false,
        modified: new Date(), getBlob: async () => newBlob });
      const ok = await rebuildArchiveWith(items, password);
      hideProgress();
      if (ok) toast('✅ Đã sửa và lưu lại ' + baseName(entry.path) + ' vào file nén.');
    } catch (err) {
      hideProgress();
      toast('Không lưu lại được: ' + (err.message || err), true);
    }
  }

  /* ---- cập nhật / đồng bộ file nén với danh sách chờ ---- */
  async function syncArchiveTool() {
    if (state.mode !== 'archive' || !state.archive) {
      toast('Hãy mở file nén trước, rồi thêm file mới vào danh sách chờ ở một cửa sổ khác? ' +
        'Cách dùng: mở file nén, kéo thả file/thư mục bản mới vào cửa sổ (chúng vào danh sách chờ), rồi chạy đồng bộ.', true);
      return;
    }
    if (!state.staging.some((i) => !i.isDir)) {
      state.syncCollecting = true;
      toast('🔁 Chế độ đồng bộ: hãy kéo thả file/thư mục bản mới vào cửa sổ, xong bấm lại Công cụ → Cập nhật / đồng bộ.');
      return;
    }
    const mode = await new Promise((resolve) => {
      showInfo('🔁 Cập nhật / đồng bộ file nén',
        '<p style="line-height:1.65;margin-bottom:12px">So sánh <b>' + esc(state.archive.name) +
        '</b> với ' + state.staging.filter((i) => !i.isDir).length + ' file trong danh sách chờ:</p>' +
        '<div class="check-col">' +
        '<label class="check"><input type="radio" name="syncMode" value="update" checked> Cập nhật: thêm file mới, thay file đã đổi, giữ nguyên phần còn lại</label>' +
        '<label class="check"><input type="radio" name="syncMode" value="sync"> Đồng bộ: như cập nhật + xóa khỏi file nén những file không còn trong danh sách</label>' +
        '</div>',
        '<button class="btn" id="syCancel">Hủy</button><button class="btn primary" id="syGo">Thực hiện</button>');
      $('syGo').addEventListener('click', () => {
        const v = document.querySelector('input[name=syncMode]:checked').value;
        closeInfo(); resolve(v);
      });
      $('syCancel').addEventListener('click', () => { closeInfo(); resolve(null); });
    });
    if (!mode) return;
    let password = state._archivePassword || '';
    if (state.archive.entries.some((e) => e.encrypted) && !password) {
      const pw = await promptPassword('🔒 File nén có mật khẩu', 'Nhập mật khẩu để cập nhật file nén.');
      if (pw == null) return;
      password = pw;
    }
    showProgress('Đang ' + (mode === 'sync' ? 'đồng bộ' : 'cập nhật') + ' file nén', state.archive.name + '…', null);
    try {
      const stagingFiles = state.staging.filter((i) => !i.isDir);
      const stagingPaths = new Set(stagingFiles.map((i) => i.path));
      const existing = new Map(state.archive.entries.filter((e) => !e.isDir).map((e) => [e.path, e]));
      let added = 0, changed = 0, removed = 0, kept = 0;
      const items = [];
      for (const e of state.archive.entries) {
        if (e.isDir) continue;
        const inStaging = stagingPaths.has(e.path);
        if (!inStaging) {
          if (mode === 'sync') { removed++; continue; }
          const blob = await extractEntryBlob(e, password);
          items.push({ path: e.path, size: blob.size, isDir: false, modified: e.modified,
            getBlob: async () => blob });
          kept++;
        }
      }
      for (const it of stagingFiles) {
        const old = existing.get(it.path);
        const isChanged = !old || old.size !== it.size ||
          (it.modified && old.modified && it.modified.getTime() > old.modified.getTime() + 2000);
        if (!old) added++; else if (isChanged) changed++; else kept++;
        items.push(it);
      }
      const ok = await rebuildArchiveWith(items, password);
      hideProgress();
      if (!ok) { toast('Đã hủy lưu file nén đã cập nhật.'); return; }
      state.staging = [];
      state.syncCollecting = false;
      render();
      showInfo('🔁 Kết quả ' + (mode === 'sync' ? 'đồng bộ' : 'cập nhật'),
        '<p style="line-height:1.8">Thêm mới: <b>' + added + ' file</b><br>' +
        'Đã thay bản mới: <b>' + changed + ' file</b><br>' +
        (mode === 'sync' ? 'Đã xóa khỏi file nén: <b>' + removed + ' file</b><br>' : '') +
        'Giữ nguyên: <b>' + kept + ' file</b></p>');
      addHistory(mode === 'sync' ? 'Đồng bộ' : 'Cập nhật', state.archive.name,
        '+' + added + ' mới, ' + changed + ' đổi' + (mode === 'sync' ? ', -' + removed + ' xóa' : ''));
    } catch (err) {
      hideProgress();
      toast('Cập nhật thất bại: ' + (err.message || err), true);
    }
  }

  /* ---- tìm file trùng nội dung ---- */
  async function duplicatesTool() {
    const inArchive = state.mode === 'archive' && state.archive;
    const list = inArchive
      ? state.archive.entries.filter((e) => !e.isDir)
      : state.staging.filter((i) => !i.isDir);
    if (list.length < 2) { toast('Cần ít nhất 2 file để tìm trùng lặp.', true); return; }
    showProgress('Đang tìm file trùng', 'Nhóm theo dung lượng rồi băm SHA-256…', null);
    await nextFrame();
    try {
      const bySize = new Map();
      for (const f of list) {
        if (!bySize.has(f.size)) bySize.set(f.size, []);
        bySize.get(f.size).push(f);
      }
      const groups = [];
      let password = state._archivePassword || '';
      for (const [, sameSize] of bySize) {
        if (sameSize.length < 2 || !sameSize[0].size) continue;
        const byHash = new Map();
        for (const f of sameSize) {
          throwIfCancelled();
          const blob = inArchive ? await extractEntryBlob(f, password) : await f.getBlob();
          const hash = await sha256Hex(blob);
          if (!byHash.has(hash)) byHash.set(hash, []);
          byHash.get(hash).push(f);
        }
        for (const [, g] of byHash) if (g.length > 1) groups.push(g);
      }
      hideProgress();
      if (!groups.length) {
        showInfo('👥 Tìm file trùng nội dung',
          '<div class="summary">✅ Không có file nào trùng nội dung trong ' + list.length + ' file đã kiểm tra.</div>');
        return;
      }
      const waste = groups.reduce((sum, g) => sum + g[0].size * (g.length - 1), 0);
      showInfo('👥 Tìm file trùng nội dung',
        '<p style="line-height:1.65;margin-bottom:12px">Tìm thấy <b>' + groups.length +
        ' nhóm trùng</b>, lãng phí khoảng <b>' + fmtBytes(waste) + '</b> nếu giữ tất cả:</p>' +
        groups.slice(0, 20).map((g) =>
          '<div class="profile-row"><div class="grow"><b>' + g.length + ' bản giống hệt · ' +
          fmtBytes(g[0].size) + '/bản</b><div class="sub">' +
          g.map((f) => esc(f.path)).join('<br>') + '</div></div></div>').join('') +
        (groups.length > 20 ? '<p class="hint">… và ' + (groups.length - 20) + ' nhóm nữa.</p>' : ''),
        (!inArchive ? '<button class="btn danger" id="dupRemove">Xóa các bản trùng khỏi danh sách</button>' : '') +
        '<button class="btn primary" data-close>Đóng</button>');
      const rm = $('dupRemove');
      if (rm) rm.addEventListener('click', () => {
        const drop = new Set();
        groups.forEach((g) => g.slice(1).forEach((f) => drop.add(f.path)));
        state.staging = state.staging.filter((i) => !drop.has(i.path));
        closeInfo(); render();
        toast('Đã xóa ' + drop.size + ' bản trùng khỏi danh sách chờ nén.');
      });
      addHistory('Tìm trùng lặp', groups.length + ' nhóm', 'lãng phí ' + fmtBytes(waste));
    } catch (err) {
      hideProgress();
      toast(err.name === 'AbortError' ? 'Đã hủy tìm trùng lặp.' : 'Tìm trùng lặp thất bại: ' + (err.message || err), err.name !== 'AbortError');
    }
  }

  /* ---- nhật ký lỗi ---- */
  function logError(kind, message) {
    try {
      const list = JSON.parse(localStorage.getItem('qba-error-log') || '[]');
      list.unshift({ time: new Date().toISOString(), kind, message: String(message).slice(0, 500) });
      localStorage.setItem('qba-error-log', JSON.stringify(list.slice(0, 50)));
    } catch (e) {}
  }
  window.addEventListener('error', (e) => logError('error', e.message));
  window.addEventListener('unhandledrejection', (e) =>
    logError('promise', (e.reason && e.reason.message) || e.reason));
  function errorLogTool() {
    let list = [];
    try { list = JSON.parse(localStorage.getItem('qba-error-log') || '[]'); } catch (e) {}
    showInfo('📋 Nhật ký lỗi',
      list.length
        ? list.map((l) => '<div class="profile-row"><div class="grow"><b>' +
            esc(new Date(l.time).toLocaleString('vi-VN')) + '</b> · ' + esc(l.kind) +
            '<div class="sub">' + esc(l.message) + '</div></div></div>').join('')
        : '<div class="summary">✅ Chưa ghi nhận lỗi nào.</div>',
      (list.length ? '<button class="btn" id="logExport">⬇ Xuất nhật ký</button>' +
        '<button class="btn danger" id="logClear">Xóa nhật ký</button>' : '') +
      '<button class="btn primary" data-close>Đóng</button>');
    const ex = $('logExport');
    if (ex) ex.addEventListener('click', () => {
      downloadBlob(new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' }),
        'ZipByLeeTrung-nhat-ky-loi.json');
    });
    const cl = $('logClear');
    if (cl) cl.addEventListener('click', () => {
      try { localStorage.removeItem('qba-error-log'); } catch (e) {}
      closeInfo(); toast('Đã xóa nhật ký lỗi.');
    });
  }

  /* ---- khu cách ly (IndexedDB) ---- */
  function quarantineDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('zipbyleetrung-quarantine', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('items', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function quarantineAdd(name, blob, reason, source) {
    const db = await quarantineDb();
    const item = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      name, size: blob.size, reason, source, time: new Date().toISOString(), blob };
    await new Promise((resolve, reject) => {
      const tx = db.transaction('items', 'readwrite');
      tx.objectStore('items').put(item);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    db.close();
  }
  async function quarantineList() {
    const db = await quarantineDb();
    const items = await new Promise((resolve, reject) => {
      const req = db.transaction('items').objectStore('items').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => b.time.localeCompare(a.time));
  }
  async function quarantineDelete(id) {
    const db = await quarantineDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('items', 'readwrite');
      tx.objectStore('items').delete(id);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    db.close();
  }
  async function quarantineTool() {
    let items = [];
    try { items = await quarantineList(); }
    catch (e) { toast('Không mở được khu cách ly trên trình duyệt này.', true); return; }
    showInfo('🧫 Khu cách ly virus',
      '<p style="line-height:1.65;margin-bottom:12px">File nguy hiểm bị tách khỏi file nén/danh sách và giữ tại đây, ' +
      'không tự chạy được. Chỉ khôi phục khi chắc chắn an toàn.</p>' +
      (items.length ? items.map((it) =>
        '<div class="profile-row"><span style="font-size:19px">🧫</span><div class="grow"><b>' +
        esc(it.name) + '</b> · ' + fmtBytes(it.size) +
        '<div class="sub">' + esc(it.reason) + '<br>Nguồn: ' + esc(it.source) + ' · ' +
        esc(new Date(it.time).toLocaleString('vi-VN')) + '</div></div>' +
        '<button class="btn small" data-q-restore="' + it.id + '">Khôi phục</button>' +
        '<button class="btn small danger" data-q-del="' + it.id + '">Xóa hẳn</button></div>').join('')
        : '<div class="summary">✅ Khu cách ly trống.</div>'));
    document.querySelectorAll('[data-q-del]').forEach((el) => {
      el.addEventListener('click', async () => {
        await quarantineDelete(el.dataset.qDel);
        quarantineTool();
      });
    });
    document.querySelectorAll('[data-q-restore]').forEach((el) => {
      el.addEventListener('click', async () => {
        const ok = await confirmDialog('⚠️ Khôi phục file cách ly',
          'File này từng bị đánh dấu nguy hiểm. Chỉ khôi phục nếu bạn chắc chắn về nguồn gốc. Tiếp tục?',
          'Khôi phục');
        if (!ok) return;
        const item = items.find((i) => i.id === el.dataset.qRestore);
        if (item) downloadBlob(item.blob, baseName(item.name));
      });
    });
  }
  async function quarantineFindings(findings) {
    const inArchive = state.mode === 'archive' && state.archive;
    const password = state._archivePassword || '';
    showProgress('Đang cách ly', findings.length + ' file nguy hiểm…', null);
    try {
      for (const f of findings) {
        let blob = null;
        if (inArchive) {
          const entry = state.archive.entries.find((e) => e.path === f.path);
          if (entry) blob = await extractEntryBlob(entry, password);
        } else {
          const item = state.staging.find((i) => i.path === f.path);
          if (item) blob = await item.getBlob();
        }
        if (blob) await quarantineAdd(f.path, blob, f.risks.join(' · '),
          inArchive ? state.archive.name : 'Danh sách chờ nén');
      }
      if (inArchive) {
        const drop = new Set(findings.map((f) => f.path));
        const items = [];
        for (const e of state.archive.entries) {
          if (drop.has(e.path)) continue;
          if (e.isDir) items.push({ path: e.path, size: 0, isDir: true, modified: e.modified, getBlob: async () => null });
          else {
            const blob = await extractEntryBlob(e, password);
            items.push({ path: e.path, size: blob.size, isDir: false, modified: e.modified, getBlob: async () => blob });
          }
        }
        await rebuildArchiveWith(items, password);
      } else {
        const drop = new Set(findings.map((f) => f.path));
        state.staging = state.staging.filter((i) => !drop.has(i.path));
        render();
      }
      hideProgress();
      toast('🧫 Đã cách ly ' + findings.length + ' file nguy hiểm. Xem tại Công cụ → Khu cách ly virus.');
      addHistory('Cách ly virus', findings.length + ' file', inArchive ? state.archive.name : 'Danh sách chờ');
    } catch (err) {
      hideProgress();
      toast('Cách ly thất bại: ' + (err.message || err), true);
    }
  }

  /* ---- file khôi phục .rev (parity XOR cho bộ chia nhỏ) ---- */
  function xorParity(buffers) {
    const len = Math.max(...buffers.map((b) => b.length));
    const out = new Uint8Array(len);
    for (const b of buffers) for (let i = 0; i < b.length; i++) out[i] ^= b[i];
    return out;
  }
  async function recoveryTool() {
    const choice = await new Promise((resolve) => {
      showInfo('🩹 File khôi phục .rev',
        '<p style="line-height:1.65;margin-bottom:12px">Tạo file .rev kèm theo bộ file nén chia nhỏ: ' +
        'nếu mất hoặc hỏng <b>một phần</b>, phần mềm dựng lại đúng phần đó từ các phần còn lại + file .rev.</p>' +
        '<div class="check-col">' +
        '<label class="check"><input type="radio" name="revMode" value="create" checked> Tạo file .rev từ các phần chia nhỏ</label>' +
        '<label class="check"><input type="radio" name="revMode" value="recover"> Khôi phục một phần bị mất/hỏng bằng file .rev</label>' +
        '</div>',
        '<button class="btn" id="revCancel">Hủy</button><button class="btn primary" id="revGo">Chọn file…</button>');
      $('revGo').addEventListener('click', () => {
        const v = document.querySelector('input[name=revMode]:checked').value;
        closeInfo(); resolve(v);
      });
      $('revCancel').addEventListener('click', () => { closeInfo(); resolve(null); });
    });
    if (!choice) return;
    const pick = () => new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file'; input.multiple = true;
      input.addEventListener('change', () => resolve([...input.files]));
      input.addEventListener('cancel', () => resolve([]));
      input.click();
    });
    const files = await pick();
    if (!files.length) return;
    if (choice === 'create') {
      files.sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));
      showProgress('Đang tạo file .rev', files.length + ' phần…', null);
      const buffers = [];
      for (const f of files) buffers.push(new Uint8Array(await f.arrayBuffer()));
      const parity = xorParity(buffers);
      const meta = { app: 'Zip by LeeTrung', version: 1,
        parts: await Promise.all(files.map(async (f, i) => ({
          name: f.name, size: f.size, sha256: await sha256Hex(files[i]) }))) };
      const header = new TextEncoder().encode(JSON.stringify(meta));
      const out = new Uint8Array(8 + 4 + header.length + parity.length);
      out.set(new TextEncoder().encode('ZBLREV1\n'), 0);
      new DataView(out.buffer).setUint32(8, header.length, true);
      out.set(header, 12);
      out.set(parity, 12 + header.length);
      hideProgress();
      const base = files[0].name.replace(/\.(z\d{2}|zip|7z\.\d{3}|\d{3})$/i, '');
      const saved = await saveParts([{ name: base + '.rev', blob: new Blob([out]) }], base + '.rev');
      if (saved) {
        toast('✅ Đã tạo ' + base + '.rev (' + fmtBytes(out.length) + ') bảo vệ ' + files.length + ' phần.');
        addHistory('Tạo .rev', base + '.rev', files.length + ' phần');
      }
      return;
    }
    // khôi phục
    const revFile = files.find((f) => /\.rev$/i.test(f.name));
    if (!revFile) { toast('Hãy chọn cả file .rev cùng các phần còn lại.', true); return; }
    const revBytes = new Uint8Array(await revFile.arrayBuffer());
    if (new TextDecoder().decode(revBytes.slice(0, 7)) !== 'ZBLREV1') {
      toast('File .rev không đúng định dạng của Zip by LeeTrung.', true); return;
    }
    const headerLen = new DataView(revBytes.buffer, revBytes.byteOffset).getUint32(8, true);
    const meta = JSON.parse(new TextDecoder().decode(revBytes.slice(12, 12 + headerLen)));
    const parity = revBytes.slice(12 + headerLen);
    const present = new Map(files.filter((f) => f !== revFile).map((f) => [f.name, f]));
    const missing = [];
    for (const part of meta.parts) {
      const f = present.get(part.name);
      if (!f || f.size !== part.size || (await sha256Hex(f)) !== part.sha256) missing.push(part);
    }
    if (!missing.length) { toast('✅ Tất cả các phần đều nguyên vẹn, không cần khôi phục.'); return; }
    if (missing.length > 1) {
      toast('Có ' + missing.length + ' phần mất/hỏng — file .rev chỉ dựng lại được một phần.', true);
      return;
    }
    showProgress('Đang khôi phục', missing[0].name + '…', null);
    const buffers = [parity];
    for (const part of meta.parts) {
      if (part.name === missing[0].name) continue;
      buffers.push(new Uint8Array(await present.get(part.name).arrayBuffer()));
    }
    const rebuilt = xorParity(buffers).slice(0, missing[0].size);
    hideProgress();
    const check = await sha256Hex(new Blob([rebuilt]));
    if (check !== missing[0].sha256) {
      toast('Khôi phục không khớp mã kiểm tra — các phần còn lại có thể đã bị thay đổi.', true);
      return;
    }
    const saved = await saveParts([{ name: missing[0].name, blob: new Blob([rebuilt]) }], missing[0].name);
    if (saved) {
      toast('✅ Đã dựng lại đúng ' + missing[0].name + ' (' + fmtBytes(rebuilt.length) + '), mã SHA-256 khớp.');
      addHistory('Khôi phục .rev', missing[0].name, 'SHA-256 khớp');
    }
  }

  /* ---- kiểm tra cập nhật ---- */
  async function checkUpdateTool() {
    let url = '';
    try { url = localStorage.getItem('qba-update-url') ||
      'https://github.com/LeeTrung193/PM_Zip_LeeTrung/releases/latest/download/version.json'; } catch (e) {}
    if (!url) {
      const entered = await promptText('🔄 Kiểm tra cập nhật',
        'Chưa cấu hình địa chỉ cập nhật. Dán địa chỉ file thông tin phiên bản (JSON gồm version và ghi chú), ' +
        'phần mềm sẽ nhớ để kiểm tra các lần sau:', 'https://…/version.json');
      if (!entered) return;
      url = entered.trim();
      try { localStorage.setItem('qba-update-url', url); } catch (e) {}
    }
    showProgress('Đang kiểm tra cập nhật', url, null);
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error('Máy chủ trả mã ' + res.status);
      const info = await res.json();
      hideProgress();
      const current = '2.0.0';
      const newer = String(info.version || '').localeCompare(current, undefined, { numeric: true }) > 0;
      showInfo('🔄 Cập nhật phần mềm',
        '<p style="line-height:1.75">Phiên bản đang dùng: <b>' + current + '</b><br>' +
        'Phiên bản mới nhất: <b>' + esc(info.version || '—') + '</b></p>' +
        (info.notes ? '<p style="line-height:1.65">' + esc(info.notes) + '</p>' : '') +
        (newer ? '<div class="warn" style="margin:0">Có bản mới. Tải bộ cài mới và cài đè lên bản cũ, cài đặt của bạn được giữ nguyên.</div>'
          : '<div class="summary">✅ Bạn đang dùng phiên bản mới nhất.</div>'),
        (newer && info.downloadUrl
          ? '<button class="btn" id="updDownload">⬇ Tải bản mới</button>' : '') +
        '<button class="btn primary" data-close>Đóng</button>');
      const dl = $('updDownload');
      if (dl) dl.addEventListener('click', () => window.open(info.downloadUrl, '_blank'));
    } catch (err) {
      hideProgress();
      toast('Không kiểm tra được cập nhật: ' + (err.message || err), true);
    }
  }

  /* ---- tùy biến thanh công cụ ---- */
  const TOOLBAR_BUTTONS = [
    ['compress', 'Thêm'], ['extract', 'Giải nén đến'], ['test', 'Kiểm tra'], ['view', 'Xem'],
    ['delete', 'Xóa'], ['find', 'Tìm'], ['wizard', 'Trình thuật sĩ'], ['info', 'Thông tin'],
    ['repair', 'Sửa chữa'], ['virusScan', 'Quét Virut'], ['comment', 'Chú thích'],
    ['sfx', 'SFX'], ['settings', 'Cài đặt']
  ];
  function applyToolbarPrefs() {
    let hidden = [];
    try { hidden = JSON.parse(localStorage.getItem('qba-toolbar-hidden') || '[]'); } catch (e) {}
    document.querySelectorAll('#toolbar .tool').forEach((btn) => {
      btn.style.display = hidden.includes(btn.dataset.act) ? 'none' : '';
    });
    let size = 'small';
    try { size = localStorage.getItem('qba-toolbar-size') || 'small'; } catch (e) {}
    document.body.classList.toggle('toolbar-large', size === 'large');
  }


  /* ================= điều phối hành động ================= */
  const actions = {
    open: async () => {
      if (IS_APP) {
        try { const { parts, sourcePath } = await pickArchiveApp(); await openArchive(parts, sourcePath); }
        catch (e) { toast('Không mở được hộp chọn file.', true); }
      } else $('archiveInput').click();
    },
    addFiles: async () => {
      if (IS_APP) { try { addStaging(await pickFilesApp()); } catch (e) { toast('Không mở được hộp chọn file.', true); } }
      else $('fileInput').click();
    },
    addFolder: async () => {
      if (IS_APP) { try { addStaging(await pickFolderApp()); } catch (e) { toast('Không đọc được thư mục đã chọn.', true); } }
      else $('folderInput').click();
    },
    closeArchive: () => { closeArchive(); toast('Đã đóng file nén, về danh sách chờ nén.'); },
    compress: openCompressDialog,
    extract: openExtractDialog,
    test: testArchive,
    view: viewSelected,
    delete: deleteSelected,
    selectAll: () => {
      state.selected = new Set(visibleRows().map((r) => r.rowPath));
      render();
    },
    find: () => $('searchBox').focus(),
    info: archiveInfo,
    profiles: profilesModal,
    history: historyModal,
    sha256: sha256Tool,
    batchExtract: batchExtractTool,
    wizard: wizardTool,
    repair: repairTool,
    virusScan: virusScanTool,
    comment: commentTool,
    sfx: sfxTool,
    favDest: favDestTool,
    themes: themesModal,
    favorites: favoritesModal,
    benchmark: benchmarkTool,
    convert: convertTool,
    splitJoin: splitJoinTool,
    verifyHash: verifyHashTool,
    diagnostics: diagnosticsTool,
    syncArchive: syncArchiveTool,
    duplicates: duplicatesTool,
    quarantine: quarantineTool,
    recovery: recoveryTool,
    errorLog: errorLogTool,
    checkUpdate: checkUpdateTool,
    themePolice: () => applyTheme('police'),
    themeRetro: () => applyTheme('retro'),
    themeGlass: () => applyTheme('glass'),
    settings: settingsModal,
    contextMenu: contextMenuTool,
    guide: guideModal,
    about: aboutModal
  };
  document.querySelectorAll('[data-act]').forEach((el) => {
    el.addEventListener('click', () => {
      document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open'));
      const fn = actions[el.dataset.act];
      if (fn) fn();
    });
  });
  // menu xổ xuống
  document.querySelectorAll('.menu > button').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = btn.parentElement;
      const wasOpen = menu.classList.contains('open');
      document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open'));
      if (!wasOpen) menu.classList.add('open');
    });
    btn.addEventListener('mouseenter', () => {
      if (document.querySelector('.menu.open')) {
        document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open'));
        btn.parentElement.classList.add('open');
      }
    });
  });
  document.addEventListener('click', () => {
    document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open'));
  });

  $('fileInput').addEventListener('change', (e) => {
    addStaging([...e.target.files].map((f) => browserFileItem(f)));
    e.target.value = '';
  });
  $('folderInput').addEventListener('change', (e) => {
    addStaging([...e.target.files].map((f) => browserFileItem(f)));
    e.target.value = '';
  });
  $('archiveInput').addEventListener('change', async (e) => {
    const picked = [...e.target.files].map((f) => ({ name: f.name, blob: f }));
    e.target.value = '';
    if (batchPickPassword != null) {
      const pw = batchPickPassword; batchPickPassword = null;
      await runBatchExtract(picked, pw);
    } else {
      await openArchive(picked);
    }
  });

  /* kéo thả toàn cửa sổ */
  const dropZone = $('dropZone');
  ['dragenter', 'dragover'].forEach((ev) => document.addEventListener(ev, (e) => {
    e.preventDefault(); dropZone.classList.add('drag');
  }));
  ['dragleave', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => {
    e.preventDefault();
    if (ev === 'drop' || !e.relatedTarget) dropZone.classList.remove('drag');
  }));
  document.addEventListener('drop', async (e) => {
    e.preventDefault(); dropZone.classList.remove('drag');
    const files = [...(e.dataTransfer.files || [])];
    const archiveFiles = files.filter((f) => isArchiveName(f.name));
    try {
      if (archiveFiles.length && archiveFiles.length === files.length) {
        await openArchive(archiveFiles.map((f) => ({ name: f.name, blob: f })));
      } else {
        addStaging(await itemsFromDataTransfer(e.dataTransfer));
      }
    } catch (err) {
      console.error(err);
      toast('Không đọc được mục đã thả vào.', true);
    }
  });

  /* phím tắt */
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop:not([hidden])').forEach((m) => {
        if (m.id !== 'progressModal') m.hidden = true;
      });
      return;
    }
    if (typing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); actions.open(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); actions.find(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); actions.selectAll(); }
    else if (e.altKey && e.key.toLowerCase() === 'a') { e.preventDefault(); actions.compress(); }
    else if (e.altKey && e.key.toLowerCase() === 'e') { e.preventDefault(); actions.extract(); }
    else if (e.altKey && e.key.toLowerCase() === 't') { e.preventDefault(); actions.test(); }
    else if (e.key === 'Delete') { e.preventDefault(); actions.delete(); }
    else if (e.key === 'Backspace') { e.preventDefault(); goUp(); }
    else if (e.key === 'Enter' && state.selected.size === 1) {
      const row = [...state.selected][0];
      if (row.endsWith('/')) { state.currentDir = row; state.selected.clear(); render(); }
      else if (state.mode === 'archive') viewSelected();
    }
  });

  /* mở từ menu chuột phải Explorer / dòng lệnh (bản .exe) */
  async function handleStartupArgs(givenArgs) {
    if (!IS_APP) return;
    const rawArgs = givenArgs || window.NL_ARGS || [];
    const args = rawArgs.filter((a) => a !== '--compress' && a !== '--extract' || true).slice(
      rawArgs.length && !String(rawArgs[0]).startsWith('--') && /\.exe$/i.test(String(rawArgs[0])) ? 1 : 0);
    const flagIdx = args.findIndex((a) => a === '--compress' || a === '--extract');
    const paths = args.filter((a) => !a.startsWith('--'));
    if (!paths.length) return;
    const flag = flagIdx >= 0 ? args[flagIdx] : null;
    try {
      const first = paths[0];
      let isDir = false;
      try { isDir = (await Neutralino.filesystem.getStats(first)).isDirectory; } catch (e) {}
      if (flag === '--extract' || (!flag && !isDir && isArchiveName(first))) {
        const parts = [];
        for (const p of paths) {
          parts.push({ name: baseName(p), blob: new Blob([await Neutralino.filesystem.readBinaryFile(p)]) });
        }
        await openArchive(parts, paths.length === 1 ? first : null);
        if (flag === '--extract') openExtractDialog();
      } else {
        const items = [];
        for (const p of paths) {
          let st = null;
          try { st = await Neutralino.filesystem.getStats(p); } catch (e) {}
          if (st && st.isDirectory) {
            const rootName = baseName(p);
            items.push({ path: rootName + '/', size: 0, isDir: true, modified: null, sourcePath: p, getBlob: async () => null });
            const walk = async (dirPath, prefix) => {
              for (const e of await Neutralino.filesystem.readDirectory(dirPath)) {
                if (e.entry === '.' || e.entry === '..') continue;
                const full = dirPath.replace(/[\\/]+$/, '') + '/' + e.entry;
                const rel = prefix + '/' + e.entry;
                if (/dir/i.test(e.type)) {
                  items.push({ path: rel + '/', size: 0, isDir: true, modified: null, sourcePath: full, getBlob: async () => null });
                  await walk(full, rel);
                } else {
                  let size = 0, modified = null;
                  try { const s2 = await Neutralino.filesystem.getStats(full); size = s2.size; modified = new Date(s2.modifiedAt); } catch (err) {}
                  items.push(appFileItem(full, rel, size, modified));
                }
              }
            };
            await walk(p, rootName);
          } else {
            items.push(appFileItem(p, baseName(p), st ? st.size : 0,
              st ? new Date(st.modifiedAt) : null));
          }
        }
        addStaging(items);
        if (flag === '--compress') openCompressDialog();
      }
    } catch (err) {
      console.error(err);
      toast('Không mở được mục từ Explorer: ' + (err.message || err), true);
    }
  }

  render();
  (async () => {
    const forwarded = await singleInstanceQueue();
    if (forwarded) return;
    handleStartupArgs();
    autoShellIntegration();
  })();
})();
