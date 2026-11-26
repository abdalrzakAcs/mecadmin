/* محمّلات قوائم الاختيار المشتركة */
window.MEC = window.MEC || {};
MEC.opts = (function () {
  const db = MEC.db;
  async function staff(includeEmpty) {
    let list = [];
    try {
      const { data, error } = await db.rpc('staff_directory');   // أسماء فقط — يراها أي موظف
      if (error) throw error;
      list = (data || []).map((s) => ({ value: s.id, label: s.full_name || String(s.id).slice(0, 6) }));
    } catch (e) {
      const { data } = await db.from('staff').select('id,full_name,active').order('full_name');
      list = (data || []).filter((s) => s.active).map((s) => ({ value: s.id, label: s.full_name || s.id.slice(0, 6) }));
    }
    return includeEmpty ? [{ value: '', label: '— بدون —' }].concat(list) : list;
  }
  async function groups(includeEmpty) {
    const { data } = await db.from('groups').select('id,name').order('name');
    const list = (data || []).map((g) => ({ value: g.id, label: g.name }));
    return includeEmpty ? [{ value: '', label: '— بدون —' }].concat(list) : list;
  }
  async function customers(includeEmpty) {
    const { data } = await db.from('customers').select('id,name').order('name');
    const list = (data || []).map((c) => ({ value: c.id, label: c.name }));
    return includeEmpty ? [{ value: '', label: '— بدون —' }].concat(list) : list;
  }
  // قائمة «الموظف المسؤول» للإسناد: المالك يرى الكل؛ غير-المالك يرى نفسه فقط
  // (لأن الحماية الصارمة لا تسمح لغير-المالك بإسناد عنصر لموظف آخر — فيتجنّب الخطأ)
  async function assignTo(includeEmpty) {
    if (MEC.auth && MEC.auth.can && MEC.auth.can.isAdmin) return staff(includeEmpty);
    const me = { value: MEC.auth.user.id, label: (MEC.auth.staff && MEC.auth.staff.full_name) || 'أنا' };
    return [me];
  }
  return { staff, groups, customers, assignTo };
})();

// خريطة سريعة id→اسم للموظفين (للعرض في الجداول)
MEC.staffMap = {};
MEC.loadStaffMap = async function () {
  try {
    let arr = null;
    try { const { data, error } = await MEC.db.rpc('staff_directory'); if (!error) arr = data; } catch (e) {}
    if (!arr) { const { data } = await MEC.db.from('staff').select('id,full_name'); arr = data; }
    MEC.staffMap = {};
    (arr || []).forEach((s) => { MEC.staffMap[s.id] = s.full_name; });
  } catch (e) {}
};
MEC.staffName = function (id) { return id ? (MEC.staffMap[id] || 'موظف') : '—'; };
