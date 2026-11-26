/* محرّر أسئلة النماذج — يفتح من أي اختبار */
window.MEC = window.MEC || {};
(function () {
  const db = MEC.db, ui = MEC.ui, esc = MEC.esc, icon = MEC.icon;

  // اختبارات الجامعة: جدول quiz_questions (خيارات نصية بسيطة)
  MEC.openQuizQuestions = function (quiz) {
    manage({ title: 'أسئلة: ' + (quiz.title || ''), table: 'quiz_questions', parentCol: 'quiz_id', parentVal: quiz.id, variant: 'simple' });
  };
  // اختبارات المدرسة/البكلوريا: جدول bac_quiz (اختياري/مقالي)
  MEC.openBacQuestions = function (exam) {
    manage({ title: 'أسئلة: ' + (exam.title || ''), table: 'bac_quiz', parentCol: 'exam_id', parentVal: exam.id, variant: 'bac' });
  };

  function manage(cfg) {
    const isBac = cfg.variant === 'bac';
    const PARENT = isBac ? { table: 'bac_curriculum_quizzes', col: 'questions' } : { table: 'quizzes', col: 'question_count' };
    const body = document.createElement('div');
    ui.modal({ title: cfg.title, body, size: 'lg' });
    loadList();

    async function loadList() {
      ui.loading(body);
      let q = db.from(cfg.table).select('*').eq(cfg.parentCol, cfg.parentVal);
      q = cfg.variant === 'bac' ? q.order('created_at', { ascending: true }) : q.order('id', { ascending: true });
      const { data, error } = await q;
      body.innerHTML = '';
      if (error) { body.appendChild(ui.emptyState({ icon: 'alert', title: 'تعذّر التحميل', sub: MEC.humanError(error) })); return; }
      const rows = data || [];
      const tb = ui.toolbar({ actions: [
        { label: 'إضافة سؤال', icon: 'plus', on: () => qForm() },
        { label: 'استيراد CSV', icon: 'upload', cls: 'btn-ghost', on: () => importDialog('csv') },
        { label: 'استيراد SQL', icon: 'upload', cls: 'btn-ghost', on: () => importDialog('sql') },
        { label: 'قالب CSV', icon: 'download', cls: 'btn-ghost', on: () => downloadTemplate() },
      ] });
      body.appendChild(tb);
      const info = document.createElement('div'); info.className = 'muted'; info.style.cssText = 'font-weight:700;font-size:12.5px;margin-bottom:10px';
      info.textContent = rows.length + ' سؤال';
      body.appendChild(info);
      if (!rows.length) { body.appendChild(ui.emptyState({ icon: 'quiz', title: 'لا توجد أسئلة — أضف أول سؤال' })); return; }
      const list = document.createElement('div'); list.className = 'col';
      rows.forEach((r, i) => list.appendChild(qCard(r, i)));
      body.appendChild(list);
    }

    function getText(r) { return cfg.variant === 'bac' ? (r.prompt_text || '') : (r.question || ''); }
    function getType(r) { return cfg.variant === 'bac' ? (r.type || 'mcq') : 'mcq'; }
    function getOptions(r) {
      const o = r.options || [];
      return (Array.isArray(o) ? o : []).map((x) => (typeof x === 'string' ? x : (x && x.text) || ''));
    }

    function qCard(r, i) {
      const el = document.createElement('div'); el.className = 'card pad';
      const type = getType(r);
      const opts = getOptions(r);
      let inner = `<div class="row" style="align-items:flex-start">
        <div style="flex:1">
          <div class="row" style="gap:8px;margin-bottom:6px">${ui.badge('سؤال ' + (i + 1), 'brand')}${type === 'essay' ? ui.badge('مقالي', 'violet') : ui.badge('اختياري', 'blue')}${cfg.variant === 'bac' && r.max_score ? `<span class="muted" style="font-size:12px">${r.max_score} علامة</span>` : ''}</div>
          <div style="font-weight:800;line-height:1.6">${esc(getText(r)) || '<span class="muted">بدون نص</span>'}</div>`;
      if (type !== 'essay' && opts.length) {
        inner += '<div class="col" style="gap:5px;margin-top:8px">' + opts.map((o, idx) => `<div class="row" style="gap:8px"><span style="color:${idx === r.correct_index ? 'var(--success)' : 'var(--muted)'}">${icon(idx === r.correct_index ? 'checkCircle' : 'quiz')}</span><span style="font-weight:${idx === r.correct_index ? 800 : 600};color:${idx === r.correct_index ? 'var(--success)' : 'var(--text-2)'}">${esc(o)}</span></div>`).join('') + '</div>';
      }
      inner += `</div><div class="row-actions"><button class="act-btn" data-e title="تعديل">${icon('edit')}</button><button class="act-btn del" data-d title="حذف">${icon('trash')}</button></div></div>`;
      el.innerHTML = inner;
      el.querySelector('[data-e]').onclick = () => qForm(r);
      el.querySelector('[data-d]').onclick = async () => {
        const ok = await ui.confirm({ danger: true, title: 'حذف سؤال', message: 'حذف هذا السؤال؟' });
        if (!ok) return;
        await MEC.try(db.from(cfg.table).delete().eq('id', r.id), 'تم الحذف'); MEC.log('delete', cfg.table, r.id); loadList();
      };
      return el;
    }

    // نموذج إضافة/تعديل سؤال
    function qForm(row) {
      const isBac = cfg.variant === 'bac';
      const wrap = document.createElement('div');
      const opts = row ? getOptions(row) : ['', '', '', ''];
      let correct = row && row.correct_index != null ? row.correct_index : 0;
      let type = getType(row || {});

      wrap.innerHTML = `
        ${isBac ? `<div class="field"><label>نوع السؤال</label>
          <select class="select" id="q-type"><option value="mcq" ${type === 'mcq' ? 'selected' : ''}>اختياري</option><option value="essay" ${type === 'essay' ? 'selected' : ''}>مقالي</option></select></div>` : ''}
        <div class="field"><label>نص السؤال <span style="color:var(--danger)">*</span></label>
          <textarea class="textarea" id="q-text" placeholder="اكتب السؤال…">${esc(getText(row || {}))}</textarea></div>
        <div class="field"><label>رابط صورة (اختياري)</label>
          <input class="input" id="q-img" value="${esc(row ? (isBac ? (row.prompt_image || '') : (row.image || '')) : '')}"></div>
        <div id="q-opts-wrap">
          <label style="font-weight:800;font-size:13px;display:block;margin-bottom:8px">الخيارات <span class="muted" style="font-weight:600">(اختر الإجابة الصحيحة)</span></label>
          <div id="q-opts" class="col" style="gap:8px"></div>
          <button type="button" class="btn btn-ghost btn-sm" id="q-add-opt" style="margin-top:8px">${icon('plus')}إضافة خيار</button>
        </div>
        ${isBac ? `<div class="field" style="margin-top:14px"><label>العلامة القصوى</label><input class="input" type="number" id="q-score" value="${row && row.max_score != null ? row.max_score : 10}"></div>` : ''}
        <div class="field"><label>تلميح (اختياري)</label><input class="input" id="q-hint" value="${esc((row && row.hint) || '')}"></div>`;

      const optsBox = wrap.querySelector('#q-opts');
      function renderOpts() {
        optsBox.innerHTML = '';
        opts.forEach((o, idx) => {
          const r = document.createElement('div'); r.className = 'row'; r.style.gap = '8px';
          r.innerHTML = `<input type="radio" name="q-correct" ${idx === correct ? 'checked' : ''} title="الإجابة الصحيحة" style="width:18px;height:18px;accent-color:var(--success);cursor:pointer">
            <input class="input" data-opt="${idx}" value="${esc(o)}" placeholder="الخيار ${idx + 1}" style="flex:1">
            <button type="button" class="act-btn del" data-rm="${idx}" title="حذف">${icon('x')}</button>`;
          r.querySelector('[type=radio]').onchange = () => { correct = idx; };
          r.querySelector('[data-opt]').oninput = (e) => { opts[idx] = e.target.value; };
          r.querySelector('[data-rm]').onclick = () => { if (opts.length <= 2) { ui.toast('سؤالان على الأقل', 'info'); return; } opts.splice(idx, 1); if (correct >= opts.length) correct = 0; renderOpts(); };
          optsBox.appendChild(r);
        });
      }
      renderOpts();
      wrap.querySelector('#q-add-opt').onclick = () => { opts.push(''); renderOpts(); };

      // إظهار/إخفاء الخيارات حسب النوع (bac)
      const optsWrap = wrap.querySelector('#q-opts-wrap');
      function syncType() { if (isBac && type === 'essay') optsWrap.style.display = 'none'; else optsWrap.style.display = ''; }
      syncType();
      if (isBac) wrap.querySelector('#q-type').onchange = (e) => { type = e.target.value; syncType(); };

      const foot = document.createElement('div'); foot.style.cssText = 'display:flex;gap:10px;width:100%';
      foot.innerHTML = `<button class="btn btn-primary" data-save>${icon('save')}حفظ السؤال</button><button class="btn btn-ghost" data-cancel>إلغاء</button>`;
      const { close } = ui.modal({ title: row ? 'تعديل سؤال' : 'سؤال جديد', body: wrap, footer: foot, size: 'lg' });
      foot.querySelector('[data-cancel]').onclick = close;
      foot.querySelector('[data-save]').onclick = async () => {
        const text = wrap.querySelector('#q-text').value.trim();
        if (!text) { ui.toast('اكتب نص السؤال', 'error'); return; }
        const img = wrap.querySelector('#q-img').value.trim() || null;
        const hint = wrap.querySelector('#q-hint').value.trim() || null;
        const cleanOpts = opts.map((o) => (o || '').trim()).filter((o) => o !== '');

        let payload;
        if (isBac) {
          payload = { exam_id: cfg.parentVal, type, prompt_text: text, prompt_image: img, hint, max_score: Number(wrap.querySelector('#q-score').value) || 10 };
          if (type === 'mcq') {
            if (cleanOpts.length < 2) { ui.toast('أضف خيارين على الأقل', 'error'); return; }
            payload.options = opts.map((o) => ({ text: (o || '').trim() })).filter((o) => o.text !== '');
            payload.correct_index = correct;
          } else { payload.options = []; payload.correct_index = null; }
          if (!row) payload.created_at = new Date().toISOString();
        } else {
          if (cleanOpts.length < 2) { ui.toast('أضف خيارين على الأقل', 'error'); return; }
          payload = { quiz_id: cfg.parentVal, question: text, options: opts.map((o) => (o || '').trim()).filter((o) => o !== ''), correct_index: correct, image: img, hint };
        }

        const btn = foot.querySelector('[data-save]'); btn.disabled = true; btn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px"></span> حفظ';
        try {
          if (row) { await MEC.try(db.from(cfg.table).update(payload).eq('id', row.id), 'تم الحفظ'); MEC.log('update', cfg.table, row.id); }
          else { await MEC.try(db.from(cfg.table).insert(payload), 'تمت إضافة السؤال'); MEC.log('create', cfg.table); }
          close(); loadList();
        } catch (e) { btn.disabled = false; btn.innerHTML = `${icon('save')}حفظ السؤال`; }
      };
    }

    // ═══════════ الاستيراد (CSV / SQL) ═══════════
    function importDialog(kind) {
      const wrap = document.createElement('div');
      const cols = isBac ? 'type, prompt_text, option1..N, correct, max_score, image, hint' : 'question, option1..N, correct, image, hint';
      const tip = kind === 'csv'
        ? `الصق محتوى CSV أو ارفع ملفاً. الأعمدة: <b>${cols}</b>. «correct» = رقم الإجابة الصحيحة (1، 2، 3…) أو حرف (A، B، C).`
        : `الصق عبارات INSERT لجدول <b>${esc(cfg.table)}</b> فقط. تُربط كل الأسئلة بهذا الاختبار تلقائياً، وتظهر معاينة قبل الحفظ.`;
      wrap.innerHTML = `<div class="muted" style="font-weight:700;line-height:1.9;font-size:13px;margin-bottom:10px">${tip}</div>
        ${kind === 'csv' ? `<input type="file" accept=".csv,text/csv" id="imp-file" class="input" style="height:auto;padding:8px;margin-bottom:10px">` : ''}
        <textarea class="textarea" id="imp-text" style="min-height:150px;font-family:monospace;font-size:12.5px" placeholder="${kind === 'csv' ? 'question,option1,option2,correct …' : 'INSERT INTO ' + esc(cfg.table) + ' (...) VALUES (...);'}"></textarea>
        <div id="imp-preview" style="margin-top:12px"></div>`;
      const foot = document.createElement('div'); foot.style.cssText = 'display:flex;gap:10px;width:100%';
      foot.innerHTML = `<button class="btn btn-ghost" data-parse>${icon('eye')}معاينة</button><button class="btn btn-primary" data-imp disabled>${icon('upload')}استيراد</button><button class="btn btn-ghost" data-c>إلغاء</button>`;
      const { close } = ui.modal({ title: kind === 'csv' ? 'استيراد أسئلة (CSV)' : 'استيراد أسئلة (SQL)', body: wrap, footer: foot, size: 'lg' });
      foot.querySelector('[data-c]').onclick = close;
      const fileInp = wrap.querySelector('#imp-file');
      if (fileInp) fileInp.onchange = () => { const f = fileInp.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => { wrap.querySelector('#imp-text').value = rd.result; }; rd.readAsText(f, 'utf-8'); };
      let parsed = null;
      foot.querySelector('[data-parse]').onclick = () => {
        const text = wrap.querySelector('#imp-text').value.trim();
        if (!text) { ui.toast('الصق المحتوى أو ارفع ملفاً', 'error'); return; }
        try { parsed = kind === 'csv' ? buildFromCSV(text) : buildFromSQL(text); }
        catch (e) { ui.toast('تعذّر التحليل: ' + e.message, 'error'); return; }
        renderPreview(parsed, wrap.querySelector('#imp-preview'), foot.querySelector('[data-imp]'));
      };
      foot.querySelector('[data-imp]').onclick = async () => {
        if (!parsed || !parsed.payloads.length) return;
        const btn = foot.querySelector('[data-imp]'); btn.disabled = true; btn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px"></span> جارٍ الاستيراد';
        try {
          await MEC.try(db.from(cfg.table).insert(parsed.payloads), 'تم استيراد ' + parsed.payloads.length + ' سؤال');
          MEC.log('import', cfg.table, cfg.parentVal, { count: parsed.payloads.length });
          await updateParentCount();
          close(); loadList();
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
        const list = document.createElement('div'); list.className = 'col'; list.style.cssText = 'max-height:240px;overflow:auto;gap:6px';
        parsed.payloads.slice(0, 30).forEach((p, i) => {
          const text = isBac ? p.prompt_text : p.question;
          const opts = isBac ? (p.options || []).map((o) => o.text) : (p.options || []);
          const ci = p.correct_index;
          const card = document.createElement('div'); card.className = 'card pad'; card.style.padding = '10px 12px';
          card.innerHTML = `<div style="font-weight:800;font-size:13px">${i + 1}. ${esc(text)}</div>${opts.length ? `<div class="muted" style="font-size:12px;margin-top:4px">${opts.map((o, k) => `<span style="color:${k === ci ? 'var(--success)' : 'var(--muted)'}">${k === ci ? '✓ ' : ''}${esc(o)}</span>`).join(' · ')}</div>` : (isBac && p.type === 'essay' ? '<div class="muted" style="font-size:12px">مقالي</div>' : '')}`;
          list.appendChild(card);
        });
        if (okN > 30) { const more = document.createElement('div'); more.className = 'muted'; more.style.cssText = 'font-size:12px;font-weight:700;margin-top:6px'; more.textContent = '… و' + (okN - 30) + ' سؤال إضافي'; list.appendChild(more); }
        host.appendChild(list);
      }
      impBtn.disabled = okN === 0;
    }

    async function updateParentCount() {
      try {
        const { count } = await db.from(cfg.table).select('id', { count: 'exact', head: true }).eq(cfg.parentCol, cfg.parentVal);
        if (count != null) await db.from(PARENT.table).update({ [PARENT.col]: count }).eq('id', cfg.parentVal);
      } catch (e) { /* عدّاد العرض فقط — لا يعطّل الاستيراد */ }
    }

    function downloadTemplate() {
      const header = isBac ? 'type,prompt_text,option1,option2,option3,option4,correct,max_score,image,hint' : 'question,option1,option2,option3,option4,correct,image,hint';
      const sample = isBac
        ? 'mcq,"ما هو ناتج 2+2؟",2,3,4,5,3,10,,\nessay,"اشرح نظرية فيثاغورس",,,,,,20,,'
        : '"ما هو ناتج 2+2؟",2,3,4,5,3,,\n"عاصمة سوريا؟",دمشق,حلب,حمص,,1,,';
      const blob = new Blob(['﻿' + header + '\n' + sample], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (isBac ? 'bac_questions' : 'quiz_questions') + '_template.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }

    // ── محلّلات ──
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

    function parseCorrect(raw, n) {
      raw = String(raw || '').trim();
      if (!raw) throw new Error('حدّد الإجابة الصحيحة (عمود correct)');
      if (/^[A-Za-z]$/.test(raw)) { const k = raw.toUpperCase().charCodeAt(0) - 65; if (k < 0 || k >= n) throw new Error('الإجابة الصحيحة خارج النطاق'); return k; }
      const num = Number(raw); if (!isFinite(num)) throw new Error('قيمة «correct» غير صحيحة');
      const k = num - 1; if (k < 0 || k >= n) throw new Error('رقم الإجابة الصحيحة خارج النطاق'); return k;
    }

    function buildFromCSV(text) {
      const rows = parseCSV(text);
      if (rows.length < 2) return { payloads: [], errors: ['لا توجد صفوف بيانات (الصف الأول عناوين)'] };
      const header = rows[0].map((h) => h.trim().toLowerCase());
      const idx = (name) => header.indexOf(name);
      const optionCols = header.map((h, i) => ({ h, i })).filter((o) => /^option\d+$/.test(o.h)).sort((a, b) => (+a.h.slice(6)) - (+b.h.slice(6))).map((o) => o.i);
      const errors = [], payloads = [];
      for (let r = 1; r < rows.length; r++) {
        const cells = rows[r];
        const get = (n) => { const j = idx(n); return j >= 0 ? String(cells[j] == null ? '' : cells[j]).trim() : ''; };
        try {
          const opts = optionCols.map((j) => String(cells[j] == null ? '' : cells[j]).trim()).filter((x) => x !== '');
          const image = get('image') || null, hint = get('hint') || null;
          if (isBac) {
            const type = (get('type') || 'mcq').toLowerCase();
            const prompt = get('prompt_text') || get('question');
            if (!prompt) throw new Error('نص السؤال فارغ');
            if (type === 'essay') payloads.push({ exam_id: cfg.parentVal, type: 'essay', prompt_text: prompt, prompt_image: image, hint, max_score: Number(get('max_score')) || 10, options: [], correct_index: null, created_at: new Date().toISOString() });
            else { if (opts.length < 2) throw new Error('أضف خيارين على الأقل'); payloads.push({ exam_id: cfg.parentVal, type: 'mcq', prompt_text: prompt, prompt_image: image, hint, max_score: Number(get('max_score')) || 10, options: opts.map((t) => ({ text: t })), correct_index: parseCorrect(get('correct'), opts.length), created_at: new Date().toISOString() }); }
          } else {
            const question = get('question') || get('prompt_text');
            if (!question) throw new Error('نص السؤال فارغ');
            if (opts.length < 2) throw new Error('أضف خيارين على الأقل');
            payloads.push({ quiz_id: cfg.parentVal, question, options: opts, correct_index: parseCorrect(get('correct'), opts.length), image, hint });
          }
        } catch (e) { errors.push('سطر ' + (r + 1) + ': ' + e.message); }
      }
      return { payloads, errors };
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
      out.push(cur);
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

    function rowToPayload(o) {
      if (isBac) {
        const type = o.type || 'mcq';
        let options = o.options || [];
        if (typeof options === 'string') { try { options = JSON.parse(options); } catch (e) { options = String(options).replace(/^\{|\}$/g, '').split(',').map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean); } }
        options = (Array.isArray(options) ? options : []).map((x) => (typeof x === 'string' ? { text: x } : (x && x.text != null ? { text: String(x.text) } : { text: String(x || '') })));
        const prompt = o.prompt_text != null ? o.prompt_text : (o.question || '');
        if (!prompt) throw new Error('نص السؤال فارغ');
        if (type !== 'essay' && options.length < 2) throw new Error('أقل من خيارين');
        return { exam_id: cfg.parentVal, type, prompt_text: prompt, prompt_image: o.prompt_image != null ? o.prompt_image : (o.image != null ? o.image : null), hint: o.hint != null ? o.hint : null, max_score: o.max_score != null ? Number(o.max_score) : 10, options: type === 'essay' ? [] : options, correct_index: type === 'essay' ? null : (o.correct_index != null ? Number(o.correct_index) : 0), created_at: new Date().toISOString() };
      }
      let options = o.options || [];
      if (typeof options === 'string') { try { options = JSON.parse(options); } catch (e) { options = String(options).replace(/^\{|\}$/g, '').split(',').map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean); } }
      options = (Array.isArray(options) ? options : []).map((x) => (typeof x === 'string' ? x : (x && x.text != null ? String(x.text) : String(x || ''))));
      const question = o.question != null ? o.question : (o.prompt_text || '');
      if (!question) throw new Error('نص السؤال فارغ');
      if (options.length < 2) throw new Error('أقل من خيارين');
      return { quiz_id: cfg.parentVal, question, options, correct_index: o.correct_index != null ? Number(o.correct_index) : 0, image: o.image != null ? o.image : null, hint: o.hint != null ? o.hint : null };
    }

    // تقسيم النص لعبارات على ; خارج علامات الاقتباس (لا يتأثر بفاصلة منقوطة داخل نص)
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

    function buildFromSQL(text) {
      const errors = [], payloads = [];
      const re = /insert\s+into\s+([a-z0-9_."]+)\s*\(([^)]*)\)\s*values\s*([\s\S]+)$/i;
      let found = false;
      splitStatements(text).forEach((stmt) => {
        const m = stmt.match(re);
        if (!m) return;
        found = true;
        const tbl = m[1].replace(/"/g, '').replace(/^public\./i, '').toLowerCase();
        if (tbl !== cfg.table.toLowerCase()) { errors.push('تم تجاهل INSERT لجدول غير متوقّع: ' + m[1]); return; }
        const cols = m[2].split(',').map((c) => c.trim().replace(/"/g, '').toLowerCase());
        const tuples = splitTuples(m[3]);
        if (!tuples.length) { errors.push('تعذّر تحليل قيم INSERT (تحقّق من التنسيق)'); return; }
        tuples.forEach((tp, ti) => {
          try {
            const vals = splitTopLevel(tp, ',').map(coerceSQL);
            if (vals.length !== cols.length) throw new Error('عدد القيم لا يطابق الأعمدة');
            const obj = {}; cols.forEach((c, i) => { obj[c] = vals[i]; });
            payloads.push(rowToPayload(obj));
          } catch (e) { errors.push('تسلسل ' + (ti + 1) + ': ' + e.message); }
        });
      });
      if (!found) errors.push('لم يُعثر على عبارات INSERT صالحة');
      return { payloads, errors };
    }
  }
})();
