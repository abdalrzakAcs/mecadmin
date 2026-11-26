/* سجل النشاط — من فعل ماذا ومتى */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const ACT = {
    create: ['أضاف', 'green'], update: ['عدّل', 'blue'], delete: ['حذف', 'red'],
    login: ['دخول', 'gray'], logout: ['خروج', 'gray'],
    clock_in: ['بدأ الدوام', 'amber'], clock_out: ['أنهى الدوام', 'amber'], clock_add: ['أضاف دواماً يدوياً', 'blue'],
    schedule_submit: ['أرسل جدول دوامه', 'amber'], schedule_review: ['راجع جدول دوام', 'blue'],
    lecture_entered: ['أدخل محاضرة', 'green'], lecture_undo: ['تراجع عن إدخال محاضرة', 'gray'],
    salary_paid: ['دفع راتباً', 'green'], import: ['استورد أسئلة', 'violet'],
    // قرارات الشراء والإرجاع والسحب والناشرين (بعضها بيكتبه السيرفر نفسه — update23)
    approve: ['وافق', 'green'], reject: ['رفض', 'red'], ban: ['حظر', 'red'], unban: ['رفع الحظر', 'blue'],
  };
  const ENT = {
    university: 'جامعة', faculty: 'كلية', year: 'سنة', subject: 'مادة', pdfs: 'ملف', videos: 'فيديو', quizzes: 'اختبار',
    group: 'مجموعة', groups: 'مجموعة', group_members: 'عضو', customers: 'عميل', sales: 'بيع', expenses: 'مصروف',
    salary: 'راتب', salaries: 'راتب', problem: 'مشكلة', problems: 'مشكلة', post: 'منشور', posts: 'منشور',
    staff: 'موظف', daily_reports: 'تقرير', work: 'دوام', auth: 'حساب',
    work_schedule: 'جدول دوام', cohort_week: 'محاضرة', cohort: 'برنامج فصلي',
    content_code: 'كود', quiz_questions: 'أسئلة', bac_quiz: 'أسئلة',
    purchase: 'شراء', refund: 'إرجاع', payout: 'سحب أرباح', publisher: 'ناشر',
    course: 'دورة', lesson: 'درس', change_request: 'طلب تعديل',
  };
  // للوحة القيادة («آخر النشاطات») — نفس الأسماء
  MEC.activityLabels = {
    act: (a) => (ACT[a] ? ACT[a][0] : null),
    ent: (e) => ENT[e] || null,
  };

  const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ''));

  function detailHtml(r) {
    const d = r.details || {};
    const ent = ENT[r.entity] || r.entity || '';
    const lbl = d.label || d.course;   // سجل الشراء بيحط اسم الدورة بـ course
    const label = lbl ? ` «${esc(lbl)}»` : (r.entity_id ? ` <span class="muted">#${esc(r.entity_id)}</span>` : '');
    let html = `<span style="font-weight:700">${esc(ent)}${label}</span>`;
    const changes = Array.isArray(d.changes) ? d.changes : [];
    if (changes.length) html += `<div class="muted" style="font-size:12px;margin-top:3px;line-height:1.8">${changes.map((c) => '• ' + esc(c)).join('<br>')}</div>`;
    // تفاصيل المصاري والقرار (الشراء/الإرجاع/السحب): الملف، المبلغ، رقم العملية، السبب
    const bits = [];
    if (d.lesson && !isUuid(d.lesson)) bits.push('الملف: «' + esc(d.lesson) + '»');
    if (d.amount != null && d.amount !== '' && isFinite(Number(d.amount))) bits.push(esc(fmt.num(d.amount)) + ' ' + esc(MEC.config.CURRENCY));
    if (d.ref) bits.push('رقم العملية: ' + esc(d.ref));
    if (d.reason && !(d.note && String(d.note).indexOf(d.reason) >= 0)) bits.push('السبب: ' + esc(d.reason));
    if (bits.length) html += `<div class="muted" style="font-size:12px;margin-top:2px">${bits.join(' · ')}</div>`;
    if (d.note) html += `<div class="muted" style="font-size:12px;margin-top:2px">${esc(d.note)}</div>`;
    return html;
  }

  async function render(host) {
    host.innerHTML = '';
    const box = document.createElement('div'); host.appendChild(box); ui.loading(box);
    try {
      await MEC.loadStaffMap();
      const { data, error } = await db.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(300);
      if (error) throw error;
      const rows = data || [];
      box.innerHTML = '';
      if (!rows.length) { box.appendChild(ui.emptyState({ icon: 'activity', title: 'لا يوجد نشاط بعد' })); return; }
      box.appendChild(ui.table({
        columns: [
          { key: 'created_at', label: 'الوقت', render: (r) => `<span style="font-weight:700">${fmt.dateTime(r.created_at)}</span>` },
          { key: 'staff_id', label: 'الموظف', render: (r) => `<b>${esc(MEC.staffName(r.staff_id))}</b>` },
          { key: 'action', label: 'الإجراء', render: (r) => { const a = ACT[r.action] || [r.action, 'gray']; return ui.badge(a[0], a[1]); } },
          { key: 'details', label: 'التفاصيل', render: (r) => detailHtml(r) },
        ],
        rows,
      }));
    } catch (e) { box.innerHTML = ''; box.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); }
  }

  MEC.register('activity', { title: 'سجل النشاط', render });
})();
