/* المجموعات + إدارة أعضائها */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const STATUS = { active: ['نشطة', 'green'], paused: ['متوقفة', 'amber'], archived: ['مؤرشفة', 'gray'] };
  const PLATFORMS = ['telegram', 'whatsapp', 'discord', 'facebook', 'other'];

  const list = MEC.crud({
    table: 'groups', singular: 'مجموعة', addLabel: 'إضافة مجموعة',
    searchPlaceholder: 'بحث عن مجموعة…', search: ['name', 'subject_name', 'university_name'],
    order: { col: 'created_at', asc: false },
    canWrite: () => MEC.auth.can.has('groups'),
    importColumns: ['name', 'platform', 'link', 'university_name', 'faculty_name', 'year_name', 'subject_name', 'price', 'capacity', 'manager_id', 'status', 'description'],
    importOwnerCol: 'manager_id',
    afterSave: (v, row) => {
      if (!MEC.notif) return;
      const now = [v.manager_id, ...(Array.isArray(v.manager_ids) ? v.manager_ids : [])].filter(Boolean);
      const before = row ? [row.manager_id, ...(Array.isArray(row.manager_ids) ? row.manager_ids : [])].filter(Boolean) : [];
      const fresh = now.filter((id) => !before.includes(id));
      if (fresh.length) MEC.notif.notifyMany(fresh, 'تم إسنادك لمجموعة', 'تم تعيينك مسؤولاً عن المجموعة «' + (v.name || '') + '».', 'assign');
    },
    columns: [
      { key: 'name', label: 'المجموعة', render: (r) => `<b>${esc(r.name)}</b><div class="muted" style="font-size:12px">${esc([r.university_name, r.subject_name].filter(Boolean).join(' · ') || '—')}</div>` },
      { key: 'platform', label: 'المنصة', render: (r) => ui.badge(r.platform || '—', 'blue') },
      { key: 'members', label: 'الطلاب', align: 'center', render: (r) => `<b>${r._members != null ? r._members : 0}</b>${r.capacity ? '<span class="muted">/' + r.capacity + '</span>' : ''}` },
      { key: 'price', label: 'السعر', render: (r) => fmt.money(r.price) },
      { key: 'manager_id', label: 'المسؤول', render: (r) => esc(MEC.staffName(r.manager_id)) + (Array.isArray(r.manager_ids) && r.manager_ids.length ? ` <span class="muted">+${r.manager_ids.length}</span>` : '') },
      { key: 'status', label: 'الحالة', render: (r) => ui.badge((STATUS[r.status] || ['—', 'gray'])[0], (STATUS[r.status] || ['', 'gray'])[1]) },
    ],
    rowActions: [{ icon: 'users', title: 'الأعضاء', on: (r) => members(r) }],
    afterLoad: async (rows) => {
      await MEC.loadStaffMap();
      // عدّ الأعضاء لكل مجموعة
      try {
        const { data } = await db.from('group_members').select('group_id').eq('status', 'active');
        const cnt = {}; (data || []).forEach((m) => cnt[m.group_id] = (cnt[m.group_id] || 0) + 1);
        rows.forEach((r) => r._members = cnt[r.id] || 0);
      } catch (e) {}
    },
    fields: async () => ([
      { name: 'name', label: 'اسم المجموعة', required: true, full: true },
      { name: 'platform', label: 'المنصة', type: 'select', options: PLATFORMS },
      { name: 'link', label: 'رابط المجموعة' },
      { name: 'university_name', label: 'الجامعة' },
      { name: 'faculty_name', label: 'الكلية' },
      { name: 'year_name', label: 'السنة' },
      { name: 'subject_name', label: 'المادة' },
      { name: 'price', label: 'سعر الاشتراك', type: 'number' },
      { name: 'capacity', label: 'السعة القصوى', type: 'number' },
      { name: 'manager_id', label: 'المسؤول الأساسي', type: 'select', options: await MEC.opts.assignTo(true), value: MEC.auth.can.isAdmin ? undefined : MEC.auth.user.id },
      { name: 'manager_ids', label: 'مسؤولون إضافيون (اختياري)', type: 'multiselect', options: await MEC.opts.assignTo(false), full: true },
      { name: 'status', label: 'الحالة', type: 'select', options: Object.keys(STATUS).map((k) => ({ value: k, label: STATUS[k][0] })) },
      { name: 'description', label: 'وصف', type: 'textarea', full: true },
    ]),
    formSize: 'lg',
    empty: { icon: 'users', title: 'لا توجد مجموعات بعد', sub: 'أنشئ أول مجموعة دراسية لمادة' },
    delMessage: (r) => `حذف المجموعة «${r.name}» وكل أعضائها؟`,
  });

  // ── إدارة أعضاء مجموعة ──
  function members(group) {
    const body = document.createElement('div');
    const { close } = ui.modal({ title: 'أعضاء: ' + group.name, body, size: 'lg' });
    const sub = MEC.crud({
      table: 'group_members', singular: 'عضو', addLabel: 'إضافة طالب',
      search: ['name', 'phone'], searchPlaceholder: 'بحث…',
      order: { col: 'joined_at', asc: false },
      filter: (q) => q.eq('group_id', group.id),
      importParent: { col: 'group_id', val: group.id }, importParentLabel: group.name,
      canWrite: () => MEC.auth.can.isAdmin || group.manager_id === MEC.auth.user.id || (Array.isArray(group.manager_ids) && group.manager_ids.includes(MEC.auth.user.id)),
      columns: [
        { key: 'name', label: 'الاسم', render: (r) => `<b>${esc(r.name)}</b>` },
        { key: 'phone', label: 'الهاتف', render: (r) => esc(r.phone || '—') },
        { key: 'paid_amount', label: 'المدفوع', render: (r) => fmt.money(r.paid_amount) },
        { key: 'status', label: 'الحالة', render: (r) => ui.badge({ active: 'نشط', expired: 'منتهي', removed: 'مُزال' }[r.status] || r.status, { active: 'green', expired: 'amber', removed: 'gray' }[r.status] || 'gray') },
        { key: 'joined_at', label: 'انضمّ', render: (r) => fmt.date(r.joined_at) },
      ],
      fields: () => ([
        { name: 'name', label: 'اسم الطالب', required: true, full: true },
        { name: 'phone', label: 'رقم الهاتف' },
        { name: 'paid_amount', label: 'المبلغ المدفوع', type: 'number' },
        { name: 'status', label: 'الحالة', type: 'select', options: [{ value: 'active', label: 'نشط' }, { value: 'expired', label: 'منتهي' }, { value: 'removed', label: 'مُزال' }] },
        { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true },
      ]),
      beforeSave: (v) => { v.group_id = group.id; return v; },
      empty: { icon: 'user', title: 'لا يوجد أعضاء — أضف أول طالب' },
    });
    sub.render(body);
  }

  MEC.register('groups', { title: 'المجموعات', render: (h) => list.render(h) });
})();
