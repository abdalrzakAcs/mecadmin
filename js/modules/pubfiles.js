/* ملفات الناشرين — كل ما يرفعه البائعون لطابور المصنع: الحالة، الناشر، الدورة،
   وتنزيل الملف الخام أو الناتج المنسّق برابط موقّت. */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;

  // حالات المهمة كما بالتطبيق — التسمية واللون
  const ST = {
    queued: ['بالطابور', 'amber'],
    ingesting: ['جاري القراءة', 'blue'],
    classifying: ['جاري التصنيف', 'blue'],
    rendering: ['جاري التنسيق', 'blue'],
    qa: ['فحص الجودة', 'blue'],
    preview_ready: ['ناطر الناشر', 'violet'],
    awaiting_review: ['ناطر الناشر', 'violet'],
    approved: ['جاري التسليم', 'blue'],
    done: ['تمّ ونُشر', 'green'],
    failed: ['فشل', 'red'],
    rejected: ['طلب الناشر تصليح', 'amber'],
    cancelled: ['ملغى', 'gray'],
  };
  const TABS = [
    { key: 'all', label: 'الكل' },
    { key: 'queued', label: 'بالطابور' },
    { key: 'preview_ready', label: 'ناطر الناشر' },
    { key: 'done', label: 'منشور' },
    { key: 'failed', label: 'فاشل' },
  ];

  let filter = 'all';

  const isMissingFn = (e) => /PGRST202|could not find the function/i.test(
    ((e && (e.message || '')) + ' ' + (e && e.code || '')));
  const isDenied = (e) => /42501|صلاحية إدارية|permission denied/i.test(
    ((e && (e.message || '')) + ' ' + (e && e.code || '')));

  async function fetchJobs() {
    const { data, error } = await db.rpc('admin_list_factory_jobs', {
      p_status: filter === 'all' ? null : filter,
    });
    if (error) throw error;
    const rows = data || [];
    await fillDeleted(rows);
    return rows;
  }

  // ملف لدورة حذفها الناشر: الحذف نهائي عنده وما عاد بيفتحها ⇒ تسليم الناتج بيبعتله
  // «ملفك جاهز» على الفاضي. admin_list_factory_jobs بعد ملف r2_delete.sql بترجّع
  // course_deleted؛ قبله منجيبها من الجدول (مطفية ومعها سبب حذف). الفشل بصمت —
  // «أدمن» ما بيقرا الدورات المخفية، فبتطلع بلا علامة متل قبل.
  async function fillDeleted(rows) {
    const ids = [...new Set(rows.filter((j) => j.course_id && !('course_deleted' in j))
      .map((j) => String(j.course_id)))];
    if (!ids.length) return;
    const byId = new Map();
    try {
      for (let i = 0; i < ids.length; i += 60) {
        const { data, error } = await db.from('teacher_courses')
          .select('id,is_published,hidden_reason').in('id', ids.slice(i, i + 60));
        if (error) throw error;
        (data || []).forEach((r) => byId.set(String(r.id), r));
      }
    } catch (e) {
      return;
    }
    rows.forEach((j) => {
      if (!j.course_id || 'course_deleted' in j) return;
      const r = byId.get(String(j.course_id));
      if (r) j.course_deleted = r.is_published !== true && String(r.hidden_reason || '').trim() !== '';
    });
  }

  // ═══ تسليم الناتج المنسّق: رفع PDF ⇒ بينزل درساً بدورة الناشر مباشرة + إشعار ═══
  //     (بعد database/update21؛ قبله بيصير «جاهز للمراجعة» عند الناشر متل قبل)
  //     ملف منشور أصلاً ⇒ النسخة الجديدة بتتبدّل بالدرس نفسه (للمالك والمدير العام).
  function deliver(j, btn, reload) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'application/pdf,.pdf';
    inp.onchange = async () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
        ui.toast('الناتج لازم يكون PDF.', 'error');
        return;
      }
      // السؤال بعد اختيار الملف: المتصفح ما بيفتح نافذة الملفات إذا تأخّرت الكبسة
      if (j.status === 'done' && !confirm('هالملف تسلّم قبل. تبدّل ملف درسه بـ«' + f.name
          + '»؟ إذا الدرس معتمد بيوصل التبديل للطلاب فوراً، وملاحظاتهم على النسخة القديمة ما بتنتقل.')) return;
      btn.disabled = true;
      ui.toast('جاري رفع الناتج…', 'info');
      // اسم جديد لكل تسليم: القارئ بيربط الملف المخبّى والملاحظات بالمسار،
      // والاسم الجديد بيضمن ما حدا يضل عالنسخة القديمة (حتى بلا نت أو من الكاش)
      const path = 'factory/' + j.id + '_' + Date.now() + '.pdf';
      let uploaded = false;
      // ما نزل ⇒ منحاول نشيل الملف يلي رفعناه (إذا الصلاحية بتسمح) حتى ما يضل يتيم
      const dropUpload = async () => {
        if (!uploaded) return;
        try { await db.storage.from('pdfs').remove([path]); } catch (_) { /* يضل بالمخزن بلا ضرر */ }
      };
      try {
        const { error } = await db.storage.from('pdfs')
          .upload(path, f, { contentType: 'application/pdf', upsert: false });
        if (error) throw error;
        uploaded = true;
        const { data, error: e2 } = await db.rpc('admin_deliver_job', {
          p_job_id: j.id, p_result_path: path, p_page_count: 0, p_note: '',
        });
        if (e2) throw e2;
        if (data && data.success === false) {
          await dropUpload();
          ui.toast(data.message || 'ما زبط التسليم', 'error');
          return;
        }
        ui.toast((data && data.message) || 'تسلّم ووصل الإشعار ✅', data && data.published === false ? 'info' : 'success');
        MEC.log('deliver', 'factory_job', j.id, {
          file: j.source_name, publisher: j.publisher_name, path,
          published: data ? data.published : undefined, replaced: data ? data.replaced : undefined,
        });
        reload();
      } catch (e) {
        await dropUpload();
        ui.toast(/PGRST202|find the function/i.test((e && e.message) || '')
          ? 'شغّل ملف database/update8.sql في Supabase أولاً.'
          : MEC.humanError(e), 'error');
      } finally {
        btn.disabled = false;
      }
    };
    inp.click();
  }

  // ═══ تعليم الملف كفاشل (بسبب يوصل الناشر بإشعار) ═══
  function markFailed(j, reload) {
    ui.openForm({
      title: 'تعليم كفاشل: ' + (j.title || j.source_name || ''),
      submitLabel: 'تعليم كفاشل',
      fields: [
        { name: 'reason', label: 'السبب (يوصل الناشر بالإشعار)', type: 'textarea', full: true,
          placeholder: 'مثلاً: الملف مشفّر / الصور غير مقروءة / ناقص صفحات…' },
      ],
      onSubmit: async (v, close) => {
        try {
          const { data, error } = await db.rpc('admin_fail_job',
            { p_job_id: j.id, p_reason: v.reason || '' });
          if (error) throw error;
          if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); throw new Error('fail'); }
          ui.toast((data && data.message) || 'انعلّم كفاشل', 'success');
          MEC.log('fail', 'factory_job', j.id, { file: j.source_name, reason: v.reason || '' });
          close();
          reload();
        } catch (e) {
          if (e.message !== 'fail') {
            ui.toast(/PGRST202|find the function/i.test((e && e.message) || '')
              ? 'شغّل ملف database/update8.sql في Supabase أولاً.'
              : MEC.humanError(e), 'error');
          }
          throw e;
        }
      },
    });
  }

  // فتح ملف من المخزن برابط موقّت (ساعة)
  async function openFile(bucket, path, btn) {
    if (!path) return;
    btn.disabled = true;
    try {
      const { data, error } = await db.storage.from(bucket).createSignedUrl(path, 3600);
      if (error) throw error;
      window.open(data.signedUrl, '_blank', 'noopener');
    } catch (e) {
      ui.toast(/not.?found/i.test((e && e.message) || '')
        ? 'الملف غير موجود بالمخزن.'
        : MEC.humanError(e), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function jobCard(j, reload) {
    const st = ST[j.status] || [j.status || '—', 'gray'];
    // الدورة انحذفت من الناشر (شوف fillDeleted)
    const deleted = j.course_deleted === true;
    // شغل الإدارة اليدوي: أي مهمة بتقبل تسليم ناتج (حتى إعادة تسليم) — إلا ملف دورة
    // محذوفة: الناشر ما عاد بيفتحها، والإشعار بيكون كذب. والمنشورة (تبديل ملف واصل
    // للطلاب) للمالك والمدير العام بس — السيرفر بيرفضها لـ«أدمن» كمان.
    const canDeliver = !deleted && (j.status !== 'done' || MEC.auth.can.isAdmin);
    const deliverLabel = j.status === 'done' ? 'تبديل الملف المنشور'
      : (j.result_path ? 'إعادة تسليم ونشر' : 'تسليم ونشر');
    const canFail = ['queued', 'ingesting', 'classifying', 'rendering', 'qa',
                     'preview_ready', 'awaiting_review'].includes(j.status);
    const el = document.createElement('div');
    el.className = 'card pad';
    el.style.cssText = 'margin-bottom:12px;animation:fade-up .3s ease both';
    el.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap">
        <div style="width:42px;height:42px;border-radius:12px;background:var(--brand-soft);
                    color:var(--brand-deep);display:grid;place-items:center;flex:none">${icon('file')}</div>
        <div style="flex:1;min-width:200px">
          <div style="font-weight:900;font-size:14.5px;word-break:break-word">
            ${esc(j.title || j.source_name || '—')}</div>
          <div class="muted" style="font-weight:700;font-size:12.5px;margin-top:3px;line-height:1.8">
            ${j.publisher_name ? 'الناشر: ' + esc(j.publisher_name) : ''}
            ${j.course_title ? ' · الدورة: ' + esc(j.course_title) + (deleted ? ' (حذفها الناشر)' : '') : ''}<br>
            ${j.source_name && j.title && j.source_name !== j.title ? 'الملف: ' + esc(j.source_name) + ' · ' : ''}
            رُفع ${esc(fmt.ago(j.created_at))}
            ${j.page_count ? ' · ' + esc(String(j.page_count)) + ' صفحة' : ''}
          </div>
        </div>
        <div>${ui.badge(st[0], st[1])}</div>
      </div>
      ${j.status === 'failed' && j.error_message
        ? `<div class="badge red" style="margin-top:10px">${esc(j.error_message)}</div>` : ''}
      ${j.status === 'rejected' && j.error_message
        ? `<div class="badge amber" style="margin-top:10px;display:block;line-height:1.8;white-space:normal">ملاحظة الناشر: ${esc(j.error_message)}
           — التسليم الجاي بينزل مباشرة، فتأكد إنك صلّحت يلي طلبه.</div>` : ''}
      ${deleted ? `<div class="badge red" style="margin-top:10px;display:block;line-height:1.8;white-space:normal">
          حذفها الناشر — الحذف نهائي عنده وما عاد بيفتح الدورة، فما في داعي تسلّم الناتج.${canFail
            ? ' إذا بدك تسكّر الملف: «تعليم كفاشل».' : ''}</div>` : ''}
      ${(j.status === 'preview_ready' || j.status === 'awaiting_review') && !deleted
        ? `<div class="badge violet" style="margin-top:10px;display:block;line-height:1.8;white-space:normal">ناطر اعتماد الناشر من التطبيق (ما نزل مباشرة) — وصله الإشعار</div>` : ''}
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
        <button class="btn btn-sm btn-ghost" data-src ${j.source_path ? '' : 'disabled'}>
          ${icon('download')}الملف الخام</button>
        ${j.result_path ? `<button class="btn btn-sm btn-ghost" data-res>
          ${icon('eye')}الناتج المنسّق</button>` : ''}
        ${canDeliver ? `<button class="btn btn-sm ${j.status === 'done' ? 'btn-ghost' : 'btn-primary'}" data-deliver>
          ${icon('upload')}${deliverLabel}</button>` : ''}
        ${canFail ? `<button class="btn btn-sm btn-danger" data-fail>
          ${icon('x')}تعليم كفاشل</button>` : ''}
      </div>`;

    const srcBtn = el.querySelector('[data-src]');
    if (j.source_path) srcBtn.onclick = () => openFile('publisher_uploads', j.source_path, srcBtn);
    const resBtn = el.querySelector('[data-res]');
    if (resBtn) resBtn.onclick = () => openFile('pdfs', j.result_path, resBtn);
    const delBtn = el.querySelector('[data-deliver]');
    if (delBtn) delBtn.onclick = () => deliver(j, delBtn, reload);
    const failBtn = el.querySelector('[data-fail]');
    if (failBtn) failBtn.onclick = () => markFailed(j, reload);
    return el;
  }

  async function render(host) {
    host.innerHTML = '';

    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.innerHTML = TABS.map((t) =>
      `<button class="tab ${t.key === filter ? 'active' : ''}" data-k="${t.key}">${esc(t.label)}</button>`).join('');
    host.appendChild(tabs);

    const body = document.createElement('div');
    host.appendChild(body);

    async function reload() {
      ui.loading(body);
      let rows;
      try {
        rows = await fetchJobs();
      } catch (e) {
        body.innerHTML = '';
        if (isMissingFn(e)) {
          body.appendChild(ui.emptyState({
            icon: 'key', title: 'ناقص خطوة وحدة',
            sub: 'شغّل ملف database/update7.sql في Supabase ← SQL Editor، ثم أعد فتح الصفحة.',
          }));
        } else if (isDenied(e)) {
          body.appendChild(ui.emptyState({
            icon: 'key', title: 'لا تملك صلاحية لهذه الصفحة',
            sub: 'ملفات الناشرين للإدارة فقط.',
          }));
        } else {
          body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر جلب الملفات', sub: MEC.humanError(e) }));
        }
        return;
      }

      body.innerHTML = '';
      if (!rows.length) {
        body.appendChild(ui.emptyState({
          icon: 'inbox',
          title: filter === 'all' ? 'ما في ملفات مرفوعة بعد' : 'لا توجد نتائج',
          sub: filter === 'all' ? 'أول ما يرفع ناشر ملفاً من التطبيق رح يظهر هون.' : '',
        }));
        return;
      }

      const head = document.createElement('div');
      head.className = 'muted';
      head.style.cssText = 'font-weight:800;margin-bottom:12px';
      head.textContent = rows.length + (rows.length === 1 ? ' ملف' : ' ملفات');
      body.appendChild(head);

      rows.forEach((j) => body.appendChild(jobCard(j, reload)));
    }

    tabs.querySelectorAll('.tab').forEach((b) => {
      b.onclick = () => {
        filter = b.dataset.k;
        tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
        reload();
      };
    });

    await reload();
  }

  MEC.register('pubfiles', { title: 'ملفات الناشرين', render });
})();
