/* حسابات التطبيق — عدّة الدعم الفني: بحث بالبريد، تعيين كلمة سر جديدة، فكّ ربط الجهاز.
   ملاحظة: كلمات السر لا تُخزَّن ولا تُعرَض أبداً — الدعم «يعيّن» كلمة جديدة ويعطيها
   للطالب، وكل عملية تنوثّق بسجل النشاط (مين عملها ولمين ومتى). */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;

  const isMissingFn = (e) => /PGRST202|could not find the function/i.test(
    ((e && (e.message || '')) + ' ' + (e && e.code || '')));

  let lastUser = null;   // نتيجة آخر بحث

  async function rpc(fn, params) {
    const { data, error } = await db.rpc(fn, params);
    if (error) throw error;
    return data || {};
  }

  function render(host) {
    host.innerHTML = '';

    const intro = document.createElement('div');
    intro.className = 'card pad';
    intro.style.marginBottom = '16px';
    intro.innerHTML = `
      <div style="display:flex;gap:12px;align-items:flex-start">
        <div style="width:42px;height:42px;border-radius:12px;background:var(--brand-soft);
                    color:var(--brand-deep);display:grid;place-items:center;flex:none">${icon('key')}</div>
        <div style="font-weight:700;line-height:1.9;font-size:13.5px;color:var(--text-2)">
          ابحث عن حساب الطالب ببريده، وبعدها تقدر <b>تعيّن له كلمة سر جديدة</b> (تعطيه إياها
          بالواتساب مثلاً) أو <b>تفكّ ربط جهازه</b> إذا ظهرت له رسالة «ممنوع تسجيل الدخول من
          جهاز مختلف». كل عملية تنسجّل بسجل النشاط.
        </div>
      </div>`;
    host.appendChild(intro);

    // ── البحث ──
    const searchCard = document.createElement('div');
    searchCard.className = 'card pad';
    searchCard.innerHTML = `
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <input class="input" type="email" id="acc-email" placeholder="بريد الطالب…"
               style="flex:1;min-width:220px;direction:ltr;text-align:left">
        <button class="btn btn-primary" id="acc-search">${icon('search')}بحث</button>
      </div>
      <div id="acc-result" style="margin-top:16px"></div>`;
    host.appendChild(searchCard);

    const emailInp = searchCard.querySelector('#acc-email');
    const resultBox = searchCard.querySelector('#acc-result');
    const btn = searchCard.querySelector('#acc-search');

    async function search() {
      const email = emailInp.value.trim();
      if (!email) { ui.toast('اكتب البريد أولاً', 'error'); emailInp.focus(); return; }
      btn.disabled = true;
      resultBox.innerHTML = '<div style="display:grid;place-items:center;padding:24px"><div class="spinner"></div></div>';
      try {
        const r = await rpc('admin_find_app_user', { p_email: email });
        if (!r.success) {
          lastUser = null;
          resultBox.innerHTML = '';
          resultBox.appendChild(ui.emptyState({ icon: 'user', title: r.message || 'ما في حساب بهذا البريد.' }));
          return;
        }
        lastUser = r;
        renderUser(r);
      } catch (e) {
        lastUser = null;
        resultBox.innerHTML = '';
        resultBox.appendChild(ui.emptyState({
          icon: isMissingFn(e) ? 'key' : 'alert',
          title: isMissingFn(e) ? 'ناقص خطوة وحدة' : 'تعذّر البحث',
          sub: isMissingFn(e)
            ? 'شغّل ملف database/update6.sql في Supabase ← SQL Editor، ثم أعد المحاولة.'
            : MEC.humanError(e),
        }));
      } finally {
        btn.disabled = false;
      }
    }
    btn.onclick = search;
    emailInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });

    // جاي من صفحة «التسجيلات والحسابات» بضغطة على حساب: منعبّي بريده ومنبحث فوراً
    if (MEC.accountsPrefill) {
      emailInp.value = MEC.accountsPrefill;
      MEC.accountsPrefill = null;
      setTimeout(search, 0);
    }

    function renderUser(u) {
      const eduLabel = u.education_type === 'university' ? 'جامعي'
                     : u.education_type === 'school' ? 'مدرسي' : (u.education_type || '—');
      resultBox.innerHTML = `
        <div style="border:1px solid var(--border);border-radius:14px;padding:16px">
          <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
            <div style="width:40px;height:40px;border-radius:50%;background:var(--brand-soft);
                        color:var(--brand-deep);display:grid;place-items:center">${icon('user')}</div>
            <div style="flex:1;min-width:160px">
              <div style="font-weight:900;font-size:15.5px">${esc(u.full_name || '—')}</div>
              <div class="muted" style="font-weight:700;font-size:12.5px;direction:ltr;text-align:right">${esc(u.email)}</div>
            </div>
            ${ui.badge(eduLabel, 'blue')}
            ${u.email_confirmed ? ui.badge('البريد مؤكَّد', 'green') : ui.badge('البريد غير مؤكَّد', 'amber')}
            ${u.has_device ? ui.badge('مربوط بجهاز', 'gray') : ui.badge('بلا جهاز', 'gray')}
          </div>
          <div class="muted" style="font-weight:700;font-size:12.5px;margin-top:10px;line-height:1.9">
            ${u.college ? 'الكلية: ' + esc(u.college) + (u.year ? ' · السنة: ' + esc(u.year) : '') + '<br>' : ''}
            أنشئ الحساب: ${esc(fmt.dateTime(u.created_at))}
            ${u.last_sign_in ? ' · آخر دخول: ' + esc(fmt.ago(u.last_sign_in)) : ' · ما سجّل دخول بعد'}
          </div>
          <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
            <button class="btn btn-sm btn-primary" data-pass>${icon('key')}تعيين كلمة سر جديدة</button>
            <button class="btn btn-sm btn-ghost" data-dev ${u.has_device ? '' : 'disabled'}>${icon('refresh')}فكّ ربط الجهاز</button>
          </div>
        </div>`;
      resultBox.querySelector('[data-pass]').onclick = () => setPassword(u);
      const devBtn = resultBox.querySelector('[data-dev]');
      if (u.has_device) devBtn.onclick = () => resetDevice(u);
    }

    function setPassword(u) {
      ui.openForm({
        title: 'كلمة سر جديدة: ' + (u.full_name || u.email),
        submitLabel: 'تعيين',
        fields: [
          { name: 'pass', label: 'كلمة السر الجديدة', required: true, full: true,
            placeholder: '٦ أحرف على الأقل',
            hint: 'ما بتنحفظ عنا — انسخها وأعطها للطالب مباشرة، وانصحه يغيّرها بعدين.' },
        ],
        onSubmit: async (v, close) => {
          const p = String(v.pass || '');
          if (p.length < 6) { ui.toast('كلمة السر لازم ٦ أحرف على الأقل', 'error'); throw new Error('short'); }
          try {
            const r = await rpc('admin_set_user_password', { p_email: u.email, p_new_password: p });
            if (!r.success) { ui.toast(r.message || 'ما زبط', 'error'); throw new Error('fail'); }
            ui.toast(r.message || 'انعيّنت كلمة السر', 'success');
            MEC.log('set_password', 'app_user', u.id, { email: u.email });
            close();
          } catch (e) {
            if (e.message !== 'fail' && e.message !== 'short') ui.toast(MEC.humanError(e), 'error');
            throw e;
          }
        },
      });
    }

    async function resetDevice(u) {
      const ok = await ui.confirm({
        title: 'فكّ ربط الجهاز',
        message: 'حساب «' + (u.full_name || u.email) + '» رح ينفكّ عن جهازه الحالي، وأول دخول جديد يربط الجهاز اللي دخل منه.',
        okLabel: 'فكّ الربط',
      });
      if (!ok) return;
      try {
        const r = await rpc('admin_reset_device', { p_email: u.email });
        if (!r.success) { ui.toast(r.message || 'ما زبط', 'error'); return; }
        ui.toast(r.message || 'انفكّ الربط', 'success');
        MEC.log('reset_device', 'app_user', u.id, { email: u.email });
        search();
      } catch (e) {
        ui.toast(MEC.humanError(e), 'error');
      }
    }
  }

  MEC.register('accounts', { title: 'حسابات التطبيق', render: (h) => render(h) });
})();
