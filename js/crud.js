/* محرّك CRUD عام: قائمة + بحث + إضافة + تعديل + حذف */
window.MEC = window.MEC || {};
MEC.crud = function (cfg) {
  const db = MEC.db, ui = MEC.ui;
  let HOST, rows = [], q = '';

  // ── أدوات تسجيل دقيق (اسم العنصر + التغييرات) ──
  function labelOf(o) { return o ? (o.name || o.title || o.full_name || o.code || o.label || null) : null; }
  function fmtVal(v) {
    if (v == null || v === '') return '—';
    if (typeof v === 'boolean') return v ? 'نعم' : 'لا';
    if (Array.isArray(v)) return v.length + ' عنصر';
    if (typeof v === 'object') return JSON.stringify(v).slice(0, 40);
    return String(v);
  }
  function diffChanges(oldRow, newV, labelMap) {
    const out = [];
    Object.keys(newV || {}).forEach((k) => {
      const a = oldRow[k], b = newV[k];
      const sa = a == null ? '' : (typeof a === 'object' ? JSON.stringify(a) : String(a));
      const sb = b == null ? '' : (typeof b === 'object' ? JSON.stringify(b) : String(b));
      if (sa !== sb) out.push((labelMap[k] || k) + ': من ' + fmtVal(a) + ' إلى ' + fmtVal(b));
    });
    return out.slice(0, 12);
  }

  async function load() {
    let query = db.from(cfg.table).select(cfg.select || '*');
    if (cfg.filter) query = cfg.filter(query);
    if (cfg.order) query = query.order(cfg.order.col, { ascending: cfg.order.asc !== false });
    const { data, error } = await query;
    if (error) throw error;
    rows = data || [];
    if (cfg.afterLoad) await cfg.afterLoad(rows);
  }

  function filtered() {
    if (!q || !cfg.search) return rows;
    return rows.filter((r) => cfg.search.some((k) => String(getPath(r, k) || '').toLowerCase().includes(q)));
  }
  function getPath(o, p) { return p.split('.').reduce((a, k) => (a ? a[k] : undefined), o); }

  async function render(host) {
    HOST = host;
    HOST.innerHTML = '';
    if (cfg.header) HOST.appendChild(cfg.header());
    const canWrite = !cfg.canWrite || cfg.canWrite();
    let acts = (canWrite && !cfg.noAdd) ? [{ label: cfg.addLabel || 'إضافة', icon: 'plus', on: () => openForm() }] : [];
    if (canWrite && !cfg.noImport && MEC.importActions) {
      const impCols = cfg.importColumns
        || (Array.isArray(cfg.fields) ? cfg.fields.map((f) => f.name) : (cfg.columns || []).map((c) => c.key).filter((k) => k && k[0] !== '_'));
      acts = acts.concat(MEC.importActions({
        table: cfg.table, title: cfg.singular || cfg.table, columns: impCols,
        parentCol: cfg.importParent && cfg.importParent.col, parentVal: cfg.importParent && cfg.importParent.val,
        parentLabel: cfg.importParentLabel, ownerCol: cfg.importOwnerCol,
        onDone: async () => { try { await load(); paint(); } catch (e) {} },
      }));
    }
    const tb = ui.toolbar({
      search: cfg.searchPlaceholder || (cfg.search ? 'بحث…' : null),
      onSearch: (v) => { q = v; paint(); },
      actions: acts,
    });
    HOST.appendChild(tb);
    const list = document.createElement('div'); list.id = 'crud-list'; HOST.appendChild(list);
    ui.loading(list);
    try { await load(); paint(); }
    catch (e) { list.innerHTML = ''; list.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); }
  }

  function paint() {
    const list = document.getElementById('crud-list');
    if (!list) return;
    const fr = filtered();
    const canWrite = !cfg.canWrite || cfg.canWrite();
    const canModify = cfg.canModify ? cfg.canModify() : canWrite;   // تعديل/حذف منفصل عن الإضافة عند الحاجة
    const actions = [];
    (cfg.rowActions || []).forEach((a) => { if (!a.gate || a.gate()) actions.push(a); });   // a.gate() يُقيّم وقت الرسم
    if (canModify && !cfg.noEdit) actions.push({ icon: 'edit', title: 'تعديل', on: (r) => openForm(r) });
    if (canModify && !cfg.noDelete) actions.push({ icon: 'trash', cls: 'del', title: 'حذف', on: (r) => del(r) });
    list.innerHTML = '';
    if (cfg.summary) { const s = cfg.summary(rows); if (s) list.appendChild(s); }
    if (!fr.length) { list.appendChild(ui.emptyState(cfg.empty || { title: 'لا توجد بيانات' })); return; }
    list.appendChild(ui.table({ columns: cfg.columns, rows: fr, actions }));
  }

  async function resolveFields(row) {
    let f = cfg.fields;
    if (typeof f === 'function') f = await f(row);
    return f;
  }

  async function openForm(row) {
    const fields = await resolveFields(row);
    const labelMap = {}; (fields || []).forEach((f) => { if (f && f.name) labelMap[f.name] = f.label || f.name; });
    const pk = cfg.pk || 'id';
    ui.openForm({
      title: (row ? 'تعديل ' : 'إضافة ') + (cfg.singular || ''),
      size: cfg.formSize, fields, values: row,
      onSubmit: async (v, close) => {
        if (cfg.beforeSave) v = (await cfg.beforeSave(v, row)) || v;
        if (row) {
          const changes = diffChanges(row, v, labelMap);
          await MEC.try(db.from(cfg.table).update(v).eq(pk, row[pk]), 'تم التعديل');
          MEC.log('update', cfg.table, row[pk], { label: labelOf(v) || labelOf(row), changes });
        } else {
          await MEC.try(db.from(cfg.table).insert(v), 'تمت الإضافة');
          MEC.log('create', cfg.table, null, { label: labelOf(v) });
        }
        if (cfg.afterSave) { try { await cfg.afterSave(v, row); } catch (e) {} }
        close();
        if (cfg.afterChange) cfg.afterChange();
        await load(); paint();
      },
    });
  }

  async function del(row) {
    const ok = await ui.confirm({ danger: true, okLabel: 'حذف', title: 'تأكيد الحذف', message: cfg.delMessage ? cfg.delMessage(row) : 'هل تريد حذف هذا العنصر؟ لا يمكن التراجع.' });
    if (!ok) return;
    if (cfg.beforeDelete) { try { await cfg.beforeDelete(row); } catch (e) { return; } }
    await MEC.try(db.from(cfg.table).delete().eq(cfg.pk || 'id', row[cfg.pk || 'id']), 'تم الحذف');
    MEC.log('delete', cfg.table, row[cfg.pk || 'id'], { label: labelOf(row) });
    if (cfg.afterChange) cfg.afterChange();
    await load(); paint();
  }

  async function refresh() { try { await load(); paint(); } catch (e) {} }
  return { render, reload: load, refresh, openForm, get rows() { return rows; } };
};
