/* المنهاج المدرسي (بكلوريا): تصنيف ← مادة ← أستاذ ← فصل ← وحدة ← درس ← محتوى */
(function () {
  const ui = MEC.ui, esc = MEC.esc;
  const DIFF = ['سهل', 'متوسط', 'صعب', 'متقدم'];
  const free = (r) => r.is_free ? ui.badge('مجاني', 'green') : ui.badge('مقفل', 'gray');
  const vis = (r) => r.is_visible === false ? ui.badge('مخفي', 'gray') : ui.badge('ظاهر', 'blue');

  const tree = MEC.tree({
    rootLabel: 'تصنيفات المنهاج',
    levels: [
      { table: 'bac_categories', label: 'التصنيفات', singular: 'تصنيف', title: (r) => r.name, order: 'name', search: ['name'],
        fields: [{ name: 'name', label: 'اسم التصنيف', required: true, full: true }] },
      { table: 'bac_subjects', parentCol: 'category_id', label: 'المواد', singular: 'مادة', title: (r) => r.title, thumb: 'image_url', order: 'created_at', search: ['title'],
        fields: [{ name: 'title', label: 'اسم المادة', required: true, full: true }, { name: 'image_url', label: 'رابط الصورة', full: true }] },
      { table: 'bac_teachers', parentCol: 'subject_id', label: 'الأساتذة', singular: 'أستاذ', title: (r) => r.name, thumb: 'image_url', order: 'rating', orderAsc: false, search: ['name', 'specialization'],
        meta: (r) => `${r.specialization ? ui.badge(r.specialization, 'blue') : ''}`,
        formSize: 'lg',
        fields: [
          { name: 'name', label: 'اسم الأستاذ', required: true, full: true },
          { name: 'specialization', label: 'التخصص' },
          { name: 'experience', label: 'الخبرة', placeholder: '10 سنوات' },
          { name: 'rating', label: 'التقييم', type: 'number', placeholder: '4.8' },
          { name: 'image_url', label: 'رابط الصورة', full: true },
        ] },
      { table: 'bac_curriculum_terms', parentCol: 'teacher_id', label: 'الفصول', singular: 'فصل', title: (r) => r.title, order: 'title', search: ['title'],
        fields: [{ name: 'title', label: 'اسم الفصل', required: true, full: true }] },
      { table: 'bac_curriculum_units', parentCol: 'term_id', label: 'الوحدات', singular: 'وحدة', title: (r) => r.title, order: 'title', search: ['title'],
        fields: [{ name: 'title', label: 'اسم الوحدة', required: true, full: true }] },
      { table: 'bac_curriculum_lessons', parentCol: 'unit_id', label: 'الدروس', singular: 'درس', title: (r) => r.title, order: 'order_index', search: ['title'],
        meta: (r) => [r.is_free ? ui.badge('مجاني', 'green') : '', r.is_visible === false ? ui.badge('مخفي', 'gray') : ''].join(' '),
        formSize: 'lg',
        fields: [
          { name: 'title', label: 'عنوان الدرس', required: true, full: true },
          { name: 'order_index', label: 'الترتيب', type: 'number' },
          { name: 'is_free', label: '', type: 'checkbox', checkboxLabel: 'مجاني' },
          { name: 'is_locked', label: '', type: 'checkbox', checkboxLabel: 'مقفل' },
          { name: 'is_visible', label: '', type: 'checkbox', checkboxLabel: 'ظاهر للطلاب' },
        ] },
    ],
    leafContent: {
      parentCol: 'lesson_id',
      tabs: [
        { key: 'videos', label: 'الفيديوهات', icon: 'video', table: 'bac_curriculum_videos', order: 'order_index',
          columns: [
            { key: 'title', label: 'العنوان', render: (r) => `<b>${esc(r.title)}</b>` },
            { key: 'duration', label: 'المدة' },
            { key: 'is_free', label: 'الحالة', render: free },
            { key: 'is_visible', label: 'الظهور', render: vis },
          ],
          fields: [
            { name: 'title', label: 'العنوان', required: true, full: true },
            { name: 'url', label: 'رابط/مسار الفيديو', full: true },
            { name: 'thumb', label: 'صورة مصغّرة (رابط)', full: true },
            { name: 'duration', label: 'المدة', placeholder: '12:30' },
            { name: 'order_index', label: 'الترتيب', type: 'number' },
            { name: 'description', label: 'وصف', type: 'textarea', full: true },
            { name: 'is_free', label: '', type: 'checkbox', checkboxLabel: 'مجاني' },
            { name: 'is_locked', label: '', type: 'checkbox', checkboxLabel: 'مقفل' },
            { name: 'is_visible', label: '', type: 'checkbox', checkboxLabel: 'ظاهر' },
          ] },
        { key: 'pdfs', label: 'الملفات', icon: 'file', table: 'bac_curriculum_pdfs', order: 'order_index',
          columns: [
            { key: 'title', label: 'العنوان', render: (r) => `<b>${esc(r.title)}</b>` },
            { key: 'pages', label: 'صفحات', align: 'center' },
            { key: 'size', label: 'الحجم' },
            { key: 'is_free', label: 'الحالة', render: free },
          ],
          fields: [
            { name: 'title', label: 'العنوان', required: true, full: true },
            { name: 'url', label: 'رابط/مسار الملف', full: true },
            { name: 'thumb', label: 'صورة مصغّرة (رابط)', full: true },
            { name: 'pages', label: 'الصفحات', type: 'number' },
            { name: 'size', label: 'الحجم', placeholder: '2.4 MB' },
            { name: 'order_index', label: 'الترتيب', type: 'number' },
            { name: 'description', label: 'وصف', type: 'textarea', full: true },
            { name: 'is_free', label: '', type: 'checkbox', checkboxLabel: 'مجاني' },
            { name: 'is_locked', label: '', type: 'checkbox', checkboxLabel: 'مقفل' },
            { name: 'is_visible', label: '', type: 'checkbox', checkboxLabel: 'ظاهر' },
          ] },
        { key: 'quizzes', label: 'الاختبارات', icon: 'quiz', table: 'bac_curriculum_quizzes', order: 'order_index',
          rowActions: [{ icon: 'quiz', title: 'إدارة الأسئلة', on: (r) => MEC.openBacQuestions(r) }],
          columns: [
            { key: 'title', label: 'العنوان', render: (r) => `<b>${esc(r.title)}</b>` },
            { key: 'questions', label: 'أسئلة', align: 'center' },
            { key: 'minutes', label: 'دقائق', align: 'center' },
            { key: 'is_free', label: 'الحالة', render: free },
          ],
          fields: [
            { name: 'title', label: 'العنوان', required: true, full: true },
            { name: 'questions', label: 'عدد الأسئلة', type: 'number' },
            { name: 'minutes', label: 'المدة (دقائق)', type: 'number' },
            { name: 'difficulty', label: 'الصعوبة', type: 'select', options: DIFF },
            { name: 'order_index', label: 'الترتيب', type: 'number' },
            { name: 'tips', label: 'نصائح', type: 'textarea', full: true },
            { name: 'is_free', label: '', type: 'checkbox', checkboxLabel: 'مجاني' },
            { name: 'is_locked', label: '', type: 'checkbox', checkboxLabel: 'مقفل' },
            { name: 'is_visible', label: '', type: 'checkbox', checkboxLabel: 'ظاهر' },
          ] },
      ],
    },
  });

  MEC.register('bac', { title: 'المنهاج المدرسي', render: (h) => tree.render(h) });
})();
