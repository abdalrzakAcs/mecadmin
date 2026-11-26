/* التقارير اليومية */
(function () {
  const ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt;

  const list = MEC.crud({
    table: 'daily_reports', singular: 'تقرير', addLabel: 'كتابة تقرير اليوم',
    search: ['content'], searchPlaceholder: 'بحث في التقارير…',
    order: { col: 'report_date', asc: false },
    afterLoad: () => MEC.loadStaffMap(),
    columns: [
      { key: 'report_date', label: 'التاريخ', render: (r) => fmt.date(r.report_date) },
      { key: 'staff_id', label: 'الموظف', render: (r) => `<b>${esc(MEC.staffName(r.staff_id))}</b>` },
      { key: 'content', label: 'التقرير', render: (r) => `<div style="max-width:520px;white-space:pre-wrap;line-height:1.6">${esc((r.content || '').slice(0, 240))}${(r.content || '').length > 240 ? '…' : ''}</div>` },
    ],
    fields: async () => ([
      { name: 'report_date', label: 'التاريخ', type: 'date', value: new Date().toISOString().slice(0, 10) },
      { name: 'group_id', label: 'المجموعة (اختياري)', type: 'select', options: await MEC.opts.groups(true) },
      { name: 'content', label: 'ماذا أنجزت اليوم؟', type: 'textarea', required: true, full: true },
    ]),
    beforeSave: (v) => { v.staff_id = MEC.auth.user.id; if (!v.report_date) v.report_date = new Date().toISOString().slice(0, 10); return v; },
    formSize: 'lg',
    empty: { icon: 'report', title: 'لا توجد تقارير بعد', sub: 'اكتب تقريرك اليومي ليطّلع عليه المدير' },
  });

  MEC.register('reports', { title: 'التقارير اليومية', render: (h) => list.render(h) });
})();
