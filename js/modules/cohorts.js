/* البرامج الفصلية: برنامج لكل مادة (8 أسابيع) + طلاب + حضور + تقدّم */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const KIND = { theory: ['نظري', 'blue'], practical: ['عملي', 'violet'], optional: ['اختياري', 'amber'] };
  const KIND_OPTS = [{ value: 'theory', label: 'نظري' }, { value: 'practical', label: 'عملي' }, { value: 'optional', label: 'اختياري' }];
  const ST = { active: ['نشط', 'green'], paused: ['متوقّف', 'amber'], done: ['منتهٍ', 'blue'], dropped: ['منسحب', 'gray'] };
  // حالات البرنامج (تطابق قيد cohorts: active/done/archived) — منفصلة عن حالات الطالب (ST)
  const CO_ST = { active: ['نشط', 'green'], done: ['منتهٍ', 'blue'], archived: ['مؤرشف', 'gray'] };
  let HOST, state = { view: 'list', cohort: null, tab: 'students' };

  function render(host) { HOST = host; state.view = 'list'; draw(); }

  async function draw() {
    HOST.innerHTML = '';
    if (state.view === 'list') return drawList();
    return drawDetail();
  }

  // ───── قائمة البرامج ─────
  async function drawList() {
    const listActions = [{ label: 'إضافة برنامج', icon: 'plus', on: () => form() }];
    if (MEC.importActions) listActions.push(...MEC.importActions({ table: 'cohorts', title: 'برنامج فصلي', columns: ['name', 'subject_name', 'default_kind', 'university_name', 'faculty_name', 'year_name', 'weeks_count', 'start_date', 'status', 'manager_id', 'notes'], ownerCol: 'manager_id', onDone: draw }));
    const tb = ui.toolbar({ search: 'بحث عن برنامج/مادة…', onSearch: (v) => { state.q = v; paintList(); }, actions: listActions });
    HOST.appendChild(tb);
    const box = document.createElement('div'); box.id = 'co-list'; HOST.appendChild(box); ui.loading(box);
    try {
      const { data, error } = await db.from('cohorts').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      state._rows = data || [];
      // عدّ الطلاب
      try { const { data: cs } = await db.from('cohort_students').select('cohort_id'); const c = {}; (cs || []).forEach((x) => c[x.cohort_id] = (c[x.cohort_id] || 0) + 1); state._counts = c; } catch (e) { state._counts = {}; }
      paintList();
    } catch (e) { box.innerHTML = ''; box.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) + ' — هل شغّلت update2.sql؟' })); }
  }
  function paintList() {
    const box = document.getElementById('co-list'); if (!box) return;
    let rows = state._rows || [];
    if (state.q) rows = rows.filter((r) => [r.name, r.subject_name, r.university_name].some((x) => String(x || '').toLowerCase().includes(state.q)));
    box.innerHTML = '';
    if (!rows.length) { box.appendChild(ui.emptyState({ icon: 'calendar', title: 'لا توجد برامج بعد', sub: 'أنشئ أول برنامج فصلي لمادة' })); return; }
    const grid = document.createElement('div'); grid.className = 'tile-grid';
    rows.forEach((r) => {
      const t = document.createElement('div'); t.className = 'tile';
      t.innerHTML = `<div class="tile-acts">
          <button class="act-btn" data-e title="تعديل">${icon('edit')}</button>
          <button class="act-btn del" data-d title="حذف">${icon('trash')}</button></div>
        <div class="thumb">${icon('calendar')}</div>
        <div class="nm">${esc(r.name)}</div>
        <div class="meta">${esc(r.subject_name || '')}</div>
        <div class="row" style="margin-top:10px;gap:6px;flex-wrap:wrap">
          ${ui.badge((KIND[r.default_kind] || ['', 'gray'])[0], (KIND[r.default_kind] || ['', 'gray'])[1])}
          ${ui.badge((state._counts[r.id] || 0) + ' طالب', 'brand')}
          ${ui.badge((r.weeks_count || 8) + ' أسابيع', 'gray')}
        </div>`;
      t.onclick = (e) => { if (!e.target.closest('.tile-acts')) openDetail(r); };
      t.querySelector('[data-e]').onclick = (e) => { e.stopPropagation(); form(r); };
      t.querySelector('[data-d]').onclick = (e) => { e.stopPropagation(); del(r); };
      grid.appendChild(t);
    });
    box.appendChild(grid);
  }

  async function form(row) {
    const staffOpts = await MEC.opts.assignTo(true);
    ui.openForm({
      title: row ? 'تعديل برنامج' : 'إضافة برنامج فصلي', values: row, size: 'lg',
      fields: [
        { name: 'name', label: 'اسم البرنامج', required: true, full: true, placeholder: 'مثال: كيمياء عضوية - فصل ربيع' },
        { name: 'subject_name', label: 'المادة', required: true },
        { name: 'default_kind', label: 'النوع الافتراضي', type: 'select', options: KIND_OPTS },
        { name: 'university_name', label: 'الجامعة' },
        { name: 'faculty_name', label: 'الكلية' },
        { name: 'year_name', label: 'السنة' },
        { name: 'weeks_count', label: 'عدد الأسابيع', type: 'number', value: 8 },
        { name: 'start_date', label: 'تاريخ البدء', type: 'date' },
        { name: 'manager_id', label: 'المسؤول الأساسي', type: 'select', options: staffOpts, value: MEC.auth.can.isAdmin ? undefined : MEC.auth.user.id },
        { name: 'manager_ids', label: 'مسؤولون إضافيون (اختياري)', type: 'multiselect', options: await MEC.opts.assignTo(false), full: true },
        { name: 'status', label: 'الحالة', type: 'select', options: Object.keys(CO_ST).map((k) => ({ value: k, label: CO_ST[k][0] })) },
        { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
      ],
      onSubmit: async (v, close) => {
        if (row) await MEC.try(db.from('cohorts').update(v).eq('id', row.id), 'تم التعديل');
        else await MEC.try(db.from('cohorts').insert(v), 'تمت الإضافة');
        MEC.log(row ? 'update' : 'create', 'cohort', row ? row.id : v.name, { label: v.name });
        if (MEC.notif) {
          const now = [v.manager_id, ...(Array.isArray(v.manager_ids) ? v.manager_ids : [])].filter(Boolean);
          const before = row ? [row.manager_id, ...(Array.isArray(row.manager_ids) ? row.manager_ids : [])].filter(Boolean) : [];
          const fresh = now.filter((id) => !before.includes(id));
          if (fresh.length) MEC.notif.notifyMany(fresh, 'تم إسنادك لبرنامج فصلي', 'تم تعيينك مسؤولاً عن برنامج «' + (v.name || '') + '» (' + (v.subject_name || '') + ').', 'assign');
        }
        close(); draw();
      },
    });
  }
  async function del(r) {
    const ok = await ui.confirm({ danger: true, okLabel: 'حذف', title: 'حذف برنامج', message: `حذف «${r.name}» وكل طلابه وأسابيعه؟` });
    if (!ok) return;
    await MEC.try(db.from('cohorts').delete().eq('id', r.id), 'تم الحذف'); MEC.log('delete', 'cohort', r.id); draw();
  }

  function openDetail(c) { state.cohort = c; state.view = 'detail'; state.tab = 'students'; draw(); }

  // هل يحقّ للمستخدم تعديل هذا البرنامج؟ (المالك دائماً؛ أو المسؤول عنه)
  // المدير يراقب كل البرامج لكنه يعدّل ما هو مُسنَد إليه فقط — فنخفي أزرار الكتابة عن غيره.
  // الدعم الفني يرى ويدير كل البرامج مهما كان منشئها (تكفلها RLS).
  function canEditCohort() {
    const c = state.cohort; if (!c) return false;
    return MEC.auth.can.isAdmin || MEC.auth.can.isSupport || c.manager_id === MEC.auth.user.id || (Array.isArray(c.manager_ids) && c.manager_ids.includes(MEC.auth.user.id));
  }

  // ───── تفاصيل البرنامج ─────
  function drawDetail() {
    const c = state.cohort;
    const head = document.createElement('div'); head.style.cssText = 'display:flex;align-items:center;gap:12px;margin-bottom:16px;flex-wrap:wrap';
    head.innerHTML = `<button class="btn btn-ghost btn-sm" id="back">${icon('arrowR')}رجوع</button>
      <div><div style="font-weight:900;font-size:18px">${esc(c.name)}</div>
      <div class="muted" style="font-weight:700;font-size:13px">${esc(c.subject_name || '')} · ${(c.weeks_count || 8)} أسابيع</div></div>`;
    HOST.appendChild(head);
    head.querySelector('#back').onclick = () => { state.view = 'list'; draw(); };

    const tabs = document.createElement('div'); tabs.className = 'tabs';
    [['students', 'الطلاب'], ['program', 'البرنامج (الأسابيع)'], ['attendance', 'الحضور']].forEach(([k, l]) => {
      const t = document.createElement('div'); t.className = 'tab' + (state.tab === k ? ' active' : ''); t.textContent = l; t.onclick = () => { state.tab = k; draw(); }; tabs.appendChild(t);
    });
    HOST.appendChild(tabs);
    const box = document.createElement('div'); HOST.appendChild(box); ui.loading(box);
    if (state.tab === 'students') tabStudents(box);
    else if (state.tab === 'program') tabProgram(box);
    else tabAttendance(box);
  }

  // طلاب البرنامج
  async function tabStudents(box) {
    const { data, error } = await db.from('cohort_students').select('*').eq('cohort_id', state.cohort.id).order('joined_at');
    box.innerHTML = '';
    if (error) { box.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(error) })); return; }
    const rows = data || [];
    const cw = canEditCohort();
    if (cw) {
      const stuActions = [{ label: 'إضافة طالب', icon: 'plus', on: () => studentForm() }];
      if (MEC.importActions) stuActions.push(...MEC.importActions({ table: 'cohort_students', title: 'طالب', columns: ['name', 'phone', 'progress', 'status', 'notes'], parentCol: 'cohort_id', parentVal: state.cohort.id, parentLabel: state.cohort.name, onDone: draw }));
      box.appendChild(ui.toolbar({ actions: stuActions }));
    }
    if (!rows.length) { box.appendChild(ui.emptyState({ icon: 'user', title: 'لا يوجد طلاب — أضف أسماءهم وأرقامهم' })); return; }
    box.appendChild(ui.table({
      columns: [
        { key: 'name', label: 'الاسم', render: (r) => `<b>${esc(r.name)}</b>` },
        { key: 'phone', label: 'الهاتف', render: (r) => esc(r.phone || '—') },
        { key: 'progress', label: 'وين وصل / التقدّم', render: (r) => esc(r.progress || '—') },
        { key: 'status', label: 'الحالة', render: (r) => ui.badge((ST[r.status] || ['—', 'gray'])[0], (ST[r.status] || ['', 'gray'])[1]) },
      ],
      rows,
      actions: cw ? [
        { icon: 'edit', title: 'تعديل', on: (r) => studentForm(r) },
        { icon: 'trash', cls: 'del', title: 'حذف', on: async (r) => { const ok = await ui.confirm({ danger: true, title: 'حذف طالب', message: `حذف «${r.name}»؟` }); if (!ok) return; await MEC.try(db.from('cohort_students').delete().eq('id', r.id), 'تم الحذف'); draw(); } },
      ] : [],
    }));
  }
  function studentForm(row) {
    ui.openForm({
      title: row ? 'تعديل طالب' : 'إضافة طالب', values: row, size: 'lg',
      fields: [
        { name: 'name', label: 'اسم الطالب', required: true },
        { name: 'phone', label: 'رقم الهاتف' },
        { name: 'progress', label: 'وين وصل / شو تغيّر', type: 'textarea', full: true },
        { name: 'status', label: 'الحالة', type: 'select', options: Object.keys(ST).map((k) => ({ value: k, label: ST[k][0] })) },
        { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
      ],
      onSubmit: async (v, close) => {
        if (row) await MEC.try(db.from('cohort_students').update(v).eq('id', row.id), 'تم التعديل');
        else { v.cohort_id = state.cohort.id; await MEC.try(db.from('cohort_students').insert(v), 'تمت الإضافة'); }
        close(); draw();
      },
    });
  }

  // برنامج المحاضرات + تتبّع الإدخال
  async function tabProgram(box) {
    const wc = state.cohort.weeks_count || 8;
    await MEC.loadStaffMap();
    let { data } = await db.from('cohort_weeks').select('*').eq('cohort_id', state.cohort.id).order('week_no');
    let weeks = data || [];
    const cw = canEditCohort();
    box.innerHTML = '';
    if (!weeks.length) {
      box.appendChild(ui.emptyState(cw ? { icon: 'calendar', title: 'لم تُنشأ المحاضرات بعد', sub: `أنشئ ${wc} محاضرات دفعة واحدة ثم حدّد نوع كل محاضرة`, actionLabel: 'إنشاء المحاضرات', onAction: async () => {
        const rows = [];
        for (let i = 1; i <= wc; i++) rows.push({ cohort_id: state.cohort.id, week_no: i, kind: state.cohort.default_kind || 'theory' });
        await MEC.try(db.from('cohort_weeks').insert(rows), 'تم إنشاء المحاضرات'); draw();
      } } : { icon: 'calendar', title: 'لم تُنشأ المحاضرات بعد' }));
      return;
    }

    // شريط تقدّم الإدخال
    const done = weeks.filter((w) => w.entered).length;
    const prog = document.createElement('div'); prog.className = 'card pad'; prog.style.marginBottom = '12px';
    prog.innerHTML = `<div class="row" style="gap:10px"><b>المحاضرات المُدخلة</b><span class="spacer"></span><b>${done} / ${weeks.length}</b></div>
      <div class="bar" style="margin-top:8px"><i style="width:${weeks.length ? Math.round(done / weeks.length * 100) : 0}%"></i></div>`;
    box.appendChild(prog);

    if (cw && MEC.importActions) box.appendChild(ui.toolbar({ actions: MEC.importActions({ table: 'cohort_weeks', title: 'محاضرة', columns: ['week_no', 'kind', 'topic', 'scheduled_date', 'notes'], parentCol: 'cohort_id', parentVal: state.cohort.id, parentLabel: state.cohort.name, onDone: draw }) }));

    const grid = document.createElement('div'); grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px';
    weeks.forEach((w) => {
      const card = document.createElement('div'); card.className = 'card pad';
      if (w.entered) card.style.cssText = 'border-color:var(--success);background:color-mix(in srgb,var(--success) 7%,var(--card))';
      const meta = w.entered
        ? ('أُدخلت · ' + esc(MEC.staffName(w.entered_by)) + (w.entered_at ? ' · ' + fmt.date(w.entered_at) : ''))
        : (w.scheduled_date ? fmt.date(w.scheduled_date) : 'لم تُدخل بعد');
      card.innerHTML = `<div class="row" style="margin-bottom:8px"><b style="font-size:15px">المحاضرة ${w.week_no}</b><span class="spacer"></span>${ui.badge((KIND[w.kind] || ['', 'gray'])[0], (KIND[w.kind] || ['', 'gray'])[1])}</div>
        <div class="muted" style="font-size:13px;font-weight:700;min-height:20px">${esc(w.topic || 'بدون عنوان')}</div>
        <div class="muted" style="font-size:12px;margin-top:6px">${meta}</div>
        ${cw ? `<div class="row" style="gap:8px;margin-top:10px">
          <button class="btn btn-sm ${w.entered ? 'btn-ghost' : 'btn-primary'}" data-toggle style="flex:1">${icon(w.entered ? 'x' : 'check')}${w.entered ? 'تراجع' : 'تم إدخال المحاضرة'}</button>
          <button class="act-btn" data-edit title="تعديل">${icon('edit')}</button>
        </div>` : ''}`;
      if (cw) card.querySelector('[data-edit]').onclick = () => weekForm(w);
      if (cw) card.querySelector('[data-toggle]').onclick = async () => {
        const on = !w.entered;
        const patch = on ? { entered: true, entered_by: MEC.auth.user.id, entered_at: new Date().toISOString() } : { entered: false, entered_by: null, entered_at: null };
        try { await MEC.try(db.from('cohort_weeks').update(patch).eq('id', w.id), on ? 'تم تعليم المحاضرة كمُدخلة' : 'تم التراجع'); MEC.log(on ? 'lecture_entered' : 'lecture_undo', 'cohort_week', w.id, { label: state.cohort.name + ' — محاضرة ' + w.week_no }); draw(); } catch (e) {}
      };
      grid.appendChild(card);
    });
    box.appendChild(grid);
  }
  function weekForm(w) {
    ui.openForm({
      title: 'الأسبوع ' + w.week_no, values: w,
      fields: [
        { name: 'kind', label: 'النوع', type: 'select', options: KIND_OPTS },
        { name: 'topic', label: 'الموضوع', full: true },
        { name: 'scheduled_date', label: 'التاريخ', type: 'date' },
        { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
      ],
      onSubmit: async (v, close) => { await MEC.try(db.from('cohort_weeks').update(v).eq('id', w.id), 'تم الحفظ'); close(); draw(); },
    });
  }

  // الحضور (شبكة طلاب × أسابيع)
  async function tabAttendance(box) {
    const wc = state.cohort.weeks_count || 8;
    const { data } = await db.from('cohort_students').select('*').eq('cohort_id', state.cohort.id).order('name');
    const students = data || [];
    box.innerHTML = '';
    if (!students.length) { box.appendChild(ui.emptyState({ icon: 'user', title: 'أضف الطلاب أولاً من تبويب «الطلاب»' })); return; }
    const wrap = document.createElement('div'); wrap.className = 'table-wrap matrix-wrap';
    let head = '<th>الطالب</th>';
    for (let i = 1; i <= wc; i++) head += `<th style="text-align:center">أ${i}</th>`;
    head += '<th style="text-align:center">الحضور</th>';
    let bodyH = '';
    students.forEach((s) => {
      const att = s.attendance || {};
      let cells = `<td><b>${esc(s.name)}</b></td>`;
      let present = 0;
      for (let i = 1; i <= wc; i++) {
        const on = att[i] === true || att[String(i)] === true; if (on) present++;
        cells += `<td style="text-align:center"><input type="checkbox" data-s="${s.id}" data-w="${i}" ${on ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--brand);cursor:pointer"></td>`;
      }
      cells += `<td style="text-align:center"><b>${present}/${wc}</b></td>`;
      bodyH += `<tr>${cells}</tr>`;
    });
    wrap.innerHTML = `<table class="tbl tbl-matrix"><thead><tr>${head}</tr></thead><tbody>${bodyH}</tbody></table>`;
    box.appendChild(wrap);
    wrap.querySelectorAll('input[type=checkbox]').forEach((cb) => {
      cb.onchange = async () => {
        const sid = +cb.dataset.s, wk = cb.dataset.w;
        const s = students.find((x) => x.id === sid); const att = Object.assign({}, s.attendance || {}); att[wk] = cb.checked; s.attendance = att;
        try { await db.from('cohort_students').update({ attendance: att }).eq('id', sid); } catch (e) { MEC.ui.toast(MEC.humanError(e), 'error'); cb.checked = !cb.checked; }
      };
    });
    const hint = document.createElement('div'); hint.className = 'muted'; hint.style.cssText = 'margin-top:10px;font-size:12px;font-weight:700'; hint.textContent = 'فعّل المربّع لتسجيل حضور الطالب في الأسبوع — يُحفظ تلقائياً.';
    box.appendChild(hint);
  }

  MEC.register('cohorts', { title: 'البرامج الفصلية', render });
})();
