(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const tg = window.Telegram?.WebApp;
  const screens = ["home", "workouts", "progress", "coach", "profile"];
  let timerInterval = null;
  let secondsLeft = 90;

  if (tg) {
    tg.ready();
    tg.expand();
    try { tg.setHeaderColor("#071321"); tg.setBackgroundColor("#071321"); } catch (_) {}
    $("#connectionState").innerHTML = "<i></i> Telegram · сервер не подключён";
    $("#profileStatus").textContent = "Telegram обнаружен · авторизация ожидает сервер";
    const user = tg.initDataUnsafe?.user;
    if (user?.first_name) {
      $("#profileName").textContent = [user.first_name, user.last_name].filter(Boolean).join(" ");
      $("#profileShortcut").textContent = (user.first_name[0] || "S").toUpperCase();
    }
    // Security boundary: initData is intentionally not trusted or decoded here.
    // Send the original tg.initData to the server only after AUTH_API_URL is configured.
    window.SASHA_UP_TELEGRAM_INIT_DATA_PRESENT = Boolean(tg.initData);
  }

  const showScreen = (name) => {
    if (!screens.includes(name)) return;
    $$(".screen").forEach(screen => screen.classList.toggle("active", screen.dataset.screen === name));
    $$(".nav-item").forEach(button => button.classList.toggle("active", button.dataset.nav === name));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  $$("[data-nav]").forEach(button => button.addEventListener("click", () => showScreen(button.dataset.nav)));
  $$("[data-go]").forEach(button => button.addEventListener("click", () => showScreen(button.dataset.go)));
  $("#profileShortcut").addEventListener("click", () => showScreen("profile"));

  const toast = (message) => {
    const node = $("#toast");
    node.textContent = message;
    node.classList.add("show");
    clearTimeout(toast.timeout);
    toast.timeout = setTimeout(() => node.classList.remove("show"), 2300);
  };

  const modal = $("#trainingModal");
  const openTraining = () => {
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred("light");
  };
  const closeTraining = () => {
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    stopTimer();
  };
  $$(".start-workout").forEach(button => button.addEventListener("click", () => {
    const names = { start: "Тело с нуля", fat: "Похудение за 4 недели", mass: "Набор мышечной массы", strength: "Сила и выносливость" };
    $("#trainingTitle").textContent = names[button.dataset.program] || "Тренировка";
    openTraining();
  }));
  $("#closeTraining").addEventListener("click", closeTraining);
  modal.addEventListener("click", event => { if (event.target === modal) closeTraining(); });

  $("#addSet").addEventListener("click", () => {
    const rows = $("#setRows");
    const number = rows.children.length + 1;
    const row = document.createElement("div");
    row.className = "set-row";
    row.innerHTML = `<b>${number}</b><input type="number" min="0" placeholder="Вес" aria-label="Вес подхода ${number}"><input type="number" min="0" placeholder="Повторы" aria-label="Повторения подхода ${number}"><span class="set-check">○</span>`;
    rows.appendChild(row);
  });
  $$("#setRows .set-check").forEach(check => check.addEventListener("click", () => {
    check.textContent = check.textContent === "✓" ? "○" : "✓";
    check.style.color = check.textContent === "✓" ? "#51d9ed" : "";
  }));
  $("#setRows").addEventListener("click", event => {
    if (!event.target.classList.contains("set-check")) return;
    event.target.textContent = event.target.textContent === "✓" ? "○" : "✓";
    event.target.style.color = event.target.textContent === "✓" ? "#51d9ed" : "";
  });

  const renderTimer = () => {
    const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
    const secs = String(secondsLeft % 60).padStart(2, "0");
    $("#timerValue").textContent = mins + ":" + secs;
  };
  const stopTimer = () => {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = null;
    $("#startTimer").textContent = "Запустить таймер";
  };
  $("#startTimer").addEventListener("click", () => {
    if (timerInterval) { stopTimer(); return; }
    if (secondsLeft <= 0) secondsLeft = 90;
    $("#startTimer").textContent = "Пауза";
    timerInterval = setInterval(() => {
      secondsLeft -= 1;
      renderTimer();
      if (secondsLeft <= 0) {
        stopTimer();
        toast("Время отдыха закончилось");
        if (tg?.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
      }
    }, 1000);
  });
  $("#finishTraining").addEventListener("click", () => {
    closeTraining();
    toast("Демо завершено. Подключение сохранения — следующий этап.");
    secondsLeft = 90;
    renderTimer();
  });

  $$(".filter").forEach(button => button.addEventListener("click", () => {
    $$(".filter").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    toast("Фильтры подключим к каталогу программ.");
  }));
  $$(".setting-row").forEach(button => button.addEventListener("click", () => toast("Настройка станет доступна после подключения аккаунта.")));

  const date = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  $("#todayLabel").textContent = date.charAt(0).toUpperCase() + date.slice(1);
  renderTimer();
})();