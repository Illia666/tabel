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
    saveState(); window.renderVacList();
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
  const norm = e => NORM.map(([f, , d]) => (e && e[f] != null && e[f] !== "" ? Number(e[f]) : d));
  const nb = document.createElement("div");
  nb.className = "vp-norm";
  function leaveBalance(e, vacations, year, today = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Kyiv"}).format(new Date())) {
    const limits = norm(e), used = [0,0,0], seen = new Set();
    const first = Date.UTC(+year,0,1), last = Math.min(Date.UTC(+year,11,31),Date.parse(today));
    for (const v of vacations || []) {
      if (v.empId !== e.id || (v.code && !["В","Д"].includes(v.code))) continue;
      let i = KINDS.indexOf(v.kind || KINDS[0]);
      if (i < 0 || i > 2) continue;
      if (i === 0 && v.code === "Д") i = 1;
      const end = Math.min(last, Date.parse(v.to));
      for (let t = Math.max(first, Date.parse(v.from)); t <= end; t += 86400000) {
        if (!seen.has(t)) { seen.add(t); used[i]++; }
      }
    }
    const total = limits.reduce((a,b)=>a+b,0);
    return {limits, used, total, taken:seen.size, left:total-seen.size, remaining:limits.map((n,i)=>n-used[i])};
  }
  window.leaveBalance = leaveBalance;
  row.before(nb);
  nb.setAttribute("aria-live","polite");
  const fillNorm = () => {
    const e = state.employees.find(x => x.id === $("vacEmp").value);
    if (!e) { nb.textContent = "Оберіть працівника"; return; }
    const y = Number($("vpShow")?.value || state.year);
    const b = leaveBalance(e,state.vacations,y);
    nb.innerHTML = `<div style="width:100%;line-height:1.6">
      <strong style="font-size:16px;color:${b.left < 0 ? "#ac2424" : "#086859"}">Залишилось: ${b.left} дн.</strong>
      <span> · Використано ${b.taken} з ${b.total} дн. за ${y} рік</span>
      <div style="display:flex;flex-wrap:wrap;gap:6px 16px">${NORM.map(([,t],i)=>`<span>${t} — <b style="color:${b.remaining[i]<0?"#ac2424":"inherit"}">${b.remaining[i]} дн.</b></span>`).join("")}</div>
      <small>За графіком до сьогодні включно. Майбутні дні не віднято.</small></div>`;
  };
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
    fillNorm();
    const items = all.map((v, i) => ({ v, i })).filter(x => !sel.value || x.v.from.startsWith(sel.value));
    const ids = [...new Set([...state.employees.map(e => e.id), ...items.map(x => x.v.empId)])];
    let html = "", people = 0, total = 0;
    ids.forEach(id => {
      const list = items.filter(x => x.v.empId === id).sort((a, b) => a.v.from.localeCompare(b.v.from));
      if (!list.length) return;
      const e = state.employees.find(x => x.id === id), sum = list.reduce((n, x) => n + days(x.v), 0);
      const sums = "За графіком";
      people++; total += sum;
      html += `<div class="vp-card"><div class="vp-head"><b>${psEsc(e ? e.name : "(видалений працівник)")}</b><span class="vp-sums">${sums || ""}${sums ? " · " : ""}разом ${sum} дн.</span></div>` + list.map(({ v, i }) => {
        const clash = all.some((o, k) => k !== i && o.empId === v.empId && o.from <= v.to && o.to >= v.from);
        const info = [v.kind || v.code, v.aid, v.note, v.remark].filter(Boolean).map(psEsc).join(" · ");
        return `<div class="vp-item${clash ? " vp-clash" : ""}"><b>${ua(v.from)} — ${ua(v.to)}</b><span>${days(v)} дн.</span><span>${info}${clash ? " · ⚠ дати перетинаються" : ""}</span><span class="vp-act"><button class="btn btn-outline btn-sm" aria-label="Редагувати" title="Редагувати" onclick="editVacation(${i})">✏️ Змінити / перенести</button> <button class="btn btn-outline btn-sm" aria-label="Видалити" onclick="removeVacation(${i})">✕</button></span></div>`;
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
    fillNorm();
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
      putCode(key,old.empId,day,"Р");
      if (old.note && state.notes[key]?.[old.empId]?.[day]===old.note) delete state.notes[key][old.empId][day];
      months.set(key, [y, m]);
    }

  }

  window.addVacation = function () {
    const old = editing, at = state.vacations.indexOf(old);
    if (at < 0) { if (old) stop(); return addNew(); }
    const from=$("vacFrom").value,to=$("vacTo").value;
    if(!from||!to||from>to||Date.parse(to)-Date.parse(from)>3660*86400000)return showToast("Перевірте дати");
    if($("vacEmp").value!==old.empId)return showToast("Не можна переносити відпустку на іншого працівника");
    if(vacationBlocked(old.from,old.to)||vacationBlocked(from,to))return;
    const moved=old.from!==from||old.to!==to;
    const moves=[...(old.moves||[])];
    if(moved){
      const reason=(prompt("Чому переносите відпустку?")||"").trim();
      if(!reason)return showToast("Перенесення скасовано");
      const by=window.wfActorName()||(prompt("Ваше ПІБ")||"").trim();
      if(!by)return;
      document.getElementById("wfActor").value=by;
      moves.push({before:old.from+" — "+old.to,after:from+" — "+to,reason,by,at:new Date().toLocaleString("uk-UA",{timeZone:"Europe/Kyiv"})});
    }
    state.vacations.splice(at, 1);
    const before = state.vacations.length;
    try { window.wfMoving=true; addNew(); } finally {window.wfMoving=false;}
    if (state.vacations.length === before) { state.vacations.splice(at, 0, old); return; }
    const updated=state.vacations[before];updated.moves=moves;
    refill(old);
    for(let t=Date.parse(from);t<=Date.parse(to);t+=86400000){
      const dt=new Date(t),y=dt.getUTCFullYear(),m=dt.getUTCMonth(),day=dt.getUTCDate(),key=getPeriodKey(y,m);
      if(!state.records[key]||isNonWorkingDay(y,m,day))continue;
      const cells=state.records[key][updated.empId] ||= {};
      if(cells[day]&&cells[day]!=="Р"&&cells[day]!==updated.code)continue;
      putCode(key,updated.empId,day,updated.code);
      if(updated.note){const notes=state.notes[key] ||= {}; (notes[updated.empId] ||= {})[day]=updated.note;}
    }
    saveState(); renderAll(); window.renderVacList(); stop();
    showToast("Зміни збережено");
  };
  const baseOpen = window.openVacModal;
  window.openVacModal = function () { stop(); baseOpen(); fillNorm(); };
})();
