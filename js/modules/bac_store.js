/* اشتراكات مكتبة البكلوريا (الموقع بس) — update29 (العقد: DESIGN.md البند 3).
   أربع تبويبات: المنتجات والخطط · الإعدادات (للأدمن بس) · طلبات الدفع · اشتراكات الطلاب.
   - الإعدادات والمنتجات والخطط: كتابة مباشرة عالجداول (RLS: is_mec_admin بس). ما في حذف: إيقاف بس.
   - الطلبات والاشتراكات: بالدوال بس (admin_bac_orders / admin_bac_decide / admin_bac_entitlements / admin_bac_revoke).
   - الواجهة بتخبّي، والخادم هو اللي بيقرّر.
   - ?mock=1 على localhost: كل شي من MEC.bacMock (bac_store_mock.js) وولا نداء حي. */
(function () {
  const ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const can = () => MEC.auth.can;

  // ───────── طبقة البيانات (حي أو وهمي) ─────────
  const LIVE = {
    rpc: (fn, args) => MEC.db.rpc(fn, args),
    settings: () => MEC.db.from('bac_store_settings').select('*').eq('id', 1).maybeSingle(),
    saveSettings: (patch) => MEC.db.from('bac_store_settings').update(patch).eq('id', 1).select().maybeSingle(),
    products: () => MEC.db.from('bac_products').select('*').order('order_index', { ascending: true }),
    saveProduct: (id, patch) => MEC.db.from('bac_products').update(patch).eq('id', id).select().maybeSingle(),
    plans: () => MEC.db.from('bac_plans').select('*').order('order_index', { ascending: true }).order('created_at', { ascending: true }),
    addPlan: (row) => MEC.db.from('bac_plans').insert(row).select().maybeSingle(),
    savePlan: (id, patch) => MEC.db.from('bac_plans').update(patch).eq('id', id).select().maybeSingle(),
    signedUrl: async (path) => {
      const { data, error } = await MEC.db.storage.from('receipts').createSignedUrl(path, 3600);
      return { data: data && data.signedUrl, error };
    },
  };
  const api = () => MEC.bacMock || LIVE;

  const errText = (e) => ((e && (e.message || '')) + ' ' + ((e && e.code) || ''));
  const isMissing = (e) => /PGRST202|PGRST205|42P01|42883|could not find the (function|table)|does not exist/i.test(errText(e));
  const isDenied = (e) => /42501|permission denied|row-level/i.test(errText(e));
  function failState(e, what) {
    return ui.emptyState({
      icon: isMissing(e) || isDenied(e) ? 'key' : 'alert',
      title: isMissing(e) ? 'هالشاشة بدها تحديث القاعدة update29'
        : isDenied(e) ? 'لا تملك صلاحية لهذا القسم' : 'تعذّر جلب ' + what,
      sub: isMissing(e)
        ? 'لازم ينلصق database/update29_bac_store.sql بمحرر SQL (بعد المراجعة وموافقة الإدارة)، وبعدها افتح الصفحة من جديد.'
        : isDenied(e) ? 'الخادم رفض الطلب لهالدور.' : MEC.humanError(e),
    });
  }
  // رسائل أكواد الدوال (العقد 3.6)
  const CODE_MSG = {
    reason_required: 'السبب إلزامي — اكتب سبب واضح بيوصل للطالب.',
    already_decided: 'هالطلب انبتّ فيه من قبل (من موظف تاني؟). حدّثنا القائمة.',
    not_found: 'العنصر مو موجود (يمكن انحذف أو انلغى).',
    forbidden: 'هالعملية للأدمن بس.',
    already_revoked: 'هالاشتراك ملغى من قبل.',
  };
  const resMsg = (d, fb) => (d && (CODE_MSG[d.code] || d.message)) || fb;

  const money = (n, cur) => fmt.num(Number(n || 0)) + ' ' + (cur || 'ل.س');
  // جمع «يوم» بالعربي: 1 يوم واحد، 2 يومان، 3–10 أيام، 11–99 يوماً، 100/200… يوم
  const durLabel = (d) => {
    if (d == null) return 'مدى الحياة';
    const n = Math.round(Number(d)), r = n % 100;
    if (n === 1) return 'يوم واحد';
    if (n === 2) return 'يومان';
    return fmt.num(n) + (r >= 3 && r <= 10 ? ' أيام' : (r >= 11 ? ' يوماً' : ' يوم'));
  };
  // عنوان الطلب: اسم الزر + المدة بلا تكرار («مدى الحياة (مدى الحياة)» ← «مدى الحياة»)
  const planWithDur = (label, days) => {
    const l = String(label || '').trim(), d = durLabel(days);
    return !l ? d : (l === d || l.includes(d) ? l : l + ' (' + d + ')');
  };
  // رسائل هالموديول ما بتاخد نقرات (ما بتغطّي زر تحتها) — بلا تغيير سلوك التوست العام
  const toastNC = (msg, type, ms) => {
    ui.toast(msg, type, ms);
    const h = document.getElementById('toasts'), el = h && h.lastElementChild;
    if (!el) return;
    el.style.pointerEvents = 'none'; el.dataset.bacNc = '1';
    h.style.pointerEvents = 'none';
    Array.from(h.children).forEach((c) => { if (!c.dataset.bacNc) c.style.pointerEvents = 'auto'; });
    setTimeout(() => { if (!h.querySelector('[data-bac-nc]')) h.style.pointerEvents = ''; }, (ms || 3200) + 450);
  };
  const lines = (v) => String(v || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const arr = (v) => Array.isArray(v) ? v : [];
  const ltr = (s) => `<span dir="ltr" style="direction:ltr;unicode-bidi:isolate;display:inline-block">${esc(s)}</span>`;

  // ───────── شارة الطلبات المعلّقة (admin_bac_pending_count) ─────────
  let badgeAt = 0, badgeOff = false;
  MEC.bacStoreBadge = async function (force) {
    if (badgeOff || !MEC.auth || !MEC.auth.can || !MEC.auth.can.canSupportOps) return;
    if (!force && Date.now() - badgeAt < 60000) return;
    badgeAt = Date.now();
    try {
      const { data, error } = await api().rpc('admin_bac_pending_count', {});
      if (error) { if (isMissing(error)) badgeOff = true; return; }   // قبل update29: ساكت وما منعيد
      MEC.setBadge('bac_store', Number(data || 0));
    } catch (e) { /* صامت */ }
  };
  if (MEC.renderSidebar) {
    const orig = MEC.renderSidebar;
    MEC.renderSidebar = function () {
      const r = orig.apply(this, arguments);
      badgeAt = 0; setTimeout(() => MEC.bacStoreBadge(), 0);
      return r;
    };
  }

  // ═════════ 1) المنتجات والخطط ═════════
  async function renderProducts(body) {
    ui.loading(body);
    const [pr, pl] = await Promise.all([api().products(), api().plans()]);
    const e = pr.error || pl.error;
    body.innerHTML = '';
    if (e) { body.appendChild(failState(e, 'المنتجات')); return; }
    const products = (pr.data || []).slice().sort((a, b) =>
      ((b.kind === 'bundle') - (a.kind === 'bundle')) || (a.order_index - b.order_index));
    const plans = pl.data || [];
    const reload = () => renderProducts(body);

    const note = document.createElement('div');
    note.className = 'badge amber';
    note.style.cssText = 'display:block;margin-bottom:14px;padding:10px 14px;font-size:13px;line-height:1.8';
    note.textContent = 'تعديل السعر أو المدة ما بيأثر على الاشتراكات والطلبات القديمة (كل طلب محفوظ بلقطته وقت الإرسال). وما في حذف: الإيقاف بيخفي الزر عن الطلاب بس.';
    body.appendChild(note);
    const rule = document.createElement('div');
    rule.className = 'muted';
    rule.style.cssText = 'font-size:12.5px;font-weight:700;line-height:1.9;margin:-4px 2px 14px';
    rule.textContent = 'متى بيطلع للطالب؟ الباقة بتطلع بس إذا كانت «معروض للبيع» على كرتها، و«إظهار الباقة الكاملة» شغّال بتبويب الإعدادات، وفيها مدة شغّالة. ونفس الشي للمواد المنفردة: «معروض للبيع» على كرت المادة + «إظهار شراء المواد المنفردة» بالإعدادات.';
    body.appendChild(rule);

    if (!products.length) {
      body.appendChild(ui.emptyState({ icon: 'inbox', title: 'ما في منتجات', sub: 'البذرة (الباقة + المواد) بتنزل مع update29.' }));
      return;
    }
    products.forEach((p) => body.appendChild(productCard(p, plans.filter((x) => x.product_id === p.id), reload)));
  }

  function productCard(p, plans, reload) {
    const el = document.createElement('div');
    el.className = 'card pad';
    el.dataset.product = p.id;
    el.style.marginBottom = '14px';
    const isBundle = p.kind === 'bundle';
    const feats = arr(p.features);
    const sorted = plans.slice().sort((a, b) => (a.order_index - b.order_index) || String(a.created_at).localeCompare(String(b.created_at)));
    el.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap">
        <div style="width:42px;height:42px;border-radius:12px;background:var(--brand-soft);color:var(--brand-deep);display:grid;place-items:center;flex:none">${icon(isBundle ? 'layers' : 'book')}</div>
        <div style="flex:1;min-width:220px">
          <div style="font-weight:900;font-size:15px">${esc(p.title || '—')}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
            ${ui.badge(isBundle ? 'الباقة الكاملة' : 'مادة منفردة', isBundle ? 'violet' : 'blue')}
            ${p.is_active ? ui.badge('معروض للبيع', 'green') : ui.badge('مو معروض للبيع', 'gray')}
            ${isBundle ? '' : (p.in_bundle ? ui.badge('داخل الباقة', 'brand') : ui.badge('برا الباقة', 'gray'))}
            ${sorted.some((x) => x.is_active) ? '' : ui.badge('ما في مدة شغّالة ← ما بيطلع للطلاب', 'amber')}
          </div>
          <div class="muted" style="font-size:12.5px;font-weight:700;margin-top:8px;line-height:1.9">
            ${feats.length ? 'الميزات: ' + feats.map(esc).join(' · ') : 'الميزات: النص العام من الإعدادات'}
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-sm ${p.is_active ? 'btn-ghost' : 'btn-primary'}" data-toggle>${icon(p.is_active ? 'x' : 'checkCircle')}${p.is_active ? 'إيقاف البيع' : 'اعرض للبيع'}</button>
          <button class="btn btn-sm btn-ghost" data-edit>${icon('edit')}تعديل</button>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;margin:16px 0 8px">
        <div style="font-weight:900;font-size:13.5px">أزرار المدد</div>
        <div class="spacer" style="flex:1"></div>
        <button class="btn btn-sm btn-primary" data-addplan>${icon('plus')}إضافة مدة</button>
      </div>
      <div data-plans></div>`;

    const host = el.querySelector('[data-plans]');
    if (!sorted.length) {
      host.innerHTML = '<div class="muted" style="font-weight:700;font-size:13px;padding:8px 2px">ما في أزرار مدد لهالمنتج بعد.</div>';
    } else {
      host.appendChild(ui.table({
        columns: [
          { key: 'label', label: 'الزر', render: (r) => `<b>${esc(r.label)}</b>` },
          { key: 'duration_days', label: 'المدة', render: (r) => esc(durLabel(r.duration_days)) },
          { key: 'price', label: 'السعر', render: (r) => `<b style="color:var(--brand)">${esc(money(r.price, r.currency))}</b>` },
          { key: 'is_active', label: 'الحالة', render: (r) => r.is_active ? ui.badge('شغّال', 'green') : ui.badge('موقّف', 'gray') },
        ],
        rows: sorted,
        actions: [
          { icon: 'arrowR', title: 'لفوق (قبل)', on: (r) => move(sorted, r, -1, reload) },
          { icon: 'arrowL', title: 'لتحت (بعد)', on: (r) => move(sorted, r, +1, reload) },
          { icon: 'edit', title: 'تعديل', on: (r) => planForm(p, r, sorted, reload) },
          { icon: 'refresh', title: 'إيقاف / تشغيل', on: (r) => togglePlan(r, reload) },
        ],
      }));
      // أزرار مفهومة: ↑ ↓ للترتيب، وكلمة جنب الأيقونة (ترتيب الأزرار ما تغيّر)
      host.querySelectorAll('.row-actions').forEach((ra) => {
        const b = ra.querySelectorAll('.act-btn'), row = sorted[Number(b[0] && b[0].dataset.row)];
        if (b.length < 4 || !row) return;
        const word = (btn, txt) => { btn.style.cssText += ';width:auto;padding:0 9px;gap:4px;font-weight:800;font-size:12px;white-space:nowrap'; btn.insertAdjacentHTML('beforeend', '<span>' + esc(txt) + '</span>'); };
        b[0].innerHTML = '<span style="font-size:15px;font-weight:900">↑</span>'; b[1].innerHTML = '<span style="font-size:15px;font-weight:900">↓</span>';
        word(b[2], 'تعديل'); word(b[3], row.is_active ? 'إيقاف' : 'تشغيل');
        b[3].title = row.is_active ? 'إيقاف الزر' : 'تشغيل الزر';
      });
    }

    el.querySelector('[data-toggle]').onclick = async (ev) => {
      const b = ev.currentTarget;
      if (p.is_active) {
        const okk = await ui.confirm({ title: 'إيقاف البيع', message: '«' + p.title + '» رح يختفي من الموقع للطلاب الجداد. الاشتراكات الحالية بتضل شغّالة لآخر مدّتها.', okLabel: 'وقّف البيع', danger: true });
        if (!okk) return;
      }
      b.disabled = true;
      await saveProduct(p, { is_active: !p.is_active }, reload);
      b.disabled = false;
    };
    el.querySelector('[data-edit]').onclick = () => productForm(p, reload);
    el.querySelector('[data-addplan]').onclick = () => planForm(p, null, sorted, reload);
    return el;
  }

  async function saveProduct(p, patch, reload) {
    const { data, error } = await api().saveProduct(p.id, patch);
    if (error) { toastNC(MEC.humanError(error), 'error'); return false; }
    if (!data) { toastNC('ما انحفظ شي — هالتعديل للأدمن بس (الخادم رفض).', 'error'); return false; }
    toastNC('انحفظ ✅', 'success');
    MEC.log('update', 'bac_product', p.id, patch);
    reload();
    return true;
  }

  function productForm(p, reload) {
    const isBundle = p.kind === 'bundle';
    const fields = [
      { name: 'title', label: 'العنوان (بيطلع للطالب)', required: true, full: true },
      { name: 'features', label: 'الميزات — سطر لكل ميزة', type: 'textarea', full: true,
        hint: 'فاضي = بينعرض نص الميزات العام من تبويب الإعدادات.' },
      { name: 'is_active', type: 'checkbox', checkboxLabel: 'معروض للبيع' },
    ];
    if (!isBundle) fields.push({ name: 'in_bundle', type: 'checkbox', checkboxLabel: 'داخل الباقة الكاملة (اللي عندو باقة سارية بيفتحلو)' });
    ui.openForm({
      title: 'تعديل «' + (p.title || '') + '»',
      fields,
      values: { title: p.title, features: arr(p.features).join('\n'), is_active: !!p.is_active, in_bundle: !!p.in_bundle },
      submitLabel: 'حفظ',
      onSubmit: async (v, close) => {
        const patch = { title: String(v.title || '').trim(), features: lines(v.features), is_active: !!v.is_active };
        if (!isBundle) patch.in_bundle = !!v.in_bundle;
        if (!patch.title) { toastNC('العنوان ما بيصير فاضي', 'error'); throw new Error('title'); }
        const okk = await saveProduct(p, patch, reload);
        if (!okk) throw new Error('fail');
        close();
      },
    });
  }

  // نافذة «إضافة مدة» / «تعديل مدة»
  function planForm(p, r, siblings, reload) {
    const isNew = !r;
    const lifetime = r ? r.duration_days == null : false;
    const { form, close } = ui.openForm({
      title: (isNew ? 'إضافة مدة جديدة — ' : 'تعديل مدة — ') + (p.title || ''),
      fields: [
        { name: 'label', label: 'اسم الزر (أسبوع، شهر، مدى الحياة، أو أي اسم)', required: true, full: true, placeholder: 'مثلاً: شهر' },
        { name: 'lifetime', type: 'checkbox', checkboxLabel: 'مدى الحياة (بلا انتهاء)' },
        { name: 'duration_days', label: 'عدد الأيام (1 – 3650)', type: 'number', placeholder: 'مثلاً: 30' },
        { name: 'price', label: 'السعر', type: 'number', required: true, placeholder: 'مثلاً: 50000' },
        { name: 'currency', label: 'العملة', required: true },
        { name: 'is_active', type: 'checkbox', checkboxLabel: 'شغّال (ظاهر للطلاب)' },
      ],
      values: {
        label: r ? r.label : '', lifetime, duration_days: r && r.duration_days != null ? r.duration_days : '',
        price: r ? Number(r.price) : '', currency: r ? r.currency : 'ل.س', is_active: r ? !!r.is_active : true,
      },
      submitLabel: isNew ? 'إضافة' : 'حفظ',
      onSubmit: async (v, closeIt) => {
        const label = String(v.label || '').trim();
        const price = Number(v.price);
        const days = v.lifetime ? null : (v.duration_days == null ? NaN : Math.round(Number(v.duration_days)));
        if (!label) { toastNC('اكتب اسم الزر', 'error'); throw new Error('label'); }
        if (!(price > 0)) { toastNC('السعر لازم يكون أكبر من صفر', 'error'); throw new Error('price'); }
        if (!v.lifetime && !(days >= 1 && days <= 3650)) { toastNC('عدد الأيام بين 1 و3650، أو اختار «مدى الحياة»', 'error'); throw new Error('days'); }
        const row = { label, duration_days: days, price, currency: String(v.currency || 'ل.س').trim() || 'ل.س', is_active: !!v.is_active };
        let res;
        if (isNew) {
          const maxIdx = siblings.reduce((m, x) => Math.max(m, Number(x.order_index) || 0), -1);
          res = await api().addPlan(Object.assign({ product_id: p.id, order_index: maxIdx + 1 }, row));
        } else {
          res = await api().savePlan(r.id, row);
        }
        if (res.error) { toastNC(MEC.humanError(res.error), 'error'); throw res.error; }
        if (!res.data) { toastNC('ما انحفظ شي — هالتعديل للأدمن بس (الخادم رفض).', 'error'); throw new Error('rls'); }
        toastNC(isNew ? 'انضاف زر «' + label + '» ✅' : 'انحفظ ✅', 'success');
        MEC.log(isNew ? 'create' : 'update', 'bac_plan', res.data.id, row);
        closeIt();
        reload();
      },
    });
    // «مدى الحياة» بيقفل حقل الأيام
    const cb = form.elements.lifetime, dd = form.elements.duration_days;
    const sync = () => { dd.disabled = cb.checked; dd.style.opacity = cb.checked ? '.45' : '1'; if (cb.checked) dd.value = ''; };
    cb.addEventListener('change', sync); sync();
    const hint = document.createElement('div');
    hint.className = 'muted full';
    hint.style.cssText = 'grid-column:1/-1;font-size:12px;font-weight:700';
    hint.textContent = 'تعديل السعر أو المدة ما بيأثر على الاشتراكات والطلبات القديمة.';
    form.appendChild(hint);
    return close;
  }

  async function togglePlan(r, reload) {
    if (r.is_active) {
      const okk = await ui.confirm({ title: 'إيقاف زر «' + r.label + '»', message: 'الزر رح يختفي عن الطلاب. الطلبات المعلّقة عليه والاشتراكات القديمة ما بتتأثر.', okLabel: 'وقّف', danger: true });
      if (!okk) return;
    }
    const { data, error } = await api().savePlan(r.id, { is_active: !r.is_active });
    if (error) { toastNC(MEC.humanError(error), 'error'); return; }
    if (!data) { toastNC('ما انحفظ شي — هالتعديل للأدمن بس (الخادم رفض).', 'error'); return; }
    toastNC(r.is_active ? 'توقّف الزر' : 'اشتغل الزر', 'success');
    MEC.log('update', 'bac_plan', r.id, { is_active: !r.is_active });
    reload();
  }

  async function move(sorted, r, dir, reload) {
    const i = sorted.findIndex((x) => x.id === r.id), j = i + dir;
    if (i < 0 || j < 0 || j >= sorted.length) return;
    const list = sorted.slice();
    [list[i], list[j]] = [list[j], list[i]];
    // ترقيم نظيف 0..n بعد التبديل (بيصلّح الأرقام المكررة كمان)
    const changes = list.map((x, k) => ({ x, k })).filter(({ x, k }) => Number(x.order_index) !== k);
    for (const { x, k } of changes) {
      const { data, error } = await api().savePlan(x.id, { order_index: k });
      if (error || !data) { toastNC(error ? MEC.humanError(error) : 'ما انحفظ الترتيب (صلاحية؟)', 'error'); reload(); return; }
    }
    reload();
  }

  // ═════════ 2) الإعدادات ═════════
  async function renderSettings(body) {
    ui.loading(body);
    const { data: s, error } = await api().settings();
    body.innerHTML = '';
    if (error) { body.appendChild(failState(error, 'الإعدادات')); return; }
    if (!s) { body.appendChild(ui.emptyState({ icon: 'alert', title: 'صف الإعدادات مو موجود', sub: 'البذرة بتنزل مع update29.' })); return; }

    const card = document.createElement('div');
    card.className = 'card pad';
    card.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <div style="font-weight:900;font-size:15px">إعدادات متجر المكتبة (الموقع بس)</div>
        ${s.web_enabled ? ui.badge('المتجر شغّال بالموقع', 'green') : ui.badge('المتجر مطفي بالموقع', 'gray')}
        <div style="flex:1"></div>
        <span class="muted" style="font-size:12px;font-weight:700">آخر تعديل: ${esc(fmt.dateTime(s.updated_at))}</span>
      </div>`;
    const fields = [
      { name: 'web_enabled', type: 'checkbox', checkboxLabel: 'تشغيل المتجر بالموقع (المفتاح العام — إطفاؤه أسرع رجعة)' },
      { name: 'bundle_enabled', type: 'checkbox', checkboxLabel: 'إظهار الباقة الكاملة (ولازم كمان تكون «معروض للبيع» على كرتها بتبويب المنتجات)' },
      { name: 'single_enabled', type: 'checkbox', checkboxLabel: 'إظهار شراء المواد المنفردة (والمادة لازم تكون «معروض للبيع» على كرتها)' },
      { name: 'free_preview', type: 'checkbox', checkboxLabel: 'المعاينة المجانية (الوحدة 1، ورقة 2026، أسئلة الوحدة 1)' },
      { name: 'sham_cash_number', label: 'رقم حساب شام كاش', hint: 'إذا تركتيه فاضي، بيطلع للطالب رقم شام كاش العام للمنصة.' },
      { name: 'sham_cash_name', label: 'اسم صاحب الحساب' },
      { name: 'pay_instructions', label: 'معلومات التحويل (بتنعرض للطالب وبتنتسخ)', type: 'textarea', full: true },
      { name: 'bundle_cta', label: 'نص زر الباقة بالمكتبة', full: true },
      { name: 'bundle_features', label: 'ميزات الباقة — سطر لكل ميزة', type: 'textarea', full: true },
      { name: 'single_features', label: 'ميزات المادة المنفردة — سطر لكل ميزة', type: 'textarea', full: true, hint: 'اكتبي {subject} وين ما بدك يطلع اسم المادة (مثلاً: «كل ميزات مادة {subject}» بتطلع للطالب «كل ميزات مادة الفيزياء»).' },
      { name: 'locked_note', label: 'نص التنبيه مكان المحتوى المقفول', full: true },
    ];
    const vals = Object.assign({}, s, { bundle_features: arr(s.bundle_features).join('\n'), single_features: arr(s.single_features).join('\n') });
    const form = ui.buildForm(fields, vals);
    card.appendChild(form);
    const foot = document.createElement('div');
    foot.style.cssText = 'display:flex;gap:10px;margin-top:14px';
    foot.innerHTML = `<button class="btn btn-primary" data-save>${icon('save')}حفظ الإعدادات</button>`;
    card.appendChild(foot);
    body.appendChild(card);

    const btn = foot.querySelector('[data-save]');
    btn.onclick = async () => {
      let v; try { v = form.getValues(); } catch (e) { return; }
      const patch = {
        web_enabled: !!v.web_enabled, bundle_enabled: !!v.bundle_enabled, single_enabled: !!v.single_enabled,
        free_preview: !!v.free_preview,
        sham_cash_number: String(v.sham_cash_number || '').trim(), sham_cash_name: String(v.sham_cash_name || '').trim(),
        pay_instructions: String(v.pay_instructions || '').trim(),
        bundle_cta: String(v.bundle_cta || '').trim() || 'اشترك في باقة البكالوريا الكاملة لكل المواد',
        bundle_features: lines(v.bundle_features), single_features: lines(v.single_features),
        locked_note: String(v.locked_note || '').trim() || 'هذه الميزة متاحة للمشتركين',
        updated_at: new Date().toISOString(), updated_by: (MEC.auth.user && MEC.auth.user.id) || null,
      };
      if (patch.web_enabled !== !!s.web_enabled) {
        const okk = await ui.confirm({
          title: patch.web_enabled ? 'تشغيل المتجر بالموقع' : 'إطفاء المتجر بالموقع',
          message: patch.web_enabled
            ? 'المتجر رح يبين لكل زوار الموقع فوراً (الأسعار وأزرار الدفع). متأكد إنو الأسعار والنصوص جاهزة؟'
            : 'أزرار الشراء رح تختفي من الموقع فوراً. الاشتراكات الحالية بتضل شغّالة.',
          okLabel: patch.web_enabled ? 'شغّل' : 'اطفِ', danger: !patch.web_enabled,
        });
        if (!okk) return;
      }
      btn.disabled = true;
      const { data, error: e2 } = await api().saveSettings(patch);
      btn.disabled = false;
      if (e2) { toastNC(MEC.humanError(e2), 'error'); return; }
      if (!data) { toastNC('ما انحفظ شي — الإعدادات للأدمن بس (الخادم رفض).', 'error'); return; }
      toastNC('انحفظت الإعدادات ✅', 'success');
      MEC.log('update', 'bac_store_settings', 1, { web_enabled: patch.web_enabled, bundle_enabled: patch.bundle_enabled, single_enabled: patch.single_enabled });
      renderSettings(body);
    };
  }

  // ═════════ 3) طلبات الدفع ═════════
  const OST = { pending: ['قيد المراجعة', 'amber'], approved: ['مقبول', 'green'], rejected: ['مرفوض', 'red'] };
  const OTABS = [['pending', 'قيد المراجعة'], ['approved', 'مقبول'], ['rejected', 'مرفوض'], ['all', 'الكل']];
  let oFilter = 'pending', oSearch = '';
  let oFocus = null;        // طلب جاي من التنبيه: منعلّمه ومننزل عليه
  let oReload = null;       // تحديث قائمة الطلبات المفتوحة هلق (التنبيه بيناديها)

  // ملخص وصول الطالب الحالي — الشكل مو محدّد بالعقد بالحرف، فمنقبل مصفوفة أو كائن أو نص
  function accessHTML(a) {
    if (a == null || (Array.isArray(a) && !a.length) || (typeof a === 'object' && !Array.isArray(a) && !Object.keys(a).length))
      return '<span class="muted">ما عندو وصول ساري هلق</span>';
    if (typeof a === 'string') return esc(a);
    const one = (x, k) => {
      if (!x || typeof x !== 'object') return esc(String(k || '') + ' ' + String(x));
      if (x.active === false) return '';
      const t = x.title || x.book_key || k || (x.scope === 'bundle' ? 'الباقة' : 'مادة');
      const end = x.lifetime || x.expires_at == null ? 'مدى الحياة' : 'لـ ' + fmt.date(x.expires_at);
      return '<b>' + esc(t) + '</b>' + (x.plan_label && x.plan_label !== end ? ' (' + esc(x.plan_label) + ')' : '') + ' · ' + esc(end) + (x.via ? ' · ' + esc(x.via) : '');
    };
    const parts = Array.isArray(a) ? a.map((x) => one(x)) : Object.keys(a).map((k) => one(a[k], k));
    const out = parts.filter(Boolean);
    return out.length ? out.join(' — ') : '<span class="muted">ما عندو وصول ساري هلق</span>';
  }

  async function showReceipt(path, btn) {
    if (!path) return;
    btn.disabled = true;
    try {
      const { data: url, error } = await api().signedUrl(path);
      if (error || !url) throw error || new Error('ما قدرنا نجيب الإيصال');
      const isPdf = /\.pdf($|\?)/i.test(path);
      ui.modal({
        title: 'صورة الإيصال', size: 'lg',
        body: isPdf
          ? `<a class="btn btn-primary" href="${esc(url)}" target="_blank" rel="noopener">${icon('eye')}فتح ملف PDF</a>`
          : `<div style="text-align:center"><img src="${esc(url)}" alt="الإيصال" style="max-width:100%;max-height:70vh;border-radius:12px;border:1px solid var(--border)"></div>
             <div style="margin-top:10px"><a class="btn btn-sm btn-ghost" href="${esc(url)}" target="_blank" rel="noopener">${icon('link')}فتح بتبويب</a></div>`,
      });
    } catch (e) {
      toastNC(MEC.humanError(e), 'error');
    } finally { btn.disabled = false; }
  }

  function orderCard(r, reload) {
    const st = OST[r.status] || [r.status, 'gray'];
    const el = document.createElement('div');
    el.className = 'card pad';
    el.dataset.id = r.id;
    el.style.marginBottom = '12px';
    const warns = [];
    if (r.dup_receipt) warns.push(ui.badge('نفس صورة الإيصال مرفوعة بطلب تاني — تأكّد قبل القبول', 'red'));
    el.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap">
        <div style="width:42px;height:42px;border-radius:12px;background:var(--brand-soft);color:var(--brand-deep);display:grid;place-items:center;flex:none">${icon(r.snap_kind === 'bundle' ? 'layers' : 'book')}</div>
        <div style="flex:1;min-width:220px">
          <div style="font-weight:900;font-size:14.5px">${esc(r.snap_title || '—')}
            <span class="muted" style="font-weight:800"> · ${esc(planWithDur(r.snap_plan_label, r.snap_duration_days))}</span>
            <span style="color:var(--brand);font-weight:900"> · ${esc(money(r.snap_price, r.snap_currency))}</span>
          </div>
          <div class="muted" style="font-weight:700;font-size:12.5px;margin-top:3px;line-height:1.9">
            الطالب: ${esc(r.buyer_name || '—')} ${r.buyer_email ? '(' + ltr(r.buyer_email) + ')' : ''}
            · وصل ${esc(fmt.ago(r.created_at))} (${esc(fmt.dateTime(r.created_at))})
            ${r.sham_ref ? ' · رقم الإشعار: <b>' + ltr(r.sham_ref) + '</b>' : ''}<br>
            السعر والمدة من لقطة الطلب وقت الإرسال${r.snap_kind === 'bundle' ? ' · الباقة: ' + esc(arr(r.snap_book_ids).length) + ' مواد وقت الطلب' : ''}<br>
            وصولو هلق: ${accessHTML(r.active_access)}
            ${r.decided_at ? '<br>انبتّ فيه: ' + esc(fmt.dateTime(r.decided_at)) : ''}
          </div>
        </div>
        <div>${ui.badge(st[0], st[1])}</div>
      </div>
      ${warns.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">${warns.join('')}</div>` : ''}
      ${r.status === 'rejected' && r.reject_reason ? `<div class="badge red" style="margin-top:10px">سبب الرفض: ${esc(r.reject_reason)}</div>` : ''}
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
        ${r.receipt_path ? `<button class="btn btn-sm btn-ghost" data-receipt>${icon('image')}شوف الإيصال</button>` : ''}
        ${r.status === 'pending' ? `
          <button class="btn btn-sm btn-primary" data-approve>${icon('checkCircle')}قبول الدفع</button>
          <button class="btn btn-sm btn-danger" data-reject>${icon('x')}رفض</button>` : ''}
      </div>`;

    const rb = el.querySelector('[data-receipt]');
    if (rb) rb.onclick = () => showReceipt(r.receipt_path, rb);

    const ab = el.querySelector('[data-approve]');
    if (ab) ab.onclick = async () => {
      const okk = await ui.confirm({
        title: 'قبول الدفع',
        message: 'تأكدت إنو تحويل «' + (r.buyer_name || 'الطالب') + '» بقيمة ' + money(r.snap_price, r.snap_currency) +
          ' وصل فعلاً لحساب شام كاش؟ القبول بيفعّل «' + (r.snap_title || '') + '» لمدة ' + durLabel(r.snap_duration_days) +
          ' فوراً (وإذا عندو اشتراك ساري لنفس المنتج بتتمدّد من آخر انتهاء) وبيبعتلو إشعار.',
        okLabel: 'وصل — اقبل وفعّل',
      });
      if (!okk) return;
      ab.disabled = true;
      try {
        const { data, error } = await api().rpc('admin_bac_decide', { p_order_id: r.id, p_approve: true, p_reason: '' });
        if (error) throw error;
        if (data && data.success === false) { toastNC(resMsg(data, 'ما زبط'), 'error'); reload(); return; }
        if (data && data.already) {
          toastNC('مقبول من قبل — ما انعمل تفعيل تاني.', 'info', 5000);
        } else {
          const end = data && data.expires_at ? 'لـ ' + fmt.date(data.expires_at) : 'مدى الحياة';
          toastNC('انقبل الدفع وتفعّل الاشتراك (' + end + ') ✅', 'success', 4500);
          MEC.log('approve', 'bac_order', r.id, { title: r.snap_title, price: r.snap_price });
        }
        reload();
      } catch (e) {
        toastNC(MEC.humanError(e), 'error');
      } finally { ab.disabled = false; }
    };

    const xb = el.querySelector('[data-reject]');
    if (xb) xb.onclick = () => {
      ui.openForm({
        title: 'رفض طلب الدفع',
        submitLabel: 'رفض',
        fields: [{ name: 'reason', label: 'سبب الرفض (إلزامي — بيوصل للطالب بالإشعار وبصفحة طلبه)', type: 'textarea', full: true, required: true,
          placeholder: 'مثلاً: ما لقينا التحويل / المبلغ ناقص / الإيصال مو واضح…' }],
        onSubmit: async (v, close) => {
          const { data, error } = await api().rpc('admin_bac_decide',
            { p_order_id: r.id, p_approve: false, p_reason: String(v.reason || '').trim() });
          if (error) { toastNC(MEC.humanError(error), 'error'); throw error; }
          if (data && data.success === false) {
            toastNC(resMsg(data, 'ما زبط'), 'error');
            if (data.code === 'already_decided') { close(); reload(); return; }
            throw new Error(data.code || 'fail');
          }
          toastNC((data && data.message) || 'انرفض الطلب', 'success');
          MEC.log('reject', 'bac_order', r.id, { title: r.snap_title });
          close();
          reload();
        },
      });
    };
    return el;
  }

  async function renderOrders(body) {
    body.innerHTML = '';
    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.innerHTML = OTABS.map(([k, l]) => `<button class="tab ${k === oFilter ? 'active' : ''}" data-k="${k}">${esc(l)}</button>`).join('');
    body.appendChild(tabs);
    const bar = ui.toolbar({ search: 'بحث: اسم الطالب، البريد، رقم الإشعار، المنتج…', onSearch: (s) => { oSearch = s; reload(); } });
    const inp = bar.querySelector('input'); if (inp) inp.value = oSearch;
    body.appendChild(bar);
    const list = document.createElement('div');
    body.appendChild(list);

    async function reload(opts) {
      const quiet = !!(opts && opts.quiet === true);
      if (!quiet) ui.loading(list);
      const { data, error } = await api().rpc('admin_bac_orders', { p_status: oFilter, p_search: oSearch, p_limit: 200 });
      if (quiet && error) return;   // تحديث هادي وفشل: منخلّي القائمة متل ما هي
      list.innerHTML = '';
      if (error) { list.appendChild(failState(error, 'الطلبات')); return; }
      const rows = Array.isArray(data) ? data : [];
      MEC.bacStoreBadge(true);
      if (MEC.moneyWatch) MEC.moneyWatch.poll();   // رقم القائمة والتنبيه بيضلّوا مطابقين بعد أي قرار
      const focus = oFocus; oFocus = null;
      if (!rows.length) {
        list.appendChild(ui.emptyState({ icon: 'inbox',
          title: oSearch ? 'ما في نتائج' : oFilter === 'pending' ? 'ما في طلبات دفع قيد المراجعة' : 'ما في طلبات',
          sub: oFilter === 'pending' && !oSearch ? 'أول ما يرفع طالب إيصال شام كاش من الموقع بيطلع طلبه هون.' : '' }));
        return;
      }
      const head = document.createElement('div');
      head.className = 'muted';
      head.style.cssText = 'font-weight:800;margin-bottom:12px';
      head.textContent = rows.length + (rows.length === 1 ? ' طلب' : ' طلبات');
      list.appendChild(head);
      rows.forEach((r) => list.appendChild(orderCard(r, reload)));
      if (focus) {
        const el = Array.from(list.children).find((x) => x.dataset && x.dataset.id === String(focus));
        if (el) {
          el.style.outline = '2px solid var(--brand)';
          el.scrollIntoView({ block: 'center' });
          setTimeout(() => { el.style.outline = ''; }, 6000);
        } else toastNC('هالطلب انبتّ فيه من قبل', 'info');
      }
    }
    oReload = (opts) => { if (list.isConnected) reload(opts); };
    tabs.querySelectorAll('.tab').forEach((b) => {
      b.onclick = () => {
        oFilter = b.dataset.k;
        tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
        reload();
      };
    });
    await reload();
  }

  // ═════════ 4) اشتراكات الطلاب ═════════
  const EST = { active: ['ساري', 'green'], scheduled: ['بيبلّش لاحقاً', 'blue'], expired: ['منتهي', 'gray'], revoked: ['ملغى', 'red'] };
  const ETABS = [['active', 'ساري'], ['expired', 'منتهي'], ['revoked', 'ملغى'], ['all', 'الكل']];
  let eFilter = 'active', eSearch = '';
  function entState(e) {
    if (e.state && EST[e.state]) return e.state;
    const t = Date.now();
    if (e.revoked_at) return 'revoked';
    if (e.starts_at && Date.parse(e.starts_at) > t) return 'scheduled';
    if (e.expires_at && Date.parse(e.expires_at) <= t) return 'expired';
    return 'active';
  }

  async function renderSubs(body) {
    body.innerHTML = '';
    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.innerHTML = ETABS.map(([k, l]) => `<button class="tab ${k === eFilter ? 'active' : ''}" data-k="${k}">${esc(l)}</button>`).join('');
    body.appendChild(tabs);
    const bar = ui.toolbar({ search: 'بحث: اسم الطالب، البريد، المنتج…', onSearch: (s) => { eSearch = s; reload(); } });
    const inp = bar.querySelector('input'); if (inp) inp.value = eSearch;
    body.appendChild(bar);
    const list = document.createElement('div');
    body.appendChild(list);
    const admin = can().isAdmin;

    async function reload() {
      ui.loading(list);
      const { data, error } = await api().rpc('admin_bac_entitlements', { p_search: eSearch, p_active_only: eFilter === 'active', p_limit: 300 });
      list.innerHTML = '';
      if (error) { list.appendChild(failState(error, 'الاشتراكات')); return; }
      let rows = (Array.isArray(data) ? data : []).map((r) => Object.assign({}, r, { _st: entState(r) }));
      if (eFilter === 'active') rows = rows.filter((r) => r._st === 'active' || r._st === 'scheduled');
      else if (eFilter !== 'all') rows = rows.filter((r) => r._st === eFilter);
      const actions = admin ? [{ icon: 'x', title: 'إلغاء الاشتراك (بسبب)', cls: 'danger', on: (r) => revoke(r, reload) }] : [];
      list.appendChild(ui.table({
        columns: [
          { key: 'buyer_name', label: 'الطالب', render: (r) => `<b>${esc(r.buyer_name || '—')}</b><div class="muted" style="font-size:12px">${r.buyer_email ? ltr(r.buyer_email) : ''}</div>` },
          { key: 'title', label: 'الاشتراك', render: (r) => esc(r.title || r.product_title || (r.scope === 'bundle' ? 'الباقة الكاملة' : 'مادة')) + (r.plan_label ? ' <span class="muted">· ' + esc(r.plan_label) + '</span>' : '') },
          { key: 'starts_at', label: 'البداية', render: (r) => esc(fmt.date(r.starts_at)) },
          { key: 'expires_at', label: 'الانتهاء', render: (r) => r.expires_at == null ? ui.badge('مدى الحياة', 'violet') : esc(fmt.date(r.expires_at)) },
          { key: '_st', label: 'الحالة', render: (r) => ui.badge(EST[r._st][0], EST[r._st][1]) + (r._st === 'revoked' && r.revoke_reason ? `<div class="muted" style="font-size:12px;margin-top:4px">${esc(r.revoke_reason)}</div>` : '') },
        ],
        rows,
        actions: actions.length ? actions : undefined,
        empty: { icon: 'inbox', title: eSearch ? 'ما في نتائج' : 'ما في اشتراكات بهالحالة' },
      }));
      // زر الإلغاء بس للساري أو اللي بيبلّش لاحقاً
      if (admin) list.querySelectorAll('[data-act]').forEach((b) => {
        const r = rows[+b.dataset.row];
        if (!r || (r._st !== 'active' && r._st !== 'scheduled')) b.remove();
      });
    }
    tabs.querySelectorAll('.tab').forEach((b) => {
      b.onclick = () => {
        eFilter = b.dataset.k;
        tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
        reload();
      };
    });
    await reload();
  }

  function revoke(r, reload) {
    ui.openForm({
      title: 'إلغاء اشتراك «' + (r.title || '') + '» — ' + (r.buyer_name || ''),
      submitLabel: 'إلغاء الاشتراك',
      fields: [{ name: 'reason', label: 'سبب الإلغاء (إلزامي: غلط بالتفعيل، إرجاع مبلغ…)', type: 'textarea', full: true, required: true }],
      onSubmit: async (v, close) => {
        const { data, error } = await api().rpc('admin_bac_revoke', { p_entitlement_id: r.id, p_reason: String(v.reason || '').trim() });
        if (error) { toastNC(MEC.humanError(error), 'error'); throw error; }
        if (data && data.success === false) { toastNC(resMsg(data, 'ما زبط'), 'error'); throw new Error(data.code || 'fail'); }
        toastNC((data && data.message) || 'انلغى الاشتراك', 'success');
        MEC.log('revoke', 'bac_entitlement', r.id, { reason: v.reason });
        close();
        reload();
      },
    });
  }

  // ═════════ التركيب ═════════
  const SECTIONS = [
    { key: 'products', label: 'المنتجات والخطط', admin: true, render: renderProducts },
    { key: 'settings', label: 'الإعدادات', admin: true, render: renderSettings },
    { key: 'orders', label: 'طلبات الدفع', render: renderOrders },
    { key: 'subs', label: 'اشتراكات الطلاب', render: renderSubs },
  ];
  let section = 'orders';
  let shown = null;          // مكان الصفحة المفتوحة هلق

  // جاي من تنبيه «طلب اشتراك جديد»: منفتح «طلبات الدفع» ← قيد المراجعة عالطلب نفسو
  function takeFocus() {
    if (MEC.bacStoreFocus === undefined) return false;
    oFocus = MEC.bacStoreFocus; MEC.bacStoreFocus = undefined;
    section = 'orders'; oFilter = 'pending'; oSearch = '';
    return true;
  }
  MEC.bacStoreReload = (opts) => {
    if (!shown || !shown.isConnected) return;
    if (opts && opts.quiet) { if (section === 'orders' && oReload) oReload(opts); return; }
    render(shown);
  };

  async function render(host) {
    shown = host;
    takeFocus();
    host.innerHTML = '';
    const visible = SECTIONS.filter((s) => !s.admin || can().isAdmin);
    if (!visible.some((s) => s.key === section)) section = visible[0].key;
    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.dataset.bacSections = '1';
    tabs.innerHTML = visible.map((s) => `<button class="tab ${s.key === section ? 'active' : ''}" data-k="${s.key}">${esc(s.label)}</button>`).join('');
    host.appendChild(tabs);
    const body = document.createElement('div');
    host.appendChild(body);
    const go = async () => {
      const s = visible.find((x) => x.key === section);
      try { await s.render(body); }
      catch (e) { console.error(e); body.innerHTML = ''; body.appendChild(failState(e, 'البيانات')); }
    };
    tabs.querySelectorAll('.tab').forEach((b) => {
      b.onclick = () => {
        section = b.dataset.k;
        tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
        go();
      };
    });
    await go();
  }

  MEC.register('bac_store', { title: 'اشتراكات مكتبة البكلوريا', crumb: 'الموقع بس · الأسعار والطلبات والاشتراكات', render });
})();
