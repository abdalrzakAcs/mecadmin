/* طلبات الناشرين — مراجعة واعتماد من يطلب النشر عبر التطبيق، ورفضه بسبب، أو حظر رقمه */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;

  const KIND = {
    university: ['جامعة', 'building'],
    school: ['مدرسة', 'cap'],
    individual: ['ناشر حرّ', 'user'],
    team: ['فريق', 'users'],   // للعرض بس (صفوف قديمة) — خيار الفريق موقّف مؤقتاً
  };
  const ST = {
    pending: ['بانتظار المراجعة', 'amber'],
    approved: ['معتمد', 'green'],
    rejected: ['مرفوض', 'red'],
    banned: ['محظور', 'red'],
    suspended: ['موقوف', 'gray'],
  };
  const TABS = [
    { key: 'pending', label: 'بانتظار المراجعة' },
    { key: 'approved', label: 'المعتمدون' },
    { key: 'rejected', label: 'المرفوضون' },
    { key: 'banned', label: 'المحظورون' },
    { key: 'all', label: 'الكل' },
  ];
  // الأنواع يلي فينا نحوّل الناشر إلها — بلا «فريق» (المالك طلب يتوقّف مؤقتاً)
  const KIND_CHOICES = [
    { value: 'individual', label: 'ناشر حرّ' },
    { value: 'university', label: 'تابع لجامعة' },
    { value: 'school', label: 'تابع لمدرسة' },
  ];
  const UPDATE23 = 'ناقص تحديث بالسيرفر — شغّل database/update23 بـ Supabase ← SQL Editor.';

  let filter = 'pending';

  // الدالة غير موجودة = ملف update6.sql (أو update23 للحظر وتغيير النوع) لم يُشغَّل بعد
  const isMissingFn = (e) => /PGRST202|could not find the function/i.test(
    (e && (e.message || e.code || '')) + ' ' + (e && e.code || ''));
  const isDenied = (e) => /42501|صلاحية إدارية|permission denied/i.test(
    (e && (e.message || '')) + ' ' + (e && e.code || ''));
  // أعمدة update23 (الحظر وإعادة التقديم) بترجع مع صفوف admin_list_publishers بس بعد تشغيله
  const hasV23 = (p) => !!p && ('banned_phones' in p || 'reapply_count' in p);

  async function fetchList() {
    const { data, error } = await db.rpc('admin_list_publishers', {
      p_status: filter === 'all' ? null : filter,
    });
    if (error) throw error;
    return data || [];
  }

  // ───── الرقم الأحمر على القائمة الجانبية ─────
  // بيتحدّث كل دقيقتين (والتبويب ظاهر)، وبيرجع بعد كل تنقّل (القائمة بتنرسم من جديد).
  // طلب جديد (أو حدا رجع قدّم بعد الرفض) واللوحة مفتوحة ← تنبيه صغير بأي صفحة
  let lastCount = null, pollTimer = null, fnMissing = false;
  MEC.pubBadge = async function () {
    if (fnMissing) return;
    if (MEC.auth && MEC.auth.can && !MEC.auth.can.canModerate) return;
    try {
      const { data, error } = await db.rpc('admin_pending_publishers_count');
      if (error) {
        if (isMissingFn(error)) { fnMissing = true; if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }
        return;
      }
      const n = Number(data || 0);
      // أول عدّ بعد الدخول بلا تنبيه (lastCount لسا null)
      if (lastCount != null && n > lastCount) ui.toast('وصل طلب ناشر جديد 🏪', 'info', 6000);
      lastCount = n;
      MEC.setBadge('publishers', n);
    } catch (e) { /* لا يعطّل شيئاً */ }
    if (!pollTimer && !fnMissing) {
      pollTimer = setInterval(() => { if (!document.hidden) MEC.pubBadge(); }, 120000);
    }
  };
  window.addEventListener('hashchange', () => setTimeout(() => {
    if (lastCount != null) MEC.setBadge('publishers', lastCount);
  }, 0));

  // تلميع بطاقة الطلب يلي فتحناه من جرس الإشعارات (نفس تلميع طلبات الشراء)
  function flash(el) {
    if (MEC.purchaseWatch && MEC.purchaseWatch.ensureStyle) MEC.purchaseWatch.ensureStyle();
    el.classList.add('purchase-focus');
    try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* عادي */ }
  }

  // ───── بطاقة طلب واحد ─────
  function card(p, reload) {
    const el = document.createElement('div');
    el.className = 'card pad';
    el.dataset.id = p.id;
    el.style.cssText = 'margin-bottom:14px;animation:fade-up .3s ease both';

    const kind = KIND[p.kind] || ['ناشر', 'user'];
    const st = ST[p.status] || [p.status || '—', 'gray'];
    const rows = [
      ['phone', 'الهاتف', p.contact_phone],
      ['mail', 'البريد', p.contact_email],
      ['building', 'المدينة', p.city],
      ['file', 'الاسم القانوني', p.legal_name],
    ].filter((r) => r[2]);
    const phones = Array.isArray(p.banned_phones) ? p.banned_phones.filter(Boolean) : [];

    // الصورة الشخصية إن رفعها الناشر — وإلا أيقونة نوعه
    const avatar = p.logo_url
      ? `<img src="${esc(p.logo_url)}" alt="" style="width:44px;height:44px;border-radius:13px;
           object-fit:cover;flex:none;border:1px solid var(--border)"
           onerror="this.outerHTML='<div style=&quot;width:44px;height:44px;border-radius:13px;background:var(--brand-soft);color:var(--brand-deep);display:grid;place-items:center;flex:none&quot;>${icon(kind[1]).replace(/"/g, '&quot;')}</div>'">`
      : `<div style="width:44px;height:44px;border-radius:13px;background:var(--brand-soft);
                    color:var(--brand-deep);display:grid;place-items:center;flex:none">${icon(kind[1])}</div>`;

    el.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap">
        ${avatar}
        <div style="flex:1;min-width:190px">
          <div style="font-size:17px;font-weight:900">${esc(p.display_name || '—')}</div>
          <div class="muted" style="font-weight:700;font-size:12.5px;margin-top:2px">
            ${esc(kind[0])} · ${p.reapplied_at
              ? 'قدّم من جديد ' + esc(fmt.ago(p.reapplied_at)) + (Number(p.reapply_count) > 0 ? ' (تقديم رقم ' + (Number(p.reapply_count) + 1) + ')' : '')
              : 'قدّم الطلب ' + esc(fmt.ago(p.created_at))}
          </div>
        </div>
        <div>${ui.badge(st[0], st[1])}</div>
      </div>

      ${p.about ? `<div style="margin-top:12px;background:var(--bg-2);border-radius:12px;padding:12px;
                    font-weight:700;line-height:1.8;font-size:13.5px;color:var(--text-2)">${esc(p.about)}</div>` : ''}

      ${rows.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));
                        gap:8px;margin-top:12px">
        ${rows.map((r) => `<div style="display:flex;align-items:center;gap:7px;font-weight:700;font-size:13px">
            <span class="muted" style="display:grid;place-items:center">${icon(r[0])}</span>
            <span class="muted">${esc(r[1])}:</span>
            <span style="direction:ltr;unicode-bidi:plaintext">${esc(r[2])}</span>
          </div>`).join('')}
      </div>` : ''}

      ${p.status === 'rejected' && p.reject_reason
        ? `<div class="badge red" style="margin-top:12px">سبب الرفض: ${esc(p.reject_reason)}</div>` : ''}
      ${p.status === 'rejected' && !p.reject_reason && p.prev_reject_reason
        ? `<div class="badge gray" style="margin-top:12px">سبب سابق: ${esc(p.prev_reject_reason)}</div>` : ''}
      ${p.status === 'pending' && p.reapplied_at
        ? `<div class="badge amber" style="margin-top:12px">رجع قدّم بعد الرفض${p.prev_reject_reason
            ? ' — سبب الرفض السابق: ' + esc(p.prev_reject_reason) : ''}</div>` : ''}
      ${p.status === 'banned'
        ? `<div class="badge red" style="margin-top:12px">سبب الحظر: ${esc(p.reject_reason || '—')}</div>
           <div class="muted" style="margin-top:8px;font-weight:700;font-size:12.5px">
             ${p.banned_at ? 'تم الحظر ' + esc(fmt.dateTime(p.banned_at)) + ' · ' : ''}${phones.length
               ? 'الأرقام المحظورة: <span style="direction:ltr;unicode-bidi:plaintext">'
                 + esc(phones.map((x) => '+' + x).join('، ')) + '</span>'
               : 'بلا رقم محظور — الحساب نفسه ممنوع يقدّم'}
           </div>` : ''}
      ${p.status === 'approved' && p.approved_at
        ? `<div class="muted" style="margin-top:12px;font-weight:700;font-size:12.5px">
             اعتُمد في ${esc(fmt.dateTime(p.approved_at))}</div>` : ''}

      <div class="row-acts" style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"></div>`;

    const acts = el.querySelector('.row-acts');
    const add = (label, ic, cls, on) => {
      const b = document.createElement('button');
      b.className = 'btn btn-sm ' + cls;
      b.innerHTML = icon(ic) + esc(label);
      b.onclick = () => on(b);
      acts.appendChild(b);
      return b;
    };

    // الأدمن بيقرّر بالطلبات المعلّقة بس؛ إيقاف ناشر معتمد أو إرجاعه للمالك (والخادم بيرفض غير هيك).
    // الحظر ورفعه وتغيير النوع: المالك والمدير العام بس (الخادم بيرفض غيرهم)
    const ops = !!(MEC.auth.can && MEC.auth.can.isOpsAdmin);
    const boss = !!(MEC.auth.can && MEC.auth.can.isAdmin);
    if (p.status === 'banned') {
      if (boss) add('رفع الحظر', 'refresh', 'btn-ghost', () => unban(p, reload));
    } else {
      if (p.status !== 'approved' && (!ops || p.status === 'pending')) add('اعتماد الناشر', 'checkCircle', 'btn-primary', () => approve(p, reload));
      if (p.status !== 'rejected' && (!ops || p.status === 'pending')) add('رفض', 'x', 'btn-danger', () => reject(p, reload));
      if (boss) add('حظر الرقم', 'alert', 'btn-danger', () => ban(p, reload));
      // المرفوض بيغيّر نوعه بإعادة التقديم من التطبيق
      if (boss && p.status !== 'rejected') add('تغيير النوع', 'edit', 'btn-ghost', () => changeKind(p, reload));
      if (p.status !== 'pending' && !ops) add('إرجاع للانتظار', 'refresh', 'btn-ghost', () => reset(p, reload));
    }

    return el;
  }

  // ───── اعتماد ─────
  function approve(p, reload) {
    // نسبة المنصّة قرار مالي: الأدمن ما بيشوفها والخادم بيثبّتها على ٢٠٪ لإله.
    // ناشر إلو محفظة من قبل (كان معتمد وبعدين رفضناه): الخادم بيخلّي نسبة محفظته وما بياخد الرقم من هون
    const opsOnly = !!(MEC.auth.can && MEC.auth.can.isOpsAdmin);
    const hasWallet = !!p.teacher_id;
    ui.openForm({
      title: 'اعتماد: ' + (p.display_name || ''),
      submitLabel: 'اعتماد',
      fields: opsOnly ? [
        { name: 'percent', type: 'hidden', value: 20, full: true,
          label: 'نسبة المنصّة من مبيعاته: ٢٠٪ (المالك بيعدّلها إذا لزم)' },
      ] : hasWallet ? [
        { name: 'percent', type: 'hidden', value: 20, full: true,
          label: 'نسبة المنصّة ما بتتغيّر: هالناشر إلو محفظة من قبل ونسبتها بتضل متل ما هي (بتتعدّل من محفظته).' },
      ] : [
        {
          name: 'percent', label: 'نسبة المنصّة من مبيعاته (%)', type: 'number', required: true,
          value: 20, hint: 'الباقي يذهب للناشر. تقدر تعدّلها لاحقاً من محفظته.',
          full: true,
        },
      ],
      onSubmit: async (v, close) => {
        const pct = opsOnly ? 20 : Math.max(0, Math.min(100, Number(v.percent || 0)));
        const { data, error } = await db.rpc('admin_approve_publisher', {
          p_publisher_id: p.id, p_percent: pct,
        });
        if (error) { ui.toast(MEC.humanError(error), 'error'); throw error; }
        if (data && data.success === false) { ui.toast(data.message || 'ما زبط الاعتماد', 'error'); throw new Error('fail'); }
        ui.toast((data && data.message) || 'تم الاعتماد', 'success');
        MEC.log('approve', 'publisher', p.id, { label: p.display_name, percent: pct });
        close();
        reload();
      },
    });
  }

  // ───── رفض (السبب إلزامي — بيوصل للناشر بالإشعار) ─────
  function reject(p, reload) {
    // السيرفر قبل update23 ما بيبعت إشعار الرفض (السبب بيبيّن بالتطبيق بس) ← التلميح بيحكي الصح
    const v23 = hasV23(p);
    ui.openForm({
      title: 'رفض: ' + (p.display_name || ''),
      submitLabel: 'رفض الطلب',
      fields: [
        {
          name: 'reason', label: 'سبب الرفض (بيوصل للناشر)', type: 'textarea', full: true, required: true,
          placeholder: 'مثلاً: الاسم مو واضح، أو المعلومات ناقصة…',
          hint: v23
            ? 'بيوصله: تم رفض طلبك بسبب: "…". فينك تقدم طلبك مرة تانية بس ينحل السبب.'
            : 'السبب بيبيّن للناشر داخل التطبيق. (إشعار الرفض وإعادة التقديم بيشتغلوا بعد تشغيل database/update23.)',
        },
      ],
      onSubmit: async (v, close) => {
        const reason = String(v.reason || '').trim();
        if (reason.length < 3) { ui.toast('اكتب سبب واضح للرفض (٣ أحرف على الأقل)', 'error'); throw new Error('reason'); }
        const { data, error } = await db.rpc('admin_reject_publisher', {
          p_publisher_id: p.id, p_reason: reason,
        });
        if (error) { ui.toast(MEC.humanError(error), 'error'); throw error; }
        if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); throw new Error('fail'); }
        ui.toast((data && data.message) || 'تم رفض الطلب', 'success');
        MEC.log('reject', 'publisher', p.id, { label: p.display_name, reason });
        close();
        reload();
      },
    });
  }

  // ───── حظر الرقم (المالك/المدير العام) ─────
  // الخادم بيحظر رقم الدخول تبع صاحب الطلب، والرقم المكتوب بالطلب بس إذا هو نفسه
  // (أو إذا الحساب ما إلو رقم) — حتى ما ينحظر رقم حدا تاني كتبه المتقدّم. وبيسجّل بسجل النشاط لحاله
  function ban(p, reload) {
    ui.openForm({
      title: 'حظر: ' + (p.display_name || ''),
      submitLabel: 'احظر الرقم',
      fields: [
        {
          name: 'reason', label: 'سبب الحظر (بيوصل للناشر)', type: 'textarea', full: true, required: true,
          placeholder: 'مثلاً: معلومات مزيفة',
          hint: 'منحظر رقم الموبايل يلي صاحب الطلب فايت فيه — والرقم المكتوب بالطلب'
            + (p.contact_phone ? ' (' + p.contact_phone + ')' : '')
            + ' بس إذا هو نفسه أو إذا الحساب ما إلو رقم. ما عاد حدا فيه يقدّم طلب ناشر بهالرقم من أي حساب. '
            + (p.status === 'approved' ? 'ولأنو معتمد: دوراته بتختفي من المتجر، ويلي اشتروها بيضلّوا محتفظين فيها. ' : '')
            + 'بيوصله: تم حظر طلبك بسبب: "…". ما فينك تقدم طلب ناشر مرة تانية.',
        },
      ],
      onSubmit: async (v, close) => {
        const reason = String(v.reason || '').trim();
        if (reason.length < 3) { ui.toast('اكتب سبب واضح للحظر (٣ أحرف على الأقل)', 'error'); throw new Error('reason'); }
        const { data, error } = await db.rpc('admin_ban_publisher', { p_publisher_id: p.id, p_reason: reason });
        if (error) { ui.toast(isMissingFn(error) ? UPDATE23 : MEC.humanError(error), 'error'); throw error; }
        if (data && data.success === false) { ui.toast(data.message || 'ما زبط الحظر', 'error'); throw new Error('fail'); }
        // رسالة السيرفر بتقول إذا الرقم المكتوب ما انحظر، وبتنبّه إذا نفس الرقم عند ناشر تاني ← منعرضها متل ما هي
        ui.toast((data && data.message) || 'تم حظر الطلب والرقم', 'success', 9000);
        close();
        reload();
      },
    });
  }

  // ───── رفع الحظر (المالك/المدير العام) ─────
  async function unban(p, reload) {
    const ok = await ui.confirm({
      title: 'رفع الحظر',
      message: 'طلب «' + (p.display_name || '') + '» بيرجع «مرفوض»، والرقم بيقدر يقدّم من جديد، وبيوصله إشعار.',
      okLabel: 'ارفع الحظر',
    });
    if (!ok) return;
    const { data, error } = await db.rpc('admin_unban_publisher', { p_publisher_id: p.id });
    if (error) { ui.toast(isMissingFn(error) ? UPDATE23 : MEC.humanError(error), 'error'); return; }
    if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); return; }
    ui.toast((data && data.message) || 'تم رفع الحظر', 'success');
    reload();
  }

  // ───── تغيير نوع الناشر (المالك/المدير العام) ─────
  // بيتغيّر يلي بيبيّن تحت اسمه بالمتجر وبصفحة الدورة بس — دوراته ومبيعاته ونسبته متل ما هنّ.
  // الخادم بيبعتله إشعار وبيسجّل بسجل النشاط (فما منسجّل من هون)
  function changeKind(p, reload) {
    const isTeam = p.kind === 'team';
    const cur = KIND_CHOICES.some((k) => k.value === p.kind) ? p.kind : 'individual';
    ui.openForm({
      title: 'نوع الناشر: ' + (p.display_name || ''),
      submitLabel: 'حفظ النوع',
      fields: [
        {
          name: 'kind', label: 'النوع', type: 'select', required: true, full: true,
          value: isTeam ? '' : cur,
          placeholder: isTeam ? 'اختر النوع الجديد' : undefined,
          options: KIND_CHOICES,
          hint: isTeam
            ? 'هاد الناشر «فريق». تحويله بيرجّع نسبة المنصّة لنسبة محفظته، وأعضاؤه بيضلّوا مربوطين بس ما حدا جديد بيقدر ينضمّ.'
            : 'بيبيّن تحت اسمه بالمتجر وبصفحة الدورة. دوراته ومبيعاته ونسبته ما بتتغيّر.',
        },
      ],
      onSubmit: async (v, close) => {
        if (v.kind === p.kind) { ui.toast('النوع متل ما هو.', 'info'); close(); return; }
        const { data, error } = await db.rpc('admin_set_publisher_kind', { p_publisher_id: p.id, p_kind: v.kind });
        if (error) { ui.toast(isMissingFn(error) ? UPDATE23 : MEC.humanError(error), 'error'); throw error; }
        if (data && data.success === false) { ui.toast(data.message || 'ما زبط تغيير النوع', 'error'); throw new Error('fail'); }
        ui.toast((data && data.message) || 'تم تغيير النوع', 'success', 6000);
        close();
        reload();
      },
    });
  }

  // ───── إرجاع للانتظار ─────
  async function reset(p, reload) {
    const ok = await ui.confirm({
      title: 'إرجاع للانتظار',
      message: 'يرجع طلب «' + (p.display_name || '') + '» لقائمة الانتظار لإعادة النظر فيه.',
      okLabel: 'إرجاع',
    });
    if (!ok) return;
    const { data, error } = await db.rpc('admin_reset_publisher', { p_publisher_id: p.id });
    if (error) { ui.toast(MEC.humanError(error), 'error'); return; }
    if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); return; }
    ui.toast((data && data.message) || 'تم', 'success');
    MEC.log('update', 'publisher', p.id, { label: p.display_name, to: 'pending' });
    // الرقم بيزيد بسببنا نحنا ← مو «طلب جديد»
    if (lastCount != null) lastCount += 1;
    reload();
  }

  // ───── الصفحة ─────
  async function render(host) {
    host.innerHTML = '';

    // طلب محدّد جاي من جرس الإشعارات (MEC.publishersFocus = { id, tab }) ← تبويبه أول،
    // وإذا ما لقيناه فيه (مثلاً انبتّ فيه بعدين) منفتح «الكل»
    let focus = MEC.publishersFocus || null;
    MEC.publishersFocus = null;
    if (focus && focus.tab && TABS.some((t) => t.key === focus.tab)) filter = focus.tab;

    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.innerHTML = TABS.map((t) =>
      `<button class="tab ${t.key === filter ? 'active' : ''}" data-k="${t.key}">${esc(t.label)}</button>`).join('');
    host.appendChild(tabs);

    const body = document.createElement('div');
    host.appendChild(body);

    const pick = (k) => {
      filter = k;
      tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.k === k));
    };

    async function reload() {
      ui.loading(body);
      let rows;
      try {
        rows = await fetchList();
      } catch (e) {
        body.innerHTML = '';
        if (isMissingFn(e)) {
          body.appendChild(ui.emptyState({
            icon: 'key',
            title: 'ناقص خطوة وحدة',
            sub: 'شغّل ملف database/update6.sql في Supabase ← SQL Editor، ثم أعد فتح الصفحة.',
          }));
        } else if (isDenied(e)) {
          body.appendChild(ui.emptyState({
            icon: 'key', title: 'لا تملك صلاحية لهذه الصفحة',
            sub: 'اعتماد الناشرين للإدارة فقط.',
          }));
        } else {
          body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر جلب الطلبات', sub: MEC.humanError(e) }));
        }
        return;
      }

      const want = focus && focus.id ? String(focus.id) : null;
      if (want && filter !== 'all' && !rows.some((p) => String(p.id) === want)) {
        pick('all');
        return reload();
      }
      focus = null;

      body.innerHTML = '';
      MEC.pubBadge();

      if (!rows.length) {
        body.appendChild(ui.emptyState({
          icon: 'inbox',
          title: filter === 'pending' ? 'ما في طلبات جديدة' : 'لا توجد نتائج',
          sub: filter === 'pending' ? 'أول ما يقدّم أحد طلب نشر من التطبيق رح يظهر هون.' : '',
        }));
        return;
      }

      const head = document.createElement('div');
      head.className = 'muted';
      head.style.cssText = 'font-weight:800;margin-bottom:12px';
      head.textContent = rows.length + (rows.length === 1 ? ' طلب' : ' طلبات');
      body.appendChild(head);

      rows.forEach((p) => body.appendChild(card(p, reload)));

      if (want) {
        const hit = Array.from(body.children).find((x) => x.dataset && x.dataset.id === want);
        if (hit) flash(hit);
      }
    }

    tabs.querySelectorAll('.tab').forEach((b) => {
      b.onclick = () => {
        focus = null;
        pick(b.dataset.k);
        reload();
      };
    });

    await reload();
  }

  MEC.register('publishers', { title: 'طلبات الناشرين', render });
})();
