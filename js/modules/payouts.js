/* طلبات سحب الأرباح — الناشر بيطلب يسحب من رصيده (من التطبيق ← المحفظة) ومعه رمز QR لحساب شام كاش تبعه.
   - «حوّلت المبلغ» = بعد ما تحوّل بشام كاش: المبلغ بينخصم من محفظته والطلب بيصير «محوّل» ومعه رقم العملية،
     وبيوصله إشعار — كلّو بدالة وحدة بالسيرفر وبنفس المعاملة (ما بيصير خصم مرتين).
   - الرفض بسبب بيوصل للناشر، ورصيده ما بيتغيّر.
   للمالك والمدير العام بس (أرباح الناشر وطلبات سحبها للمالك — update17). الجدول بلا سياسات قراءة،
   فالصفحة كلها بتشتغل بعد update23 بس. */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const UPDATE23 = 'ناقص تحديث بالسيرفر — شغّل database/update23 بـ Supabase ← SQL Editor.';

  const ST = {
    pending: ['بانتظار التحويل', 'amber'],
    paid: ['تم التحويل', 'green'],
    rejected: ['مرفوض', 'red'],
  };
  const TABS = [
    { key: 'pending', label: 'بانتظار التحويل' },
    { key: 'paid', label: 'المحوّلة' },
    { key: 'rejected', label: 'المرفوضة' },
    { key: 'all', label: 'الكل' },
  ];

  let filter = 'pending';

  const errText = (e) => ((e && (e.message || '')) + ' ' + ((e && e.code) || ''));
  const isMissingFn = (e) => /PGRST202|42883|could not find the function/i.test(errText(e));
  const isDenied = (e) => /42501|صلاحية|permission denied/i.test(errText(e));
  const money = (n) => fmt.num(n || 0) + ' ل.س جديدة';
  const ltr = (s, bold) => `<span dir="ltr" style="direction:ltr;unicode-bidi:isolate;display:inline-block${bold ? ';font-weight:900' : ''}">${esc(s)}</span>`;
  const TONE = { danger: 'var(--danger)', warn: '#b45309', muted: 'var(--muted)' };
  const noteLine = (html, tone) =>
    `<div style="font-size:12.5px;font-weight:800;line-height:1.8;color:${TONE[tone] || TONE.muted}">${html}</div>`;

  // المعلّق قبل المبتوت فيه (بتبويب «الكل») — والأحدث أولاً
  const ts = (d) => { const t = Date.parse(d); return isNaN(t) ? 0 : t; };
  function newestFirst(rows) {
    return rows.slice().sort((a, b) =>
      ((b.status === 'pending') - (a.status === 'pending')) || (ts(b.created_at) - ts(a.created_at)));
  }

  function reqCard(r, reload) {
    const st = ST[r.status] || [r.status || '—', 'gray'];
    const pending = r.status === 'pending';
    const showQr = !!(r.qr_ok && r.sham_qr && MEC.receipts && MEC.receipts.thumbUrl);
    const phone = r.requester_phone || r.publisher_phone || '';

    const el = document.createElement('div');
    el.className = 'card pad';
    el.dataset.id = r.id;
    el.style.cssText = 'margin-bottom:12px;animation:fade-up .3s ease both';

    const notes = [];
    notes.push(noteLine('رصيده هلّق: ' + esc(money(r.wallet_balance)) +
      ' · كل طلباته المعلّقة: ' + esc(money(r.pending_total)), 'muted'));
    if (pending && r.has_wallet === false) notes.push(noteLine('هالناشر ما إلو محفظة — ارفض الطلب.', 'danger'));
    if (pending && r.requester_is_owner === false) {
      notes.push(noteLine('صاحب الطلب ما عاد صاحب حساب الناشر — تأكّد قبل ما تحوّل.', 'warn'));
    }
    if (r.note) notes.push(noteLine('ملاحظته: ' + esc(r.note), 'muted'));
    if (!showQr) notes.push(noteLine('رابط الرمز مو من تخزين التطبيق — ما رح نعرضه.', 'warn'));
    if (r.status === 'paid') {
      notes.push(noteLine('تم التحويل ' + esc(fmt.dateTime(r.paid_at || r.decided_at)) +
        (r.transfer_ref ? ' · رقم العملية: ' + ltr(r.transfer_ref, true) : ''), 'muted'));
      if (r.admin_note) notes.push(noteLine('ملاحظة للناشر: ' + esc(r.admin_note), 'muted'));
    } else if (r.status === 'rejected' && r.admin_note) {
      notes.push(noteLine('السبب: ' + esc(r.admin_note), 'danger'));
    }
    if (!pending && (r.decided_by_name || r.decided_at)) {
      notes.push(noteLine('قرّر: ' + esc(r.decided_by_name || '—') + ' · ' + esc(fmt.dateTime(r.decided_at || r.paid_at)), 'muted'));
    }

    el.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap">
        ${showQr ? '<div data-qr style="flex:none"></div>' : `
        <div style="width:42px;height:42px;border-radius:12px;background:var(--brand-soft);
                    color:var(--brand-deep);display:grid;place-items:center;flex:none">${icon('wallet')}</div>`}
        <div style="flex:1;min-width:200px">
          <div style="font-weight:900;font-size:14.5px">${esc(r.publisher_name || 'ناشر')}
            <span style="color:var(--brand);font-weight:900"> · ${esc(money(r.amount))}</span>
          </div>
          <div class="muted" style="font-weight:700;font-size:12.5px;margin-top:3px;line-height:1.9">
            صاحب الحساب: ${esc(r.requester_name || '—')}
            ${phone ? '· ' + ltr(phone, true) : ''}
            · وصل ${esc(fmt.ago(r.created_at))}
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end">
          ${ui.badge(st[0], st[1])}${pending && r.enough === false ? ui.badge('الرصيد ما بيكفي', 'red') : ''}
        </div>
      </div>
      <div style="margin-top:10px;display:flex;flex-direction:column;gap:2px">${notes.join('')}</div>
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
        ${showQr ? `<button class="btn btn-sm btn-ghost" data-zoom>${icon('eye')}كبّر الرمز</button>` : ''}
        ${pending ? `
          <button class="btn btn-sm btn-primary" data-pay>${icon('checkCircle')}حوّلت المبلغ</button>
          <button class="btn btn-sm btn-danger" data-reject>${icon('x')}رفض</button>` : ''}
      </div>`;

    if (showQr) {
      el.querySelector('[data-qr]').appendChild(MEC.receipts.thumbUrl(r.sham_qr, 120));
      el.querySelector('[data-zoom]').onclick = () => MEC.receipts.lightbox(r.sham_qr, 'رمز QR');
    }

    const after = (close) => {
      close();
      reload();
      if (MEC.moneyWatch) MEC.moneyWatch.poll();   // الشارة والتنبيه بيضلّوا مطابقين
    };

    const pb = el.querySelector('[data-pay]');
    if (pb) pb.onclick = () => {
      ui.openForm({
        title: 'تأكيد التحويل',
        submitLabel: 'تم التحويل ✅',
        fields: [
          { name: 'ref', label: 'رقم عملية التحويل بشام كاش (اختياري)', type: 'text', full: true,
            hint: 'حوّل ' + money(r.amount) + ' على رمز الـQR تبع الناشر أول، وبعدين اضغط «تم التحويل». منخصم المبلغ من محفظته فوراً.' +
              (r.enough === false ? ' رصيده هلّق ' + money(r.wallet_balance) + ' — أقل من المبلغ، فالسيرفر ما رح يقبل التأكيد.' : '') },
          { name: 'note', label: 'ملاحظة للناشر (اختياري)', type: 'textarea', full: true },
        ],
        onSubmit: async (v, close) => {
          const { data, error } = await db.rpc('admin_decide_payout', {
            p_id: r.id, p_approve: true, p_note: String(v.note || '').trim(), p_ref: String(v.ref || '').trim(),
          });
          if (error) { ui.toast(isMissingFn(error) ? UPDATE23 : MEC.humanError(error), 'error'); throw error; }
          if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error', 6000); throw new Error('fail'); }
          ui.toast((data && data.message) || 'تم تعليم الطلب «محوّل» ✅', 'success', 5000);
          after(close);
        },
      });
    };

    const xb = el.querySelector('[data-reject]');
    if (xb) xb.onclick = () => {
      ui.openForm({
        title: 'رفض طلب السحب',
        submitLabel: 'رفض',
        fields: [
          { name: 'reason', label: 'السبب (يوصل الناشر بالإشعار)', type: 'textarea', full: true, required: true,
            placeholder: 'مثلاً: رمز الـQR مو واضح / الرصيد عليه إرجاع…' },
        ],
        onSubmit: async (v, close) => {
          const why = String(v.reason || '').trim();
          if (why.length < 3) { ui.toast('اكتب سبب الرفض.', 'error'); throw new Error('short'); }
          const { data, error } = await db.rpc('admin_decide_payout',
            { p_id: r.id, p_approve: false, p_note: why, p_ref: '' });
          if (error) { ui.toast(isMissingFn(error) ? UPDATE23 : MEC.humanError(error), 'error'); throw error; }
          if (data && data.success === false) { ui.toast(data.message || 'ما زبط', 'error'); throw new Error('fail'); }
          ui.toast((data && data.message) || 'تم رفض الطلب ووصل للناشر إشعار بالسبب.', 'success');
          after(close);
        },
      });
    };

    return el;
  }

  async function render(host) {
    host.innerHTML = '';
    // جايين من بطاقة التنبيه على طلب معيّن ← منبلّش بالمعلّقة
    if (MEC.payoutsFocus) filter = 'pending';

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
      let rows;
      try {
        const { data, error } = await db.rpc('admin_payout_requests', {
          p_status: filter === 'all' ? null : filter,
        });
        if (error) throw error;
        rows = newestFirst(data || []);
      } catch (e) {
        // ما في قراءة احتياطية: جدول السحوبات بلا سياسات، فبلا الدالة ما في شي ينعرض
        body.innerHTML = '';
        body.appendChild(ui.emptyState({
          icon: isMissingFn(e) || isDenied(e) ? 'key' : 'alert',
          title: isMissingFn(e) ? 'ناقص خطوة وحدة'
            : isDenied(e) ? 'لا تملك صلاحية لهذه الصفحة' : 'تعذّر جلب الطلبات',
          sub: isMissingFn(e)
            ? 'شغّل ملف database/update23 في Supabase ← SQL Editor، ثم أعد فتح الصفحة.'
            : isDenied(e) ? '' : MEC.humanError(e),
        }));
        return;
      }

      // الطلب المطلوب مو بهالتبويب (انبتّ فيه مثلاً) ← منفتّش عليه بـ«الكل» مرة وحدة
      const focusId = MEC.payoutsFocus || null;
      if (focusId && filter !== 'all' && !rows.some((r) => r.id === focusId)) {
        filter = 'all';
        setTab('all');
        return reload(opts);
      }
      MEC.payoutsFocus = null;

      body.innerHTML = '';
      if (MEC.moneyWatch) MEC.moneyWatch.poll();   // يضل رقم القائمة مطابق بعد أي قرار

      if (!rows.length) {
        body.appendChild(ui.emptyState({
          icon: 'inbox',
          title: filter === 'pending' ? 'ما في طلبات سحب بانتظار التحويل' : 'لا توجد نتائج',
          sub: filter === 'pending'
            ? 'أول ما يطلب ناشر سحب أرباحه رح يظهر طلبه هون، ومعه تنبيه بأي صفحة.' : '',
        }));
        return;
      }

      const head = document.createElement('div');
      head.className = 'muted';
      head.style.cssText = 'font-weight:800;margin-bottom:12px';
      const pend = rows.filter((r) => r.status === 'pending');
      const pendTotal = pend.reduce((t, r) => t + Number(r.amount || 0), 0);
      head.textContent = rows.length + (rows.length === 1 ? ' طلب' : ' طلبات') +
        (pend.length && filter !== 'paid' && filter !== 'rejected' ? ' · المعلّق بمجموع ' + money(pendTotal) : '');
      body.appendChild(head);

      rows.forEach((r) => body.appendChild(reqCard(r, () => reload())));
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
    MEC.payoutsReload = (opts) => {
      if (!body.isConnected) return;
      if (MEC.payoutsFocus && filter !== 'pending') { filter = 'pending'; setTab('pending'); }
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

  MEC.register('payouts', { title: 'طلبات السحب', render });
})();
