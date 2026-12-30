(() => {
  const $ = id=>document.getElementById(id);
  const body=$("tabelBody"), card=document.querySelector(".table-card");
  const key=()=>getPeriodKey(state.year,state.month);
  const toolbar=document.createElement("div");
  toolbar.id="gridTools";
  toolbar.innerHTML='<button id="wideGrid" type="button" class="btn btn-outline btn-sm">⛶ На весь екран</button><button id="showHours" class="btn btn-outline btn-sm" aria-pressed="false">Години</button><button id="versionList" class="btn btn-outline btn-sm">Архів версій</button><span id="gridHint">09:00–18:00 · обід 1 год · робочий день 8 год</span>';
  card.before(toolbar);
  $("versionList").onclick=()=>reviewSheet(state.currentDept,true);
  $("showHours").onclick=()=>{
    $("showHours").setAttribute("aria-pressed",String(card.classList.toggle("by-hours")));
  };
  function wide(on){
    document.body.classList.toggle("grid-wide",on);
    $("wideGrid").textContent=on?"Вийти з повного екрана":"⛶ На весь екран";
  }
  $("wideGrid").onclick=async()=>{
    const on=!document.body.classList.contains("grid-wide");
    wide(on);
    try{
      if(on) await document.documentElement.requestFullscreen?.();
      else if(document.fullscreenElement) await document.exitFullscreen();
    } catch { /* Режим на ширину вікна доступний і без Fullscreen API. */ }
  };
  document.addEventListener("fullscreenchange",()=>{if(!document.fullscreenElement)wide(false);});
  const menu=document.createElement("div");
  menu.id="cellMenu";menu.hidden=true;
  document.body.append(menu);
  const pal=document.createElement("div");
  pal.className="fx-pal";pal.hidden=true;
  pal.innerHTML='<span id="gridCount"></span>'+["Р","В","ВД","ТН","К",""].map(c=>'<button class="btn btn-outline btn-sm" data-code="'+c+'">'+(c||"Очистити")+'</button>').join("")+'<button class="btn btn-outline btn-sm" id="gridMenuBtn">Дії ▾</button><button class="btn btn-outline btn-sm" id="gridRange" aria-pressed="false">Діапазон</button><button class="btn btn-outline btn-sm" id="gridClear" aria-label="Зняти виділення">✕</button>';
  document.body.append(pal);
  const rows=()=>Array.from(body.querySelectorAll("tr")).filter(tr=>tr.querySelector(".day-cell") && tr.style.display!=="none");
  const coord=td=>({id:td.dataset.emp,day:Number(td.dataset.day)});
  const codes=new Set([...Array.from($("evCode").options,o=>o.value),...hourCodes,"НН","ВП","ДД","НБ","ТВ","Ч","П","ПР","С","НЗ","ІВ","І"]);
  let selected=[],drag=null,copyBuffer=null,selectionKey="",rangeStart=null;
  function rangeMode(td){
    rangeStart=td;
    $("gridRange").setAttribute("aria-pressed",String(!!td));
  }
  $("gridRange").onclick=()=>rangeMode(rangeStart?null:cells()[0]);
  const cells=()=>selected.flat();
  const blocked=()=>sheetReadOnly() || gridFixed();
  function clear(){
    for(const td of cells())td.classList.remove("sel","fill-end");
    selected=[];drag=null;rangeMode(null);pal.hidden=true;menu.hidden=true;
  }
  window.gridClear=clear;
  $("gridClear").onclick=clear;
  function select(a,b=a){
    const list=rows(),r1=list.indexOf(a.parentElement),r2=list.indexOf(b.parentElement);
    if(r1<0||r2<0)return;
    const x=+a.dataset.day,y=+b.dataset.day;
    for(const td of cells()) td.classList.remove("sel","fill-end");
    selected=list.slice(Math.min(r1,r2),Math.max(r1,r2)+1).map(tr=>Array.from(tr.querySelectorAll(".day-cell")).slice(Math.min(x,y)-1,Math.max(x,y)));
    selectionKey=reviewKey();
    const all=cells();
    all.forEach(td=>td.classList.add("sel"));
    if(!blocked() && all.length===1 && !a.classList.contains("review-locked")) a.classList.add("fill-end");
    $("gridCount").textContent=all.length===1?coord(a).day+" "+MONTHS_UA[state.month]:"Клітинок "+all.length;
    pal.hidden=blocked();
  }
  function current(){
    return selectionKey===reviewKey() && cells().length && cells().every(td=>td.isConnected);
  }
  function write(changes){
    if(!current() || blocked())return showToast("Редагування заблоковано");
    const max=getActiveMaxDay(state.year,state.month), k=key();
    if(changes.some(c=>!c.id || !state.records[k]?.[c.id] || c.day<=protectedDays() || c.day>max || !codes.has(c.code)))
      return showToast("Перевірте коди та межі діапазону. Заблоковані дні змінювати не можна.");
    for(const c of changes){
      putCode(k,c.id,c.day,c.code);
      if(c.hours!==undefined) {
        const byDay=((state.hours[k] ||= {})[c.id] ||= {});
        if(hourCodes.includes(c.code) && c.hours!=null)byDay[c.day]=c.hours;
        else delete byDay[c.day];
      }
      if(!c.code && state.notes[k]?.[c.id]) delete state.notes[k][c.id][c.day];
    }
    clear();saveState();renderAll();
  }
  const apply=code=>write(cells().map(td=>({...coord(td),code})));
  const entry=td=>{
    const {id,day}=coord(td);
    return {code:td.dataset.code,hours:state.hours[key()]?.[id]?.[day]??null};
  };
  function copy(){
    const data=selected.map(row=>row.map(entry));
    const text=data.map(row=>row.map(c=>c.code).join("\t")).join("\n");
    copyBuffer={data,text,dept:state.currentDept};
    return text;
  }
  function paste(text){
    if(!current() || text.length>150000)return;
    const t=text.replace(/\r/g,"").replace(/\n$/,"");
    if(!text && copyBuffer?.text!=="")return;
    const matrix=copyBuffer?.dept===state.currentDept && (text===copyBuffer.text || t===copyBuffer.text)?copyBuffer.data:
      t.split("\n").map(row=>row.split("\t").map(code=>({code:code.trim().toUpperCase(),hours:null})));
    const list=rows(),first=selected[0][0],r=list.indexOf(first.parentElement), start=+first.dataset.day;
    if(r<0 || r+matrix.length>list.length || matrix.some(row=>row.length!==matrix[0].length))return showToast("Діапазон не вміщується в таблицю");
    if(matrix.length===1 && matrix[0].length===1)return write(cells().map(td=>({...coord(td),...matrix[0][0]})));
    write(matrix.flatMap((row,i)=>row.map((c,j)=>({id:list[r+i].querySelector(".day-cell").dataset.emp,day:start+j,...c}))));
  }
  const outside=e=>!current() || e.target.closest?.("input,textarea,select,[contenteditable=true],dialog") || document.querySelector("dialog[open],.modal-backdrop.open");
  document.addEventListener("copy",e=>{
    if(outside(e) || blocked())return;
    e.preventDefault();e.clipboardData.setData("text/plain",copy());showToast("Коди скопійовано");
  });
  document.addEventListener("paste",e=>{
    if(outside(e)||blocked())return;
    e.preventDefault();paste(e.clipboardData.getData("text/plain"));
  });
  function context(x,y){
    if(!current() || blocked())return;
    menu.replaceChildren();
    function button(label,fn,disabled=false){
      const b=document.createElement("button");b.textContent=label;b.type="button";b.disabled=disabled;
      b.onclick=()=>{menu.hidden=true;fn();};menu.append(b);
    }
    const first=cells()[0],{id,day}=coord(first);
    button("Копіювати",async()=>{
      const text=copy();
      try{await navigator.clipboard.writeText(text);}catch{}
      showToast("Скопійовано для вставки в табель");
    });
    button("Вставити",()=>paste(copyBuffer.text),copyBuffer?.dept!==state.currentDept);
    button("Примітка / наказ",()=>openNoteModal({preventDefault(){}},id,day),cells().length!==1);
    button("Відпрацьовані години",()=>{
      const v=prompt("Годин за день (0–24). 09:00–18:00 з годиною обіду — 8 год.",entry(first).hours??8);
      if(v===null)return;
      const h=Number(v.trim().replace(",","."));
      if(!/^\d{1,2}([.,]\d{1,2})?$/.test(v.trim())||!Number.isFinite(h)||h<0||h>24)return showToast("Введіть від 0 до 24 годин");
      write(cells().map(td=>({...coord(td),code:td.dataset.code,hours:Math.round(h*100)/100})));
    },cells().some(td=>!hourCodes.includes(td.dataset.code)));
    menu.append(document.createElement("hr"));
    for(const option of $("evCode").options)button(option.textContent,()=>apply(option.value));
    menu.hidden=false;
    menu.style.left=Math.max(5,Math.min(x,innerWidth-menu.offsetWidth-8))+"px";
    menu.style.top=Math.max(5,Math.min(y,innerHeight-menu.offsetHeight-8))+"px";
  }
  $("gridMenuBtn").onclick=e=>context(e.clientX,e.clientY);
  pal.onclick=e=>{if(e.target.hasAttribute("data-code"))apply(e.target.dataset.code);};
  document.addEventListener("mousedown",e=>{
    if(menu.contains(e.target)||pal.contains(e.target))return;
    if(e.target===$("tabelBody"))return;
    menu.hidden=true;
    const td=e.target.closest("#tabelBody .day-cell");
    if(!td){clear();return;}
    if(blocked()||td.classList.contains("review-locked")||e.button!==0)return;
    const box=td.getBoundingClientRect();
    const fill=td.classList.contains("fill-end") && e.clientX>box.right-13 && e.clientY>box.bottom-13;
    td.focus({preventScroll:true});
    const start=rangeStart || (e.shiftKey && current()?cells()[0]:td);
    rangeMode(null);
    select(start,td);drag={start,fill,source:entry(td)};
  });
  body.addEventListener("mouseover",e=>{
    const td=e.target.closest(".day-cell");
    if(td && drag && e.buttons===1)select(drag.start,td);
  });
  document.addEventListener("mouseup",()=>{
    const done=drag;drag=null;
    if(done?.fill && cells().length>1)write(cells().map(td=>({...coord(td),...done.source})));
  });
  body.addEventListener("click",e=>{
    const td=e.target.closest(".day-cell");
    if(td && !current() && !blocked() && !td.classList.contains("review-locked"))select(td);
  });
  body.addEventListener("dblclick",e=>{
    const td=e.target.closest(".day-cell");
    if(td && !blocked()){const c=coord(td);clear();toggleCell(c.id,c.day);}
  });
  body.addEventListener("contextmenu",e=>{
    const td=e.target.closest(".day-cell");if(!td)return;
    e.preventDefault();if(blocked()||editBlocked(+td.dataset.day))return;
    if(!cells().includes(td))select(td);
    context(e.clientX,e.clientY);
  });
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape"){
      if(!menu.hidden || current())clear();
      else if(document.body.classList.contains("grid-wide"))wide(false);
      return;
    }
    if(outside(e)||blocked()||e.ctrlKey||e.metaKey)return;
    const map={"р":"Р","в":"В","д":"ВД","т":"ТН","к":"К",delete:"",backspace:""};
    const code=map[e.key.toLowerCase()];
    if(code!==undefined){e.preventDefault();apply(code);}
  });
  new MutationObserver(()=>{if(!current())clear();window.paintFeedback?.();}).observe(body,{childList:true});
})();
