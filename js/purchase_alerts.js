/* تنبيه الشراء الفوري — أول ما طالب يحوّل ويبعت إشعار التحويل بتطلع بطاقة
   «🛒 طلب شراء جديد» بأي صفحة باللوحة، ومعها صورة الإشعار (الدليل) + صوت قصير
   + إشعار عالجهاز + عدّاد بعنوان التبويب + رقم جنب «طلبات الشراء».
   بيشتغل بلا أي SQL وبنفس اللحظة: التطبيق أول ما ينجح الإرسال «بيدقّ جرس» برسالة بث
   فاضية على قناة mec-purchase-watch (sham_cash_screen.dart ← _pingStaff) فمنفحص فوراً.
   الرسالة ما فيها معلومات ولا بتنوثق فيها: هي بس بتستعجل الفحص، والطلب نفسو بينقرا من
   القاعدة بصلاحيات الموظف. والفحص كل ١٥ ثانية بيضل شغّال دائماً كضمانة، وإذا الجدول
   منشور بالـRealtime (update14) بيوصل منه كمان — والتكرار ممنوع بالمعرّف. */
window.MEC = window.MEC || {};

/* ───────── إيصالات التحويل: روابط موقّعة + صورة مصغّرة + تكبير ───────── */
MEC.receipts = (function () {
  const esc = MEC.esc, icon = MEC.icon;
  const TTL = 3600;                    // عمر الرابط الموقّع (ثانية)
  const KEEP_MS = 50 * 60 * 1000;      // منعيد استعماله ٥٠ دقيقة
  const cache = new Map();             // path → { url, exp }

  const isPdf = (p) => /\.pdf$/i.test(String(p || ''));

  function cached(path) {
    const c = cache.get(path);
    return c && c.exp > Date.now() ? c.url : null;
  }
  function remember(path, url) { cache.set(path, { url, exp: Date.now() + KEEP_MS }); }

  async function signedUrl(path) {
    if (!path) return null;
    const hit = cached(path);
    if (hit) return hit;
    const { data, error } = await MEC.db.storage.from('receipts').createSignedUrl(path, TTL);
    if (error) throw error;
    remember(path, data.signedUrl);
    return data.signedUrl;
  }

  // توقيع دفعة روابط بطلب واحد (لقائمة الطلبات) — أي فشل هون صامت، والصورة بتطلب رابطها لحالها
  async function presign(paths) {
    const need = Array.from(new Set((paths || []).filter((p) => p && !cached(p))));
    for (let i = 0; i < need.length; i += 100) {
      const chunk = need.slice(i, i + 100);
      try {
        const { data, error } = await MEC.db.storage.from('receipts').createSignedUrls(chunk, TTL);
        if (error || !Array.isArray(data)) continue;
        data.forEach((d, idx) => {
          if (!d || d.error || !d.signedUrl) return;
          const key = d.path && chunk.indexOf(d.path) >= 0 ? d.path : chunk[idx];
          if (key) remember(key, d.signedUrl);
        });
      } catch (e) { /* صامت */ }
    }
  }

  // تكبير الإيصال فوق كل شي (alt اختياري: رمز QR تبع الناشر بطلبات السحب مثلاً)
  function lightbox(url, alt) {
    if (!url) return;
    ensureStyle();
    const back = document.createElement('div');
    back.className = 'rcpt-lightbox';
    back.innerHTML = `
      <div class="rl-bar">
        <a class="btn btn-sm btn-ghost" href="${esc(url)}" target="_blank" rel="noopener">${icon('link')}افتح بتبويب جديد</a>
        <button class="btn btn-sm btn-ghost" type="button" data-x>${icon('x')}إغلاق</button>
      </div>
      <img src="${esc(url)}" alt="${esc(alt || 'إشعار التحويل')}">`;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    function close() { document.removeEventListener('keydown', onKey); back.remove(); }
    back.addEventListener('click', (e) => {
      if (e.target === back || (e.target.closest && e.target.closest('[data-x]'))) close();
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(back);
  }

  // فتح الإيصال: الصورة بتتكبّر، والـPDF بينفتح بتبويب
  async function open(path) {
    const url = await signedUrl(path);
    if (!url) return;
    if (isPdf(path)) window.open(url, '_blank', 'noopener');
    else lightbox(url);
  }

  // صورة مصغّرة للإيصال (بتتحمّل لحالها). size بالبكسل.
  function thumb(path, size) {
    ensureStyle();
    const box = document.createElement('div');
    box.className = 'rcpt-thumb';
    if (size) { box.style.width = size + 'px'; box.style.height = size + 'px'; }
    if (!path) {
      box.classList.add('none');
      box.innerHTML = '<span>بلا صورة</span>';
      return box;
    }
    function fail() {
      box.className = 'rcpt-thumb err';
      box.innerHTML = '<span>ما انفتح الإيصال<br>اضغط لنجرّب مرة تانية</span>';
      box.onclick = () => { cache.delete(path); load(); };
    }
    async function load() {
      box.className = 'rcpt-thumb';
      box.onclick = null;
      box.innerHTML = '<span class="spinner" style="width:18px;height:18px;border-width:2px"></span>';
      try {
        const url = await signedUrl(path);
        if (isPdf(path)) {
          box.classList.add('pdf');
          box.innerHTML = icon('file') + '<span>إيصال PDF<br>اضغط للفتح</span>';
          box.title = 'افتح الإيصال';
          box.onclick = () => window.open(url, '_blank', 'noopener');
          return;
        }
        const img = new Image();
        img.alt = 'إشعار التحويل';
        img.decoding = 'async';
        // الإيصال ممكن يكون ١٠ ميغا وقائمة «الكل» فيها مئات ← ما منحمّل إلا يلي قدّام العين
        img.loading = 'lazy';
        img.onerror = fail;
        img.src = url;
        box.innerHTML = '';
        box.appendChild(img);
        box.title = 'اضغط لتكبير الإيصال';
        box.onclick = () => lightbox(url);
      } catch (e) { fail(); }
    }
    load();
    return box;
  }

  // صورة من رابط عام — رمز QR لحساب شام كاش تبع الناشر (طلبات السحب). منعرضها بس إذا الرابط من
  // مجلد payout_qr بتخزين التطبيق نفسه؛ أي رابط تاني (موقع غريب/مو https) ما بينحمّل أصلاً.
  const PAYOUT_QR_RE = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/avatars\/payout_qr\//i;
  const isQrUrl = (u) => PAYOUT_QR_RE.test(String(u || '').trim());
  function thumbUrl(url, size) {
    ensureStyle();
    const box = document.createElement('div');
    box.className = 'rcpt-thumb';
    if (size) { box.style.width = size + 'px'; box.style.height = size + 'px'; }
    const u = String(url || '').trim();
    if (!isQrUrl(u)) {
      box.classList.add('none');
      box.innerHTML = '<span>بلا صورة</span>';
      return box;
    }
    const img = new Image();
    img.alt = 'رمز QR';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.onerror = () => {
      box.className = 'rcpt-thumb err';
      box.innerHTML = '<span>تعذّر فتح الصورة<br>اضغط لنجرّب بتبويب</span>';
      box.onclick = () => window.open(u, '_blank', 'noopener');
    };
    img.src = u;
    box.appendChild(img);
    box.title = 'اضغط لتكبير الرمز';
    box.onclick = () => lightbox(u, 'رمز QR');
    return box;
  }

  let styled = false;
  function ensureStyle() {
    if (styled) return;
    styled = true;
    const st = document.createElement('style');
    st.id = 'rcpt-style';
    st.textContent = `
      .rcpt-thumb{width:96px;height:96px;flex:none;border-radius:12px;border:1px solid var(--border);
        background:var(--bg-2);overflow:hidden;display:grid;place-items:center;cursor:zoom-in;
        font-size:10.5px;font-weight:800;color:var(--muted);text-align:center;line-height:1.6;padding:0}
      .rcpt-thumb img{width:100%;height:100%;object-fit:cover;display:block}
      .rcpt-thumb:hover{border-color:var(--brand);box-shadow:var(--shadow)}
      .rcpt-thumb.pdf{cursor:pointer;color:var(--brand-deep);background:var(--brand-soft);padding:6px;gap:2px}
      .rcpt-thumb.pdf svg{width:24px;height:24px}
      .rcpt-thumb.none{cursor:default;border-style:dashed}
      .rcpt-thumb.none:hover{border-color:var(--border);box-shadow:none}
      .rcpt-thumb.err{cursor:pointer;color:var(--danger);padding:6px}
      .rcpt-lightbox{position:fixed;inset:0;z-index:300;background:rgba(8,12,20,.88);display:flex;
        flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;
        animation:fade .18s ease both;cursor:zoom-out}
      .rcpt-lightbox img{max-width:min(94vw,1100px);max-height:calc(100vh - 96px);object-fit:contain;
        border-radius:12px;background:#fff;box-shadow:0 20px 60px rgba(0,0,0,.5);cursor:default}
      .rcpt-lightbox .rl-bar{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
      .rcpt-lightbox .rl-bar .btn{background:var(--card);color:var(--text);text-decoration:none}
    `;
    document.head.appendChild(st);
  }

  return { signedUrl, presign, thumb, thumbUrl, isQrUrl, lightbox, open, isPdf };
})();

/* ───────── المراقب العام لطلبات الشراء ───────── */
MEC.purchaseWatch = (function () {
  const esc = MEC.esc, icon = MEC.icon;
  const POLL_MS = 15000;      // الفحص الاحتياطي (بيشتغل دائماً)
  const MAX_CARDS = 4;        // أكتر من هيك منجمعهم ببطاقة وحدة
  const MAX_IDS = 400;        // قدّيش منتذكّر معرّفات شفناها
  const CARD_SEL = '.pa-card[data-kind="req"], .pa-card[data-kind="sum"]';
  const SINCE_SLACK_MS = 5 * 60 * 1000;

  let started = false, timer = null, channel = null, kickTimer = null;
  let polling = false, again = false, firstPoll = true;
  let known = new Set();      // طلبات تعامل معها **هالتبويب** (عرضها أو كانت قديمة لمّا فتح)
  let wired = false;          // مستمعات الصفحة بتنربط مرة وحدة بس (حتى لو توقّف المراقب ورجع اشتغل)
  let pollNo = 0;
  let mode = 'table';         // table = قراءة مباشرة خفيفة | rpc = عبر دالة الإدارة
  let phoneOk = true;         // عمود users.phone ممكن ما يكون موجود
  let state = null;           // { init, since, ids[] } — محفوظة بالمتصفح حتى ما نعيد التنبيه بعد التحديث
  let lastCount = 0;
  let titleTimer = null, titleFlip = false, baseTitle = '';
  const unack = new Set();    // طلبات تنبّهنا عليها ولسا ما حدا فتحها
  // عدّادات تنبيهات تانية بتشارك نفس عنوان التبويب (الإرجاع والسحب — money_alerts.js): key → { n, text }
  const extra = new Map();
  let actx = null;

  const db = () => MEC.db;
  const routeKey = () => (location.hash || '').replace(/^#\//, '') || 'dashboard';
  const allowed = () => {
    try { return !!MEC.auth.can.canSupportOps; } catch (e) { return false; }
  };

  // ── الذاكرة (localStorage) ──
  const lsKey = () => 'mec-purchase-seen:' + ((MEC.auth.user && MEC.auth.user.id) || 'x');
  function readStore() {
    try {
      const o = JSON.parse(localStorage.getItem(lsKey()) || 'null');
      if (o && Array.isArray(o.ids)) return { init: !!o.init, since: o.since || null, ids: o.ids.slice(-MAX_IDS) };
    } catch (e) {}
    return { init: false, since: null, ids: [] };
  }
  function saveStore() {
    state.init = true;
    try {
      // ندمج مع أي تبويب تاني كتب قبلنا
      const other = readStore();
      state.ids = Array.from(new Set(other.ids.concat(state.ids))).slice(-MAX_IDS);
      state.since = newer(other.since, state.since);
      localStorage.setItem(lsKey(), JSON.stringify(state));
    } catch (e) {}
  }
  // دمج يلي كتبو تبويب تاني (بلا كتابة) — حتى ما يرنّ تبويبين على نفس الطلب
  function mergeStore() {
    if (!state) return;
    const other = readStore();
    if (other.init) state.init = true;
    state.ids = Array.from(new Set(other.ids.concat(state.ids))).slice(-MAX_IDS);
    state.since = newer(other.since, state.since);
  }
  // المقارنة بتوقيت السيرفر حصراً (created_at) — ساعة الجهاز ممكن تكون غلط
  const ms = (d) => { const t = Date.parse(d); return isNaN(t) ? 0 : t; };
  function newer(a, b) { if (!a) return b || null; if (!b) return a; return ms(a) >= ms(b) ? a : b; }

  // رفض صلاحيات أو جدول/عمود ناقص (مو قطعة نت)
  function isHardError(e, status) {
    const code = String((e && e.code) || '');
    const st = Number(status || (e && e.status) || 0);
    return st === 401 || st === 403 || /^(42501|42P01|42703|PGRST)/i.test(code) ||
      /permission denied|row-level security|does not exist|schema cache/i.test(String((e && e.message) || ''));
  }

  // ── جلب المعلّق ──
  async function fetchPending() {
    if (mode === 'table') {
      const { data, error, count, status } = await db().from('course_purchase_requests')
        .select('id,user_id,course_id,lesson_id,amount,receipt_path,sham_ref,status,created_at', { count: 'exact' })
        .eq('status', 'pending').order('created_at', { ascending: false }).limit(40);
      if (!error) {
        const rows = data || [];
        return { rows, count: count == null ? rows.length : count, rich: false };
      }
      // منتحوّل نهائياً للدالة (أتقل) بس إذا القراءة المباشرة **مرفوضة أو الجدول/العمود ناقص**.
      // قطعة نت عابرة ما بتغيّر شي: الخطأ بيطلع والفحص الجاي بيجرّب من جديد.
      if (!isHardError(error, status)) throw error;
      mode = 'rpc';
    }
    const { data, error } = await db().rpc('admin_list_purchase_requests', { p_status: 'pending' });
    if (error) throw error;
    const rows = data || [];
    return { rows, count: rows.length, rich: true };
  }

  // تفاصيل العرض (اسم الدورة/الطالب…) — عبر دالة الإدارة، وأي نقص ما بيوقّف التنبيه
  async function enrich(rows, rich) {
    let out = rows;
    if (!rich) {
      try {
        const { data, error } = await db().rpc('admin_list_purchase_requests', { p_status: 'pending' });
        if (!error && Array.isArray(data)) {
          const map = new Map(data.map((x) => [x.id, x]));
          out = rows.map((r) => Object.assign({}, r, map.get(r.id) || {}));
        }
      } catch (e) {}
    }
    return withPhones(out);
  }

  // رقم موبايل الطالب (إذا عمود users.phone موجود والصلاحيات بتسمح) — أول رفض بيوقّف المحاولة نهائياً
  async function withPhones(rows) {
    const need = (rows || []).filter((r) => !r.buyer_phone && r.user_id);
    if (!phoneOk || !need.length) return rows;
    try {
      const ids = Array.from(new Set(need.map((r) => r.user_id))).slice(0, 60);
      const { data, error } = await db().from('users').select('id,full_name,phone').in('id', ids);
      if (error) { phoneOk = false; return rows; }
      const map = new Map((data || []).map((u) => [u.id, u]));
      return rows.map((r) => {
        const u = map.get(r.user_id);
        if (!u) return r;
        return Object.assign({}, r, {
          buyer_phone: r.buyer_phone || u.phone || '',
          buyer_name: r.buyer_name || u.full_name || '',
        });
      });
    } catch (e) { phoneOk = false; return rows; }
  }

  // ── الفحص ──
  async function poll() {
    if (!started) return;
    if (polling) { again = true; return; }
    polling = true;
    try {
      let res = await fetchPending();
      const n = pollNo++;
      if (firstPoll || n % 10 === 0) {
        firstPoll = false;
        // تحقّق (أول مرة ثم كل عاشر فحص): القراءة المباشرة رجّعت صفر والدالة بتقول في معلّق؟
        // يعني الصلاحيات مخبّاية الصفوف بصمت ← منعتمد الدالة
        if (mode === 'table' && res.count === 0) {
          try {
            const { data, error } = await db().rpc('admin_pending_purchases_count');
            if (!error && Number(data || 0) > 0) { mode = 'rpc'; res = await fetchPending(); }
          } catch (e) {}
        }
      }
      lastCount = res.count;
      MEC.setBadge('purchases', lastCount);

      // لوحتين مفتوحتين بتبويبين؟ البطاقة بتطلع بالتنتين، بس **الرنّة وإشعار الجهاز مرة وحدة**:
      // القرار «مين أول واحد شاف الطلب» + تسجيله بيصيروا جوّا قفل مشترك بين التبويبات.
      // (بلا أي تأخير بمؤقّت — المتصفح بيبطّئ مؤقّتات التبويب المخفي، والتنبيه ما لازم يتأخّر.)
      const verdict = await withLock(() => {
        mergeStore();   // يلي سجّلو تبويب تاني قبلنا
        const stored = new Set(state.ids);
        if (!state.init) {
          // أول تشغيل على هالمتصفح: منعتبر الموجود «قديم» — بيبيّن بالرقم بس، بلا تنبيه
          res.rows.forEach((r) => { stored.add(r.id); known.add(r.id); });
          state.ids = Array.from(stored);
          state.since = res.rows.reduce((a, r) => newer(a, r.created_at), state.since);
          saveStore();
          return null;
        }
        // هامش ٥ دقايق: طلبين انحفظوا بنفس اللحظة ممكن يوصلوا بترتيب معكوس — وطلب شراء ضايع أسوأ
        // من أي شي. (المعرّفات هي يلي بتمنع التكرار؛ التاريخ بس لحتى ما نرجّع ننبّه على القديم كتير)
        const sinceMs = state.since ? ms(state.since) - SINCE_SLACK_MS : 0;
        const list = res.rows.filter((r) => !known.has(r.id) && (!sinceMs || ms(r.created_at) >= sinceMs));
        if (!list.length) return null;
        const loud = list.some((r) => !stored.has(r.id));   // نحنا أول تبويب بيشوفها؟
        // منسجّلها «شفناها» قبل العرض — حتى لو صار خطأ بالعرض ما نضل نعيد نفس التنبيه
        list.forEach((r) => { known.add(r.id); if (!stored.has(r.id)) state.ids.push(r.id); });
        state.since = list.reduce((a, r) => newer(a, r.created_at), state.since);
        saveStore();
        return { list, loud };
      });
      if (!verdict) return;
      const fresh = verdict.list;

      const full = await enrich(fresh, res.rich);
      announce(full, verdict.loud);
    } catch (e) {
      console.warn('[purchase-watch]', e && e.message ? e.message : e);
    } finally {
      polling = false;
      if (again) { again = false; setTimeout(poll, 400); }
    }
  }
  function kick() { clearTimeout(kickTimer); kickTimer = setTimeout(poll, 250); }

  // قفل مشترك بين تبويبات نفس المتصفح (Web Locks) — وإذا المتصفح ما بيدعمه منكمّل بلاه
  function withLock(fn) {
    try {
      if (navigator.locks && navigator.locks.request) return navigator.locks.request('mec-purchase-seen', () => fn());
    } catch (e) {}
    return Promise.resolve().then(fn);
  }

  // ── العرض ──
  function host() {
    ensureStyle();
    let h = document.getElementById('purchase-alerts');
    if (!h) { h = document.createElement('div'); h.id = 'purchase-alerts'; document.body.appendChild(h); }
    return h;
  }

  // loud=false: تبويب تاني من اللوحة سبقنا ورنّ ← هون بطاقة بس، بلا صوت ولا إشعار جهاز
  function announce(rows, loud) {
    rows = rows.slice().sort((a, b) => ms(a.created_at) - ms(b.created_at));   // الأقدم أولاً ← الأحدث بيطلع فوق
    rows.forEach((r) => unack.add(r.id));
    if (rows.length >= MAX_CARDS) showSummary(rows);
    else rows.forEach(showCard);
    if (loud !== false) chime();
    if (loud === false) { /* بلا إشعار جهاز */ } else if (rows.length === 1) {
      const r = rows[0];
      // شراء ملف لحالو: «الملف» (الدورة) — وإلا اسم الدورة متل قبل
      const what = r.lesson_id
        ? '«' + (r.lesson_title || 'درس') + '» (' + (r.course_title || 'دورة') + ')'
        : (r.course_title || 'دورة');
      sysNotify('🛒 طلب شراء جديد', what + ' — ' + MEC.fmt.num(r.amount || 0) +
        ' ل.س جديدة\n' + (r.buyer_name || 'طالب') + ' بعت إشعار التحويل', r.id);
    } else {
      sysNotify('🛒 ' + rows.length + ' طلبات شراء جديدة', 'افتح اللوحة وتأكّد من التحويلات', null);
    }
    startTitle();
    // إذا الموظف فاتح صفحة الطلبات أصلاً ← منحدّث القائمة قدّامو
    //    (بهدوء: بلا دوّامة تحميل وبلا ما يضيع مكانو بالصفحة — ممكن يكون عم يدقّق بإيصال)
    if (routeKey() === 'purchases' && MEC.purchasesReload) { try { MEC.purchasesReload({ quiet: true }); } catch (e) {} }
  }

  function trimCards(h) {
    const cards = h.querySelectorAll(CARD_SEL);
    for (let i = MAX_CARDS; i < cards.length; i++) cards[i].remove();   // الأقدم تحت
  }

  function showCard(r) {
    const h = host();
    const el = document.createElement('div');
    el.className = 'pa-card';
    el.dataset.kind = 'req';
    el.dataset.id = r.id;
    const contact = r.buyer_phone || r.buyer_email || '';
    // شراء ملف لحالو (lesson_id): «الملف» · من «الدورة» — وإلا اسم الدورة متل قبل
    const what = r.lesson_id
      ? '«' + (r.lesson_title || 'درس') + '» · من «' + (r.course_title || 'دورة') + '»'
      : (r.course_title || 'دورة');
    el.innerHTML = `
      <div class="pa-head">
        <span class="pa-emoji">🛒</span>
        <div class="pa-title">طلب شراء جديد</div>
        <span class="pa-time">${esc(MEC.fmt.dateTime(r.created_at))}</span>
        <button class="pa-x" type="button" title="إخفاء" data-x>${icon('x')}</button>
      </div>
      <div class="pa-body">
        <div class="pa-proof"><div class="pa-proof-label">الدليل: إشعار التحويل</div></div>
        <div class="pa-info">
          <div class="pa-course">${esc(what)}</div>
          <div class="pa-amount">${esc(MEC.fmt.num(r.amount || 0))} ل.س جديدة</div>
          <div class="pa-line">الطالب: <b>${esc(r.buyer_name || '—')}</b></div>
          ${contact ? `<div class="pa-line"><span class="pa-ltr-inline" dir="ltr">${esc(contact)}</span></div>` : ''}
          ${r.publisher_name ? `<div class="pa-line">الناشر: ${esc(r.publisher_name)}</div>` : ''}
          ${r.sham_ref ? `<div class="pa-line">رقم الإشعار: <b class="pa-ltr-inline" dir="ltr">${esc(r.sham_ref)}</b></div>` : ''}
        </div>
      </div>
      <div class="pa-actions">
        <button class="btn btn-sm btn-primary" type="button" data-open>${icon('eye')}افتح الطلب</button>
        <button class="btn btn-sm btn-ghost" type="button" data-x>بعدين</button>
      </div>`;
    const proof = el.querySelector('.pa-proof');
    proof.insertBefore(MEC.receipts.thumb(r.receipt_path, 104), proof.firstChild);
    if (!r.receipt_path) proof.querySelector('.pa-proof-label').textContent = 'بعت رقم الإشعار بس';
    el.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => dismiss(el, [r.id]); });
    el.querySelector('[data-open]').onclick = () => openRequest(r.id);
    h.insertBefore(el, h.firstChild);
    trimCards(h);
  }

  function showSummary(rows) {
    const h = host();
    const ids = rows.map((r) => r.id);
    const total = rows.reduce((s, r) => s + Number(r.amount || 0), 0);
    const el = document.createElement('div');
    el.className = 'pa-card';
    el.dataset.kind = 'sum';
    el.innerHTML = `
      <div class="pa-head">
        <span class="pa-emoji">🛒</span>
        <div class="pa-title">${esc(String(rows.length))} طلبات شراء جديدة</div>
        <button class="pa-x" type="button" title="إخفاء" data-x>${icon('x')}</button>
      </div>
      <div class="pa-info" style="padding:2px 2px 0">
        <div class="pa-line">وصلت إشعارات تحويل بمجموع <b>${esc(MEC.fmt.num(total))} ل.س جديدة</b> — كل طلب ومعو صورة الإشعار.</div>
      </div>
      <div class="pa-actions">
        <button class="btn btn-sm btn-primary" type="button" data-open>${icon('eye')}افتح الطلبات</button>
        <button class="btn btn-sm btn-ghost" type="button" data-x>بعدين</button>
      </div>`;
    el.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => dismiss(el, ids); });
    el.querySelector('[data-open]').onclick = () => openRequest(null);
    h.insertBefore(el, h.firstChild);
    trimCards(h);
  }

  function dismiss(el, ids) {
    (ids || []).forEach((id) => unack.delete(id));
    if (el) el.remove();
    // إذا ما ضل ولا بطاقة ← منصفّر العدّاد (حتى لو في بطاقات قديمة انشالت لحالها)
    const h = document.getElementById('purchase-alerts');
    if (!h || !h.querySelector(CARD_SEL)) unack.clear();
    startTitle();
  }

  function clearAll() {
    unack.clear();
    const h = document.getElementById('purchase-alerts');
    if (h) h.querySelectorAll(CARD_SEL).forEach((c) => c.remove());
    startTitle();
  }

  // فتح صفحة الطلبات مركّزة على طلب معيّن
  function openRequest(id) {
    MEC.purchaseFocus = id || null;
    clearAll();
    if (routeKey() === 'purchases') { if (MEC.purchasesReload) MEC.purchasesReload(); }
    else MEC.go('purchases');
  }

  // ── عنوان التبويب ──
  // العدّاد = طلبات الشراء + أي تنبيه تاني مسجّل بـ setExtraTitle (الإرجاع والسحب)؛
  // وبلا تنبيهات تانية بيضل متل ما كان بالضبط.
  function titleTotal() {
    let n = unack.size;
    extra.forEach((x) => { n += x.n; });
    return n;
  }
  // النص يلي بيومض والتبويب مخفي: الشراء أولاً، وإلا آخر تنبيه تاني زاد عدده
  function flipText() {
    if (unack.size) return '🛒 طلب شراء جديد!';
    let t = '';
    extra.forEach((x) => { if (x.text) t = x.text; });
    return t || '🔔 تنبيه جديد!';
  }
  function setExtraTitle(key, n, text) {
    n = Number(n) || 0;
    const prev = extra.get(key);
    if (n > 0) {
      if (!prev || n > prev.n) extra.delete(key);   // زاد ⇒ بيصير «الأحدث» بترتيب الخريطة
      extra.set(key, { n, text: text || (prev && prev.text) || '' });
    } else extra.delete(key);
    startTitle();
  }
  function startTitle() {
    if (!titleTotal()) {
      if (titleTimer) { clearInterval(titleTimer); titleTimer = null; }
      if (baseTitle) document.title = baseTitle;
      return;
    }
    if (!baseTitle) baseTitle = document.title;
    const tick = () => {
      const total = titleTotal();
      if (!total) { startTitle(); return; }
      titleFlip = !titleFlip;
      document.title = (document.hidden && titleFlip)
        ? flipText()
        : '(' + total + ') ' + baseTitle;
    };
    tick();
    if (!titleTimer) titleTimer = setInterval(tick, 1000);
  }

  // ── الصوت (نغمة قصيرة بلا ملفات) ──
  let audioArmed = false;
  function armAudio() {
    if (audioArmed) return;
    audioArmed = true;
    const unlock = () => {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!actx) actx = new AC();
        if (actx.state === 'suspended') actx.resume();
      } catch (e) {}
    };
    document.addEventListener('pointerdown', unlock, { passive: true });
    document.addEventListener('keydown', unlock, { passive: true });
  }
  function chime() {
    try {
      if (!actx) return;   // المتصفح ما بيسمح بالصوت قبل أول ضغطة من المستخدم
      if (actx.state === 'suspended') { const p = actx.resume(); if (p && p.catch) p.catch(() => {}); }
      const t0 = actx.currentTime + 0.03;
      [[880, 0], [1174.66, 0.15], [1567.98, 0.30]].forEach(([freq, at]) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t0 + at);
        g.gain.exponentialRampToValueAtTime(0.22, t0 + at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.38);
        o.connect(g); g.connect(actx.destination);
        o.start(t0 + at); o.stop(t0 + at + 0.42);
      });
    } catch (e) {}
  }

  // ── إشعار الجهاز ──
  const canNotify = () => ('Notification' in window);
  async function sysNotify(title, body, id) {
    try {
      if (!canNotify() || Notification.permission !== 'granted') return;
      const opts = {
        body, icon: 'assets/logo.png', badge: 'assets/logo.png', dir: 'rtl', lang: 'ar',
        tag: 'mec-purchase-' + (id || 'many'), data: { id: id || null },
      };
      try {
        const n = new Notification(title, opts);
        n.onclick = () => { try { window.focus(); } catch (e) {} openRequest(id); n.close(); };
        return;
      } catch (e) { /* أندرويد: الإشعار لازم يمرّ عبر الـService Worker */ }
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && reg.showNotification) await reg.showNotification(title, opts);
      }
    } catch (e) {}
  }

  // منسأل مرة وحدة بس، وبلطف — وطلب المتصفح الفعلي ما بيطلع إلا بضغطة الموظف
  function maybeAskPermission() {
    try {
      // فتح اللوحة كملف من الجهاز (تشغيل.bat): إشعارات الجهاز ما بتشتغل هنيك ← ما منسأل
      if (!started || !canNotify() || location.protocol === 'file:') return;
      if (Notification.permission === 'denied') { tellDenied(); return; }
      if (Notification.permission !== 'default') return;
      if (localStorage.getItem('mec-notif-asked') === '1') return;
    } catch (e) { return; }
    const h = host();
    if (h.querySelector('[data-kind="ask"]')) return;
    const el = document.createElement('div');
    el.className = 'pa-card pa-ask';
    el.dataset.kind = 'ask';
    el.innerHTML = `
      <div class="pa-head">
        <span class="pa-emoji">🔔</span>
        <div class="pa-title">بدك تنبيه عالجهاز أول ما حدا يشتري؟</div>
        <button class="pa-x" type="button" title="إخفاء" data-no>${icon('x')}</button>
      </div>
      <div class="pa-info" style="padding:2px 2px 0">
        <div class="pa-line">بيوصلك حتى لو كنت فاتح تبويب تاني أو مصغّر المتصفح.</div>
      </div>
      <div class="pa-actions">
        <button class="btn btn-sm btn-primary" type="button" data-yes>${icon('bell')}فعّل التنبيهات</button>
        <button class="btn btn-sm btn-ghost" type="button" data-no>لا شكراً</button>
      </div>`;
    const done = () => { try { localStorage.setItem('mec-notif-asked', '1'); } catch (e) {} el.remove(); };
    el.querySelectorAll('[data-no]').forEach((b) => { b.onclick = done; });
    el.querySelector('[data-yes]').onclick = () => {
      done();
      try {
        let told = false;
        const after = (p) => {
          if (told) return;
          told = true;
          if (p === 'granted') MEC.ui.toast('تمام — رح يوصلك تنبيه مع كل طلب شراء', 'success');
          else if (p === 'denied') MEC.ui.toast('المتصفح رفض التنبيهات — بتضل البطاقة تطلع هون باللوحة', 'info');
        };
        const p = Notification.requestPermission(after);
        if (p && p.then) p.then(after).catch(() => {});
      } catch (e) {}
    };
    h.appendChild(el);
  }

  // المتصفح رافض إشعارات الجهاز من قبل: منخبّر الموظف مرة وحدة كيف يفعّلها (البطاقة والصوت شغّالين عادي)
  function tellDenied() {
    try {
      if (localStorage.getItem('mec-notif-denied-told') === '1') return;
    } catch (e) { return; }
    const h = host();
    if (h.querySelector('[data-kind="ask"]')) return;
    const el = document.createElement('div');
    el.className = 'pa-card pa-ask';
    el.dataset.kind = 'ask';
    el.innerHTML = `
      <div class="pa-head">
        <span class="pa-emoji">🔕</span>
        <div class="pa-title">إشعارات الجهاز مطفية لهالموقع</div>
        <button class="pa-x" type="button" title="إخفاء" data-ok>${icon('x')}</button>
      </div>
      <div class="pa-info" style="padding:2px 2px 0">
        <div class="pa-line">بطاقة «طلب شراء جديد» والصوت شغّالين طول ما اللوحة مفتوحة. وإذا بدك إشعار عالجهاز كمان:
          اضغط القفل 🔒 جنب عنوان الموقع فوق ← الإشعارات ← سماح، وحدّث الصفحة.</div>
      </div>
      <div class="pa-actions">
        <button class="btn btn-sm btn-ghost" type="button" data-ok>فهمت</button>
      </div>`;
    const done = () => { try { localStorage.setItem('mec-notif-denied-told', '1'); } catch (e) {} el.remove(); };
    el.querySelectorAll('[data-ok]').forEach((b) => { b.onclick = done; });
    h.appendChild(el);
  }

  // ── القناة الحيّة ──
  // broadcast «new»: التطبيق بيبعتها أول ما ينجح إرسال الطلب ← فحص فوري بلا أي SQL (حتى والتبويب مخفي،
  //   لأنها جاية عالاتصال الحي مو على مؤقّت المتصفح). ما منقرا محتواها — أي حدا بيبعتها بس بيستعجل الفحص.
  // postgres_changes: إضافي — بيوصّل بس إذا الجدول منشور بالـRealtime (update14).
  function subscribe() {
    try {
      const c = db();
      if (!c || !c.channel) return;
      channel = c.channel('mec-purchase-watch')
        .on('broadcast', { event: 'new' }, kick)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'course_purchase_requests' }, kick)
        .subscribe();
    } catch (e) { channel = null; }
  }

  // ── التشغيل ──
  function start() {
    if (started || !db() || !allowed()) return;
    started = true;
    firstPoll = true;
    baseTitle = document.title;
    state = readStore();
    known = new Set(state.ids);
    armAudio();
    subscribe();
    poll();
    timer = setInterval(poll, POLL_MS);
    setTimeout(maybeAskPermission, 5000);
    if (wired) return;
    wired = true;
    document.addEventListener('visibilitychange', () => { if (started && !document.hidden) kick(); });
    window.addEventListener('online', () => { if (started) kick(); });
    window.addEventListener('focus', () => { if (started) kick(); });
    // تبويب تاني من اللوحة سجّل طلبات «شفناها» ← مندمجها فوراً حتى ما ننبّه عليها مرة تانية
    window.addEventListener('storage', (e) => { if (started && e && e.key === lsKey()) mergeStore(); });
    // القائمة الجانبية بتنرسم من جديد مع كل تنقّل ← منرجّع الرقم. وفتح صفحة الطلبات = «شفتهم»
    window.addEventListener('hashchange', () => {
      if (!started) return;
      MEC.setBadge('purchases', lastCount);
      if (routeKey() === 'purchases') clearAll();
    });
    // ضغطة على إشعار الجهاز (جاية من الـService Worker)
    try {
      if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => {
        const d = e && e.data;
        if (started && d && d.type === 'MEC_OPEN_PURCHASE') openRequest(d.id || null);
      });
    } catch (e) {}
  }

  function stop() {
    started = false;
    if (timer) { clearInterval(timer); timer = null; }
    clearTimeout(kickTimer);
    try { if (channel && db().removeChannel) db().removeChannel(channel); } catch (e) {}
    channel = null;
    clearAll();
  }

  let styled = false;
  function ensureStyle() {
    if (styled) return;
    styled = true;
    const st = document.createElement('style');
    st.id = 'pa-style';
    st.textContent = `
      #purchase-alerts{position:fixed;top:calc(var(--topbar-h) + 12px);left:18px;z-index:210;
        width:min(400px,calc(100vw - 20px));max-height:calc(100vh - var(--topbar-h) - 28px);
        overflow-y:auto;display:flex;flex-direction:column;gap:10px;padding:2px;pointer-events:none}
      #purchase-alerts .pa-card{pointer-events:auto;background:var(--card);color:var(--text);
        border:2px solid var(--brand);border-radius:var(--r-lg);padding:12px 14px;
        box-shadow:var(--shadow-lg),var(--shadow-brand);animation:pa-in .45s cubic-bezier(.16,1,.3,1) both}
      #purchase-alerts .pa-card.pa-ask{border:1px solid var(--border);box-shadow:var(--shadow-lg)}
      .pa-head{display:flex;align-items:center;gap:8px;margin-bottom:8px}
      .pa-emoji{font-size:20px;line-height:1}
      .pa-title{font-weight:900;font-size:14.5px;color:var(--brand-deep);flex:1;min-width:0}
      .pa-ask .pa-title{color:var(--text)}
      .pa-time{font-size:11px;font-weight:700;color:var(--muted);white-space:nowrap}
      .pa-x{border:0;background:transparent;color:var(--muted);cursor:pointer;width:28px;height:28px;
        border-radius:8px;display:grid;place-items:center;flex:none;padding:0}
      .pa-x:hover{background:var(--bg-2);color:var(--text)}
      .pa-x svg{width:16px;height:16px}
      .pa-body{display:flex;gap:12px;align-items:flex-start}
      .pa-proof{flex:none;display:flex;flex-direction:column;align-items:center;gap:4px;width:104px}
      .pa-proof-label{font-size:10.5px;font-weight:800;color:var(--muted);text-align:center;line-height:1.5}
      .pa-info{flex:1;min-width:0}
      .pa-course{font-weight:900;font-size:14px;line-height:1.6;overflow-wrap:anywhere}
      .pa-amount{font-weight:900;font-size:15px;color:var(--brand);margin:1px 0 4px}
      .pa-line{font-size:12.5px;font-weight:700;color:var(--text-2);line-height:1.8;overflow-wrap:anywhere}
      .pa-ltr-inline{direction:ltr;unicode-bidi:isolate;display:inline-block}
      .pa-actions{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
      @keyframes pa-in{from{opacity:0;transform:translateY(-14px) scale(.96)}to{opacity:1;transform:none}}
      @keyframes pa-focus{0%,100%{box-shadow:0 0 0 0 rgba(255,107,53,0)}30%{box-shadow:0 0 0 6px rgba(255,107,53,.35)}}
      .purchase-focus{border-color:var(--brand) !important;animation:pa-focus 1.4s ease 2 both !important}
      body:has(.modal-back) #purchase-alerts{z-index:70}
      @media (max-width:640px){#purchase-alerts{left:10px;right:10px;width:auto;top:calc(var(--topbar-h) + 8px)}}
      @media (prefers-reduced-motion:reduce){#purchase-alerts .pa-card,.purchase-focus{animation:none !important}}
    `;
    document.head.appendChild(st);
  }

  // chime/armAudio/host/setExtraTitle: لتنبيه الإرجاع والسحب (money_alerts.js) — نفس الرنّة والصندوق والعنوان
  return { start, stop, poll: kick, ensureStyle, withPhones, chime, armAudio, host, setExtraTitle };
})();
