/* طلبات الشراء بشام كاش — الطالب حوّل ورفع الإيصال، وهنا التحقق والتفعيل.
   الموافقة تفتح الدورة للطالب فوراً + تسجّل البيعة وتكرّد محفظة الناشر
   + توصل الإشعارات للطرفين تلقائياً (كل هذا بدالة واحدة بالسيرفر).
   الطالب بيقدر يشتري ملف/فيديو/اختبار لحالو كمان (lesson_id): الموافقة بتفتح هالدرس بس. */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;

  const ST = {
    pending: ['بانتظار التحقق', 'amber'],
    approved: ['مفعّل', 'green'],
    rejected: ['مرفوض', 'red'],
    refunded: ['مُرجَع', 'gray'],   // شراء انقبل إرجاعه من «طلبات الإرجاع»
  };
  const TABS = [
    { key: 'pending', label: 'بانتظار التحقق' },
    { key: 'approved', label: 'المفعّلة' },
    { key: 'rejected', label: 'المرفوضة' },
    { key: 'all', label: 'الكل' },
  ];

  let filter = 'pending';

  const isMissingFn = (e) => /PGRST202|could not find the function/i.test(
    ((e && (e.message || '')) + ' ' + (e && e.code || '')));
  const isDenied = (e) => /42501|صلاحية|permission denied/i.test(
    ((e && (e.message || '')) + ' ' + (e && e.code || '')));

  MEC.purchasesBadge = async function () {
    try {
      const { data, error } = await db.rpc('admin_pending_purchases_count');
      if (error) return;
      MEC.setBadge('purchases', Number(data || 0));
    } catch (e) { /* صامت */ }
  };

  // الإيصال: الصورة بتتكبّر فوق الصفحة، والـPDF بينفتح بتبويب (MEC.receipts بملف purchase_alerts.js)
  async function openReceipt(path, btn) {
    if (!path) return;
    btn.disabled = true;
    try {
      if (MEC.receipts) { await MEC.receipts.open(path); return; }
      const { data, error } = await db.storage.from('receipts').createSignedUrl(path, 3600);
      if (error) throw error;
      window.open(data.signedUrl, '_blank', 'noopener');
    } catch (e) {
      ui.toast(MEC.humanError(e), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  // الأحدث أولاً — والمعلّق قبل المبتوت فيه (بتبويب «الكل»)
  const ts = (d) => { const t = Date.parse(d); return isNaN(t) ? 0 : t; };
  function newestFirst(rows) {
    return rows.slice().sort((a, b) =>
      ((b.status === 'pending') - (a.status === 'pending')) || (ts(b.created_at) - ts(a.created_at)));
  }

  // dup = نفس الطالب عندو طلب معلّق تاني على نفس الدورة (محسوب بـ reload)
  function reqCard(r, reload, dup) {
    const st = ST[r.status] || [r.status, 'gray'];
    const el = document.createElement('div');
    el.className = 'card pad';
    el.dataset.id = r.id;
    el.style.cssText = 'margin-bottom:12px;animation:fade-up .3s ease both';
    // صورة الإشعار (الدليل) ظاهرة عالبطاقة مباشرة — وإذا ما في صورة بتضل الأيقونة
    const showThumb = !!(r.receipt_path && MEC.receipts);
    // شراء ملف لحالو: اسم الملف + نوعه (الملف/الفيديو/الاختبار من السيرفر بعد update23؛ قبلها «درس لحالو» بس)
    const isItem = !!r.lesson_id;
    const kw = r.lesson_kind || (r.lesson_title ? 'الملف' : 'الدرس');
    const kShort = kw.replace(/^ال/, '');
    const titleHtml = !isItem ? esc(r.course_title || 'دورة')
      : r.lesson_title ? '«' + esc(r.lesson_title) + '» ' + ui.badge(kShort + ' لحالو', 'blue')
      : esc('درس لحالو');
    // تحذيرات الدفع المزدوج (عرض بس — القرار للموظف)
    const warns = [];
    if (r.status === 'pending') {
      if (isItem && r.lesson_is_free === true) warns.push(ui.badge('صار مجاني — تأكّد قبل ما توافق', 'red'));
      if (r.buyer_owns_course === true) {
        warns.push(ui.badge(isItem ? 'عنده الدورة كاملة أصلاً — تأكّد قبل ما توافق'
          : 'عنده الدورة مفتوحة أصلاً — تأكّد قبل ما توافق', 'red'));
      }
      if (isItem && r.buyer_owns_lesson === true) warns.push(ui.badge('عنده هال' + kShort + ' أصلاً — تأكّد قبل ما توافق', 'red'));
      if (dup) warns.push(ui.badge('عنده طلب تاني بنفس الدورة — انتبه للدفع المزدوج', 'amber'));
    }
    el.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap">
        ${showThumb ? '<div data-thumb style="flex:none"></div>' : `
        <div style="width:42px;height:42px;border-radius:12px;background:var(--brand-soft);
                    color:var(--brand-deep);display:grid;place-items:center;flex:none">${icon('dollar')}</div>`}
        <div style="flex:1;min-width:200px">
          <div style="font-weight:900;font-size:14.5px">${titleHtml}
            <span style="color:var(--brand);font-weight:900"> · ${esc(fmt.num(r.amount || 0))} ل.س جديدة</span>
          </div>
          ${isItem ? `<div style="font-weight:800;font-size:12.5px;margin-top:2px;color:var(--text-2)">من دورة «${esc(r.course_title || 'دورة')}»</div>` : ''}
          <div class="muted" style="font-weight:700;font-size:12.5px;margin-top:3px;line-height:1.9">
            الطالب: ${esc(r.buyer_name || '—')}
            <span dir="ltr" style="direction:ltr;unicode-bidi:isolate;display:inline-block">(${esc(r.buyer_email || '')})</span>
            ${r.buyer_phone ? `· <span dir="ltr" style="direction:ltr;unicode-bidi:isolate;display:inline-block;font-weight:900">${esc(r.buyer_phone)}</span>` : ''}<br>
            الناشر: ${esc(r.publisher_name || '—')}
            · وصل ${esc(fmt.ago(r.created_at))}
            ${r.sham_ref ? ' · رقم الإشعار: <b style="direction:ltr;unicode-bidi:plaintext">' + esc(r.sham_ref) + '</b>' : ''}
          </div>
        </div>
        <div>${ui.badge(st[0], st[1])}</div>
      </div>
      ${warns.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">${warns.join('')}</div>` : ''}
      ${r.status === 'rejected' && r.reject_reason
        ? `<div class="badge red" style="margin-top:10px">السبب: ${esc(r.reject_reason)}</div>` : ''}
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
        ${r.receipt_path ? `<button class="btn btn-sm btn-ghost" data-receipt>
          ${icon('eye')}شوف الإيصال</button>` : ''}
        ${r.status === 'pending' ? `
          <button class="btn btn-sm btn-primary" data-approve>
            ${icon('checkCircle')}${esc(isItem ? 'تأكيد الدفع وفتح ' + kw : 'تأكيد الدفع وتفعيل الدورة')}</button>
          <button class="btn btn-sm btn-danger" data-reject>${icon('x')}رفض</button>` : ''}
      </div>`;

    const th = el.querySelector('[data-thumb]');
    if (th) th.appendChild(MEC.receipts.thumb(r.receipt_path, 96));

    const rb = el.querySelector('[data-receipt]');
    if (rb) rb.onclick = () => openReceipt(r.receipt_path, rb);

    // للسجل: شراء ملف لحالو بينذكر الملف كمان
    const logInfo = (extra) => Object.assign({ course: r.course_title, buyer: r.buyer_email }, extra,
      isItem ? { lesson: r.lesson_title || r.lesson_id } : {});

    const ab = el.querySelector('[data-approve]');
    if (ab) ab.onclick = async () => {
      const ok = await ui.confirm({
        title: 'تأكيد الدفع',
        message: 'تتأكد إنو تحويل «' + (r.buyer_name || 'الطالب') + '» بقيمة ' +
          fmt.num(r.amount || 0) + ' ل.س جديدة وصل فعلاً؟ ' +
          (isItem
            ? 'الموافقة بتفتح ' + (r.lesson_title ? '«' + r.lesson_title + '»' : 'هالدرس') +
              ' بس (مو الدورة كاملة) وبتسجّل حصّة الناشر بمحفظته وبتبعت الإشعارات.'
            : 'الموافقة تفتح الدورة فوراً وتسجّل حصّة الناشر بمحفظته وتبعت الإشعارات.'),
        okLabel: isItem ? 'وصل — افتح ' + kw : 'وصل — فعّل',
      });
      if (!ok) return;
      ab.disabled = true;
      try {
        const { data, error } = await db.rpc('admin_decide_purchase',
          { p_id: r.id, p_approve: true, p_reason: '' });
        if (error) throw error;
        if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); return; }
        ui.toast((data && data.message) || 'تم التفعيل ✅', 'success');
        MEC.log('approve', 'purchase', r.id, logInfo({ amount: r.amount }));
        reload();
      } catch (e) {
        ui.toast(MEC.humanError(e), 'error');
      } finally {
        ab.disabled = false;
      }
    };

    const xb = el.querySelector('[data-reject]');
    if (xb) xb.onclick = () => {
      ui.openForm({
        title: 'رفض طلب الشراء',
        submitLabel: 'رفض',
        fields: [
          { name: 'reason', label: 'السبب (يوصل الطالب بالإشعار)', type: 'textarea', full: true,
            placeholder: 'مثلاً: ما لقينا التحويل / المبلغ ناقص / الإيصال مو واضح…' },
        ],
        onSubmit: async (v, close) => {
          const { data, error } = await db.rpc('admin_decide_purchase',
            { p_id: r.id, p_approve: false, p_reason: v.reason || '' });
          if (error) { ui.toast(MEC.humanError(error), 'error'); throw error; }
          if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); throw new Error('fail'); }
          ui.toast((data && data.message) || 'تم الرفض', 'success');
          MEC.log('reject', 'purchase', r.id, logInfo({}));
          close();
          reload();
        },
      });
    };

    return el;
  }

  async function render(host) {
    host.innerHTML = '';
    // جايين من بطاقة التنبيه على طلب معيّن ← منبلّش بالمعلّقة
    if (MEC.purchaseFocus) filter = 'pending';

    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.innerHTML = TABS.map((t) =>
      `<button class="tab ${t.key === filter ? 'active' : ''}" data-k="${t.key}">${esc(t.label)}</button>`).join('');
    host.appendChild(tabs);

    const body = document.createElement('div');
    host.appendChild(body);

    // quiet = تحديث جاي من التنبيه الفوري والموظف عم يقرا: بلا دوّامة تحميل، والصفحة بتضل بمكانها
    async function reload(opts) {
      const quiet = !!(opts && opts.quiet === true) && body.children.length > 0;
      const keepY = quiet ? window.scrollY : 0;
      if (!quiet) ui.loading(body);
      let rows;
      try {
        const { data, error } = await db.rpc('admin_list_purchase_requests', {
          p_status: filter === 'all' ? null : filter,
        });
        if (error) throw error;
        rows = newestFirst(data || []);
      } catch (e) {
        body.innerHTML = '';
        body.appendChild(ui.emptyState({
          icon: isMissingFn(e) || isDenied(e) ? 'key' : 'alert',
          title: isMissingFn(e) ? 'ناقص خطوة وحدة'
            : isDenied(e) ? 'لا تملك صلاحية لهذه الصفحة' : 'تعذّر جلب الطلبات',
          sub: isMissingFn(e)
            ? 'شغّل ملف database/update10.sql في Supabase ← SQL Editor، ثم أعد فتح الصفحة.'
            : isDenied(e) ? '' : MEC.humanError(e),
        }));
        return;
      }

      // الطلب المطلوب مو بهالتبويب (انبتّ فيه مثلاً) ← منفتّش عليه بـ«الكل» مرة وحدة
      const focusId = MEC.purchaseFocus || null;
      if (focusId && filter !== 'all' && !rows.some((r) => r.id === focusId)) {
        filter = 'all';
        tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.k === 'all'));
        return reload(opts);
      }
      MEC.purchaseFocus = null;

      // رقم موبايل الطالب للطلبات المعلّقة (ليتواصل الدعم معو بسرعة) — اختياري وصامت
      if (MEC.purchaseWatch && MEC.purchaseWatch.withPhones) {
        try {
          const pend = await MEC.purchaseWatch.withPhones(rows.filter((r) => r.status === 'pending'));
          const byId = new Map(pend.map((r) => [r.id, r]));
          rows = rows.map((r) => byId.get(r.id) || r);
        } catch (e) { /* صامت */ }
      }

      // روابط صور الإشعارات بطلب واحد بدل طلب لكل بطاقة
      if (MEC.receipts) {
        try { await MEC.receipts.presign(rows.map((r) => r.receipt_path)); } catch (e) { /* صامت */ }
      }

      body.innerHTML = '';
      MEC.purchasesBadge();
      if (MEC.purchaseWatch) MEC.purchaseWatch.poll();   // يضل رقم القائمة مطابق بعد أي قرار

      if (!rows.length) {
        body.appendChild(ui.emptyState({
          icon: 'inbox',
          title: filter === 'pending' ? 'ما في طلبات بانتظار التحقق' : 'لا توجد نتائج',
          sub: filter === 'pending'
            ? 'أول ما يشتري طالب دورة أو ملف بشام كاش رح يظهر طلبه هون.' : '',
        }));
        return;
      }

      const head = document.createElement('div');
      head.className = 'muted';
      head.style.cssText = 'font-weight:800;margin-bottom:12px';
      head.textContent = rows.length + (rows.length === 1 ? ' طلب' : ' طلبات');
      body.appendChild(head);

      // نفس الطالب عندو أكتر من طلب معلّق على نفس الدورة (الدورة كاملة + ملف، أو ملفين…) ← تنبيه دفع مزدوج
      const pendingPer = new Map();
      rows.forEach((r) => {
        if (r.status !== 'pending') return;
        const key = r.user_id + ':' + r.course_id;
        pendingPer.set(key, (pendingPer.get(key) || 0) + 1);
      });
      const isDup = (r) => r.status === 'pending' && (pendingPer.get(r.user_id + ':' + r.course_id) || 0) > 1;

      rows.forEach((r) => body.appendChild(reqCard(r, () => reload(), isDup(r))));
      if (quiet && !focusId) { try { window.scrollTo(0, keepY); } catch (e) {} }

      // تمييز الطلب يلي انفتح من بطاقة التنبيه
      if (focusId) {
        const target = Array.from(body.children).find((c) => c.dataset && c.dataset.id === focusId);
        if (target) {
          if (MEC.purchaseWatch) MEC.purchaseWatch.ensureStyle();
          target.classList.add('purchase-focus');
          setTimeout(() => { try { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {} }, 60);
        }
      }
    }

    // التنبيه الفوري بينادي هي الدالة ليحدّث القائمة إذا الصفحة مفتوحة
    MEC.purchasesReload = (opts) => {
      if (!body.isConnected) return;
      if (MEC.purchaseFocus && filter !== 'pending') {
        filter = 'pending';
        tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.k === 'pending'));
      }
      reload(opts);
    };

    tabs.querySelectorAll('.tab').forEach((b) => {
      b.onclick = () => {
        filter = b.dataset.k;
        tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
        reload();   // (بلا وسائط: حدث الضغطة ما لازم يوصل للدالة)
      };
    });

    await reload();
  }

  MEC.register('purchases', { title: 'طلبات الشراء (شام كاش)', render });
})();
