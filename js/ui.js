/* مكوّنات الواجهة المشتركة: توست، نوافذ، نماذج، جداول، حالات */
window.MEC = window.MEC || {};
MEC.ui = (function () {
  const icon = MEC.icon;
  const esc = MEC.esc;

  // ───────── التوست ─────────
  function toast(msg, type = 'info', ms = 3200) {
    let host = document.getElementById('toasts');
    if (!host) { host = document.createElement('div'); host.id = 'toasts'; document.body.appendChild(host); }
    const ic = { success: 'checkCircle', error: 'alert', info: 'bell' }[type] || 'bell';
    const col = { success: 'var(--success)', error: 'var(--danger)', info: 'var(--info)' }[type] || 'var(--brand)';
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.innerHTML = `<span style="color:${col}">${icon(ic)}</span><span>${esc(msg)}</span>`;
    host.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(-30px)'; el.style.transition = '.3s'; setTimeout(() => el.remove(), 300); }, ms);
  }

  // ───────── النافذة المنبثقة ─────────
  function modal({ title, body, footer, size }) {
    const back = document.createElement('div');
    back.className = 'modal-back';
    const m = document.createElement('div');
    m.className = 'modal' + (size === 'lg' ? ' lg' : '');
    m.innerHTML = `
      <div class="modal-head">
        <div class="t">${esc(title || '')}</div>
        <button class="icon-btn x" title="إغلاق">${icon('x')}</button>
      </div>
      <div class="modal-body"></div>
      ${footer ? '<div class="modal-foot"></div>' : ''}`;
    m.querySelector('.modal-body').append(body instanceof Node ? body : document.createRange().createContextualFragment(body || ''));
    if (footer) m.querySelector('.modal-foot').append(footer instanceof Node ? footer : document.createRange().createContextualFragment(footer));
    back.appendChild(m);
    document.body.appendChild(back);
    const close = () => { back.style.opacity = '0'; back.style.transition = '.2s'; setTimeout(() => back.remove(), 200); };
    m.querySelector('.x').onclick = close;
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    document.addEventListener('keydown', function onEsc(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onEsc); } });
    return { el: m, back, close };
  }

  // ───────── تأكيد ─────────
  function confirm({ title, message, danger, okLabel }) {
    return new Promise((resolve) => {
      const foot = document.createElement('div');
      foot.style.cssText = 'display:flex;gap:10px;justify-content:flex-start;width:100%';
      foot.innerHTML = `<button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okLabel || 'تأكيد')}</button>
                        <button class="btn btn-ghost" data-cancel>إلغاء</button>`;
      const { close } = modal({
        title: title || 'تأكيد',
        body: `<div style="font-weight:600;color:var(--text-2);line-height:1.7">${esc(message || '')}</div>`,
        footer: foot,
      });
      foot.querySelector('[data-ok]').onclick = () => { close(); resolve(true); };
      foot.querySelector('[data-cancel]').onclick = () => { close(); resolve(false); };
    });
  }

  // ───────── الأرقام: نقبل ٠-٩ و۰-۹ والفواصل العربية ─────────
  // حقل type=number بالمتصفح كان يمسح الأرقام العربية بصمت، فيصير الحقل الاختياري
  // null (مثلاً «مدة التفعيل» ⇒ أكواد مدى الحياة). صار حقل نص بلوحة أرقام، ومنحوّل:
  // ٠-٩ و۰-۹ ← 0-9، «٫» ← «.»، ومنشيل «٬» و«,» والمسافات وعلامات الاتجاه.
  const INVISIBLE = /[\s\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
  function latinDigits(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
      .replace(/\u066B/g, '.')
      .replace(/\u2212/g, '-')
      .replace(/[\u066C,]/g, '')
      .replace(INVISIBLE, '');
  }
  // فاضي ⇒ null، ونص مو رقم ⇒ NaN (حتى ما ينحفظ فاضي بصمت)
  function parseNum(s) {
    const t = latinDigits(s);
    if (t === '') return null;
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
    return Number(t);
  }
  // أول حقل رقم مكتوب فيه شي مو رقم (أو null)
  function badNumberField(form, fields) {
    return fields.find((f) => f.type === 'number' && form.elements[f.name] && Number.isNaN(parseNum(form.elements[f.name].value)));
  }

  // ───────── بناء حقل نموذج ─────────
  function fieldHTML(f, val) {
    const v = val != null ? val : (f.value != null ? f.value : '');
    const req = f.required ? 'required' : '';
    let control = '';
    if (f.type === 'textarea') {
      control = `<textarea class="textarea" name="${f.name}" ${req} placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea>`;
    } else if (f.type === 'select') {
      const opts = (f.options || []).map((o) => {
        const ov = typeof o === 'object' ? o.value : o;
        const ol = typeof o === 'object' ? o.label : o;
        return `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ol)}</option>`;
      }).join('');
      control = `<select class="select" name="${f.name}" ${req}>${f.placeholder ? `<option value="">${esc(f.placeholder)}</option>` : ''}${opts}</select>`;
    } else if (f.type === 'checkbox') {
      control = `<label class="row" style="cursor:pointer;font-weight:700"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--brand)"> ${esc(f.checkboxLabel || '')}</label>`;
    } else if (f.type === 'multiselect') {
      const sel = Array.isArray(v) ? v.map(String) : [];
      const optVals = new Set((f.options || []).map((o) => String(typeof o === 'object' ? o.value : o)));
      const opts = (f.options || []).map((o) => {
        const ov = typeof o === 'object' ? o.value : o;
        const ol = typeof o === 'object' ? o.label : o;
        const on = sel.includes(String(ov));
        return `<label class="ms-chip"><input type="checkbox" name="${f.name}" value="${esc(ov)}" ${on ? 'checked' : ''}> ${esc(ol)}</label>`;
      }).join('');
      // احتفظ بالقيم المختارة غير الظاهرة بالخيارات (مثل مسؤول لا يراه المستخدم) حتى لا تُمحى عند الحفظ
      const extra = sel.filter((x) => !optVals.has(x)).map((x) => `<label class="ms-chip"><input type="checkbox" name="${f.name}" value="${esc(x)}" checked> ${esc(MEC.staffName ? MEC.staffName(x) : x)}</label>`).join('');
      control = `<div class="ms-wrap">${opts}${extra}${(!opts && !extra) ? '<span class="muted" style="font-size:13px;font-weight:700">لا خيارات متاحة</span>' : ''}</div>`;
    } else if (f.type === 'number') {
      control = `<input class="input" type="text" inputmode="decimal" dir="ltr" style="text-align:right" data-num name="${f.name}" value="${esc(v)}" ${req} placeholder="${esc(f.placeholder || '')}">`;
    } else {
      const t = f.type || 'text';
      control = `<input class="input" type="${t}" name="${f.name}" value="${esc(v)}" ${req} placeholder="${esc(f.placeholder || '')}">`;
    }
    return `<div class="field ${f.full ? 'full' : ''}">
      ${f.type !== 'checkbox' ? `<label>${esc(f.label)} ${f.required ? '<span style="color:var(--danger)">*</span>' : ''}</label>` : ''}
      ${control}
      ${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}
    </div>`;
  }

  function buildForm(fields, values) {
    const form = document.createElement('form');
    form.className = 'form-grid';
    form.innerHTML = fields.map((f) => fieldHTML(f, values ? values[f.name] : undefined)).join('');
    // حقول الأرقام: الرقم العربي بيتحوّل لاتيني أثناء الكتابة والمؤشّر بيضل بمكانه
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (!el || !el.hasAttribute || !el.hasAttribute('data-num') || e.isComposing) return;
      const out = latinDigits(el.value);
      if (out === el.value) return;
      const caret = latinDigits(el.value.slice(0, el.selectionStart || 0)).length;
      el.value = out;
      try { el.setSelectionRange(caret, caret); } catch (_) {}
    });
    form.getValues = () => {
      const bad = badNumberField(form, fields);
      if (bad) {
        toast('اكتب رقماً صحيحاً بالحقل: ' + bad.label, 'error');
        form.elements[bad.name].focus();
        throw new Error('invalid number: ' + bad.name);
      }
      const out = {};
      fields.forEach((f) => {
        if (f.type === 'multiselect') {
          out[f.name] = Array.from(form.querySelectorAll(`input[name="${f.name}"]:checked`)).map((e) => e.value);
          return;
        }
        const el = form.elements[f.name];
        if (!el) return;
        if (f.type === 'checkbox') out[f.name] = el.checked;
        else if (f.type === 'number') out[f.name] = parseNum(el.value);
        else out[f.name] = el.value === '' ? null : el.value;
      });
      return out;
    };
    return form;
  }

  // نافذة بنموذج كامل + زر حفظ
  function openForm({ title, fields, values, submitLabel, onSubmit, size }) {
    const form = buildForm(fields, values);
    const foot = document.createElement('div');
    foot.style.cssText = 'display:flex;gap:10px;width:100%';
    foot.innerHTML = `<button class="btn btn-primary" data-save>${icon('save')}${esc(submitLabel || 'حفظ')}</button>
                      <button class="btn btn-ghost" data-cancel>إلغاء</button>`;
    const { close } = modal({ title, body: form, footer: foot, size });
    const saveBtn = foot.querySelector('[data-save]');
    foot.querySelector('[data-cancel]').onclick = close;
    const submit = async () => {
      // تحقق بسيط من الحقول المطلوبة
      for (const f of fields) {
        if (f.required) {
          const el = form.elements[f.name];
          const empty = el && (f.type === 'number' ? latinDigits(el.value) === '' : (el.value === '' || el.value == null));
          if (empty) { toast('أكمل الحقل: ' + f.label, 'error'); el.focus(); return; }
        }
      }
      const bad = badNumberField(form, fields);
      if (bad) { toast('اكتب رقماً صحيحاً بالحقل: ' + bad.label, 'error'); form.elements[bad.name].focus(); return; }
      saveBtn.disabled = true; saveBtn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px"></span> جارٍ الحفظ';
      try {
        await onSubmit(form.getValues(), close);
      } catch (e) {
        saveBtn.disabled = false; saveBtn.innerHTML = `${icon('save')}${esc(submitLabel || 'حفظ')}`;
      }
    };
    saveBtn.onclick = submit;
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    return { form, close };
  }

  // ───────── الجدول ─────────
  // columns: [{key, label, render?(row), width?, align?}]
  // actions: [{icon, title, cls, on(row)}]
  function table({ columns, rows, actions, empty }) {
    if (!rows || !rows.length) {
      return emptyState(empty || { title: 'لا توجد بيانات بعد' });
    }
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    const ths = columns.map((c) => `<th style="${c.width ? 'width:' + c.width + ';' : ''}${c.align ? 'text-align:' + c.align : ''}">${esc(c.label)}</th>`).join('');
    const actTh = actions && actions.length ? '<th style="width:1%">إجراءات</th>' : '';
    const body = rows.map((r, i) => {
      const tds = columns.map((c) => {
        const content = c.render ? c.render(r, i) : esc(r[c.key]);
        return `<td data-label="${esc(c.label || '')}" style="${c.align ? 'text-align:' + c.align : ''}">${content}</td>`;
      }).join('');
      const actTd = actions && actions.length
        ? `<td data-label="إجراءات"><div class="row-actions">${actions.map((a, ai) => `<button class="act-btn ${a.cls || ''}" data-act="${ai}" data-row="${i}" title="${esc(a.title || '')}">${icon(a.icon)}</button>`).join('')}</div></td>`
        : '';
      return `<tr>${tds}${actTd}</tr>`;
    }).join('');
    wrap.innerHTML = `<table class="tbl"><thead><tr>${ths}${actTh}</tr></thead><tbody>${body}</tbody></table>`;
    if (actions && actions.length) {
      wrap.querySelectorAll('[data-act]').forEach((btn) => {
        btn.onclick = () => {
          const a = actions[+btn.dataset.act];
          const row = rows[+btn.dataset.row];
          a.on(row);
        };
      });
    }
    return wrap;
  }

  function badge(text, color) { return `<span class="badge ${color || 'gray'}">${esc(text)}</span>`; }

  function emptyState({ icon: ic, title, sub, actionLabel, onAction }) {
    const el = document.createElement('div');
    el.className = 'empty';
    el.innerHTML = `<div class="e-ico">${icon(ic || 'inbox')}</div>
      <div class="t">${esc(title || 'لا توجد بيانات')}</div>
      ${sub ? `<div class="s">${esc(sub)}</div>` : ''}
      ${actionLabel ? `<div style="margin-top:18px"><button class="btn btn-primary" data-a>${icon('plus')}${esc(actionLabel)}</button></div>` : ''}`;
    if (actionLabel && onAction) el.querySelector('[data-a]').onclick = onAction;
    return el;
  }

  function loading(host) {
    const el = document.createElement('div');
    el.className = 'loading-full';
    el.innerHTML = '<div class="spinner"></div>';
    if (host) { host.innerHTML = ''; host.appendChild(el); }
    return el;
  }

  function countUp(el, to, opts = {}) {
    const dur = opts.dur || 900;
    const isMoney = opts.money;
    const start = performance.now();
    const from = 0;
    function tick(now) {
      const p = Math.min(1, (now - start) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      const v = Math.round(from + (to - from) * e);
      el.textContent = isMoney ? (opts.short ? MEC.fmt.moneyShort(v, opts.cur) : MEC.fmt.money(v, opts.cur)) : MEC.fmt.num(v);
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  // عنوان قسم + زر إجراء
  function toolbar({ search, onSearch, actions }) {
    const el = document.createElement('div');
    el.className = 'toolbar';
    let html = '';
    if (search) html += `<div class="search-box">${icon('search')}<input type="text" placeholder="${esc(search)}"></div>`;
    html += '<div class="spacer"></div>';
    el.innerHTML = html;
    (actions || []).forEach((a) => {
      const b = document.createElement('button');
      b.className = 'btn ' + (a.cls || 'btn-primary');
      b.innerHTML = (a.icon ? icon(a.icon) : '') + esc(a.label);
      b.onclick = a.on;
      el.appendChild(b);
    });
    if (search && onSearch) {
      const inp = el.querySelector('input');
      let t;
      inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => onSearch(inp.value.trim().toLowerCase()), 180); });
    }
    return el;
  }

  return { toast, modal, confirm, openForm, buildForm, table, badge, emptyState, loading, countUp, toolbar, latinDigits, parseNum };
})();
