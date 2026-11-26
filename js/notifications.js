/* الإشعارات: جرس في الشريط العلوي + لوحة + إرسال إشعار لموظف */
window.MEC = window.MEC || {};
MEC.notif = (function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, fmt = MEC.fmt, icon = MEC.icon;
  const KIND = {
    salary: ['راتب', 'green'], schedule: ['دوام', 'amber'], post: ['نشر', 'violet'],
    problem: ['مشكلة', 'red'], assign: ['إسناد', 'blue'], info: ['تنبيه', 'blue'],
    publisher: ['ناشر', 'violet'], refund: ['إرجاع', 'red'], payout: ['سحب أرباح', 'amber'],
  };

  async function unreadCount() {
    if (!MEC.auth || !MEC.auth.user) return 0;
    try {
      const { count } = await db.from('staff_notifications').select('id', { count: 'exact', head: true })
        .eq('staff_id', MEC.auth.user.id).eq('read', false);
      return count || 0;
    } catch (e) { return 0; }
  }

  // التنبيهات المهمة (طلب ناشر، طلب تعديل، إرجاع، سحب…) بتوصل واللوحة مفتوحة ← منحدّث الرقم
  // كل دقيقتين (والتبويب ظاهر) ولما يرجع الموظف للتبويب — عدّ واحد خفيف. بيبلّش مع أول تحديث بعد الدخول
  let pollTimer = null;
  async function refreshBadge() {
    const b = document.getElementById('notif-badge'); if (!b) return;
    const n = await unreadCount();
    if (n > 0) { b.textContent = n > 99 ? '99+' : n; b.classList.remove('hidden'); } else b.classList.add('hidden');
    if (!pollTimer) {
      pollTimer = setInterval(() => { if (!document.hidden) refreshBadge(); }, 120000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshBadge(); });
    }
  }

  // ───── وين بيودّي التنبيه لما ينضغط ─────
  // حسب نوعه أو بادئة ref (بيكتبها السيرفر). المعرّف (إذا في) بينقرا من ref ليتلمّع الطلب بصفحته
  const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  function targetOf(r) {
    const ref = String(r.ref || '');
    const m = ref.match(UUID);
    const id = m ? m[0] : null;
    if (/^course_edit:/.test(ref)) return { route: 'change_requests' };
    if (/^publisher_kind:/.test(ref)) return { route: 'publishers', id };
    if (r.kind === 'refund' || /^refund:/.test(ref)) return { route: 'refunds', id };
    if (r.kind === 'payout' || /^payout:/.test(ref)) return { route: 'payouts', id };
    // طلب ناشر جديد أو رجع قدّم بعد الرفض ← تبويب «بانتظار المراجعة»
    if (r.kind === 'publisher' || /^publisher:/.test(ref)) return { route: 'publishers', id, tab: 'pending' };
    // «محتوى جديد بانتظار المراجعة» (من publisher_submit_for_review) ما إلو ref
    if (r.kind === 'info' && /^محتوى جديد بانتظار المراجعة/.test(r.title || '')) return { route: 'content_review' };
    return null;
  }

  // الصفحة مسجّلة والموظف إلو صلاحية عليها (نفس بوابة القائمة الجانبية)
  function routeOk(key) {
    if (!key || !MEC.modules || !MEC.modules[key]) return false;
    const it = (MEC.NAV || []).flatMap((g) => g.items).find((i) => i.key === key);
    return !!it && (!it.gate || !!it.gate());
  }

  function openTarget(t) {
    if (t.route === 'publishers') MEC.publishersFocus = { id: t.id || null, tab: t.tab || null };
    if (t.route === 'refunds' && t.id) MEC.refundsFocus = t.id;
    if (t.route === 'payouts' && t.id) MEC.payoutsFocus = t.id;
    const cur = (location.hash || '').replace(/^#\//, '');
    if (cur !== t.route) { MEC.go(t.route); return; }
    // نفس الصفحة مفتوحة: تغيير العنوان لنفسه ما بيعمل hashchange ← منعيد تركيبها بإيدنا
    let ev;
    try { ev = new HashChangeEvent('hashchange'); } catch (e) { ev = new Event('hashchange'); }
    window.dispatchEvent(ev);
  }

  async function openPanel() {
    const body = document.createElement('div'); ui.loading(body);
    const md = ui.modal({ title: 'الإشعارات', body });
    let rows = [];
    try {
      const { data } = await db.from('staff_notifications').select('*')
        .eq('staff_id', MEC.auth.user.id).order('created_at', { ascending: false }).limit(60);
      rows = data || [];
    } catch (e) { body.innerHTML = ''; body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر تحميل الإشعارات', sub: MEC.humanError(e) })); return; }
    body.innerHTML = '';
    if (!rows.length) { body.appendChild(ui.emptyState({ icon: 'bell', title: 'لا إشعارات بعد' })); }
    else {
      const list = document.createElement('div'); list.className = 'col'; list.style.gap = '8px';
      rows.forEach((r) => {
        const k = KIND[r.kind] || KIND.info;
        const t = targetOf(r);
        const go = t && routeOk(t.route) ? t : null;
        const card = document.createElement('div'); card.className = 'card pad';
        card.style.cssText = 'padding:12px 14px' + (r.read ? '' : ';border-inline-start:3px solid var(--brand)') +
          (go ? ';cursor:pointer' : '');
        const arrow = go ? `<span class="muted" style="display:grid;place-items:center">${icon('chevron')
          .replace('<svg ', '<svg style="width:15px;height:15px;flex:none" ')}</span>` : '';
        card.innerHTML = `<div class="row" style="gap:8px;margin-bottom:4px">${ui.badge(k[0], k[1])}<span class="spacer"></span><span class="muted" style="font-size:11px">${fmt.dateTime(r.created_at)}</span>${arrow}</div>
          <div style="font-weight:800;font-size:14px">${esc(r.title)}</div>
          ${r.body ? `<div class="muted" style="font-size:13px;font-weight:600;margin-top:3px;white-space:pre-wrap;line-height:1.7">${esc(r.body)}</div>` : ''}`;
        if (go) {
          card.title = 'افتح الطلب بصفحته';
          card.onclick = () => { md.close(); openTarget(go); };
        }
        list.appendChild(card);
      });
      body.appendChild(list);
    }
    // علّم الكل كمقروء
    try {
      const unread = rows.filter((r) => !r.read).map((r) => r.id);
      if (unread.length) { await db.from('staff_notifications').update({ read: true }).in('id', unread); }
    } catch (e) {}
    refreshBadge();
  }

  // إرسال إشعار لموظف محدّد (عبر دالة آمنة تتجاوز RLS — تعمل لأي مُنفِّذ)
  async function notify(staffId, title, body, kind) {
    if (!staffId) return;
    try { await db.rpc('notify_staff', { p_ids: [staffId], p_title: title, p_body: body || null, p_kind: kind || 'info' }); } catch (e) { /* صامت */ }
  }

  // إشعار عدة موظفين بمعرّفاتهم
  async function notifyMany(uids, title, body, kind) {
    const ids = [...new Set((uids || []).filter(Boolean))];
    if (!ids.length) return;
    try { await db.rpc('notify_staff', { p_ids: ids, p_title: title, p_body: body || null, p_kind: kind || 'info' }); } catch (e) {}
  }

  // إشعار المالكين (يُستدعى من أي موظف — عبر دالة آمنة)
  async function notifyOwners(title, body, kind) {
    try { await db.rpc('notify_owners', { p_title: title, p_body: body || null, p_kind: kind || 'info' }); } catch (e) {}
  }

  // إشعار حسب الأدوار (مثلاً المالك + مدير العمليات)
  async function notifyRoles(roles, title, body, kind) {
    try { await db.rpc('notify_roles', { p_roles: Array.isArray(roles) ? roles : [roles], p_title: title, p_body: body || null, p_kind: kind || 'info' }); } catch (e) {}
  }

  return { refreshBadge, openPanel, notify, notifyMany, notifyOwners, notifyRoles };
})();
