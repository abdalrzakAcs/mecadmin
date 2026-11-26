/* طلبات الإرجاع — طالب دفع حقّ دورة بشام كاش وطلب يرجّعها (من التطبيق ← الدورة ← طلب إرجاع).
   - الموافقة (المالك والمدير العام بس): بتسحب الدورة منه، بتعكس بيعته بمحفظة الناشر، وبتسجّل حصّة
     الإدارة مصروف «إرجاع دورة». تحويل المبلغ للطالب بشام كاش بالإيد، ومنسجّل رقم العملية.
   - الرفض (+ الدعم والأدمن): بسبب بيوصل للطالب بإشعار، والدورة بتضل مفتوحة عنده.
   كلّو بدالة وحدة بالسيرفر (update23) وهي بتكتب سجل النشاط كمان. قبل update23 القائمة للقراءة بس
   (من content_reports مباشرة) والتنبيه الفوري شغّال (money_alerts.js). */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const UPDATE23 = 'ناقص تحديث بالسيرفر — شغّل database/update23 بـ Supabase ← SQL Editor.';

  const ST = {
    pending: ['بانتظار القرار', 'amber'],
    approved: ['تم قبول الإرجاع', 'green'],
    rejected: ['مرفوض', 'red'],
    closed: ['مسكّر', 'gray'],
  };
  const TABS = [
    { key: 'pending', label: 'بانتظار القرار' },
    { key: 'approved', label: 'المقبولة' },
    { key: 'rejected', label: 'المرفوضة' },
    { key: 'all', label: 'الكل' },
  ];

  let filter = 'pending';

  const errText = (e) => ((e && (e.message || '')) + ' ' + ((e && e.code) || ''));
  const isMissingFn = (e) => /PGRST202|42883|could not find the function/i.test(errText(e));
  const isDenied = (e) => /42501|صلاحية|permission denied/i.test(errText(e));
  const money = (n) => fmt.num(n || 0) + ' ل.س جديدة';
  const ltr = (s, bold) => `<span dir="ltr" style="direction:ltr;unicode-bidi:isolate;display:inline-block${bold ? ';font-weight:900' : ''}">${esc(s)}</span>`;
  // سطر ملاحظة تحت البطاقة: tone = danger | warn | muted
  const TONE = { danger: 'var(--danger)', warn: '#b45309', muted: 'var(--muted)' };
  const noteLine = (html, tone) =>
    `<div style="font-size:12.5px;font-weight:800;line-height:1.8;color:${TONE[tone] || TONE.muted}">${html}</div>`;

  // المعلّق قبل المبتوت فيه (بتبويب «الكل») — والأحدث أولاً
  const ts = (d) => { const t = Date.parse(d); return isNaN(t) ? 0 : t; };
  function newestFirst(rows) {
    return rows.slice().sort((a, b) =>
      ((b.status === 'pending') - (a.status === 'pending')) || (ts(b.created_at) - ts(a.created_at)));
  }

  // إيصال الشراء: الصورة بتتكبّر فوق الصفحة، والـPDF بينفتح بتبويب (MEC.receipts بملف purchase_alerts.js)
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

  // ── قبل update23: نفس الشكل من content_reports مباشرة (للقراءة بس، بلا قرار) ──
  async function loadLegacy() {
    let q = db.from('content_reports')
      .select('id,user_id,course_id,reason,note,status,admin_note,created_at,decided_at,decided_by,context')
      .in('reason', ['refund', 'cancel'])
      .order('created_at', { ascending: false }).limit(300);
    if (filter === 'pending') q = q.eq('status', 'open');
    else if (filter === 'approved') q = q.eq('status', 'approved');
    else if (filter === 'rejected') q = q.in('status', ['rejected', 'dismissed']);
    const { data, error } = await q;
    if (error) throw error;
    const mw = MEC.moneyWatch;
    if (mw && mw.legacyRefunds) return mw.legacyRefunds(data || []);
    // احتياط (ما لازم يصير): عرض خام
    return (data || []).map((r) => ({
      id: r.id, status: r.status === 'open' ? 'pending' : r.status, created_at: r.created_at,
      course_title: '', student_reason: r.note || '', admin_note: r.admin_note || '', legacy: true,
    }));
  }

  function reqCard(r, reload, readOnly) {
    const st = ST[r.status] || [r.status || '—', 'gray'];
    const p = r.purchase || null;
    const rp = (p && p.receipt_path) || '';
    const amount = Number(r.refund_amount || (p && p.amount) || 0);
    const reason = String(r.student_reason || '').trim();
    const ref = String(r.transfer_ref || (r.context && r.context.transfer_ref) || '').trim();
    const pending = r.status === 'pending';
    const course = r.course_title || 'الدورة';
    const student = r.student_name || 'الطالب';

    const el = document.createElement('div');
    el.className = 'card pad';
    el.dataset.id = r.id;
    el.style.cssText = 'margin-bottom:12px;animation:fade-up .3s ease both';

    // ملاحظات تحت العنوان
    const notes = [];
    if (r.access_active === true) notes.push(noteLine('الدورة لسا مفتوحة عنده', 'warn'));
    else if (r.access_active === false) notes.push(noteLine('تم سحب الدورة منه', 'muted'));
    if (pending && r.wallet_balance != null) {
      // أرقام محفظة الناشر بتوصل للمالك والمدير العام بس (السيرفر بيخبّيها عن الدعم والأدمن)
      notes.push(noteLine('إذا وافقت: رح نخصم ' + esc(money(r.share_to_reverse)) +
        ' من محفظة الناشر (رصيده هلّق ' + esc(money(r.wallet_balance)) + ')', 'muted'));
    }
    if (pending && r.approve_block === 'no_purchase') {
      notes.push(noteLine('ما في شراء بشام كاش مسجّل لهالطالب على هالدورة (يمكن وصلته بكود) — فيك ترفض أو تعالجه بالإيد.', 'warn'));
    }
    if (pending && r.approve_warning === 'no_sale') {
      notes.push(noteLine('ما لقينا قيد بيع بمحفظة الناشر لهالشراء — إذا وافقت راجع رصيده وحصّة الإدارة بالإيد.', 'warn'));
    }
    if (!pending) {
      if (r.admin_note) {
        notes.push(r.status === 'rejected'
          ? noteLine('السبب: ' + esc(r.admin_note), 'danger')
          : noteLine('ملاحظة للطالب: ' + esc(r.admin_note), 'muted'));
      }
      if (ref) notes.push(noteLine('رقم عملية التحويل للطالب: ' + ltr(ref, true), 'muted'));
      if (r.decided_at || r.decided_by_name) {
        notes.push(noteLine('قرّر: ' + esc(r.decided_by_name || '—') + ' · ' + esc(fmt.dateTime(r.decided_at)), 'muted'));
      }
    }

    el.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap">
        ${rp && MEC.receipts ? '<div data-thumb style="flex:none"></div>' : `
        <div style="width:42px;height:42px;border-radius:12px;background:var(--brand-soft);
                    color:var(--danger);display:grid;place-items:center;flex:none">${icon('refresh')}</div>`}
        <div style="flex:1;min-width:200px">
          <div style="font-weight:900;font-size:14.5px">${esc(r.course_title || 'دورة')}
            ${amount > 0 ? `<span style="color:var(--brand);font-weight:900"> · دفع ${esc(money(amount))}</span>` : ''}
          </div>
          <div class="muted" style="font-weight:700;font-size:12.5px;margin-top:3px;line-height:1.9">
            الطالب: ${esc(r.student_name || '—')}
            ${r.student_email ? ltr('(' + r.student_email + ')') : ''}
            ${r.student_phone ? '· ' + ltr(r.student_phone, true) : ''}<br>
            الناشر: ${esc(r.publisher_name || '—')}
            · وصل ${esc(fmt.ago(r.created_at))}
            ${p && p.sham_ref ? ' · رقم إشعار الشراء: <b style="direction:ltr;unicode-bidi:plaintext">' + esc(p.sham_ref) + '</b>' : ''}
          </div>
          ${reason ? `<div style="font-weight:700;font-size:13px;margin-top:6px;line-height:1.8;overflow-wrap:anywhere">السبب: «${esc(reason)}»</div>` : ''}
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end">
          ${ui.badge(st[0], st[1])}${r.reason === 'cancel' ? ui.badge('طلب إلغاء', 'gray') : ''}
        </div>
      </div>
      ${notes.length ? `<div style="margin-top:10px;display:flex;flex-direction:column;gap:2px">${notes.join('')}</div>` : ''}
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
        ${rp ? `<button class="btn btn-sm btn-ghost" data-receipt>${icon('eye')}شوف إيصال الشراء</button>` : ''}
        ${pending && !readOnly && r.can_approve ? `
          <button class="btn btn-sm btn-primary" data-approve>${icon('checkCircle')}موافقة على الإرجاع</button>` : ''}
        ${pending && !readOnly ? `<button class="btn btn-sm btn-danger" data-reject>${icon('x')}رفض</button>` : ''}
      </div>`;

    const th = el.querySelector('[data-thumb]');
    if (th) th.appendChild(MEC.receipts.thumb(rp, 96));

    const rb = el.querySelector('[data-receipt]');
    if (rb) rb.onclick = () => openReceipt(rp, rb);

    const after = (close) => {
      close();
      reload();
      if (MEC.moneyWatch) MEC.moneyWatch.poll();   // الشارة والتنبيه بيضلّوا مطابقين
    };

    const ab = el.querySelector('[data-approve]');
    if (ab) ab.onclick = () => {
      const share = Number(r.share_to_reverse || 0);
      ui.openForm({
        title: 'موافقة على الإرجاع',
        submitLabel: 'وافق — اسحب الدورة',
        fields: [
          { name: 'ref', label: 'رقم عملية التحويل للطالب بشام كاش (اختياري)', type: 'text', full: true,
            hint: 'رح نسحب «' + course + '» من ' + student +
              (share > 0 ? '، ونخصم ' + money(share) + ' من محفظة الناشر' : '') +
              '. حوّل ' + money(amount) + ' للطالب على شام كاش (حسابه ظاهر بإيصال الشراء) واكتب رقم العملية' +
              ' — وإذا لسا ما حوّلت اتركه فاضي وحوّل بعد الموافقة.' +
              (r.approve_warning === 'no_sale' ? ' ما لقينا قيد بيع بمحفظة الناشر — راجع رصيده وحصّة الإدارة بالإيد.' : '') },
          { name: 'note', label: 'ملاحظة للطالب (اختياري)', type: 'textarea', full: true },
        ],
        onSubmit: async (v, close) => {
          const { data, error } = await db.rpc('admin_decide_refund', {
            p_id: r.id, p_approve: true, p_note: String(v.note || '').trim(), p_ref: String(v.ref || '').trim(),
          });
          if (error) { ui.toast(isMissingFn(error) ? UPDATE23 : MEC.humanError(error), 'error'); throw error; }
          if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); throw new Error('fail'); }
          // الرسالة فيها تذكير بتحويل المبلغ للطالب ⇒ منخلّيها أطول شوي
          ui.toast((data && data.message) || 'تم قبول الإرجاع ✅', 'success', 7000);
          after(close);
        },
      });
    };

    const xb = el.querySelector('[data-reject]');
    if (xb) xb.onclick = () => {
      ui.openForm({
        title: 'رفض طلب الإرجاع',
        submitLabel: 'رفض',
        fields: [
          { name: 'reason', label: 'السبب (يوصل الطالب بالإشعار)', type: 'textarea', full: true, required: true,
            placeholder: 'مثلاً: مضى وقت طويل على الشراء / الدورة متل ما هي موصوفة…' },
        ],
        onSubmit: async (v, close) => {
          const why = String(v.reason || '').trim();
          if (why.length < 3) { ui.toast('اكتب سبب الرفض.', 'error'); throw new Error('short'); }
          const { data, error } = await db.rpc('admin_decide_refund',
            { p_id: r.id, p_approve: false, p_note: why, p_ref: '' });
          if (error) { ui.toast(isMissingFn(error) ? UPDATE23 : MEC.humanError(error), 'error'); throw error; }
          if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); throw new Error('fail'); }
          ui.toast((data && data.message) || 'تم رفض طلب الإرجاع ووصل للطالب إشعار بالسبب.', 'success');
          after(close);
        },
      });
    };

    return el;
  }

  async function render(host) {
    host.innerHTML = '';
    // جايين من بطاقة التنبيه على طلب معيّن ← منبلّش بالمعلّقة
    if (MEC.refundsFocus) filter = 'pending';

    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.innerHTML = TABS.map((t) =>
      `<button class="tab ${t.key === filter ? 'active' : ''}" data-k="${t.key}">${esc(t.label)}</button>`).join('');
    host.appendChild(tabs);

    const body = document.createElement('div');
    host.appendChild(body);

    const setTab = (k) => tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.k === k));

    // quiet = تحديث جاي من التنبيه الفوري والموظف عم يقرا: بلا دوّامة تحميل، والصفحة بتضل بمكانها
    async function reload(opts) {
      const quiet = !!(opts && opts.quiet === true) && body.children.length > 0;
      const keepY = quiet ? window.scrollY : 0;
      if (!quiet) ui.loading(body);
      let rows, readOnly = false;
      try {
        const { data, error } = await db.rpc('admin_refund_requests', {
          p_status: filter === 'all' ? null : filter,
        });
        if (error) throw error;
        rows = data || [];
      } catch (e) {
        if (isMissingFn(e)) {
          // قبل update23: القائمة من الجدول مباشرة، للقراءة بس
          try { rows = await loadLegacy(); readOnly = true; } catch (e2) { e = e2; rows = null; }
        }
        if (!rows) {
          body.innerHTML = '';
          body.appendChild(ui.emptyState({
            icon: isMissingFn(e) || isDenied(e) ? 'key' : 'alert',
            title: isDenied(e) ? 'لا تملك صلاحية لهذه الصفحة'
              : isMissingFn(e) ? 'ناقص خطوة وحدة' : 'تعذّر جلب الطلبات',
            sub: isDenied(e) ? ''
              : isMissingFn(e) ? 'شغّل ملف database/update23 في Supabase ← SQL Editor، ثم أعد فتح الصفحة.'
              : MEC.humanError(e),
          }));
          return;
        }
      }
      rows = newestFirst(rows);

      // الطلب المطلوب مو بهالتبويب (انبتّ فيه مثلاً) ← منفتّش عليه بـ«الكل» مرة وحدة
      const focusId = MEC.refundsFocus || null;
      if (focusId && filter !== 'all' && !rows.some((r) => r.id === focusId)) {
        filter = 'all';
        setTab('all');
        return reload(opts);
      }
      MEC.refundsFocus = null;

      // روابط صور الإيصالات بطلب واحد بدل طلب لكل بطاقة
      if (MEC.receipts) {
        try { await MEC.receipts.presign(rows.map((r) => r.purchase && r.purchase.receipt_path)); } catch (e) { /* صامت */ }
      }

      body.innerHTML = '';
      if (MEC.moneyWatch) MEC.moneyWatch.poll();   // يضل رقم القائمة مطابق بعد أي قرار

      if (readOnly) {
        const note = document.createElement('div');
        note.className = 'badge amber';
        note.style.cssText = 'display:flex;white-space:normal;line-height:1.8;padding:10px 14px;border-radius:12px;margin-bottom:12px;font-size:12.5px';
        note.textContent = 'القائمة للقراءة بس — القرار بيشتغل بعد تشغيل ملف database/update23 بسوبابيس ← SQL Editor.';
        body.appendChild(note);
      }

      if (!rows.length) {
        body.appendChild(ui.emptyState({
          icon: 'inbox',
          title: filter === 'pending' ? 'ما في طلبات إرجاع بانتظار القرار' : 'لا توجد نتائج',
          sub: filter === 'pending'
            ? 'أول ما يطلب طالب إرجاع دورة مدفوعة رح يظهر طلبه هون، ومعه تنبيه بأي صفحة.' : '',
        }));
        return;
      }

      const head = document.createElement('div');
      head.className = 'muted';
      head.style.cssText = 'font-weight:800;margin-bottom:12px';
      head.textContent = rows.length + (rows.length === 1 ? ' طلب' : ' طلبات');
      body.appendChild(head);

      rows.forEach((r) => body.appendChild(reqCard(r, () => reload(), readOnly)));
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
    MEC.refundsReload = (opts) => {
      if (!body.isConnected) return;
      if (MEC.refundsFocus && filter !== 'pending') { filter = 'pending'; setTab('pending'); }
      reload(opts);
    };

    tabs.querySelectorAll('.tab').forEach((b) => {
      b.onclick = () => {
        filter = b.dataset.k;
        setTab(filter);
        reload();   // (بلا وسائط: حدث الضغطة ما لازم يوصل للدالة)
      };
    });

    await reload();
  }

  MEC.register('refunds', { title: 'طلبات الإرجاع', render });
})();
