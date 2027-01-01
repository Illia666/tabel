const stageNames = {
  legacy: "Раніше надіслано без погодження. Подайте на розгляд кадрів",
  draft: "Не подано", pending: "На розгляді у відділі кадрів",
  revoked: "Погодження скасовано. Виправте табель і подайте повторно",
  returned: "На доопрацюванні", corrected: "Подана копія (виправлена кадрами)", withdrawn: "Відкликано", approved: "Погоджено"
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
  if(previous?.key===currentReview?.key && previous?.version && previous.version===info?.version &&
     previous.stage!==stage && ["approved","returned","revoked"].includes(stage)){
    showToast(getDept(state.currentDept).short+" · "+hrLabel()+" · "+stageNames[stage]);
  }
  if (previous?.frozen && !info?.frozen) {
    refreshFormFromState();
    document.getElementById("fillDateInput").value = state.fillDate;
  }
  if (previous?.frozen || info?.frozen) renderTable();
  updateEditControls();
  document.querySelectorAll("[data-withdraw]").forEach(b => b.hidden = !canWithdraw(stage));
  document.querySelectorAll("[data-approved]").forEach(b => b.disabled = stage !== "approved");
  document.getElementById("submitSheet").textContent = ["returned","revoked","withdrawn"].includes(stage) ? "Подати повторно" : "Подати табель";
  window.paintFeedback?.();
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
  return {...s,currentDept:id,records:{[key]:s.records},notes:{[key]:s.notes},hours:{[key]:s.hours||{}}};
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

const feedback=document.createElement("div");
feedback.id="gridFeedback";
document.getElementById("reviewBar").after(feedback);
window.paintFeedback=()=>{
  feedback.replaceChildren();
  const info=activeReview();
  const cells=Array.from(document.querySelectorAll("#tabelBody .day-cell"));
  for(const td of cells) {
    if(td.classList.contains("cell-remark")) td.title=td.dataset.oldHint||"";
    td.classList.remove("cell-remark");
  }
  if(info?.stage!=="returned")return;
  for(const c of info.comments||[]){
    const td=cells.find(x=>x.dataset.emp===c.id && +x.dataset.day===c.day);
    const emp=state.employees.find(e=>e.id===c.id);
    if(td){
      td.classList.add("cell-remark");td.dataset.oldHint=td.title;
      td.title="Кадри · "+c.text;
    }
    const b=document.createElement("button");
    b.className="btn btn-sm";
    b.textContent=(emp?.name.split(",")[0]||"Працівник")+" · "+c.day+" число — "+c.text;
    b.onclick=()=>{
      if(!td)return;
      const search=document.getElementById("empSearch");
      search.value="";search.dispatchEvent(new Event("input"));
      td.scrollIntoView({block:"center",inline:"center"});td.focus({preventScroll:true});
    };
    feedback.append(b);
  }
};
function reviewDay(s,id,d){
  const code=s.records[id]?.[d]||"";
  const hours=workedHours(code,s.hours?.[id]?.[d]);
  return [code||"—",hourCodes.includes(code)?hours+" год":"",s.notes[id]?.[d]||"",s.holidays.includes(d)?"свято":""].filter(Boolean).join(" · ");
}
const editCodes=["Р","РС","РВ","ВЧ","РН","НУ","ВД","В","Д","ДО","НА","БЗ","ТН","К","Н","ІН","НН","ВП","ДД","НБ","ТВ","Ч","П","ПР","С","НЗ","ІВ","І"];
// Маленьке вікно редагування поверх перегляду. fields: [ключ, підпис, значення, варіанти].
function editForm(host,title,fields){
  return new Promise(resolve=>{
    const box=document.createElement("dialog");box.className="editBox";
    const form=document.createElement("form");form.method="dialog";
    const head=document.createElement("b");head.textContent=title;form.append(head);
    const inputs={};
    for(const [key,label,value,options] of fields){
      const row=document.createElement("label");row.textContent=label;
      const el=document.createElement(options?"select":"input");
      if(options)for(const o of options)el.add(new Option(o||"(порожньо)",o));
      else if(key==="hours"){el.type="number";el.min=0;el.max=24;el.step="0.01";}
      else if(key==="fillDate")el.type="date";
      el.value=value;row.append(el);form.append(row);inputs[key]=el;
    }
    const ok=document.createElement("button");ok.className="btn btn-success";ok.value="ok";ok.textContent="Застосувати";
    const no=document.createElement("button");no.className="btn btn-outline";no.value="";no.textContent="Скасувати";no.formNoValidate=true;
    form.append(ok,no);box.append(form);host.append(box);
    box.onclose=()=>{
      resolve(box.returnValue==="ok"?Object.fromEntries(Object.entries(inputs).map(([k,el])=>[k,el.value.trim()])):null);
      box.remove();
    };
    box.showModal();
  });
}
async function reviewSheet(id,archive=false) {
  const period=hrLabel();
  let r;
  try { r=await sheetRequest(archive?"tsVersion":"tsReview",id,period); }
  catch(e){alert(e.message);return;}
  if(!r.versions)return alert("Оновіть Google Apps Script для роботи з версіями.");
  const dialog=document.createElement("dialog");
  dialog.id="reviewModal";
  const pending=!archive && r.review.stage==="pending";
  const comments=[];
  const original=JSON.stringify(r.snapshot);
  let draft=JSON.parse(original), editing=false;
  const dirty=()=>JSON.stringify(draft)!==original;
  dialog.innerHTML='<h3></h3><div class="version-tools"><select aria-label="Версія табеля"></select><span></span></div>'+
    '<div class="reviewPaper"><div id="reviewSheetPage"></div></div><div class="version-detail"></div>'+
    '<div class="reviewActions">'+(archive?"":pending?'<textarea maxlength="1000" placeholder="Загальне зауваження або натисніть на клітинку табеля" aria-label="Причина повернення"></textarea>'+
    '<button class="btn btn-success" data-action="tsApprove">Погодити</button> <button class="btn btn-outline" data-edit>Редагувати</button> '+
    '<button class="btn btn-outline" data-signers hidden>Підписи та дата</button> <button class="btn btn-outline" data-reset hidden>Скинути виправлення</button> <button class="btn btn-outline" data-action="tsReturn">На доопрацювання</button> ':
    '<button class="btn btn-outline" data-action="tsRevoke">Скасувати погодження</button> ')+
    '</div><button class="btn btn-outline" data-close>Закрити</button>';
  const q=selector=>dialog.querySelector(selector);
  const paper=q(".reviewPaper"), page=q("#reviewSheetPage"), detail=q(".version-detail"), select=q("select");
  const latest=r.review.version;
  for(const v of [...r.versions].reverse()){
    select.add(new Option("№"+v.number+" · "+v.submitted+" · "+stageNames[v.stage],v.version));
  }
  function showVersion(v){
    const actionable=!archive && v.review.version===latest;
    const edited=actionable && pending && dirty();
    const s=edited?draft:v.snapshot, prev=edited?r.snapshot:v.previous;
    q(".reviewActions").hidden=!actionable;
    q("h3").textContent=(archive?"Архів · ":"")+getDept(id).short+" · "+period+" · "+stageNames[v.review.stage];
    const items=actionable && pending?comments:v.review.comments||[];
    page.innerHTML=reportHtml(reportData(id,s),true);
    const max=s.halfMode==="first_half"?15:getDaysInMonth(s.year,s.month);
    const differences=[];
    const targets=[];
    const prevPeople=new Map((prev?.employees||[]).map(e=>[e.id,e]));
    const changes=[];
    if(prev){
      for(const e of prev.employees)if(!s.employees.some(n=>n.id===e.id))changes.push("Вилучено · "+e.name);
      for(const field of ["fillDate","signerHead","signerHr"])if(prev[field]!==s[field])
        changes.push(({fillDate:"Дата",signerHead:"Керівник",signerHr:"Кадри"})[field]+" · "+prev[field]+" → "+s[field]);
    }
    const hourList=[];
    if(!s.hours)changes.push("Години для цієї архівної копії розраховано за стандартним графіком.");
    page.querySelectorAll("tr.ps-emp").forEach((tr,i)=>{
      const emp=s.employees[i], old=prevPeople.get(emp.id), name=emp.name.split(",")[0];
      const rec=s.records[emp.id]||{};
      const sum=totalHours(rec,s.hours?.[emp.id],max);
      hourList.push(name+" · "+sum+" год");
      tr.cells[3].title=sum+" год";
      if(prev && !old)changes.push("Додано · "+emp.name);
      if(old && ["name","dept","tabNo","num","sex"].some(k=>String(emp[k]??"")!==String(old[k]??"")))changes.push("Змінено дані · "+emp.name);
      for(let day=1;day<=max;day++){
        const td=tr.cells[day+3], value=reviewDay(s,emp.id,day);
        const previous=old?reviewDay(prev,emp.id,day):"";
        const description=name+", "+day+" число · "+(old && previous!==value?previous+" → ":"")+value;
        targets.push({td,id:emp.id,day,description});
        if(prev && (!old || previous!==value)){
          td.classList.add("cell-change");
          differences.push({td,description});
        }
        if(pending && actionable){
          td.dataset.reviewDay=day;
          td.onclick=async()=>{
            if(editing){
              const code=draft.records[emp.id]?.[day]||"";
              const a=await editForm(dialog,name+", "+day+" число",[
                ["code","Відмітка",code,["",...new Set([...editCodes,...(code?[code]:[])])]],
                ["hours","Години (порожньо — за замовчуванням)",draft.hours?.[emp.id]?.[day]??""]
              ]);
              if(!a)return;
              const rec=draft.records[emp.id]||={};
              draft.hours||={};
              const hours=draft.hours[emp.id]||={};
              if(a.code)rec[day]=a.code;else delete rec[day];
              if(a.code && hourCodes.includes(a.code))hours[day]=a.hours===""?8:+a.hours;
              else if(a.code)hours[day]=0;
              else delete hours[day];
              return redraw();
            }
            const i=items.findIndex(c=>c.id===emp.id && c.day===day);
            const text=prompt(description+"\nЗауваження кадрів (до 500 символів). Порожній текст видаляє зауваження.",items[i]?.text||"");
            if(text===null)return;
            if(text.trim().length>500)return alert("Максимум 500 символів");
            if(i>=0)items.splice(i,1);
            if(text.trim())items.push({id:emp.id,day,text:text.trim()});
            annotate();
          };
        }
      }
    });
    if(editing && actionable) page.querySelectorAll("tr.ps-emp").forEach((tr,i)=>{
      [tr.cells[1],tr.cells[2],tr.cells[3]].forEach(td=>{
        td.style.cursor="pointer";
        td.onclick=async()=>{
          const e=draft.employees[i];
          const a=await editForm(dialog,"Дані працівника",[["tabNo","Табельний номер",e.tabNo??""],["sex","Стать",e.sex||"",["","ч","ж"]],["name","ПІБ, посада",e.name]]);
          if(!a || !a.name)return;
          if(a.tabNo!==String(e.tabNo??""))e.tabNo=a.tabNo;
          e.name=a.name;e.sex=a.sex;redraw();
        };
      });
    });
    q(".version-tools span").textContent=[prev?"Змінено клітинок · "+differences.length+" (жовті)":"Перше подання",
      actionable&&pending?(editing?"Редагування: натисніть на день, табельний номер, стать або ПІБ":"Клік по дню — зауваження кадрів"):""].filter(Boolean).join(" · ");
    function annotate(){
      detail.replaceChildren();
      const line=(text,td)=>{
        const el=document.createElement(td?"button":"p");el.textContent=text;
        if(td)el.onclick=()=>td.scrollIntoView({block:"center",inline:"center"});
        detail.append(el);
      };
      if(v.review.reason)line(v.review.reason);
      for(const t of targets){
        const note=items.find(c=>c.id===t.id && c.day===t.day);
        t.td.classList.toggle("cell-remark",!!note);
        t.td.title=t.description+(note?" · Кадри: "+note.text:"");
        if(note)line(t.description+" — "+note.text,t.td);
      }
      changes.forEach(c=>line(c));
      differences.forEach(c=>{
        line(c.description,c.td);
        detail.lastChild.className="comparison";
      });
      const summary=document.createElement("details");
      summary.innerHTML="<summary>Години за працівниками</summary>";
      const list=document.createElement("p");list.textContent=hourList.join("\n");summary.append(list);detail.append(summary);
    }
    annotate();paper.scrollTop=0;
  }
  function redraw(){
    const top=paper.scrollTop,left=paper.scrollLeft;
    showVersion(r);
    paper.scrollTop=top;paper.scrollLeft=left;
    const approve=q('[data-action="tsApprove"]');
    if(approve)approve.textContent=dirty()?"Погодити з виправленнями":"Погодити";
    if(q("[data-reset]"))q("[data-reset]").hidden=!dirty();
  }
  if(pending){
    q("[data-edit]").onclick=()=>{
      if(select.value!==latest)return;
      editing=!editing;
      q("[data-edit]").textContent=editing?"Завершити редагування":"Редагувати";
      q("[data-signers]").hidden=!editing;
      redraw();
    };
    q("[data-signers]").onclick=async()=>{
      const a=await editForm(dialog,"Підписи та дата",[["signerHead","Керівник",draft.signerHead],["signerHr","Кадри",draft.signerHr],["fillDate","Дата заповнення",draft.fillDate]]);
      if(!a || !a.signerHead)return;
      Object.assign(draft,a);redraw();
    };
    q("[data-reset]").onclick=()=>{if(confirm("Скинути всі виправлення?")){draft=JSON.parse(original);redraw();}};
  }
  const mayClose=()=>!dirty() || confirm("Виправлення не збережено. Закрити без погодження?");
  dialog.oncancel=e=>{if(e.target===dialog && !mayClose())e.preventDefault();};
  select.onchange=async()=>{
    select.disabled=true;
    try{
      const v=select.value===latest?r:await sheetRequest("tsVersion",id,period,{version:select.value});
      showVersion(v);
    }catch(e){alert(e.message);select.value=latest;showVersion(r);}
    finally{select.disabled=false;}
  };
  showVersion(r);
  q("[data-close]").onclick=()=>{if(mayClose())dialog.close();};
  const fit=new ResizeObserver(()=>{page.style.zoom=Math.max(1,(paper.clientWidth-24)/(297*96/25.4));});
  fit.observe(paper);
  dialog.onclose=e=>{if(e.target!==dialog)return;fit.disconnect();dialog.remove();};
  dialog.querySelectorAll("[data-action]").forEach(button=>button.onclick=async()=>{
    if(select.disabled || select.value!==latest)return;
    let action=button.dataset.action;
    const reason=q("textarea")?.value.trim()||"";
    if(action==="tsReturn" && !reason && !comments.length){q("textarea").focus();return alert("Залиште зауваження в клітинці або вкажіть причину повернення.");}
    if(action==="tsRevoke" && !confirm("Скасувати погодження за "+period+" і повернути на доопрацювання?"))return;
    const edited=action==="tsApprove" && dirty();
    if(action==="tsReturn" && dirty() && !confirm("Ваші виправлення не збережуться. Повернути на доопрацювання?"))return;
    if(action==="tsApprove" && !confirm((!edited && (comments.length||reason)?"Зауваження не буде надіслано. ":comments.length?"Позначки в клітинках не буде надіслано. ":"")+(edited?"Погодити табель з вашими виправленнями":"Погодити табель")+" і записати його в Google Таблицю?"))return;
    if(edited)action="tsApproveEdited";
    dialog.querySelectorAll("button,select,textarea").forEach(b=>b.disabled=true);
    dialog.oncancel=e=>e.preventDefault();
    try{
      const result=await sheetRequest(action,id,period,{version:latest,reason,comments,...(edited&&{snapshot:draft})});
      dialog.close();
      const message=action.startsWith("tsApprove")?"Погоджено й записано в Google Таблицю":action==="tsRevoke"?"Погодження скасовано":"Повернуто на доопрацювання";
      if(result.notice==="failed")alert(message+". Лист не надіслано. Перевірте дозвіл на пошту та ліміт листів.");
      else showToast(message+(result.notice==="sent"?" · Лист надіслано":" · Листи вимкнено"));
    }catch(e){
      alert(e.message.startsWith("Невідома дія")?"Оновіть Google Apps Script: нова версія ще не розгорнута.":e.message);dialog.oncancel=ev=>{if(ev.target===dialog && !mayClose())ev.preventDefault();};
      dialog.querySelectorAll("button,select,textarea").forEach(b=>b.disabled=false);
    }finally{window.refreshDeadline(true);if(!archive)loadHr();}
  });
  document.body.append(dialog);dialog.showModal();
}
