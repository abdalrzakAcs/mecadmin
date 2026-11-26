/* عميل Supabase + دوال مساعدة عامة */
window.MEC = window.MEC || {};
(function () {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = MEC.config;
  // مكتبة supabase-js محمّلة عبر CDN كـ window.supabase
  if (!window.supabase || !window.supabase.createClient) {
    MEC.offline = true;
    return; // سيتولّى app.js عرض رسالة تعذّر الاتصال
  }
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'mec-admin-auth' },
  });

  MEC.db = client;

  // ───── أدوات تنسيق ─────
  MEC.fmt = {
    money(n, cur) {
      const v = Number(n || 0);
      const c = cur || MEC.config.CURRENCY;
      return v.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + c;
    },
    // تنسيق مختصر للأرقام الضخمة (مناسب لليرة): ٢٫٥ مليون ل.س
    moneyShort(n, cur) {
      const v = Number(n || 0);
      const c = cur || MEC.config.CURRENCY;
      const a = Math.abs(v);
      const sign = v < 0 ? '-' : '';
      const fmt = (x, label) => {
        const r = Math.round(x * 100) / 100;
        const s = Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/\.?0+$/, '');
        return sign + s + (label ? ' ' + label : '');
      };
      let out;
      // عتبات تراعي التقريب (مثلاً 999999 → «1 مليون» لا «1000 ألف»)
      if (a >= 9.995e8) out = fmt(a / 1e9, 'مليار');
      else if (a >= 9.995e5) out = fmt(a / 1e6, 'مليون');
      else if (a >= 999.5) out = fmt(a / 1e3, 'ألف');
      else out = sign + String(Math.round(a));
      return out + ' ' + c;
    },
    num(n) { return Number(n || 0).toLocaleString('en-US'); },
    date(d) {
      if (!d) return '—';
      const dt = new Date(d);
      if (isNaN(dt)) return '—';
      return dt.toLocaleDateString('ar', { year: 'numeric', month: 'short', day: 'numeric' });
    },
    dateTime(d) {
      if (!d) return '—';
      const dt = new Date(d);
      if (isNaN(dt)) return '—';
      return dt.toLocaleDateString('ar', { month: 'short', day: 'numeric' }) + ' · ' +
             dt.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' });
    },
    ago(d) {
      if (!d) return '—';
      const s = (Date.now() - new Date(d).getTime()) / 1000;
      if (s < 60) return 'الآن';
      if (s < 3600) return Math.floor(s / 60) + ' د';
      if (s < 86400) return Math.floor(s / 3600) + ' س';
      if (s < 2592000) return Math.floor(s / 86400) + ' يوم';
      return MEC.fmt.date(d);
    },
    mins(m) {
      m = Math.round(Number(m || 0));
      const h = Math.floor(m / 60), mm = m % 60;
      return (h ? h + ' س ' : '') + mm + ' د';
    },
  };

  MEC.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  };

  // ───── تسجيل النشاط (سجل من فعل ماذا) ─────
  MEC.log = async function (action, entity, entityId, details) {
    try {
      const uid = MEC.auth && MEC.auth.user ? MEC.auth.user.id : null;
      if (!uid) return;
      await client.from('activity_logs').insert({
        staff_id: uid, action, entity: entity || null,
        entity_id: entityId != null ? String(entityId) : null,
        details: details || {},
      });
    } catch (e) { /* السجل لا يجب أن يعطّل العمل */ }
  };

  // غلاف موحّد لطلبات تُظهر الخطأ كتوست
  MEC.try = async function (promise, okMsg) {
    const { data, error } = await promise;
    if (error) {
      console.error(error);
      MEC.ui.toast(MEC.humanError(error), 'error');
      throw error;
    }
    if (okMsg) MEC.ui.toast(okMsg, 'success');
    return data;
  };

  // ───── أدوات التخزين ─────
  // مفاتيح Supabase Storage لا تقبل الحروف العربية وأغلب الرموز — تعقيم الاسم مع إبقاء الامتداد
  MEC.safeFileName = function (name) {
    const s = String(name || '');
    const dot = s.lastIndexOf('.');
    const ext = dot > 0 ? s.slice(dot).toLowerCase().replace(/[^a-z0-9.]/g, '') : '';
    let base = (dot > 0 ? s.slice(0, dot) : s).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!base) base = 'file-' + Date.now();
    return base + ext;
  };
  // نوع المحتوى حسب الامتداد — مهم لرفع القالب الموحد وملفات الداتا بصيغة صحيحة
  MEC.storageMime = function (path) {
    const p = String(path || '').toLowerCase();
    if (p.endsWith('.html') || p.endsWith('.htm')) return 'text/html';
    if (p.endsWith('.js')) return 'text/javascript';
    if (p.endsWith('.pdf')) return 'application/pdf';
    return '';
  };

  MEC.humanError = function (error) {
    const m = (error && (error.message || error.error_description || error.msg)) || 'حدث خطأ';
    if (/row-level security|violates row-level|permission denied/i.test(m))
      return 'لا تملك صلاحية لهذه العملية (سياسات الحماية).';
    if (/duplicate key|already exists|unique/i.test(m)) return 'هذا العنصر موجود مسبقاً.';
    if (/foreign key|violates foreign/i.test(m)) return 'لا يمكن الحذف: مرتبط بعناصر أخرى.';
    if (/Invalid login credentials/i.test(m)) return 'البريد أو كلمة السر غير صحيحة.';
    if (/relation .* does not exist|could not find the table/i.test(m))
      return 'الجدول غير موجود — شغّل ملف schema.sql في Supabase أولاً.';
    if (/could not find the .* column|schema cache|PGRST204/i.test(m))
      return 'عمود غير موجود — شغّل ملفات التحديث (update3.sql ثم update4.sql) في Supabase.';
    if (/could not find the function|PGRST202/i.test(m))
      return 'دالة غير موجودة — شغّل ملف update4.sql في Supabase.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'تعذّر الاتصال بالإنترنت/الخادم.';
    return m;
  };
})();
