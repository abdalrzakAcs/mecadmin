/* الرواتب — كل الرواتب + حسب الموظف، إيداع يدوي من المالك، إشعارات التعديل */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;

  function monthLabel(d) {
    if (!d) return '—';
    const dt = new Date(d); if (isNaN(dt)) return '—';
    return dt.toLocaleDateString('ar', { year: 'numeric', month: 'long' });
  }
  function thisMonthISO() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'; }

  let rows = [], staffList = [], view = 'all';

  async function render(host) {
    if (!MEC.auth.can.canFinance) return personalView(host);   // الموظف يرى راتبه فقط
    host.innerHTML = '';
    const canWrite = MEC.auth.can.canFinance;
    const tabs = document.createElement('div'); tabs.className = 'tabs';
    [['all', 'كل الرواتب'], ['byemp', 'حسب الموظف']].forEach(([k, l]) => {
      const t = document.createElement('div'); t.className = 'tab' + (view === k ? ' active' : ''); t.textContent = l;
      t.onclick = () => { view = k; tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.textContent === l)); paint(document.getElementById('sal-box')); };
      tabs.appendChild(t);
    });
    host.appendChild(tabs);
    const tb = ui.toolbar({ actions: canWrite ? [{ label: 'إضافة راتب', icon: 'plus', on: () => form() }] : [] });
    host.appendChild(tb);
    const box = document.createElement('div'); box.id = 'sal-box'; host.appendChild(box);
    await load(box);
  }

  async function load(box) {
    ui.loading(box);
    try {
      await MEC.loadStaffMap();
      const [s, st] = await Promise.all([
        db.from('salaries').select('*').order('period_month', { ascending: false }),
        db.from('staff').select('id,full_name,role,base_salary,active').eq('active', true).order('full_name'),
      ]);
      if (s.error) throw s.error;
      rows = s.data || []; staffList = st.data || [];
    } catch (e) { box.innerHTML = ''; box.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); return; }
    paint(box);
  }

  function summary(box) {
    const paid = rows.filter((r) => r.status === 'paid').reduce((a, r) => a + Number(r.total || 0), 0);
    const pending = rows.filter((r) => r.status !== 'paid').reduce((a, r) => a + Number(r.total || 0), 0);
    const sum = document.createElement('div'); sum.style.cssText = 'display:flex;gap:12px;margin-bottom:16px;flex-wrap:wrap';
    sum.innerHTML = `<div class="card" style="padding:12px 16px;display:flex;gap:10px;align-items:center">${ui.badge('مدفوعة', 'green')} <b style="font-size:15px">${fmt.moneyShort(paid)}</b></div>
      <div class="card" style="padding:12px 16px;display:flex;gap:10px;align-items:center">${ui.badge('مستحقّة', 'amber')} <b style="font-size:15px">${fmt.moneyShort(pending)}</b></div>
      <div class="card" style="padding:12px 16px;display:flex;gap:10px;align-items:center">${ui.badge('موظفون نشطون', 'blue')} <b style="font-size:15px">${fmt.num(staffList.length)}</b></div>`;
    box.appendChild(sum);
  }

  function paint(box) {
    box.innerHTML = '';
    summary(box);
    if (view === 'byemp') return paintByEmployee(box);

    if (!rows.length) { box.appendChild(ui.emptyState({ icon: 'wallet', title: 'لا توجد رواتب مسجّلة', sub: 'اضغط «إضافة راتب» لتسجيل راتب موظف لهذا الشهر' })); return; }
    const canWrite = MEC.auth.can.canFinance, isOwner = MEC.auth.can.isOwner;
    const actions = [];
    if (isOwner) actions.push({ icon: 'wallet', title: 'دفع الراتب (إيداع)', on: (r) => pay(r) });
    if (canWrite) actions.push({ icon: 'edit', title: 'تعديل', on: (r) => form(r) });
    if (canWrite) actions.push({ icon: 'trash', cls: 'del', title: 'حذف', on: (r) => del(r) });
    box.appendChild(ui.table({
      columns: [
        { key: 'staff_id', label: 'الموظف', render: (r) => `<b>${esc(MEC.staffName(r.staff_id))}</b>` },
        { key: 'period_month', label: 'الشهر', render: (r) => monthLabel(r.period_month) },
        { key: 'base_amount', label: 'الأساسي', render: (r) => fmt.moneyShort(r.base_amount) },
        { key: 'bonus', label: 'مكافأة', render: (r) => fmt.moneyShort(r.bonus) },
        { key: 'incentive', label: 'حوافز', render: (r) => fmt.moneyShort(r.incentive) },
        { key: 'deductions', label: 'خصم', render: (r) => `<span style="color:var(--danger)">${fmt.moneyShort(r.deductions)}</span>` },
        { key: 'total', label: 'الإجمالي', render: (r) => `<b title="${fmt.money(r.total)}">${fmt.moneyShort(r.total)}</b>` },
        { key: 'status', label: 'الحالة', render: (r) => ui.badge(r.status === 'paid' ? 'مدفوع' : 'مستحقّ', r.status === 'paid' ? 'green' : 'amber') },
        { key: 'paid_at', label: 'تاريخ الدفع', render: (r) => r.paid_at ? fmt.date(r.paid_at) : '—' },
      ],
      rows, actions,
    }));
    if (!isOwner) { const n = document.createElement('div'); n.className = 'muted'; n.style.cssText = 'margin-top:12px;font-weight:700;font-size:12.5px'; n.textContent = 'إيداع الرواتب (الدفع) متاح للمالك فقط.'; box.appendChild(n); }
  }

  // عرض راتب كل موظف بشكل خاص
  function paintByEmployee(box) {
    const byEmp = {};
    rows.forEach((r) => { (byEmp[r.staff_id] = byEmp[r.staff_id] || []).push(r); });
    staffList.forEach((s) => { if (!byEmp[s.id]) byEmp[s.id] = []; });
    const isOwner = MEC.auth.can.isOwner, canWrite = MEC.auth.can.canFinance;
    const ids = Object.keys(byEmp).sort((a, b) => (MEC.staffName(a) || '').localeCompare(MEC.staffName(b) || '', 'ar'));
    if (!ids.length) { box.appendChild(ui.emptyState({ icon: 'users', title: 'لا يوجد موظفون' })); return; }
    ids.forEach((sid) => {
      const list = byEmp[sid].slice().sort((a, b) => new Date(b.period_month) - new Date(a.period_month));
      const paid = list.filter((r) => r.status === 'paid').reduce((a, r) => a + Number(r.total || 0), 0);
      const pend = list.filter((r) => r.status !== 'paid').reduce((a, r) => a + Number(r.total || 0), 0);
      const card = document.createElement('div'); card.className = 'card'; card.style.marginBottom = '12px';
      const head = document.createElement('div'); head.style.cssText = 'display:flex;align-items:center;gap:10px;padding:14px;border-bottom:1px solid var(--border-2);flex-wrap:wrap';
      head.innerHTML = `<span style="width:32px;height:32px;border-radius:50%;background:var(--grad-brand);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px">${esc((MEC.staffName(sid) || '?').trim().charAt(0))}</span>
        <b>${esc(MEC.staffName(sid))}</b><span class="spacer"></span>
        ${ui.badge('مدفوع ' + fmt.moneyShort(paid), 'green')} ${ui.badge('مستحقّ ' + fmt.moneyShort(pend), 'amber')}`;
      card.appendChild(head);
      if (!list.length) { const e = document.createElement('div'); e.className = 'muted'; e.style.cssText = 'padding:12px 14px;font-size:13px;font-weight:700'; e.textContent = 'لا رواتب مسجّلة بعد'; card.appendChild(e); }
      list.forEach((r) => {
        const row = document.createElement('div'); row.className = 'list-row'; row.style.flexWrap = 'wrap';
        row.innerHTML = `<b style="min-width:120px">${monthLabel(r.period_month)}</b>
          <span class="muted" style="font-weight:700" title="${fmt.money(r.total)}">${fmt.moneyShort(r.total)}</span>
          <span class="muted" style="font-size:12px">مكافأة ${fmt.moneyShort(r.bonus)} · حوافز ${fmt.moneyShort(r.incentive)} · خصم ${fmt.moneyShort(r.deductions)}</span>
          <span class="spacer"></span>${ui.badge(r.status === 'paid' ? 'مدفوع' : 'مستحقّ', r.status === 'paid' ? 'green' : 'amber')}`;
        const acts = document.createElement('div'); acts.className = 'row'; acts.style.cssText = 'gap:6px;width:100%;margin-top:4px;justify-content:flex-end';
        if (isOwner && r.status !== 'paid') { const b = document.createElement('button'); b.className = 'btn btn-sm'; b.style.cssText = 'background:var(--success);color:#fff'; b.innerHTML = icon('wallet') + 'دفع'; b.onclick = () => pay(r); acts.appendChild(b); }
        if (canWrite) { const e = document.createElement('button'); e.className = 'btn btn-ghost btn-sm'; e.innerHTML = icon('edit') + 'تعديل'; e.onclick = () => form(r); acts.appendChild(e); }
        if (acts.children.length) row.appendChild(acts);
        card.appendChild(row);
      });
      box.appendChild(card);
    });
  }

  // عرض شخصي: راتب الموظف نفسه فقط (قراءة)
  async function personalView(host) {
    host.innerHTML = '';
    const box = document.createElement('div'); host.appendChild(box); ui.loading(box);
    let mine = [];
    try {
      const { data, error } = await db.from('salaries').select('*').eq('staff_id', MEC.auth.user.id).order('period_month', { ascending: false });
      if (error) throw error; mine = data || [];
    } catch (e) { box.innerHTML = ''; box.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); return; }
    box.innerHTML = '';
    const paid = mine.filter((r) => r.status === 'paid').reduce((a, r) => a + Number(r.total || 0), 0);
    const pend = mine.filter((r) => r.status !== 'paid').reduce((a, r) => a + Number(r.total || 0), 0);
    const sum = document.createElement('div'); sum.style.cssText = 'display:flex;gap:12px;margin-bottom:16px;flex-wrap:wrap';
    sum.innerHTML = `<div class="card" style="padding:12px 16px;display:flex;gap:10px;align-items:center">${ui.badge('إجمالي المقبوض', 'green')} <b style="font-size:15px">${fmt.moneyShort(paid)}</b></div>
      <div class="card" style="padding:12px 16px;display:flex;gap:10px;align-items:center">${ui.badge('مستحقّ لك', 'amber')} <b style="font-size:15px">${fmt.moneyShort(pend)}</b></div>`;
    box.appendChild(sum);
    if (!mine.length) { box.appendChild(ui.emptyState({ icon: 'wallet', title: 'لا يوجد راتب مسجّل بعد' })); return; }
    const grid = document.createElement('div'); grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px';
    mine.forEach((r) => {
      const card = document.createElement('div'); card.className = 'card pad';
      card.innerHTML = `<div class="row" style="margin-bottom:8px"><b>${monthLabel(r.period_month)}</b><span class="spacer"></span>${ui.badge(r.status === 'paid' ? 'مدفوع' : 'مستحقّ', r.status === 'paid' ? 'green' : 'amber')}</div>
        <div style="font-weight:900;font-size:19px">${fmt.moneyShort(r.total)}</div>
        <div class="muted" style="font-size:12px;margin-top:6px;line-height:1.9">أساسي ${fmt.moneyShort(r.base_amount)} · مكافأة ${fmt.moneyShort(r.bonus)} · حوافز ${fmt.moneyShort(r.incentive)} · خصم ${fmt.moneyShort(r.deductions)}</div>
        ${r.paid_at ? `<div class="muted" style="font-size:11.5px;margin-top:4px">دُفع: ${fmt.date(r.paid_at)}</div>` : ''}`;
      grid.appendChild(card);
    });
    box.appendChild(grid);
  }

  function form(row) {
    const staffOpts = staffList.map((s) => ({ value: s.id, label: s.full_name || s.id.slice(0, 6) }));
    ui.openForm({
      title: row ? 'تعديل راتب' : 'إضافة راتب', values: row || { period_month: thisMonthISO() }, size: 'lg',
      fields: [
        { name: 'staff_id', label: 'الموظف', type: 'select', required: true, options: staffOpts, placeholder: 'اختر الموظف' },
        { name: 'period_month', label: 'الشهر', type: 'date', required: true, hint: 'اختر أي يوم في الشهر المقصود' },
        { name: 'base_amount', label: 'الراتب الأساسي', type: 'number' },
        { name: 'bonus', label: 'مكافأة', type: 'number' },
        { name: 'incentive', label: 'حوافز', type: 'number' },
        { name: 'deductions', label: 'خصومات', type: 'number' },
        { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
      ],
      onSubmit: async (v, close) => {
        const p = {
          staff_id: v.staff_id, period_month: v.period_month,
          base_amount: Number(v.base_amount) || 0, bonus: Number(v.bonus) || 0,
          incentive: Number(v.incentive) || 0, deductions: Number(v.deductions) || 0,
          notes: v.notes || null,
        };
        if (row) {
          const changes = [];
          [['base_amount', 'الأساسي'], ['bonus', 'المكافأة'], ['incentive', 'الحوافز'], ['deductions', 'الخصم']].forEach(([k, lbl]) => {
            if (Number(row[k] || 0) !== Number(p[k] || 0)) changes.push(lbl + ': من ' + fmt.money(row[k] || 0) + ' إلى ' + fmt.money(p[k] || 0));
          });
          await MEC.try(db.from('salaries').update(p).eq('id', row.id), 'تم التعديل');
          MEC.log('update', 'salary', row.id, { label: MEC.staffName(p.staff_id), note: monthLabel(p.period_month), changes });
          if (changes.length && MEC.notif) MEC.notif.notify(p.staff_id, 'تعديل على راتبك — ' + monthLabel(p.period_month), changes.join('\n'), 'salary');
        } else {
          await MEC.try(db.from('salaries').insert(p), 'تمت إضافة الراتب');
          MEC.log('create', 'salary', null, { label: MEC.staffName(p.staff_id), note: monthLabel(p.period_month) });
          const parts = [];
          if (Number(p.bonus) > 0) parts.push('مكافأة ' + fmt.money(p.bonus));
          if (Number(p.incentive) > 0) parts.push('حوافز ' + fmt.money(p.incentive));
          if (Number(p.deductions) > 0) parts.push('خصم ' + fmt.money(p.deductions));
          if (parts.length && MEC.notif) MEC.notif.notify(p.staff_id, 'تسجيل راتبك — ' + monthLabel(p.period_month), parts.join('، '), 'salary');
        }
        close(); load(document.getElementById('sal-box'));
      },
    });
  }

  async function pay(r) {
    if (r.status === 'paid') return ui.toast('مدفوع مسبقاً', 'info');
    const ok = await ui.confirm({
      title: 'تأكيد دفع الراتب',
      message: `دفع راتب «${MEC.staffName(r.staff_id)}» (${monthLabel(r.period_month)}) بمبلغ ${fmt.money(r.total)}؟ سيُسجَّل كمصروف في الصندوق.`,
      okLabel: 'دفع وإيداع',
    });
    if (!ok) return;
    try {
      const { data, error } = await db.rpc('pay_salary', { p_id: r.id });
      if (error) throw error;
      if (!data || !data.ok) throw new Error(data && data.error === 'unauthorized' ? 'الإيداع للمالك فقط' : 'تعذّر الدفع');
      ui.toast(data.cashbox === false ? 'تم دفع الراتب (لم يُسجَّل في الصندوق — تحقّق من cash_expenses)' : 'تم دفع الراتب وتسجيله في الصندوق', 'success');
      MEC.log('salary_paid', 'salary', r.id, { label: MEC.staffName(r.staff_id), note: monthLabel(r.period_month) + ' · ' + fmt.money(r.total) });
      if (MEC.notif) MEC.notif.notify(r.staff_id, 'تم إيداع راتبك — ' + monthLabel(r.period_month), 'المبلغ: ' + fmt.money(r.total), 'salary');
      load(document.getElementById('sal-box'));
    } catch (e) { ui.toast(MEC.humanError(e), 'error'); }
  }

  async function del(r) {
    const ok = await ui.confirm({ danger: true, okLabel: 'حذف', title: 'حذف راتب', message: `حذف راتب «${MEC.staffName(r.staff_id)}» (${monthLabel(r.period_month)})؟` });
    if (!ok) return;
    await MEC.try(db.from('salaries').delete().eq('id', r.id), 'تم الحذف');
    MEC.log('delete', 'salary', r.id, { label: MEC.staffName(r.staff_id), note: monthLabel(r.period_month) });
    load(document.getElementById('sal-box'));
  }

  MEC.register('salaries', { title: 'الرواتب', render });
})();
