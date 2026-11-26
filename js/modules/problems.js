/* المشاكل والتذاكر */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt;
  const SEV = { low: ['منخفضة', 'gray'], medium: ['متوسطة', 'blue'], high: ['عالية', 'amber'], urgent: ['عاجلة', 'red'] };
  const ST = { open: ['جديدة', 'red'], in_progress: ['قيد المعالجة', 'amber'], resolved: ['تم حلها', 'green'], closed: ['مغلقة', 'gray'] };

  const list = MEC.crud({
    table: 'problems', singular: 'مشكلة', addLabel: 'تسجيل مشكلة',
    search: ['title', 'description'], searchPlaceholder: 'بحث…',
    order: { col: 'created_at', asc: false },
    afterLoad: () => MEC.loadStaffMap(),
    canModify: () => MEC.auth.can.isOwner,   // التعديل/الحذف للمالك فقط (الكل يبلّغ)
    columns: [
      { key: 'title', label: 'المشكلة', render: (r) => `<b>${esc(r.title)}</b>${r.description ? `<div class="muted" style="font-size:12px">${esc((r.description || '').slice(0, 60))}</div>` : ''}` },
      { key: 'severity', label: 'الأهمية', render: (r) => ui.badge((SEV[r.severity] || ['—', 'gray'])[0], (SEV[r.severity] || ['', 'gray'])[1]) },
      { key: 'status', label: 'الحالة', render: (r) => ui.badge((ST[r.status] || ['—', 'gray'])[0], (ST[r.status] || ['', 'gray'])[1]) },
      { key: 'created_at', label: 'التاريخ', render: (r) => fmt.ago(r.created_at) },
    ],
    rowActions: [{ icon: 'check', title: 'تعليم كمحلولة', gate: () => MEC.auth.can.isOwner, on: async (r) => { if (r.status === 'resolved') return; await MEC.try(db.from('problems').update({ status: 'resolved', resolved_at: new Date().toISOString() }).eq('id', r.id), 'تم حل المشكلة'); MEC.log('update', 'problem', r.id, { label: r.title }); if (MEC.notif && r.reported_by) MEC.notif.notify(r.reported_by, 'تم حل مشكلتك', 'تم حل: «' + (r.title || '') + '».', 'problem'); list.refresh(); } }],
    fields: async () => ([
      { name: 'title', label: 'عنوان المشكلة', required: true, full: true },
      { name: 'description', label: 'التفاصيل', type: 'textarea', full: true },
      { name: 'severity', label: 'الأهمية', type: 'select', options: Object.keys(SEV).map((k) => ({ value: k, label: SEV[k][0] })) },
      { name: 'status', label: 'الحالة', type: 'select', options: Object.keys(ST).map((k) => ({ value: k, label: ST[k][0] })) },
      { name: 'group_id', label: 'المجموعة (اختياري)', type: 'select', options: await MEC.opts.groups(true) },
    ]),
    beforeSave: (v, row) => { if (!row) v.reported_by = MEC.auth.user.id; return v; },
    afterSave: (v, row) => {
      if (row || !MEC.notif) return;   // فقط عند تسجيل مشكلة جديدة
      const sev = (SEV[v.severity] || ['', ''])[0];
      MEC.notif.notifyRoles(['owner', 'admin', 'manager'], 'مشكلة جديدة مُسجّلة', (MEC.auth.staff && MEC.auth.staff.full_name || 'موظف') + ' سجّل مشكلة' + (sev ? ' (' + sev + ')' : '') + ': «' + (v.title || '') + '».', 'problem');
    },
    formSize: 'lg',
    empty: { icon: 'alert', title: 'لا توجد مشاكل — رائع!', sub: 'سجّل أي مشكلة تطرأ في المجموعات' },
  });

  MEC.register('problems', { title: 'المشاكل والتذاكر', render: (h) => list.render(h) });
})();
