// Доробки: перевірка, фіксація, виділення клітинок, зведення по підрозділах, пошук
(function () {
  const $ = id => document.getElementById(id), pad = n => String(n).padStart(2, "0");
  const short = n => (n || "").split(",")[0];
  const key = () => getPeriodKey(state.year, state.month);
  const lockKey = () => "tabelLock:" + state.currentDept + ":" + key();
  const isLocked = () => { try { return localStorage.getItem(lockKey()) === "1"; } catch (e) { return false; } };
  const dlg = (title, html, wide) => {
    const b = document.createElement("div"); b.className = "modal-backdrop open";
    b.innerHTML = `<div class="modal" style="max-width:${wide || 900}px;width:96%"><h3>${title}</h3><div class="fx-body">${html}</div><div style="text-align:right;margin-top:12px"><button class="btn btn-primary fx-x">Закрити</button></div></div>`;
    b.querySelector(".fx-x").onclick = () => b.remove();
    document.body.append(b); return b;
  };
  const download = async (wb, name) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ===== 1. Перевірка табеля =====
  function check() {
    const bad=new Map();
    const y = +state.year, m = +state.month, rec = state.records[key()] || {};
    const out = [], max = getActiveMaxDay(y, m);
    const leave = new Set(["В", "Д", "ДО", "НА", "БЗ", "Н"]);
    const work = [];
    for (let d = 1; d <= max; d++) {
      if (!isNonWorkingDay(y, m, d)) work.push([d, `${y}-${pad(m + 1)}-${pad(d)}`]);
    }
    const dates = days => {
      const ranges = [];
      for (const d of days) {
        const last = ranges[ranges.length - 1];
        if (last && last[1] + 1 === d) last[1] = d;
        else ranges.push([d, d]);
      }
      return ranges.map(([a,b]) => (a === b ? "" : pad(a) + "–") + pad(b) + "." + pad(m + 1)).join(", ");
    };
    for (const e of state.employees) {
      const plan = (state.vacations || []).filter(v => String(v.empId) === String(e.id));
      const issues = new Map();
      for (const [d, iso] of work) {
        const actual = String(rec[e.id]?.[d] || "").trim();
        const expected = [...new Set(plan.filter(v => v.from <= iso && iso <= v.to)
          .map(v => String(v.code || "В").trim()))];
        let reason = "";
        if (expected.length > 1) reason = "у графіку різні коди на одну дату: " + expected.join(", ");
        else if (expected.length && actual !== expected[0]) {
          reason = "у графіку «" + expected[0] + "», у табелі " + (actual ? "«" + actual + "»" : "порожньо");
        } else if (!expected.length && leave.has(actual)) reason = "відпустка «" + actual + "» у табелі без запису в графіку";
        else if (!actual) reason = "порожні робочі дні";
        if (!reason) continue;
        bad.set(e.id+"|"+d,reason);
        if (!issues.has(reason)) issues.set(reason, []);
        issues.get(reason).push(d);
      }
      issues.forEach((days, reason) => out.push([short(e.name), dates(days) + " — " + reason]));
    }
    document.querySelectorAll("#tabelBody .day-cell").forEach(td=>{
      const pos=info(td);if(!pos)return;
      const warning=bad.get(pos.emp+"|"+pos.d);
      if(!td.dataset.originalTitle)td.dataset.originalTitle=td.title;
      td.classList.toggle("wf-error",!!warning);
      td.title=td.dataset.originalTitle+(warning?" · ⚠ "+warning:"");
    });
    return out;
  }
  const issuesHtml = i => i.length ? `<ul>${i.map(x => `<li><b>${psEsc(x[0])}</b> — ${psEsc(x[1])}</li>`).join("")}</ul>` : "<p>✅ Зауважень немає.</p>";
  document.addEventListener("click", e => {
    const btn = e.target.closest('button[onclick^="pushToGoogleSheets"]');
    if (!btn || btn._ok) return;
    const i = check(); if (!i.length) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const d = dlg("⚠ Перед надсиланням перевірте табель", issuesHtml(i) + '<button class="btn btn-success fx-go">Надіслати все одно</button>');
    d.querySelector(".fx-go").onclick = () => { d.remove(); btn._ok = true; btn.click(); btn._ok = false; };
  }, true);

  // ===== 2. Фіксація =====
  const bar = document.createElement("div"); bar.className = "fx-bar";
  bar.innerHTML = '<button class="btn btn-outline btn-sm" id="fxCheck">✔ Перевірити табель</button><button class="btn btn-outline btn-sm" id="fxLock"></button><span id="fxState"></span>';
  $("empSearch").before(bar);
  $("fxCheck").onclick = () => dlg("Перевірка табеля", issuesHtml(check()));
  $("fxLock").onclick = () => {
    if (editBlocked()) return;
    const was = isLocked();
    if (was && !confirm("Зняти фіксацію й дозволити зміни в табелі?")) return;
    try { was ? localStorage.removeItem(lockKey()) : localStorage.setItem(lockKey(), "1"); } catch (e) {}
    refreshLock(); clearSel();
  };
  function refreshLock() {
    const auto = window.sheetReadOnly?.();
    $("fxLock").disabled = !!auto;
    if (auto) {
      $("fxLock").textContent = "🔒 Лише перегляд";
      $("fxState").textContent = "";
      document.querySelector(".table-card").classList.add("is-locked");
      return;
    }
    const l = isLocked();
    $("fxLock").textContent = l ? "🔓 Розблокувати" : "🔒 Зафіксувати табель";
    $("fxState").textContent = l ? "Табель зафіксовано — змінювати не можна" : "";
    document.querySelector(".table-card").classList.toggle("is-locked", l);
  }

  // ===== 7, 9. Виділення клітинок і панель кодів =====
  let sel = new Set(), anchor = null, down = null, dragged = false, selMode = false;
  const info = td => { const m = /toggleCell\('([^']+)', (\d+)\)/.exec(td.getAttribute("onclick") || ""); return m ? { emp: m[1], d: +m[2] } : null; };
  const rows = () => [...$("tabelBody").querySelectorAll("tr")].filter(r => r.querySelector(".day-cell"));
  const pos = td => { const r = td.parentElement; return [rows().indexOf(r), [...r.querySelectorAll(".day-cell")].indexOf(td)]; };
  function paint() {
    $("tabelBody").querySelectorAll(".day-cell").forEach(td => { const i = info(td); td.classList.toggle("sel", !!i && sel.has(i.emp + "|" + i.d)); });
    pal.hidden = !sel.size && !selMode; $("fxCnt").textContent = sel.size ? "Виділено: " + sel.size : "";
  }
  function rect(a, b) {
    const [r1, c1] = pos(a), [r2, c2] = pos(b), R = rows();
    sel = new Set();
    for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
      const cs = R[r].querySelectorAll(".day-cell");
      for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) { const i = info(cs[c]); if (i) sel.add(i.emp + "|" + i.d); }
    }
    paint();
  }
  function clearSel() { sel = new Set(); anchor = null; paint(); }
  window.refreshSelectionLock = locked => {
    if (locked) { down = null; selMode = false; clearSel(); }
    refreshLock();
  };
  function applyCode(code) {
    if (editBlocked()) return;
    if (isLocked()) { showToast("🔒 Табель зафіксовано"); return; }
    if (!sel.size) return;
    const k = key(), max = getActiveMaxDay(state.year, state.month);
    sel.forEach(s => { const [e, d] = s.split("|"); if (+d > protectedDays() && +d <= max && state.records[k] && state.records[k][e]) state.records[k][e][+d] = code; });
    saveState(); renderAll(); paint();
  }
  const pal = document.createElement("div"); pal.className = "fx-pal"; pal.hidden = true;
  pal.innerHTML = '<span id="fxCnt"></span>' + ["Р", "В", "ВД", "ТН", "К"].map(c => `<button class="btn btn-outline btn-sm" data-c="${c}">${c}</button>`).join("") +
    '<button class="btn btn-outline btn-sm" data-c="">Очистити</button><button class="btn btn-outline btn-sm" id="fxMode" title="Вмикає виділення дотиком: торкніться початку й кінця діапазону">▭ Діапазон</button><button class="btn btn-outline btn-sm" id="fxOff">✕</button>';
  document.body.append(pal);
  pal.addEventListener("click", e => { const b = e.target.closest("[data-c]"); if (b) applyCode(b.dataset.c); });
  $("fxOff").onclick = clearSel;
  $("fxMode").onclick = () => { selMode = !selMode; $("fxMode").classList.toggle("btn-primary", selMode); paint(); };
  $("tabelBody").addEventListener("mousedown", e => { const td = e.target.closest(".day-cell"); down = td && !td.classList.contains("review-locked") && e.button === 0 ? td : null; dragged = false; });
  $("tabelBody").addEventListener("mouseover", e => { const td = e.target.closest(".day-cell"); if (e.buttons === 1 && down && td && td !== down) { dragged = true; rect(down, td); } });
  document.addEventListener("mouseup", () => { if (dragged) setTimeout(() => { dragged = false; }, 0); });
  const origToggle = window.toggleCell;
  window.toggleCell = function (emp, d) {
    if (editBlocked(d)) return;
    if (isLocked()) { showToast("🔒 Табель зафіксовано. Натисніть «Розблокувати», щоб змінити"); return; }
    if (dragged) return;
    if (selMode && down) { if (!anchor) anchor = down; rect(anchor, down); return; }
    origToggle(emp, d);
  };
  document.addEventListener("keydown", e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || !sel.size) return;
    const map = { "р": "Р", "в": "В", "д": "ВД", "т": "ТН", "к": "К", "Delete": "", "Backspace": "" };
    if (e.key === "Escape") clearSel();
    else if (e.key.toLowerCase() in map || e.key in map) { e.preventDefault(); applyCode(map[e.key] !== undefined ? map[e.key] : map[e.key.toLowerCase()]); }
  });
  new MutationObserver(() => { paint(); refreshLock(); check(); }).observe($("tabelBody"), { childList: true });
  refreshLock();

  check();
  // ===== Спільне завантаження всіх підрозділів =====
  let cache = null, cacheAt = 0;
  async function loadAll(force) {
    if (cache && !force && Date.now() - cacheAt < 300000) return cache;
    const ids = (_hrRows || []).filter(r => r.sentAt).map(r => r.id), out = [];
    showToast("⏳ Завантажую дані підрозділів…");
    for (const id of ids) {
      try { const r = await serverAuthCall(id, "load"); if (r && r.found && r.data) out.push({ id, name: getDept(id).name, data: normalizeDeptData(r.data, id) }); }
      catch (e) { if (e && e.pinCancelled) break; }
    }
    cache = out; cacheAt = Date.now(); return out;
  }

  // ===== 4. Зведений табель =====
  async function exportAll() {
    let all;
    try { all = await approvedDepartments(); } catch(e) { showToast(e.message); return; }
    const k = key(), n = getActiveMaxDay(state.year, state.month);
    if (!all.length) { showToast("Немає даних підрозділів"); return; }
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Зведений табель"), codes = ["Р", "В", "ВД", "ТН", "К"];
    ws.addRow(["Підрозділ", "№", "ПІБ", ...Array.from({ length: n }, (_, i) => i + 1), ...codes.map(c => "К-сть " + c)]).font = { bold: true };
    all.forEach(d => d.data.employees.forEach((e, i) => {
      const rec = (d.data.records[k] || {})[e.id] || {}, cnt = codes.map(c => Array.from({length:n}, (_,j) => rec[j+1]).filter(v => v === c).length);
      ws.addRow([d.name, i + 1, e.name, ...Array.from({ length: n }, (_, j) => rec[j + 1] || ""), ...cnt]);
    }));
    ws.columns.forEach((c, i) => { c.width = i === 0 ? 40 : i === 2 ? 45 : i === 1 ? 5 : 4.5; });
    ws.views = [{ state: "frozen", xSplit: 3, ySplit: 1 }];
    await download(wb, `Зведений_табель_${MONTHS_UA[state.month]}_${state.year}.xlsx`);
  }

  // ===== 5. Зведений графік відпусток =====
  async function vacOverview() {
    const all = await loadAll(); if (!all.length) { showToast("Немає даних підрозділів"); return; }
    const rowsAll = [];
    all.forEach(d => (d.data.vacations || []).forEach(v => {
      const e = d.data.employees.find(x => x.id === v.empId); if (!e) return;
      const others = d.data.vacations.filter(o => o.empId !== v.empId && o.from <= v.to && o.to >= v.from).map(o => short((d.data.employees.find(x => x.id === o.empId) || {}).name));
      rowsAll.push({ dept: d.name, name: short(e.name), v, days: Math.round((Date.parse(v.to) - Date.parse(v.from)) / 864e5) + 1, clash: [...new Set(others)] });
    }));
    rowsAll.sort((a, b) => a.dept.localeCompare(b.dept) || a.v.from.localeCompare(b.v.from));
    const years = [...new Set(rowsAll.map(r => r.v.from.slice(0, 4)))].sort(), ua = s => s.split("-").reverse().join(".");
    const d = dlg("📅 Зведений графік відпусток", `<label>Рік <select id="fxY">${years.map(y => `<option>${y}</option>`).join("")}</select></label> <button class="btn btn-outline btn-sm" id="fxVx">⬇️ .xlsx</button><div id="fxVt"></div>`, 1100);
    const cur = () => rowsAll.filter(r => r.v.from.startsWith($("fxY").value));
    const draw = () => { $("fxVt").innerHTML = '<table class="hr-tbl"><tr><th>Підрозділ</th><th>Працівник</th><th>Період</th><th>Днів</th><th>Вид</th><th>Увага</th></tr>' + cur().map(r => `<tr${r.clash.length ? ' class="vp-clash"' : ""}><td>${psEsc(r.dept)}</td><td>${psEsc(r.name)}</td><td>${ua(r.v.from)} — ${ua(r.v.to)}</td><td>${r.days}</td><td>${psEsc(r.v.kind || r.v.code)}</td><td>${r.clash.length ? "⚠ одночасно: " + psEsc(r.clash.join(", ")) : ""}</td></tr>`).join("") + "</table>"; };
    if (years.length) $("fxY").value = years[years.length - 1];
    $("fxY").onchange = draw; draw();
    $("fxVx").onclick = async () => {
      const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Графік відпусток");
      ws.addRow(["Підрозділ", "Працівник", "З", "По", "Днів", "Вид", "Допомога", "Увага"]).font = { bold: true };
      cur().forEach(r => ws.addRow([r.dept, r.name, ua(r.v.from), ua(r.v.to), r.days, r.v.kind || r.v.code, r.v.aid || "", r.clash.join(", ")]));
      ws.columns.forEach((c, i) => { c.width = [45, 30, 12, 12, 7, 24, 11, 40][i]; });
      await download(wb, `Зведений_графік_відпусток_${$("fxY").value}.xlsx`);
    };
    d.querySelector(".fx-x").onclick = () => d.remove();
  }

  // ===== 8. Пошук працівника по всіх підрозділах =====
  async function searchAll() {
    const all = await loadAll(); if (!all.length) { showToast("Немає даних підрозділів"); return; }
    const people = all.flatMap(d => d.data.employees.map(e => ({ id: d.id, dept: d.name, name: e.name })));
    const d = dlg("🔎 Пошук працівника", '<input type="search" id="fxQ" placeholder="Прізвище…" style="width:100%"><div id="fxR"></div>', 800);
    const draw = () => {
      const t = $("fxQ").value.trim().toLowerCase();
      $("fxR").innerHTML = t ? people.filter(p => p.name.toLowerCase().includes(t)).slice(0, 30).map((p, i) => `<div class="vp-item" style="grid-template-columns:1fr auto"><span><b>${psEsc(short(p.name))}</b> <small>${psEsc(p.name.split(",").slice(1).join(",").trim())}</small><br><small>${psEsc(p.dept)}</small></span><button class="btn btn-outline btn-sm" data-i="${people.indexOf(p)}">Відкрити</button></div>`).join("") || "<p>Нікого не знайдено</p>" : "";
    };
    $("fxQ").oninput = draw; $("fxQ").focus();
    $("fxR").onclick = e => { const b = e.target.closest("[data-i]"); if (!b) return; const p = people[+b.dataset.i]; d.remove(); openDeptFromHr(p.id); setTimeout(() => { $("empSearch").value = short(p.name); $("empSearch").dispatchEvent(new Event("input")); }, 600); };
  }

  // Норми відпусток одного підрозділу
  function openDeptNorms() {
    const fields = [["vacBase", 24], ["vacExtra", 0], ["vacDs", 0]];
    const dept = DEPARTMENTS.find(d => d.id === state.currentDept);
    if (!LOCKED_DEPT || !dept || !cloudUrl()) return showToast("Оберіть підрозділ і підключіть сервер");
    const dl = dlg("🧮 Норми відпусток", `
      <strong>${psEsc(dept.name)}</strong>
      <p>Річні норми в днях. За замовчуванням — 24 дні основної відпустки.</p>
      <div style="overflow:auto"><table class="hr-tbl"><thead><tr><th>Працівник</th><th>Основна</th><th>Додаткова</th><th>За стаж (ДС)</th></tr></thead><tbody></tbody></table></div>
      <p><button class="btn btn-success">💾 Зберегти норми підрозділу</button> <span role="status"></span></p>`, 900);
    const q = sel => dl.querySelector(sel);
    const rows = q("tbody"), save = q(".btn-success"), msg = q("[role=status]"), close = q(".fx-x");
    let data, rev, dirty = false;
    const discard = () => !dirty || confirm("Відкинути незбережені зміни норм відпусток?");
    close.onclick = () => { if (discard()) dl.remove(); };
    rows.oninput = () => { dirty = true; save.disabled = false; msg.textContent = "Є незбережені зміни"; };
    async function loadDept() {
      dirty = false;
      rows.replaceChildren();
      save.disabled = true;
      msg.textContent = "Завантаження…";
      try {
        const r = await serverAuthCall(dept.id, "load");
        if (!dl.isConnected || dept.id !== state.currentDept) return dl.remove();
        if (r.status !== "ok") throw new Error(r.message || "Помилка сервера");
        if (!r.found || !r.data?.employees?.length) { msg.textContent = "На сервері немає працівників цього підрозділу"; return; }
        data = r.data;
        rev = r.updatedAt;
        rows.innerHTML = data.employees.map((e,i) =>
          `<tr><td>${bonusWho(e.name)}</td>` + fields.map(([f,def]) =>
            `<td><input required type="number" min="0" max="120" step="1" style="width:72px" data-i="${i}" data-f="${f}" value="${e[f] === "" ? def : Number(e[f] ?? def)}"></td>`
          ).join("") + "</tr>").join("");
        msg.textContent = "Працівників: " + data.employees.length;
      } catch (e) { msg.textContent = e?.pinCancelled ? "PIN не введено" : "Не вдалося завантажити дані підрозділу"; }
    }
    save.onclick = async () => {
      const inputs = [...rows.querySelectorAll("input")];
      if (!dirty || inputs.some(el => !el.reportValidity())) return;
      const id = dept.id;
      if (id !== state.currentDept) { msg.textContent = "Підрозділ змінився. Відкрийте вікно повторно."; return; }
      if (cloudBusy || cloudMeta(id).dirty) {
        msg.textContent = "Спочатку дочекайтеся синхронізації табеля"; return;
      }
      inputs.forEach(el => { data.employees[el.dataset.i][el.dataset.f] = el.valueAsNumber; el.disabled = true; });
      save.disabled = close.disabled = true;
      msg.textContent = "Збереження…";
      try {
        const r = await serverAuthCall(id, "save", { deptData: data, baseRev: rev || "" });
        if (r.status !== "ok") {
          msg.textContent = r.status === "conflict" ? "Дані змінилися. Скопіюйте свої зміни та відкрийте вікно повторно." : "Не вдалося зберегти";
          return;
        }
        rev = r.updatedAt;
        dirty = false;
        msg.textContent = "Збережено — " + dept.name;
        if (state.currentDept === id) await cloudPull();
      } catch (e) { msg.textContent = dirty ? "Збереження не підтверджено. Спробуйте ще раз." : "Збережено. Оновіть сторінку."; }
      finally {
        inputs.forEach(el => el.disabled = false);
        close.disabled = false;
        save.disabled = !dirty;
      }
    };
    loadDept();
  }

  const normsButton = document.createElement("button");
  normsButton.className = "btn btn-glass";
  normsButton.textContent = "🧮 Норми відпусток";
  normsButton.onclick = openDeptNorms;
  if (LOCKED_DEPT) document.querySelector('button[onclick^="openVacModal"]').after(normsButton);

  async function viewAllNorms() {
    if (LOCKED_DEPT) return;
    const year = Number(state.year);
    const dl = dlg("🧮 Норми відпусток · лише перегляд · " + year, `
      <small>Використано за графіком до сьогодні включно. Майбутні дні не віднято.</small><p role="status">Перевірка доступу…</p>
      <div style="overflow:auto"><table class="hr-tbl"><thead><tr><th>Працівник</th><th>Основна</th><th>Додаткова</th><th>За стаж (ДС)</th><th>Разом</th><th>Використано</th><th>Залишилось</th></tr></thead><tbody></tbody></table></div>`, 1160);
    const body = dl.querySelector("tbody"), msg = dl.querySelector("[role=status]");
    try {
      const access = await serverCall({action:"overview", periodLabel:hrLabel()});
      if (access.status !== "ok") throw Error();
    } catch { msg.textContent = "Доступ не підтверджено"; return; }
    let errors = 0, count = 0;
    for (const d of DEPARTMENTS) {
      if (!dl.isConnected) return;
      msg.textContent = "Завантаження: " + d.name;
      let html = `<tr class="bn-dept"><td colspan="7">${psEsc(d.name)}</td></tr>`;
      try {
        const r = await serverAuthCall(d.id,"load");
        if (r.status !== "ok") throw Error();
        const list = r.found ? r.data.employees : [];
        if (!list.length) html += '<tr><td colspan="7">Немає працівників на сервері</td></tr>';
        html += list.map(e => {
          const b = window.leaveBalance(e, r.data.vacations, year);
          return `<tr><td>${bonusWho(e.name || "")}</td><td>${b.limits.join("</td><td>")}</td><td><b>${b.total}</b></td><td>${b.taken}</td><td style="font-weight:700;color:${b.left<0?"#ac2424":"#086859"}">${b.left}</td></tr>`;
        }).join("");
        count += list.length;
      } catch (e) {
        if (e?.pinCancelled) { msg.textContent = "Завантаження перервано"; return; }
        errors++;
        html += '<tr><td colspan="7">Не вдалося отримати дані</td></tr>';
      }
      body.insertAdjacentHTML("beforeend",html);
    }
    msg.textContent = "Працівників: " + count + (errors ? ". Не завантажено підрозділів: " + errors : "");
  }

  const foot = document.querySelector('#hrModal button[onclick^="printAllDepts"]').parentElement;
  [["📊 Погоджені табелі (.xlsx)", exportAll], ["📅 Зведений графік відпусток", vacOverview], ["🔎 Пошук працівника", searchAll], ["🧮 Норми відпусток · перегляд", viewAllNorms]].forEach(([t, f]) => {
    const b = document.createElement("button"); b.className = "btn btn-outline btn-sm"; b.textContent = t; b.onclick = f; foot.append(b);
  });
})();
