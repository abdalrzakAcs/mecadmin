/* شريط الفلترة بالوقت (مشترك بين الصفحات): بالأيام · بالشهر · كل الأوقات — كل التواريخ بتوقيت سوريا.
   الاستعمال:
     const st = MEC.period.state('day');                 // حالة محفوظة للصفحة (mode/from/to/month)
     host.appendChild(MEC.period.bar(st, () => reload()));   // الشريط — بينادي reload بعد أي تغيير
     const r = MEC.period.range(st);                     // { from, to, label } (null = بلا حد) */
window.MEC = window.MEC || {};
MEC.period = (function () {
  const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
  const M_SHORT = ['ك٢', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'ت١', 'ت٢', 'ك١'];
  const FIRST_YEAR = 2025;                                  // أول سنة فيها بيانات
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (s) => MEC.esc(s);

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

  // لحظة (وقت كامل) ← نص بتوقيت سوريا وبأسماء أشهرنا
  function fmtAt(iso, withTime) {
    if (!iso) return '—';
    const d = new Date(iso); if (isNaN(d)) return '—';
    try {
      const p = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Damascus', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
        .formatToParts(d).forEach((x) => { p[x.type] = x.value; });
      const s = Number(p.day) + ' ' + MONTHS[Number(p.month) - 1] + ' ' + p.year;
      return withTime ? s + ' · ' + p.hour + ':' + p.minute : s;
    } catch (e) { return withTime ? MEC.fmt.dateTime(iso) : MEC.fmt.date(iso); }
  }

  function state(mode) { return { mode: mode || 'month', from: null, to: null, month: null }; }
  function ensure(st) {
    const t = today();
    if (!st.month) st.month = monthOf(t);
    if (!st.from) { st.from = t; st.to = t; }
    return t;
  }
  function range(st) {
    ensure(st);
    if (st.mode === 'all') return { from: null, to: null, label: 'كل الأوقات' };
    if (st.mode === 'month') return { from: monthStart(st.month), to: monthEnd(st.month), label: monthLabel(st.month) };
    const a = st.from <= st.to ? st.from : st.to, b = st.from <= st.to ? st.to : st.from;
    return { from: a, to: b, label: a === b ? dayLabel(a) : 'من ' + dayLabel(a) + ' إلى ' + dayLabel(b) };
  }
  // اختصارات جاهزة (لبطاقات العدّادات): today / yesterday / 7 / 30 / thisMonth / lastMonth / all
  function preset(st, q) {
    const t = ensure(st);
    if (q === 'today') { st.mode = 'day'; st.from = t; st.to = t; }
    else if (q === 'yesterday') { st.mode = 'day'; st.from = addDays(t, -1); st.to = st.from; }
    else if (q === '7') { st.mode = 'day'; st.from = addDays(t, -6); st.to = t; }
    else if (q === '30') { st.mode = 'day'; st.from = addDays(t, -29); st.to = t; }
    else if (q === 'thisMonth') { st.mode = 'month'; st.month = monthOf(t); }
    else if (q === 'lastMonth') { st.mode = 'month'; st.month = addMonths(monthOf(t), -1); }
    else if (q === 'all') st.mode = 'all';
  }

  function bar(st, onChange, opts) {
    opts = opts || {};
    const t = ensure(st);
    const el = document.createElement('div');
    el.className = 'card pad';
    el.style.cssText = 'margin-bottom:16px;display:flex;flex-direction:column;gap:12px';
    const tabs = [['day', 'بالأيام'], ['month', 'بالشهر'], ['all', 'كل الأوقات']];
    let controls = '';
    if (st.mode === 'day') {
      controls = `
        <label class="muted" style="font-weight:800;font-size:13px">من</label>
        <input type="date" class="input" data-from value="${esc(st.from)}" max="${esc(t)}" style="width:auto;height:40px">
        <label class="muted" style="font-weight:800;font-size:13px">إلى</label>
        <input type="date" class="input" data-to value="${esc(st.to)}" max="${esc(t)}" style="width:auto;height:40px">
        <button class="btn btn-ghost btn-sm" data-q="today">اليوم</button>
        <button class="btn btn-ghost btn-sm" data-q="yesterday">أمس</button>
        <button class="btn btn-ghost btn-sm" data-q="7">آخر ٧ أيام</button>
        <button class="btn btn-ghost btn-sm" data-q="30">آخر ٣٠ يوم</button>`;
    } else if (st.mode === 'month') {
      const years = []; for (let y = Number(t.slice(0, 4)); y >= FIRST_YEAR; y--) years.push(y);
      controls = `
        <button class="btn btn-ghost btn-sm" data-q="prev" title="الشهر اللي قبله">‹</button>
        <select class="select" data-m style="width:auto;height:40px">${MONTHS.map((n, i) => `<option value="${pad(i + 1)}" ${st.month.slice(5) === pad(i + 1) ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <select class="select" data-y style="width:auto;height:40px">${years.map((y) => `<option value="${y}" ${st.month.slice(0, 4) === String(y) ? 'selected' : ''}>${y}</option>`).join('')}</select>
        <button class="btn btn-ghost btn-sm" data-q="next" title="الشهر اللي بعده" ${st.month >= monthOf(t) ? 'disabled' : ''}>›</button>
        <button class="btn btn-ghost btn-sm" data-q="thisMonth">هذا الشهر</button>
        <button class="btn btn-ghost btn-sm" data-q="lastMonth">الشهر الماضي</button>`;
    }
    el.innerHTML = `
      <div class="row" style="gap:12px;flex-wrap:wrap;align-items:center">
        <div class="tabs" style="margin:0">${tabs.map(([k, l]) => `<div class="tab ${st.mode === k ? 'active' : ''}" data-mode="${k}" style="cursor:pointer">${l}</div>`).join('')}</div>
        <span class="spacer"></span>
        <button class="btn btn-ghost btn-sm" data-refresh>${MEC.icon('refresh')}تحديث</button>
      </div>
      ${controls ? `<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">${controls}</div>` : ''}
      <div data-label style="font-weight:900;font-size:16px">${esc(opts.label || range(st).label)}</div>`;

    const fire = () => onChange && onChange();
    el.querySelectorAll('[data-mode]').forEach((x) => x.onclick = () => { st.mode = x.dataset.mode; fire(); });
    el.querySelector('[data-refresh]').onclick = fire;
    const f = el.querySelector('[data-from]'), to = el.querySelector('[data-to]');
    const sm = el.querySelector('[data-m]'), sy = el.querySelector('[data-y]');
    if (f) f.onchange = () => { if (f.value) { st.from = f.value; if (st.to < st.from) st.to = st.from; fire(); } };
    if (to) to.onchange = () => { if (to.value) { st.to = to.value; if (st.from > st.to) st.from = st.to; fire(); } };
    const pickMonth = () => { let m = sy.value + '-' + sm.value; if (m > monthOf(t)) m = monthOf(t); st.month = m; fire(); };
    if (sm) sm.onchange = pickMonth;
    if (sy) sy.onchange = pickMonth;
    el.querySelectorAll('[data-q]').forEach((x) => x.onclick = () => {
      const q = x.dataset.q;
      if (q === 'prev') st.month = addMonths(st.month, -1);
      else if (q === 'next') st.month = addMonths(st.month, 1);
      else preset(st, q);
      fire();
    });
    return el;
  }

  // محور رسم متصل من سلسلة [{k, ...}] (خانات يومية أو شهرية) — بيرجّع { keys, labels }
  function axis(series, bucket, r, todayStr) {
    const keys = [];
    if (!series || !series.length) return { keys, labels: [] };
    if (bucket === 'day') {
      for (let d = r.from; d <= r.to && keys.length < 70; d = addDays(d, 1)) keys.push(d);
    } else {
      const first = r.from ? monthOf(r.from) : series[0].k;
      const last = r.to ? monthOf(r.to) : (todayStr ? monthOf(todayStr) : series[series.length - 1].k);
      const start = first < series[0].k ? series[0].k : first;
      for (let m = start; m <= last && keys.length < 240; m = addMonths(m, 1)) keys.push(m);
    }
    const labels = keys.map((k) => {
      const p = k.split('-').map(Number);
      return bucket === 'day' ? p[2] + ' ' + M_SHORT[p[1] - 1] : M_SHORT[p[1] - 1] + ' ' + String(p[0]).slice(2);
    });
    return { keys, labels };
  }

  return { MONTHS, today, addDays, monthOf, monthStart, monthEnd, addMonths, dayLabel, monthLabel, fmtAt, state, range, preset, bar, axis };
})();
