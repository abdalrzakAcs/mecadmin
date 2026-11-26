/* لوحة المحتوى الأكاديمي: جامعة ← كلية ← سنة ← مادة ← محتوى (مع حذف متسلسل) */
(function () {
  const db = MEC.db, ui = MEC.ui, icon = MEC.icon, esc = MEC.esc;
  const DIFF = ['سهل', 'متوسط', 'صعب', 'متقدم'];
  const ICONS = ['bookOpen', 'target', 'trophy', 'award', 'crown'];

  const state = { level: 'uni', uni: null, faculty: null, year: null, subject: null, contentTab: 'pdfs', q: '' };
  let HOST;

  function render(host) { HOST = host; state.level = 'uni'; state.q = ''; draw(); }

  async function draw() {
    HOST.innerHTML = '';
    HOST.appendChild(crumbs());
    const body = document.createElement('div');
    body.id = 'ac-body';
    HOST.appendChild(body);
    ui.loading(body);
    try {
      if (state.level === 'uni') await drawUnis(body);
      else if (state.level === 'faculty') await drawFaculties(body);
      else if (state.level === 'year') await drawYears(body);
      else if (state.level === 'subject') await drawSubjects(body);
      else if (state.level === 'content') await drawContent(body);
    } catch (e) { body.innerHTML = ''; body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); }
  }

  function crumbs() {
    const el = document.createElement('div');
    el.className = 'crumbs';
    const parts = [{ t: 'الجامعات', lvl: 'uni' }];
    if (state.uni) parts.push({ t: state.uni.name, lvl: 'faculty' });
    if (state.faculty) parts.push({ t: state.faculty.name, lvl: 'year' });
    if (state.year) parts.push({ t: state.year.name, lvl: 'subject' });
    if (state.subject) parts.push({ t: state.subject.name, lvl: 'content' });
    parts.forEach((p, i) => {
      const last = i === parts.length - 1;
      const c = document.createElement('span');
      c.className = 'c' + (last ? '' : ' muted');
      c.style.cursor = last ? 'default' : 'pointer';
      c.textContent = p.t;
      if (!last) c.onclick = () => { goLevel(p.lvl); };
      el.appendChild(c);
      if (!last) { const s = document.createElement('span'); s.className = 'sep'; s.innerHTML = icon('chevronL'); s.style.width = '14px'; el.appendChild(s); }
    });
    return el;
  }

  function goLevel(lvl) {
    state.level = lvl; state.q = '';
    if (lvl === 'uni') { state.uni = state.faculty = state.year = state.subject = null; }
    if (lvl === 'faculty') { state.faculty = state.year = state.subject = null; }
    if (lvl === 'year') { state.year = state.subject = null; }
    if (lvl === 'subject') { state.subject = null; }
    draw();
  }

  // ───── أدوات عامة للمستوى ─────
  function tileGrid(rows, { thumbKey, title, meta, onOpen, onEdit, onDelete }) {
    if (!rows.length) return ui.emptyState({ icon: 'inbox', title: 'لا توجد عناصر — أضف أول عنصر' });
    const grid = document.createElement('div');
    grid.className = 'tile-grid';
    rows.forEach((r) => {
      const t = document.createElement('div');
      t.className = 'tile';
      const img = thumbKey && r[thumbKey];
      t.innerHTML = `
        <div class="tile-acts">
          <button class="act-btn" data-e title="تعديل">${icon('edit')}</button>
          <button class="act-btn del" data-d title="حذف">${icon('trash')}</button>
        </div>
        <div class="thumb">${img ? `<img src="${esc(img)}" onerror="this.style.display='none'">` : icon('layers')}</div>
        <div class="nm">${esc(title(r))}</div>
        <div class="meta">${meta(r)}</div>`;
      t.querySelector('.thumb').onclick = () => onOpen(r);
      t.querySelector('.nm').onclick = () => onOpen(r);
      t.onclick = (e) => { if (!e.target.closest('.tile-acts')) onOpen(r); };
      t.querySelector('[data-e]').onclick = (e) => { e.stopPropagation(); onEdit(r); };
      t.querySelector('[data-d]').onclick = (e) => { e.stopPropagation(); onDelete(r); };
      grid.appendChild(t);
    });
    return grid;
  }

  function filterRows(rows, keys) {
    if (!state.q) return rows;
    return rows.filter((r) => keys.some((k) => String(r[k] || '').toLowerCase().includes(state.q)));
  }

  function header(body, { addLabel, onAdd, searchPh, paint, imp }) {
    let listEl;
    const actions = [{ label: addLabel, icon: 'plus', on: onAdd }];
    if (imp && MEC.importActions) actions.push(...MEC.importActions(Object.assign({ onDone: draw }, imp)));
    const tb = ui.toolbar({
      search: searchPh, onSearch: (v) => { state.q = v; if (listEl) paint(listEl); },
      actions,
    });
    body.appendChild(tb);
    listEl = document.createElement('div'); listEl.id = 'ac-list'; body.appendChild(listEl);
    paint(listEl);
    return listEl;
  }

  // ───── المستوى 1: الجامعات ─────
  async function drawUnis(body) {
    body.innerHTML = '';
    let rows;
    try { rows = await sel('universities_stats_view', '*', (q) => q.order('name')); }
    catch (e) { rows = await sel('universities', '*', (q) => q.order('name')); }
    header(body, {
      addLabel: 'إضافة جامعة', searchPh: 'بحث عن جامعة…', onAdd: () => formUni(),
      imp: { table: 'universities', title: 'جامعة', columns: ['name', 'short_name', 'tagline', 'image_url'] },
      paint: (list) => { list.innerHTML = ''; list.appendChild(tileGrid(filterRows(rows, ['name', 'short_name', 'tagline']), {
        thumbKey: 'image_url',
        title: (r) => r.name || '—',
        meta: (r) => `${badge((r.faculty_count != null ? r.faculty_count : '—') + ' كلية', 'brand')} ${r.subject_count != null ? '<span class="muted" style="font-size:12px">' + r.subject_count + ' مادة</span>' : ''}`,
        onOpen: (r) => { state.uni = r; state.level = 'faculty'; state.q = ''; draw(); },
        onEdit: (r) => formUni(r),
        onDelete: (r) => delUni(r),
      })); },
    });
  }
  function formUni(row) {
    ui.openForm({
      title: row ? 'تعديل جامعة' : 'إضافة جامعة',
      fields: [
        { name: 'name', label: 'اسم الجامعة', required: true, full: true },
        { name: 'short_name', label: 'الاسم المختصر' },
        { name: 'tagline', label: 'وصف قصير' },
        { name: 'image_url', label: 'رابط الشعار/الصورة', full: true, hint: 'رابط صورة مباشر (https://...)' },
      ],
      values: row,
      onSubmit: async (v, close) => {
        if (row) { await MEC.try(db.from('universities').update(v).eq('id', row.id), 'تم التعديل'); MEC.log('update', 'university', row.id); }
        else { await MEC.try(db.from('universities').insert(v), 'تمت إضافة الجامعة'); MEC.log('create', 'university', v.name); }
        close(); draw();
      },
    });
  }
  async function delUni(r) {
    const ok = await ui.confirm({ danger: true, okLabel: 'حذف نهائي', title: 'حذف جامعة', message: `سيتم حذف «${r.name}» وكل ما تحتها (كليات، سنوات، مواد، محتوى). لا يمكن التراجع. متابعة؟` });
    if (!ok) return;
    await cascade('university', r.id);
    ui.toast('تم حذف الجامعة وكل ما يتبعها', 'success');
    MEC.log('delete', 'university', r.id);
    draw();
  }

  // ───── المستوى 2: الكليات ─────
  async function drawFaculties(body) {
    body.innerHTML = '';
    const rows = await sel('faculties', '*', (q) => q.eq('university_id', state.uni.id).order('id'));
    header(body, { addLabel: 'إضافة كلية', searchPh: 'بحث عن كلية…', onAdd: () => formFaculty(),
      imp: { table: 'faculties', title: 'كلية', columns: ['name', 'image_url'], parentCol: 'university_id', parentVal: state.uni.id, parentLabel: state.uni.name },
      paint: (list) => { list.innerHTML = ''; list.appendChild(tileGrid(filterRows(rows, ['name']), {
        thumbKey: 'image_url', title: (r) => r.name || '—',
        meta: (r) => badge((r.years_count != null ? r.years_count : '—') + ' سنة', 'brand'),
        onOpen: (r) => { state.faculty = r; state.level = 'year'; state.q = ''; draw(); },
        onEdit: (r) => formFaculty(r), onDelete: (r) => delNode('faculty', r, 'كلية', 'سيتم حذف الكلية وكل سنواتها وموادها ومحتواها.'),
      })); },
    });
  }
  function formFaculty(row) {
    ui.openForm({
      title: row ? 'تعديل كلية' : 'إضافة كلية', values: row,
      fields: [
        { name: 'name', label: 'اسم الكلية/التخصص', required: true, full: true },
        { name: 'image_url', label: 'رابط الصورة', full: true },
      ],
      onSubmit: async (v, close) => {
        if (row) await MEC.try(db.from('faculties').update(v).eq('id', row.id), 'تم التعديل');
        else { v.university_id = state.uni.id; await MEC.try(db.from('faculties').insert(v), 'تمت الإضافة'); }
        MEC.log(row ? 'update' : 'create', 'faculty', row ? row.id : v.name); close(); draw();
      },
    });
  }

  // ───── المستوى 3: السنوات ─────
  async function drawYears(body) {
    body.innerHTML = '';
    let rows;
    try { rows = await sel('years_stats_view', '*', (q) => q.eq('faculty_id', state.faculty.id).order('year_number')); }
    catch (e) { rows = await sel('years', '*', (q) => q.eq('faculty_id', state.faculty.id).order('year_number')); }
    // years_stats_view لقطة بتتحدّث بالإيد: السنوات المضافة بعدها ما بتطلع فيها ⇒ منكمّل من years نفسه
    // (بلاها بيشوف الموظف كلية بلا سنوات وممكن يضيف سنوات مكرّرة)
    try {
      const have = new Set((rows || []).map((r) => String(r.id)));
      const raw = await sel('years', '*', (q) => q.eq('faculty_id', state.faculty.id).order('year_number'));
      const extra = (raw || []).filter((r) => !have.has(String(r.id))).map((r) => Object.assign({ subjects_count: 0 }, r));
      if (extra.length) rows = (rows || []).concat(extra).sort((a, b) => (a.year_number || 0) - (b.year_number || 0));
    } catch (e) { /* القائمة من اللقطة بتكفي */ }
    header(body, { addLabel: 'إضافة سنة', searchPh: 'بحث عن سنة…', onAdd: () => formYear(),
      imp: { table: 'years', title: 'سنة', columns: ['name', 'year_number', 'description', 'difficulty', 'color', 'icon_name'], parentCol: 'faculty_id', parentVal: state.faculty.id, parentLabel: state.faculty.name },
      paint: (list) => { list.innerHTML = ''; list.appendChild(tileGrid(filterRows(rows, ['name', 'description']), {
        title: (r) => r.name || ('السنة ' + (r.year_number || '')),
        meta: (r) => `${r.difficulty ? badge(r.difficulty, 'amber') : ''} ${r.subjects_count != null ? '<span class="muted" style="font-size:12px">' + r.subjects_count + ' مادة</span>' : ''}`,
        onOpen: (r) => { state.year = r; state.level = 'subject'; state.q = ''; draw(); },
        onEdit: (r) => formYear(r), onDelete: (r) => delNode('year', r, 'سنة', 'سيتم حذف السنة وكل موادها ومحتواها.'),
      })); },
    });
  }
  function formYear(row) {
    ui.openForm({
      title: row ? 'تعديل سنة' : 'إضافة سنة', values: row,
      fields: [
        { name: 'name', label: 'اسم السنة', required: true, placeholder: 'مثال: السنة الأولى' },
        { name: 'year_number', label: 'رقم السنة', type: 'number', placeholder: '1' },
        { name: 'description', label: 'وصف', full: true, type: 'textarea' },
        { name: 'difficulty', label: 'الصعوبة', type: 'select', placeholder: 'اختر', options: DIFF },
        { name: 'color', label: 'اللون (hex)', placeholder: '#3B82F6' },
        { name: 'icon_name', label: 'الأيقونة', type: 'select', placeholder: 'اختر', options: ICONS },
      ],
      onSubmit: async (v, close) => {
        if (row) await MEC.try(db.from('years').update(v).eq('id', row.id), 'تم التعديل');
        else { v.faculty_id = state.faculty.id; await MEC.try(db.from('years').insert(v), 'تمت الإضافة'); }
        MEC.log(row ? 'update' : 'create', 'year', row ? row.id : v.name); close(); draw();
      },
    });
  }

  // ───── المستوى 4: المواد ─────
  async function drawSubjects(body) {
    body.innerHTML = '';
    const rows = await sel('subjects', '*', (q) => q.eq('year_id', state.year.id).order('id'));
    header(body, { addLabel: 'إضافة مادة', searchPh: 'بحث عن مادة…', onAdd: () => formSubject(),
      imp: { table: 'subjects', title: 'مادة', columns: ['name', 'image', 'total_lectures', 'has_pdf', 'has_video', 'has_quiz'], parentCol: 'year_id', parentVal: state.year.id, parentLabel: state.year.name },
      paint: (list) => { list.innerHTML = ''; list.appendChild(tileGrid(filterRows(rows, ['name']), {
        thumbKey: 'image', title: (r) => r.name || '—',
        meta: (r) => [r.has_pdf ? badge('ملفات', 'blue') : '', r.has_video ? badge('فيديو', 'violet') : '', r.has_quiz ? badge('اختبار', 'green') : ''].join(' '),
        onOpen: (r) => { state.subject = r; state.level = 'content'; state.contentTab = 'pdfs'; state.q = ''; draw(); },
        onEdit: (r) => formSubject(r), onDelete: (r) => delNode('subject', r, 'مادة', 'سيتم حذف المادة وكل محتواها (ملفات/فيديو/اختبارات).'),
      })); },
    });
  }
  function formSubject(row) {
    ui.openForm({
      title: row ? 'تعديل مادة' : 'إضافة مادة', values: row,
      fields: [
        { name: 'name', label: 'اسم المادة', required: true, full: true },
        { name: 'image', label: 'رابط الصورة', full: true },
        { name: 'total_lectures', label: 'عدد المحاضرات', type: 'number' },
        { name: 'has_pdf', label: '', type: 'checkbox', checkboxLabel: 'تحتوي ملفات PDF' },
        { name: 'has_video', label: '', type: 'checkbox', checkboxLabel: 'تحتوي فيديوهات' },
        { name: 'has_quiz', label: '', type: 'checkbox', checkboxLabel: 'تحتوي اختبارات' },
      ],
      onSubmit: async (v, close) => {
        if (row) await MEC.try(db.from('subjects').update(v).eq('id', row.id), 'تم التعديل');
        else { v.year_id = state.year.id; await MEC.try(db.from('subjects').insert(v), 'تمت الإضافة'); }
        MEC.log(row ? 'update' : 'create', 'subject', row ? row.id : v.name); close(); draw();
      },
    });
  }

  // ───── المستوى 5: المحتوى (ملفات/فيديو/اختبارات) ─────
  async function drawContent(body) {
    body.innerHTML = '';
    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    [['pdfs', 'الملفات PDF'], ['videos', 'الفيديوهات'], ['quizzes', 'الاختبارات']].forEach(([k, l]) => {
      const t = document.createElement('div'); t.className = 'tab' + (state.contentTab === k ? ' active' : ''); t.textContent = l;
      t.onclick = () => { state.contentTab = k; state.q = ''; draw(); }; tabs.appendChild(t);
    });
    body.appendChild(tabs);
    const tab = state.contentTab;
    const conf = CONTENT[tab];
    const rows = await sel(conf.table, '*', (q) => q.eq('subject_id', state.subject.id).order('sort_order', { ascending: true }));
    header(body, { addLabel: conf.add, searchPh: 'بحث…', onAdd: () => formContent(conf),
      imp: { table: conf.table, title: conf.singular, columns: conf.fields.map((f) => f.name), parentCol: 'subject_id', parentVal: state.subject.id, parentLabel: state.subject.name },
      paint: (list) => {
        list.innerHTML = '';
        const fr = filterRows(rows, ['title']);
        if (!fr.length) { list.appendChild(ui.emptyState({ icon: conf.icon, title: 'لا يوجد محتوى — أضف أول عنصر' })); return; }
        const actions = [];
        if (conf.table === 'quizzes') actions.push({ icon: 'quiz', title: 'إدارة الأسئلة', on: (r) => MEC.openQuizQuestions(r) });
        actions.push({ icon: 'edit', title: 'تعديل', on: (r) => formContent(conf, r) });
        actions.push({ icon: 'trash', cls: 'del', title: 'حذف', on: (r) => delContent(conf, r) });
        list.appendChild(ui.table({ columns: conf.columns, rows: fr, actions }));
      },
    });
  }
  function formContent(conf, row) {
    const up = { busy: false };
    const { form } = ui.openForm({
      title: (row ? 'تعديل ' : 'إضافة ') + conf.singular, values: row, size: 'lg',
      fields: conf.fields,
      onSubmit: async (v, close) => {
        if (up.busy) { ui.toast('انتظر اكتمال رفع الملف أولاً', 'error'); throw new Error('upload in progress'); }
        if (row) await MEC.try(db.from(conf.table).update(v).eq('id', row.id), 'تم التعديل');
        else { v.subject_id = state.subject.id; await MEC.try(db.from(conf.table).insert(v), 'تمت الإضافة'); }
        MEC.log(row ? 'update' : 'create', conf.table, row ? row.id : v.title); close(); draw();
      },
    });
    if (conf.table === 'pdfs') attachLectureUpload(form, up);
  }

  // رفع ملف المحاضرة (PDF أو ملف داتا .js) من النموذج مباشرة: يرفع لحاوية pdfs
  // ويملأ storage_path بمسار التخزين الثابت — وليس برابط موقّت (الروابط الموقتة تكسر التطبيق)
  function attachLectureUpload(form, up) {
    const pathEl = form.elements['storage_path'];
    if (!pathEl) return;
    const fld = document.createElement('div'); fld.className = 'field full';
    fld.innerHTML = '<label>رفع الملف إلى التخزين</label>';
    const pick = document.createElement('label'); pick.className = 'btn btn-ghost'; pick.style.justifyContent = 'center';
    pick.innerHTML = icon('upload') + '<span data-nm>اختيار ملف (PDF أو ‎.js)…</span>';
    const inp = document.createElement('input'); inp.type = 'file'; inp.className = 'hidden'; inp.accept = '.pdf,.js,.html,.htm';
    pick.appendChild(inp); fld.appendChild(pick);
    const hint = document.createElement('span'); hint.className = 'hint';
    hint.textContent = 'يُرفع فوراً داخل حاوية pdfs ويتعبأ حقل المسار تلقائياً — احفظ النموذج بعدها لاعتماد المحاضرة';
    fld.appendChild(hint);
    pathEl.closest('.field').insertAdjacentElement('beforebegin', fld);
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const nm = pick.querySelector('[data-nm]');
      nm.textContent = 'جارٍ الرفع…'; up.busy = true;
      try {
        // لاحقة زمنية: تمنع تصادم الأسماء المتكررة (مثل data1.js) بين محاضرات المادة الواحدة
        const path = 'lectures/' + state.subject.id + '/' + Date.now() + '-' + MEC.safeFileName(f.name);
        // نسخة supabase-js المرفقة تتجاهل خيار contentType مع File — نوع الـ Blob نفسه هو المُعتمد
        const ct = MEC.storageMime(path) || f.type;
        const body = ct ? new Blob([f], { type: ct }) : f;
        const { error } = await db.storage.from('pdfs').upload(path, body, { upsert: true });
        if (error) throw error;
        MEC.log('upload', 'pdfs', path);
        if (!form.isConnected) { ui.toast('رُفع الملف إلى ' + path + ' لكن النموذج أُغلق دون حفظ المحاضرة', 'info'); return; }
        pathEl.value = path;
        // ملف داتا .js (أو صفحة HTML كاملة) ⇒ النوع html تلقائياً
        const typeEl = form.elements['content_type'];
        if (typeEl) typeEl.value = /\.(js|html?)$/i.test(path) ? 'html' : 'pdf';
        const sizeEl = form.elements['size'];
        if (sizeEl) sizeEl.value = fileSize(f.size);
        nm.textContent = f.name + ' — تم ✓';
        ui.toast('تم الرفع إلى ' + path, 'success');
      } catch (e) {
        nm.textContent = 'فشل الرفع — أعد المحاولة';
        ui.toast('فشل الرفع: ' + MEC.humanError(e), 'error');
      } finally { up.busy = false; inp.value = ''; }
    };
  }
  function fileSize(b) { if (!b) return ''; const u = ['B', 'KB', 'MB', 'GB']; let i = 0, n = b; while (n >= 1024 && i < 3) { n /= 1024; i++; } return n.toFixed(1) + ' ' + u[i]; }
  async function delContent(conf, r) {
    const ok = await ui.confirm({ danger: true, okLabel: 'حذف', title: 'حذف عنصر', message: `حذف «${r.title}»؟` });
    if (!ok) return;
    if (conf.table === 'quizzes') { try { await db.from('quiz_questions').delete().eq('quiz_id', r.id); } catch (e) {} }
    await MEC.try(db.from(conf.table).delete().eq('id', r.id), 'تم الحذف');
    MEC.log('delete', conf.table, r.id); draw();
  }

  const freeBadge = (r) => r.is_free ? badge('مجاني', 'green') : badge('مقفل', 'gray');
  const CONTENT = {
    pdfs: {
      table: 'pdfs', add: 'إضافة ملف', singular: 'ملف', icon: 'file',
      columns: [
        { key: 'title', label: 'العنوان', render: (r) => `<b>${esc(r.title)}</b>` },
        { key: 'pages', label: 'صفحات', align: 'center' },
        { key: 'size', label: 'الحجم' },
        { key: 'content_type', label: 'النوع', render: (r) => badge(r.content_type || 'pdf', 'blue') },
        { key: 'is_free', label: 'الحالة', render: freeBadge },
        { key: 'sort_order', label: 'الترتيب', align: 'center' },
      ],
      fields: [
        { name: 'title', label: 'العنوان', required: true, full: true },
        { name: 'storage_path', label: 'مسار الملف في التخزين', full: true, hint: 'المسار الثابت داخل حاوية pdfs (يتعبأ تلقائياً عند الرفع) — ملف PDF عادي، أو ملف داتا ‎.js لمحاضرة HTML تعمل بالقالب الموحد المرفوع مرة واحدة على templates/index.html' },
        { name: 'thumbnail', label: 'صورة مصغّرة (رابط)', full: true },
        { name: 'pages', label: 'عدد الصفحات', type: 'number' },
        { name: 'size', label: 'الحجم', placeholder: '2.4 MB' },
        { name: 'content_type', label: 'النوع', type: 'select', options: ['pdf', 'html'], hint: 'html = محاضرة بالقالب الموحد (ملف داتا ‎.js) — يُختار تلقائياً عند رفع ملف ‎.js' },
        { name: 'sort_order', label: 'الترتيب', type: 'number' },
        { name: 'description', label: 'وصف', type: 'textarea', full: true },
        { name: 'is_free', label: '', type: 'checkbox', checkboxLabel: 'مجاني للجميع' },
      ],
    },
    videos: {
      table: 'videos', add: 'إضافة فيديو', singular: 'فيديو', icon: 'video',
      columns: [
        { key: 'title', label: 'العنوان', render: (r) => `<b>${esc(r.title)}</b>` },
        { key: 'duration', label: 'المدة' },
        { key: 'is_free', label: 'الحالة', render: freeBadge },
        { key: 'sort_order', label: 'الترتيب', align: 'center' },
      ],
      fields: [
        { name: 'title', label: 'العنوان', required: true, full: true },
        { name: 'storage_path', label: 'مسار الفيديو في التخزين', full: true, hint: 'المسار داخل bucket باسم videos' },
        { name: 'thumbnail', label: 'صورة مصغّرة (رابط)', full: true },
        { name: 'duration', label: 'المدة', placeholder: '12:30' },
        { name: 'sort_order', label: 'الترتيب', type: 'number' },
        { name: 'description', label: 'وصف', type: 'textarea', full: true },
        { name: 'is_free', label: '', type: 'checkbox', checkboxLabel: 'مجاني للجميع' },
      ],
    },
    quizzes: {
      table: 'quizzes', add: 'إضافة اختبار', singular: 'اختبار', icon: 'quiz',
      columns: [
        { key: 'title', label: 'العنوان', render: (r) => `<b>${esc(r.title)}</b>` },
        { key: 'question_count', label: 'أسئلة', align: 'center' },
        { key: 'duration_minutes', label: 'دقائق', align: 'center' },
        { key: 'difficulty', label: 'الصعوبة', render: (r) => r.difficulty ? badge(r.difficulty, 'amber') : '—' },
        { key: 'is_free', label: 'الحالة', render: freeBadge },
      ],
      fields: [
        { name: 'title', label: 'العنوان', required: true, full: true },
        { name: 'question_count', label: 'عدد الأسئلة', type: 'number' },
        { name: 'duration_minutes', label: 'المدة (دقائق)', type: 'number' },
        { name: 'difficulty', label: 'الصعوبة', type: 'select', options: DIFF },
        { name: 'sort_order', label: 'الترتيب', type: 'number' },
        { name: 'tips', label: 'نصائح', type: 'textarea', full: true },
        { name: 'is_free', label: '', type: 'checkbox', checkboxLabel: 'مجاني للجميع' },
      ],
    },
  };

  // ───── حذف متسلسل ─────
  async function delNode(type, r, label, warn) {
    const ok = await ui.confirm({ danger: true, okLabel: 'حذف نهائي', title: 'حذف ' + label, message: `حذف «${r.name}»؟ ${warn} لا يمكن التراجع.` });
    if (!ok) return;
    await cascade(type, r.id);
    ui.toast('تم الحذف بالكامل', 'success');
    MEC.log('delete', type, r.id);
    draw();
  }

  async function ids(table, col, val) {
    const { data, error } = await db.from(table).select('id').eq(col, val);
    if (error) throw error;
    return (data || []).map((x) => x.id);
  }
  async function idsIn(table, col, arr) {
    if (!arr.length) return [];
    const { data, error } = await db.from(table).select('id').in(col, arr);
    if (error) throw error;
    return (data || []).map((x) => x.id);
  }
  async function delIn(table, col, arr) { if (arr.length) { const { error } = await db.from(table).delete().in(col, arr); if (error) throw error; } }
  async function delEq(table, col, val) { const { error } = await db.from(table).delete().eq(col, val); if (error) throw error; }

  // يحذف مادة وكل محتواها
  async function delSubjects(subjectIds) {
    if (!subjectIds.length) return;
    const quizIds = await idsIn('quizzes', 'subject_id', subjectIds);
    if (quizIds.length) { try { await delIn('quiz_questions', 'quiz_id', quizIds); } catch (e) {} }
    await delIn('pdfs', 'subject_id', subjectIds);
    await delIn('videos', 'subject_id', subjectIds);
    await delIn('quizzes', 'subject_id', subjectIds);
    await delIn('subjects', 'id', subjectIds);
  }
  async function delYears(yearIds) {
    if (!yearIds.length) return;
    const subjectIds = await idsIn('subjects', 'year_id', yearIds);
    await delSubjects(subjectIds);
    await delIn('years', 'id', yearIds);
  }
  async function delFaculties(facultyIds) {
    if (!facultyIds.length) return;
    const yearIds = await idsIn('years', 'faculty_id', facultyIds);
    await delYears(yearIds);
    await delIn('faculties', 'id', facultyIds);
  }
  async function cascade(type, id) {
    try {
      if (type === 'university') {
        const facultyIds = await ids('faculties', 'university_id', id);
        await delFaculties(facultyIds);
        await delEq('universities', 'id', id);
      } else if (type === 'faculty') {
        await delFaculties([id]);
      } else if (type === 'year') {
        await delYears([id]);
      } else if (type === 'subject') {
        await delSubjects([id]);
      }
    } catch (e) { MEC.ui.toast(MEC.humanError(e), 'error'); throw e; }
  }

  // ───── مساعد select ─────
  async function sel(table, cols, build) {
    let q = db.from(table).select(cols || '*');
    if (build) q = build(q);
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  }
  function badge(t, c) { return ui.badge(t, c); }

  MEC.register('academic', { title: 'الجامعات والمحتوى', render });
})();
