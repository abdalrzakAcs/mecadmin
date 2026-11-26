/* العملاء والطلاب (CRM) */
(function () {
  const ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt;
  const ST = { lead: ['مهتم', 'amber'], active: ['عميل', 'green'], expired: ['منتهي', 'gray'], churned: ['مفقود', 'red'] };

  const list = MEC.crud({
    table: 'customers', singular: 'عميل', addLabel: 'إضافة عميل',
    search: ['name', 'phone', 'university_name'], searchPlaceholder: 'بحث بالاسم أو الهاتف…',
    order: { col: 'created_at', asc: false },
    canWrite: () => MEC.auth.can.isManager || MEC.auth.can.role(['marketer', 'support']),
    importColumns: ['name', 'phone', 'email', 'university_name', 'faculty_name', 'year_name', 'source', 'status', 'assigned_to', 'notes'],
    importOwnerCol: 'assigned_to',
    afterSave: (v, row) => {
      if (!MEC.notif || !v.assigned_to) return;
      if (row && row.assigned_to === v.assigned_to) return;   // لم يتغيّر
      MEC.notif.notify(v.assigned_to, 'تم إسناد عميل إليك', 'تم تعيينك مسؤولاً عن العميل «' + (v.name || '') + '».', 'assign');
    },
    afterLoad: () => MEC.loadStaffMap(),
    columns: [
      { key: 'name', label: 'الاسم', render: (r) => `<b>${esc(r.name)}</b>` },
      { key: 'phone', label: 'الهاتف', render: (r) => esc(r.phone || '—') },
      { key: 'university_name', label: 'الجامعة', render: (r) => esc([r.university_name, r.year_name].filter(Boolean).join(' · ') || '—') },
      { key: 'source', label: 'المصدر', render: (r) => r.source ? ui.badge(r.source, 'blue') : '—' },
      { key: 'status', label: 'الحالة', render: (r) => ui.badge((ST[r.status] || ['—', 'gray'])[0], (ST[r.status] || ['', 'gray'])[1]) },
      { key: 'assigned_to', label: 'المسؤول', render: (r) => esc(MEC.staffName(r.assigned_to)) },
    ],
    fields: async () => ([
      { name: 'name', label: 'الاسم', required: true, full: true },
      { name: 'phone', label: 'الهاتف' },
      { name: 'email', label: 'البريد' },
      { name: 'university_name', label: 'الجامعة' },
      { name: 'faculty_name', label: 'الكلية' },
      { name: 'year_name', label: 'السنة' },
      { name: 'source', label: 'المصدر', placeholder: 'إعلان / إحالة / ...' },
      { name: 'status', label: 'الحالة', type: 'select', options: Object.keys(ST).map((k) => ({ value: k, label: ST[k][0] })) },
      { name: 'assigned_to', label: 'الموظف المسؤول', type: 'select', options: await MEC.opts.assignTo(true), value: MEC.auth.can.isAdmin ? undefined : MEC.auth.user.id },
      { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
    ]),
    formSize: 'lg',
    empty: { icon: 'user', title: 'لا يوجد عملاء بعد', sub: 'أضف أول عميل/طالب لإدارة علاقتك معه' },
  });

  MEC.register('students', { title: 'العملاء والطلاب', render: (h) => list.render(h) });
})();
