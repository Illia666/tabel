// Бланк «Пропозиції до графіка відпусток»
(function () {
  const KINDS = ["щорічна основна", "щорічна додаткова", "щорічна додаткова ДС", "додаткова соціальна"];
  const $ = id => document.getElementById(id);
  const ua = s => s ? s.split("-").reverse().join(".") : "";
  const days = v => Math.round((Date.parse(v.to) - Date.parse(v.from)) / 864e5) + 1;
  const yearEnd = s => { const d = new Date(s + "T00:00:00Z"); d.setUTCFullYear(d.getUTCFullYear() + 1); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

  const row = $("vacList").previousElementSibling, addBtn = row.lastElementChild;
  const field = (label, html) => { const d = document.createElement("div"); d.className = "field"; d.innerHTML = `<label>${label}</label>${html}`; row.insertBefore(d, addBtn); };
  field("Вид відпустки", `<select id="vpKind">${KINDS.map(k => `<option>${k}</option>`).join("")}</select>`);
  field("Робочий рік з", '<input type="date" id="vpYear">');
  field("Допомога", '<select id="vpAid"><option value="">—</option><option>Г.Д.</option><option>М.Д.</option></select>');
  field("Примітка", '<input type="text" id="vpRemark" placeholder="напр. 14 р. ДС">');

  // Робочий рік підставляється з попереднього запису цього працівника
  const prefill = () => { const p = (state.vacations || []).filter(v => v.empId === $("vacEmp").value && v.kind === $("vpKind").value && v.yFrom).pop(); $("vpYear").value = p ? p.yFrom : ""; };
  $("vacEmp").addEventListener("change", prefill);
  $("vpKind").addEventListener("change", prefill);

  const baseAdd = window.addVacation;
  window.addVacation = function () {
    const id = $("vacEmp").value, f = $("vacFrom").value, t = $("vacTo").value;
    if (state.vacations.some(v => v.empId === id && v.from <= t && v.to >= f)) { showToast("У цього працівника вже є відпустка на ці дати"); return; }
    const before = state.vacations.length;
    const extra = { kind: $("vpKind").value, yFrom: $("vpYear").value, aid: $("vpAid").value, remark: $("vpRemark").value.trim() };
    baseAdd();
    if (state.vacations.length === before) return;
    Object.assign(state.vacations[before], extra);
    saveState();
    $("vpAid").value = $("vpRemark").value = "";
  };

  function printPlan() {
    const year = prompt("Рік графіка відпусток:", new Date().getFullYear() + 1);
    if (!year) return;
    const dept = getDept(state.currentDept);
    let body = "", n = 0, lastSub = "";
    state.employees.forEach(e => {
      const list = (state.vacations || []).filter(v => v.empId === e.id && v.from.startsWith(year)).sort((a, b) => a.from.localeCompare(b.from));
      if (!list.length) return;
      const i = e.name.indexOf(","), fio = i < 0 ? e.name : e.name.slice(0, i), pos = i < 0 ? "" : e.name.slice(i + 1).trim();
      if (e.dept && e.dept !== dept.name && e.dept !== lastSub) { body += `<tr class="g"><td colspan="9">${psEsc(e.dept)}</td></tr>`; lastSub = e.dept; }
      n++;
      let noted = false;
      list.forEach((v, j) => {
        const kind = v.kind || KINDS[0];
        let remark = v.remark || "";
        if (!noted && kind === KINDS[0] && days(v) >= 14) { noted = true; remark = "14 календарних днів обов'язково нерозривні" + (remark ? "; " + remark : ""); }
        const who = j ? "" : `<td rowspan="${list.length}">${n}</td><td rowspan="${list.length}">${psEsc(pos)}</td><td rowspan="${list.length}">${psEsc(fio)}</td>`;
        body += `<tr>${who}<td>${kind}</td><td>${days(v)}</td><td>${v.yFrom ? ua(v.yFrom) + "-" + ua(yearEnd(v.yFrom)) : ""}</td><td>${ua(v.from)}</td><td>${psEsc(v.aid || "")}</td><td>${psEsc(remark)}</td></tr>`;
      });
    });
    if (!n) { showToast(`Відпусток на ${year} рік у графіку немає`); return; }
    const chief = /^Департамент/.test(dept.name) ? "Директор Департаменту" : /^Управління/.test(dept.name) ? "Начальник Управління" : /^Відділ/.test(dept.name) ? "Начальник відділу" : /^Сектор/.test(dept.name) ? "Завідувач сектору" : "Керівник";
    const heads = ["№<br>з/п", "Посада", "Прізвище, ім'я та по батькові", "Вид відпустки", "Кількість календарних днів відпустки", "Робочий рік, за який надається відпустка", "Дата надання відпустки", "Грошова допомога/ матеріальна допомога", "Примітка"];
    const w = window.open("", "_blank");
    if (!w) { showToast("Дозвольте спливні вікна для цього сайту"); return; }
    w.document.write(`<!doctype html><html lang="uk"><meta charset="utf-8"><title>Графік відпусток ${psEsc(year)}</title><style>
@page{size:A4 landscape;margin:12mm}body{font:11pt "Times New Roman",serif;color:#000}h1{font-size:13pt;text-align:center;margin:0 0 10px}
table{width:100%;border-collapse:collapse}td,th{border:1px solid #000;padding:3px 4px;text-align:center;vertical-align:middle}
thead{display:table-header-group}tr{break-inside:avoid}.g td{font-weight:700}
.s{display:flex;justify-content:space-between;align-items:flex-start;margin-top:28px;break-inside:avoid;text-align:center}.s div{width:30%;border-top:1px solid #000;font-size:9pt}.s div b{display:block;font-size:11pt;margin-top:-20px;margin-bottom:6px;min-height:15px}</style>
<h1>ПРОПОЗИЦІЇ до ГРАФІКА ВІДПУСТОК<br>працівників Державної служби України у справах дітей на ${psEsc(year)} рік</h1>
<table><thead><tr>${heads.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody><tr class="g"><td colspan="9">${psEsc(dept.name)}</td></tr>${body}</tbody></table>
<div class="s"><div><b>${chief}</b>(посада керівника самостійного структурного підрозділу)</div><div><b></b>(підпис)</div><div><b>${psEsc(state.signerHead || "")}</b>(ініціали та прізвище)</div></div></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  const b = document.createElement("button");
  b.className = "btn btn-success"; b.textContent = "📄 Бланк графіка (PDF)"; b.onclick = printPlan;
  const foot = $("vacList").nextElementSibling;
  foot.insertBefore(b, foot.lastElementChild);
  // Зручний список: групи за працівниками, дні, рік, перетини
  // Норма днів відпустки на працівника (в когось є додаткові, в когось ні)
  const NORM = [["vacBase", "Основна", 24], ["vacExtra", "Додаткова", 0], ["vacDs", "За стаж (ДС)", 0]];
  const norm = e => NORM.map(([f, , d]) => (e && e[f] !== undefined && e[f] !== "" ? Number(e[f]) : d));
  const nb = document.createElement("div");
  nb.className = "vp-norm";
  nb.innerHTML = '<b>Норма днів на рік для працівника:</b>' + NORM.map(([f, t]) => `<label>${t} <input type="number" min="0" max="120" id="vn_${f}"></label>`).join("");
  row.before(nb);
  const curEmp = () => state.employees.find(x => x.id === $("vacEmp").value);
  const fillNorm = () => { const e = curEmp(), v = norm(e); NORM.forEach(([f], i) => { $("vn_" + f).value = v[i]; $("vn_" + f).disabled = !e; }); };
  NORM.forEach(([f]) => $("vn_" + f).addEventListener("change", () => {
    const e = curEmp(); if (!e) return;
    const n = Math.max(0, Math.min(120, parseInt($("vn_" + f).value, 10) || 0));
    e[f] = n; saveState(); window.renderVacList();
  }));
  $("vacEmp").addEventListener("change", fillNorm);

  row.classList.add("vp-form");
  const bar = document.createElement("div");
  bar.className = "vp-bar";
  bar.innerHTML = '<label>Показати рік <select id="vpShow"></select></label><span id="vpSum"></span>';
  $("vacList").before(bar);
  $("vpShow").onchange = () => window.renderVacList();

  window.renderVacList = function () {
    const all = state.vacations || [], sel = $("vpShow");
    const years = [...new Set(all.map(v => v.from.slice(0, 4)))].sort();
    const cur = sel.value;
    sel.innerHTML = '<option value="">усі</option>' + years.map(y => `<option>${y}</option>`).join("");
    sel.value = years.includes(cur) ? cur : "";
    const items = all.map((v, i) => ({ v, i })).filter(x => !sel.value || x.v.from.startsWith(sel.value));
    const ids = [...new Set([...state.employees.map(e => e.id), ...items.map(x => x.v.empId)])];
    let html = "", people = 0, total = 0;
    ids.forEach(id => {
      const list = items.filter(x => x.v.empId === id).sort((a, b) => a.v.from.localeCompare(b.v.from));
      if (!list.length) return;
      const e = state.employees.find(x => x.id === id), sum = list.reduce((n, x) => n + days(x.v), 0);
      const nrm = norm(e), used = [KINDS[0], KINDS[1], KINDS[2]].map(k => list.filter(x => (x.v.kind || KINDS[0]) === k).reduce((n, x) => n + days(x.v), 0));
      const part = (t, u, n) => (u || n) ? `<span class="${u > n ? "vp-over" : ""}">${t} ${u}${n ? " з " + n + " (зал. " + (n - u) + ")" : " (норми немає)"}</span>` : "";
      const sums = [part("основна", used[0], nrm[0]), part("додаткова", used[1], nrm[1]), part("за стаж", used[2], nrm[2])].filter(Boolean).join(" · ");
      people++; total += sum;
      html += `<div class="vp-card"><div class="vp-head"><b>${psEsc(e ? e.name : "(видалений працівник)")}</b><span class="vp-sums">${sums || ""}${sums ? " · " : ""}разом ${sum} дн.</span></div>` + list.map(({ v, i }) => {
        const clash = all.some((o, k) => k !== i && o.empId === v.empId && o.from <= v.to && o.to >= v.from);
        const info = [v.kind || v.code, v.aid, v.note, v.remark].filter(Boolean).map(psEsc).join(" · ");
        return `<div class="vp-item${clash ? " vp-clash" : ""}"><b>${ua(v.from)} — ${ua(v.to)}</b><span>${days(v)} дн.</span><span>${info}${clash ? " · ⚠ дати перетинаються" : ""}</span><span class="vp-act"><button class="btn btn-outline btn-sm" aria-label="Редагувати" title="Редагувати" onclick="editVacation(${i})">✏️</button> <button class="btn btn-outline btn-sm" aria-label="Видалити" onclick="removeVacation(${i})">✕</button></span></div>`;
      }).join("") + "</div>";
    });
    $("vacList").innerHTML = html || '<p style="color:var(--muted)">Відпусток ще не внесено.</p>';
    $("vpSum").textContent = people ? `Працівників: ${people}, днів: ${total}` : "";
  };
  // Коригування запису
  let editing = null;
  const addNew = window.addVacation, addHtml = addBtn.innerHTML;
  const cancel = document.createElement("button");
  cancel.className = "btn btn-outline btn-sm"; cancel.textContent = "Скасувати редагування"; cancel.hidden = true;
  row.appendChild(cancel);
  const stop = () => { editing = null; addBtn.innerHTML = addHtml; cancel.hidden = true; $("vacNote").value = $("vpRemark").value = $("vpAid").value = ""; };
  cancel.onclick = stop;

  window.editVacation = function (i) {
    const v = editing = state.vacations[i];
    Object.entries({ vacEmp: v.empId, vacCode: v.code, vacFrom: v.from, vacTo: v.to, vacNote: v.note, vpKind: v.kind || KINDS[0], vpYear: v.yFrom, vpAid: v.aid, vpRemark: v.remark })
      .forEach(([id, val]) => { $(id).value = val || ""; });
    addBtn.textContent = "💾 Зберегти зміни"; cancel.hidden = false;
    row.scrollIntoView({ block: "nearest" });
  };

  // Прибирає з табеля дні старого запису (повертає «Р») і підставляє графік наново
  function refill(old) {
    const months = new Map();
    for (let d = new Date(old.from + "T00:00:00"), end = new Date(old.to + "T00:00:00"); d <= end; d.setDate(d.getDate() + 1)) {
      const y = d.getFullYear(), m = d.getMonth(), day = d.getDate(), key = getPeriodKey(y, m);
      const rec = state.records[key] && state.records[key][old.empId];
      if (!rec || rec[day] !== old.code) continue;
      rec[day] = "Р";
      if (old.note && state.notes[key] && state.notes[key][old.empId]) delete state.notes[key][old.empId][day];
      months.set(key, [y, m]);
    }
    months.forEach(([y, m]) => applyVacationsToMonth(y, m));
  }

  window.addVacation = function () {
    const old = editing, at = state.vacations.indexOf(old);
    if (at < 0) { if (old) stop(); return addNew(); }
    state.vacations.splice(at, 1);
    const before = state.vacations.length;
    addNew();
    if (state.vacations.length === before) { state.vacations.splice(at, 0, old); return; }
    refill(old); saveState(); renderAll(); window.renderVacList(); stop();
    showToast("Зміни збережено");
  };
  const baseOpen = window.openVacModal;
  window.openVacModal = function () { stop(); baseOpen(); fillNorm(); };
})();
