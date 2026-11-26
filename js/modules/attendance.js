/* الدوام الأسبوعي: الموظف يحدّد أيامه وأوقاته يوم الجمعة، والمالك يوافق يوماً بيوم */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  let ticker;

  // 0=أحد .. 6=سبت (مثل Date.getDay) — أيام الدوام: السبت→الخميس (الجمعة=5 مستثناة)
  const WD = { 6: 'السبت', 0: 'الأحد', 1: 'الإثنين', 2: 'الثلاثاء', 3: 'الأربعاء', 4: 'الخميس' };
  const WD_ORDER = [6, 0, 1, 2, 3, 4];
  const DAY_ST = { pending: ['بانتظار الموافقة', 'amber'], approved: ['موافَق عليه', 'green'], needs_edit: ['يحتاج تعديل', 'red'] };
  const SCHED_ST = { draft: ['مسودّة', 'gray'], submitted: ['مُرسَل — بانتظار المالك', 'amber'], approved: ['مكتمل الموافقة', 'green'], needs_edit: ['يحتاج تعديل', 'red'] };

  // خيارات الوقت بخطوات نصف ساعة بين 10:00 و20:00
  const TIMES = (() => { const a = []; for (let h = 10; h <= 20; h++) { a.push(z(h) + ':00'); if (h < 20) a.push(z(h) + ':30'); } return a; })();
  function z(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  function hhmm(t) { return t ? String(t).slice(0, 5) : ''; }

  // سبت الأسبوع الحالي (آخر سبت بما فيه اليوم) + سبت الأسبوع القادم
  function currentWeekStart() { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() - 6 + 7) % 7)); return d; }
  function nextWeekStart() { const d = currentWeekStart(); d.setDate(d.getDate() + 7); return d; }
  function weekLabel(d) { const e = new Date(d); e.setDate(e.getDate() + 5); return fmt.date(d) + ' — ' + fmt.date(e); }

  async function render(host) {
    host.innerHTML = '';
    const isOwner = MEC.auth.can.isOwner;
    // تبويبات للجميع: جدولي + سجلّي ؛ والمالك إضافةً: مراجعة + سجل الدوام + سجل الحضور
    const defs = isOwner
      ? [['me', 'جدولي', employeeView], ['mylog', 'سجلّي', myLog], ['review', 'مراجعة الجداول', ownerReview], ['teamlog', 'سجل الدوام', teamScheduleLog], ['clock', 'سجل الحضور', clockLog]]
      : [['me', 'جدولي', employeeView], ['mylog', 'سجلّي', myLog]];
    const tabs = document.createElement('div'); tabs.className = 'tabs';
    const box = document.createElement('div');
    let cur = 'me';
    defs.forEach(([k, l, fn]) => {
      const t = document.createElement('div'); t.className = 'tab' + (cur === k ? ' active' : ''); t.textContent = l;
      t.onclick = () => { cur = k; tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.textContent === l)); fn(box); };
      tabs.appendChild(t);
    });
    host.appendChild(tabs); host.appendChild(box);
    employeeView(box);
  }

  // التاريخ الفعلي ليوم في الجدول (week_start = السبت)
  function dayDate(weekStart, weekday) { const d = new Date(weekStart); d.setDate(d.getDate() + ((weekday - 6 + 7) % 7)); return d; }
  function flattenDays(scheds) {
    const rows = [];
    (scheds || []).forEach((s) => {
      (s.work_schedule_days || []).forEach((d) => {
        rows.push({ staff_id: s.staff_id, date: dayDate(s.week_start, d.weekday), weekday: d.weekday, start: d.start_time, end: d.end_time, status: d.status, review_note: d.review_note });
      });
    });
    rows.sort((a, b) => b.date - a.date);
    return rows;
  }
  const dayCol = { key: 'date', label: 'اليوم', render: (r) => `<b>${WD[r.weekday]}</b> <span class="muted">${fmt.date(r.date)}</span>` };
  const timeCol = { key: 'time', label: 'الوقت', render: (r) => `${hhmm(r.start)} — ${hhmm(r.end)}` };
  const dayStatusCol = { key: 'status', label: 'الحالة', render: (r) => ui.badge((DAY_ST[r.status] || ['—', 'gray'])[0], (DAY_ST[r.status] || ['', 'gray'])[1]) };

  // ═══════════════ سجلّي: أيام دوامي + حضوري (لكل موظف) ═══════════════
  async function myLog(host) {
    host.innerHTML = ''; ui.loading(host);
    if (ticker) clearInterval(ticker);
    const uid = MEC.auth.user.id;
    let days = [], sessions = [];
    try {
      const [a, b] = await Promise.all([
        db.from('work_schedules').select('*, work_schedule_days(*)').eq('staff_id', uid).order('week_start', { ascending: false }).limit(16),
        db.from('work_sessions').select('*').eq('staff_id', uid).order('clock_in', { ascending: false }).limit(100),
      ]);
      if (a.error) throw a.error;
      days = flattenDays(a.data || []); sessions = b.data || [];
    } catch (e) { host.innerHTML = ''; host.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); return; }
    host.innerHTML = '';
    const t1 = document.createElement('div'); t1.className = 'section-title'; t1.style.margin = '4px 0 10px'; t1.textContent = 'سجل أيام دوامي'; host.appendChild(t1);
    if (!days.length) host.appendChild(ui.emptyState({ icon: 'calendar', title: 'لا أيام دوام مسجّلة بعد' }));
    else host.appendChild(ui.table({ columns: [dayCol, timeCol, dayStatusCol], rows: days }));
    const t2 = document.createElement('div'); t2.className = 'section-title'; t2.style.margin = '22px 0 10px'; t2.textContent = 'سجل حضوري الفعلي'; host.appendChild(t2);
    if (!sessions.length) host.appendChild(ui.emptyState({ icon: 'clock', title: 'لا حضور مسجّل بعد' }));
    else host.appendChild(ui.table({
      columns: [
        { key: 'clock_in', label: 'الحضور', render: (r) => fmt.dateTime(r.clock_in) },
        { key: 'clock_out', label: 'الانصراف', render: (r) => r.clock_out ? fmt.dateTime(r.clock_out) : ui.badge('جارٍ الآن', 'amber') },
        { key: 'minutes', label: 'المدة', render: (r) => r.minutes != null ? fmt.mins(r.minutes) : '—' },
      ], rows: sessions,
    }));
  }

  // ═══════════════ سجل الدوام (المالك: أيام دوام كل الموظفين) ═══════════════
  async function teamScheduleLog(host) {
    host.innerHTML = ''; ui.loading(host);
    if (ticker) clearInterval(ticker);
    await MEC.loadStaffMap();
    let days = [];
    try {
      const { data, error } = await db.from('work_schedules').select('*, work_schedule_days(*)').order('week_start', { ascending: false }).limit(80);
      if (error) throw error; days = flattenDays(data || []);
    } catch (e) { host.innerHTML = ''; host.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); return; }
    host.innerHTML = '';
    const hint = document.createElement('div'); hint.className = 'muted'; hint.style.cssText = 'font-weight:700;font-size:12.5px;margin-bottom:10px'; hint.textContent = 'أيام دوام كل الموظفين — مرتّبة من الأحدث.'; host.appendChild(hint);
    if (!days.length) { host.appendChild(ui.emptyState({ icon: 'calendar', title: 'لا أيام دوام مسجّلة بعد' })); return; }
    host.appendChild(ui.table({
      columns: [{ key: 'staff_id', label: 'الموظف', render: (r) => `<b>${esc(MEC.staffName(r.staff_id))}</b>` }, dayCol, timeCol, dayStatusCol],
      rows: days,
    }));
  }

  // ═══════════════ بطاقة بدء/إنهاء الدوام (للجميع) ═══════════════
  async function renderClock(host) {
    const uid = MEC.auth.user.id;
    let open = null;
    try { const { data } = await db.from('work_sessions').select('*').eq('staff_id', uid).is('clock_out', null).order('clock_in', { ascending: false }).limit(1).maybeSingle(); open = data; } catch (e) {}
    const card = document.createElement('div'); card.className = 'card pad';
    card.style.cssText = 'display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:16px';
    card.innerHTML = `<div style="width:52px;height:52px;border-radius:15px;background:${open ? 'var(--success)' : 'var(--grad-brand)'};color:#fff;display:flex;align-items:center;justify-content:center">${icon('clock')}</div>
      <div style="flex:1;min-width:180px"><div style="font-weight:900;font-size:16px">${open ? 'دوامك جارٍ الآن' : 'لم تبدأ الدوام'}</div>
      <div class="muted" style="font-weight:700;font-size:13px" id="clk-t">${open ? ('بدأ ' + fmt.dateTime(open.clock_in)) : 'سجّل بدء وانتهاء دوامك الفعلي'}</div></div>
      <button class="btn ${open ? 'btn-danger' : 'btn-primary'}" id="clk-btn">${icon(open ? 'x' : 'play')}${open ? 'إنهاء الدوام' : 'بدء الدوام'}</button>`;
    host.appendChild(card);
    if (ticker) clearInterval(ticker);
    if (open) { const t = card.querySelector('#clk-t'); const upd = () => { t.textContent = 'منذ ' + fmt.mins((Date.now() - new Date(open.clock_in).getTime()) / 60000); }; upd(); ticker = setInterval(upd, 30000); }
    card.querySelector('#clk-btn').onclick = async () => {
      if (open) { await MEC.try(db.from('work_sessions').update({ clock_out: new Date().toISOString() }).eq('id', open.id), 'تم إنهاء الدوام'); MEC.log('clock_out', 'work', open.id); }
      else { await MEC.try(db.from('work_sessions').insert({ staff_id: uid, clock_in: new Date().toISOString() }), 'بدأ الدوام، بالتوفيق!'); MEC.log('clock_in', 'work'); }
      employeeView(host);
    };
  }

  // ═══════════════ سجل الحضور (المالك: مين اجا وامتى راح) ═══════════════
  async function clockLog(host) {
    host.innerHTML = ''; ui.loading(host);
    if (ticker) clearInterval(ticker);
    await MEC.loadStaffMap();
    let rows = [];
    try { const { data, error } = await db.from('work_sessions').select('*').order('clock_in', { ascending: false }).limit(300); if (error) throw error; rows = data || []; }
    catch (e) { host.innerHTML = ''; host.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); return; }
    host.innerHTML = '';
    // زر إضافة دوام يدوي (أيام داوموها الموظفون بدون ما يسجّلوا)
    host.appendChild(ui.toolbar({ actions: [{ label: 'إضافة دوام يدوي', icon: 'plus', on: () => addManualSession(host) }] }));
    if (!rows.length) { host.appendChild(ui.emptyState({ icon: 'clock', title: 'لا يوجد سجل حضور بعد', sub: 'أضف دواماً يدوياً للموظفين الذين داوموا بدون تسجيل' })); return; }
    host.appendChild(ui.table({
      columns: [
        { key: 'staff_id', label: 'الموظف', render: (r) => `<b>${esc(MEC.staffName(r.staff_id))}</b>` },
        { key: 'clock_in', label: 'الحضور', render: (r) => fmt.dateTime(r.clock_in) },
        { key: 'clock_out', label: 'الانصراف', render: (r) => r.clock_out ? fmt.dateTime(r.clock_out) : ui.badge('جارٍ الآن', 'amber') },
        { key: 'minutes', label: 'المدة', render: (r) => r.minutes != null ? fmt.mins(r.minutes) : '—' },
      ],
      rows,
      actions: [{ icon: 'trash', cls: 'del', title: 'حذف', on: async (r) => { const ok = await ui.confirm({ danger: true, title: 'حذف سجل دوام', message: `حذف دوام «${MEC.staffName(r.staff_id)}» (${fmt.dateTime(r.clock_in)})؟` }); if (!ok) return; await MEC.try(db.from('work_sessions').delete().eq('id', r.id), 'تم الحذف'); clockLog(host); } }],
    }));
  }

  // إضافة دوام يدوي لأي موظف (المالك)
  async function addManualSession(host) {
    const staffOpts = await MEC.opts.staff();
    ui.openForm({
      title: 'إضافة دوام يدوي', submitLabel: 'إضافة',
      fields: [
        { name: 'staff_id', label: 'الموظف', type: 'select', required: true, options: staffOpts, placeholder: 'اختر الموظف' },
        { name: 'work_date', label: 'اليوم', type: 'date', required: true, value: ymd(new Date()) },
        { name: 'from_time', label: 'من', type: 'time', required: true, value: '12:00' },
        { name: 'to_time', label: 'إلى', type: 'time', required: true, value: '16:00' },
      ],
      onSubmit: async (v, close) => {
        const ci = new Date(v.work_date + 'T' + v.from_time);
        const co = new Date(v.work_date + 'T' + v.to_time);
        if (isNaN(ci.getTime()) || isNaN(co.getTime()) || !(co > ci)) { ui.toast('تأكد أن وقت الانصراف بعد الحضور', 'error'); throw new Error('bad_time'); }
        await MEC.try(db.from('work_sessions').insert({ staff_id: v.staff_id, clock_in: ci.toISOString(), clock_out: co.toISOString() }), 'تمت إضافة الدوام');
        MEC.log('clock_add', 'work', null, { label: MEC.staffName(v.staff_id), note: fmt.date(ci) + ' · ' + v.from_time + '–' + v.to_time });
        close(); clockLog(host);
      },
    });
  }

  // ═══════════════ واجهة الموظف ═══════════════
  async function employeeView(host) {
    host.innerHTML = ''; ui.loading(host);
    const uid = MEC.auth.user.id;
    const target = nextWeekStart();          // الأسبوع القادم (هو ما يُخطَّط له)
    const isFriday = new Date().getDay() === 5;

    let sched = null;
    try {
      const a = await db.from('work_schedules').select('*, work_schedule_days(*)').eq('staff_id', uid).eq('week_start', ymd(target)).maybeSingle();
      if (a.error) throw a.error;
      sched = a.data;
    } catch (e) { host.innerHTML = ''; host.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) + ' — هل شغّلت update4.sql؟' })); return; }

    host.innerHTML = '';

    // بطاقة بدء/إنهاء الدوام (للجميع)
    await renderClock(host);

    // عنوان الجدول الأسبوعي
    const wTitle = document.createElement('div'); wTitle.className = 'section-title'; wTitle.style.cssText = 'margin:6px 0 10px'; wTitle.textContent = 'جدول الدوام الأسبوعي'; host.appendChild(wTitle);

    // بطاقة الحالة
    const status = sched ? sched.status : 'draft';
    const head = document.createElement('div'); head.className = 'card pad';
    head.style.cssText = 'display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:16px;background:var(--brand-soft);border-color:transparent';
    head.innerHTML = `
      <div style="width:52px;height:52px;border-radius:15px;background:var(--grad-brand);color:#fff;display:flex;align-items:center;justify-content:center">${icon('calendar')}</div>
      <div style="flex:1;min-width:200px">
        <div style="font-weight:900;font-size:16px">جدول الأسبوع القادم</div>
        <div class="muted" style="font-weight:700;font-size:13px">${weekLabel(target)}</div>
      </div>
      ${ui.badge(SCHED_ST[status][0], SCHED_ST[status][1])}`;
    host.appendChild(head);

    const editable = isFriday || status === 'draft' || status === 'needs_edit';
    if (!editable) {
      const note = document.createElement('div'); note.className = 'card pad';
      note.style.cssText = 'border-inline-start:4px solid var(--info);background:var(--brand-soft);margin-bottom:16px';
      note.innerHTML = `<div style="font-weight:800">يُفتح تحديد الدوام يوم الجمعة فقط</div>
        <div class="muted" style="font-weight:700;font-size:13px;margin-top:4px">تقدر تشوف جدولك تحت، وإذا طلب منك المالك تعديل يوم رح تقدر تعدّله.</div>`;
      host.appendChild(note);
    }

    // شبكة الأيام
    const days = {};
    (sched && sched.work_schedule_days || []).forEach((d) => { days[d.weekday] = d; });

    const grid = document.createElement('div'); grid.className = 'card';
    grid.style.marginBottom = '16px';
    WD_ORDER.forEach((wd) => {
      const d = days[wd];
      const locked = d && d.status === 'approved';            // المعتمد لا يُعدَّل
      const checked = !!d;
      const row = document.createElement('div'); row.className = 'list-row'; row.style.flexWrap = 'wrap';
      row.innerHTML = `
        <label class="row" style="gap:8px;min-width:120px;cursor:${editable && !locked ? 'pointer' : 'default'};font-weight:800">
          <input type="checkbox" data-wd="${wd}" ${checked ? 'checked' : ''} ${editable && !locked ? '' : 'disabled'} style="width:18px;height:18px;accent-color:var(--brand)">
          ${WD[wd]}
        </label>
        <div class="row" data-times="${wd}" style="gap:6px;${checked ? '' : 'opacity:.4;pointer-events:none'}">
          <span class="muted" style="font-weight:700;font-size:12px">من</span>
          ${timeSelect('s', wd, d ? hhmm(d.start_time) : '10:00', editable && !locked)}
          <span class="muted" style="font-weight:700;font-size:12px">إلى</span>
          ${timeSelect('e', wd, d ? hhmm(d.end_time) : '14:00', editable && !locked)}
        </div>
        <span class="spacer"></span>
        ${d ? ui.badge(DAY_ST[d.status][0], DAY_ST[d.status][1]) : ''}`;
      grid.appendChild(row);
      if (d && d.status === 'needs_edit' && d.review_note) {
        const rn = document.createElement('div');
        rn.style.cssText = 'padding:0 14px 12px;color:var(--danger);font-weight:700;font-size:12.5px';
        rn.textContent = 'ملاحظة المالك: ' + d.review_note;
        grid.appendChild(rn);
      }
      const cb = row.querySelector('[data-wd]');
      const timesBox = row.querySelector('[data-times]');
      cb.onchange = () => { timesBox.style.opacity = cb.checked ? '' : '.4'; timesBox.style.pointerEvents = cb.checked ? '' : 'none'; };
    });
    host.appendChild(grid);

    if (editable) {
      const submit = document.createElement('button'); submit.className = 'btn btn-primary'; submit.style.width = '100%';
      submit.innerHTML = icon('check') + 'تم — إرسال الجدول للمالك';
      submit.onclick = async () => {
        const payload = [];
        grid.querySelectorAll('[data-wd]').forEach((cb) => {
          if (!cb.checked) return;
          const wd = +cb.dataset.wd;
          const s = grid.querySelector(`[data-t="s"][data-d="${wd}"]`).value;
          const e = grid.querySelector(`[data-t="e"][data-d="${wd}"]`).value;
          if (e <= s) return;
          payload.push({ weekday: wd, start: s, end: e });
        });
        if (!payload.length) { ui.toast('اختر يوماً واحداً على الأقل بوقت صحيح', 'error'); return; }
        submit.disabled = true; submit.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px;border-top-color:#fff"></span> جارٍ الإرسال';
        try {
          const { data, error } = await db.rpc('submit_schedule', { p_week_start: ymd(target), p_days: payload });
          if (error) throw error;
          if (!data || !data.ok) throw new Error('تعذّر الإرسال');
          ui.toast('تم إرسال جدولك — بانتظار موافقة المالك', 'success');
          MEC.log('schedule_submit', 'work_schedule', data.id);
          if (MEC.notif) MEC.notif.notifyOwners('جدول دوام جديد بانتظار مراجعتك', (MEC.auth.staff && MEC.auth.staff.full_name || 'موظف') + ' أرسل جدول دوام أسبوع ' + weekLabel(target) + ' للموافقة.', 'schedule');
          employeeView(host);
        } catch (e) { submit.disabled = false; submit.innerHTML = icon('check') + 'تم — إرسال الجدول للمالك'; ui.toast(MEC.humanError(e), 'error'); }
      };
      host.appendChild(submit);
    }

    const hint = document.createElement('div'); hint.className = 'muted'; hint.style.cssText = 'font-weight:700;font-size:12.5px;margin-top:14px';
    hint.textContent = 'لرؤية جدول هذا الأسبوع وسجل دوامك السابق، افتح تبويب «سجلّي».';
    host.appendChild(hint);
  }

  function timeSelect(kind, wd, val, enabled) {
    const opts = TIMES.map((t) => `<option value="${t}" ${t === val ? 'selected' : ''}>${t}</option>`).join('');
    return `<select class="select" data-t="${kind}" data-d="${wd}" ${enabled ? '' : 'disabled'} style="width:auto;height:38px;padding-inline:10px 30px">${opts}</select>`;
  }

  function readonlyWeek(sched) {
    const days = {}; (sched.work_schedule_days || []).forEach((d) => { days[d.weekday] = d; });
    const card = document.createElement('div'); card.className = 'card';
    WD_ORDER.filter((wd) => days[wd]).forEach((wd) => {
      const d = days[wd];
      const row = document.createElement('div'); row.className = 'list-row';
      row.innerHTML = `<b style="min-width:90px">${WD[wd]}</b>
        <span class="muted" style="font-weight:700">${hhmm(d.start_time)} — ${hhmm(d.end_time)}</span>
        <span class="spacer"></span>${ui.badge(DAY_ST[d.status][0], DAY_ST[d.status][1])}`;
      card.appendChild(row);
    });
    return card;
  }

  // ═══════════════ مراجعة المالك ═══════════════
  let reviewWeek = nextWeekStart();
  async function ownerReview(host) {
    host.innerHTML = ''; ui.loading(host);
    if (ticker) clearInterval(ticker);
    await MEC.loadStaffMap();

    let scheds, staff;
    try {
      const [a, b] = await Promise.all([
        db.from('work_schedules').select('*, work_schedule_days(*)').eq('week_start', ymd(reviewWeek)),
        db.from('staff').select('id,full_name,active').eq('active', true),
      ]);
      if (a.error) throw a.error;
      scheds = a.data || []; staff = (b.data || []);
    } catch (e) { host.innerHTML = ''; host.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); return; }

    host.innerHTML = '';
    // شريط اختيار الأسبوع
    const bar = document.createElement('div'); bar.style.cssText = 'display:flex;align-items:center;gap:10px;margin-bottom:16px;flex-wrap:wrap';
    bar.innerHTML = `<button class="btn btn-ghost btn-sm" id="prev">${icon('arrowR')}الأسبوع السابق</button>
      <b style="font-size:14px">${weekLabel(reviewWeek)}</b>
      <button class="btn btn-ghost btn-sm" id="next">التالي${icon('arrowL')}</button>
      <span class="spacer"></span>
      <button class="btn btn-ghost btn-sm" id="this">الأسبوع القادم</button>`;
    host.appendChild(bar);
    bar.querySelector('#prev').onclick = () => { reviewWeek.setDate(reviewWeek.getDate() - 7); reviewWeek = new Date(reviewWeek); ownerReview(host); };
    bar.querySelector('#next').onclick = () => { reviewWeek.setDate(reviewWeek.getDate() + 7); reviewWeek = new Date(reviewWeek); ownerReview(host); };
    bar.querySelector('#this').onclick = () => { reviewWeek = nextWeekStart(); ownerReview(host); };

    const byStaff = {}; scheds.forEach((s) => { byStaff[s.staff_id] = s; });

    staff.sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '', 'ar'));
    staff.forEach((emp) => {
      const sched = byStaff[emp.id];
      const card = document.createElement('div'); card.className = 'card'; card.style.marginBottom = '14px';
      const st = sched ? sched.status : 'draft';
      const head = document.createElement('div'); head.style.cssText = 'display:flex;align-items:center;gap:10px;padding:14px;border-bottom:1px solid var(--border-2);flex-wrap:wrap';
      head.innerHTML = `<span style="width:32px;height:32px;border-radius:50%;background:var(--grad-brand);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px">${esc((emp.full_name || '?').trim().charAt(0))}</span>
        <b>${esc(emp.full_name || 'موظف')}</b><span class="spacer"></span>${sched ? ui.badge(SCHED_ST[st][0], SCHED_ST[st][1]) : ui.badge('لم يُرسل بعد', 'gray')}`;
      card.appendChild(head);

      if (sched && (sched.work_schedule_days || []).length) {
        (sched.work_schedule_days || []).slice().sort((a, b) => WD_ORDER.indexOf(a.weekday) - WD_ORDER.indexOf(b.weekday)).forEach((d) => {
          card.appendChild(dayReviewRow(d, host, sched.staff_id));
        });
      } else if (sched) {
        const e = document.createElement('div'); e.className = 'muted'; e.style.cssText = 'padding:14px;font-weight:700;font-size:13px'; e.textContent = 'أرسل الجدول بدون أيام.'; card.appendChild(e);
      }
      host.appendChild(card);
    });

    if (!staff.length) host.appendChild(ui.emptyState({ icon: 'users', title: 'لا يوجد موظفون' }));
  }

  function dayReviewRow(d, host, staffId) {
    const row = document.createElement('div'); row.className = 'list-row'; row.style.flexWrap = 'wrap';
    row.innerHTML = `<b style="min-width:80px">${WD[d.weekday] || d.weekday}</b>
      <span class="muted" style="font-weight:700">${hhmm(d.start_time)} — ${hhmm(d.end_time)}</span>
      <span class="spacer"></span>
      <span style="display:flex;gap:6px;align-items:center">${ui.badge(DAY_ST[d.status][0], DAY_ST[d.status][1])}</span>`;
    const acts = document.createElement('div'); acts.className = 'row'; acts.style.cssText = 'gap:6px;width:100%;margin-top:4px;justify-content:flex-end';
    if (d.status !== 'approved') {
      const ok = document.createElement('button'); ok.className = 'btn btn-sm'; ok.style.cssText = 'background:var(--success);color:#fff'; ok.innerHTML = icon('check') + 'موافقة';
      ok.onclick = () => reviewDay(d.id, 'approved', null, host, staffId, d.weekday);
      acts.appendChild(ok);
    }
    if (d.status !== 'needs_edit') {
      const ed = document.createElement('button'); ed.className = 'btn btn-ghost btn-sm'; ed.innerHTML = icon('edit') + 'اطلب تعديل';
      ed.onclick = () => askEdit(d, host, staffId);
      acts.appendChild(ed);
    }
    if (acts.children.length) row.appendChild(acts);
    return row;
  }

  function askEdit(d, host, staffId) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div class="field"><label>سبب طلب التعديل (يصل للموظف)</label>
      <textarea class="textarea" id="rn" placeholder="مثال: الوقت بكير، خليه يبلّش 12"></textarea></div>`;
    const foot = document.createElement('div'); foot.style.cssText = 'display:flex;gap:10px;width:100%';
    foot.innerHTML = `<button class="btn btn-primary" data-ok>${icon('check')}إرسال الطلب</button><button class="btn btn-ghost" data-c>إلغاء</button>`;
    const { close } = ui.modal({ title: 'اطلب تعديل يوم ' + (WD[d.weekday] || ''), body: wrap, footer: foot });
    foot.querySelector('[data-c]').onclick = close;
    foot.querySelector('[data-ok]').onclick = () => { const note = wrap.querySelector('#rn').value.trim(); close(); reviewDay(d.id, 'needs_edit', note || 'يرجى تعديل هذا اليوم', host, staffId, d.weekday); };
  }

  async function reviewDay(dayId, status, note, host, staffId, weekday) {
    try {
      const { data, error } = await db.rpc('review_schedule_day', { p_day_id: dayId, p_status: status, p_note: note });
      if (error) throw error;
      if (!data || !data.ok) throw new Error('تعذّرت العملية');
      ui.toast(status === 'approved' ? 'تمت الموافقة' : 'تم إرسال طلب التعديل', 'success');
      MEC.log('schedule_review', 'work_schedule', dayId, { status, label: WD[weekday] || '' });
      if (MEC.notif && staffId) {
        const wd = WD[weekday] || '';
        if (status === 'approved') MEC.notif.notify(staffId, 'تمت الموافقة على يوم من جدولك', 'وافق المالك على يوم ' + wd + ' في جدول دوامك.', 'schedule');
        else MEC.notif.notify(staffId, 'طُلب تعديل يوم في جدولك', 'يوم ' + wd + ': ' + (note || 'يرجى تعديل هذا اليوم'), 'schedule');
      }
      ownerReview(host);
    } catch (e) { ui.toast(MEC.humanError(e), 'error'); }
  }

  MEC.register('attendance', { title: 'الدوام', render });
})();
