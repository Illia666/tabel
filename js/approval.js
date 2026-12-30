const stageNames = {
  legacy: "Раніше надіслано без погодження. Подайте на розгляд кадрів",
  draft: "Не подано", pending: "На розгляді у відділі кадрів",
  revoked: "Погодження скасовано. Виправте табель і подайте повторно",
  returned: "На доопрацюванні", withdrawn: "Відкликано", approved: "Погоджено"
};
let currentReview;
const canWithdraw = stage => stage === "pending" || stage === "revoked";
function reviewKey() {
  return JSON.stringify([cloudUrl(),state.currentDept,hrLabel()]);
}
let submittingKey = "";
let knownLocks;
function activeReview() {
  return currentReview?.key === reviewKey() ? currentReview : null;
}
function protectedDays(key = getPeriodKey(state.year,state.month)) {
  return knownLocks?.dept === state.currentDept && knownLocks.url === cloudUrl() ? knownLocks.days[key] || 0 : 0;
}
function sheetReadOnly() {
  const info = activeReview();
  return !!submittingKey || !info || ["pending","approved"].includes(info.stage)
    || protectedDays() >= getActiveMaxDay(state.year,state.month);
}
function editBlocked(day) {
  if (!sheetReadOnly() && (!day || (day > protectedDays() && day <= getActiveMaxDay(state.year,state.month)))) return false;
  showToast(activeReview() ? "Редагування цього періоду заблоковано" : "Спочатку перевірте статус табеля");
  return true;
}
function vacationBlocked(from,to) {
  if (editBlocked()) return true;
  const clash = Object.entries(activeReview().locks).some(([k,n]) => from <= k+"-"+n && to >= k+"-01");
  if (clash) showToast("Дати перетинаються з поданим або погодженим табелем");
  return clash;
}
function updateEditControls() {
  const locked = sheetReadOnly();
  const controls = [
    "#fillDateInput","#signerHead","#signerHr","#holidayModeSelect",
    ".quick-event-box input",".quick-event-box select",".quick-event-box button",
    "#empModalList input","#empModalList button","#noteModalInput",
    ...["fillDefaultWorkdays","clearMonth","carryOverAbsences","openEmpModal","addEmployee","resetEmployeesDefault",
        "addVacation","saveCellNote","applyVacationsNow","zToSchedule","syncFromGoogleSheets"].map(fn=>'button[onclick^="'+fn+'("]')
  ];
  document.querySelectorAll(controls.join(",")).forEach(el => el.disabled = locked);
  document.getElementById("submitSheet").disabled = locked;
  document.getElementById("holidayModeSelect").disabled = locked || protectedDays() > 0;
  const table = document.getElementById("tabelTable");
  table.setAttribute("aria-readonly", String(locked));
  const until = protectedDays(), max = getActiveMaxDay(state.year,state.month);
  table.querySelectorAll(".day-th,.day-cell").forEach(el => {
    const day = el.cellIndex - 2;
    const disabled = locked || day <= until || day > max;
    el.classList.toggle("review-locked",disabled);
    el.setAttribute("aria-disabled",String(disabled));
    if (disabled && el.classList.contains("day-th")) el.title = "Редагування заблоковано";
    if (!disabled && el.classList.contains("day-th")) el.title = "Натисніть, щоб позначити/зняти святковий день";
  });
  if (locked) {
    closeNoteModal();
    closeEmpModal();
  }
  window.refreshSelectionLock?.(locked);
}

function showReview(info, message) {
  const previous = currentReview;
  if (info) knownLocks = {dept:state.currentDept,url:cloudUrl(),days:info.locks};
  currentReview = info && {...info, key: reviewKey()};
  const stage = info?.stage;
  if (previous?.frozen && !info?.frozen) {
    refreshFormFromState();
    document.getElementById("fillDateInput").value = state.fillDate;
  }
  if (previous?.frozen || info?.frozen) renderTable();
  updateEditControls();
  document.querySelectorAll("[data-withdraw]").forEach(b => b.hidden = !canWithdraw(stage));
  document.querySelectorAll("[data-approved]").forEach(b => b.disabled = stage !== "approved");
  const label = document.getElementById("reviewStatus");
  label.dataset.stage = stage || "";
  label.textContent = message || [
    stageNames[stage] || "Статус не перевірено",
    info?.reason,
    (["pending","approved"].includes(stage) || protectedDays() >= getActiveMaxDay(state.year,state.month)) && "Редагування заблоковано",
    state.halfMode === "first_half" && protectedDays() > 15 && !info?.frozen && "За цей місяць уже подано повний табель",
    !sheetReadOnly() && protectedDays() === 15 && "Дні 1–15 заблоковані через поданий аванс",
    stage === "pending" && "Щоб змінити подану копію, відкличте її та подайте знову.",
    stage === "approved" ? "Друк, PDF та Excel містять погоджену копію." : "Друк, PDF та Excel доступні після погодження."
  ].filter(Boolean).join(" · ");
}

