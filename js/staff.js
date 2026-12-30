(() => {
 const esc=v=>psEsc(String(v??"")), el=id=>document.getElementById(id);
 const style=document.createElement("style");
 style.textContent=`
 @media screen {#tabelBody td.wf-error{background:#ffe1df!important;color:#9b1919!important;box-shadow:inset 0 0 0 2px #db3232!important}}
 .wf .modal{width:96%;max-width:1140px;max-height:92vh;overflow:auto}
 .wf h4{margin:18px 0 6px;color:#123356}.wf table{min-width:490px}
 .wf table td{white-space:pre-wrap}.wf .wfscroll{max-height:45vh;overflow:auto}
 .wf th{position:sticky;top:0;background:#122c4d;color:white}
 .wf input,.wf select,.wfbar input{padding:7px;border:1px solid #bed1de;border-radius:6px;max-width:100%}
 .wfbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0}
 .wf .wfalert{padding:10px;background:#fff2cf;color:#693f00}
 @media print{.wfbar,.wf{display:none!important}}`;
 document.head.append(style);
 const bar=document.createElement("div");bar.className="wfbar";
 bar.innerHTML='<label>Хто працює <input id="wfActor" maxlength="100" placeholder="Ваше ПІБ" autocomplete="off"></label><button class="btn btn-outline btn-sm">👤 Особова картка</button><button class="btn btn-outline btn-sm">🕘 Історія змін</button>';
 el("empSearch").before(bar);
 const actor=el("wfActor");
 actor.value=sessionStorage.getItem("wfActor")||"";
 actor.oninput=()=>sessionStorage.setItem("wfActor",actor.value.trim());
 window.wfActorName=()=>actor.value.trim();
 const ask=()=>{if(!actor.value.trim())actor.value=(prompt("Вкажіть своє ПІБ для журналу змін")||"").trim();actor.oninput();return !!actor.value.trim()};
 bar.title="Ім’я користувача вказується самостійно для історії змін";
 document.addEventListener("click",ev=>{
   if(ev.target.closest(".review-locked"))return;
   if(!actor.value.trim()&&ev.target.closest("#tabelBody .day-cell,button[onclick^='pushToGoogleSheets']")&&!ask()){
     ev.preventDefault();ev.stopImmediatePropagation();actor.focus();
   }
 },true);
 function popup(title){
   const root=document.createElement("div");root.className="modal-backdrop open wf";
   root.innerHTML='<div class="modal"><h3>'+esc(title)+'</h3><div class="wfbar"><button class="btn btn-primary">Закрити</button></div><section></section></div>';
   root.querySelector("button").onclick=()=>root.remove();document.body.append(root);
   return root.querySelector("section");
 }
 const table=(labels,rows)=>rows.length?'<div class="wfscroll"><table class="hr-tbl"><thead><tr>'+labels.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+esc(c)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>':'<small>Записів немає</small>';
 async function api(data){
   const r=await serverCall(data);
   if(r.status!=="ok")throw Error(r.message||"Не вдалося отримати дані");return r;
 }
 const buttons=bar.querySelectorAll("button");
 buttons[1].onclick=async()=>{
   const id=state.currentDept,body=popup("Історія змін · "+getDept(id).name);
   body.innerHTML="<p>Збережені на сервері зміни. Ім’я вказує користувач, PIN підтверджує роль.</p><div></div><button class='btn btn-outline'>Завантажити</button>";
   const more=body.querySelector("button"),items=[];let offset=0;
   more.onclick=async()=>{
     more.disabled=true;
     try{
       const r=await api({action:"wfHistory",deptId:id,offset});
       items.push(...r.items.map(x=>[x[0],x[2],x[3],x[4],x[5]]));
       body.querySelector("div").innerHTML=table(["Київ","Автор","Що змінилось","Було","Стало"],items);
       offset=r.next;more.hidden=!offset;more.textContent="Показати раніші";
     }catch(e){more.textContent=e.message+" · Повторити";}finally{more.disabled=false;}
   };more.click();
 };
 const fmt=s=>s?s.split("-").reverse().join("."):"—";
 function endOfYear(s){
   const d=new Date(s+"T00:00:00Z");d.setUTCFullYear(d.getUTCFullYear()+1);d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10);
 }
 function balance(vacs,start,norm,today){
   const days=new Set();
   for(const v of vacs){
     if(v.yFrom!==start||!["В","Д"].includes(v.code||"В")||v.kind==="додаткова соціальна")continue;
     const a=Date.parse(v.from),b=Date.parse(v.to);
     if(!Number.isFinite(a)||!Number.isFinite(b))continue;
     for(let t=a;t<=b;t+=86400000)days.add(t);
   }
   const used=[...days].filter(t=>t<=Date.parse(today)).length;
   return [used,days.size-used,norm==null?"—":norm-used,norm==null?"—":norm-days.size];
 }
 buttons[0].onclick=()=>{
   const id=state.currentDept,body=popup("Особова картка · "+getDept(id).name);
   body.innerHTML='<select aria-label="Працівник">'+state.employees.map(e=>'<option>'+esc(e.name)+'</option>').join("")+'</select><div></div>';
   const sel=body.querySelector("select"),out=body.querySelector("div");
   sel.onchange=async()=>{
     const e=state.employees[sel.selectedIndex];
     if(!e||state.currentDept!==id){out.textContent="Відкрийте картку повторно";return;}
     const vacations=state.vacations.filter(v=>v.empId===e.id).sort((a,b)=>a.from.localeCompare(b.from));
     const years=e.workYears||{},starts=[...new Set([...Object.keys(years),...vacations.map(v=>v.yFrom).filter(Boolean)])].sort();
     const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Kyiv"}).format(new Date());
     const events=[];
     for(const [period,rec] of Object.entries(state.records).sort()){
       for(const [day,code] of Object.entries(rec[e.id]||{})){
         if(!["ТН","НН","ВД"].includes(code))continue;
         const prev=events[events.length-1];
         if(prev&&prev[0]===period&&prev[1]===code&&prev[3]+1===+day)prev[3]=+day;
         else events.push([period,code,+day,+day]);
       }
     }
     out.innerHTML='<h4>Залишки за робочими роками</h4><small>Введіть повну кількість днів щорічних відпусток за кожен робочий рік. Порожня норма означає, що даних бракує.</small>'+
       table(["Робочий рік","Норма","Використано","Заплановано","Залишок","Після плану"],starts.map(s=>[fmt(s)+" – "+fmt(endOfYear(s)),years[s]??"—",...balance(vacations,s,years[s],today)]))+
       (LOCKED_DEPT?'<form class="wfbar"><label>Рік з <input required type="date"></label><label>Норма <input required type="number" min="0" max="365" step="1" style="width:84px"></label><button class="btn btn-success">Зберегти норму</button></form>':"")+
       (vacations.some(v=>!v.yFrom&&["В","Д"].includes(v.code))?'<p class="wfalert">Є відпустки без робочого року. Вкажіть його в графіку, щоб врахувати ці дні.</p>':"")+
       '<h4>Відпустки за графіком</h4>'+table(["З","По","Код","Робочий рік з","Наказ"],vacations.map(v=>[fmt(v.from),fmt(v.to),v.code,fmt(v.yFrom),v.note]))+
       '<h4>Перенесення</h4>'+table(["Коли","Автор","Було","Стало","Причина"],vacations.flatMap(v=>(v.moves||[]).map(m=>[m.at,m.by,m.before,m.after,m.reason])))+
       '<h4>Лікарняні та відрядження за табелем</h4>'+table(["Місяць","Вид","Дні","Разом"],events.map(([m,c,a,b])=>[m,c==="ВД"?"Відрядження":"Лікарняний ("+c+")",a===b?a:a+"–"+b,b-a+1]))+
       '<h4>Премії</h4><div class="wfbonus">Завантаження…</div>';
     const form=out.querySelector("form");
     if(form){
       const [start,n]=form.querySelectorAll("input");start.onchange=()=>n.value=years[start.value]??"";
       form.onsubmit=ev=>{
         ev.preventDefault();if(!ask()||state.currentDept!==id||!state.employees.includes(e))return;
         const s=start.value;
         if(years[s]!==undefined&&!confirm("Змінити норму з "+years[s]+" на "+n.value+" дн.?"))return;
         if(Object.keys(years).some(k=>k!==s&&k<=endOfYear(s)&&s<=endOfYear(k)))return alert("Цей робочий рік перетинається з уже внесеним.");
         e.workYears={...years,[s]:Number(n.value)};saveState();sel.onchange();
       };
     }
     const bonus=out.querySelector(".wfbonus");
     try{const r=await api({action:"wfCard",deptId:id,employee:e.id});bonus.innerHTML=table(["Місяць","Запропоновано, %","Погоджено, %","Статус"],r.items.map(x=>[x.period,x.percent,x.approved,x.status]));}catch(err){bonus.textContent=err.message;}
   };sel.onchange();
 };
})();
