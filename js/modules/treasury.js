/* الصندوق المالي — رصيد + تفصيل شهر بشهر (يقرأ نظامك المحاسبي الحقيقي) */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
  let year = new Date().getFullYear();
  let HOST;

  async function render(host) {
    HOST = host; host.innerHTML = '';

    // شريط السنة
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;gap:10px;margin-bottom:18px;flex-wrap:wrap';
    const years = [];
    const cy = new Date().getFullYear();
    for (let i = cy; i >= cy - 4; i--) years.push(i);
    bar.innerHTML = `<div style="font-weight:900;font-size:18px">صندوق سنة</div>
      <select class="select" id="yr" style="width:auto;height:40px">${years.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select>
      <span class="spacer"></span>
      <button class="btn btn-ghost btn-sm" id="refresh">${icon('refresh')}تحديث</button>`;
    host.appendChild(bar);
    bar.querySelector('#yr').onchange = (e) => { year = +e.target.value; render(host); };
    bar.querySelector('#refresh').onclick = () => render(host);

    const body = document.createElement('div'); host.appendChild(body); ui.loading(body);

    let ov, months;
    try {
      const [o, m] = await Promise.all([
        db.rpc('treasury_overview', { p_year: year }),
        db.rpc('treasury_year', { p_year: year }),
      ]);
      if (o.error) throw o.error;
      if (m.error) throw m.error;
      ov = o.data || {}; months = m.data || [];
    } catch (e) {
      body.innerHTML = '';
      if (/treasury_overview|treasury_year|function|does not exist|find the function/i.test(MEC.humanError(e) + (e.message || ''))) {
        body.appendChild(setupNote());
      } else {
        body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر تحميل الصندوق', sub: MEC.humanError(e) }));
      }
      return;
    }

    body.innerHTML = '';
    // بطاقات الملخّص
    const grid = document.createElement('div'); grid.className = 'stat-grid'; body.appendChild(grid);
    const cards = [
      ['var(--brand)', 'wallet', ov.balance, 'الرصيد الحالي بالصندوق'],
      ['var(--success)', 'tag', ov.code_revenue_year, 'مبيعات الأكواد ' + year],
      ['var(--info)', 'dollar', ov.year_income, 'المقبوض نقداً ' + year],
      ['var(--violet)', 'pieChart', ov.year_net, 'صافي ' + year + ' (مبيعات − مصاريف)'],
    ];
    cards.forEach(([c, i, v, l]) => {
      const el = document.createElement('div'); el.className = 'stat'; el.style.setProperty('--c', c);
      el.innerHTML = `<div class="ico-box">${icon(i)}</div><div class="val">0</div><div class="lbl">${esc(l)}</div>`;
      grid.appendChild(el); ui.countUp(el.querySelector('.val'), Math.round(Number(v || 0)), { money: true, short: true });
    });

    // صف تنبيهات مالية صغيرة
    const mini = document.createElement('div');
    mini.style.cssText = 'display:flex;gap:12px;flex-wrap:wrap;margin:14px 0';
    [['مصاريف ' + year, ov.year_expense, 'red'],
     ['إيرادات غير مقبوضة', ov.unreceived_income, 'amber'],
     ['سُلف غير مسدّدة', ov.outstanding_advances, 'blue'],
     ['رواتب مستحقّة', ov.unpaid_salaries, 'violet']].forEach(([l, v, col]) => {
      const chip = document.createElement('div');
      chip.className = 'card'; chip.style.cssText = 'padding:12px 16px;display:flex;align-items:center;gap:10px';
      chip.innerHTML = `${ui.badge(l, col)} <b style="font-size:15px">${fmt.moneyShort(v)}</b>`;
      mini.appendChild(chip);
    });
    body.appendChild(mini);

    // الرسم البياني
    const chartCard = document.createElement('div'); chartCard.className = 'card pad'; chartCard.style.marginBottom = '16px';
    chartCard.innerHTML = `<div class="section-title" style="margin-bottom:12px">الدخل مقابل المصاريف — ${year}</div><canvas id="trChart" height="90"></canvas>`;
    body.appendChild(chartCard);

    // بطاقات شهرية مختصرة (بدل الجدول الضخم) — كل شهر لحال + التراكمي
    let running = 0;
    const rows = months.map((m) => { running += Number(m.net || 0); return Object.assign({}, m, { running }); });
    const cTitle = document.createElement('div'); cTitle.className = 'section-title'; cTitle.style.margin = '4px 0 10px'; cTitle.textContent = 'تفصيل كل شهر';
    body.appendChild(cTitle);
    const active = rows.filter((r) => Number(r.code_income || 0) || Number(r.expense || 0) || Number(r.income || 0));
    if (!active.length) { body.appendChild(ui.emptyState({ icon: 'wallet', title: 'لا حركة في هذه السنة' })); drawChart(months); return; }
    const mgrid = document.createElement('div'); mgrid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px';
    active.forEach((r) => {
      const net = Number(r.net || 0);
      const card = document.createElement('div'); card.className = 'card pad'; card.style.cursor = 'pointer';
      card.innerHTML = `<div class="row" style="margin-bottom:10px"><b style="font-size:15px">${MONTHS[r.month - 1]}</b><span class="spacer"></span><span style="color:${net >= 0 ? 'var(--success)' : 'var(--danger)'};font-weight:900">${fmt.moneyShort(net)}</span></div>
        <div style="font-size:13px;font-weight:700;line-height:2">
          <div class="row"><span class="muted">مبيعات الأكواد</span><span class="spacer"></span><b style="color:var(--success)">${fmt.moneyShort(r.code_income)}</b></div>
          <div class="row"><span class="muted">المصاريف</span><span class="spacer"></span><b style="color:var(--danger)">${fmt.moneyShort(r.expense)}</b></div>
          <div class="row"><span class="muted">التراكمي</span><span class="spacer"></span><b>${fmt.moneyShort(r.running)}</b></div>
        </div>
        <div class="muted" style="font-size:11.5px;margin-top:8px">${icon('eye')} اضغط للتفاصيل</div>`;
      card.onclick = () => monthDetail(r.month);
      mgrid.appendChild(card);
    });
    body.appendChild(mgrid);

    drawChart(months);
  }

  function setupNote() {
    const el = document.createElement('div'); el.className = 'card pad';
    el.style.cssText = 'border-inline-start:4px solid var(--brand);background:var(--brand-soft);max-width:640px';
    el.innerHTML = `<div style="font-weight:800;margin-bottom:6px">خطوة أخيرة لتفعيل الصندوق</div>
      <div class="muted" style="font-weight:700;line-height:2;font-size:14px">
        افتح Supabase ← SQL Editor، والصق ملف <b>database/treasury.sql</b> ثم Run.<br>
        هذا يضيف دوال تجميع تقرأ نظامك المحاسبي الحالي (الاشتراكات والمصاريف والرواتب)
        وتعرضها هنا شهراً بشهر بسرعة.</div>
      <button class="btn btn-primary" style="margin-top:14px" onclick="location.reload()">${icon('refresh')}شغّلته — حدّث</button>`;
    return el;
  }

  async function monthDetail(m) {
    const body = document.createElement('div'); ui.loading(body);
    ui.modal({ title: `تفاصيل ${MONTHS[m - 1]} ${year}`, body, size: 'lg' });
    try {
      const { data, error } = await db.rpc('treasury_month', { p_year: year, p_month: m });
      if (error) throw error;
      const items = data || [];
      body.innerHTML = '';
      const inc = items.filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount || 0), 0);
      const exp = items.filter((x) => x.kind === 'expense').reduce((s, x) => s + Number(x.amount || 0), 0);
      const sum = document.createElement('div'); sum.style.cssText = 'display:flex;gap:10px;margin-bottom:14px;flex-wrap:wrap';
      sum.innerHTML = `<div class="card" style="padding:10px 14px">${ui.badge('دخل', 'green')} <b>${fmt.moneyShort(inc)}</b></div>
        <div class="card" style="padding:10px 14px">${ui.badge('مصاريف', 'red')} <b>${fmt.moneyShort(exp)}</b></div>
        <div class="card" style="padding:10px 14px">${ui.badge('الصافي', 'brand')} <b>${fmt.moneyShort(inc - exp)}</b></div>`;
      body.appendChild(sum);
      if (!items.length) { body.appendChild(ui.emptyState({ icon: 'wallet', title: 'لا حركة في هذا الشهر' })); return; }
      body.appendChild(ui.table({
        columns: [
          { key: 'at', label: 'التاريخ', render: (r) => fmt.date(r.at) },
          { key: 'kind', label: 'النوع', render: (r) => ui.badge(r.kind === 'income' ? 'دخل' : 'مصروف', r.kind === 'income' ? 'green' : 'red') },
          { key: 'label', label: 'البند', render: (r) => esc(r.label) },
          { key: 'note', label: 'ملاحظة', render: (r) => esc(r.note || '—') },
          { key: 'amount', label: 'المبلغ', render: (r) => `<b style="color:${r.kind === 'income' ? 'var(--success)' : 'var(--danger)'}" title="${fmt.money(r.amount)}">${fmt.moneyShort(r.amount)}</b>` },
        ],
        rows: items,
      }));
    } catch (e) { body.innerHTML = ''; body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); }
  }

  function drawChart(months) {
    if (typeof Chart === 'undefined') return;
    const ctx = document.getElementById('trChart'); if (!ctx) return;
    new Chart(ctx, {
      type: 'bar',
      data: {
        labels: months.map((m) => MONTHS[m.month - 1]),
        datasets: [
          { label: 'مبيعات الأكواد', data: months.map((m) => Number(m.code_income || 0)), backgroundColor: '#10B981', borderRadius: 6 },
          { label: 'مصاريف', data: months.map((m) => Number(m.expense || 0)), backgroundColor: '#EF4444', borderRadius: 6 },
        ],
      },
      options: {
        plugins: { legend: { labels: { font: { family: 'Cairo' } } } },
        scales: { x: { grid: { display: false }, ticks: { font: { family: 'Cairo', size: 10 } } }, y: { grid: { color: 'rgba(148,163,184,.15)' }, ticks: { font: { family: 'Cairo' } } } },
        maintainAspectRatio: false,
      },
    });
  }

  MEC.register('treasury', { title: 'الصندوق', render });
})();
