/* الموظفون وأدوارهم */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const ROLES = MEC.config.ROLES;

  const list = MEC.crud({
    table: 'staff', singular: 'موظف', noAdd: true, noImport: true,
    search: ['full_name', 'email', 'phone'], searchPlaceholder: 'بحث عن موظف…',
    order: { col: 'created_at', asc: false },
    canWrite: () => MEC.auth.can.isAdmin,
    columns: [
      { key: 'full_name', label: 'الاسم', render: (r) => `<div class="row" style="gap:9px"><span style="width:30px;height:30px;border-radius:50%;background:var(--grad-brand);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px">${esc((r.full_name || '?').trim().charAt(0))}</span><b>${esc(r.full_name || '—')}</b></div>` },
      { key: 'role', label: 'الدور', render: (r) => ui.badge(ROLES[r.role] || r.role, r.role === 'owner' ? 'violet' : 'brand') },
      { key: 'email', label: 'البريد', render: (r) => esc(r.email || '—') },
      { key: 'phone', label: 'الهاتف', render: (r) => esc(r.phone || '—') },
      { key: 'base_salary', label: 'الراتب الأساسي', render: (r) => fmt.money(r.base_salary) },
      { key: 'active', label: 'الحالة', render: (r) => ui.badge(r.active ? 'نشط' : 'موقوف', r.active ? 'green' : 'gray') },
    ],
    fields: () => ([
      { name: 'full_name', label: 'الاسم الكامل', required: true, full: true },
      { name: 'phone', label: 'الهاتف' },
      { name: 'role', label: 'الدور', type: 'select', options: Object.keys(ROLES).map((k) => ({ value: k, label: ROLES[k] })) },
      { name: 'base_salary', label: 'الراتب الأساسي', type: 'number' },
      { name: 'hire_date', label: 'تاريخ التعيين', type: 'date' },
      { name: 'active', label: '', type: 'checkbox', checkboxLabel: 'موظف نشط' },
    ]),
    formSize: 'lg',
    empty: { icon: 'users', title: 'لا يوجد موظفون بعد' },
    delMessage: (r) => `إزالة «${r.full_name}» من الموظفين؟ (لن يُحذف حسابه من Auth)`,
  });

  // إضافة موظف عبر البريد (RPC آمنة)
  function addByEmail() {
    ui.openForm({
      title: 'إضافة موظف', submitLabel: 'إضافة',
      fields: [
        { name: 'email', label: 'بريد الموظف', required: true, full: true, hint: 'نفس البريد الذي أنشأته في Supabase ← Authentication' },
        { name: 'full_name', label: 'الاسم الكامل', required: true, full: true },
        { name: 'role', label: 'الدور', type: 'select', options: Object.keys(ROLES).map((k) => ({ value: k, label: ROLES[k] })) },
        { name: 'phone', label: 'الهاتف' },
        { name: 'base_salary', label: 'الراتب الأساسي', type: 'number' },
      ],
      onSubmit: async (v, close) => {
        const { data, error } = await db.rpc('add_staff_by_email', {
          p_email: v.email, p_full_name: v.full_name, p_role: v.role || 'viewer',
          p_phone: v.phone, p_base: v.base_salary || 0,
        });
        if (error) { ui.toast(MEC.humanError(error), 'error'); throw error; }
        if (!data || !data.ok) {
          ui.toast(data && data.error === 'no_user' ? 'لا يوجد حساب بهذا البريد في Authentication. أنشئه أولاً.' : 'تعذّرت الإضافة (تحقق من صلاحيتك).', 'error');
          throw new Error('add_failed');
        }
        ui.toast('تمت إضافة الموظف', 'success'); MEC.log('create', 'staff', v.email);
        close(); list.refresh();
      },
    });
  }

  function note() {
    const el = document.createElement('div');
    el.className = 'card pad';
    el.style.cssText = 'margin-bottom:16px;border-inline-start:4px solid var(--brand);background:var(--brand-soft);display:flex;align-items:center;gap:14px;flex-wrap:wrap';
    el.innerHTML = `<div style="flex:1;min-width:220px">
        <div style="font-weight:800;margin-bottom:4px">كيف تضيف موظفاً؟</div>
        <div class="muted" style="font-weight:700;line-height:1.8;font-size:13px">
        ١) Supabase ← Authentication ← Add user (بريد + كلمة سر).<br>
        ٢) اضغط «إضافة موظف» هنا واكتب نفس البريد واختر الدور.</div>
      </div>
      <button class="btn btn-primary" data-add>${icon('plus')}إضافة موظف</button>`;
    el.querySelector('[data-add]').onclick = addByEmail;
    return el;
  }

  MEC.register('employees', {
    title: 'الموظفون',
    render: (h) => { h.innerHTML = ''; h.appendChild(note()); const box = document.createElement('div'); h.appendChild(box); list.render(box); },
  });
})();
