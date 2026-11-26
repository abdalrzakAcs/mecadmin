/* المدخول — مبيع الأكواد (كل الأوقات) + مبيع الدورات الجديدة (لحالها مع نسبتنا منها)
   فلترة: بالأيام · بالشهر · كل الأوقات. يقرأ دالة income_report (ملف database/update27_income.sql). */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
  const M_SHORT = ['ك٢', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'ت١', 'ت٢', 'ك١'];

  // ───── تواريخ (كلها بتوقيت سوريا، بصيغة سنة-شهر-يوم) ─────
  const pad = (n) => String(n).padStart(2, '0');
  function today() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  }
  const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d || 1)); };
  const toStr = (d) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  const addDays = (s, n) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return toStr(d); };
  const monthOf = (s) => s.slice(0, 7);
  const monthStart = (ym) => ym + '-01';
  const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return toStr(new Date(Date.UTC(y, m, 0))); };
  const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1); };
  const dayLabel = (s) => { const [y, m, d] = s.split('-').map(Number); return d + ' ' + MONTHS[m - 1] + ' ' + y; };
  const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return MONTHS[m - 1] + ' ' + y; };
  // تاريخ لحظة البيع بتوقيت سوريا وبأسماء أشهرنا (مو حسب توقيت الجهاز) — نفس التوقيت اللي بتفلتر عليه القاعدة
  function fmtAt(iso, withTime) {
    if (!iso) return '—';
    const d = new Date(iso); if (isNaN(d)) return '—';
    try {
      const p = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Damascus', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
        .formatToParts(d).forEach((x) => { p[x.type] = x.value; });
      const s = Number(p.day) + ' ' + MONTHS[Number(p.month) - 1] + ' ' + p.year;
      return withTime ? s + ' · ' + p.hour + ':' + p.minute : s;
    } catch (e) { return withTime ? fmt.dateTime(iso) : fmt.date(iso); }
  }
  MEC.incomeDates = { today, monthStart, monthOf };
  // سنين القائمة: من أول سنة فيها مبيع (٢٠٢٥) لهالسنة
  const FIRST_YEAR = 2025;
  const years = (t) => { const out = []; for (let y = Number(t.slice(0, 4)); y >= FIRST_YEAR; y--) out.push(y); return out; };

  // ───── حالة الفلتر (بتضل محفوظة وأنت عم تتنقّل بين الصفحات) ─────
  const st = { mode: 'month', from: null, to: null, month: null };
  let chart = null, HOST = null, seq = 0;

  function range() {
    if (st.mode === 'all') return { from: null, to: null, label: 'كل الأوقات' };
    if (st.mode === 'month') return { from: monthStart(st.month), to: monthEnd(st.month), label: monthLabel(st.month) };
    const a = st.from <= st.to ? st.from : st.to, b = st.from <= st.to ? st.to : st.from;
    return { from: a, to: b, label: a === b ? dayLabel(a) : 'من ' + dayLabel(a) + ' إلى ' + dayLabel(b) };
  }

  const money = (n) => fmt.money(Math.round(Number(n || 0) * 100) / 100);
  // خانة جدول: الرقم لحاله بلا ما ينكسر السطر (العملة مكتوبة مرة وحدة فوق الجدول)
  const cell = (n) => '<span class="nowrap" dir="ltr">' + fmt.num(Math.round(Number(n || 0) * 100) / 100) + '</span>';
  const unitNote = () => { const el = document.createElement('div'); el.className = 'muted'; el.style.cssText = 'font-size:12px;font-weight:700;margin:0 2px 8px'; el.textContent = 'المبالغ بالجدول: ' + MEC.config.CURRENCY; return el; };
  const pct = (part, whole) => { const w = Number(whole || 0); if (!w) return ''; const p = Math.round((Number(part || 0) / w) * 1000) / 10; return p + '٪'; };

  async function render(host) {
    HOST = host;
    const t = today();
    if (!st.month) st.month = monthOf(t);
    if (!st.from) { st.from = t; st.to = t; }
    host.innerHTML = '';

    // ── شريط الفلترة ──
    const bar = document.createElement('div');
    bar.className = 'card pad';
    bar.style.cssText = 'margin-bottom:16px;display:flex;flex-direction:column;gap:12px';
    const tabs = [['day', 'بالأيام'], ['month', 'بالشهر'], ['all', 'كل الأوقات']];
    let controls = '';
    if (st.mode === 'day') {
      controls = `
        <label class="muted" style="font-weight:800;font-size:13px">من</label>
        <input type="date" class="input" id="inc-from" value="${esc(st.from)}" max="${esc(t)}" style="width:auto;height:40px">
        <label class="muted" style="font-weight:800;font-size:13px">إلى</label>
        <input type="date" class="input" id="inc-to" value="${esc(st.to)}" max="${esc(t)}" style="width:auto;height:40px">
        <button class="btn btn-ghost btn-sm" data-q="today">اليوم</button>
        <button class="btn btn-ghost btn-sm" data-q="yesterday">أمس</button>
        <button class="btn btn-ghost btn-sm" data-q="7">آخر ٧ أيام</button>
        <button class="btn btn-ghost btn-sm" data-q="30">آخر ٣٠ يوم</button>`;
    } else if (st.mode === 'month') {
      controls = `
        <button class="btn btn-ghost btn-sm" data-q="prev" title="الشهر اللي قبله">‹</button>
        <select class="select" id="inc-m" style="width:auto;height:40px">${MONTHS.map((n, i) => `<option value="${pad(i + 1)}" ${st.month.slice(5) === pad(i + 1) ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <select class="select" id="inc-y" style="width:auto;height:40px">${years(t).map((y) => `<option value="${y}" ${st.month.slice(0, 4) === String(y) ? 'selected' : ''}>${y}</option>`).join('')}</select>
        <button class="btn btn-ghost btn-sm" data-q="next" title="الشهر اللي بعده" ${st.month >= monthOf(t) ? 'disabled' : ''}>›</button>
        <button class="btn btn-ghost btn-sm" data-q="thisMonth">هذا الشهر</button>
        <button class="btn btn-ghost btn-sm" data-q="lastMonth">الشهر الماضي</button>`;
    }
    bar.innerHTML = `
      <div class="row" style="gap:12px;flex-wrap:wrap;align-items:center">
        <div class="tabs" style="margin:0">${tabs.map(([k, l]) => `<div class="tab ${st.mode === k ? 'active' : ''}" data-mode="${k}" style="cursor:pointer">${l}</div>`).join('')}</div>
        <span class="spacer"></span>
        <button class="btn btn-ghost btn-sm" id="inc-refresh">${icon('refresh')}تحديث</button>
      </div>
      ${controls ? `<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">${controls}</div>` : ''}
      <div style="font-weight:900;font-size:16px">${esc(range().label)}</div>`;
    host.appendChild(bar);

    bar.querySelectorAll('[data-mode]').forEach((el) => el.onclick = () => { st.mode = el.dataset.mode; render(host); });
    bar.querySelector('#inc-refresh').onclick = () => render(host);
    const f = bar.querySelector('#inc-from'), to = bar.querySelector('#inc-to');
    const sm = bar.querySelector('#inc-m'), sy = bar.querySelector('#inc-y');
    if (f) f.onchange = () => { if (f.value) { st.from = f.value; if (st.to < st.from) st.to = st.from; render(host); } };
    if (to) to.onchange = () => { if (to.value) { st.to = to.value; if (st.from > st.to) st.from = st.to; render(host); } };
    const pickMonth = () => { let m = sy.value + '-' + sm.value; if (m > monthOf(t)) m = monthOf(t); st.month = m; render(host); };
    if (sm) sm.onchange = pickMonth;
    if (sy) sy.onchange = pickMonth;
    bar.querySelectorAll('[data-q]').forEach((el) => el.onclick = () => {
      const q = el.dataset.q;
      if (q === 'today') { st.from = t; st.to = t; }
      else if (q === 'yesterday') { st.from = addDays(t, -1); st.to = st.from; }
      else if (q === '7') { st.from = addDays(t, -6); st.to = t; }
      else if (q === '30') { st.from = addDays(t, -29); st.to = t; }
      else if (q === 'prev') st.month = addMonths(st.month, -1);
      else if (q === 'next') st.month = addMonths(st.month, 1);
      else if (q === 'thisMonth') st.month = monthOf(t);
      else if (q === 'lastMonth') st.month = addMonths(monthOf(t), -1);
      render(host);
    });

    // ── البيانات ──
    const body = document.createElement('div'); host.appendChild(body); ui.loading(body);
    const my = ++seq, r = range();
    let rep;
    try {
      const { data, error } = await db.rpc('income_report', { p_from: r.from, p_to: r.to });
      if (error) throw error;
      rep = data || {};
    } catch (e) {
      if (my !== seq) return;
      body.innerHTML = '';
      const msg = (e && (e.message || '')) + ' ' + (e && (e.code || ''));
      if (/income_report|PGRST202|42883|could not find the function|does not exist/i.test(msg)) body.appendChild(setupNote());
      else body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر تحميل المدخول', sub: MEC.humanError(e) }));
      return;
    }
    if (my !== seq) return;            // انطلب فلتر أحدث وهاد الجواب تأخّر
    body.innerHTML = '';
    if (!rep.ok) { body.appendChild(ui.emptyState({ icon: 'key', title: 'لا تملك صلاحية لهذه الصفحة' })); return; }
    draw(body, rep, r);
  }

  function draw(body, rep, r) {
    const codes = rep.codes || {}, courses = rep.courses || {};
    const codesAmt = Number(codes.amount || 0), gross = Number(courses.gross || 0);
    const platform = Number(courses.platform || 0), pubs = Number(courses.publishers || 0);
    // مبيع الأكواد مو كله إلنا: المكتبات اللي إلها عقد شراكة بينخصم منها نسبة الشريك
    const codesPartners = Number(codes.partners || 0);
    const codesOurs = codes.ours != null ? Number(codes.ours) : codesAmt - codesPartners;
    const total = codesAmt + gross, ours = codesOurs + platform;

    // ── البطاقات الأربع ──
    const grid = document.createElement('div'); grid.className = 'stat-grid'; body.appendChild(grid);
    const codesSub = fmt.num(codes.count) + ' كود' + (codesAmt ? (codesPartners ? ' · حصتنا منها ' + money(codesOurs) : ' · كله إلنا') : '');
    [['var(--brand)', 'wallet', total, 'المدخول الكلي', 'مبيع الأكواد + مبيع الدورات'],
     ['var(--success)', 'key', codesAmt, 'مبيع الأكواد', codesSub],
     ['var(--info)', 'star', gross, 'مبيع الدورات الجديدة', fmt.num(courses.count) + ' بيعة'],
     ['var(--violet)', 'pieChart', platform, 'نسبتنا من الدورات', gross ? pct(platform, gross) + ' من مبيع الدورات' : '—']].forEach(([c, i, v, l, sub]) => {
      const el = document.createElement('div'); el.className = 'stat'; el.style.setProperty('--c', c);
      el.innerHTML = `<div class="ico-box">${icon(i)}</div>
        <div class="val" style="font-size:25px;white-space:nowrap"><span data-n>0</span> <span class="muted" style="font-size:12.5px;font-weight:800">${esc(MEC.config.CURRENCY)}</span></div>
        <div class="lbl">${esc(l)}</div><div class="muted" style="font-size:12px;font-weight:700;margin-top:4px">${esc(sub)}</div>`;
      grid.appendChild(el); ui.countUp(el.querySelector('[data-n]'), Math.round(v));
    });

    // ── سطر الصافي ──
    const net = document.createElement('div');
    net.className = 'card';
    net.style.cssText = 'padding:14px 16px;margin:14px 0;display:flex;gap:10px 22px;flex-wrap:wrap;align-items:center;border-inline-start:4px solid var(--success)';
    net.innerHTML = `<div>${ui.badge('الصافي إلنا', 'green')} <b style="font-size:16px">${money(ours)}</b> <span class="muted" style="font-weight:700;font-size:12.5px">(حصتنا من الأكواد ${money(codesOurs)} + نسبتنا من الدورات ${money(platform)})</span></div>
      ${codesPartners ? `<div>${ui.badge('حصة شركاء الأكواد', 'amber')} <b style="font-size:15px">${money(codesPartners)}</b></div>` : ''}
      <div>${ui.badge('حصة ناشري الدورات', 'violet')} <b style="font-size:15px">${money(pubs)}</b></div>`;
    body.appendChild(net);

    if (!total && !Number(courses.refunds_count || 0) && !Number(codes.uncounted || 0)) {
      body.appendChild(ui.emptyState({ icon: 'wallet', title: 'ما في مدخول بهالفترة', sub: 'جرّب فترة تانية أو «كل الأوقات»' }));
      return;
    }

    // ── الرسم (بس إذا في أكتر من خانة) ──
    const axis = buildAxis(rep, r);
    if (axis.keys.length > 1) {
      const chartCard = document.createElement('div'); chartCard.className = 'card pad'; chartCard.style.marginBottom = '18px';
      chartCard.innerHTML = `<div class="section-title" style="margin-bottom:12px">المدخول ${rep.bucket === 'day' ? 'يوم بيوم' : 'شهر بشهر'}</div><div style="height:260px"><canvas id="incChart"></canvas></div>`;
      body.appendChild(chartCard);
      drawChart(axis);
    }

    drawCourses(body, rep);
    drawCodes(body, rep);
  }

  // ───── قسم الدورات الجديدة (لحاله) ─────
  function drawCourses(body, rep) {
    const c = rep.courses || {}, rows = rep.by_course || [], sales = rep.course_sales || [];
    const gross = Number(c.gross || 0), platform = Number(c.platform || 0), pubs = Number(c.publishers || 0);
    const head = document.createElement('div'); head.className = 'section-title'; head.style.margin = '6px 0 10px';
    head.textContent = 'الدورات الجديدة'; body.appendChild(head);

    if (!sales.length) { body.appendChild(ui.emptyState({ icon: 'star', title: 'ما انباعت دورات بهالفترة' })); return; }

    const sum = document.createElement('div'); sum.className = 'card pad';
    sum.style.cssText = 'margin-bottom:12px;border-inline-start:4px solid var(--info);line-height:2.1;font-weight:800;font-size:15px';
    const refunded = Number(c.refunded || 0);
    sum.innerHTML = `هيك بايعين دورات: <span style="color:var(--info);font-size:18px">${money(gross)}</span>
      <span class="muted" style="font-size:12.5px">(${fmt.num(c.count)} بيعة${refunded ? ' · بعد خصم مرتجع ' + money(refunded) : ''})</span><br>
      وهي نسبتنا منها: <span style="color:var(--success);font-size:18px">${money(platform)}</span>
      <span class="muted" style="font-size:12.5px">${gross ? '(' + pct(platform, gross) + ')' : ''}</span>
      &nbsp;·&nbsp; والباقي للناشرين: <span style="color:var(--violet)">${money(pubs)}</span>`;
    body.appendChild(sum);

    body.appendChild(unitNote());
    body.appendChild(ui.table({
      columns: [
        { key: 'title', label: 'الدورة', render: (x) => `<b>${esc(x.title)}</b>` },
        { key: 'publisher', label: 'الناشر', render: (x) => esc(x.publisher || '—') },
        { key: 'count', label: 'بيعات', render: (x) => fmt.num(x.count) },
        { key: 'gross', label: 'المبيع', render: (x) => `<b style="color:var(--info)">${cell(x.gross)}</b>` },
        { key: 'platform', label: 'نسبتنا', render: (x) => `<b style="color:var(--success)">${cell(x.platform)}</b> <span class="muted" style="font-size:11.5px">${pct(x.platform, x.gross)}</span>` },
        { key: 'publishers', label: 'للناشر', render: (x) => cell(x.publishers) },
      ],
      rows,
    }));

    const more = document.createElement('div'); more.style.margin = '10px 0 22px';
    more.innerHTML = `<button class="btn btn-ghost btn-sm">${icon('eye')}كل البيعات بالتفصيل (${fmt.num(sales.length)})</button>`;
    more.querySelector('button').onclick = () => salesModal(sales);
    body.appendChild(more);
  }

  function salesModal(sales) {
    const box = document.createElement('div');
    box.appendChild(unitNote());
    box.appendChild(ui.table({
      columns: [
        { key: 'at', label: 'التاريخ', render: (x) => `<span class="nowrap">${esc(fmtAt(x.at, true))}</span>` },
        { key: 'title', label: 'الدورة', render: (x) => `<b>${esc(x.title)}</b>${x.is_refund ? ' ' + ui.badge('مرتجع', 'red') : ''}` },
        { key: 'publisher', label: 'الناشر', render: (x) => esc(x.publisher || '—') },
        { key: 'buyer', label: 'الطالب', render: (x) => esc(x.buyer || '—') },
        { key: 'gross', label: 'المبلغ', render: (x) => `<b style="color:${Number(x.gross) < 0 ? 'var(--danger)' : 'var(--info)'}">${cell(x.gross)}</b>` },
        { key: 'platform', label: 'نسبتنا', render: (x) => `<b style="color:${Number(x.platform) < 0 ? 'var(--danger)' : 'var(--success)'}">${cell(x.platform)}</b>` },
        { key: 'publishers', label: 'للناشر', render: (x) => cell(x.publishers) },
      ],
      rows: sales,
    }));
    ui.modal({ title: 'بيعات الدورات — ' + range().label, body: box, size: 'lg' });
  }

  // ───── قسم الأكواد ─────
  function drawCodes(body, rep) {
    const c = rep.codes || {}, libs = rep.code_libs || [], all = rep.code_sales || [];
    const counted = all.filter((x) => x.counted), skipped = all.filter((x) => !x.counted);
    const head = document.createElement('div'); head.className = 'section-title'; head.style.margin = '6px 0 10px';
    head.textContent = 'الأكواد (تفعيل الكودات)'; body.appendChild(head);

    if (!counted.length && !skipped.length) { body.appendChild(ui.emptyState({ icon: 'key', title: 'ما في أكواد مباعة بهالفترة' })); return; }

    if (counted.length) {
      const sum = document.createElement('div'); sum.className = 'card pad';
      sum.style.cssText = 'margin-bottom:12px;border-inline-start:4px solid var(--success);font-weight:800;font-size:15px;line-height:2';
      const oldRaw = Number(c.old_raw || 0);
      const partners = Number(c.partners || 0);
      const oursC = c.ours != null ? Number(c.ours) : Number(c.amount || 0) - partners;
      sum.innerHTML = `مبيع الأكواد: <span style="color:var(--info);font-size:18px">${money(c.amount)}</span>
        <span class="muted" style="font-size:12.5px">(${fmt.num(c.count)} كود)</span><br>
        ${partners
          ? `حصتنا منها: <span style="color:var(--success);font-size:18px">${money(oursC)}</span>
             <span class="muted" style="font-size:12.5px">(${pct(oursC, c.amount)})</span>
             &nbsp;·&nbsp; وللشركاء: <span style="color:var(--warning)">${money(partners)}</span>`
          : `وكله إلنا: <span style="color:var(--success);font-size:18px">${money(oursC)}</span>`}
        <div class="muted" style="font-size:12px;font-weight:700;line-height:1.8">مو كل مبيع الأكواد إلنا: المكتبة اللي إلها عقد شراكة بينخصم منها نسبة الشريك، والمكتبة اللي بلا عقد كل مبيعها إلنا.</div>
        ${oldRaw ? `<div class="muted" style="font-size:12px;font-weight:700;line-height:1.8">الأكواد قبل تموز ٢٠٢٦ كانت بالليرة القديمة (${fmt.num(oldRaw)} قديمة) وانحسبت هون بالجديدة.</div>` : ''}`;
      body.appendChild(sum);

      const lg = document.createElement('div'); lg.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px';
      libs.forEach((x) => {
        const sp = Number(x.share_pct || 0), lp = Number(x.partners || 0);
        const lo = x.ours != null ? Number(x.ours) : Number(x.amount || 0) - lp;
        const card = document.createElement('div'); card.className = 'card pad'; card.style.cursor = 'pointer';
        card.innerHTML = `<div class="row" style="margin-bottom:8px;gap:8px"><b style="font-size:13.5px">${esc(x.library)}</b><span class="spacer"></span>${ui.badge(fmt.num(x.count) + ' كود', 'blue')}</div>
          <div style="font-weight:900;font-size:16px;color:var(--info)">${money(x.amount)}</div>
          <div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap;font-size:12.5px;font-weight:800">
            ${sp ? ui.badge('للشريك ' + sp + '٪', 'amber') : ui.badge('كله إلنا', 'green')}
            <span>حصتنا <span style="color:var(--success)">${money(lo)}</span></span>
          </div>`;
        card.onclick = () => codesModal(counted.filter((k) => (k.library || 'غير محدّد') === x.library), 'أكواد: ' + x.library);
        lg.appendChild(card);
      });
      body.appendChild(lg);
    }

    const more = document.createElement('div'); more.style.cssText = 'margin:12px 0 6px;display:flex;gap:8px;flex-wrap:wrap;align-items:center';
    if (counted.length) {
      const b = document.createElement('button'); b.className = 'btn btn-ghost btn-sm';
      b.innerHTML = `${icon('eye')}كل الأكواد بالتفصيل (${fmt.num(counted.length)})`;
      b.onclick = () => codesModal(counted, 'الأكواد المباعة — ' + range().label);
      more.appendChild(b);
    }
    if (skipped.length) {
      const b = document.createElement('button'); b.className = 'btn btn-ghost btn-sm';
      b.innerHTML = `${icon('alert')}${fmt.num(skipped.length)} تفعيل مسجّل بلا حساب`;
      b.title = 'حسابات الفريق والتجربة، وتفعيلات ما تأكّدت كبيع';
      b.onclick = () => codesModal(skipped, 'تفعيلات غير محسوبة بالمدخول');
      more.appendChild(b);
    }
    body.appendChild(more);
  }

  function codesModal(rows, title) {
    const box = document.createElement('div');
    const total = rows.reduce((s, x) => s + Number(x.amount || 0), 0);
    const oursOf = (x) => Number(x.amount || 0) - Number(x.partner || 0);
    const oursTotal = rows.reduce((s, x) => s + oursOf(x), 0);
    const sum = document.createElement('div'); sum.style.cssText = 'display:flex;gap:10px;margin-bottom:14px;flex-wrap:wrap';
    sum.innerHTML = `<div class="card" style="padding:10px 14px">${ui.badge('عدد الأكواد', 'blue')} <b>${fmt.num(rows.length)}</b></div>
      <div class="card" style="padding:10px 14px">${ui.badge('المبيع', 'blue')} <b>${money(total)}</b></div>
      <div class="card" style="padding:10px 14px">${ui.badge('حصتنا', 'green')} <b>${money(oursTotal)}</b></div>
      ${total - oursTotal ? `<div class="card" style="padding:10px 14px">${ui.badge('للشركاء', 'amber')} <b>${money(total - oursTotal)}</b></div>` : ''}`;
    box.appendChild(sum);
    const canToggle = MEC.auth.can.isAdmin;
    let m;
    box.appendChild(unitNote());
    box.appendChild(ui.table({
      columns: [
        { key: 'at', label: 'التاريخ', render: (x) => `<span class="nowrap">${esc(fmtAt(x.at, false))}</span>` },
        { key: 'code', label: 'الكود', render: (x) => `<b style="letter-spacing:1px" dir="ltr">${esc(x.code)}</b>` },
        { key: 'library', label: 'المكتبة', render: (x) => x.library ? ui.badge(x.library, 'blue') : '—' },
        { key: 'description', label: 'الوصف', render: (x) => `${esc(x.description || '—')}${x.note ? `<div class="muted" style="font-size:11.5px;font-weight:700">${esc(x.note)}</div>` : ''}` },
        { key: 'buyer', label: 'المشتري', render: (x) => esc(x.buyer || '—') },
        { key: 'amount', label: 'المبلغ', render: (x) => `<b style="color:${x.counted ? 'var(--info)' : 'var(--muted)'}">${cell(x.amount)}</b>` },
        { key: 'ours', label: 'حصتنا', render: (x) => `<b style="color:${x.counted ? 'var(--success)' : 'var(--muted)'}">${cell(oursOf(x))}</b>${Number(x.share_pct || 0) ? ` <span class="muted" style="font-size:11.5px">للشريك ${Number(x.share_pct)}٪</span>` : ''}` },
      ],
      rows,
      actions: canToggle ? [{
        icon: 'refresh', title: 'بدّل: احسبه / لا تحسبه بالمدخول',
        on: async (x) => {
          const ok = await ui.confirm({
            title: x.counted ? 'ما ينحسب هالكود بالمدخول؟' : 'ينحسب هالكود بالمدخول؟',
            message: `الكود ${x.code} — ${money(x.amount)}`,
            okLabel: x.counted ? 'لا تحسبه' : 'احسبه',
          });
          if (!ok) return;
          try {
            const { data, error } = await db.rpc('income_set_code_counted', { p_code: x.code, p_counted: !x.counted });
            if (error) throw error;
            if (!data || !data.ok) throw new Error(data && data.error === 'forbidden' ? 'هالتعديل للمالك والمدير العام بس.' : 'ما انحفظ التعديل.');
            MEC.log('update', 'income_code', x.code, { counted: !x.counted });
            ui.toast(x.counted ? 'ما عاد ينحسب' : 'صار ينحسب', 'success');
            if (m) m.close();
            if (HOST) render(HOST);
          } catch (e) { ui.toast(MEC.humanError(e), 'error'); }
        },
      }] : null,
    }));
    m = ui.modal({ title, body: box, size: 'lg' });
  }

  // ───── محور الرسم: خانات متصلة (أيام الفترة أو أشهرها) ─────
  function buildAxis(rep, r) {
    const series = rep.series || [], map = {};
    series.forEach((x) => { map[x.k] = x; });
    const keys = [];
    if (!series.length) return { keys, labels: [], codes: [], courses: [] };
    if (rep.bucket === 'day') {
      for (let d = r.from; d <= r.to && keys.length < 70; d = addDays(d, 1)) keys.push(d);
    } else {
      const first = r.from ? monthOf(r.from) : series[0].k;
      const last = r.to ? monthOf(r.to) : (rep.today ? monthOf(rep.today) : series[series.length - 1].k);
      const start = first < series[0].k ? series[0].k : first;      // ما منرسم أشهر فاضية قبل أول حركة
      for (let m = start; m <= last && keys.length < 240; m = addMonths(m, 1)) keys.push(m);
    }
    const labels = keys.map((k) => {
      const p = k.split('-').map(Number);
      return rep.bucket === 'day' ? p[2] + ' ' + M_SHORT[p[1] - 1] : M_SHORT[p[1] - 1] + ' ' + String(p[0]).slice(2);
    });
    return {
      keys, labels,
      codes: keys.map((k) => Number((map[k] || {}).codes || 0)),
      courses: keys.map((k) => Number((map[k] || {}).courses || 0)),
    };
  }

  function drawChart(axis) {
    if (typeof Chart === 'undefined') return;
    const ctx = document.getElementById('incChart'); if (!ctx) return;
    if (chart) { try { chart.destroy(); } catch (e) {} chart = null; }
    chart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: axis.labels,
        datasets: [
          { label: 'الأكواد', data: axis.codes, backgroundColor: '#10B981', borderRadius: 5, stack: 'a' },
          { label: 'الدورات', data: axis.courses, backgroundColor: '#3B82F6', borderRadius: 5, stack: 'a' },
        ],
      },
      options: {
        plugins: {
          legend: { labels: { font: { family: 'Cairo' } } },
          tooltip: { rtl: true, titleFont: { family: 'Cairo' }, bodyFont: { family: 'Cairo' }, callbacks: { label: (c) => ' ' + c.dataset.label + ': ' + fmt.num(c.parsed.y) } },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { font: { family: 'Cairo', size: 10 }, maxRotation: 0, autoSkip: true } },
          y: { stacked: true, grid: { color: 'rgba(148,163,184,.15)' }, ticks: { font: { family: 'Cairo' } } },
        },
        maintainAspectRatio: false,
      },
    });
  }

  function setupNote() {
    const el = document.createElement('div'); el.className = 'card pad';
    el.style.cssText = 'border-inline-start:4px solid var(--brand);background:var(--brand-soft);max-width:640px';
    el.innerHTML = `<div style="font-weight:800;margin-bottom:6px">خطوة أخيرة لتفعيل صفحة المدخول</div>
      <div class="muted" style="font-weight:700;line-height:2;font-size:14px">افتح Supabase ← SQL Editor، والصق ملف <b>database/update27_income.sql</b> ثم Run.</div>
      <button class="btn btn-primary" style="margin-top:14px" onclick="location.reload()">${icon('refresh')}شغّلته — حدّث</button>`;
    return el;
  }

  MEC.register('income', { title: 'المدخول', render });
})();
