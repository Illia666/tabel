(function () {
  const box = document.querySelector(".header-actions");
  const btn = k => [...box.querySelectorAll("button")].find(b => (b.getAttribute("onclick") || "").startsWith(k));
  const menu = (title, keys, cls) => {
    const items = keys.map(btn).filter(Boolean), d = document.createElement("details");
    d.innerHTML = `<summary class="btn btn-glass">${title} ▾</summary><div class="mn"></div>`;
    if (cls) d.className = cls;
    d.lastChild.append(...items); box.append(d);
  };
  menu("👥 Кадри", ["openEmpModal", "openVacModal", "openBonusModal"]);
  menu("📤 Друк і файли", ["printApproved", "downloadPdf", "exportToExcel", "openSheetLink"]);
  menu("🔐 Керівництво", ["openHrModal", "openBonusHead"], "hr-only");
  document.addEventListener("click", e => box.querySelectorAll("details[open]").forEach(d => { if (!d.contains(e.target) || e.target.closest(".mn button")) d.open = false; }));
  const card = document.querySelector(".table-card"), q = document.createElement("input");
  q.id = "empSearch"; q.type = "search"; q.placeholder = "🔍 Пошук працівника";
  card.before(q);
  const body = document.getElementById("tabelBody");
  const filter = () => {
    const t = q.value.trim().toLowerCase();
    body.querySelectorAll("tr").forEach(r => {
      const c = r.querySelector(".col-name");
      r.style.display = !t || (c && c.textContent.toLowerCase().includes(t)) ? "" : "none";
    });
  };
  q.addEventListener("input", filter);
  new MutationObserver(filter).observe(body, { childList: true });
})();
