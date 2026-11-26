/* الاشتراكات والمقبوضات — يقرأ الدخل الحقيقي (cash_incomes + content_codes) */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;

  async function render(host) {
    host.innerHTML = '';
    const grid = document.createElement('div'); grid.className = 'stat-grid'; grid.style.marginBottom = '18px'; host.appendChild(grid);
    const listBox = document.createElement('div'); host.appendChild(listBox); ui.loading(listBox);

    let ov, rows;
    try {
      const [o, l] = await Promise.all([
        db.rpc('subscriptions_overview'),
        db.rpc('subscriptions_list', { p_limit: 200 }),
      ]);
      if (o.error) throw o.error; if (l.error) throw l.error;
      ov = o.data || {}; rows = l.data || [];
    } catch (e) {
      listBox.innerHTML = '';
      listBox.appendChild(needsSql(e));
      return;
    }

    [['var(--success)', 'dollar', ov.received, 'إجمالي المقبوضات', true],
     ['var(--brand)', 'tag', ov.sold_value, 'قيمة الاشتراكات المباعة', true],
     ['var(--info)', 'key', ov.sold_count, 'اشتراكات مباعة', false],
     ['var(--violet)', 'layers', ov.codes_total, 'إجمالي الأكواد', false]].forEach(([c, i, v, l, money]) => {
      const el = document.createElement('div'); el.className = 'stat'; el.style.setProperty('--c', c);
      el.innerHTML = `<div class="ico-box">${icon(i)}</div><div class="val">0</div><div class="lbl">${esc(l)}</div>`;
      grid.appendChild(el); ui.countUp(el.querySelector('.val'), Math.round(Number(v || 0)), { money });
    });

    listBox.innerHTML = '';
    const title = document.createElement('div'); title.className = 'section-title'; title.style.margin = '4px 0 12px'; title.textContent = 'أحدث المقبوضات';
    listBox.appendChild(title);
    if (!rows.length) { listBox.appendChild(ui.emptyState({ icon: 'dollar', title: 'لا توجد مقبوضات بعد' })); return; }
    listBox.appendChild(ui.table({
      columns: [
        { key: 'at', label: 'التاريخ', render: (r) => fmt.date(r.at) },
        { key: 'amount', label: 'المبلغ', render: (r) => `<b style="color:var(--success)">${fmt.money(r.amount)}</b>` },
        { key: 'source', label: 'المصدر', render: (r) => esc(r.source || '—') },
        { key: 'library_name', label: 'الجهة', render: (r) => r.library_name ? ui.badge(r.library_name, 'blue') : '—' },
        { key: 'code_desc', label: 'الوصف', render: (r) => esc(r.code_desc || r.note || '—') },
        { key: 'is_received', label: 'الحالة', render: (r) => ui.badge(r.is_received === false ? 'غير مقبوض' : 'مقبوض', r.is_received === false ? 'amber' : 'green') },
      ],
      rows,
    }));
  }

  function needsSql(e) {
    const el = document.createElement('div'); el.className = 'card pad';
    el.style.cssText = 'border-inline-start:4px solid var(--brand);background:var(--brand-soft);max-width:640px';
    el.innerHTML = `<div style="font-weight:800;margin-bottom:6px">شغّل دوال الصندوق أولاً</div>
      <div class="muted" style="font-weight:700;line-height:2;font-size:14px">الصق ملف <b>database/treasury.sql</b> في Supabase ← SQL Editor ثم Run.</div>
      <div class="muted" style="font-size:12px;margin-top:8px">${esc(MEC.humanError(e))}</div>`;
    return el;
  }

  MEC.register('subscriptions', { title: 'الاشتراكات والمقبوضات', render });
})();
