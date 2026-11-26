/* الإعدادات: تواصل، لافتات، أكواد تفعيل، عملة، مظهر */
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  let tab = 'contacts', HOST;

  function render(host) {
    HOST = host; host.innerHTML = '';
    const tabs = document.createElement('div'); tabs.className = 'tabs';
    [['contacts', 'روابط التواصل'], ['banners', 'اللافتات'], ['codes', 'أكواد التفعيل'], ['panel', 'إعدادات اللوحة']].forEach(([k, l]) => {
      const t = document.createElement('div'); t.className = 'tab' + (tab === k ? ' active' : ''); t.textContent = l; t.onclick = () => { tab = k; render(host); }; tabs.appendChild(t);
    });
    host.appendChild(tabs);
    const box = document.createElement('div'); host.appendChild(box);
    if (tab === 'contacts') contacts(box);
    else if (tab === 'banners') banners(box);
    else if (tab === 'codes') codes(box);
    else panel(box);
  }

  // ── روابط التواصل (صف واحد) ──
  async function contacts(box) {
    ui.loading(box);
    const { data } = await db.from('app_contacts').select('*').order('id').limit(1).maybeSingle();
    const row = data || {};
    box.innerHTML = '';
    const card = document.createElement('div'); card.className = 'card pad'; card.style.maxWidth = '640px';
    const fields = [
      { name: 'whatsapp', label: 'واتساب', placeholder: 'https://wa.me/9639...' },
      { name: 'sham_cash', label: 'رقم شام كاش (يظهر للطالب بشاشة الشراء)', placeholder: '09xxxxxxxx' },
      { name: 'invoice_message', label: 'رسالة بعد التحويل', type: 'textarea', full: true },
      { name: 'telegram', label: 'تيليغرام', placeholder: 'https://t.me/...' },
      { name: 'instagram', label: 'إنستغرام' },
      { name: 'facebook', label: 'فيسبوك' },
    ];
    const form = ui.buildForm(fields, row);
    card.appendChild(form);
    const btn = document.createElement('button'); btn.className = 'btn btn-primary'; btn.innerHTML = icon('save') + 'حفظ الروابط';
    btn.onclick = async () => {
      const v = form.getValues();
      try {
        if (row.id) await MEC.try(db.from('app_contacts').update(v).eq('id', row.id), 'تم الحفظ');
        else await MEC.try(db.from('app_contacts').insert(v), 'تم الحفظ');
        MEC.log('update', 'app_contacts', row.id);
      } catch (e) {}
    };
    card.appendChild(btn);
    box.appendChild(card);
    box.appendChild(qrCard(row));
  }

  // ── صورة رمز شام كاش (QR) ──
  // الرمز المرسوم من الرقم ما بينقرا بتطبيق شام كاش، فالطالب لازم يشوف صورتكم الحقيقية.
  // بلا أي SQL: الصورة بتنرفع لدلو avatars العام بمكان ثابت بيقراه التطبيق مباشرة.
  // المكانين هدول **نفس القائمة بالتطبيق** (sham_cash_screen.dart ← _qrObjects): التطبيق بيقرا
  // الاتنين وبيعرض **الأحدث** — فإذا الأول عالق فيه صورة قديمة (صلاحيات التخزين ما سمحت
  // بتبديلها) منرفع عالتاني وبتوصل للطلاب متل ما هي. أي تغيير هون لازم ينعكس هنيك.
  // وإذا عمود sham_cash_qr موجود (update14) منحفظ الرابط فيه كمان.
  const QR_BUCKET = 'avatars';
  const QR_PATHS = ['app/sham_cash_qr.png', 'avatars/sham_cash_qr.png'];
  const DASH_HINT = 'لوحة Supabase ← Storage ← avatars ← مجلد app ← احذف sham_cash_qr.png';
  const hasQrColumn = (row) => !!row && Object.prototype.hasOwnProperty.call(row, 'sham_cash_qr');
  function qrPaths(row) {
    const list = QR_PATHS.slice();
    // مجلد الناشر ما بيلاقيه التطبيق إلا عبر عمود sham_cash_qr ← منستعمله بس إذا العمود موجود
    const uid = MEC.auth.user && MEC.auth.user.id;
    if (uid && hasQrColumn(row)) list.push('publishers/' + uid + '/sham_cash_qr.png');
    return list;
  }
  const qrPublic = (path) => db.storage.from(QR_BUCKET).getPublicUrl(path).data.publicUrl;
  const bust = (u) => u + (u.indexOf('?') >= 0 ? '&' : '?') + 't=' + Date.now();

  const errText = (e) => String((e && (e.message || e.error)) || e || '');
  const isNetErr = (e) => /failed to fetch|load failed|network|timeout|timed out|abort/i.test(errText(e));
  const isDeniedErr = (e) => !!e && (e.status === 401 || e.status === 403 ||
    String(e.statusCode || '') === '401' || String(e.statusCode || '') === '403' ||
    /row-level security|not authorized|unauthorized|permission denied|access denied/i.test(errText(e)));

  function probeImage(url) {
    return new Promise((resolve) => {
      const img = new Image();
      let done = false;
      const fin = (ok) => { if (!done) { done = true; resolve(ok); } };
      img.onload = () => fin(img.naturalWidth > 0);
      img.onerror = () => fin(false);
      setTimeout(() => fin(false), 8000);
      img.src = url;
    });
  }

  // في صورة بهالرابط؟ ومتى آخر تعديل إلها؟ (نفس يلي بيشوفو التطبيق: طلب عادي بلا تسجيل دخول)
  async function headInfo(url) {
    try {
      const r = await fetch(bust(url), { method: 'HEAD', cache: 'no-store' });
      if (r.ok) {
        const ct = r.headers.get('content-type') || '';
        if (ct && !/^image\//i.test(ct)) return { ok: false, modified: 0 };
        const lm = Date.parse(r.headers.get('last-modified') || '');
        return { ok: true, modified: isNaN(lm) ? 0 : lm };
      }
      if (r.status >= 400 && r.status < 500) return { ok: false, modified: 0 };
    } catch (e) { /* HEAD انحجب ← منجرّبها كصورة */ }
    return { ok: await probeImage(bust(url)), modified: 0 };
  }

  // وين الصورة يلي بيشوفها الطالب؟ العمود أولاً، ثم **الأحدث** بين المكانين الثابتين (نفس قاعدة التطبيق)
  async function findCurrentQr(row) {
    const col = hasQrColumn(row) && typeof row.sham_cash_qr === 'string' ? row.sham_cash_qr.trim() : '';
    if (col && await probeImage(bust(col))) return { url: col, path: null, modified: 0, stale: [] };
    const infos = await Promise.all(QR_PATHS.map((p) => headInfo(qrPublic(p))));
    let best = -1;
    infos.forEach((inf, i) => {
      if (!inf.ok) return;
      if (best < 0) { best = i; return; }
      const a = infos[best].modified, b = inf.modified;
      if (a && b && b > a) best = i;     // عند التعادل أو غياب التاريخ الأولوية للأول
    });
    if (best < 0) return null;
    return {
      url: qrPublic(QR_PATHS[best]), path: QR_PATHS[best], modified: infos[best].modified,
      stale: QR_PATHS.filter((p, i) => i !== best && infos[i].ok),   // صور أقدم لسا موجودة (ما بتأثر)
    };
  }

  // أي صورة ← صورة نظيفة بخلفية بيضا وحجم خفيف: الرمز ما بدّو أكتر من ١٠٠٠ بكسل، والطالب على نت
  // بطيء لازم تفتح عندو بسرعة. PNG إلا إذا طلعت تقيلة (صورة كاميرا) ← JPG.
  function fileToImage(file) {
    return new Promise((resolve, reject) => {
      const src = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          let w = img.naturalWidth, h = img.naturalHeight;
          if (!w || !h) throw new Error('الصورة فاضية');
          const k = Math.min(1, 1000 / Math.max(w, h));
          w = Math.round(w * k); h = Math.round(h * k);
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(src);
          c.toBlob((png) => {
            if (!png) { reject(new Error('ما قدرنا نجهّز الصورة')); return; }
            if (png.size <= 500 * 1024) { resolve({ blob: png, canvas: c }); return; }
            c.toBlob((jpg) => resolve({ blob: jpg && jpg.size < png.size ? jpg : png, canvas: c }), 'image/jpeg', 0.9);
          }, 'image/png');
        } catch (e) { URL.revokeObjectURL(src); reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(src); reject(new Error('الملف مو صورة مقروءة — اختار صورة PNG أو JPG')); };
      img.src = src;
    });
  }

  // فحص خفيف (بالمتصفحات يلي بتدعمه): في رمز QR بالصورة؟ null = ما منعرف
  async function looksLikeQr(canvas) {
    try {
      if (!('BarcodeDetector' in window)) return null;
      const det = new window.BarcodeDetector({ formats: ['qr_code'] });
      const found = await det.detect(canvas);
      return !!(found && found.length);
    } catch (e) { return null; }
  }

  // livePath = مكان الصورة يلي عم يشوفها الطلاب هلق — ما بتنحذف أبداً قبل ما الجديدة تنرفع
  async function uploadQr(blob, row, livePath) {
    const base = { contentType: blob.type || 'image/png', cacheControl: '60' };
    const store = db.storage.from(QR_BUCKET);
    const paths = qrPaths(row);
    const finish = async (path) => {
      // الجديدة صارت مرفوعة ← هلق بس منشيل أي نسخة بمكان تاني (وإذا ما انشالت: التطبيق بيعرض الأحدث)
      try { await store.remove(paths.filter((p) => p !== path)); } catch (e) {}
      return path;
    };
    let lastErr = null;
    // ① استبدال مباشر، مكان ورا مكان. ولا مرة منحذف الصورة الشغّالة قبل ما الجديدة تنرفع:
    //    فشل عابر (نت/سيرفر/حجم) ما لازم يترك الطلاب بلا رمز.
    for (const path of paths) {
      const { error } = await store.upload(path, blob, Object.assign({ upsert: true }, base));
      if (!error) return finish(path);
      if (isNetErr(error)) throw error;          // مشكلة نت — ما منجرّب شي تاني
      if (!isDeniedErr(error)) throw error;      // خطأ مو صلاحيات (حجم/سيرفر…) ← منوقّف والقديمة بتضل
      lastErr = error;
    }
    // ② كل الأماكن رفضت الاستبدال **بسبب الصلاحيات**: بعض السياسات بتسمح بالحذف والإضافة بس.
    //    منجرّب هيك بس بمكان **غير** مكان الصورة الشغّالة (نسخة قديمة عالقة مثلاً): إذا انحذفت فعلاً
    //    منضيف الجديدة محلها وبتصير هي الأحدث — والشغّالة بتضل لآخر لحظة.
    for (const path of QR_PATHS) {
      if (path === livePath) continue;
      let removed = null;
      try { const r = await store.remove([path]); removed = r.error ? null : r.data; } catch (e) {}
      if (!removed || !removed.length) continue;
      const { error } = await store.upload(path, blob, base);
      if (!error) return finish(path);
      if (isNetErr(error)) throw error;
      lastErr = error;
    }
    throw lastErr || new Error('ما انرفعت الصورة');
  }

  // حفظ الرابط بالعمود إذا موجود + لمسة updated_at (التطبيق بيلزقها برابط الصورة ليعرف فوراً إنها تغيّرت)
  async function saveQrUrl(row, url) {
    if (!row || !row.id) return false;
    const now = new Date().toISOString();
    if (hasQrColumn(row)) {
      const { error } = await db.from('app_contacts').update({ sham_cash_qr: url, updated_at: now }).eq('id', row.id);
      if (!error) { row.sham_cash_qr = url; return true; }
    }
    try { await db.from('app_contacts').update({ updated_at: now }).eq('id', row.id); } catch (e) {}
    return false;
  }

  function qrCard(row) {
    const card = document.createElement('div');
    card.className = 'card pad';
    card.style.cssText = 'max-width:640px;margin-top:16px';
    card.innerHTML = `
      <div class="section-title" style="margin-bottom:6px">صورة رمز شام كاش (QR)</div>
      <div class="muted" style="font-weight:700;font-size:13px;line-height:1.9;margin-bottom:12px">
        هي الصورة يلي بيمسحها الطالب من تطبيق شام كاش ليحوّل فوراً بلا ما يكتب الرقم.
        خدها من تطبيق شام كاش تبعكم (شاشة استلام الأموال ← الرمز) — لقطة شاشة بتكفي،
        والأحسن تقصّها مربّع حوالين الرمز ليبيّن كبير عند الطالب.
      </div>
      <div data-prev style="min-height:120px;display:grid;place-items:center;border:1px dashed var(--border);
           border-radius:14px;padding:14px;background:var(--bg-2);text-align:center"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <label class="btn btn-primary" data-pick style="cursor:pointer">${icon('upload')}<span data-pick-label>اختيار صورة</span>
          <input type="file" accept="image/*" class="hidden"></label>
        <button class="btn btn-danger hidden" type="button" data-remove>${icon('trash')}حذف الصورة</button>
      </div>
      <div data-note class="hidden" style="margin-top:10px;font-weight:700;font-size:12.5px;line-height:1.8"></div>`;

    const prev = card.querySelector('[data-prev]');
    const pick = card.querySelector('[data-pick]');
    const pickLabel = card.querySelector('[data-pick-label]');
    const input = card.querySelector('input[type=file]');
    const removeBtn = card.querySelector('[data-remove]');
    const note = card.querySelector('[data-note]');
    let current = null;
    let problem = '';   // مشكلة لازم المالك يعرفها (بتضل ظاهرة تحت الصورة، مو رسالة بتختفي)

    function busy(on, text) {
      pick.style.pointerEvents = on ? 'none' : '';
      pick.style.opacity = on ? '.6' : '';
      removeBtn.disabled = !!on;
      if (on) prev.innerHTML = `<div><div class="spinner" style="margin:0 auto 8px"></div><div class="muted" style="font-weight:800;font-size:13px">${esc(text || 'لحظة…')}</div></div>`;
    }

    function paint() {
      if (current) {
        const when = current.modified ? ' · آخر تبديل: ' + fmt.dateTime(new Date(current.modified).toISOString()) : '';
        prev.innerHTML = `<div>
          <img src="${esc(bust(current.url))}" alt="رمز شام كاش" style="width:min(240px,70vw);height:auto;border-radius:12px;background:#fff;border:1px solid var(--border);display:block;margin:0 auto">
          <div class="muted" style="font-weight:800;font-size:12.5px;margin-top:8px">هي الصورة يلي بتظهر للطلاب بشاشة الشراء${esc(when)}</div></div>`;
        pickLabel.textContent = 'تبديل الصورة';
        removeBtn.classList.remove('hidden');
      } else {
        prev.innerHTML = `<div class="muted" style="font-weight:800;font-size:13px;line-height:1.9">
          لسا ما في صورة — الطالب هلق بيشوف رقم شام كاش بس.<br>ارفع صورة الرمز ليصير التحويل بمسحة وحدة.</div>`;
        pickLabel.textContent = 'اختيار صورة';
        removeBtn.classList.add('hidden');
      }
      // ملاحظة تحت الصورة: مشكلة (أحمر) أو معلومة هادية عن نسخة أقدم ما انحذفت
      let text = problem, color = 'var(--danger)';
      if (!text && current && current.stale && current.stale.length) {
        color = 'var(--muted)';
        text = 'معلومة: في صورة أقدم لسا بالتخزين ما انحذفت (صلاحيات التخزين) — ما بتأثر، التطبيق بيعرض الأحدث دايماً. ' +
          'إذا بدك تنضّف: ' + DASH_HINT.replace('مجلد app', 'مجلد ' + current.stale[0].split('/')[0]) + '.';
      }
      note.classList.toggle('hidden', !text);
      note.style.color = color;
      note.textContent = text;
    }

    async function refresh() {
      busy(true, 'عم نجيب الصورة الحالية…');
      try { current = await findCurrentQr(row); } catch (e) { current = null; }
      busy(false);
      paint();
    }

    input.onchange = async () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      if (!/^image\//i.test(file.type || '')) { ui.toast('اختار ملف صورة (PNG أو JPG)', 'error'); return; }
      try {
        busy(true, 'عم نجهّز الصورة…');
        const { blob, canvas } = await fileToImage(file);
        const isQr = await looksLikeQr(canvas);
        if (isQr === false) {
          busy(false); paint();
          const go = await ui.confirm({
            title: 'ما لقينا رمز QR بالصورة',
            message: 'الصورة يلي اخترتها ما مبيّن فيها رمز QR واضح. متأكد إنها صورة رمز شام كاش تبعكم؟',
            okLabel: 'إي، ارفعها',
          });
          if (!go) return;
        }
        busy(true, 'عم نرفع الصورة…');
        problem = '';
        const path = await uploadQr(blob, row, current && current.path);
        const saved = await saveQrUrl(row, qrPublic(path) + '?v=' + Date.now());
        MEC.log('update', 'sham_cash_qr', row && row.id, { path });
        // التأكد الفعلي بنفس قاعدة التطبيق: شو الصورة يلي رح يشوفها الطالب هلق؟
        const seen = await findCurrentQr(row);
        current = seen || { url: qrPublic(path), path, modified: Date.now(), stale: [] };
        const shown = saved || !seen || seen.path === path;
        if (shown) ui.toast('انحفظت الصورة ✅ رح تظهر للطلاب بشاشة الشراء', 'success');
        else {
          problem = 'انتبه: الصورة انرفعت بس التطبيق لسا رح يعرض صورة تانية أقدم ما قدرنا نبدّلها (صلاحيات التخزين). ' +
            'الحل بلا أي SQL: ' + DASH_HINT + '، وبعدها ارفع الصورة من هون مرة تانية.';
          ui.toast('انرفعت الصورة بس في ملاحظة مهمة تحتها', 'info', 6000);
        }
      } catch (e) {
        console.error(e);
        if (isDeniedErr(e)) {
          problem = 'ما انرفعت الصورة: صلاحيات التخزين ما سمحت بتبديل الصورة الموجودة، والصورة القديمة لسا ظاهرة للطلاب. ' +
            'الحل بلا أي SQL: ' + DASH_HINT + '، وبعدها ارجع لهون وارفع الصورة (أول رفعة بعد الحذف بتمشي عادي).';
          ui.toast('ما انرفعت الصورة — اقرا الملاحظة تحت الصورة', 'error', 6000);
        } else {
          ui.toast('ما انرفعت الصورة (الصورة القديمة بقيت متل ما هي): ' + MEC.humanError(e), 'error', 6000);
        }
      } finally {
        busy(false);
        paint();
      }
    };

    removeBtn.onclick = async () => {
      const ok = await ui.confirm({
        danger: true, title: 'حذف صورة الرمز',
        message: 'بعد الحذف الطالب بيرجع يشوف رقم شام كاش بس (بلا صورة الرمز). نحذف؟',
        okLabel: 'احذف',
      });
      if (!ok) return;
      busy(true, 'عم نحذف…');
      try {
        problem = '';
        const { error } = await db.storage.from(QR_BUCKET).remove(qrPaths(row));
        if (error) throw error;
        await saveQrUrl(row, '');
        // التأكد الفعلي: إذا لسا بتفتح يعني صلاحيات التخزين ما سمحت بالحذف
        current = await findCurrentQr(row);
        if (current) {
          problem = 'ما قدرنا نحذف الصورة من هون (صلاحيات التخزين) ولسا ظاهرة للطلاب. فيك تبدّلها بصورة تانية، ' +
            'أو تحذفها بلا أي SQL: ' + DASH_HINT.replace('مجلد app', 'مجلد ' + String(current.path || 'app/').split('/')[0]) + '.';
          ui.toast('ما انحذفت الصورة — اقرا الملاحظة تحتها', 'error', 6000);
        } else { ui.toast('انحذفت الصورة', 'success'); MEC.log('delete', 'sham_cash_qr', row && row.id); }
      } catch (e) {
        ui.toast(MEC.humanError(e), 'error');
      } finally {
        busy(false);
        paint();
      }
    };

    refresh();
    return card;
  }

  // ── اللافتات ──
  function banners(box) {
    const list = MEC.crud({
      table: 'banners', singular: 'لافتة', addLabel: 'إضافة لافتة',
      order: { col: 'order', asc: true }, search: ['button_text'],
      columns: [
        { key: 'image_url', label: 'الصورة', render: (r) => r.image_url ? `<img src="${esc(r.image_url)}" style="width:90px;height:46px;object-fit:cover;border-radius:8px" onerror="this.style.display='none'">` : '—' },
        { key: 'button_text', label: 'نص الزر', render: (r) => esc(r.button_text || '—') },
        { key: 'order', label: 'الترتيب', align: 'center' },
        { key: 'is_active', label: 'الحالة', render: (r) => ui.badge(r.is_active ? 'ظاهرة' : 'مخفية', r.is_active ? 'green' : 'gray') },
      ],
      fields: () => ([
        { name: 'image_url', label: 'رابط الصورة', required: true, full: true },
        { name: 'button_text', label: 'نص الزر' },
        { name: 'button_link', label: 'رابط الزر', full: true },
        { name: 'order', label: 'الترتيب', type: 'number' },
        { name: 'is_active', label: '', type: 'checkbox', checkboxLabel: 'ظاهرة في التطبيق' },
      ]),
      empty: { icon: 'image', title: 'لا توجد لافتات' },
    });
    list.render(box);
  }

  // ── أكواد التفعيل ──
  function genCode(n = 8) { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < n; i++) s += c[Math.floor(Math.random() * c.length)]; return s; }
  async function codes(box) {
    ui.loading(box);
    let rows = [];
    try { const { data } = await db.from('content_codes').select('*').order('created_at', { ascending: false }).limit(200); rows = data || []; }
    catch (e) { box.innerHTML = ''; box.appendChild(ui.emptyState({ icon: 'key', title: 'تعذّر تحميل الأكواد', sub: MEC.humanError(e) })); return; }
    box.innerHTML = '';
    const tb = ui.toolbar({ actions: [{ label: 'توليد كود', icon: 'plus', on: () => codeForm(box) }] });
    box.appendChild(tb);
    if (!rows.length) { box.appendChild(ui.emptyState({ icon: 'key', title: 'لا توجد أكواد بعد', sub: 'ولّد كوداً لفتح محتوى للطلاب' })); return; }
    box.appendChild(ui.table({
      columns: [
        { key: 'code', label: 'الكود', render: (r) => `<b style="letter-spacing:1px">${esc(r.code)}</b>` },
        { key: 'description', label: 'الوصف', render: (r) => esc(r.description || '—') },
        { key: 'uses_remaining', label: 'متبقٍّ', align: 'center' },
        { key: 'expires_at', label: 'ينتهي', render: (r) => r.expires_at ? fmt.date(r.expires_at) : 'دائم' },
        { key: 'created_at', label: 'أُنشئ', render: (r) => fmt.date(r.created_at) },
      ],
      rows,
      actions: [{ icon: 'link', title: 'نسخ', on: async (r) => { await navigator.clipboard.writeText(r.code); ui.toast('تم نسخ الكود', 'success'); } },
                { icon: 'trash', cls: 'del', title: 'حذف', on: async (r) => { const ok = await ui.confirm({ danger: true, title: 'حذف كود', message: `حذف الكود ${r.code}؟` }); if (!ok) return; await MEC.try(db.from('content_codes').delete().eq('code', r.code), 'تم الحذف'); codes(box); } }],
    }));
  }
  function codeForm(box) {
    ui.openForm({
      title: 'توليد كود تفعيل',
      fields: [
        { name: 'code', label: 'الكود', value: genCode(), full: true, hint: 'يمكنك تركه كما هو' },
        { name: 'type', label: 'النوع', type: 'select', options: [{ value: 'subject', label: 'مادة كاملة' }, { value: 'exam', label: 'امتحان' }] },
        { name: 'target_id', label: 'معرّف المادة/الامتحان', full: true, hint: 'انسخ المعرّف من صفحة المحتوى' },
        { name: 'price', label: 'السعر', type: 'number', hint: 'سعر الكود — يُحتسب ضمن الإيرادات' },
        { name: 'description', label: 'وصف', full: true },
        { name: 'uses_remaining', label: 'عدد مرات الاستخدام', type: 'number', value: 1 },
        { name: 'expires_at', label: 'تاريخ الانتهاء (اختياري)', type: 'date' },
      ],
      onSubmit: async (v, close) => {
        const base = v.type === 'exam' ? { type: 'exam', exam_id: v.target_id } : { type: 'subject', subject_id: v.target_id };
        const payload = Object.assign(base, { price: Number(v.price) || 0 });
        const body = {
          code: v.code, description: v.description, payload,
          uses_remaining: v.uses_remaining || 1, created_by: MEC.auth.user.id,
          created_at: new Date().toISOString(), expires_at: v.expires_at || null,
        };
        await MEC.try(db.from('content_codes').insert(body), 'تم إنشاء الكود');
        MEC.log('create', 'content_code', v.code); close(); codes(box);
      },
    });
  }

  // ── إعدادات اللوحة ──
  async function panel(box) {
    box.innerHTML = '';
    const card = document.createElement('div'); card.className = 'card pad'; card.style.maxWidth = '520px';
    card.innerHTML = `<div class="section-title" style="margin-bottom:14px">إعدادات عامة</div>`;
    const f = ui.buildForm([
      { name: 'currency', label: 'العملة الافتراضية', value: MEC.config.CURRENCY, hint: 'تظهر بعد كل مبلغ. مثال: ل.س جديدة' },
    ]);
    card.appendChild(f);
    const btn = document.createElement('button'); btn.className = 'btn btn-primary'; btn.innerHTML = icon('save') + 'حفظ';
    btn.onclick = async () => {
      const v = f.getValues();
      if (!v.currency || !v.currency.trim()) { ui.toast('أدخل العملة', 'error'); return; }
      MEC.config.CURRENCY = v.currency.trim();
      try { await db.from('ops_settings').upsert({ key: 'general', value: { currency: MEC.config.CURRENCY }, updated_at: new Date().toISOString() }); } catch (e) {}
      ui.toast('تم الحفظ', 'success');
    };
    card.appendChild(btn);
    box.appendChild(card);

    const appear = document.createElement('div'); appear.className = 'card pad'; appear.style.cssText = 'max-width:520px;margin-top:16px';
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    appear.innerHTML = `<div class="section-title" style="margin-bottom:8px">المظهر</div>
      <div class="row"><span>${icon(dark ? 'moon' : 'sun')}</span><span style="font-weight:700">الوضع الليلي</span><span class="spacer"></span>
      <button class="btn btn-ghost" id="theme-toggle">${dark ? 'تفعيل النهاري' : 'تفعيل الليلي'}</button></div>`;
    appear.querySelector('#theme-toggle').onclick = () => { MEC.toggleTheme(); render(HOST); };
    box.appendChild(appear);
  }

  MEC.register('settings', { title: 'الإعدادات', render });
})();
