/* تنبيه فوري لطلبات الإرجاع وطلبات سحب الأرباح — بنفس روح تنبيه الشراء (purchase_alerts.js):
   أول ما طالب يطلب يرجّع دورة دفع حقّها، أو ناشر يطلب يسحب أرباحه، بتطلع بطاقة بأي صفحة باللوحة
   (مع إيصال الشراء أو رمز شام كاش تبع الناشر) + نفس الرنّة + إشعار عالجهاز + عدّاد بعنوان التبويب
   + رقم جنب «طلبات الإرجاع» و«طلبات السحب».
   - الفحص كل ١٥ ثانية عبر admin_money_pending (update23)، والتطبيق «بيدقّ جرس» ببث فاضي على قناة
     mec-money-watch (refund / payout) أول ما ينجح الطلب ⇒ فحص فوري. البث ما فيه معلومات ولا بنوثق فيه.
   - قبل update23: الإرجاع بينقرا مباشرة من content_reports (سياسة «own content reports» بتسمح للمالك
     والمدير العام والدعم)، والسحب ما إلو قراءة (الجدول بلا سياسات) ⇒ بيشتغل بعد update23 بس.
     ومنرجع نجرّب الدالة كل عاشر فحص، فبيتحوّل لحالو أول ما ينشغّل الملف بلا تحديث للصفحة.
   - الرنّة وصندوق البطاقات وعدّاد العنوان مشتركين مع تنبيه الشراء (MEC.purchaseWatch).
   - طلبات اشتراك مكتبة البكلوريا من الموقع (update29) بتمرق من هون كمان: قراءة لحالها
     (admin_bac_pending_count ثم admin_bac_orders)، فأي عطل بالإرجاع والسحب ما بيوقّفها والعكس.
   - مين بيشوف شو: الإرجاع للمالك/المدير العام/الدعم/الأدمن، والسحب للمالك والمدير العام بس
     (نفس بوابات السيرفر mec_can_see_refunds و mec_can_pay_publishers). */
