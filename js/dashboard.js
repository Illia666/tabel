(() => {
  if (LOCKED_DEPT) return;
  const button = document.createElement("button");
  button.className = "btn btn-glass hr-only";
  button.textContent = "📊 Дашборд керівника";
  document.querySelector('button[onclick^="openBonusHead"]').before(button);
  const fields = [["count","Працівники"],["worked","Відпрацьовано"],["leave","Відпустки"],["sick","Лікарняні"],["trip","Відрядження"],["study","Навчання"]];
  const valid = r => !!r.sentAt && r.hasTotals !== false;
  function summarize(rows) {
    const sent = rows.filter(r=>r.sentAt).length, ready = rows.filter(valid);
    return {sent, missing:rows.length-sent, incomplete:sent-ready.length,
      percent: rows.length ? Math.round(100*sent/rows.length) : 0,
      sums: fields.map(([key])=>ready.length ? ready.reduce((n,r)=>n+(Number(r[key])||0),0) : "—")};
  }
  button.onclick = async () => {
    if (!cloudUrl()) return showToast("Спершу підключіть Google Таблицю");
    const period = hrLabel();
    button.disabled = true;
    let rows;
    try {
      const r = await serverCall({action:"headOverview", periodLabel:period});
      if (r.status !== "ok" || !Array.isArray(r.rows) || !r.rows.length) throw Error();
      rows = r.rows;
    } catch(e) {
      if (!e?.pinCancelled) showToast("Не вдалося отримати зведення. Перевірте підключення й версію Apps Script.");
      return;
    } finally { button.disabled = false; }
    const s = summarize(rows), root = document.createElement("div");
    root.className = "modal-backdrop open";
    root.id = "headDash";
    root.innerHTML = `<style>
      #headDash .modal{width:96%;max-width:1240px;max-height:94vh;overflow:auto;color:#102c49}
      #headDash .hdbar,#headDash .hdfilter{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin:12px 0}
      #headDash .hdbar{background:#102c49;color:white;border-radius:12px;padding:16px}
      #headDash .hdbar strong{font-size:25px;color:#ffda71}
      #headDash progress{accent-color:#18a99b;flex:1;min-width:100px}
      #headDash .hdgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(134px,1fr));gap:8px}
      #headDash .hdgrid div{background:#eef4fa;border-radius:9px;padding:12px;font-size:12px}
      #headDash .hdgrid b{display:block;font-size:23px;margin-top:4px}
      #headDash input,#headDash select{width:auto;max-width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:7px}
      #headDash input{flex:1;min-width:150px}
      #headDash th{position:sticky;top:0;background:#102c49;color:white}
      #headDash td:nth-child(n+3){text-align:center}
      #headDash td:first-child{min-width:210px}
      #headDash td:nth-child(2){min-width:125px}
      #headDash tr:nth-child(even){background:#f5f8fc}
      #headDash small{display:block;margin-top:4px}
    </style><div class="modal" role="dialog" aria-modal="true" aria-label="Дашборд керівника">
    <h3>Дашборд керівника · ${psEsc(period)}</h3>
    <div class="hdbar"><strong>${s.percent}%</strong> Подано ${s.sent} із ${rows.length}
    <progress value="${s.sent}" max="${rows.length}"></progress>Очікуємо: ${s.missing}</div>
    <p>Строк: ${psEsc(rows[0].deadline||"—")} (Київ) · Вчасно: ${rows.filter(r=>r.timing==="Вчасно").length} · Із запізненням: ${rows.filter(r=>r.timing==="Із запізненням").length} · Прострочено: ${rows.filter(r=>r.timing==="Прострочено").length}</p><div class="hdgrid">${fields.map(([,name],i)=>`<div>${name}<b>${s.sums[i].toLocaleString("uk-UA")}</b></div>`).join("")}</div>
    <small>Підсумки всіх поданих табелів. Окрім кількості працівників, показники наведено в людино-днях. ${s.incomplete ? "Без підсумків: "+s.incomplete : ""}</small>
    <div class="hdfilter"><input type="search" placeholder="Пошук підрозділу" aria-label="Пошук підрозділу">
    <select aria-label="Статус подання"><option>Усі підрозділи</option><option>Не подали</option><option>Подали</option></select>
    <button class="btn btn-outline" data-refresh>Оновити</button><button class="btn btn-primary" data-close>Закрити</button></div>
    <div style="overflow:auto;max-height:43vh"><table class="hr-tbl"><thead><tr><th>Підрозділ</th><th>Статус</th>${fields.map(([,n])=>"<th>"+n+"</th>").join("")}</tr></thead><tbody></tbody></table></div></div>`;
    const q = sel=>root.querySelector(sel);
    const draw = () => {
      const term=q("input").value.trim().toLowerCase(), mode=q("select").selectedIndex;
      const list=rows.filter(r=>r.name.toLowerCase().includes(term) && (!mode || !!r.sentAt === (mode===2)));
      q("tbody").innerHTML=list.map(r=>`<tr><td>${psEsc(r.name)}</td>
        <td style="color:${r.sentAt?"#086859":"#a33a22"}">${psEsc(r.timing||(r.sentAt?"Подано":"Не подано"))+(r.sentAt?"<small>"+psEsc(String(r.firstAt||r.sentAt))+"</small>":"")}${r.sentAt&&!valid(r)?"Без підсумків":""}</td>
        ${fields.map(([k])=>"<td>"+(valid(r)?Number(r[k])||0:"—")+"</td>").join("")}</tr>`).join("") || '<tr><td colspan="8">Підрозділів не знайдено</td></tr>';
    };
    q("input").oninput=q("select").onchange=draw;
    q("[data-close]").onclick=()=>{root.remove();button.focus();};
    q("[data-refresh]").onclick=()=>{root.remove();button.click();};
    root.onkeydown=e=>{if(e.key==="Escape")q("[data-close]").click();};
    draw(); document.body.append(root); q("input").focus();
  };
})();
