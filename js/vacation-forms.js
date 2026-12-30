const Z_GEN = {d01:"Департаменту розвитку сімейних форм виховання та усиновлення",d02:"Департаменту надання соціальної підтримки у сфері захисту прав дітей",d03:"Департаменту моніторингу та захисту прав дітей",d04:"Управління координації та методичного забезпечення з питань захисту прав дітей",d05:"Відділу запобігання дитячій бездоглядності та насильству стосовно дітей",d06:"Управління фінансового забезпечення, бухгалтерського обліку та звітності",d07:"Управління документообігу",d08:"Управління стратегічного розвитку, аналізу робочих процесів та міжнародного співробітництва",d09:"Управління правового забезпечення",d10:"Відділу управління персоналом",d11:"Відділу з питань цифрового розвитку та інновацій, цифрових трансформацій і цифровізації",d12:"Відділу матеріально-технічного та господарського забезпечення",d13:"Сектору з кіберзахисту",d14:"Сектору внутрішнього аудиту",d15:"Сектору з питань публічних закупівель",d16:"Сектору з питань запобігання корупції",d17:"головного спеціаліста з мобілізаційної роботи",d18:"головного спеціаліста з режимно-секретної роботи",d19:"головного спеціаліста з охорони праці та цивільного захисту"};
const Z_W = "відповідно до Закону України «Про відпустки»";
const Z_T = [
 ["щорічну основну оплачувану відпустку","",1],
 ["частину щорічної основної оплачуваної відпустки","",1],
 ["щорічну додаткову оплачувану відпустку","",1],
 ["відпустку без збереження заробітної плати (за згодою сторін)","відповідно до статті 26 Закону України «Про відпустки»"],
 ["відпустку без збереження заробітної плати на період воєнного стану","відповідно до частини третьої статті 12 Закону України «Про організацію трудових відносин в умовах воєнного стану»"],
 ["відпустку без збереження заробітної плати (виїзд за кордон / статус ВПО, до 90 днів)","відповідно до частини четвертої статті 12 Закону України «Про організацію трудових відносин в умовах воєнного стану»"],
 ["відпустку без збереження заробітної плати (в обов’язковому порядку)","відповідно до статті 25 Закону України «Про відпустки»"],
 ["додаткову відпустку працівникам, які мають дітей","відповідно до статті 19 Закону України «Про відпустки»"],
 ["додаткову відпустку у зв’язку з навчанням",Z_W],
 ["відпустку у зв’язку з вагітністю та пологами","відповідно до статті 17 Закону України «Про відпустки»"],
 ["відпустку для догляду за дитиною до досягнення нею трирічного віку","відповідно до статті 18 Закону України «Про відпустки»"]];
