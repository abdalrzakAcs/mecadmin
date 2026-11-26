/* المصادقة والصلاحيات */
window.MEC = window.MEC || {};
MEC.auth = (function () {
  const db = MEC.db;
  const state = { user: null, staff: null, role: null };

  async function fetchStaff(uid) {
    const { data, error } = await db.from('staff').select('*').eq('id', uid).maybeSingle();
    if (error) {
      // الجدول قد لا يكون منشأً بعد
      if (/does not exist|find the table/i.test(error.message || '')) {
        throw new Error('SCHEMA_MISSING');
      }
      throw error;
    }
    return data;
  }

  // محاولة استرجاع جلسة محفوظة عند فتح اللوحة
  async function init() {
    const { data } = await db.auth.getSession();
    const session = data && data.session;
    if (!session) return false;
    state.user = session.user;
    try {
      const staff = await fetchStaff(session.user.id);
      if (!staff || !staff.active) { await logout(); return false; }
      state.staff = staff; state.role = staff.role;
      return true;
    } catch (e) {
      if (e.message === 'SCHEMA_MISSING') throw e;
      return false;
    }
  }

  async function login(email, password) {
    const { data, error } = await db.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    state.user = data.user;
    let staff;
    try { staff = await fetchStaff(data.user.id); }
    catch (e) { await db.auth.signOut(); throw e; }
    if (!staff) {
      await db.auth.signOut();
      throw new Error('هذا الحساب غير مُسجّل كموظف. تواصل مع الإدارة.');
    }
    if (!staff.active) {
      await db.auth.signOut();
      throw new Error('حسابك موقوف حالياً.');
    }
    state.staff = staff; state.role = staff.role;
    MEC.log('login', 'auth', staff.id);
    return staff;
  }

  async function logout() {
    try { MEC.log('logout', 'auth', state.user && state.user.id); } catch (e) {}
    await db.auth.signOut();
    state.user = null; state.staff = null; state.role = null;
  }

  const can = {
    get isOwner() { return ['owner', 'admin'].includes(state.role); },
    get isAdmin() { return ['owner', 'admin'].includes(state.role); },
    get isManager() { return ['owner', 'admin', 'manager'].includes(state.role); },
    get isSupport() { return state.role === 'support'; },
    get isOps() { return ['owner', 'admin', 'manager', 'support'].includes(state.role); },
    get canFinance() { return ['owner', 'admin', 'accountant'].includes(state.role); },
    get canPublishApprove() { return ['owner', 'admin', 'manager'].includes(state.role); },
    // الأدمن المحصور (ناشرين + حسابات + دفع) — ما بيشوف أي شي للمالك
    get isOpsAdmin() { return state.role === 'ops_admin'; },
    get isRestricted() { return (MEC.config.RESTRICTED_ROLES || []).includes(state.role); },
    // إدارة الناشرين ومحتواهم وطلباتهم (المالك/المدير العام/الأدمن)
    get canModerate() { return ['owner', 'admin', 'ops_admin'].includes(state.role); },
    // حسابات التطبيق وطلبات الشراء (المالك/المدير العام/الدعم/الأدمن)
    get canSupportOps() { return ['owner', 'admin', 'support', 'ops_admin'].includes(state.role); },
    // الصلاحية حسب القدرة (capability)
    has(cap) {
      if (['owner', 'admin'].includes(state.role)) return true; // المالك يملك كل شيء
      const restricted = (MEC.config.RESTRICTED_ROLES || []).includes(state.role);
      const base = restricted ? [] : (MEC.config.BASE_CAPS || []);
      const caps = (MEC.config.ROLE_CAPS && MEC.config.ROLE_CAPS[state.role]) || [];
      return base.includes(cap) || caps.includes(cap);
    },
    role(list) { return list.includes(state.role); },
  };

  return {
    get user() { return state.user; },
    get staff() { return state.staff; },
    get role() { return state.role; },
    get roleLabel() { return MEC.config.ROLES[state.role] || state.role; },
    init, login, logout, can,
  };
})();