async function sheetRequest(action,deptId,periodLabel,options={}) {
  if (!cloudUrl()) throw Error("Підключіть Google Таблицю");
  const r = await serverCall({action,deptId,periodLabel,...options});
  if (r.status !== "ok") throw Error(r.message || "Перевірте версію Apps Script");
  return r;
}
async function withdrawSheet() {
  const info = currentReview;
  if (info?.key !== reviewKey() || !canWithdraw(info.stage) || !confirm("Відмінити надсилання табеля за " + hrLabel() + "? Чернетка збережеться.")) return;
  const buttons = document.querySelectorAll("[data-withdraw], #submitSheet");
  buttons.forEach(b => b.disabled = true);
  try {
    await sheetRequest("tsWithdraw",state.currentDept,hrLabel(),{version:info.version});
    showToast("Подання відкликано");
  } catch(e) { alert(e.message); }
  finally {
    await window.refreshDeadline(true);
    buttons.forEach(b => { if (b.hasAttribute("data-withdraw")) b.disabled = false; });
  }
}

// Дані для файлів беруться виключно з серверної копії.
function reportData(id,s) {
  const key = getPeriodKey(s.year,s.month);
  return {...s,currentDept:id,records:{[key]:s.records},notes:{[key]:s.notes}};
}
async function approvedReport() {
  const key = reviewKey(), id = state.currentDept;
  if (currentReview?.key !== key || currentReview.stage !== "approved") {
    showToast("Спочатку потрібне погодження кадрів");
    return;
  }
  try {
    const r = await sheetRequest("tsExport",id,hrLabel());
    if (key === reviewKey() && r.review.stage === "approved") return reportData(id,r.snapshot);
  } catch(e) { showToast(e.message); window.refreshDeadline(true); }
}
async function approvedDepartments() {
  const period = hrLabel(), result = [];
  const {rows} = await serverCall({action:"overview",periodLabel:period});
  if (!rows) throw Error("Немає доступу до кадрової панелі");
  for (const row of rows.filter(x => x.review?.stage === "approved")) {
    const r = await sheetRequest("tsExport",row.id,period);
    result.push({id:row.id,name:row.name,data:reportData(row.id,r.snapshot)});
  }
  if (period !== hrLabel()) throw Error("Період змінився. Повторіть дію.");
  if (!result.length) throw Error("Немає погоджених табелів за цей період");
  return result;
}

async function reviewSheet(id) {
  const period = hrLabel();
  let r;
  try { r = await sheetRequest("tsReview",id,period); }
  catch(e) { alert(e.message); return; }
  const dialog = document.createElement("dialog");
  dialog.id = "reviewModal";
  const pending = r.review.stage === "pending";
  dialog.innerHTML = '<h3></h3><div class="reviewPaper"><div id="reviewSheetPage"></div></div>' +
    (pending ? '<textarea maxlength="1000" required placeholder="Причина повернення на доопрацювання" aria-label="Причина повернення"></textarea>' +
    '<button class="btn btn-success" data-action="tsApprove">Погодити</button> <button class="btn btn-outline" data-action="tsReturn">На доопрацювання</button> ' :
    '<button class="btn btn-outline" data-action="tsRevoke">Скасувати погодження</button> ') +
    '<button class="btn btn-outline" data-close>Закрити</button>';
  dialog.querySelector("h3").textContent = stageNames[r.review.stage] + " · " + period + " · " + r.review.submitted;
  dialog.querySelector("#reviewSheetPage").innerHTML = reportHtml(reportData(id,r.snapshot),true);
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  const paper = dialog.querySelector(".reviewPaper");
  const page = dialog.querySelector("#reviewSheetPage");
  const fit = new ResizeObserver(() => {
    page.style.zoom = Math.max(1, (paper.clientWidth - 24) / (297 * 96 / 25.4));
  });
  fit.observe(paper);
  dialog.onclose = () => { fit.disconnect(); dialog.remove(); };
  dialog.querySelectorAll("[data-action]").forEach(button => button.onclick = async () => {
    const action = button.dataset.action, reason = dialog.querySelector("textarea")?.value.trim() || "";
    if (action === "tsReturn" && !reason) { dialog.querySelector("textarea").value = ""; dialog.querySelector("textarea").reportValidity(); return; }
    if (action === "tsRevoke" && !confirm("Скасувати погодження за " + period + "? Табель повернеться на доопрацювання. Друк і завантаження заблокуються, а Google Таблиця позначить копію як скасовану.")) return;
    if (action === "tsApprove" && !confirm("Погодити табель і записати його в Google Таблицю?")) return;
    dialog.querySelectorAll("button").forEach(b => b.disabled = true);
    dialog.oncancel = e => e.preventDefault();
    try {
      await sheetRequest(action,id,period,{version:r.review.version,reason});
      dialog.close();
      showToast(action === "tsApprove" ? "Погоджено й записано в Google Таблицю" : action === "tsRevoke" ? "Погодження скасовано" : "Повернуто на доопрацювання");
    } catch(e) {
      alert(e.message);
      dialog.oncancel = null;
      dialog.querySelectorAll("button").forEach(b => b.disabled = false);
    } finally { window.refreshDeadline(true); loadHr(); }
  });
  document.body.append(dialog);
  dialog.showModal();
}
