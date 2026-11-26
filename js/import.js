/* أداة استيراد عامة (CSV / SQL) لأي جدول — مع معاينة قبل الحفظ */
window.MEC = window.MEC || {};
(function () {
  const ui = MEC.ui, esc = MEC.esc, icon = MEC.icon, db = MEC.db;

  // ───── تحويل قيمة CSV لنوعها المناسب (يحافظ على الأرقام ذات الصفر البادئ كنص) ─────
  function coerceCell(v) {
    v = v == null ? '' : String(v).trim();
    if (v === '') return null;
    if (/^true$/i.test(v)) return true;
    if (/^false$/i.test(v)) return false;
    if (/^-?\d+(\.\d+)?$/.test(v) && String(Number(v)) === v) return Number(v); // رقم نظيف فقط
    if ((v[0] === '{' && v.slice(-1) === '}') || (v[0] === '[' && v.slice(-1) === ']')) { try { return JSON.parse(v); } catch (e) {} }
    return v;
  }

  function applyFixed(obj, cfg) {
    if (cfg.parentCol && cfg.parentVal != null) obj[cfg.parentCol] = cfg.parentVal;
    if (cfg.fixed) Object.assign(obj, cfg.fixed);
    // غير المالك: اربط عمود المسؤولية بحسابه (تتطلّبه سياسات الحماية الصارمة، وإلا يُرفَض)
    if (cfg.ownerCol && !(MEC.auth && MEC.auth.can && MEC.auth.can.isAdmin) && MEC.auth.user) obj[cfg.ownerCol] = MEC.auth.user.id;
    return obj;
  }

  // ───── CSV ─────
  function parseCSV(text) {
    const rows = []; let row = [], cur = '', i = 0, inQ = false;
    text = text.replace(/\r\n?/g, '\n');
    while (i < text.length) {
      const c = text[i];
      if (inQ) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i += 2; continue; } inQ = false; i++; continue; } cur += c; i++; continue; }
      if (c === '"') { inQ = true; i++; continue; }
      if (c === ',') { row.push(cur); cur = ''; i++; continue; }
      if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; i++; continue; }
      cur += c; i++;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
  }

  function buildFromCSV(text, cfg) {
    const rows = parseCSV(text);
    if (rows.length < 2) return { payloads: [], errors: ['لا توجد صفوف بيانات (الصف الأول = أسماء الأعمدة)'] };
    const header = rows[0].map((h) => h.trim());
    const errors = [], payloads = [];
    for (let r = 1; r < rows.length; r++) {
      try {
        const obj = {};
        // فقط الخلايا الموجودة فعلاً — الأعمدة المحذوفة/الفارغة تترك القيمة الافتراضية بالقاعدة
        header.forEach((h, i) => { if (h && i < rows[r].length) { const val = coerceCell(rows[r][i]); if (val !== null) obj[h] = val; } });
        if (!Object.keys(obj).length) throw new Error('صف فارغ');
        payloads.push(applyFixed(obj, cfg));
      } catch (e) { errors.push('سطر ' + (r + 1) + ': ' + e.message); }
    }
    return { payloads, errors };
  }

  // ───── SQL (INSERT فقط، مقيّد بالجدول الهدف) ─────
  function splitStatements(s) {
    const out = []; let inQ = false, cur = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inQ) { if (c === "'") { if (s[i + 1] === "'") { cur += "''"; i++; continue; } inQ = false; } cur += c; continue; }
      if (c === "'") { inQ = true; cur += c; continue; }
      if (c === ';') { if (cur.trim()) out.push(cur); cur = ''; continue; }
      cur += c;
    }
    if (cur.trim()) out.push(cur);
    return out;
  }
  function splitTopLevel(s, sep) {
    const out = []; let depth = 0, inQ = false, cur = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inQ) { if (c === "'") { if (s[i + 1] === "'") { cur += "''"; i++; continue; } inQ = false; } cur += c; continue; }
      if (c === "'") { inQ = true; cur += c; continue; }
      if (c === '(' || c === '[' || c === '{') depth++;
      if (c === ')' || c === ']' || c === '}') depth--;
      if (depth === 0 && c === sep) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    out.push(cur);   // ادفع القيمة الأخيرة حتى لو فارغة (تطابق عدد الأعمدة)
    return out;
  }
  function splitTuples(s) {
    const out = []; let depth = 0, inQ = false, cur = '', started = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inQ) { if (c === "'") { if (s[i + 1] === "'") { cur += "''"; i++; continue; } inQ = false; } cur += c; continue; }
      if (c === "'") { inQ = true; cur += c; continue; }
      if (c === '(') { depth++; if (depth === 1) { started = true; cur = ''; continue; } }
      if (c === ')') { depth--; if (depth === 0) { out.push(cur); started = false; continue; } }
      if (started) cur += c;
    }
    return out;
  }
  function coerceSQL(v) {
    v = v.trim();
    if (/^null$/i.test(v)) return null;
    if (/^true$/i.test(v)) return true;
    if (/^false$/i.test(v)) return false;
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    if (v[0] === "'") { let s = v.slice(1, v.lastIndexOf("'")).replace(/''/g, "'"); const t = s.trim(); if ((t.startsWith('[') && t.endsWith(']')) || (t.startsWith('{') && t.endsWith('}'))) { try { return JSON.parse(t); } catch (e) {} } return s; }
    if (/^array\s*\[/i.test(v)) { const inner = v.slice(v.indexOf('[') + 1, v.lastIndexOf(']')); return splitTopLevel(inner, ',').map((x) => coerceSQL(x)); }
    if ((v.startsWith('[') && v.endsWith(']')) || (v.startsWith('{') && v.endsWith('}'))) { try { return JSON.parse(v); } catch (e) {} }
    return v;
  }
  function buildFromSQL(text, cfg) {
    const errors = [], payloads = [];
    const re = /insert\s+into\s+([a-z0-9_."]+)\s*\(([^)]*)\)\s*values\s*([\s\S]+)$/i;
    let found = false;
    splitStatements(text).forEach((stmt) => {
      const m = stmt.match(re); if (!m) return; found = true;
      const tbl = m[1].replace(/"/g, '').replace(/^public\./i, '').toLowerCase();
      if (tbl !== cfg.table.toLowerCase()) { errors.push('تجاهل INSERT لجدول غير متوقّع: ' + m[1]); return; }
      const cols = m[2].split(',').map((c) => c.trim().replace(/"/g, ''));
      const tuples = splitTuples(m[3]);
      if (!tuples.length) { errors.push('تعذّر تحليل قيم INSERT (تحقّق من التنسيق)'); return; }
      tuples.forEach((tp, ti) => {
        try {
          const vals = splitTopLevel(tp, ',').map(coerceSQL);
          if (vals.length !== cols.length) throw new Error('عدد القيم لا يطابق الأعمدة');
          const obj = {}; cols.forEach((c, i) => { obj[c] = vals[i]; });
          payloads.push(applyFixed(obj, cfg));
        } catch (e) { errors.push('تسلسل ' + (ti + 1) + ': ' + e.message); }
      });
    });
    if (!found) errors.push('لم يُعثر على عبارات INSERT صالحة');
    return { payloads, errors };
  }

  // ───── النافذة ─────
  function openImport(cfg, kind) {
    const wrap = document.createElement('div');
    const colsHint = (cfg.columns && cfg.columns.length) ? cfg.columns.join(', ') : 'أسماء أعمدة الجدول';
    const linkNote = cfg.parentLabel ? ` وسيُربط تلقائياً بـ«${esc(cfg.parentLabel)}».` : '';
    const tip = kind === 'csv'
      ? `الصق CSV أو ارفع ملفاً. الصف الأول = أسماء الأعمدة. الأعمدة المتاحة: <b>${esc(colsHint)}</b>.${linkNote}`
      : `الصق عبارات <b>INSERT</b> لجدول <b>${esc(cfg.table)}</b> فقط — تظهر معاينة قبل الحفظ.${linkNote}`;
    wrap.innerHTML = `<div class="muted" style="font-weight:700;line-height:1.9;font-size:13px;margin-bottom:10px">${tip}</div>
      ${kind === 'csv' ? `<input type="file" accept=".csv,text/csv" id="imp-file" class="input" style="height:auto;padding:8px;margin-bottom:10px">` : ''}
      <textarea class="textarea" id="imp-text" style="min-height:150px;font-family:monospace;font-size:12.5px" placeholder="${kind === 'csv' ? (cfg.columns ? cfg.columns.join(',') + ' …' : 'col1,col2,col3 …') : 'INSERT INTO ' + esc(cfg.table) + ' (...) VALUES (...);'}"></textarea>
      <div id="imp-preview" style="margin-top:12px"></div>`;
    const foot = document.createElement('div'); foot.style.cssText = 'display:flex;gap:10px;width:100%;flex-wrap:wrap';
    foot.innerHTML = `${kind === 'csv' && cfg.columns ? `<button class="btn btn-ghost" data-tpl>${icon('download')}قالب</button>` : ''}
      <button class="btn btn-ghost" data-parse>${icon('eye')}معاينة</button>
      <button class="btn btn-primary" data-imp disabled>${icon('upload')}استيراد</button>
      <button class="btn btn-ghost" data-c>إلغاء</button>`;
    const { close } = ui.modal({ title: (kind === 'csv' ? 'استيراد CSV — ' : 'استيراد SQL — ') + (cfg.title || cfg.table), body: wrap, footer: foot, size: 'lg' });
    foot.querySelector('[data-c]').onclick = close;
    if (foot.querySelector('[data-tpl]')) foot.querySelector('[data-tpl]').onclick = () => downloadTemplate(cfg);
    const fileInp = wrap.querySelector('#imp-file');
    if (fileInp) fileInp.onchange = () => { const f = fileInp.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => { wrap.querySelector('#imp-text').value = rd.result; }; rd.readAsText(f, 'utf-8'); };

    let parsed = null;
    foot.querySelector('[data-parse]').onclick = () => {
      const text = wrap.querySelector('#imp-text').value.trim();
      if (!text) { ui.toast('الصق المحتوى أو ارفع ملفاً', 'error'); return; }
      try { parsed = kind === 'csv' ? buildFromCSV(text, cfg) : buildFromSQL(text, cfg); }
      catch (e) { ui.toast('تعذّر التحليل: ' + e.message, 'error'); return; }
      renderPreview(parsed, wrap.querySelector('#imp-preview'), foot.querySelector('[data-imp]'));
    };
    foot.querySelector('[data-imp]').onclick = async () => {
      if (!parsed || !parsed.payloads.length) return;
      const btn = foot.querySelector('[data-imp]'); btn.disabled = true; btn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px"></span> جارٍ الاستيراد';
      try {
        await MEC.try(db.from(cfg.table).insert(parsed.payloads), 'تم استيراد ' + parsed.payloads.length + ' صف');
        MEC.log('import', cfg.table, cfg.parentVal != null ? cfg.parentVal : null, { count: parsed.payloads.length });
        close(); if (cfg.onDone) cfg.onDone();
      } catch (e) { btn.disabled = false; btn.innerHTML = `${icon('upload')}استيراد`; }
    };
  }

  function renderPreview(parsed, host, impBtn) {
    host.innerHTML = '';
    const okN = parsed.payloads.length, errN = parsed.errors.length;
    const sum = document.createElement('div'); sum.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px';
    sum.innerHTML = `${ui.badge(okN + ' جاهز للاستيراد', 'green')} ${errN ? ui.badge(errN + ' خطأ/تجاهل', 'red') : ''}`;
    host.appendChild(sum);
    if (errN) { const e = document.createElement('div'); e.style.cssText = 'font-size:12px;font-weight:700;color:var(--danger);max-height:110px;overflow:auto;margin-bottom:10px'; e.innerHTML = parsed.errors.map((x) => esc(x)).join('<br>'); host.appendChild(e); }
    if (okN) {
      const keys = [...new Set(parsed.payloads.slice(0, 50).flatMap((p) => Object.keys(p)))].slice(0, 8);
      const cell = (v) => v == null ? '—' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
      host.appendChild(ui.table({
        columns: keys.map((k) => ({ key: k, label: k, render: (r) => esc(cell(r[k]).slice(0, 60)) })),
        rows: parsed.payloads.slice(0, 20),
      }));
      if (okN > 20) { const m = document.createElement('div'); m.className = 'muted'; m.style.cssText = 'font-size:12px;font-weight:700;margin-top:6px'; m.textContent = '… و' + (okN - 20) + ' صف إضافي'; host.appendChild(m); }
    }
    impBtn.disabled = okN === 0;
  }

  function downloadTemplate(cfg) {
    const header = (cfg.columns || []).join(',');
    const blob = new Blob(['﻿' + header + '\n'], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = cfg.table + '_template.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ───── واجهة عامة ─────
  MEC.openImport = openImport;
  // يرجّع أزرار شريط الأدوات (CSV + SQL) — تُمرَّر لـ ui.toolbar({actions:[...]})
  MEC.importActions = function (cfg) {
    return [
      { label: 'CSV', icon: 'upload', cls: 'btn-ghost', on: () => openImport(cfg, 'csv') },
      { label: 'SQL', icon: 'upload', cls: 'btn-ghost', on: () => openImport(cfg, 'sql') },
    ];
  };
})();
