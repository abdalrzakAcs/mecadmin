/* التسجيلات والحسابات — كم واحد سجّل اليوم/أمس/هالأسبوع/هالشهر، فلترة بالوقت ونوع الدراسة،
   وبحث بكل الحسابات (اسم/رقم/بريد). يقرأ دالة signups_report (ملف database/update28_signups.sql). */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon, P = MEC.period;
  const PAGE = 100;
  const st = P.state('day');            // الفلتر الزمني (بيضل محفوظ وأنت عم تتنقّل)
  let q = '', edu = '';
  let chart = null, seq = 0, timer = null;

  const EDU = { university: 'جامعي', school: 'مدرسي', general: 'عام' };
  const eduLabel = (v) => EDU[v] || '—';

  function render(host) {
    host.innerHTML = '';
    const counters = document.createElement('div'); counters.className = 'stat-grid'; counters.style.marginBottom = '16px'; host.appendChild(counters);
    const barBox = document.createElement('div'); host.appendChild(barBox);
    const searchBox = document.createElement('div'); searchBox.className = 'card pad'; searchBox.style.marginBottom = '16px'; host.appendChild(searchBox);
    const results = document.createElement('div'); host.appendChild(results);

    const drawBar = () => { barBox.innerHTML = ''; barBox.appendChild(P.bar(st, () => { drawBar(); load(); })); };

    // ── البحث + نوع الدراسة ──
    searchBox.innerHTML = `
      <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center">
        <div style="flex:1;min-width:220px;position:relative">
          <input class="input" id="su-q" placeholder="بحث بكل الحسابات: اسم، رقم هاتف، أو بريد…" value="${esc(q)}" style="width:100%">
        </div>
        <div class="tabs" style="margin:0">
          ${[['', 'الكل'], ['university', 'جامعي'], ['school', 'مدرسي']].map(([k, l]) => `<div class="tab ${edu === k ? 'active' : ''}" data-edu="${k}" style="cursor:pointer">${l}</div>`).join('')}
        </div>
      </div>`;
    const inp = searchBox.querySelector('#su-q');
    inp.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { q = inp.value.trim(); load(); }, 450);
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(timer); q = inp.value.trim(); load(); } });
    searchBox.querySelectorAll('[data-edu]').forEach((x) => x.onclick = () => {
      edu = x.dataset.edu;
      searchBox.querySelectorAll('[data-edu]').forEach((y) => y.classList.toggle('active', y === x));
      load();
    });

    async function fetchPage(offset) {
      const r = q ? { from: null, to: null } : P.range(st);     // البحث بيمشي على كل الحسابات
      const { data, error } = await db.rpc('signups_report', {
        p_from: r.from, p_to: r.to, p_search: q || null, p_edu: edu || null, p_limit: PAGE, p_offset: offset,
      });
      if (error) throw error;
      return data || {};
    }

    async function load() {
      const my = ++seq;
      ui.loading(results);
      let rep;
      try { rep = await fetchPage(0); }
      catch (e) {
        if (my !== seq) return;
        results.innerHTML = '';
        const msg = (e && (e.message || '')) + ' ' + (e && (e.code || ''));
        if (/signups_report|PGRST202|42883|could not find the function|does not exist/i.test(msg)) results.appendChild(setupNote());
        else results.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر تحميل التسجيلات', sub: MEC.humanError(e) }));
        return;
      }
      if (my !== seq) return;
      results.innerHTML = '';
      if (!rep.ok) { results.appendChild(ui.emptyState({ icon: 'key', title: 'لا تملك صلاحية لهذه الصفحة' })); return; }
      drawCounters(rep.counts || {});
      drawResults(rep);
    }

    // ── عدّادات ثابتة فوق: ضغطة على أي وحدة بتفلتر عليها ──
    function drawCounters(c) {
      counters.innerHTML = '';
      [['var(--brand)', 'user', c.today, 'سجّلوا اليوم', 'today'],
       ['var(--info)', 'clock', c.yesterday, 'سجّلوا أمس', 'yesterday'],
       ['var(--success)', 'calendar', c.last7, 'آخر ٧ أيام', '7'],
       ['var(--violet)', 'trending', c.month, 'هذا الشهر', 'thisMonth'],
       ['#0EA5E9', 'users', c.total, 'كل الحسابات', 'all']].forEach(([col, ic, v, l, preset]) => {
        const el = document.createElement('div'); el.className = 'stat'; el.style.setProperty('--c', col); el.style.cursor = 'pointer';
        el.title = 'اعرضهم';
        el.innerHTML = `<div class="ico-box">${icon(ic)}</div><div class="val">0</div><div class="lbl">${esc(l)}</div>`;
        el.onclick = () => {
          q = ''; inp.value = '';
          P.preset(st, preset); drawBar(); load();
        };
        counters.appendChild(el); ui.countUp(el.querySelector('.val'), Number(v || 0));
      });
    }

    function drawResults(rep) {
      const r = P.range(st), rg = rep.range || {}, rows = rep.rows || [];
      const total = Number(rg.count || 0);

      // ── ملخّص الاختيار ──
      const sum = document.createElement('div'); sum.className = 'card pad';
      sum.style.cssText = 'margin-bottom:14px;border-inline-start:4px solid var(--brand);font-weight:800;font-size:15px;line-height:2.1';
      const head = q
        ? `نتائج البحث عن «${esc(q)}» بكل الحسابات: <span style="color:var(--brand);font-size:18px">${fmt.num(total)}</span>`
        : `سجّل ${st.mode === 'all' ? 'بكل الأوقات' : '— ' + esc(r.label)}: <span style="color:var(--brand);font-size:18px">${fmt.num(total)}</span> حساب`;
      sum.innerHTML = `${head}${edu ? ' ' + ui.badge(eduLabel(edu) + ' بس', 'blue') : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">
          ${ui.badge('جامعي ' + fmt.num(rg.university), 'blue')}
          ${ui.badge('مدرسي ' + fmt.num(rg.school), 'violet')}
          ${Number(rg.other || 0) ? ui.badge('غير محدّد ' + fmt.num(rg.other), 'gray') : ''}
          ${ui.badge('فتحوا التطبيق ' + fmt.num(rg.with_device), 'green')}
          ${Number(rg.publishers || 0) ? ui.badge('ناشرين ' + fmt.num(rg.publishers), 'amber') : ''}
        </div>
        ${q && st.mode !== 'all' ? `<div class="muted" style="font-size:12px;font-weight:700;line-height:1.8">البحث بيدوّر بكل الحسابات، مو بس بالفترة المختارة.</div>` : ''}`;
      results.appendChild(sum);

      if (!total) {
        results.appendChild(ui.emptyState({ icon: 'user', title: q ? 'ما في حساب مطابق' : 'ما حدا سجّل بهالفترة', sub: q ? 'جرّب جزء من الاسم أو آخر أرقام الهاتف' : 'جرّب فترة تانية' }));
        return;
      }

      // ── الرسم (بلا بحث، وإذا في أكتر من خانة) ──
      if (!q) {
        const ax = P.axis(rep.series, rep.bucket, r, rep.today);
        if (ax.keys.length > 1) {
          const map = {}; (rep.series || []).forEach((x) => { map[x.k] = x.n; });
          const card = document.createElement('div'); card.className = 'card pad'; card.style.marginBottom = '14px';
          card.innerHTML = `<div class="section-title" style="margin-bottom:12px">التسجيلات ${rep.bucket === 'day' ? 'يوم بيوم' : 'شهر بشهر'}</div><div style="height:220px"><canvas id="suChart"></canvas></div>`;
          results.appendChild(card);
          drawChart(ax.labels, ax.keys.map((k) => Number(map[k] || 0)));
        }
      }

      // ── من وين (جامعة/مدرسي) ──
      const places = rep.by_place || [];
      if (places.length > 1) {
        const pc = document.createElement('div'); pc.className = 'card pad'; pc.style.marginBottom = '14px';
        pc.innerHTML = `<div class="section-title" style="margin-bottom:10px">من وين</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">${places.map((p) => `<span class="badge gray" style="font-size:12.5px">${esc(p.name)} <b style="margin-inline-start:4px">${fmt.num(p.n)}</b></span>`).join('')}</div>`;
        results.appendChild(pc);
      }

      // ── القائمة ──
      const listBox = document.createElement('div'); results.appendChild(listBox);
      const moreBox = document.createElement('div'); moreBox.style.margin = '12px 0 24px'; results.appendChild(moreBox);
      let shown = rows.slice();
      const drawList = () => {
        listBox.innerHTML = '';
        listBox.appendChild(table(shown));
        moreBox.innerHTML = '';
        if (shown.length < total) {
          const b = document.createElement('button'); b.className = 'btn btn-ghost';
          b.innerHTML = `${icon('plus')}عرض المزيد (باقي ${fmt.num(total - shown.length)})`;
          b.onclick = async () => {
            b.disabled = true;
            try { const more = await fetchPage(shown.length); shown = shown.concat(more.rows || []); drawList(); }
            catch (e) { ui.toast(MEC.humanError(e), 'error'); b.disabled = false; }
          };
          moreBox.appendChild(b);
        }
      };
      drawList();
    }

    function table(rows) {
      const canManage = MEC.auth.can.canSupportOps;
      return ui.table({
        columns: [
          { key: 'created_at', label: 'سجّل', render: (x) => `<span class="nowrap">${esc(P.fmtAt(x.created_at, true))}</span>` },
          { key: 'full_name', label: 'الاسم', render: (x) => `<b>${esc(x.full_name || '—')}</b>${x.role === 'teacher' ? ' ' + ui.badge('ناشر', 'amber') : x.role === 'admin' ? ' ' + ui.badge('إدارة', 'red') : ''}` },
          { key: 'contact', label: 'الرقم / البريد', render: (x) => {
            const parts = [];
            if (x.phone) parts.push(`<span dir="ltr" class="nowrap" style="font-weight:800">${esc(x.phone)}</span>`);
            if (x.email) parts.push(`<span dir="ltr" class="muted" style="font-size:12.5px">${esc(x.email)}</span>`);
            return parts.join('<br>') || '—';
          } },
          { key: 'study', label: 'الدراسة', render: (x) => {
            const bits = x.education_type === 'school' ? [x.school_level] : [x.university, x.faculty, x.year];
            const detail = bits.filter(Boolean).map(esc).join(' · ');
            return `${ui.badge(eduLabel(x.education_type), x.education_type === 'school' ? 'violet' : 'blue')}${detail ? `<div class="muted" style="font-size:12.5px;font-weight:700;margin-top:3px">${detail}</div>` : ''}`;
          } },
          { key: 'last', label: 'آخر دخول', render: (x) => `${x.last_sign_in ? `<span class="nowrap">${esc(fmt.ago(x.last_sign_in))}</span>` : '<span class="muted">ما دخل</span>'}${x.has_device ? '' : `<div class="muted" style="font-size:11.5px;font-weight:700">ما فتح التطبيق</div>`}` },
        ],
        rows,
        actions: canManage ? [{
          icon: 'key', title: 'إدارة الحساب (كلمة السر / فكّ ربط الجهاز)',
          on: (x) => {
            // صفحة «حسابات التطبيق» بتلاقي الحساب ببريده بس — الحساب المسجّل بالرقم (بلا بريد) ما بتلاقيه
            if (!x.login_email) { ui.toast('هالحساب مسجّل برقم الهاتف وما إلو بريد — صفحة الحسابات بتبحث بالبريد بس.', 'info', 5000); return; }
            MEC.accountsPrefill = x.login_email; MEC.go('accounts');
          },
        }] : null,
      });
    }

    function drawChart(labels, values) {
      if (typeof Chart === 'undefined') return;
      const ctx = document.getElementById('suChart'); if (!ctx) return;
      if (chart) { try { chart.destroy(); } catch (e) {} chart = null; }
      chart = new Chart(ctx, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'تسجيلات', data: values, backgroundColor: '#FF6B35', borderRadius: 5 }] },
        options: {
          plugins: { legend: { display: false }, tooltip: { rtl: true, titleFont: { family: 'Cairo' }, bodyFont: { family: 'Cairo' } } },
          scales: {
            x: { grid: { display: false }, ticks: { font: { family: 'Cairo', size: 10 }, maxRotation: 0, autoSkip: true } },
            y: { grid: { color: 'rgba(148,163,184,.15)' }, ticks: { font: { family: 'Cairo' }, precision: 0 }, beginAtZero: true },
          },
          maintainAspectRatio: false,
        },
      });
    }

    drawBar();
    load();
  }

  function setupNote() {
    const el = document.createElement('div'); el.className = 'card pad';
    el.style.cssText = 'border-inline-start:4px solid var(--brand);background:var(--brand-soft);max-width:640px';
    el.innerHTML = `<div style="font-weight:800;margin-bottom:6px">خطوة أخيرة لتفعيل صفحة التسجيلات</div>
      <div class="muted" style="font-weight:700;line-height:2;font-size:14px">افتح Supabase ← SQL Editor، والصق ملف <b>database/update28_signups.sql</b> ثم Run.</div>
      <button class="btn btn-primary" style="margin-top:14px" onclick="location.reload()">${icon('refresh')}شغّلته — حدّث</button>`;
    return el;
  }

  MEC.register('signups', { title: 'التسجيلات والحسابات', render });
})();