const zEl = id => document.getElementById(id);
const Z_SERVICE = "Державної служби України у справах дітей";
const Z_RECIPIENTS = new Map([
  ["zozulia", ["Валентина Зозуля", "Голові " + Z_SERVICE, "Валентині Зозулі"]],
  ["vereta", ["Любов Верета", "Заступниці Голови " + Z_SERVICE, "Любові Вереті"]],
  ["kravchuk", ["Лілія Кравчук", "Заступниці Голови " + Z_SERVICE, "Лілії Кравчук"]],
  ["patskan", ["Олександр Пацкан", "Заступникові Голови " + Z_SERVICE + " з питань цифрового розвитку, цифрових трансформацій і цифровізації", "Олександрові Пацкану"]]
]);
function zApplyRecipient() {
  const preset = Z_RECIPIENTS.get(zEl("zRecipient").value);
  for (const [i, id] of ["zTo", "zToName"].entries()) {
    zEl(id).readOnly = !!preset;
    if (preset) zEl(id).value = preset[i + 1];
  }
}
function zRestoreRecipient(values = {}) {
  const key = values.zRecipient;
  if (Z_RECIPIENTS.has(key)) zEl("zRecipient").value = key;
  else if (key === "other" || values.zToName) {
    const exact = [...Z_RECIPIENTS].find(([, p]) => values.zTo === p[1] && values.zToName === p[2]);
    zEl("zRecipient").value = exact ? exact[0] : "other";
    zEl("zTo").value = values.zTo || "Голові " + Z_SERVICE;
    zEl("zToName").value = values.zToName || "";
  } else zEl("zRecipient").value = "zozulia";
  zApplyRecipient();
}
function zAskod() { return zEl("zFormat").value === "askod"; }
function zSaveFormPrefs() {
  try {
    localStorage.setItem("zFormPrefs", JSON.stringify(Object.fromEntries(
      ["zFormat", "zRecipient", "zTo", "zToName", "zHead"].map(id => [id, zEl(id).value])
    )));
  } catch (e) {}
}
function zGen(full) {
  const p = full.trim().split(/\s+/); if (p.length !== 3) return full.trim();
  let [s, n, o] = p;
  if (/на$/.test(o)) {
    s = /(ова|єва|ева|іна|їна|ина|ська|цька|зька|на)$/.test(s) ? s.slice(0,-1) + "ої" : s;
    n = /ія$/.test(n) ? n.slice(0,-1)+"ї" : /я$/.test(n) ? n.slice(0,-1)+"і" : /[гкхжчш]а$/.test(n) ? n.slice(0,-1)+"і" : /а$/.test(n) ? n.slice(0,-1)+"и" : n;
    o = o.slice(0,-1) + "и";
  } else if (/(ич|іч)$/.test(o)) {
    s = /ий$/.test(s) ? s.slice(0,-2)+"ого" : /ко$/.test(s) ? s.slice(0,-1)+"а" : /[йь]$/.test(s) ? s.slice(0,-1)+"я" : /[бвгджзклмнпрстфхцчшщ]$/i.test(s) ? s+"а" : s;
    n = /(я)$/.test(n) ? n.slice(0,-1)+"і" : /[йь]$/.test(n) ? n.slice(0,-1)+"я" : /о$/.test(n) ? n.slice(0,-1)+"а" : /а$/.test(n) ? n.slice(0,-1)+"и" : n+"а";
    o += "а";
  }
  return [s,n,o].join(" ");
}
function zPosGen(t) {
  return t.replace(/головний/i,"головного").replace(/провідний/i,"провідного").replace(/спеціаліст(?!а)/i,"спеціаліста").replace(/начальник(?!а)/i,"начальника").replace(/заступник(?!а)/i,"заступника").replace(/завідувач(?!а)/i,"завідувача").replace(/директор(?!а)/i,"директора");
}
// Прибирає з посади назву підрозділу, яка вже є далі в шапці
function zCut(pos, unit) {
  const low = unit.toLowerCase();
  for (const m of pos.matchAll(/(^|\s)(управл|відділ|сектор|департамент)[а-яіїє]*/gi)) {
    const rest = pos.slice(m.index + m[0].length).trim().toLowerCase();
    if (low.startsWith(m[2].toLowerCase()) && (!rest || low.includes(rest))) return pos.slice(0, m.index).trim();
  }
  return pos;
}
function zFill() {
  const e = state.employees[zEl("zEmp").value] || {name:"",dept:""};
  const i = e.name.indexOf(","), fio = i < 0 ? e.name : e.name.slice(0,i), pos = i < 0 ? "" : zPosGen(e.name.slice(i+1).trim());
  const id = state.currentDept, main = Z_GEN[id];
  let unit = main;
  const sub = (e.dept || "").replace(/\s+/g," ").trim();
  if (sub && sub !== getDept(id).name) unit = sub.replace(/^Відділ(?=\s)/,"відділу").replace(/^Сектор(?=\s)/,"сектору") + " " + main;
  zEl("zName").value = zGen(fio);
  zEl("zPos").value = ["d17","d18","d19"].includes(id) ? main : (zCut(pos, unit) + " " + unit).trim();
}
function zBasis() { zEl("zBase").value = Z_T[zEl("zType").value][1]; }
function openZayava() {
  zEl("zEmp").innerHTML = state.employees.map((e,i) => `<option value="${i}">${psEsc(e.name)}</option>`).join("");
  zEl("zType").innerHTML = Z_T.map((t,i) => `<option value="${i}">${t[0]}</option>`).join("");
  zEl("zRecipient").replaceChildren(...[...Z_RECIPIENTS].map(([key, p]) => new Option(p[0], key)), new Option("Інший адресат (ввести вручну)", "other"));
  let prefs = {};
  try {
    prefs = JSON.parse(localStorage.getItem("zFormPrefs")) || {
      zToName: localStorage.getItem("zToName") || "", zHead: localStorage.getItem("zHead") || ""
    };
  } catch (e) {}
  zRestoreRecipient(prefs);
  zEl("zFormat").value = prefs.zFormat === "askod" ? "askod" : "paper";
  zEl("zHead").value = prefs.zHead || "";
  zEl("zHelp").checked = false; zFill(); zBasis(); zLogDraw(); zEl("zModal").classList.add("open"); zUpdate();
}
function zWords(n) {
  const u = ["","один","два","три","чотири","п’ять","шість","сім","вісім","дев’ять","десять","одинадцять","дванадцять","тринадцять","чотирнадцять","п’ятнадцять","шістнадцять","сімнадцять","вісімнадцять","дев’ятнадцять"];
  const d = ["","","двадцять","тридцять","сорок","п’ятдесят","шістдесят","сімдесят","вісімдесят","дев’яносто"];
  const h = ["","сто","двісті","триста","чотириста","п’ятсот","шістсот","сімсот","вісімсот","дев’ятсот"];
  if (n > 999) return String(n);
  const r = n % 100;
  return [h[Math.floor(n / 100)], r < 20 ? u[r] : d[Math.floor(r / 10)] + " " + u[r % 10]].join(" ").trim();
}
function zContent() {
  const v = id => zEl(id).value.trim(), t = Z_T[zEl("zType").value];
  if (!t) return null;
  const a = new Date(zEl("zFrom").value + "T12:00"), n = parseInt(zEl("zDays").value,10);
  if (isNaN(a) || !(n > 0)) return null;
  const from = a.toLocaleDateString("uk-UA", { day: "numeric", month: "long", year: "numeric" }).replace(/\s*р\.?$/, " року");
  const days = n%10===1 && n%100!==11 ? "календарний день" : [2,3,4].includes(n%10) && ![12,13,14].includes(n%100) ? "календарні дні" : "календарних днів";
  const emp = state.employees[zEl("zEmp").value] || { name: "" };
  const p = emp.name.split(",")[0].trim().split(/\s+/);
  const short = p.length === 3 ? `${p[0]} ${p[1][0]}.${p[2][0]}.` : p.join(" ");
  return {
    to: [v("zTo"), v("zToName"), v("zPos"), v("zName")],
    body: `Прошу надати мені з ${from} ${t[0].replace(/ \(.*\)/,"")} тривалістю ${n} (${zWords(n)}) ${days}${t[2] && v("zYear") ? " за період роботи " + v("zYear") : ""}${v("zBase") ? " " + v("zBase") : ""}${t[2] && zEl("zType").value < 2 && zEl("zHelp").checked ? " та виплатити грошову допомогу відповідно до статті 57 Закону України «Про державну службу»" : ""}.`,
    attachments: v("zAdd") ? "Додатки: " + v("zAdd") + "." : "",
    short, head: v("zHead")
  };
}
function zHtml() {
  const c = zContent();
  if (!c) return "";
  const lines = c.to.map((line, i) => i === 1 && !line && !zAskod() ? "____________________" : line);
  return `<!DOCTYPE html><html lang="uk"><meta charset="utf-8"><style>@page{size:A4;margin:20mm 15mm 20mm 30mm}@media screen{body{padding:0 12px}}body{font:14pt/1.5 "Times New Roman",serif}.to{margin-left:50%}p{text-indent:1.25cm;text-align:justify}h3{text-align:center}table.s{margin-top:30px;border-collapse:collapse}table.s td{vertical-align:top;padding:0}.x{display:grid;grid-template-columns:1fr 1fr 1fr;margin-top:30px}.s span:nth-child(2){text-align:center}.s span:nth-child(3){text-align:right}.r{display:flex;justify-content:space-between;margin-top:30px}</style>
<div class="to">${lines.filter(Boolean).map(line => psEsc(line).replace(/\r?\n/g, "<br>")).join("<br>")}</div>
<h3>ЗАЯВА</h3><p>${psEsc(c.body)}</p>
${c.attachments ? `<p>${psEsc(c.attachments)}</p>` : ""}
${zAskod() ? "" : `<table width="100%" class="s"><tr><td width="33%">«___»&nbsp;______&nbsp;20__&nbsp;р.</td><td width="34%" align="center">______________<br><small>(підпис)</small></td><td width="33%" align="right">${psEsc(c.short)}</td></tr></table>
<table width="100%" class="s"><tr><td width="60%">ПОГОДЖЕНО<br>Керівник структурного підрозділу</td><td align="right">______________</td></tr></table>
<table width="100%" class="s"><tr><td width="60%">Відділ управління персоналом</td><td align="right">______________</td></tr></table>
<table width="100%" class="s"><tr><td width="50%">ПОГОДЖЕНО<br>Голова Державної служби України<br>у справах дітей</td><td align="right">______________ ${psEsc(c.head)}<br>«___»&nbsp;______&nbsp;20__&nbsp;р.</td></tr></table>`}</html>`;
}
// Робочий рік, на який припадає перший день відпустки
function zPeriod() {
  const h = zEl("zHire").value, a = zEl("zFrom").value;
  if (!h || !a || a < h) return;
  const hire = new Date(h + "T12:00"), from = new Date(a + "T12:00");
  const at = y => new Date(y, hire.getMonth(), hire.getDate(), 12);
  let y = from.getFullYear(); if (at(y) > from) y--;
  const end = at(y + 1); end.setDate(end.getDate() - 1);
  zEl("zYear").value = `з ${at(y).toLocaleDateString("uk-UA")} по ${end.toLocaleDateString("uk-UA")}`;
}
function zUpdate(ev) {
  const id = ev && ev.target.id, emp = state.employees[zEl("zEmp").value];
  if (id === "zRecipient") zApplyRecipient();
  if (["zFormat", "zRecipient", "zTo", "zToName", "zHead"].includes(id)) zSaveFormPrefs();
  zEl("zApprovalFields").hidden = zAskod();
  zEl("zWordBtn").textContent = zAskod() ? "⬇️ Word для АСКОД (.docx)" : "⬇️ Word";
  zEl("zFormatHint").textContent = zAskod() ? "У файлі лише шапка, заголовок і текст заяви. Без полів для підписів і погодження." : "Містить поля для підписів і погодження.";
  const key = "zHire_" + state.currentDept + "_" + (emp && emp.id);
  try {
    if (id === "zHire") localStorage.setItem(key, zEl("zHire").value);
    else if (!id || id === "zEmp") { zEl("zHire").value = localStorage.getItem(key) || ""; zEl("zYear").value = ""; }
  } catch (e) {}
  if (id !== "zYear") zPeriod();
  zEl("zAnnual").style.display = Z_T[zEl("zType").value][2] ? "" : "none";
  const a = new Date(zEl("zFrom").value + "T12:00"), n = parseInt(zEl("zDays").value, 10);
  let hint = "";
  if (!isNaN(a) && n > 0) { a.setDate(a.getDate() + n - 1); hint = "Останній день відпустки: " + a.toLocaleDateString("uk-UA"); }
  zEl("zHint").textContent = hint && hint + zBalance() + zOverlap();
  zEl("zView").srcdoc = zHtml() || "<p style='font-family:sans-serif;color:#777'>Вкажіть дату початку та кількість днів</p>";
}
zEl("zModal").addEventListener("input", zUpdate);
zEl("zModal").addEventListener("change", zUpdate);
const Z_CODES = ["В","В","Д","НА","НА","НА","БЗ","ДО","Н","ВП","ДД"];
function zToSchedule() {
  const emp = state.employees[zEl("zEmp").value], from = zEl("zFrom").value, n = parseInt(zEl("zDays").value, 10);
  if (!emp || !from || !(n > 0)) { alert("Вкажіть дату початку та кількість днів"); return; }
  const d = new Date(from + "T12:00"); d.setDate(d.getDate() + n - 1);
  const to = [d.getFullYear(), _p2(d.getMonth() + 1), _p2(d.getDate())].join("-");
  if ((state.vacations || []).some(v => v.empId === emp.id && v.from <= to && v.to >= from)) { alert("У графіку вже є відпустка цього працівника на ці дати"); return; }
  if (vacationBlocked(from,to)) return;
  const code = Z_CODES[zEl("zType").value];
  state.vacations.push({ empId: emp.id, code, from, to, note: "" });
  applyVacationsToMonth(state.year, state.month);
  saveState(); renderAll();
  showToast(`Додано в графік відпусток з кодом «${code}»`);
}
function zPrint() {
  const h = zHtml(); if (!h) { alert("Вкажіть дату початку та кількість днів"); return; }
  zSaveFormPrefs();
  zRemember();
  const fr = document.createElement("iframe");
  fr.style.cssText = "position:fixed;width:0;height:0;border:0";
  fr.onload = () => { fr.contentWindow.focus(); fr.contentWindow.print(); };
  fr.srcdoc = h; document.body.appendChild(fr);
  setTimeout(() => fr.remove(), 120000);
}
