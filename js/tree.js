/* محرّك هرمي عام (شجرة) مع حذف متسلسل — لأي عدد من المستويات */
window.MEC = window.MEC || {};
MEC.tree = function (cfg) {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, icon = MEC.icon;
  const levels = cfg.levels;            // [{table, parentCol, label, singular, title, meta, thumb, fields, order, search}]
  const leaf = cfg.leafContent;         // {parentCol, tabs:[{key,label,icon,table,columns,fields}]}
  let HOST;
  const state = { depth: 0, stack: [], q: '', tab: leaf ? leaf.tabs[0].key : null };
  // stack[i] = الصف المختار في المستوى i

  function render(host) { HOST = host; state.depth = 0; state.stack = []; state.q = ''; draw(); }

  function parentId() { return state.depth === 0 ? null : state.stack[state.depth - 1].id; }

  async function draw() {
    HOST.innerHTML = '';
    HOST.appendChild(crumbs());
    const body = document.createElement('div'); HOST.appendChild(body); ui.loading(body);
    try {
      if (state.depth < levels.length) await drawLevel(body);
      else await drawLeaf(body);
    } catch (e) { body.innerHTML = ''; body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(e) })); }
  }

  function crumbs() {
    const el = document.createElement('div'); el.className = 'crumbs';
    const parts = [{ t: cfg.rootLabel || levels[0].label, depth: 0 }];
    state.stack.forEach((row, i) => parts.push({ t: levels[i].title(row), depth: i + 1 }));
    if (state.depth >= levels.length && leaf) parts.push({ t: 'المحتوى', depth: levels.length });
    parts.forEach((p, i) => {
      const last = i === parts.length - 1;
      const c = document.createElement('span'); c.className = 'c' + (last ? '' : ' muted'); c.textContent = p.t;
      if (!last) { c.style.cursor = 'pointer'; c.onclick = () => { state.depth = p.depth; state.stack = state.stack.slice(0, p.depth); state.q = ''; draw(); }; }
      el.appendChild(c);
      if (!last) { const s = document.createElement('span'); s.className = 'sep'; s.style.width = '14px'; s.innerHTML = icon('chevronL'); el.appendChild(s); }
    });
    return el;
  }

  async function drawLevel(body) {
    body.innerHTML = '';
    const lvl = levels[state.depth];
    let q = db.from(lvl.table).select('*');
    if (lvl.parentCol && parentId() != null) q = q.eq(lvl.parentCol, parentId());
    if (lvl.order) q = q.order(lvl.order, { ascending: lvl.orderAsc !== false });
    const { data, error } = await q; if (error) throw error;
    let rows = data || [];
    if (state.q && lvl.search) rows = rows.filter((r) => lvl.search.some((k) => String(r[k] || '').toLowerCase().includes(state.q)));

    const parentLbl = state.depth > 0 ? levels[state.depth - 1].title(state.stack[state.depth - 1]) : null;
    const actions = [{ label: 'إضافة ' + (lvl.singular || ''), icon: 'plus', on: () => form(lvl) }];
    if (MEC.importActions) actions.push(...MEC.importActions({
      table: lvl.table, title: lvl.singular, columns: (lvl.fields || []).map((f) => f.name),
      parentCol: lvl.parentCol || null, parentVal: lvl.parentCol ? parentId() : null, parentLabel: parentLbl,
      onDone: draw,
    }));
    const tb = ui.toolbar({
      search: 'بحث في ' + lvl.label + '…', onSearch: (v) => { state.q = v; draw(); },
      actions,
    });
    body.appendChild(tb);

    if (!rows.length) { body.appendChild(ui.emptyState({ icon: 'inbox', title: 'لا توجد عناصر — أضف أول عنصر' })); return; }
    const grid = document.createElement('div'); grid.className = 'tile-grid';
    rows.forEach((r) => {
      const t = document.createElement('div'); t.className = 'tile';
      const img = lvl.thumb && r[lvl.thumb];
      t.innerHTML = `<div class="tile-acts">
          <button class="act-btn" data-e title="تعديل">${icon('edit')}</button>
          <button class="act-btn del" data-d title="حذف">${icon('trash')}</button></div>
        <div class="thumb">${img ? `<img src="${esc(img)}" onerror="this.style.display='none'">` : icon('layers')}</div>
        <div class="nm">${esc(lvl.title(r))}</div>
        <div class="meta">${lvl.meta ? lvl.meta(r) : (state.depth + 1 < levels.length ? 'افتح للداخل' : (leaf ? 'إدارة المحتوى' : ''))}</div>`;
      t.onclick = (e) => { if (!e.target.closest('.tile-acts')) open(r); };
      t.querySelector('[data-e]').onclick = (e) => { e.stopPropagation(); form(lvl, r); };
      t.querySelector('[data-d]').onclick = (e) => { e.stopPropagation(); del(lvl, r); };
      grid.appendChild(t);
    });
    body.appendChild(grid);
  }

  function open(row) { state.stack[state.depth] = row; state.depth++; state.q = ''; if (state.depth >= levels.length && leaf) state.tab = leaf.tabs[0].key; draw(); }

  function form(lvl, row) {
    ui.openForm({
      title: (row ? 'تعديل ' : 'إضافة ') + (lvl.singular || ''), values: row, size: lvl.formSize,
      fields: lvl.fields,
      onSubmit: async (v, close) => {
        if (row) await MEC.try(db.from(lvl.table).update(v).eq('id', row.id), 'تم التعديل');
        else { if (lvl.parentCol && parentId() != null) v[lvl.parentCol] = parentId(); await MEC.try(db.from(lvl.table).insert(v), 'تمت الإضافة'); }
        MEC.log(row ? 'update' : 'create', lvl.table, row ? row.id : null); close(); draw();
      },
    });
  }

  async function del(lvl, row) {
    const ok = await ui.confirm({ danger: true, okLabel: 'حذف نهائي', title: 'حذف', message: `حذف «${lvl.title(row)}» وكل ما يتبعه؟ لا يمكن التراجع.` });
    if (!ok) return;
    try { await delLevel(state.depth, [row.id]); ui.toast('تم الحذف بالكامل', 'success'); MEC.log('delete', lvl.table, row.id); draw(); }
    catch (e) { ui.toast(MEC.humanError(e), 'error'); }
  }

  async function idsIn(table, col, arr) { if (!arr.length) return []; const { data, error } = await db.from(table).select('id').in(col, arr); if (error) throw error; return (data || []).map((x) => x.id); }
  async function delIn(table, col, arr) { if (arr.length) { const { error } = await db.from(table).delete().in(col, arr); if (error) throw error; } }

  async function delLevel(i, ids) {
    if (!ids.length) return;
    if (i + 1 < levels.length) { const childIds = await idsIn(levels[i + 1].table, levels[i + 1].parentCol, ids); await delLevel(i + 1, childIds); }
    if (i === levels.length - 1 && leaf) { for (const t of leaf.tabs) { try { await delIn(t.table, leaf.parentCol, ids); } catch (e) {} } }
    await delIn(levels[i].table, 'id', ids);
  }

  // ── المحتوى الورقي/الفيديو في آخر مستوى ──
  async function drawLeaf(body) {
    body.innerHTML = '';
    const tabs = document.createElement('div'); tabs.className = 'tabs';
    leaf.tabs.forEach((t) => { const el = document.createElement('div'); el.className = 'tab' + (state.tab === t.key ? ' active' : ''); el.textContent = t.label; el.onclick = () => { state.tab = t.key; state.q = ''; draw(); }; tabs.appendChild(el); });
    body.appendChild(tabs);
    const conf = leaf.tabs.find((t) => t.key === state.tab);
    const pid = state.stack[levels.length - 1].id;
    let q = db.from(conf.table).select('*').eq(leaf.parentCol, pid);
    if (conf.order) q = q.order(conf.order, { ascending: true });
    const { data, error } = await q; if (error) throw error;
    let rows = data || [];
    if (state.q) rows = rows.filter((r) => String(r.title || '').toLowerCase().includes(state.q));
    const leafActions = [{ label: 'إضافة', icon: 'plus', on: () => leafForm(conf) }];
    if (MEC.importActions) leafActions.push(...MEC.importActions({
      table: conf.table, title: conf.label, columns: (conf.fields || []).map((f) => f.name),
      parentCol: leaf.parentCol, parentVal: pid, parentLabel: levels[levels.length - 1].title(state.stack[levels.length - 1]),
      onDone: draw,
    }));
    const tb = ui.toolbar({ search: 'بحث…', onSearch: (v) => { state.q = v; draw(); }, actions: leafActions });
    body.appendChild(tb);
    if (!rows.length) { body.appendChild(ui.emptyState({ icon: conf.icon || 'file', title: 'لا يوجد محتوى — أضف أول عنصر' })); return; }
    const acts = [];
    (conf.rowActions || []).forEach((a) => acts.push(a));
    acts.push({ icon: 'edit', title: 'تعديل', on: (r) => leafForm(conf, r) });
    acts.push({ icon: 'trash', cls: 'del', title: 'حذف', on: (r) => leafDel(conf, r) });
    body.appendChild(ui.table({ columns: conf.columns, rows, actions: acts }));
  }
  function leafForm(conf, row) {
    ui.openForm({
      title: (row ? 'تعديل ' : 'إضافة ') + (conf.label || ''), values: row, size: 'lg', fields: conf.fields,
      onSubmit: async (v, close) => {
        if (row) await MEC.try(db.from(conf.table).update(v).eq('id', row.id), 'تم التعديل');
        else { v[leaf.parentCol] = state.stack[levels.length - 1].id; await MEC.try(db.from(conf.table).insert(v), 'تمت الإضافة'); }
        MEC.log(row ? 'update' : 'create', conf.table, row ? row.id : null); close(); draw();
      },
    });
  }
  async function leafDel(conf, row) {
    const ok = await ui.confirm({ danger: true, okLabel: 'حذف', title: 'حذف', message: `حذف «${row.title}»؟` });
    if (!ok) return;
    await MEC.try(db.from(conf.table).delete().eq('id', row.id), 'تم الحذف'); MEC.log('delete', conf.table, row.id); draw();
  }

  return { render };
};
