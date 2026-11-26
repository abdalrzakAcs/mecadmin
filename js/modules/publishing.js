/* خطة النشر: مسوّدة ← موافقة ← نشر · صور · عدة مجموعات دفعة واحدة */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const ST = {
    draft: ['مسوّدة', 'gray'], pending: ['بانتظار الموافقة', 'amber'],
    approved: ['تمت الموافقة', 'blue'], rejected: ['مرفوض', 'red'], published: ['منشور', 'green'],
  };
  const PLATFORMS = ['instagram', 'facebook', 'telegram', 'whatsapp', 'tiktok', 'x'];
  let filter = 'all', HOST, groupsCache = [], groupsMap = {};

  async function render(host) {
    HOST = host; host.innerHTML = '';
    const tabs = document.createElement('div'); tabs.className = 'tabs';
    [['all', 'الكل'], ['pending', 'بانتظار الموافقة'], ['draft', 'المسوّدات'], ['approved', 'موافق عليها'], ['published', 'منشورة']].forEach(([k, l]) => {
      const t = document.createElement('div'); t.className = 'tab' + (filter === k ? ' active' : ''); t.textContent = l;
      t.onclick = () => { filter = k; render(host); }; tabs.appendChild(t);
    });
    const top = document.createElement('div'); top.style.cssText = 'display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px';
    const sp = document.createElement('div'); sp.className = 'spacer';
    const addBtn = document.createElement('button'); addBtn.className = 'btn btn-primary'; addBtn.innerHTML = icon('plus') + 'منشور جديد'; addBtn.onclick = () => form();
    top.appendChild(tabs); top.appendChild(sp); top.appendChild(addBtn);
    host.appendChild(top);
    const box = document.createElement('div'); host.appendChild(box); ui.loading(box);
    try {
      await MEC.loadStaffMap();
      groupsCache = await MEC.opts.groups(false);
      groupsMap = {}; groupsCache.forEach((g) => groupsMap[g.value] = g.label);
      let q = db.from('posts').select('*').order('created_at', { ascending: false });
      if (filter !== 'all') q = q.eq('status', filter);
      const { data, error } = await q; if (error) throw error;
      paint(box, data || []);
    } catch (e) { box.innerHTML = ''; box.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); }
  }

  function paint(box, rows) {
    box.innerHTML = '';
    if (!rows.length) { box.appendChild(ui.emptyState({ icon: 'megaphone', title: 'لا توجد منشورات هنا', sub: 'أنشئ أول منشور وأرسله للموافقة' })); return; }
    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px';
    rows.forEach((p) => grid.appendChild(card(p)));
    box.appendChild(grid);
  }

  function postGroups(p) {
    let ids = Array.isArray(p.group_ids) ? p.group_ids : [];
    if (!ids.length && p.group_id) ids = [p.group_id];
    return ids;
  }

  function card(p) {
    const el = document.createElement('div'); el.className = 'card pad'; el.style.animation = 'fade-up .3s ease both';
    const mine = p.author_id === MEC.auth.user.id;
    const canApprove = MEC.auth.can.canPublishApprove;
    // الدعم الفني يرى مسوّدات المالك/المدير (تكفلها RLS) ويعدّلها ويرسلها للموافقة — لا يوافق/يحذف
    const isSupport = MEC.auth.can.isSupport;
    const st = ST[p.status] || ['—', 'gray'];
    const groups = postGroups(p);
    const groupChips = groups.length ? `<div class="row" style="gap:5px;margin-top:8px;flex-wrap:wrap">${groups.slice(0, 6).map((id) => ui.badge(groupsMap[id] || ('#' + id), 'brand')).join('')}${groups.length > 6 ? `<span class="muted" style="font-size:12px">+${groups.length - 6}</span>` : ''}</div>` : '';
    el.innerHTML = `
      <div class="row" style="margin-bottom:8px">
        ${ui.badge(st[0], st[1])}
        <span class="spacer"></span>
        <span class="badge blue">${esc(p.platform || '')}</span>
      </div>
      <div style="font-weight:800;font-size:15px;margin-bottom:6px">${esc(p.title || '(بدون عنوان)')}</div>
      <div class="muted" style="font-weight:600;font-size:13px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere">${esc(p.body || '')}</div>
      ${(Array.isArray(p.media) && p.media.length) ? `<div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap">${p.media.slice(0, 4).map((u) => `<img src="${esc(u)}" style="width:54px;height:54px;border-radius:8px;object-fit:cover;border:1px solid var(--border)" onerror="this.style.display='none'">`).join('')}</div>` : ''}
      ${groupChips}
      ${p.status === 'approved' ? `<div style="margin-top:10px;background:#ECFDF5;color:#047857;padding:8px 10px;border-radius:10px;font-size:12.5px;font-weight:800;display:flex;align-items:center;gap:6px">${icon('megaphone')}<span>جاهز للنشر${groups.length ? ' في: ' + esc(groups.slice(0, 8).map((id) => groupsMap[id] || ('#' + id)).join('، ')) : ' (لم تُحدَّد مجموعات)'}</span></div>` : ''}
      <div class="row" style="margin-top:12px;font-size:12px">
        <span class="muted">${icon('user')}</span><span class="muted" style="font-weight:700">${esc(MEC.staffName(p.author_id))}</span>
        ${p.scheduled_at ? `<span class="spacer"></span><span class="muted">${icon('calendar')}</span><span class="muted" style="font-weight:700">${fmt.dateTime(p.scheduled_at)}</span>` : ''}
      </div>
      ${p.status === 'rejected' && p.rejection_reason ? `<div style="margin-top:10px;background:#FEF2F2;color:#b91c1c;padding:8px 10px;border-radius:10px;font-size:12.5px;font-weight:700">سبب الرفض: ${esc(p.rejection_reason)}</div>` : ''}
      <div class="row" style="margin-top:12px;gap:6px;flex-wrap:wrap"></div>`;
    const acts = el.querySelector('.row:last-child');
    const addBtn = (label, cls, fn, ic) => { const b = document.createElement('button'); b.className = 'btn btn-sm ' + cls; b.innerHTML = (ic ? icon(ic) : '') + label; b.onclick = fn; acts.appendChild(b); };

    if ((mine || canApprove || isSupport) && ['draft', 'rejected'].includes(p.status)) addBtn('تعديل', 'btn-ghost', () => form(p), 'edit');
    if ((mine || isSupport) && ['draft', 'rejected'].includes(p.status)) addBtn('إرسال للموافقة', 'btn-primary', () => setStatus(p, { status: 'pending' }, 'أُرسل للموافقة'), 'arrowL');
    if (canApprove && p.status === 'pending') {
      addBtn('موافقة', 'btn-primary', () => setStatus(p, { status: 'approved', approved_by: MEC.auth.user.id }, 'تمت الموافقة'), 'check');
      addBtn('رفض', 'btn-danger', () => reject(p), 'x');
    }
    if (canApprove && p.status === 'approved') addBtn('تعليم كمنشور', 'btn-primary', () => setStatus(p, { status: 'published', published_at: new Date().toISOString() }, 'تم النشر'), 'megaphone');
    if (mine || canApprove) addBtn('حذف', 'btn-ghost', () => del(p), 'trash');
    return el;
  }

  async function setStatus(p, patch, msg) {
    await MEC.try(db.from('posts').update(patch).eq('id', p.id), msg);
    MEC.log('update', 'post', p.id, patch);
    if (MEC.notif) {
      if (patch.status === 'pending') {
        const sender = MEC.staffName(MEC.auth.user.id);
        const lead = (MEC.auth.user.id === p.author_id)
          ? (sender + ' أرسل منشوراً للموافقة')
          : (sender + ' أرسل منشور ' + MEC.staffName(p.author_id) + ' للموافقة');
        MEC.notif.notifyRoles(['owner', 'admin', 'manager'], 'منشور جديد بانتظار الموافقة', lead + ': «' + (p.title || 'بدون عنوان') + '» (' + (p.platform || '') + ').', 'post');
      }
      else if (patch.status === 'approved') MEC.notif.notify(p.author_id, 'تمت الموافقة على منشورك', 'وافقت الإدارة على منشور «' + (p.title || 'بدون عنوان') + '» — جاهز للنشر في المجموعات المحدّدة.', 'post');
      else if (patch.status === 'published') MEC.notif.notify(p.author_id, 'تم نشر منشورك', 'نُشر منشور «' + (p.title || 'بدون عنوان') + '».', 'post');
    }
    render(HOST);
  }
  function reject(p) {
    ui.openForm({
      title: 'سبب الرفض', submitLabel: 'رفض المنشور',
      fields: [{ name: 'rejection_reason', label: 'اكتب سبب الرفض ليحسّنه الموظف', type: 'textarea', required: true, full: true }],
      onSubmit: async (v, close) => { await MEC.try(db.from('posts').update({ status: 'rejected', rejection_reason: v.rejection_reason }).eq('id', p.id), 'تم الرفض'); MEC.log('update', 'post', p.id, { rejected: true }); if (MEC.notif) MEC.notif.notify(p.author_id, 'رُفض منشورك', 'منشور «' + (p.title || 'بدون عنوان') + '» مرفوض. السبب: ' + v.rejection_reason, 'post'); close(); render(HOST); },
    });
  }
  async function del(p) {
    const ok = await ui.confirm({ danger: true, okLabel: 'حذف', title: 'حذف منشور', message: 'حذف هذا المنشور؟' });
    if (!ok) return;
    await MEC.try(db.from('posts').delete().eq('id', p.id), 'تم الحذف'); MEC.log('delete', 'post', p.id); render(HOST);
  }

  async function form(row) {
    const media = Array.isArray(row && row.media) ? row.media.slice() : [];
    let selected = postGroups(row || {}).map(String);
    const formEl = ui.buildForm([
      { name: 'title', label: 'العنوان', full: true },
      { name: 'platform', label: 'المنصة', type: 'select', options: PLATFORMS },
      { name: 'scheduled_at', label: 'موعد النشر', type: 'datetime-local' },
      { name: 'body', label: 'نص المنشور', type: 'textarea', required: true, full: true },
    ], row);

    // اختيار عدة مجموعات
    const gBox = document.createElement('div'); gBox.style.cssText = 'grid-column:1/-1;margin-bottom:14px';
    gBox.innerHTML = `<label style="font-weight:800;font-size:13px;display:block;margin-bottom:8px">المجموعات المستهدفة <span class="muted" style="font-weight:600">(اختر واحدة أو أكثر — أو اتركها فارغة)</span></label>`;
    const gWrap = document.createElement('div'); gWrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;max-height:160px;overflow:auto;padding:4px';
    if (!groupsCache.length) gWrap.innerHTML = '<span class="muted" style="font-size:13px;font-weight:700">لا توجد مجموعات بعد</span>';
    groupsCache.forEach((g) => {
      const id = String(g.value);
      const chip = document.createElement('label');
      const on = selected.includes(id);
      chip.style.cssText = 'display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:100px;border:1.5px solid var(--border);cursor:pointer;font-weight:700;font-size:13px;user-select:none';
      chip.innerHTML = `<input type="checkbox" ${on ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--brand)"> ${esc(g.label)}`;
      const setStyle = (c) => { chip.style.background = c ? 'var(--brand-soft)' : 'transparent'; chip.style.borderColor = c ? 'var(--brand)' : 'var(--border)'; chip.style.color = c ? 'var(--brand-deep)' : 'var(--text-2)'; };
      setStyle(on);
      chip.querySelector('input').onchange = (e) => { const c = e.target.checked; setStyle(c); if (c) { if (!selected.includes(id)) selected.push(id); } else { selected = selected.filter((x) => x !== id); } };
      gWrap.appendChild(chip);
    });
    gBox.appendChild(gWrap); formEl.appendChild(gBox);

    // الصور
    const imgBox = document.createElement('div'); imgBox.style.cssText = 'grid-column:1/-1';
    imgBox.innerHTML = `<label style="font-weight:800;font-size:13px;display:block;margin-bottom:8px">صور المنشور</label>
      <div class="row" id="imgs" style="gap:8px;flex-wrap:wrap;margin-bottom:8px"></div>
      <label class="btn btn-ghost btn-sm" style="cursor:pointer">${icon('image')}إضافة صورة<input type="file" accept="image/*" multiple class="hidden" id="imgIn"></label>`;
    formEl.appendChild(imgBox);
    const imgsEl = imgBox.querySelector('#imgs');
    function paintImgs() {
      imgsEl.innerHTML = media.map((u, i) => `<span style="position:relative;display:inline-block">
        <img src="${esc(u)}" style="width:64px;height:64px;border-radius:10px;object-fit:cover;border:1px solid var(--border)" onerror="this.style.opacity=.3">
        <button type="button" data-rm="${i}" class="act-btn del" style="position:absolute;top:-8px;inset-inline-start:-8px;width:24px;height:24px">${icon('x')}</button></span>`).join('');
      imgsEl.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { media.splice(+b.dataset.rm, 1); paintImgs(); });
    }
    paintImgs();
    imgBox.querySelector('#imgIn').onchange = async (e) => {
      for (const f of e.target.files) {
        try { const url = await uploadImage(f); media.push(url); paintImgs(); }
        catch (err) { ui.toast('تعذّر رفع الصورة: ' + MEC.humanError(err), 'error'); }
      }
    };

    const foot = document.createElement('div'); foot.style.cssText = 'display:flex;gap:10px;width:100%';
    foot.innerHTML = `<button class="btn btn-primary" data-save>${icon('save')}حفظ</button><button class="btn btn-ghost" data-cancel>إلغاء</button>`;
    const { close } = ui.modal({ title: row ? 'تعديل منشور' : 'منشور جديد', body: formEl, footer: foot, size: 'lg' });
    foot.querySelector('[data-cancel]').onclick = close;
    foot.querySelector('[data-save]').onclick = async () => {
      const v = formEl.getValues();
      if (!v.body) { ui.toast('اكتب نص المنشور', 'error'); return; }
      if (v.scheduled_at) v.scheduled_at = new Date(v.scheduled_at).toISOString();
      v.media = media;
      if (selected.length) v.group_ids = selected.map((x) => Number(x) || x);
      v.group_id = selected.length ? (Number(selected[0]) || selected[0]) : null;
      const btn = foot.querySelector('[data-save]'); btn.disabled = true; btn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px"></span> حفظ';
      try {
        if (row) { await MEC.try(db.from('posts').update(v).eq('id', row.id), 'تم الحفظ'); MEC.log('update', 'post', row.id); }
        else { v.author_id = MEC.auth.user.id; v.status = 'draft'; await MEC.try(db.from('posts').insert(v), 'حُفظت كمسوّدة'); MEC.log('create', 'post'); }
        close(); render(HOST);
      } catch (e) { btn.disabled = false; btn.innerHTML = `${icon('save')}حفظ`; }
    };
  }

  async function uploadImage(file) {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const path = 'posts/' + MEC.auth.user.id + '_' + Date.now() + '_' + Math.floor(Math.random() * 1e6) + '.' + ext;
    const { error } = await db.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type });
    if (error) throw error;
    const { data } = db.storage.from('avatars').getPublicUrl(path);
    return data.publicUrl;
  }

  MEC.register('publishing', { title: 'خطة النشر', render });
})();
