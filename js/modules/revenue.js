/* الإيرادات — من الأكواد المشحونة (المفعّلة) × سعرها، مفصّلة كل شهر + تصنيف بالمكتبة */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
  let year = new Date().getFullYear();

  async function render(host) {
    host.innerHTML = '';

    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;gap:10px;margin-bottom:18px;flex-wrap:wrap';
    const years = []; const cy = new Date().getFullYear();
    for (let i = cy; i >= cy - 4; i--) years.push(i);
    bar.innerHTML = `<div style="font-weight:900;font-size:18px">إيرادات سنة</div>
      <select class="select" id="yr" style="width:auto;height:40px">${years.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select>
      <span class="spacer"></span>
      <button class="btn btn-ghost btn-sm" id="refresh">${icon('refresh')}تحديث</button>`;
    host.appendChild(bar);
    bar.querySelector('#yr').onchange = (e) => { year = +e.target.value; render(host); };
    bar.querySelector('#refresh').onclick = () => render(host);

    const body = document.createElement('div'); host.appendChild(body); ui.loading(body);

    let ov, months, libs;
    try {
      const [o, m, l] = await Promise.all([
        db.rpc('revenue_overview', { p_year: year }),
        db.rpc('revenue_by_month', { p_year: year }),
        db.rpc('revenue_by_library', { p_year: year }),
      ]);
      if (o.error) throw o.error; if (m.error) throw m.error; if (l.error) throw l.error;
      ov = o.data || {}; months = m.data || []; libs = l.data || [];
    } catch (e) {
      body.innerHTML = '';
      if (/revenue_|function|does not exist|find the function/i.test(MEC.humanError(e) + (e.message || ''))) body.appendChild(setupNote());
      else body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر تحميل الإيرادات', sub: MEC.humanError(e) }));
      return;
    }

    body.innerHTML = '';

    // بطاقات الملخّص
    const grid = document.createElement('div'); grid.className = 'stat-grid'; body.appendChild(grid);
    [['var(--success)', 'trending', ov.year_revenue, 'إيرادات ' + year, true],
     ['var(--brand)', 'wallet', ov.total_revenue, 'الإيرادات الإجمالية (كل الوقت)', true],
     ['var(--info)', 'key', ov.year_count, 'أكواد مفعّلة ' + year, false],
     ['var(--violet)', 'tag', ov.avg_price, 'متوسط سعر الكود', true]].forEach(([c, i, v, l, money]) => {
      const el = document.createElement('div'); el.className = 'stat'; el.style.setProperty('--c', c);
      el.innerHTML = `<div class="ico-box">${icon(i)}</div><div class="val">0</div><div class="lbl">${esc(l)}</div>`;
      grid.appendChild(el); ui.countUp(el.querySelector('.val'), Math.round(Number(v || 0)), { money, short: money });
    });

    // صف صغير: هذا الشهر
    const mini = document.createElement('div'); mini.style.cssText = 'display:flex;gap:12px;flex-wrap:wrap;margin:14px 0';
    mini.innerHTML = `<div class="card" style="padding:12px 16px;display:flex;align-items:center;gap:10px">${ui.badge('إيراد هذا الشهر', 'green')} <b style="font-size:15px">${fmt.moneyShort(ov.month_revenue)}</b></div>
      <div class="card" style="padding:12px 16px;display:flex;align-items:center;gap:10px">${ui.badge('أكواد هذا الشهر', 'blue')} <b style="font-size:15px">${fmt.num(ov.month_count)}</b></div>`;
    body.appendChild(mini);

    // الرسم البياني الشهري
    const chartCard = document.createElement('div'); chartCard.className = 'card pad'; chartCard.style.marginBottom = '16px';
    chartCard.innerHTML = `<div class="section-title" style="margin-bottom:12px">الإيرادات شهرياً — ${year}</div><canvas id="revChart" height="90"></canvas>`;
    body.appendChild(chartCard);

    // بطاقات كل شهر لحال
    const tTitle = document.createElement('div'); tTitle.className = 'section-title'; tTitle.style.margin = '4px 0 10px'; tTitle.textContent = 'تفصيل كل شهر';
    body.appendChild(tTitle);
    const activeM = months.filter((m) => Number(m.count || 0) || Number(m.revenue || 0));
    if (!activeM.length) body.appendChild(ui.emptyState({ icon: 'trending', title: 'لا إيرادات في هذه السنة' }));
    else {
      const mg = document.createElement('div'); mg.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px';
      activeM.forEach((r) => {
        const card = document.createElement('div'); card.className = 'card pad'; card.style.cursor = 'pointer';
        card.innerHTML = `<div class="row" style="margin-bottom:8px"><b style="font-size:15px">${MONTHS[r.month - 1]}</b><span class="spacer"></span>${ui.badge(fmt.num(r.count) + ' كود', 'blue')}</div>
          <div style="font-weight:900;font-size:18px;color:var(--success)">${fmt.moneyShort(r.revenue)}</div>
          <div class="muted" style="font-size:11.5px;margin-top:6px">${icon('eye')} أكواد الشهر</div>`;
        card.onclick = () => codesList(r.month, null, MONTHS[r.month - 1] + ' ' + year);
        mg.appendChild(card);
      });
      body.appendChild(mg);
    }

    // تصنيف حسب المكتبة/القسم (بطاقات)
    const lTitle = document.createElement('div'); lTitle.className = 'section-title'; lTitle.style.margin = '22px 0 10px'; lTitle.textContent = 'التصنيف حسب المكتبة/القسم';
    body.appendChild(lTitle);
    if (!libs.length) body.appendChild(ui.emptyState({ icon: 'layers', title: 'لا توجد بيانات تصنيف لهذه السنة' }));
    else {
      const lg = document.createElement('div'); lg.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px';
      libs.forEach((r) => {
        const card = document.createElement('div'); card.className = 'card pad'; card.style.cursor = 'pointer';
        card.innerHTML = `<div class="row" style="margin-bottom:8px"><b style="font-size:14px">${esc(r.library)}</b><span class="spacer"></span>${ui.badge(fmt.num(r.count) + ' كود', 'blue')}</div>
          <div style="font-weight:900;font-size:17px;color:var(--success)">${fmt.moneyShort(r.revenue)}</div>`;
        card.onclick = () => codesList(null, r.library, r.library + ' — ' + year);
        lg.appendChild(card);
      });
      body.appendChild(lg);
    }

    drawChart(months);
  }

  async function codesList(month, library, title) {
    const body = document.createElement('div'); ui.loading(body);
    ui.modal({ title: 'أكواد: ' + title, body, size: 'lg' });
    try {
      const { data, error } = await db.rpc('revenue_codes_list', { p_year: year, p_month: month, p_library: library, p_limit: 500 });
      if (error) throw error;
      const rows = data || [];
      body.innerHTML = '';
      const total = rows.reduce((s, r) => s + Number(r.price || 0), 0);
      const sum = document.createElement('div'); sum.style.cssText = 'display:flex;gap:10px;margin-bottom:14px;flex-wrap:wrap';
      sum.innerHTML = `<div class="card" style="padding:10px 14px">${ui.badge('عدد الأكواد', 'blue')} <b>${fmt.num(rows.length)}</b></div>
        <div class="card" style="padding:10px 14px">${ui.badge('الإجمالي', 'green')} <b>${fmt.moneyShort(total)}</b></div>`;
      body.appendChild(sum);
      if (!rows.length) { body.appendChild(ui.emptyState({ icon: 'key', title: 'لا أكواد' })); return; }
      body.appendChild(ui.table({
        columns: [
          { key: 'code', label: 'الكود', render: (r) => `<b style="letter-spacing:1px">${esc(r.code)}</b>` },
          { key: 'library', label: 'المكتبة', render: (r) => r.library ? ui.badge(r.library, 'blue') : '—' },
          { key: 'type', label: 'النوع', render: (r) => esc(r.type === 'exam' ? 'امتحان' : r.type === 'subject' ? 'مادة' : (r.type || '—')) },
          { key: 'description', label: 'الوصف', render: (r) => esc(r.description || '—') },
          { key: 'at', label: 'التاريخ', render: (r) => fmt.date(r.at) },
          { key: 'price', label: 'السعر', render: (r) => `<b style="color:var(--success)" title="${fmt.money(r.price)}">${fmt.moneyShort(r.price)}</b>` },
        ],
        rows,
      }));
    } catch (e) { body.innerHTML = ''; body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); }
  }

  function drawChart(months) {
    if (typeof Chart === 'undefined') return;
    const ctx = document.getElementById('revChart'); if (!ctx) return;
    new Chart(ctx, {
      type: 'bar',
      data: { labels: months.map((m) => MONTHS[m.month - 1]), datasets: [{ label: 'الإيراد', data: months.map((m) => Number(m.revenue || 0)), backgroundColor: '#10B981', borderRadius: 6 }] },
      options: { plugins: { legend: { labels: { font: { family: 'Cairo' } } } }, scales: { x: { grid: { display: false }, ticks: { font: { family: 'Cairo', size: 10 } } }, y: { grid: { color: 'rgba(148,163,184,.15)' }, ticks: { font: { family: 'Cairo' } } } }, maintainAspectRatio: false },
    });
  }

  function setupNote() {
    const el = document.createElement('div'); el.className = 'card pad';
    el.style.cssText = 'border-inline-start:4px solid var(--brand);background:var(--brand-soft);max-width:640px';
    el.innerHTML = `<div style="font-weight:800;margin-bottom:6px">خطوة أخيرة لتفعيل تقرير الإيرادات</div>
      <div class="muted" style="font-weight:700;line-height:2;font-size:14px">افتح Supabase ← SQL Editor، والصق ملف <b>database/update4.sql</b> ثم Run.</div>
      <button class="btn btn-primary" style="margin-top:14px" onclick="location.reload()">${icon('refresh')}شغّلته — حدّث</button>`;
    return el;
  }

  MEC.register('revenue', { title: 'الإيرادات', render });
})();
