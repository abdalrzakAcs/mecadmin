/* الرواتب — يقرأ payrolls + employees الحقيقية (عرض) */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;

  function monthLabel(m) {
    if (!m) return '—';
    // الصيغة غالباً '2026-02'
    const s = String(m);
    const mm = s.match(/^(\d{4})-(\d{1,2})/);
    if (mm) { const names = ['كانون الثاني','شباط','آذار','نيسان','أيار','حزيران','تموز','آب','أيلول','تشرين الأول','تشرين الثاني','كانون الأول']; return (names[(+mm[2]) - 1] || mm[2]) + ' ' + mm[1]; }
    return s;
  }

  async function render(host) {
    host.innerHTML = '';
    const box = document.createElement('div'); host.appendChild(box); ui.loading(box);
    let rows;
    try { const r = await db.rpc('payroll_list', { p_limit: 300 }); if (r.error) throw r.error; rows = r.data || []; }
    catch (e) {
      box.innerHTML = '';
      const el = document.createElement('div'); el.className = 'card pad';
      el.style.cssText = 'border-inline-start:4px solid var(--brand);background:var(--brand-soft);max-width:640px';
      el.innerHTML = `<div style="font-weight:800;margin-bottom:6px">شغّل دوال الصندوق أولاً</div>
        <div class="muted" style="font-weight:700;line-height:2;font-size:14px">الصق ملف <b>database/treasury.sql</b> في Supabase ← SQL Editor ثم Run.</div>
        <div class="muted" style="font-size:12px;margin-top:8px">${esc(MEC.humanError(e))}</div>`;
      box.appendChild(el); return;
    }

    box.innerHTML = '';
    const paid = rows.filter((r) => r.status === 'paid').reduce((s, r) => s + Number(r.expected_amount || 0), 0);
    const pending = rows.filter((r) => r.status !== 'paid').reduce((s, r) => s + Number(r.expected_amount || 0), 0);
    const sum = document.createElement('div'); sum.style.cssText = 'display:flex;gap:12px;margin-bottom:16px;flex-wrap:wrap';
    sum.innerHTML = `<div class="card" style="padding:12px 16px">${ui.badge('مدفوعة', 'green')} <b style="font-size:15px">${fmt.money(paid)}</b></div>
      <div class="card" style="padding:12px 16px">${ui.badge('مستحقّة', 'amber')} <b style="font-size:15px">${fmt.money(pending)}</b></div>`;
    box.appendChild(sum);

    if (!rows.length) { box.appendChild(ui.emptyState({ icon: 'wallet', title: 'لا توجد رواتب مسجّلة' })); return; }
    box.appendChild(ui.table({
      columns: [
        { key: 'full_name', label: 'الموظف', render: (r) => `<b>${esc(r.full_name || '—')}</b>${r.role ? `<div class="muted" style="font-size:12px">${esc(r.role)}</div>` : ''}` },
        { key: 'month', label: 'الشهر', render: (r) => monthLabel(r.month) },
        { key: 'expected_amount', label: 'المبلغ', render: (r) => `<b>${fmt.money(r.expected_amount)}</b>` },
        { key: 'hours', label: 'ساعات', render: (r) => r.hours != null ? r.hours : '—' },
        { key: 'status', label: 'الحالة', render: (r) => ui.badge(r.status === 'paid' ? 'مدفوع' : 'مستحقّ', r.status === 'paid' ? 'green' : 'amber') },
        { key: 'paid_at', label: 'تاريخ الدفع', render: (r) => r.paid_at ? fmt.date(r.paid_at) : '—' },
      ],
      rows,
    }));
  }

  MEC.register('payroll', { title: 'الرواتب', render });
})();
