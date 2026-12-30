(() => {
 const banner=document.createElement("div");
 banner.id="deadlineBanner";
 banner.style.cssText="padding:12px 16px;margin:12px 0;border-radius:10px;font-weight:600;font-size:14px";
 document.querySelector(".table-card").before(banner);
 let last="",version=0;
 async function refresh(force=false,refreshReport=false){
   const id=state.currentDept, period=hrLabel(), key=reviewKey(), token=getPin(id);
   if(!force && last===key+token)return;
   last=key+token;
   const seq=++version,day=state.halfMode==="first_half"?15:new Date(state.year,state.month+1,0).getDate();
   const date=String(day).padStart(2,"0")+"."+String(+state.month+1).padStart(2,"0")+"."+state.year;
   const title="Строк подання за "+period+" — "+date+" до 12:00 (Київ)";
   banner.style.background="#e7eff9";banner.style.color="#123251";
   banner.textContent=title;
   if(currentReview?.key!==key) showReview(null);
   if(refreshReport && cloudUrl() && !token) {
     cloudSkip[id]=false;
     await cloudPull();
     return;
   }
   if(!cloudUrl()||!token){
     showReview(null,"Для перевірки статусу підключіть таблицю та введіть PIN підрозділу.");
     return;
   }
   try{
     const resp=await fetch(cloudUrl(),{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({action:"dlStatus",refreshReport,periodLabel:period,deptId:id,pin:token})});
     const r=await resp.json();
     if(seq!==version || key!==reviewKey())return;
     if(r.status!=="ok")throw Error();
     const valid = r.review && r.locks;
     showReview(valid ? {...r.review,locks:r.locks,frozen:cleanData(r.frozen)} : null,
       valid ? "" : "Оновіть Google Apps Script, щоб перевірити доступ до редагування.");
     const late=["Прострочено","Із запізненням"].includes(r.timing);
     banner.style.background=late?"#ffebe5":r.sentAt?"#daf6ec":"#fff3ce";
     banner.style.color=late?"#972d18":r.sentAt?"#07594c":"#684500";
     banner.textContent=title+" · "+r.timing+(r.firstAt?" · Перше подання "+r.firstAt:r.sentAt?" · Останнє оновлення "+r.sentAt:late?" · Подання відкрите":"");
   }catch{if(seq===version && key===reviewKey()){showReview(null);banner.textContent=title+" · Статус не підтверджено";}}
 }
 window.refreshDeadline=refresh;
 refresh();
 setInterval(()=>{if(!document.hidden)refresh(true)},60000);
 window.addEventListener("focus",()=>refresh(true));
 if(LOCKED_DEPT)return;
 const b=document.createElement("button");
 b.className="btn btn-outline btn-sm";b.textContent="🔔 Строки та відповідальні";
 document.querySelector('#hrModal button[onclick^="printAllDepts"]').after(b);
 b.onclick=async()=>{
   let cfg;
   b.disabled=true;
   try{cfg=await serverCall({action:"dlGet"});if(cfg.status!=="ok")throw Error();}
   catch{showToast("Не вдалося завантажити налаштування. Перевірте Apps Script і PIN кадрів.");return;}
   finally{b.disabled=false;}
   const modal=document.createElement("div");modal.className="modal-backdrop open";modal.id="dlAdmin";
   modal.innerHTML=`<style>
    #dlAdmin .modal{width:97%;max-width:1200px;max-height:94vh;overflow:auto}
    #dlAdmin input:not([type=checkbox]){border:1px solid #bdcddd;border-radius:6px;min-width:175px;padding:8px;width:100%;box-sizing:border-box}
    #dlAdmin input[type=checkbox]{width:18px;height:18px;vertical-align:middle}
    #dlAdmin th{position:sticky;top:0;background:#102c49;color:white}
    #dlAdmin .dlrow{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:12px 0}
    #dlAdmin .dlrow label{flex:1;min-width:190px}
    #dlAdmin td:first-child{min-width:195px}
   </style><form class="modal"><h3>Строки подання та нагадування</h3>
    <p>Перша половина — 15 числа до 12:00. Повний місяць — останнього календарного дня до 12:00 за Києвом. Запізнілі табелі приймаються.</p>
    <div class="dlrow"><label><input type="checkbox" name="active"> Нагадування про строки</label><label>Пошта кадрів<input type="email" name="hr"></label>
    <label>Додаткові вихідні через кому<input name="holidays" placeholder="РРРР-ММ-ДД"></label></div>
    <label><input type="checkbox" name="decisions"> Сповіщати позначені підрозділи про погодження та повернення на доопрацювання</label>
    <small>Нагадування о 09:00 за 3 дні, за день і в день подання, а також о 10:00. Після 12:00 — відповідальному й кадрам. Наступного робочого дня о 09:00 — керівнику. Без адреси копія не надсилається.</small>
    <p id="dlInfo"></p>
    <div style="max-height:43vh;overflow:auto"><table class="hr-tbl"><thead><tr><th>Підрозділ</th><th>ПІБ відповідального</th><th>Email відповідального</th><th>Email керівника</th><th>Листи</th></tr></thead><tbody></tbody></table></div>
    <div class="dlrow"><button type="submit" class="btn btn-success">Зберегти</button><button type="button" class="btn btn-outline">Закрити</button><span role="status"></span></div></form>`;
   const form=modal.querySelector("form"), f=form.elements,msg=modal.querySelector('[role="status"]');
   f.decisions.checked=!!cfg.decisions;f.active.checked=cfg.active;f.hr.value=cfg.hr;f.holidays.value=cfg.holidays;
   modal.querySelector("#dlInfo").textContent=cfg.installed?"Остання перевірка: "+(cfg.last||"очікується"):"Для автоматичних листів запустіть installTimesheetReminders у Apps Script.";
   const rows=DEPARTMENTS.map(d=>{
     const tr=modal.querySelector("tbody").insertRow();tr.insertCell().textContent=d.name;
     const c=cfg.contacts[d.id]||{}, inputs={};
     for(const k of ["name","email","lead","enabled"]){
       const el=document.createElement("input");el.type=k==="enabled"?"checkbox":k==="name"?"text":"email";
       if(k==="enabled")el.checked=!!c[k];else el.value=c[k]||"";
       el.setAttribute("aria-label",d.name+" "+k);tr.insertCell().append(el);inputs[k]=el;
     }
     const required=()=>{inputs.name.required=inputs.email.required=inputs.enabled.checked};
     inputs.enabled.onchange=required;required();return [d.id,inputs];
   });
   let dirty=false;
   form.oninput=()=>{dirty=true;msg.textContent="Є незбережені зміни";};
   form.querySelector('[type=button]').onclick=()=>{if(!dirty||confirm("Закрити без збереження?"))modal.remove()};
   form.onsubmit=async ev=>{
     ev.preventDefault();
     const contacts={};
     rows.forEach(([id,c])=>contacts[id]={name:c.name.value.trim(),email:c.email.value.trim(),lead:c.lead.value.trim(),enabled:c.enabled.checked});
     if(f.active.checked&&!cfg.active&&!confirm("Увімкнути автоматичні листи для позначених підрозділів?"))return;
     const payload={action:"dlSave",decisions:f.decisions.checked,contacts,site:location.origin+location.pathname,version:cfg.version,hr:f.hr.value.trim(),holidays:f.holidays.value,active:f.active.checked};
     Array.from(f).forEach(x=>x.disabled=true);msg.textContent="Збереження…";
     try{const r=await serverCall(payload);if(r.status!=="ok")throw Error(r.message||"Перевірте налаштування");
       cfg=r;dirty=false;msg.textContent="Збережено";
     }catch(e){msg.textContent="Не збережено. "+e.message;}
     finally{Array.from(f).forEach(x=>x.disabled=false);}
   };
   document.body.append(modal);
 };
})();
