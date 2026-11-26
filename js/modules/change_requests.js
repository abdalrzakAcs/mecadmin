/* طلبات التعديل — الناشر ما بيقدر يعدّل بيانات دورة واصلة للطلاب (معتمدة) على كيفه:
   تعديله بيصير طلب هون (database/update23)، ولحد ما نوافق بيضل الظاهر للطلاب متل ما هو.
   الموافقة بتطبّق التعديل بدالة واحدة بالسيرفر وبتبعت إشعار للناشر — والرفض بدّو سبب
   بيوصلو كإشعار. (الصفحة بتعرض كمان طلبات الحذف وطلبات الدروس إذا انشغّل ملف الطلبات الكامل يوماً.) */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;

  const MISSING_MSG = 'شغّل ملف database/update23 بسوبابيس أول';

  const ST = {
    pending: ['معلّق', 'amber'],
    approved: ['مقبول', 'green'],
    rejected: ['مرفوض', 'red'],
    cancelled: ['ألغاه الناشر', 'gray'],
    superseded: ['ما عاد إلو لزوم', 'gray'],
  };
  const TABS = [
    { key: 'pending', label: 'معلّقة' },
    { key: 'approved', label: 'مقبولة' },
    { key: 'rejected', label: 'مرفوضة' },
    { key: 'all', label: 'الكل' },
  ];
  // [النص، اللون، الأيقونة]
  const ACTION = { edit: ['طلب تعديل', 'blue', 'edit'], delete: ['طلب حذف', 'red', 'trash'] };
  // شو رح يصير إذا وافقنا على الحذف (بيحسبها السيرفر)
  const WILL = {
    hide: ['الدورة بتنخفى من المتجر وبيضل المشترين محتفظين', 'amber'],
    withdraw: ['عليها مشترين: بتنخفى عن الجداد وبيضل المشترين محتفظين', 'amber'],
    delete: ['ما حدا شاريها: بتنحذف نهائياً', 'red'],
  };
  // شو صار فعلاً بعد الموافقة
  const RESULT = {
    applied: 'تم تطبيق التعديل',
    deleted: 'تم الحذف نهائياً',
    withdrawn: 'تم سحبه من الجداد — بيضل عند يلي اشتروه',
    hidden: 'تم إخفاء الدورة من المتجر — بتضل عند يلي اشتروها',
  };
  const KIND = { quiz: ['اختبار', 'cap'], video: ['فيديو', 'play'], file: ['ملف', 'file'] };
  // الدورة «العامة» بتنكتب free (كانت تطلع حرفياً)
  const TARGET_KIND = { university: 'جامعة', school: 'مدرسة', free: 'عامة' };
  const CTYPE = { pdf: 'ملف بي دي إف', 'application/pdf': 'ملف بي دي إف', video: 'فيديو', quiz: 'اختبار', html: 'صفحة' };

  // أسماء الحقول بالعربي — بنفس ترتيب العرض
  const COURSE_FIELDS = [
    ['title', 'الاسم'], ['description', 'الوصف'], ['price', 'السعر'], ['cover_url', 'الغلاف'],
    ['target_kind', 'نوع الربط'], ['target_university_id', 'الجامعة'], ['target_faculty_id', 'الكلية'],
    ['target_year_id', 'السنة'], ['target_subject_id', 'المادة المربوطة'],
    ['subject_label', 'اسم المادة'], ['stage_label', 'المرحلة'], ['contact_phone', 'رقم التواصل'],
  ];
  const LESSON_FIELDS = [
    ['title', 'العنوان'], ['description', 'الوصف'], ['url', 'المحتوى'], ['kind', 'النوع'],
    ['is_free', 'مجاني؟'], ['price', 'السعر'], ['page_count', 'عدد الصفحات'],
    ['source_name', 'اسم الملف الأصلي'], ['content_type', 'صيغة المحتوى'], ['job_id', 'طلب التنسيق'],
  ];
  const URL_LABEL = { quiz: 'الأسئلة', video: 'الفيديو', file: 'الملف' };

  // معرّفات شجرة الربط ← أسماء (منجيبها مرة وحدة لكل الطلبات)
  const REF = {
    target_university_id: ['universities', 'id,name'],
    target_faculty_id: ['faculties', 'id,name'],
    target_year_id: ['years', 'id,name,year_number'],
    target_subject_id: ['subjects', 'id,name'],
  };
  const names = {};   // 'subjects:12' ← 'تشريح ١'

  let filter = 'pending';

  // الدالة غير موجودة = ملف update23 لسا ما تشغّل
  const isMissingFn = (e) => /PGRST202|could not find the function/i.test(
    ((e && (e.message || '')) + ' ' + (e && e.code || '')));
  const isDenied = (e) => /42501|صلاحية|permission denied/i.test(
    ((e && (e.message || '')) + ' ' + (e && e.code || '')));

  const kindOf = (k) => (k === 'quiz' ? 'quiz' : k === 'video' ? 'video' : 'file');
  const obj = (v) => {
    if (v && typeof v === 'object') return v;
    if (typeof v === 'string') { try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : {}; } catch (e) { /* فاضي */ } }
    return {};
  };
  const ltr = (s) => `<span dir="ltr" style="direction:ltr;unicode-bidi:isolate;display:inline-block">${esc(s)}</span>`;
  // أيقونة بحجم ثابت (برّات الأزرار ما في قاعدة بالستايل بتحدّد حجمها)
  const ico = (name, px) => icon(name).replace('<svg ', `<svg style="width:${px}px;height:${px}px;flex:none" `);
  // صندوق ملاحظة ملوّن بعرض البطاقة (ألوان .badge بس بشكل مستطيل وبينلفّ النص)
  const note = (color, ic, html) => `<div class="badge ${color}" style="display:flex;align-items:flex-start;gap:8px;
      border-radius:12px;padding:10px 12px;margin-top:12px;font-size:13px;line-height:1.8;white-space:normal">
      ${ic ? ico(ic, 17) : ''}<span>${html}</span></div>`;
  const blank = (v) => v === null || v === undefined || v === '';
  const ts = (d) => { const t = Date.parse(d); return isNaN(t) ? 0 : t; };
  // نص ثابت لقيمة JSON بمفاتيح مرتّبة — لنعرف إذا الطلب تغيّر فعلاً
  // (updated_at ما بينفع: الدمج بالسيرفر بيحدّثه حتى لو ما تغيّر شي)
  const stable = (v) => {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
    }
    return JSON.stringify(v === undefined ? null : v);
  };

  // ───── الرقم الأحمر على القائمة الجانبية ─────
  let lastCount = null, pollTimer = null, fnMissing = false;
  MEC.changeRequestsBadge = async function () {
    if (fnMissing) return;
    if (MEC.auth && MEC.auth.can && !MEC.auth.can.canModerate) return;
    try {
      const { data, error } = await db.rpc('admin_change_requests_count');
      if (error) {
        if (isMissingFn(error)) { fnMissing = true; if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }
        return;
      }
      const n = Number(data || 0);
      // طلب جديد وصل واللوحة مفتوحة ← تنبيه صغير بأي صفحة (أول عدّ بعد الدخول بلا تنبيه)
      if (lastCount != null && n > lastCount) ui.toast('وصل طلب تعديل دورة جديد ✏️', 'info', 6000);
      lastCount = n;
      MEC.setBadge('change_requests', lastCount);
    } catch (e) { /* صامت */ }
    // تحديث خفيف كل دقيقتين (والتبويب ظاهر بس) — الطلبات بتوصل من التطبيق بأي وقت
    if (!pollTimer && !fnMissing) {
      pollTimer = setInterval(() => { if (!document.hidden) MEC.changeRequestsBadge(); }, 120000);
    }
  };
  // القائمة الجانبية بتنرسم من جديد مع كل تنقّل وبترجع الأرقام مخفية ← منرجّع رقمنا
  window.addEventListener('hashchange', () => setTimeout(() => {
    if (lastCount != null) MEC.setBadge('change_requests', lastCount);
  }, 0));

  async function fetchList(status) {
    const { data, error } = await db.rpc('admin_change_requests', { p_status: status || filter });
    if (error) throw error;
    if (Array.isArray(data)) return data;
    if (data && data.success === false) throw new Error(data.message || 'ما زبط');
    return (data && data.items) || [];
  }

  async function loadNames(rows) {
    const want = {};
    rows.forEach((r) => [r.changes, r.before].forEach((o) => {
      Object.keys(REF).forEach((k) => {
        const v = o && o[k];
        if (blank(v)) return;
        const t = REF[k][0];
        if (names[t + ':' + v] !== undefined) return;
        (want[k] = want[k] || new Set()).add(String(v));
      });
    }));
    await Promise.all(Object.keys(want).map(async (k) => {
      const [t, cols] = REF[k];
      try {
        const { data, error } = await db.from(t).select(cols).in('id', Array.from(want[k]));
        if (error) return;
        (data || []).forEach((x) => {
          names[t + ':' + x.id] = x.name || (x.year_number ? 'سنة ' + x.year_number : '');
        });
      } catch (e) { /* الاسم اختياري — بيضل الرقم */ }
    }));
  }

  // ───── معاينة المحتوى (ملف / فيديو / اختبار) ─────
  // الملف: مسار بمخزن pdfs ← رابط موقّع لساعة. «upload:» = مخزن publisher_uploads.
  // الفيديو: رابط مباشر بينفتح بتبويب. الاختبار: الأسئلة بنافذة.
  async function openContent(kind, url, title, btn) {
    url = String(url || '').trim();
    if (!url) { ui.toast('ما في محتوى.', 'error'); return; }
    if (kind === 'quiz') { showQuiz(url, title); return; }
    if (/^https?:\/\//i.test(url)) { window.open(url, '_blank', 'noopener'); return; }
    const up = /^upload:/i.test(url);
    // أي رابط بنوع تاني (مثلاً javascript:) ما منفتحه أبداً
    if (!up && /^[a-z][a-z0-9+.-]*:/i.test(url)) { ui.toast('رابط مو مفهوم — ما منفتحه من هون.', 'error'); return; }
    if (kind === 'video' && !up) { ui.toast('هالفيديو بينفتح من التطبيق بس.', 'error'); return; }
    if (btn) btn.disabled = true;
    try {
      const bucket = up ? 'publisher_uploads' : 'pdfs';
      const path = up ? url.slice('upload:'.length) : url;
      const { data, error } = await db.storage.from(bucket).createSignedUrl(path, 3600);
      if (error) throw error;
      window.open(data.signedUrl, '_blank', 'noopener');
    } catch (e) {
      ui.toast(/not.?found/i.test((e && e.message) || '')
        ? 'الملف مو موجود بالمخزن.'
        : MEC.humanError(e), 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function getQuiz(id) {
    const { data, error } = await db.rpc('publisher_quiz_get', { p_quiz_id: id });
    if (error || !data || data.success === false) {
      throw new Error((data && data.message) || MEC.humanError(error) || 'ما قدرنا نجيب الأسئلة');
    }
    return data.questions || [];
  }

  // سؤال واحد — مع تعليم الإجابة الصحيحة
  function qHtml(q, i, tag, extra) {
    return `
      <div style="background:var(--bg-2);border-radius:12px;padding:12px;margin-bottom:10px">
        <div style="display:flex;gap:8px;align-items:flex-start">
          <div style="font-weight:900;line-height:1.8;flex:1">${i + 1}. ${esc(q.question || '')}</div>
          ${tag || ''}
        </div>
        <div style="margin-top:8px;display:grid;gap:5px">
          ${(q.options || []).map((o, k) => `
            <div style="display:flex;align-items:center;gap:7px;font-weight:700;font-size:13px;
                        color:${k === q.correct_index ? 'var(--green-deep,#059669)' : 'var(--text-2)'}">
              <span>${k === q.correct_index ? '✔' : '○'}</span><span>${esc(String(o))}</span>
            </div>`).join('')}
        </div>
        ${q.hint ? `<div class="muted" style="margin-top:8px;font-weight:700;font-size:12.5px">
            تلميح: ${esc(q.hint)}</div>` : ''}
        ${extra || ''}
      </div>`;
  }

  async function showQuiz(id, title) {
    const box = document.createElement('div');
    box.innerHTML = '<div class="muted" style="font-weight:700">جاري التحميل…</div>';
    const m = ui.modal({ title: 'أسئلة: ' + (title || ''), body: box, size: 'lg' });
    let qs;
    try { qs = await getQuiz(id); } catch (e) {
      box.innerHTML = '<div class="badge red">' + esc(e.message) + '</div>';
      return m;
    }
    box.innerHTML = qs.length ? qs.map((q, i) => qHtml(q, i)).join('')
      : '<div class="badge red">الاختبار بلا أسئلة.</div>';
    return m;
  }

  // مقارنة نسختين من الاختبار: شو انضاف، شو تعدّل، شو انشال (المطابقة بنص السؤال)
  const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const sameQ = (a, b) => JSON.stringify((a.options || []).map(norm)) === JSON.stringify((b.options || []).map(norm))
    && Number(a.correct_index) === Number(b.correct_index) && norm(a.hint) === norm(b.hint);

  async function compareQuiz(oldId, newId, title) {
    const box = document.createElement('div');
    box.innerHTML = '<div class="muted" style="font-weight:700">جاري التحميل…</div>';
    const m = ui.modal({ title: 'مقارنة الأسئلة: ' + (title || ''), body: box, size: 'lg' });
    let oldQs, newQs;
    try { [oldQs, newQs] = await Promise.all([getQuiz(oldId), getQuiz(newId)]); } catch (e) {
      box.innerHTML = '<div class="badge red">' + esc(e.message) + '</div>';
      return m;
    }
    const pool = new Map();
    oldQs.forEach((q) => { const k = norm(q.question); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(q); });
    let added = 0, changed = 0, same = 0;
    const items = newQs.map((q) => {
      const list = pool.get(norm(q.question));
      const old = list && list.length ? list.shift() : null;
      if (!old) { added++; return { q, st: 'new' }; }
      if (!sameQ(q, old)) { changed++; return { q, st: 'changed', old }; }
      same++; return { q, st: 'same' };
    });
    const removed = [];
    pool.forEach((list) => list.forEach((q) => removed.push(q)));

    const oldOpts = (o) => `
      <div class="muted" style="margin-top:8px;font-weight:800;font-size:12px">قبل التعديل:</div>
      <div style="display:grid;gap:3px;margin-top:4px">
        ${(o.options || []).map((x, k) => `<div class="muted" style="font-weight:700;font-size:12.5px">
          ${k === o.correct_index ? '✔' : '○'} ${esc(String(x))}</div>`).join('')}
        ${norm(o.hint) ? `<div class="muted" style="font-weight:700;font-size:12px">تلميح: ${esc(o.hint)}</div>` : ''}
      </div>`;

    box.innerHTML = `
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
        ${ui.badge('جديد: ' + added, 'green')} ${ui.badge('معدّل: ' + changed, 'amber')}
        ${ui.badge('انشال: ' + removed.length, 'red')} ${ui.badge('ما تغيّر: ' + same, 'gray')}
        <span class="muted" style="font-weight:800;font-size:12.5px;align-self:center">
          (القديم ${oldQs.length} سؤال ← الجديد ${newQs.length} سؤال)</span>
      </div>
      ${same ? `<label class="row" style="cursor:pointer;font-weight:700;font-size:13px;margin-bottom:10px;gap:6px">
        <input type="checkbox" data-show-same style="width:16px;height:16px;accent-color:var(--brand)">
        اعرض الأسئلة يلي ما تغيّرت كمان</label>` : ''}
      <div data-list></div>
      ${removed.length ? `<div style="font-weight:900;margin:14px 0 8px">أسئلة انشالت (${removed.length})</div>
        ${removed.map((q, i) => qHtml(q, i, ui.badge('انشال', 'red'))).join('')}` : ''}`;

    const list = box.querySelector('[data-list]');
    const draw = (showSame) => {
      const html = items.map((it, i) => {
        if (it.st === 'same' && !showSame) return '';
        if (it.st === 'new') return qHtml(it.q, i, ui.badge('جديد', 'green'));
        if (it.st === 'changed') return qHtml(it.q, i, ui.badge('معدّل', 'amber'), oldOpts(it.old));
        return qHtml(it.q, i, ui.badge('ما تغيّر', 'gray'));
      }).join('');
      list.innerHTML = html || '<div class="muted" style="font-weight:700">ما في أسئلة جديدة أو معدّلة.</div>';
    };
    draw(false);
    const cb = box.querySelector('[data-show-same]');
    if (cb) cb.onchange = () => draw(cb.checked);
    return m;
  }

  // متاح لباقي اللوحات إذا حبّت تستعمل نفس المعاينة
  MEC.lessonPreview = { open: openContent, quiz: showQuiz, compareQuiz };

  // ───── تنسيق القيم ─────
  // نوع المحتوى لكل جهة: القديم من before والجديد من changes (إذا النوع نفسه تغيّر)
  function kindFor(r, side) {
    const b = obj(r.before), c = obj(r.changes);
    return kindOf(side === 'old' ? (b.kind || r.lesson_kind) : (c.kind || r.lesson_kind));
  }

  function urlCell(r, side) {
    const kind = kindFor(r, side);
    const n = side === 'old' ? r.old_question_count : r.new_question_count;
    const info = kind === 'quiz' ? (blank(n) ? 'اختبار' : esc(fmt.num(n)) + ' سؤال') : KIND[kind][0];
    return `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      <span style="font-weight:800">${info}</span>
      <button class="btn btn-sm btn-ghost" data-open="${side}">${icon('eye')}${side === 'old' ? 'افتح القديم' : 'افتح الجديد'}</button>
    </div>`;
  }

  function valHtml(key, v, r, side) {
    if (key === 'url' && r.target === 'lesson') return blank(v) ? '<span class="muted">—</span>' : urlCell(r, side);
    if (blank(v)) return '<span class="muted">—</span>';
    switch (key) {
      case 'price': {
        const n = Number(v);
        if (!isFinite(n)) return esc(v);
        if (n <= 0) return r.target === 'course' ? 'مجانية' : 'بلا سعر لحالو';
        return esc(fmt.money(n));
      }
      case 'is_free': return (v === true || v === 'true') ? ui.badge('مجاني', 'green') : ui.badge('مدفوع', 'gray');
      case 'kind': return esc(KIND[v] ? KIND[v][0] : v);
      case 'target_kind': return esc(TARGET_KIND[v] || v);
      case 'page_count': return esc(fmt.num(v)) + ' صفحة';
      case 'contact_phone': return ltr(v);
      case 'job_id': return ltr(String(v).slice(0, 8));
      case 'content_type': return CTYPE[String(v).toLowerCase()] ? esc(CTYPE[String(v).toLowerCase()]) : ltr(v);
      case 'description':
        return `<div style="white-space:pre-wrap;line-height:1.8;max-height:180px;overflow:auto">${esc(v)}</div>`;
      case 'cover_url':
        return /^https?:\/\//i.test(String(v))
          ? `<a href="${esc(v)}" target="_blank" rel="noopener"><img src="${esc(v)}" alt="" loading="lazy"
               onerror="this.replaceWith(document.createTextNode('الصورة ما انفتحت — اضغط لتفتح الرابط'))"
               style="width:110px;height:70px;object-fit:cover;border-radius:10px;border:1px solid var(--border)"></a>`
          : ltr(v);
      default:
        if (REF[key]) {
          const nm = names[REF[key][0] + ':' + v];
          return nm ? esc(nm) : ltr('#' + v);
        }
        return esc(v);
    }
  }

  // نفس القيمة كنص عادي (لسجل النشاط)
  function valText(key, v, r, side) {
    if (blank(v)) return '—';
    if (key === 'url') {
      const kind = kindFor(r, side);
      const n = side === 'old' ? r.old_question_count : r.new_question_count;
      return kind === 'quiz' && !blank(n) ? n + ' سؤال' : (side === 'old' ? 'المحتوى القديم' : 'محتوى جديد');
    }
    if (key === 'price') { const n = Number(v); return n > 0 ? fmt.money(n) : (r.target === 'course' ? 'مجانية' : 'بلا سعر لحالو'); }
    if (key === 'is_free') return (v === true || v === 'true') ? 'مجاني' : 'مدفوع';
    if (key === 'kind') return KIND[v] ? KIND[v][0] : String(v);
    if (key === 'target_kind') return TARGET_KIND[v] || String(v);
    if (key === 'content_type') return CTYPE[String(v).toLowerCase()] || String(v);
    if (key === 'cover_url') return side === 'old' ? 'الغلاف القديم' : 'غلاف جديد';
    if (REF[key]) return names[REF[key][0] + ':' + v] || ('#' + v);
    const s = String(v).replace(/\s+/g, ' ').trim();
    return s.length > 60 ? s.slice(0, 60) + '…' : s;
  }

  // صفوف «قبل/بعد» بترتيب ثابت (وأي مفتاح غريب بآخر الجدول)
  function diffRows(r) {
    const c = obj(r.changes), b = obj(r.before);
    const fields = r.target === 'course' ? COURSE_FIELDS : LESSON_FIELDS;
    const known = new Set(fields.map((f) => f[0]));
    const keys = fields.map((f) => f[0]).filter((k) => k in c)
      .concat(Object.keys(c).filter((k) => !known.has(k)));
    const label = (k) => {
      if (k === 'url' && r.target === 'lesson') return URL_LABEL[kindFor(r, 'new')] || 'المحتوى';
      const f = fields.find((x) => x[0] === k);
      return f ? f[1] : k;
    };
    return keys.map((k) => ({ key: k, label: label(k), before: b[k], after: c[k] }));
  }

  function itemTitle(r) {
    return r.target === 'lesson' ? (r.lesson_title || 'درس انحذف') : (r.course_title || 'دورة');
  }

  function logDetails(r, extra) {
    const act = ACTION[r.action] ? ACTION[r.action][0] : r.action;
    const where = r.target === 'lesson' ? ' — ' + (r.course_title || '') : ' (الدورة كلها)';
    return Object.assign({
      label: act + ': ' + itemTitle(r) + where,
      target: r.target, action: r.action,
      course_id: r.course_id, lesson_id: r.lesson_id || null,
      publisher: r.publisher_name || '',
      changes: r.action === 'edit'
        ? diffRows(r).map((d) => d.label + ': ' + valText(d.key, d.before, r, 'old') + ' ← ' + valText(d.key, d.after, r, 'new'))
        : [],
    }, extra || {});
  }

  // ───── القرارات ─────
  function approveMessage(r) {
    const t = '«' + itemTitle(r) + '»';
    if (r.action === 'edit') {
      return 'رح نطبّق التعديل على ' + t + ' ويوصل للطلاب فوراً' +
        (r.target === 'lesson' && 'url' in obj(r.changes) ? '، ويلي اشتروا الدرس بيوصلهم إشعار إنو المحتوى تحدّث.'
          : '، وبيوصل الناشر إشعار بالموافقة.');
    }
    if (r.target === 'course' || r.will === 'hide') {
      return 'رح نخفي الدورة ' + t + ' من المتجر وما حدا جديد بيقدر يشتريها، ويلي اشتروها بيضل عندهم.';
    }
    if (r.will === 'withdraw') {
      return 'رح نسحب الدرس ' + t + ' من الطلاب الجداد، ويلي اشتروه بيضل عندهم.';
    }
    return 'رح نحذف الدرس ' + t + ' نهائياً — ما حدا شاريه. هالشي ما بيرجع.';
  }

  async function approve(r, btn, reload) {
    const ok = await ui.confirm({
      title: r.action === 'edit' ? 'الموافقة على التعديل' : 'الموافقة على الحذف',
      message: approveMessage(r),
      okLabel: 'وافق',
      danger: r.action === 'delete',
    });
    if (!ok) return;
    btn.disabled = true;
    try {
      // الناشر ممكن يكون زاد على طلبه أو لغاه وإنت عم تقرا (الطلبات بتندمج بنفس الصف) ←
      // منتأكّد إنو يلي رح نوافق عليه هو نفسه يلي شفناه
      const fresh = (await fetchList('pending')).find((x) => String(x.id) === String(r.id));
      if (!fresh) { ui.toast('هالطلب ما عاد معلّق.', 'error'); reload(); return; }
      if (stable(obj(fresh.changes)) !== stable(obj(r.changes))) {
        ui.toast('الناشر عدّل هالطلب هلّق — راجع التعديل الجديد قبل ما توافق.', 'error', 6000);
        reload();
        return;
      }
      const { data, error } = await db.rpc('admin_decide_change_request',
        { p_id: r.id, p_approve: true, p_note: '' });
      if (error) throw error;
      if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); return; }
      ui.toast((data && data.message) || 'تم قبول الطلب ✅', 'success');
      const result = (data && data.result) || '';
      MEC.log('approve', 'change_request', r.id, logDetails(r, { result, note: RESULT[result] || '' }));
      reload();
    } catch (e) {
      ui.toast(isMissingFn(e) ? MISSING_MSG : MEC.humanError(e), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function reject(r, reload) {
    const courseEdit = r.target === 'course' && r.action === 'edit';
    ui.openForm({
      title: 'رفض: ' + itemTitle(r),
      submitLabel: 'رفض الطلب',
      fields: [{
        name: 'reason', label: 'سبب الرفض', type: 'textarea', full: true, required: true,
        placeholder: 'يوصل للناشر كإشعار — اكتبه واضح ليعرف ليش…',
        hint: courseEdit
          ? 'بيوصله: تم رفض تعديلات دورة «' + itemTitle(r) + '» بسبب: "…". الدورة بقيت ظاهرة للطلاب بنسختها السابقة، وفيك تعدّل وتبعت من جديد.'
          : undefined,
      }],
      onSubmit: async (v, close) => {
        const note = String(v.reason || '').trim();
        if (note.length < 2) { ui.toast('اكتب سبب الرفض.', 'error'); throw new Error('reason'); }
        const { data, error } = await db.rpc('admin_decide_change_request',
          { p_id: r.id, p_approve: false, p_note: note });
        if (error) { ui.toast(isMissingFn(error) ? MISSING_MSG : MEC.humanError(error), 'error'); throw error; }
        if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); throw new Error('fail'); }
        ui.toast((data && data.message) || 'تم رفض الطلب', 'success');
        MEC.log('reject', 'change_request', r.id, logDetails(r, { reason: note, note: 'السبب: ' + note }));
        close();
        reload();
      },
    });
  }

  // ───── بطاقة طلب ─────
  function reqCard(r, reload) {
    const st = ST[r.status] || [r.status || '—', 'gray'];
    const act = ACTION[r.action] || [r.action || '—', 'gray', 'edit'];
    const isLesson = r.target === 'lesson';
    const kind = isLesson ? kindOf(r.lesson_kind) : null;
    const changes = obj(r.changes), before = obj(r.before);
    const quizSwap = isLesson && r.action === 'edit' && kindFor(r, 'old') === 'quiz' && kindFor(r, 'new') === 'quiz'
      && !blank(before.url) && !blank(changes.url);
    const will = r.action === 'delete' ? WILL[r.will || (isLesson ? '' : 'hide')] : null;
    const updated = ts(r.updated_at) - ts(r.created_at) > 60000;

    const el = document.createElement('div');
    el.className = 'card pad';
    el.dataset.id = r.id;
    el.style.cssText = 'margin-bottom:12px;animation:fade-up .3s ease both';
    el.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap">
        <div style="width:42px;height:42px;border-radius:12px;background:var(--brand-soft);
                    color:var(--brand-deep);display:grid;place-items:center;flex:none">
          ${ico(isLesson ? KIND[kind][1] : 'book', 22)}</div>
        <div style="flex:1;min-width:200px">
          <div style="font-weight:900;font-size:15px">${esc(itemTitle(r))}
            <span class="muted" style="font-weight:800;font-size:12.5px">
              · ${isLesson ? esc(KIND[kind][0]) : 'الدورة كلها'}</span>
          </div>
          <div class="muted" style="font-weight:700;font-size:12.5px;margin-top:3px;line-height:1.9">
            ${isLesson ? 'الدورة: ' + esc(r.course_title || '—') + '<br>' : ''}
            الناشر: ${esc(r.publisher_name || '—')}
            ${r.requested_by_name ? ' · طلبه: ' + esc(r.requested_by_name) : ''}
            · <span title="${esc(fmt.dateTime(r.created_at))}">وصل ${esc(fmt.ago(r.created_at))}</span>
            ${updated && r.status === 'pending' ? ' · <span title="' + esc(fmt.dateTime(r.updated_at)) + '">الناشر زاد عليه ' + esc(fmt.ago(r.updated_at)) + '</span>' : ''}
            ${r.decided_at ? ' · <span title="' + esc(fmt.dateTime(r.decided_at)) + '">تم البتّ فيه ' + esc(fmt.ago(r.decided_at)) + '</span>' : ''}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          ${ui.badge(act[0], act[1])} ${ui.badge(st[0], st[1])}
        </div>
      </div>

      ${r.reason ? `<div style="margin-top:12px;background:var(--bg-2);border-radius:12px;padding:10px 12px;
          font-weight:700;line-height:1.8;font-size:13.5px;color:var(--text-2)"><b>سبب الناشر:</b>
          <span style="white-space:pre-wrap">${esc(r.reason)}</span></div>` : ''}

      ${will && r.status === 'pending' ? note(will[1], will[1] === 'red' ? 'alert' : 'eye',
          esc(will[0]) + (Number(r.buyers_count || 0) > 0 ? ' · ' + esc(fmt.num(r.buyers_count)) + ' مشتري' : '')) : ''}

      <div data-diff></div>

      ${r.status === 'approved' && r.result ? note('green', 'checkCircle', esc(RESULT[r.result] || r.result)) : ''}
      ${r.status === 'rejected' && r.admin_note ? note('red', 'x', 'سبب الرفض: ' + esc(r.admin_note)) : ''}
      ${r.status === 'superseded' ? `<div class="muted" style="margin-top:10px;font-weight:700;font-size:12.5px">
          ${r.target === 'course' ? 'الدورة محذوفة أو ما عادت معتمدة، فما عاد في داعي لهالطلب.'
            : 'تم قبول طلب حذف لنفس المحتوى، فما عاد في داعي لهالطلب.'}</div>` : ''}
      ${r.status === 'cancelled' ? `<div class="muted" style="margin-top:10px;font-weight:700;font-size:12.5px">
          الناشر لغى هالطلب بنفسه.</div>` : ''}

      <div class="row-acts" style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"></div>`;

    // جدول «قبل/بعد» للتعديلات
    if (r.action === 'edit') {
      const host = el.querySelector('[data-diff]');
      const rows = diffRows(r);
      host.style.marginTop = '12px';
      if (!rows.length) {
        host.innerHTML = '<div class="muted" style="font-weight:700;font-size:13px">ما في تغييرات بهالطلب.</div>';
      } else {
        const tbl = ui.table({
          columns: [
            { key: 'label', label: 'الحقل', width: '20%', render: (d) => `<b>${esc(d.label)}</b>` },
            { key: 'before', label: 'قبل', render: (d) => `<div class="muted" style="font-weight:700">${valHtml(d.key, d.before, r, 'old')}</div>` },
            { key: 'after', label: 'بعد', render: (d) => `<div style="font-weight:800;color:var(--text)">${valHtml(d.key, d.after, r, 'new')}</div>` },
          ],
          rows,
        });
        host.appendChild(tbl);
        tbl.querySelectorAll('[data-open]').forEach((b) => {
          const side = b.dataset.open;
          b.onclick = () => openContent(kindFor(r, side), side === 'old' ? before.url : changes.url,
            itemTitle(r) + (side === 'old' ? ' (القديم)' : ' (الجديد)'), b);
        });
      }
    }

    const acts = el.querySelector('.row-acts');
    const add = (label, ic, cls, on) => {
      const b = document.createElement('button');
      b.className = 'btn btn-sm ' + cls;
      b.innerHTML = icon(ic) + esc(label);
      b.onclick = () => on(b);
      acts.appendChild(b);
      return b;
    };
    if (isLesson && !blank(r.live_url)) {
      add(r.action === 'edit' ? 'شوف الدرس هلّق' : 'شوف الدرس', 'eye', 'btn-ghost',
        (b) => openContent(kind, r.live_url, itemTitle(r), b));
    }
    if (quizSwap) {
      add('قارن الأسئلة', 'layers', 'btn-ghost', () => compareQuiz(before.url, changes.url, itemTitle(r)));
    }
    if (r.status === 'pending') {
      add('وافق', 'checkCircle', 'btn-primary', (b) => approve(r, b, reload));
      add('ارفض', 'x', 'btn-danger', () => reject(r, reload));
    }
    if (!acts.children.length) acts.remove();

    return el;
  }

  // ───── الصفحة ─────
  async function render(host) {
    host.innerHTML = '';

    const intro = document.createElement('div');
    intro.className = 'muted';
    intro.style.cssText = 'font-weight:700;font-size:13px;line-height:1.8;margin-bottom:12px';
    intro.textContent = 'لما ناشر يعدّل بيانات دورة معتمدة (الاسم، الوصف، السعر، الغلاف، الربط، هاتف التواصل) ' +
      'بيوصل تعديله لهون كطلب، ولحد ما توافق بيضل الظاهر للطلاب متل ما هو. الدورات الجديدة بتضل بـ«مراجعة المحتوى».';
    host.appendChild(intro);

    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.innerHTML = TABS.map((t) =>
      `<button class="tab ${t.key === filter ? 'active' : ''}" data-k="${t.key}">${esc(t.label)}</button>`).join('');
    host.appendChild(tabs);

    const body = document.createElement('div');
    host.appendChild(body);

    // quiet = تحديث بعد قرار: بلا دوّامة تحميل، والصفحة بتضل بمكانها
    async function reload(opts) {
      const quiet = !!(opts && opts.quiet === true) && body.children.length > 0;
      const keepY = quiet ? window.scrollY : 0;
      if (!quiet) ui.loading(body);
      let rows;
      try {
        rows = await fetchList();
        fnMissing = false;
      } catch (e) {
        body.innerHTML = '';
        if (isMissingFn(e)) {
          body.appendChild(ui.emptyState({
            icon: 'key',
            title: 'ناقص خطوة وحدة',
            sub: MISSING_MSG + '، وبعدين افتح الصفحة من جديد. ' +
              'لحد ما ينشغّل، تعديلات الدورات المعتمدة بترجّعها لـ«مراجعة المحتوى».',
          }));
        } else if (isDenied(e)) {
          body.appendChild(ui.emptyState({
            icon: 'key', title: 'لا تملك صلاحية لهذه الصفحة',
            sub: 'طلبات التعديل للإدارة بس.',
          }));
        } else {
          body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر جلب الطلبات', sub: MEC.humanError(e) }));
        }
        return;
      }

      // بتبويب «الكل»: المعلّق قبل المبتوت فيه (وباقي الترتيب متل ما جا من السيرفر)
      if (filter === 'all') {
        rows = rows.map((r, i) => [r, i])
          .sort((a, b) => ((b[0].status === 'pending') - (a[0].status === 'pending')) || (a[1] - b[1]))
          .map((x) => x[0]);
      }
      await loadNames(rows);

      body.innerHTML = '';
      MEC.changeRequestsBadge();

      if (!rows.length) {
        body.appendChild(ui.emptyState({
          icon: 'inbox',
          title: filter === 'pending' ? 'ما في طلبات معلّقة' : 'لا توجد نتائج',
          sub: filter === 'pending'
            ? 'أول ما يعدّل ناشر بيانات دورة معتمدة رح يظهر طلبه هون.' : '',
        }));
        return;
      }

      const head = document.createElement('div');
      head.className = 'muted';
      head.style.cssText = 'font-weight:800;margin-bottom:12px';
      head.textContent = rows.length + (rows.length === 1 ? ' طلب' : ' طلبات') +
        (filter === 'pending' ? ' — الأقدم أول' : '');
      body.appendChild(head);

      rows.forEach((r) => body.appendChild(reqCard(r, () => reload({ quiet: true }))));
      if (quiet) { try { window.scrollTo(0, keepY); } catch (e) { /* عادي */ } }
    }

    MEC.changeRequestsReload = (opts) => { if (body.isConnected) reload(opts); };

    tabs.querySelectorAll('.tab').forEach((b) => {
      b.onclick = () => {
        filter = b.dataset.k;
        tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
        reload();   // (بلا وسائط: حدث الضغطة ما لازم يوصل للدالة)
      };
    });

    await reload();
  }

  MEC.register('change_requests', { title: 'طلبات التعديل', render });
})();
