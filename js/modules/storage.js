/* مدير التخزين: تصفّح ورفع وحذف ملفات Supabase Storage */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const BUCKETS = ['pdfs', 'videos', 'avatars', 'exam-images'];
  let bucket = 'pdfs', prefix = '', HOST;

  async function render(host) {
    HOST = host; host.innerHTML = '';
    const tabs = document.createElement('div'); tabs.className = 'tabs';
    BUCKETS.forEach((b) => { const t = document.createElement('div'); t.className = 'tab' + (bucket === b ? ' active' : ''); t.textContent = b; t.onclick = () => { bucket = b; prefix = ''; render(host); }; tabs.appendChild(t); });
    host.appendChild(tabs);

    // شريط: المسار + رفع
    const bar = document.createElement('div'); bar.style.cssText = 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:14px 0';
    const crumb = document.createElement('div'); crumb.className = 'crumbs'; crumb.style.margin = '0';
    const segs = prefix ? prefix.split('/').filter(Boolean) : [];
    crumb.innerHTML = `<span class="c ${prefix ? 'muted' : ''}" data-p="">${esc(bucket)}</span>` +
      segs.map((s, i) => `<span class="sep" style="width:14px">${icon('chevronL')}</span><span class="c ${i === segs.length - 1 ? '' : 'muted'}" data-p="${esc(segs.slice(0, i + 1).join('/'))}">${esc(s)}</span>`).join('');
    crumb.querySelectorAll('[data-p]').forEach((c) => c.onclick = () => { prefix = c.dataset.p ? c.dataset.p + '/' : ''; render(host); });
    bar.appendChild(crumb);
    const sp = document.createElement('div'); sp.className = 'spacer'; bar.appendChild(sp);

    const upBtn = document.createElement('label'); upBtn.className = 'btn btn-primary'; upBtn.innerHTML = icon('upload') + 'رفع ملف';
    const inp = document.createElement('input'); inp.type = 'file'; inp.className = 'hidden'; inp.multiple = true;
    upBtn.appendChild(inp);
    inp.onchange = () => uploadFiles(inp.files);
    bar.appendChild(upBtn);
    const pathBtn = document.createElement('button'); pathBtn.className = 'btn btn-ghost'; pathBtn.innerHTML = icon('folder') + 'رفع لمسار مخصص';
    pathBtn.onclick = uploadToPath;
    bar.appendChild(pathBtn);
    host.appendChild(bar);

    const box = document.createElement('div'); host.appendChild(box); ui.loading(box);
    try {
      const { data, error } = await db.storage.from(bucket).list(prefix.replace(/\/$/, ''), { limit: 500, sortBy: { column: 'name', order: 'asc' } });
      if (error) throw error;
      const items = (data || []).filter((x) => x.name !== '.emptyFolderPlaceholder');
      box.innerHTML = '';
      if (!items.length) { box.appendChild(ui.emptyState({ icon: 'folder', title: 'المجلد فارغ', sub: 'ارفع ملفاً ليظهر هنا' })); return; }
      const folders = items.filter(isFolder), files = items.filter((x) => !isFolder(x));
      const listEl = document.createElement('div'); listEl.className = 'card'; box.appendChild(listEl);

      // المجلدات: الصف كامل قابل للنقر للدخول
      folders.forEach((r) => {
        const row = document.createElement('div'); row.className = 'list-row'; row.style.cursor = 'pointer';
        row.innerHTML = `<span style="color:var(--brand)">${icon('folder')}</span><b style="flex:1">${esc(r.name)}</b><span class="muted">${icon('chevronL')}</span>`;
        row.onclick = () => { prefix = prefix + r.name + '/'; render(host); };
        listEl.appendChild(row);
      });

      // الملفات: مع أزرار رابط/تنزيل/حذف
      files.forEach((r) => {
        const row = document.createElement('div'); row.className = 'list-row';
        row.innerHTML = `<span class="muted">${icon('file')}</span>
          <div style="flex:1;min-width:0"><div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.name)}</div>
          <div class="muted" style="font-size:12px">${prettySize(r.metadata && r.metadata.size)}${r.updated_at ? ' · ' + fmt.date(r.updated_at) : ''}</div></div>
          <div class="row-actions"></div>`;
        const acts = row.querySelector('.row-actions');
        const addB = (ic, cls, title, fn) => { const b = document.createElement('button'); b.className = 'act-btn ' + (cls || ''); b.title = title; b.innerHTML = icon(ic); b.onclick = fn; acts.appendChild(b); };
        addB('link', '', 'نسخ رابط مؤقّت', () => copyLink(r));
        addB('download', '', 'تنزيل', () => download(r));
        addB('trash', 'del', 'حذف', () => del(r));
        listEl.appendChild(row);
      });
    } catch (e) {
      box.innerHTML = '';
      box.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر فتح التخزين', sub: MEC.humanError(e) + ' — قد تحتاج صلاحيات Storage.' }));
    }
  }

  function buildActions() {
    return [
      { icon: 'link', title: 'نسخ رابط مؤقّت', on: async (r) => { if (isFolder(r)) return; await copyLink(r); } },
      { icon: 'download', title: 'تنزيل', on: async (r) => { if (isFolder(r)) return; await download(r); } },
      { icon: 'trash', cls: 'del', title: 'حذف', on: async (r) => { if (isFolder(r)) return ui.toast('لا يمكن حذف مجلد من هنا', 'info'); await del(r); } },
    ];
  }
  function isFolder(r) { return r.id == null && (!r.metadata); }
  function prettySize(b) { if (!b) return '—'; const u = ['B', 'KB', 'MB', 'GB']; let i = 0, n = b; while (n >= 1024 && i < 3) { n /= 1024; i++; } return n.toFixed(1) + ' ' + u[i]; }
  function fullPath(name) { return (prefix.replace(/\/$/, '') ? prefix.replace(/\/$/, '') + '/' : '') + name; }

  async function uploadFiles(files) {
    if (!files || !files.length) return;
    for (const f of files) {
      try {
        // مفاتيح التخزين ترفض الحروف العربية — التعقيم إلزامي
        const path = fullPath(MEC.safeFileName(f.name));
        const { error } = await db.storage.from(bucket).upload(path, f, { upsert: true });
        if (error) throw error;
        ui.toast('تم رفع ' + f.name + ' إلى ' + path, 'success'); MEC.log('upload', bucket, path);
      } catch (e) { ui.toast('فشل رفع ' + f.name + ': ' + MEC.humanError(e), 'error'); }
    }
    render(HOST);
  }
  // رفع ملف لمسار مخصص داخل الحاوية — وبالأخص القالب الموحد templates/index.html لمحاضرات HTML
  function uploadToPath() {
    let file = null;
    const { form } = ui.openForm({
      title: 'رفع لمسار مخصص — ' + bucket,
      submitLabel: 'رفع',
      fields: [
        { name: 'path', label: 'المسار داخل الحاوية', required: true, full: true, value: prefix, placeholder: 'templates/index.html',
          hint: 'اكتب المسار الكامل مع اسم الملف، أو أنهِه بـ / ليُستخدم اسم الملف المختار' + (bucket === 'pdfs' ? '. القالب الموحد لمحاضرات HTML يُرفع مرة واحدة على templates/index.html' : '') },
      ],
      onSubmit: async (v, close) => {
        if (!file) { ui.toast('اختر الملف أولاً', 'error'); throw new Error('no file'); }
        let path = String(v.path || '').trim().replace(/^\/+/, '').split('?')[0];
        if (!path || path.endsWith('/')) path += MEC.safeFileName(file.name);
        // نسخة supabase-js المرفقة تتجاهل خيار contentType مع File — نوع الـ Blob نفسه هو المُعتمد
        const ct = MEC.storageMime(path) || file.type;
        const body = ct ? new Blob([file], { type: ct }) : file;
        const { error } = await db.storage.from(bucket).upload(path, body, { upsert: true });
        if (error) { ui.toast(MEC.humanError(error), 'error'); throw error; }
        ui.toast('تم الرفع إلى ' + path, 'success'); MEC.log('upload', bucket, path);
        close(); render(HOST);
      },
    });
    // النماذج لا تدعم حقل ملف مدمجاً — نضيفه يدوياً فوق حقل المسار
    const fld = document.createElement('div'); fld.className = 'field full';
    fld.innerHTML = '<label>الملف</label>';
    const pick = document.createElement('label'); pick.className = 'btn btn-ghost'; pick.style.justifyContent = 'center';
    pick.innerHTML = icon('upload') + '<span data-nm>اختيار ملف…</span>';
    const finp = document.createElement('input'); finp.type = 'file'; finp.className = 'hidden';
    pick.appendChild(finp); fld.appendChild(pick);
    finp.onchange = () => { file = (finp.files && finp.files[0]) || null; pick.querySelector('[data-nm]').textContent = file ? file.name : 'اختيار ملف…'; };
    form.prepend(fld);
  }

  async function copyLink(r) {
    try {
      const { data, error } = await db.storage.from(bucket).createSignedUrl(fullPath(r.name), 3600);
      if (error) throw error;
      await navigator.clipboard.writeText(data.signedUrl);
      ui.toast('تم نسخ الرابط (صالح ساعة)', 'success');
    } catch (e) { ui.toast(MEC.humanError(e), 'error'); }
  }
  async function download(r) {
    try {
      const { data, error } = await db.storage.from(bucket).createSignedUrl(fullPath(r.name), 3600, { download: true });
      if (error) throw error;
      window.open(data.signedUrl, '_blank');
    } catch (e) { ui.toast(MEC.humanError(e), 'error'); }
  }
  async function del(r) {
    const path = fullPath(r.name);
    // القالب الموحد: حذفه يكسر فتح كل محاضرات HTML في التطبيق دفعة واحدة
    const isTemplate = bucket === 'pdfs' && path === 'templates/index.html';
    const ok = await ui.confirm(isTemplate
      ? { danger: true, okLabel: 'أفهم العواقب — احذف القالب', title: 'تحذير: حذف القالب الموحد',
          message: 'templates/index.html هو القالب الموحد لجميع محاضرات HTML — حذفه يعطّل فتح كل المحاضرات في التطبيق فوراً، ولن تعود للعمل حتى يُرفع قالب بديل على المسار نفسه. هل أنت متأكد تماماً؟' }
      : { danger: true, okLabel: 'حذف', title: 'حذف ملف', message: `حذف «${r.name}» نهائياً من التخزين؟` });
    if (!ok) return;
    const { error } = await db.storage.from(bucket).remove([path]);
    if (error) return ui.toast(MEC.humanError(error), 'error');
    ui.toast('تم الحذف', 'success'); MEC.log('delete', bucket, path); render(HOST);
  }

  MEC.register('storage', { title: 'الملفات والتخزين', render });
})();
