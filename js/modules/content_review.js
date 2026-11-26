/* مراجعة محتوى الناشرين — نشوف كل درس قبل ما يوصل للطالب، ثم نعتمد أو نرفض */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;

  const ST = {
    pending: ['بانتظار المراجعة', 'amber'],
    approved: ['معتمد', 'green'],
    rejected: ['مرفوض', 'red'],
    draft: ['مسودّة', 'gray'],
  };
  // «حذفها الناشر» تبويب لحاله: المحذوفة كانت تطلع بتبويب حالة مراجعتها فتنقرا
  // «بانتظار المراجعة» أو «معتمد». هلّق ما بتطلع إلا هون. تاني واحد عن قصد:
  // آخر تبويب كان يطلع برّا الشاشة عالموبايل وما حدا يشوفه.
  const TABS = [
    { key: 'pending', label: 'بانتظار المراجعة' },
    { key: 'deleted', label: 'حذفها الناشر' },
    { key: 'approved', label: 'المعتمد' },
    { key: 'rejected', label: 'المرفوض' },
  ];

  // الناشر حذفها: مطفية عن المتجر ومعها سبب حذف (أو انحذفت بطلب وافقنا عليه).
  // مطفية بلا سبب = الناشر طفّى «اعرضها بالمتجر» بس — مو حذف.
  const isDeleted = (c) => !!c.removed_at ||
    (c.is_published !== true && String(c.hidden_reason || '').trim() !== '');
  // أخفتها الإدارة (حذف إداري عليه مشتريات، أو إلغاء عضوية الناشر)
  const isAdminHidden = (c) => c.is_visible === false && !isDeleted(c);
  const isTurnedOff = (c) => c.is_published !== true && !isDeleted(c) && !isAdminHidden(c);
  // محذوفة أو مخبّاية: ما في شي تعتمده — الاعتماد ما بيرجّعها للطلاب وبيبعت للناشر «صارت ظاهرة» كذب
  const isLocked = (c) => isDeleted(c) || isAdminHidden(c);
  // لسا إلها شي واقف بالطابور (الدورة أو درس منها) — بيضل محسوب بالرقم الأحمر لحد ما ينحسم
  // (المحذوفة ما عاد بتنحسب بعد r2_delete.sql — الحذف ما بيغيّر حالتها عن قصد).
  // للمقفولة الحلّ «شيلها من الطابور» (مسودّة، بلا مسح)
  const inQueue = (c) => c.course_status === 'pending' || Number(c.pending_count || 0) > 0;
  const isNet = (e) => /Failed to fetch|NetworkError|Load failed|network|timeout/i.test(
    String((e && (e.message || e.details)) || e || ''));
  // سطر بصندوق المحذوفة/المخبّاية لمّا لسا إلها شي معلّق بالطابور (نص ثابت — بلا esc)
  const QUEUE_HINT = 'لسا معلّقة بالطابور: «شيلها من الطابور» بترجّعها مسودّة عند الناشر بلا ما ينمسح شي.';
  // نفسه للمحذوفة: ما بترجع «عند الناشر» (الحذف نهائي عنده)
  const QUEUE_HINT_DELETED = 'لسا معلّقة بالطابور: «شيلها من الطابور» بترجّعها مسودّة بلا ما ينمسح شي.';
  // سطر بصندوق المحذوفة: الحذف نهائي عند الناشر، والرجعة من هون بس (نص ثابت — بلا esc)
  const DELETED_HINT = 'الحذف نهائي عند الناشر (ما عاد يشوفها)، واللي اشتروها بيضل وصولهم. ' +
    '«رجّعها للناشر» بترجّعها لدوراته مخفية عن المتجر.';

  let filter = 'pending';
  // رقم آخر تحميل: ردّ تحميل أقدم (تبويب تاني كبسته وهو عم يحمّل) ما بيكتب فوقه
  let seq = 0;

  // الدالة غير موجودة = ملف update11.sql لم يُشغَّل بعد
  const isMissingFn = (e) => /PGRST202|could not find the function/i.test(
    (e && (e.message || e.code || '')) + ' ' + ((e && e.code) || ''));
  const isDenied = (e) => /42501|صلاحية إدارية|permission denied/i.test(
    (e && (e.message || '')) + ' ' + ((e && e.code) || ''));

  const kindOf = (l) => (l.kind === 'quiz' || l.content_type === 'quiz') ? 'quiz'
    : (l.kind === 'video' || l.content_type === 'video') ? 'video' : 'file';

  const kindLabel = { quiz: ['اختبار', 'cap'], video: ['فيديو', 'play'], file: ['ملف', 'file'] };

  async function queueOf(status) {
    const { data, error } = await db.rpc('admin_review_queue', { p_status: status });
    if (error) throw error;
    return data || [];
  }

  // تبويب «حذفها الناشر»: admin_deleted_courses (ملف r2_delete.sql) بطلب واحد. قبل ما
  // ينشغّل منجمعها من الطابور بحالاته الأربعة — كل دورة إلها حالة وحدة منهن.
  async function fetchDeleted() {
    const { data, error } = await db.rpc('admin_deleted_courses');
    if (!error) return data || [];
    if (!isMissingFn(error)) throw error;
    const parts = await Promise.all(['pending', 'approved', 'rejected', 'draft'].map(queueOf));
    const seen = new Set();
    return parts.flat().filter((c) => {
      const id = String(c.course_id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }

  // f = التبويب وقت الطلب (مو filter بعد الانتظار: كانت ردود تبويب تنفلتر بشرط
  // تبويب تاني). moved = كم محذوفة انشالت من تبويب الحالة — منقول وين صارت.
  async function fetchList(f) {
    const rows = f === 'deleted' ? await fetchDeleted() : await queueOf(f);
    await fillHidden(rows);
    await fillProtection(rows);
    if (f !== 'deleted') {
      const kept = rows.filter((c) => !isDeleted(c));
      return { rows: kept, moved: rows.length - kept.length };
    }
    // الأحدث حذفاً أول، واللي ما منعرف إمتى انحذفت (قبل hidden_at) آخر شي
    const t = (c) => Date.parse(c.hidden_at || c.removed_at || '') || 0;
    return { rows: rows.filter(isDeleted).sort((a, b) => t(b) - t(a)), moved: 0 };
  }

  // نوع الدورة المجانية (update24): محمية (بالتطبيق بس) أو غير محمية. قبل
  // update24 العمود غايب ⇒ منترك «مجانية» متل قبل بصمت.
  async function fillProtection(rows) {
    const ids = rows.filter((c) => Number(c.price || 0) <= 0 && !('free_protection' in c))
      .map((c) => c.course_id);
    const byId = new Map();
    try {
      for (let i = 0; i < ids.length; i += 60) {
        const { data: x, error } = await db.from('teacher_courses')
          .select('id,free_protection').in('id', ids.slice(i, i + 60));
        if (error) return;
        (x || []).forEach((r) => byId.set(String(r.id), r.free_protection));
      }
    } catch (_) {
      return;
    }
    rows.forEach((c) => {
      if (byId.has(String(c.course_id))) c.free_protection = byId.get(String(c.course_id));
    });
  }

  function priceLabel(c) {
    if (Number(c.price || 0) > 0) return 'مدفوعة · ' + fmt.money(c.price);
    if (c.free_protection === 'open') return 'مجانية غير محمية';
    if (c.free_protection === 'protected') return 'مجانية محمية';
    return 'مجانية';
  }

  async function fillHidden(rows) {
    // سيرفر لسا ما انشغّل عليه note2.sql: الطابور ما بيرجّع سبب الحذف ولا is_visible ⇒
    // منجيبهن من الجدول مباشرة (الإدارة بتقرا كل الدورات بالـRLS). لكل الدورات مو بس
    // المطفية: إلغاء عضوية الناشر بيخبّيها وممكن يرجع يعرضها وهي لسا مخبّاية. على دفعات
    // حتى يضل الرابط قصير. ما منطلب hidden_at ولا removed_at (يمكن مو موجودين فبيفشل الطلب كلّه).
    // فشل النت: منجرّب مرّة تانية وإذا ضل منرمي — بلا السبب كانت المحذوفة ترجع تبيّن
    // «بانتظار المراجعة» وتنعتمد (نفس الغلط الأصلي). غير النت (عمود ناقص) بصمت.
    const ids = rows.filter((c) => !('hidden_reason' in c) || !('is_visible' in c))
      .map((c) => c.course_id);
    const byId = new Map();
    const fetchPart = async (part) => {
      const { data: x, error: e2 } = await db.from('teacher_courses')
        .select('id,hidden_reason,is_visible').in('id', part);
      if (e2) throw e2;
      return x || [];
    };
    try {
      for (let i = 0; i < ids.length; i += 60) {
        const part = ids.slice(i, i + 60);
        let x;
        try {
          x = await fetchPart(part);
        } catch (e) {
          if (!isNet(e)) throw e;
          x = await fetchPart(part);
        }
        x.forEach((r) => byId.set(String(r.id), r));
      }
    } catch (e) {
      if (isNet(e)) throw e;
    }
    rows.forEach((c) => {
      const r = byId.get(String(c.course_id));
      if (!r) return;
      if (!('hidden_reason' in c)) c.hidden_reason = r.hidden_reason || '';
      if (!('is_visible' in c)) c.is_visible = r.is_visible;
    });
  }

  // ───── الرقم الأحمر على القائمة الجانبية ─────
  MEC.reviewBadge = async function () {
    try {
      const { data, error } = await db.rpc('admin_pending_reviews_count');
      if (error) return;
      MEC.setBadge('content_review', Number(data || 0));
    } catch (e) { /* لا يعطّل شيئاً */ }
  };

  // ───── معاينة المحتوى ─────
  async function preview(l, btn) {
    const kind = kindOf(l);
    if (!l.url) { ui.toast('الدرس بلا محتوى.', 'error'); return; }

    if (kind === 'video') {
      const url = String(l.url).trim();
      // يوتيوب أو ملف مباشر ⇒ بينفتح متل ما هو
      if (/^https?:\/\//i.test(url)) { window.open(url, '_blank', 'noopener'); return; }
      // «upload:» = فيديو رفعه الناشر من جهازه (مخزن publisher_uploads) ⇒ رابط موقّع لساعة.
      // كان ينفتح النص «upload:…» نفسه ⇒ تبويب فاضي، والمراجع يا بيعتمد بلا ما يشوف يا بيرفض.
      // (نفس openContent بطلبات التعديل)
      if (!/^upload:/i.test(url)) { ui.toast('رابط مو مفهوم — ما منفتحه من هون.', 'error'); return; }
      btn.disabled = true;
      try {
        const { data, error } = await db.storage.from('publisher_uploads')
          .createSignedUrl(url.slice('upload:'.length), 3600);
        if (error) throw error;
        window.open(data.signedUrl, '_blank', 'noopener');
      } catch (e) {
        ui.toast(/not.?found/i.test((e && e.message) || '')
          ? 'الفيديو غير موجود بالمخزن.'
          : MEC.humanError(e), 'error');
      } finally {
        btn.disabled = false;
      }
      return;
    }
    if (kind === 'quiz') { return showQuiz(l); }

    btn.disabled = true;
    try {
      const { data, error } = await db.storage.from('pdfs').createSignedUrl(l.url, 3600);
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

  // عرض أسئلة الاختبار بنافذة — مع تعليم الإجابة الصحيحة
  async function showQuiz(l) {
    const box = document.createElement('div');
    box.innerHTML = '<div class="muted" style="font-weight:700">جاري التحميل…</div>';
    const m = ui.modal({ title: 'أسئلة: ' + (l.title || ''), body: box, size: 'lg' });

    const { data, error } = await db.rpc('publisher_quiz_get', { p_quiz_id: l.url });
    if (error || !data || data.success === false) {
      box.innerHTML = '<div class="badge red">' +
        esc((data && data.message) || MEC.humanError(error) || 'ما قدرنا نجيب الأسئلة') + '</div>';
      return m;
    }
    const qs = data.questions || [];
    if (!qs.length) {
      box.innerHTML = '<div class="badge red">الاختبار بلا أسئلة — لا يُعتمد.</div>';
      return m;
    }
    box.innerHTML = qs.map((q, i) => `
      <div style="background:var(--bg-2);border-radius:12px;padding:12px;margin-bottom:10px">
        <div style="font-weight:900;line-height:1.8">${i + 1}. ${esc(q.question || '')}</div>
        <div style="margin-top:8px;display:grid;gap:5px">
          ${(q.options || []).map((o, k) => `
            <div style="display:flex;align-items:center;gap:7px;font-weight:700;font-size:13px;
                        color:${k === q.correct_index ? 'var(--green-deep,#059669)' : 'var(--text-2)'}">
              <span>${k === q.correct_index ? '✔' : '○'}</span><span>${esc(String(o))}</span>
            </div>`).join('')}
        </div>
        ${q.hint ? `<div class="muted" style="margin-top:8px;font-weight:700;font-size:12.5px">
            تلميح: ${esc(q.hint)}</div>` : ''}
      </div>`).join('');
    return m;
  }

  // ───── القرارات ─────
  // الاعتماد بالنسخة يلي شافتها الإدارة (update25): إذا الناشر بدّل الملف بعد ما
  // انفتح الطابور ما بينعتمد. السيرفر القديم بلا الدالة ⇒ الطريقة القديمة.
  async function rpcChecked(name, params, oldName, oldParams) {
    const r = await db.rpc(name, params);
    if (r.error && isMissingFn(r.error)) return db.rpc(oldName, oldParams);
    return r;
  }

  async function decideLesson(l, approve, reload) {
    if (approve) {
      const { data, error } = await rpcChecked('admin_review_lesson_checked', {
        p_lesson_id: l.id, p_approve: true, p_note: '', p_seen_url: l.url == null ? '' : String(l.url),
      }, 'admin_review_lesson', { p_lesson_id: l.id, p_approve: true, p_note: '' });
      if (error) { ui.toast(MEC.humanError(error), 'error'); return; }
      if (data && data.changed) { ui.toast(data.message || 'الملف تغيّر — راجعه من جديد', 'error'); reload(); return; }
      if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); return; }
      ui.toast((data && data.message) || 'تم اعتماد الدرس', 'success');
      MEC.log('approve', 'lesson', l.id, { label: l.title });
      reload();
      return;
    }
    ui.openForm({
      title: 'رفض: ' + (l.title || ''),
      submitLabel: 'رفض الدرس',
      fields: [{
        name: 'reason', label: 'سبب الرفض', type: 'textarea', full: true, required: true,
        placeholder: 'يوصل للناشر كإشعار — اكتبه واضح ليعرف شو يصلّح…',
      }],
      onSubmit: async (v, close) => {
        const { data, error } = await db.rpc('admin_review_lesson', {
          p_lesson_id: l.id, p_approve: false, p_note: v.reason || '',
        });
        if (error) { ui.toast(MEC.humanError(error), 'error'); throw error; }
        if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); throw new Error('fail'); }
        ui.toast((data && data.message) || 'تم رفض الدرس', 'success');
        MEC.log('reject', 'lesson', l.id, { label: l.title, reason: v.reason || '' });
        close(); reload();
      },
    });
  }

  // دورة محذوفة أو مخبّاية لسا معلّقة بالطابور: منرجّع المعلّق فيها (هي ودروسها) مسودّة —
  // publisher_withdraw_review، نفس «اسحب من المراجعة» عند الناشر. ما بينمسح شي وما بيوصله
  // إشعار، وإذا رجّع بعتها بترجع. (الرفض كان بيبعتله «دورتك محتاجة تعديل» على دورة هو حاذفها.)
  async function withdrawCourse(c, reload) {
    const ok = await ui.confirm({
      title: 'شيلها من الطابور',
      // المحذوفة ما بيرجع يبعتها (الحذف نهائي عنده)
      message: isDeleted(c)
        ? 'اللي معلّق من «' + (c.title || '') + '» بيرجع مسودّة. ما بينمسح شي وما بيوصل الناشر إشعار.'
        : 'اللي معلّق من «' + (c.title || '') + '» بيرجع مسودّة عند الناشر. ما بينمسح شي ' +
          'وما بيوصله إشعار، وإذا رجّع بعتها بترجع للطابور.',
      okLabel: 'شيلها',
    });
    if (!ok) return;
    const { data, error } = await db.rpc('publisher_withdraw_review', { p_course_id: c.course_id });
    if (error) { ui.toast(MEC.humanError(error), 'error'); return; }
    if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); return; }
    // رسالة السيرفر مكتوبة للناشر («بتقدر تكمّل تعديلاتك») ⇒ منكتب جملتنا
    ui.toast('تمت إزالتها من الطابور', 'success');
    MEC.log('update', 'course', c.course_id, {
      label: c.title, note: 'تمت إزالتها من طابور المراجعة (' + (isDeleted(c) ? 'حذفها الناشر' : 'مخبّاية من الإدارة') + ')',
    });
    reload();
  }

  // «رجّعها للناشر»: الحذف عند الناشر نهائي، وهاد الطريق الوحيد لرجعتها. بترجع لـ«دوراتي»
  // عنده مخفية عن المتجر (سبب الحذف بينمسح وبيوصله إشعار) — admin_restore_course من ملف
  // r2_delete.sql. للمالك والمدير العام بس (الخادم بيرفض «الأدمن»).
  async function restoreCourse(c, reload) {
    const ok = await ui.confirm({
      title: 'رجّعها للناشر',
      message: '«' + (c.title || '') + '» بترجع لـ«دوراتي» عند الناشر مخفية عن المتجر، وبيوصله إشعار. ' +
        'هوّي بيقرّر يعرضها أو يبعتها للمراجعة من جديد.',
      okLabel: 'رجّعها',
    });
    if (!ok) return;
    const { data, error } = await db.rpc('admin_restore_course', { p_course_id: c.course_id });
    if (error) {
      ui.toast(isMissingFn(error) ? 'ناقص تحديث بالسيرفر — شغّل ملف r2_delete.sql' : MEC.humanError(error), 'error');
      return;
    }
    if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); return; }
    ui.toast((data && data.message) || 'رجعت الدورة للناشر', 'success');
    MEC.log('update', 'course', c.course_id, { label: c.title, note: 'رجعت للناشر' });
    reload();
  }

  async function decideCourse(c, approve, reload) {
    // الأزرار أصلاً مخفية — هاد حارس احتياط
    if (isLocked(c)) {
      ui.toast(isDeleted(c) ? 'الناشر حذف هالدورة — ما في شي تعتمده.'
        : 'الإدارة مخبّية هالدورة — ما في شي تعتمده.', 'error');
      return;
    }
    if (approve) {
      const ok = await ui.confirm({
        title: 'اعتماد الدورة كلها',
        message: 'رح تعتمد «' + (c.title || '') + '» و' + (c.pending_count || 0) +
          ' درس معلّق فيها، ' + (c.is_published === true
            ? 'ويصير الطلاب يشوفوها ويشتروها.'
            : 'بس الناشر مطفّي عرضها — بتبيّن للطلاب لما يرجّع يعرضها.'),
        okLabel: 'اعتماد',
      });
      if (!ok) return;
      const seen = (c.lessons || [])
        .filter((l) => l && l.id && l.status === 'pending')
        .map((l) => ({ id: l.id, url: l.url == null ? '' : String(l.url) }));
      const { data, error } = await rpcChecked('admin_review_course_checked', {
        p_course_id: c.course_id, p_approve: true, p_note: '', p_with_lessons: true, p_seen: seen,
      }, 'admin_review_course', {
        p_course_id: c.course_id, p_approve: true, p_note: '', p_with_lessons: true,
      });
      if (error) { ui.toast(MEC.humanError(error), 'error'); return; }
      if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); return; }
      ui.toast((data && data.message) || 'تم اعتماد الدورة', data && data.changed ? 'error' : 'success');
      MEC.log('approve', 'course', c.course_id, { label: c.title });
      reload();
      return;
    }
    ui.openForm({
      title: 'رفض: ' + (c.title || ''),
      submitLabel: 'رفض الدورة',
      fields: [{
        name: 'reason', label: 'سبب الرفض', type: 'textarea', full: true, required: true,
        placeholder: 'يوصل للناشر كإشعار…',
      }],
      onSubmit: async (v, close) => {
        const { data, error } = await db.rpc('admin_review_course', {
          p_course_id: c.course_id, p_approve: false, p_note: v.reason || '', p_with_lessons: true,
        });
        if (error) { ui.toast(MEC.humanError(error), 'error'); throw error; }
        if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); throw new Error('fail'); }
        ui.toast((data && data.message) || 'تم رفض الدورة', 'success');
        MEC.log('reject', 'course', c.course_id, { label: c.title, reason: v.reason || '' });
        close(); reload();
      },
    });
  }

  // ───── توليد أكواد تفعيل للدورة ─────
  function makeCodes(c) {
    ui.openForm({
      title: 'أكواد تفعيل: ' + (c.title || ''),
      submitLabel: 'توليد',
      fields: [
        { name: 'count', label: 'كم كود؟', type: 'number', value: 10, required: true },
        {
          name: 'days', label: 'مدة التفعيل بالأيام', type: 'number',
          hint: 'اتركه فاضي = مدى الحياة', placeholder: 'مثال: 365',
        },
        {
          name: 'amount', label: 'قيمة البيعة (ل.س جديدة)', type: 'number',
          value: Number(c.price || 0), full: true,
          hint: 'تُحتسب منها حصّة الناشر عند التفعيل.',
        },
        { name: 'note', label: 'ملاحظة', type: 'text', full: true, placeholder: 'مثال: دفعة معرض الكتاب' },
      ],
      onSubmit: async (v, close) => {
        const { data, error } = await db.rpc('admin_create_course_codes', {
          p_course_id: c.course_id,
          p_count: Math.max(1, Math.min(500, Number(v.count || 1))),
          p_duration_days: v.days === '' || v.days == null ? null : Number(v.days),
          p_sale_amount: v.amount === '' || v.amount == null ? null : Number(v.amount),
          p_note: v.note || '',
        });
        if (error) { ui.toast(MEC.humanError(error), 'error'); throw error; }
        if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); throw new Error('fail'); }
        close();
        const codes = (data && data.codes) || [];
        const box = document.createElement('div');
        box.innerHTML = `
          <div class="muted" style="font-weight:700;margin-bottom:10px">
            كل كود بينفع مرّة وحدة. انسخهن واحفظهن — ما بتنعرض تاني بهالشكل.</div>
          <textarea readonly style="width:100%;height:220px;font-family:monospace;direction:ltr;
            border-radius:12px;padding:12px;border:1px solid var(--border)">${esc(codes.join('\n'))}</textarea>`;
        ui.modal({ title: 'تم توليد ' + codes.length + ' كود', body: box });
        MEC.log('create', 'codes', c.course_id, { label: c.title, count: codes.length });
      },
    });
  }

  // ───── بطاقة دورة ─────
  function card(c, reload) {
    const el = document.createElement('div');
    el.className = 'card pad';
    el.style.cssText = 'margin-bottom:14px;animation:fade-up .3s ease both';

    // الحذف قبل حالة المراجعة: دورة حذفها الناشر وهي معلّقة كانت تبيّن «بانتظار المراجعة»
    // وتنعتمد عالفاضي (والناشر يوصله «صارت ظاهرة للطلاب» وهي مخفية)
    const deleted = isDeleted(c);
    const locked = isLocked(c);
    const queued = locked && inQueue(c);
    const st = deleted ? ['حذفها الناشر', 'red']
      : isAdminHidden(c) ? ['مخفية من الإدارة', 'gray']
      : ST[c.course_status] || [c.course_status || '—', 'gray'];
    const reason = String(c.hidden_reason || '').trim();
    const when = c.hidden_at || c.removed_at;
    const lessons = c.lessons || [];
    const meta = [c.subject_label, c.stage_label].filter(Boolean).join(' · ');

    el.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap">
        <div style="flex:1;min-width:190px">
          <div style="font-size:17px;font-weight:900">${esc(c.title || '—')}</div>
          <div class="muted" style="font-weight:700;font-size:12.5px;margin-top:2px">
            الناشر: ${esc(c.publisher_name || '—')}${c.publisher_phone ? ' · ' + esc(c.publisher_phone) : ''}
            ${c.submitted_at ? ' · أُرسل ' + esc(fmt.ago(c.submitted_at)) : ''}
          </div>
          ${meta ? `<div class="muted" style="font-weight:700;font-size:12.5px;margin-top:2px">${esc(meta)}</div>` : ''}
        </div>
        <div style="text-align:left">
          ${ui.badge(st[0], st[1])}
          <div style="font-weight:900;margin-top:6px">
            ${esc(priceLabel(c))}
          </div>
        </div>
      </div>

      ${c.description ? `<div style="margin-top:12px;background:var(--bg-2);border-radius:12px;padding:12px;
          font-weight:700;line-height:1.8;font-size:13.5px;color:var(--text-2)">${esc(c.description)}</div>` : ''}

      ${deleted ? `<div class="badge red" style="margin-top:12px;display:block;line-height:1.8;white-space:normal">
          الناشر حذف هالدورة — ما في داعي تعتمدها.${reason ? ' السبب: ' + esc(reason) : ''}${c.removed_at ? ' · وافقنا على طلب حذفها' : ''}${when ? ' · وقت الحذف: ' + esc(fmt.dateTime(when)) : ''}<br>${DELETED_HINT}${queued ? '<br>' + QUEUE_HINT_DELETED : ''}</div>` : ''}
      ${isAdminHidden(c) ? `<div class="badge gray" style="margin-top:12px;display:block;line-height:1.8;white-space:normal">
          الإدارة مخبّية هالدورة عن الطلاب — ما في داعي تعتمدها.${queued ? '<br>' + QUEUE_HINT : ''}</div>` : ''}
      ${isTurnedOff(c) ? `<div class="badge gray" style="margin-top:12px">
          مطفية من الناشر — بتبيّن للطلاب بس يرجّع يعرضها</div>` : ''}

      ${c.course_note ? `<div class="badge red" style="margin-top:12px">ملاحظة سابقة: ${esc(c.course_note)}</div>` : ''}

      <div style="font-weight:900;margin-top:14px">الدروس (${lessons.length})</div>
      <div class="lessons" style="display:grid;gap:8px;margin-top:8px"></div>
      <div class="row-acts" style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"></div>`;

    const host = el.querySelector('.lessons');
    lessons.forEach((l) => {
      const kind = kindOf(l);
      const k = kindLabel[kind];
      const ls = ST[l.status] || [l.status || '—', 'gray'];
      const row = document.createElement('div');
      row.style.cssText = 'background:var(--bg-2);border-radius:12px;padding:10px 12px';
      row.innerHTML = `
        <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">
          <span class="muted" style="display:grid;place-items:center">${icon(k[1])}</span>
          <span style="font-weight:800;flex:1;min-width:150px">${esc(l.title || '—')}</span>
          <span class="muted" style="font-weight:700;font-size:12.5px">
            ${kind === 'quiz' ? esc(String(l.questions || 0)) + ' سؤال'
              : kind === 'video' ? 'فيديو' : esc(String(l.page_count || 0)) + ' صفحة'}
          </span>
          ${l.is_free ? ui.badge('مجاني', 'green') : ''}
          ${ui.badge(ls[0], ls[1])}
          <span class="acts" style="display:flex;gap:6px"></span>
        </div>
        ${l.note ? `<div class="muted" style="font-weight:700;font-size:12.5px;margin-top:6px">
            ملاحظة: ${esc(l.note)}</div>` : ''}`;
      const acts = row.querySelector('.acts');
      const mk = (label, ic, cls, on) => {
        const b = document.createElement('button');
        b.className = 'btn btn-sm ' + cls;
        b.innerHTML = icon(ic) + esc(label);
        b.onclick = () => on(b);
        acts.appendChild(b);
        return b;
      };
      mk('شوف', 'eye', 'btn-ghost', (b) => preview(l, b));
      // حذفها الناشر: ما في قرار على دروسها — الحذف نهائي عنده وما بيرجع يبعتها، والاعتماد
      // ما بيوصّلها لحدا (المعلّق: «شيلها من الطابور»). مخبّاية من الإدارة: القرار بس على
      // الدرس المعلّق، وما منعلّقه
      const canDecide = !locked || (isAdminHidden(c) && l.status === 'pending');
      if (canDecide && l.status !== 'approved') mk('اعتماد', 'checkCircle', 'btn-primary', () => decideLesson(l, true, reload));
      if (canDecide && l.status !== 'rejected') mk('رفض', 'x', 'btn-danger', () => decideLesson(l, false, reload));
      host.appendChild(row);
    });

    const acts = el.querySelector('.row-acts');
    const add = (label, ic, cls, on) => {
      const b = document.createElement('button');
      b.className = 'btn btn-sm ' + cls;
      b.innerHTML = icon(ic) + esc(label);
      b.onclick = () => on(b);
      acts.appendChild(b);
      return b;
    };
    // محذوفة أو مخبّاية: لا اعتماد ولا رفض ولا أكواد (كود لدورة محذوفة بيبيع شي مو موجود).
    // إذا لسا معلّقة: «شيلها من الطابور» بلا ما ينمسح شي (وإلا المخبّاية بتضل بالرقم الأحمر
    // للأبد، والمحذوفة كمان لحد ما ينشغّل r2_delete.sql)
    if (!locked) {
      add(c.pending_count > 0 ? 'اعتماد الكل (' + c.pending_count + ')' : 'اعتماد الدورة',
        'checkCircle', 'btn-primary', () => decideCourse(c, true, reload));
      add('رفض الدورة', 'x', 'btn-danger', () => decideCourse(c, false, reload));
    } else if (queued) {
      add('شيلها من الطابور', 'inbox', 'btn-ghost', () => withdrawCourse(c, reload));
    }
    // حذفها الناشر: هون بس بترجعله (الحذف نهائي عنده) — للمالك والمدير العام
    if (deleted && !MEC.auth.can.isOpsAdmin) add('رجّعها للناشر', 'refresh', 'btn-ghost', () => restoreCourse(c, reload));
    // الأكواد بتسوى مصاري ⇒ للمالك والمدير العام بس (الأدمن ما بيشوف الزر والخادم بيرفض)
    if (c.course_status === 'approved' && !locked && !MEC.auth.can.isOpsAdmin) add('أكواد تفعيل', 'key', 'btn-ghost', () => makeCodes(c));
    if (!acts.children.length) acts.remove();

    return el;
  }

  // ───── الصفحة ─────
  async function render(host) {
    host.innerHTML = '';

    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    // عالموبايل بتلتفّ لسطر تاني بدل التمرير بالعرض (ما بيضل تبويب مخبّى)
    tabs.style.flexWrap = 'wrap';
    tabs.innerHTML = TABS.map((t) =>
      `<button class="tab ${t.key === filter ? 'active' : ''}" data-k="${t.key}">${esc(t.label)}</button>`).join('');
    host.appendChild(tabs);

    const body = document.createElement('div');
    host.appendChild(body);

    const pick = (k) => {
      filter = k;
      tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.k === k));
      reload();
    };

    async function reload() {
      const my = ++seq;
      const f = filter;
      ui.loading(body);
      let rows, moved;
      try {
        ({ rows, moved } = await fetchList(f));
      } catch (e) {
        if (my !== seq) return;
        body.innerHTML = '';
        if (isMissingFn(e)) {
          body.appendChild(ui.emptyState({
            icon: 'key',
            title: 'ناقص خطوة وحدة',
            sub: 'شغّل ملف database/update11.sql في Supabase ← SQL Editor، ثم أعد فتح الصفحة.',
          }));
        } else if (isDenied(e)) {
          body.appendChild(ui.emptyState({
            icon: 'key', title: 'لا تملك صلاحية لهذه الصفحة',
            sub: 'مراجعة المحتوى للإدارة فقط.',
          }));
        } else {
          body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر جلب الطابور', sub: MEC.humanError(e) }));
        }
        return;
      }

      if (my !== seq) return;
      body.innerHTML = '';
      MEC.reviewBadge();

      // المحذوفة انشالت من تبويب حالتها ⇒ منقول وين راحت، وإلا الإدارة بتفكّرها
      // اختفت (والرقم الأحمر ممكن لسا يعدّها قبل تحديث السيرفر)
      if (moved > 0) {
        const note = document.createElement('button');
        note.type = 'button';
        note.className = 'badge red';
        note.style.cssText = 'display:block;width:100%;text-align:right;line-height:1.8;' +
          'white-space:normal;margin-bottom:12px;cursor:pointer;border:0;font:inherit;font-weight:800';
        note.textContent = (moved === 1 ? 'في دورة من هون حذفها الناشر'
          : moved === 2 ? 'في دورتين من هون حذفهن ناشرين'
          : 'في ' + moved + (moved <= 10 ? ' دورات' : ' دورة') + ' من هون حذفها ناشرين') +
          ' — صارت بتبويب «حذفها الناشر». اكبس لتشوفها ←';
        note.onclick = () => pick('deleted');
        body.appendChild(note);
      }

      if (!rows.length) {
        body.appendChild(ui.emptyState({
          icon: 'inbox',
          title: f === 'pending' ? 'ما في شي بانتظار المراجعة'
            : f === 'deleted' ? 'ما في دورات حذفها ناشرين' : 'لا توجد نتائج',
          sub: f === 'pending' ? 'أول ما يبعت ناشر دورته للمراجعة من التطبيق رح تظهر هون.'
            : f === 'deleted' ? 'أول ما يحذف ناشر دورة بتطلع هون، ومن هون بتقدر ترجّعها إله.' : '',
        }));
        return;
      }

      const head = document.createElement('div');
      head.className = 'muted';
      head.style.cssText = 'font-weight:800;margin-bottom:12px';
      head.textContent = rows.length + (rows.length === 1 ? ' دورة' : ' دورات') +
        (f === 'deleted' ? ' حذفها ناشرين' : '');
      body.appendChild(head);

      rows.forEach((c) => body.appendChild(card(c, reload)));
    }

    tabs.querySelectorAll('.tab').forEach((b) => {
      b.onclick = () => pick(b.dataset.k);
    });

    await reload();
  }

  MEC.register('content_review', { title: 'مراجعة المحتوى', render });
})();