window.MEC = window.MEC || {};
MEC.moneyWatch = (function () {
  const esc = MEC.esc, icon = MEC.icon;
  const POLL_MS = 15000;      // الفحص الاحتياطي (بيشتغل دائماً)
  const MAX_CARDS = 4;        // لكل نوع: أكتر من هيك منجمعهم ببطاقة وحدة
  const MAX_IDS = 400;        // قدّيش منتذكّر معرّفات شفناها
  const SINCE_SLACK_MS = 5 * 60 * 1000;
  const CARD_SEL = '.pa-card[data-src="money"]';

  const can = (k) => { try { return !!MEC.auth.can[k]; } catch (e) { return false; } };
  const KINDS = {
    refund: {
      route: 'refunds', emoji: '↩️', flip: '↩️ طلب إرجاع جديد!',
      gate: () => can('canSupportOps'), focus: 'refundsFocus', reload: 'refundsReload',
    },
    payout: {
      route: 'payouts', emoji: '💸', flip: '💸 طلب سحب جديد!',
      gate: () => can('isAdmin'), focus: 'payoutsFocus', reload: 'payoutsReload',
    },
    bac: {
      route: 'bac_store', emoji: '📚', flip: '📚 طلب اشتراك بكلوريا جديد!',
      gate: () => can('canSupportOps'), focus: 'bacStoreFocus', reload: 'bacStoreReload',
    },
  };
  const K = Object.keys(KINDS);

  let started = false, timer = null, channel = null, kickTimer = null;
  let polling = false, again = false, wired = false, pollNo = 0;
  let mode = 'rpc';           // rpc = admin_money_pending | table = قبل update23 (الإرجاع بس، قراءة مباشرة)
  // لكل نوع: state = { init, since, ids[] } محفوظة بالمتصفح، known = يلي تعامل معها هالتبويب،
  // unack = يلي تنبّهنا عليها ولسا ما حدا فتحها، count = رقم الشارة، on = السيرفر/الصلاحيات بتسمح
  const S = {};
  K.forEach((k) => { S[k] = { state: null, known: new Set(), unack: new Set(), count: 0, on: false }; });

  const db = () => MEC.db;
  const pw = () => MEC.purchaseWatch || null;
  const routeKey = () => (location.hash || '').replace(/^#\//, '') || 'dashboard';
  const num = (n) => MEC.fmt.num(n || 0);
  const clip = (s, n) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

  const errText = (e) => ((e && (e.message || '')) + ' ' + ((e && e.code) || ''));
  const isMissingFn = (e) => /PGRST202|42883|could not find the function/i.test(errText(e));
  const isDenied = (e) => /42501|permission denied/i.test(errText(e));
  // رفض صلاحيات أو جدول/عمود ناقص (مو قطعة نت)
  function isHardError(e, status) {
    const code = String((e && e.code) || '');
    const st = Number(status || (e && e.status) || 0);
    return st === 401 || st === 403 || /^(42501|42P01|42703|PGRST)/i.test(code) ||
      /permission denied|row-level security|does not exist|schema cache/i.test(String((e && e.message) || ''));
  }

  // ── الذاكرة (localStorage) — لكل نوع لحالو ──
  const lsKey = (k) => 'mec-money-seen:' + k + ':' + ((MEC.auth.user && MEC.auth.user.id) || 'x');
  function readStore(k) {
    try {
      const o = JSON.parse(localStorage.getItem(lsKey(k)) || 'null');
      if (o && Array.isArray(o.ids)) return { init: !!o.init, since: o.since || null, ids: o.ids.slice(-MAX_IDS) };
    } catch (e) {}
    return { init: false, since: null, ids: [] };
  }
  function saveStore(k) {
    const st = S[k].state;
    st.init = true;
    try {
      // ندمج مع أي تبويب تاني كتب قبلنا
      const other = readStore(k);
      st.ids = Array.from(new Set(other.ids.concat(st.ids))).slice(-MAX_IDS);
      st.since = newer(other.since, st.since);
      localStorage.setItem(lsKey(k), JSON.stringify(st));
    } catch (e) {}
  }
  // دمج يلي كتبو تبويب تاني (بلا كتابة) — حتى ما يرنّ تبويبين على نفس الطلب
  function mergeStore(k) {
    const st = S[k].state;
    if (!st) return;
    const other = readStore(k);
    if (other.init) st.init = true;
    st.ids = Array.from(new Set(other.ids.concat(st.ids))).slice(-MAX_IDS);
    st.since = newer(other.since, st.since);
  }
  // المقارنة بتوقيت السيرفر حصراً (created_at) — ساعة الجهاز ممكن تكون غلط
  const ms = (d) => { const t = Date.parse(d); return isNaN(t) ? 0 : t; };
  function newer(a, b) { if (!a) return b || null; if (!b) return a; return ms(a) >= ms(b) ? a : b; }

  // ── قبل update23: صفوف الإرجاع من content_reports + تفاصيل العرض من مصادر مسموحة للموظف ──
  //    (للمراقب ولصفحة «طلبات الإرجاع» بوضع القراءة بس). كل مصدر لحالو وبصمت: أي نقص بيخلّي حقل فاضي بس.
  const REPORT_COLS = 'id,user_id,course_id,reason,note,status,admin_note,created_at,decided_at,decided_by,context';
  const STATUS = { open: 'pending', approved: 'approved', rejected: 'rejected', dismissed: 'rejected' };
  // الملاحظة شكلها: «طلب إرجاع لدورة «X». السبب: Y» (student_leave_course)
  const titleFromNote = (n) => { const m = /«([^»]+)»/.exec(String(n || '')); return m ? m[1].trim() : ''; };
  const reasonFromNote = (n) => { const m = /السبب:\s*([\s\S]*)$/.exec(String(n || '')); return m ? m[1].trim() : ''; };

  async function legacyRefunds(reports) {
    const rows = (reports || []).map((r) => {
      const ctx = (r.context && typeof r.context === 'object') ? r.context : {};
      const amt = (ctx.amount != null && ctx.amount !== '' && isFinite(Number(ctx.amount))) ? Number(ctx.amount) : 0;
      return {
        id: r.id, status: STATUS[r.status] || 'closed', raw_status: r.status, reason: r.reason, note: r.note || '',
        student_reason: String(ctx.reason || '').trim() || reasonFromNote(r.note) || String(r.note || '').trim(),
        admin_note: r.admin_note || '', created_at: r.created_at, decided_at: r.decided_at || null,
        decided_by: r.decided_by || null, decided_by_name: '',
        course_id: r.course_id, course_title: titleFromNote(r.note), publisher_name: '',
        student_id: r.user_id, student_name: '', student_email: '', student_phone: '',
        purchase: null, purchase_known: false, refund_amount: amt,
        transfer_ref: ctx.transfer_ref || '', can_approve: false, legacy: true,
      };
    });
    if (!rows.length) return rows;
    const c = db();

    // ① الشراء (إيصال + مبلغ + اسم الطالب والدورة والناشر) — نفس دالة صفحة الشراء، مسموحة للموظفين
    try {
      const { data, error } = await c.rpc('admin_list_purchase_requests', { p_status: 'approved' });
      if (!error && Array.isArray(data)) {
        const best = new Map();
        data.forEach((p) => {
          if (p.lesson_id) return;   // شراء ملف لحالو مو شراء الدورة
          const key = p.user_id + ':' + p.course_id;
          const cur = best.get(key);
          if (!cur || ms(p.decided_at || p.created_at) > ms(cur.decided_at || cur.created_at)) best.set(key, p);
        });
        rows.forEach((r) => {
          r.purchase_known = true;
          const p = best.get(r.student_id + ':' + r.course_id);
          if (!p) return;
          r.purchase = {
            id: p.id, amount: p.amount, status: p.status, receipt_path: p.receipt_path || '',
            sham_ref: p.sham_ref || '', decided_at: p.decided_at || null,
          };
          r.refund_amount = Number(p.amount || 0) || r.refund_amount;
          r.course_title = p.course_title || r.course_title;
          r.publisher_name = p.publisher_name || r.publisher_name;
          r.student_name = p.buyer_name || r.student_name;
          r.student_email = p.buyer_email || r.student_email;
        });
      }
    } catch (e) {}

    // ② عنوان الدورة واسم الناشر لمين ما إلو شراء (انفتحت بكود مثلاً)
    try {
      const need = Array.from(new Set(rows.filter((r) => !r.publisher_name && r.course_id).map((r) => r.course_id)));
      if (need.length) {
        const { data: cs, error } = await c.from('teacher_courses').select('id,title,publisher_id').in('id', need);
        if (!error && Array.isArray(cs)) {
          const cmap = new Map(cs.map((x) => [x.id, x]));
          let pmap = new Map();
          const pids = Array.from(new Set(cs.map((x) => x.publisher_id).filter(Boolean)));
          if (pids.length) {
            try {
              const { data: ps, error: pe } = await c.from('publishers').select('id,display_name').in('id', pids);
              if (!pe && Array.isArray(ps)) pmap = new Map(ps.map((x) => [x.id, x.display_name]));
            } catch (e) {}
          }
          rows.forEach((r) => {
            const co = cmap.get(r.course_id);
            if (!co) return;
            r.course_title = r.course_title || co.title || '';
            r.publisher_name = r.publisher_name || pmap.get(co.publisher_id) || '';
          });
        }
      }
    } catch (e) {}

    // ③ اسم الطالب وإيميله وموبايله
    try {
      const ids = Array.from(new Set(rows.map((r) => r.student_id).filter(Boolean))).slice(0, 100);
      if (ids.length) {
        const { data: us, error } = await c.from('users').select('id,full_name,email,phone').in('id', ids);
        if (!error && Array.isArray(us)) {
          const umap = new Map(us.map((u) => [u.id, u]));
          rows.forEach((r) => {
            const u = umap.get(r.student_id);
            if (!u) return;
            r.student_name = r.student_name || u.full_name || '';
            r.student_email = r.student_email || u.email || '';
            r.student_phone = r.student_phone || u.phone || '';
          });
        } else if (pw() && pw().withPhones) {
          const tmp = await pw().withPhones(rows.map((r) => ({ id: r.id, user_id: r.student_id })));
          const tmap = new Map((tmp || []).map((t) => [t.id, t]));
          rows.forEach((r) => {
            const t = tmap.get(r.id);
            if (!t) return;
            r.student_name = r.student_name || t.buyer_name || '';
            r.student_phone = r.student_phone || t.buyer_phone || '';
          });
        }
      }
    } catch (e) {}

    // ④ مين قرّر (للصفوف المبتوت فيها)
    if (rows.some((r) => r.decided_by)) {
      try { if (MEC.loadStaffMap) await MEC.loadStaffMap(); } catch (e) {}
      rows.forEach((r) => { if (r.decided_by && MEC.staffName) r.decided_by_name = MEC.staffName(r.decided_by); });
    }

    // ما في شراء بشام كاش (بس إذا قدرنا نفتّش أصلاً)
    rows.forEach((r) => { r.approve_block = (r.status === 'pending' && r.purchase_known && !r.purchase) ? 'no_purchase' : null; });
    return rows;
  }

  // ── جلب المعلّق ──
  async function fetchPending() {
    if (mode === 'rpc' || pollNo % 10 === 0) {
      const { data, error } = await db().rpc('admin_money_pending');
      if (!error) {
        mode = 'rpc';
        const d = data || {};
        const part = (list, count) => Array.isArray(list)
          ? { rows: list, count: count == null ? list.length : Number(count) || 0 } : null;
        return { rich: true, refund: part(d.refunds, d.refunds_count), payout: part(d.payouts, d.payouts_count) };
      }
      // قطعة نت عابرة ⇒ الخطأ بيطلع والفحص الجاي بيجرّب. الدالة ناقصة (قبل update23) أو مرفوضة ⇒ قراءة مباشرة
      if (!isMissingFn(error) && !isDenied(error)) throw error;
      mode = 'table';
    }
    const { data, error, count, status } = await db().from('content_reports')
      .select('id,created_at', { count: 'exact' })
      .in('reason', ['refund', 'cancel']).eq('status', 'open')
      .order('created_at', { ascending: false }).limit(40);
    if (error) {
      if (isHardError(error, status)) return { rich: false, refund: null, payout: null };   // ما منقدر نقرا ⇒ بلا تنبيه
      throw error;
    }
    const rows = data || [];
    return { rich: false, refund: { rows, count: count == null ? rows.length : count }, payout: null };
  }

  // طلبات اشتراك البكلوريا — undefined = قطعة نت (منضل على آخر رقم)، null = الميزة مو موجودة أو ممنوعة
  async function fetchBac() {
    if (!KINDS.bac.gate()) return null;
    const call = (fn, args) => (MEC.bacMock ? MEC.bacMock.rpc(fn, args) : db().rpc(fn, args));
    try {
      const c = await call('admin_bac_pending_count', {});
      if (c.error) return isMissingFn(c.error) || isDenied(c.error) ? null : undefined;
      const count = Number(c.data || 0);
      if (!count) return { rows: [], count: 0 };
      const { data, error } = await call('admin_bac_orders', { p_status: 'pending', p_search: '', p_limit: 100 });
      if (error || !Array.isArray(data)) return undefined;
      return { rows: data, count: Math.max(count, data.length) };
    } catch (e) { return undefined; }
  }

  // تفاصيل العرض للجديد بس — أي نقص ما بيوقّف التنبيه (البطاقة بتطلع بالموجود)
  function mergeById(list, data) {
    const map = new Map((data || []).map((x) => [x.id, x]));
    return list.map((r) => Object.assign({}, r, map.get(r.id) || {}));
  }
  async function enrich(k, list, rich) {
    if (k === 'bac') return list;   // صفوف admin_bac_orders كاملة أصلاً
    try {
      if (k === 'payout') {
        const { data, error } = await db().rpc('admin_payout_requests', { p_status: 'pending' });
        return (!error && Array.isArray(data)) ? mergeById(list, data) : list;
      }
      if (rich) {
        const { data, error } = await db().rpc('admin_refund_requests', { p_status: 'pending' });
        if (!error && Array.isArray(data)) return mergeById(list, data);
      }
      const { data, error } = await db().from('content_reports').select(REPORT_COLS).in('id', list.map((r) => r.id));
      if (error || !Array.isArray(data)) return list;
      return mergeById(list, await legacyRefunds(data));
    } catch (e) { return list; }
  }

  // ── الفحص ──
  // مين الجديد؟ (جوّا القفل المشترك بين التبويبات) — نفس منطق تنبيه الشراء بالضبط
  function judge(k, rows) {
    const s = S[k];
    mergeStore(k);   // يلي سجّلو تبويب تاني قبلنا
    const stored = new Set(s.state.ids);
    if (!s.state.init) {
      // أول تشغيل على هالمتصفح: الموجود «قديم» — بيبيّن بالرقم وببطاقة هادية وحدة، بلا رنّة
      rows.forEach((r) => { stored.add(r.id); s.known.add(r.id); });
      s.state.ids = Array.from(stored);
      s.state.since = rows.reduce((a, r) => newer(a, r.created_at), s.state.since);
      saveStore(k);
      return rows.length ? { first: true } : null;
    }
    // هامش ٥ دقايق: طلبين انحفظوا بنفس اللحظة ممكن يوصلوا بترتيب معكوس
    const sinceMs = s.state.since ? ms(s.state.since) - SINCE_SLACK_MS : 0;
    const list = rows.filter((r) => !s.known.has(r.id) && (!sinceMs || ms(r.created_at) >= sinceMs));
    if (!list.length) return null;
    const loud = list.some((r) => !stored.has(r.id));   // نحنا أول تبويب بيشوفها؟
    list.forEach((r) => { s.known.add(r.id); if (!stored.has(r.id)) s.state.ids.push(r.id); });
    s.state.since = list.reduce((a, r) => newer(a, r.created_at), s.state.since);
    saveStore(k);
    return { list, loud };
  }

  async function poll() {
    if (!started) return;
    if (polling) { again = true; return; }
    polling = true;
    try {
      const bacJob = fetchBac();
      let res = null, failed = null;
      try { res = await fetchPending(); } catch (e) { failed = e; }
      const bac = await bacJob;
      pollNo++;
      for (const k of K) {
        const s = S[k], cfg = KINDS[k];
        if (k === 'bac' ? bac === undefined : !res) continue;   // هالمصدر ما جاوب: منخلّي آخر حالة
        const part = cfg.gate() ? (k === 'bac' ? bac : res[k]) : null;
        s.on = !!part;
        s.count = part ? part.count : 0;
        MEC.setBadge(cfg.route, s.count);
        if (!part) { if (s.unack.size) clearKind(k); continue; }
        const verdict = await withLock(() => judge(k, part.rows));
        if (!verdict) continue;
        if (verdict.first) {
          if (s.count > 0 && routeKey() !== cfg.route) showQuiet(k, s.count);
          continue;
        }
        const full = await enrich(k, verdict.list, !!(res && res.rich));
        announce(k, full, verdict.loud);
      }
      if (failed) throw failed;
    } catch (e) {
      console.warn('[money-watch]', e && e.message ? e.message : e);
    } finally {
      polling = false;
      if (again) { again = false; setTimeout(poll, 400); }
    }
  }
  function kick() { clearTimeout(kickTimer); kickTimer = setTimeout(poll, 250); }

  // قفل مشترك بين تبويبات نفس المتصفح (Web Locks) — وإذا المتصفح ما بيدعمه منكمّل بلاه
  function withLock(fn) {
    try {
      if (navigator.locks && navigator.locks.request) return navigator.locks.request('mec-money-seen', () => fn());
    } catch (e) {}
    return Promise.resolve().then(fn);
  }

  // ── العرض (بنفس صندوق بطاقات الشراء) ──
  function host() {
    ensureStyle();
    if (pw() && pw().host) return pw().host();
    let h = document.getElementById('purchase-alerts');
    if (!h) { h = document.createElement('div'); h.id = 'purchase-alerts'; document.body.appendChild(h); }
    return h;
  }
  const kindSel = (k) => CARD_SEL + '[data-kind="' + k + '"]';
  function trimCards(h, k) {
    const cards = h.querySelectorAll(kindSel(k));
    for (let i = MAX_CARDS; i < cards.length; i++) cards[i].remove();   // الأقدم تحت
  }
  function newCard(k, type) {
    const el = document.createElement('div');
    el.className = 'pa-card';
    el.dataset.src = 'money';
    el.dataset.kind = k;
    el.dataset.type = type;
    return el;
  }
  function headHtml(k, titleText, time) {
    return `
      <div class="pa-head">
        <span class="pa-emoji">${KINDS[k].emoji}</span>
        <div class="pa-title">${esc(titleText)}</div>
        ${time ? `<span class="pa-time">${esc(MEC.fmt.dateTime(time))}</span>` : ''}
        <button class="pa-x" type="button" title="إخفاء" data-x>${icon('x')}</button>
      </div>`;
  }
  function actionsHtml(openLabel) {
    return `
      <div class="pa-actions">
        <button class="btn btn-sm btn-primary" type="button" data-open>${icon('eye')}${esc(openLabel)}</button>
        <button class="btn btn-sm btn-ghost" type="button" data-x>بعدين</button>
      </div>`;
  }
  const bacPrice = (r) => num(Number(r.snap_price || 0)) + ' ' + (r.snap_currency || 'ل.س');
  const bacTitle = (r) => (r.snap_title || 'اشتراك') + (r.snap_plan_label ? ' · ' + r.snap_plan_label : '');
  const refundAmount = (r) => Number(r.refund_amount || (r.purchase && r.purchase.amount) || 0);

  function showCard(k, r) {
    const h = host();
    const el = newCard(k, 'req');
    el.dataset.id = r.id;
    let label = '', proof = null, info = '';
    if (k === 'refund') {
      const amount = refundAmount(r);
      const contact = r.student_phone || r.student_email || '';
      const reason = String(r.student_reason || '').trim() || reasonFromNote(r.note);
      const known = r.purchase_known === true || Object.prototype.hasOwnProperty.call(r, 'purchase');
      const rp = r.purchase && r.purchase.receipt_path;
      label = rp ? 'إيصال الشراء' : (r.purchase ? 'بعت رقم الإشعار بس' : (known ? 'ما في إيصال شراء' : 'إيصال الشراء'));
      proof = MEC.receipts ? MEC.receipts.thumb(rp || null, 104) : null;
      info = `
        <div class="pa-course">${esc(r.course_title || titleFromNote(r.note) || 'دورة')}</div>
        ${amount > 0 ? `<div class="pa-amount">دفع ${esc(num(amount))} ل.س جديدة</div>` : ''}
        <div class="pa-line">الطالب: <b>${esc(r.student_name || '—')}</b></div>
        ${contact ? `<div class="pa-line"><span class="pa-ltr-inline" dir="ltr">${esc(contact)}</span></div>` : ''}
        ${reason ? `<div class="pa-line">السبب: «${esc(clip(reason, 140))}»</div>` : ''}
        ${r.publisher_name ? `<div class="pa-line">الناشر: ${esc(r.publisher_name)}</div>` : ''}`;
    } else if (k === 'bac') {
      label = 'إيصال التحويل';
      proof = MEC.receipts && !MEC.bacMock ? MEC.receipts.thumb(r.receipt_path || null, 104) : null;
      info = `
        <div class="pa-course">${esc(bacTitle(r))}</div>
        <div class="pa-amount">${esc(bacPrice(r))}</div>
        <div class="pa-line">الطالب: <b>${esc(r.buyer_name || '—')}</b></div>
        ${r.buyer_email ? `<div class="pa-line"><span class="pa-ltr-inline" dir="ltr">${esc(r.buyer_email)}</span></div>` : ''}
        ${r.sham_ref ? `<div class="pa-line">رقم الإشعار: <span class="pa-ltr-inline" dir="ltr">${esc(r.sham_ref)}</span></div>` : ''}
        ${r.dup_receipt ? '<div class="pa-line" style="color:var(--danger)">نفس صورة الإيصال مرفوعة بطلب تاني</div>' : ''}`;
    } else {
      const contact = r.requester_phone || r.publisher_phone || '';
      label = r.qr_ok ? 'رمز شام كاش تبعه' : 'رمز QR مو من التطبيق';
      proof = MEC.receipts && MEC.receipts.thumbUrl ? MEC.receipts.thumbUrl(r.qr_ok ? r.sham_qr : '', 104) : null;
      info = `
        <div class="pa-course">${esc(r.publisher_name || 'ناشر')}</div>
        ${r.amount != null ? `<div class="pa-amount">${esc(num(r.amount))} ل.س جديدة</div>` : ''}
        ${r.wallet_balance != null ? `<div class="pa-line">رصيده: <b>${esc(num(r.wallet_balance))} ل.س جديدة</b></div>` : ''}
        ${r.enough === false ? '<div class="pa-line" style="color:var(--danger)">الرصيد ما بيكفي</div>' : ''}
        ${r.requester_name ? `<div class="pa-line">صاحب الحساب: <b>${esc(r.requester_name)}</b></div>` : ''}
        ${contact ? `<div class="pa-line"><span class="pa-ltr-inline" dir="ltr">${esc(contact)}</span></div>` : ''}
        ${r.note ? `<div class="pa-line">ملاحظته: ${esc(clip(r.note, 120))}</div>` : ''}`;
    }
    el.innerHTML = headHtml(k, k === 'refund' ? 'طلب إرجاع جديد' : k === 'bac' ? 'طلب اشتراك بكلوريا جديد' : 'طلب سحب أرباح جديد', r.created_at) + `
      <div class="pa-body">
        <div class="pa-proof"><div class="pa-proof-label">${esc(label)}</div></div>
        <div class="pa-info">${info}</div>
      </div>` + actionsHtml('افتح الطلب');
    if (proof) { const box = el.querySelector('.pa-proof'); box.insertBefore(proof, box.firstChild); }
    el.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => dismiss(k, el, [r.id]); });
    el.querySelector('[data-open]').onclick = () => open(k, r.id);
    h.insertBefore(el, h.firstChild);
    trimCards(h, k);
  }

  function showSummary(k, rows) {
    const h = host();
    const ids = rows.map((r) => r.id);
    const el = newCard(k, 'sum');
    let titleText, line;
    if (k === 'refund') {
      titleText = rows.length + ' طلبات إرجاع جديدة';
      line = 'وصلت طلبات إرجاع جديدة، كل طلب ومعو سببه وإيصال الشراء.';
    } else if (k === 'bac') {
      titleText = rows.length + ' طلبات اشتراك بكلوريا جديدة';
      line = 'طلاب دفعوا من الموقع وناطرين تتأكدوا من وصول المبلغ.';
    } else {
      const total = rows.reduce((t, r) => t + Number(r.amount || 0), 0);
      titleText = rows.length + ' طلبات سحب جديدة';
      line = 'ناشرين طلبوا سحب أرباحهم' + (total > 0 ? ' بمجموع ' + num(total) + ' ل.س جديدة' : '') + '.';
    }
    el.innerHTML = headHtml(k, titleText, null) + `
      <div class="pa-info" style="padding:2px 2px 0"><div class="pa-line">${esc(line)}</div></div>` +
      actionsHtml('افتح الطلبات');
    el.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => dismiss(k, el, ids); });
    el.querySelector('[data-open]').onclick = () => open(k, null);
    h.insertBefore(el, h.firstChild);
    trimCards(h, k);
  }

  // أول تشغيل على هالمتصفح والطلبات موجودة من قبل: بطاقة وحدة هادية (بلا رنّة ولا إشعار ولا عدّاد)
  function showQuiet(k, n) {
    const h = host();
    if (h.querySelector(kindSel(k) + '[data-type="quiet"]')) return;
    const el = newCard(k, 'quiet');
    const titleText = k === 'refund'
      ? (n === 1 ? 'عندك طلب إرجاع مفتوح' : 'عندك ' + n + ' طلبات إرجاع مفتوحة')
      : k === 'bac'
      ? (n === 1 ? 'عندك طلب اشتراك بكلوريا قيد المراجعة' : 'عندك ' + n + ' طلبات اشتراك بكلوريا قيد المراجعة')
      : (n === 1 ? 'عندك طلب سحب بانتظار التحويل' : 'عندك ' + n + ' طلبات سحب بانتظار التحويل');
    const line = k === 'refund'
      ? 'طلبات وصلت من قبل ولسا ما حدا قرّر فيها.'
      : k === 'bac'
      ? 'طلاب دفعوا من الموقع وناطرين تتأكدوا من وصول المبلغ.'
      : 'ناشرين طلبوا سحب أرباحهم ولسا ما حدا حوّلها.';
    el.innerHTML = headHtml(k, titleText, null) + `
      <div class="pa-info" style="padding:2px 2px 0"><div class="pa-line">${esc(line)}</div></div>` +
      actionsHtml(n === 1 ? 'افتح الطلب' : 'افتح الطلبات');
    el.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => el.remove(); });
    el.querySelector('[data-open]').onclick = () => open(k, null);
    h.appendChild(el);
  }

  // loud=false: تبويب تاني من اللوحة سبقنا ورنّ ← هون بطاقة بس، بلا صوت ولا إشعار جهاز
  function announce(k, rows, loud) {
    const s = S[k], cfg = KINDS[k];
    rows = rows.slice().sort((a, b) => ms(a.created_at) - ms(b.created_at));   // الأقدم أولاً ← الأحدث فوق
    rows.forEach((r) => s.unack.add(r.id));
    if (rows.length >= MAX_CARDS) showSummary(k, rows);
    else rows.forEach((r) => showCard(k, r));
    if (loud !== false) {
      try { if (pw() && pw().chime) pw().chime(); } catch (e) {}
      notifyDevice(k, rows);
    }
    title(k);
    // جرس اللوحة (update23 بيكتب سطر «طلب إرجاع/سحب جديد» لكل موظف معني)
    try { if (MEC.notif && MEC.notif.refreshBadge) MEC.notif.refreshBadge(); } catch (e) {}
    // الموظف فاتح الصفحة أصلاً ← منحدّث القائمة قدّامو بهدوء (بلا دوّامة وبلا ما يضيع مكانو)
    if (routeKey() === cfg.route && MEC[cfg.reload]) { try { MEC[cfg.reload]({ quiet: true }); } catch (e) {} }
  }

  function notifyDevice(k, rows) {
    if (k === 'refund') {
      if (rows.length === 1) {
        const r = rows[0], amount = refundAmount(r);
        sysNotify(k, '↩️ طلب إرجاع جديد',
          (r.course_title || titleFromNote(r.note) || 'دورة') + (amount > 0 ? ' — ' + num(amount) + ' ل.س جديدة' : '') +
          '\n' + (r.student_name || 'طالب') + ' طلب يرجّع الدورة', r.id);
      } else {
        sysNotify(k, '↩️ ' + rows.length + ' طلبات إرجاع جديدة', 'افتح اللوحة وشوف الأسباب', null);
      }
    } else if (k === 'bac') {
      if (rows.length === 1) {
        const r = rows[0];
        sysNotify(k, '📚 طلب اشتراك بكلوريا جديد', bacTitle(r) + ' — ' + bacPrice(r) + '\n' + (r.buyer_name || 'طالب') + ' بعت إيصال الدفع', r.id);
      } else {
        sysNotify(k, '📚 ' + rows.length + ' طلبات اشتراك بكلوريا جديدة', 'افتح اللوحة وتأكد من وصول المبالغ', null);
      }
    } else if (rows.length === 1) {
      const r = rows[0];
      sysNotify(k, '💸 طلب سحب أرباح جديد',
        (r.publisher_name || 'ناشر') + ' طلب سحب' + (r.amount != null ? ' ' + num(r.amount) + ' ل.س جديدة' : ' أرباحه'), r.id);
    } else {
      sysNotify(k, '💸 ' + rows.length + ' طلبات سحب جديدة', 'افتح اللوحة وراجع الطلبات', null);
    }
  }

  // ── إشعار الجهاز ──
  async function sysNotify(k, titleText, body, id) {
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      const opts = {
        body, icon: 'assets/logo.png', badge: 'assets/logo.png', dir: 'rtl', lang: 'ar',
        tag: 'mec-' + k + '-' + (id || 'many'), data: { id: id || null, route: KINDS[k].route },
      };
      try {
        const n = new Notification(titleText, opts);
        n.onclick = () => { try { window.focus(); } catch (e) {} open(k, id); n.close(); };
        return;
      } catch (e) { /* أندرويد: الإشعار لازم يمرّ عبر الـService Worker */ }
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && reg.showNotification) await reg.showNotification(titleText, opts);
      }
    } catch (e) {}
  }

  // ── عنوان التبويب (عدّاد مشترك مع الشراء) ──
  function title(k) {
    const p = pw();
    if (p && p.setExtraTitle) p.setExtraTitle('money-' + k, S[k].unack.size, KINDS[k].flip);
  }

  function dismiss(k, el, ids) {
    const s = S[k];
    (ids || []).forEach((id) => s.unack.delete(id));
    if (el) el.remove();
    // إذا ما ضل ولا بطاقة من هالنوع ← منصفّر عدّادو
    const h = document.getElementById('purchase-alerts');
    if (!h || !h.querySelector(kindSel(k) + ':not([data-type="quiet"])')) s.unack.clear();
    title(k);
  }

  function clearKind(k) {
    S[k].unack.clear();
    const h = document.getElementById('purchase-alerts');
    if (h) h.querySelectorAll(kindSel(k)).forEach((c) => c.remove());
    title(k);
  }

  // فتح صفحة النوع مركّزة على طلب معيّن (k = النوع أو اسم الصفحة)
  function open(k, id) {
    if (!KINDS[k]) k = K.find((x) => KINDS[x].route === k);
    if (!k) return;
    const cfg = KINDS[k];
    MEC[cfg.focus] = id || null;
    clearKind(k);
    if (routeKey() === cfg.route) { if (MEC[cfg.reload]) MEC[cfg.reload](); }
    else MEC.go(cfg.route);
  }

  // ── القناة الحيّة: بث فاضي من التطبيق ← فحص فوري (ما منقرا محتواه) ──
  function subscribe() {
    try {
      const c = db();
      if (!c || !c.channel) return;
      // قناة لحالها: اللوحة ماسكة قناة mec-purchase-watch أصلاً
      channel = c.channel('mec-money-watch')
        .on('broadcast', { event: 'refund' }, kick)
        .on('broadcast', { event: 'payout' }, kick)
        .subscribe();
    } catch (e) { channel = null; }
  }

  // ── التشغيل ──
  function start() {
    if (started || !db() || !K.some((k) => KINDS[k].gate())) return;
    started = true;
    pollNo = 0;
    mode = 'rpc';
    K.forEach((k) => { const s = S[k]; s.state = readStore(k); s.known = new Set(s.state.ids); });
    try { if (pw() && pw().armAudio) pw().armAudio(); } catch (e) {}
    subscribe();
    poll();
    timer = setInterval(poll, POLL_MS);
    if (wired) return;
    wired = true;
    document.addEventListener('visibilitychange', () => { if (started && !document.hidden) kick(); });
    window.addEventListener('online', () => { if (started) kick(); });
    window.addEventListener('focus', () => { if (started) kick(); });
    // تبويب تاني من اللوحة سجّل طلبات «شفناها» ← مندمجها فوراً حتى ما ننبّه عليها مرة تانية
    window.addEventListener('storage', (e) => {
      if (!started || !e) return;
      K.forEach((k) => { if (e.key === lsKey(k)) mergeStore(k); });
    });
    // القائمة الجانبية بتنرسم من جديد مع كل تنقّل ← منرجّع الرقمين. وفتح صفحة النوع = «شفتهم»
    window.addEventListener('hashchange', () => {
      if (!started) return;
      K.forEach((k) => {
        MEC.setBadge(KINDS[k].route, S[k].on ? S[k].count : 0);
        if (routeKey() === KINDS[k].route) clearKind(k);
      });
    });
    // ضغطة على إشعار الجهاز (جاية من الـService Worker)
    try {
      if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => {
        const d = e && e.data;
        if (started && d && d.type === 'MEC_OPEN_ROUTE') open(d.route, d.id || null);
      });
    } catch (e) {}
  }

  function stop() {
    started = false;
    if (timer) { clearInterval(timer); timer = null; }
    clearTimeout(kickTimer);
    try { if (channel && db().removeChannel) db().removeChannel(channel); } catch (e) {}
    channel = null;
    K.forEach(clearKind);
  }

  let styled = false;
  function ensureStyle() {
    if (pw() && pw().ensureStyle) pw().ensureStyle();   // أساس البطاقات (pa-card…) من تنبيه الشراء
    if (styled) return;
    styled = true;
    const st = document.createElement('style');
    st.id = 'money-alerts-style';
    // لازم تغلب «#purchase-alerts .pa-card» ⇒ نفس المعرّف + خاصية إضافية
    st.textContent = `
      #purchase-alerts .pa-card[data-src="money"]{box-shadow:var(--shadow-lg)}
      #purchase-alerts .pa-card[data-kind="refund"]{border-color:var(--danger)}
      #purchase-alerts .pa-card[data-kind="payout"]{border-color:var(--warning)}
      #purchase-alerts .pa-card[data-kind="bac"]{border-color:var(--brand)}
      #purchase-alerts .pa-card[data-kind="refund"] .pa-title,
      #purchase-alerts .pa-card[data-kind="refund"] .pa-amount{color:var(--danger)}
      #purchase-alerts .pa-card[data-kind="payout"] .pa-title,
      #purchase-alerts .pa-card[data-kind="payout"] .pa-amount{color:#b45309}
      html[data-theme=dark] #purchase-alerts .pa-card[data-kind="payout"] .pa-title,
      html[data-theme=dark] #purchase-alerts .pa-card[data-kind="payout"] .pa-amount{color:var(--warning)}
      #purchase-alerts .pa-card[data-type="quiet"]{border-width:1px}
    `;
    document.head.appendChild(st);
  }

  return { start, stop, poll: kick, open, legacyRefunds };
})();
