// Інструкція для новачків і підсумок дня «хто відсутній».
(function () {
  const box = document.querySelector(".header-actions");
  function open(title, html) {
    const d = document.createElement("dialog");
    d.className = "helpBox";
    d.innerHTML = '<h3></h3>' + html + '<button class="btn btn-primary" data-close>Закрити</button>';
    d.querySelector("h3").textContent = title;
    d.querySelector("[data-close]").onclick = () => d.close();
    d.onclose = () => d.remove();
    document.body.append(d);
    d.showModal();
    return d;
  }
  function headerButton(text, fn, parent) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn btn-glass"; b.textContent = text; b.onclick = fn;
    parent.append(b);
  }

  const help = `<ol>
    <li><b>Виберіть підрозділ, місяць, рік і період подання</b>: повний місяць або 1–15 число.</li>
    <li><b>Перевірте працівників</b>: «Кадри → Працівники». Там вказують ПІБ і посаду, табельний номер та стать.</li>
    <li><b>Внесіть відпустки</b>: «Кадри → Графік відпусток». Вони самі підставляються в табель.</li>
    <li><b>Заповніть будні</b>: кнопка «Будні (Р)».</li>
    <li><b>Позначте відсутності</b>: клацніть на день і виберіть відмітку внизу. Правою кнопкою або «Дії ▾» відкривається повний список, примітка й години. Кілька днів виділяють, протягнувши мишкою.</li>
    <li><b>Вкажіть керівника підрозділу</b> та дату заповнення.</li>
    <li><b>Натисніть «Подати табель»</b>. Після подання редагування блокується.</li>
    <li><b>Стежте за статусом</b> над таблицею. Якщо табель повернули, виправте позначені клітинки й натисніть «Подати повторно».</li>
    <li><b>Після погодження</b> відкрийте «Друк і файли»: друк, PDF або Excel.</li>
  </ol>
  <p><b>Основні відмітки:</b> Р — робочий день, В — щорічна відпустка, ВД — відрядження, ТН — лікарняний, К — курси.</p>
  <p>Помилилися після подання? Натисніть «Відмінити надсилання», поки кадри не погодили табель.</p>`;
  headerButton("❓ Як заповнювати", () => open("Як заповнити табель", help), box);

  const groups = [
    ["Відпустка", ["В", "Д", "ДО", "НА", "БЗ", "ДБ", "Ч", "ТВ", "ВП", "ДД", "Н", "НБ"]],
    ["Лікарняний", ["ТН", "НН"]],
    ["Відрядження", ["ВД"]]
  ];
  const groupOf = code => (groups.find(g => g[1].includes(code)) || ["Інше"])[0];

  function showDay() {
    const now = new Date(), pad = n => String(n).padStart(2, "0");
    const today = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
    const d = open("Хто відсутній", '<label>Дата <input type="date"></label><div class="dayResult" role="status"></div>');
    const input = d.querySelector("input"), out = d.querySelector(".dayResult");
    let last = 0;
    input.value = today;
    input.onchange = async () => {
      if (!input.value) return;
      const request = ++last;
      out.textContent = "Завантажую…";
      // Вікно PIN-коду не може відкритися під модальним діалогом.
      const needPin = !getPin("__admin");
      if (needPin) d.close();
      let r;
      try {
        if (!cloudUrl()) throw Error("Підключіть Google Таблицю");
        r = await serverCall({ action: "dayStatus", date: input.value });
        if (r.status !== "ok") throw Error(r.message === "Невідомий підрозділ" ? "Оновіть Google Apps Script: нова версія ще не розгорнута." : r.message);
      } catch (e) {
        if (needPin) { if (!e.pinCancelled) alert(e.message); }
        else out.textContent = e.message;
        return;
      }
      if (needPin) { document.body.append(d); d.onclose = () => d.remove(); d.showModal(); }
      if (request !== last) return;
      const names = [...groups.map(g => g[0]), "Інше"];
      let html = "<p>" + names.map(n => n + ": <b>" + r.people.filter(p => groupOf(p.code) === n).length + "</b>").join(" · ") + "</p>";
      for (const name of names) {
        const list = r.people.filter(p => groupOf(p.code) === name);
        if (!list.length) continue;
        html += "<h4>" + name + "</h4><table><tbody>" + list.map(p =>
          "<tr><td>" + psEsc(p.name) + "</td><td>" + psEsc(p.dept) + "</td><td>" + psEsc(p.code) + "</td></tr>").join("") + "</tbody></table>";
      }
      if (!r.people.length) html += "<p>Відсутніх за збереженими даними немає.</p>";
      if (r.missing.length) html += "<p><b>Немає даних від:</b> " + r.missing.map(psEsc).join(", ") + "</p>";
      out.innerHTML = html;
    };
    input.onchange();
  }
  const management = [...box.querySelectorAll("details")].find(x => x.classList.contains("hr-only"));
  if (management) headerButton("📅 Хто відсутній", showDay, management.querySelector(".mn"));
})();
