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


  // Supabase Auth is shared with the existing website. The publishable key is public by design.
  const SUPABASE_URL = "https://kkxfgdjzwtfcnkzdbawt.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_0oUSqCTZLT5JIiqNJKepnA_IJQs9A3b";
  const supabaseClient = window.supabase?.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  let currentSession = null;
  const initData = tg?.initData || "";

  const setAuthMessage = (message) => { $("#authMessage").textContent = message; };
  const setAuthUI = (session) => {
    currentSession = session || null;
    const loggedIn = Boolean(session?.user);
    $("#authTitle").textContent = loggedIn ? "Аккаунт подключён" : "Войди или создай аккаунт";
    $("#authHelp").textContent = loggedIn
      ? "Используется единый аккаунт SASHA UP. Твои данные будут доступны на сайте и в Mini App."
      : "Используй тот же email, что и на сайте SASHA UP. Так история и покупки останутся в одном профиле.";
    $("#authEmail").hidden = loggedIn;
    $("#authPassword").hidden = loggedIn;
    $("#signInButton").hidden = loggedIn;
    $("#signUpButton").hidden = loggedIn;
    $("#signOutButton").hidden = !loggedIn;
    if (loggedIn) {
      $("#profileName").textContent = session.user.email || "Аккаунт SASHA UP";
      $("#profileStatus").textContent = "Вход выполнен";
      $("#connectionState").innerHTML = "<i></i> Аккаунт подключён";
      setAuthMessage(initData ? "Проверяем привязку Telegram…" : "Вход выполнен. Открой Mini App из личного чата бота, чтобы привязать Telegram.");
    } else {
      $("#profileName").textContent = "Гость SASHA UP";
      $("#profileStatus").textContent = "Аккаунт не подключён";
      $("#connectionState").innerHTML = "<i></i> " + (tg ? "Telegram · нужен вход" : "Предпросмотр");
      setAuthMessage("Войди с существующим аккаунтом или создай новый.");
      $("#onboardingCard").hidden = true;
    }
  };

  async function linkTelegramAccount(session) {
    if (!initData || !session?.access_token || !supabaseClient) return;
    const { data, error } = await supabaseClient.functions.invoke("sasha-up-miniapp-auth", {
      body: { action: "link", initData },
      headers: { Authorization: "Bearer " + session.access_token },
    });
    if (error || !data?.ok) {
      console.error("Mini App Telegram link failed:", error?.message || data?.error || "unknown");
      setAuthMessage(data?.error === "ACCOUNT_ALREADY_LINKED" || data?.error === "ACCOUNT_LINK_CONFLICT"
        ? "Этот Telegram или аккаунт уже связан с другой учётной записью. Не создавай второй аккаунт — потребуется проверка привязки."
        : "Не удалось подтвердить Telegram. Закрой Mini App, открой его снова через бота и повтори вход.");
      return false;
    }
    $("#connectionState").innerHTML = "<i></i> Telegram привязан";
    $("#profileStatus").textContent = "Аккаунт сайта и Telegram связаны";
    setAuthMessage("Готово! Telegram связан с твоим аккаунтом SASHA UP.");
    await loadMemberProfile(session);
    return true;
  }

  async function loadMemberProfile(session) {
    if (!supabaseClient || !session?.user?.id) return;
    const { data, error } = await supabaseClient
      .from("sasha_up_member_profiles")
      .select("goal,experience,training_place,preferred_days,notes")
      .eq("user_id", session.user.id)
      .maybeSingle();
    if (error) {
      console.error("Mini App profile read failed:", error.message);
      $("#onboardingCard").hidden = true;
      return;
    }
    $("#onboardingCard").hidden = Boolean(data?.goal && data?.experience && data?.training_place);
    if (data) {
      if (data.goal) $("#onboardingGoal").value = data.goal;
      if (data.experience) $("#onboardingExperience").value = data.experience;
      if (data.training_place) $("#onboardingPlace").value = data.training_place;
    }
  }

  async function refreshAuth() {
    if (!supabaseClient) {
      setAuthMessage("Не удалось загрузить модуль авторизации. Обнови приложение.");
      return;
    }
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) {
      setAuthMessage("Не удалось проверить сессию. Попробуй войти ещё раз.");
      return;
    }
    setAuthUI(data.session);
    if (data.session && initData) {
      const linked = await linkTelegramAccount(data.session);
      if (linked) await loadMemberProfile(data.session);
    } else if (data.session) {
      await loadMemberProfile(data.session);
    }
  }

  async function signIn() {
    const email = $("#authEmail").value.trim();
    const password = $("#authPassword").value;
    if (!email || !password) { setAuthMessage("Введи email и пароль."); return; }
    $("#signInButton").disabled = true;
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    $("#signInButton").disabled = false;
    if (error) { setAuthMessage("Не удалось войти: " + error.message); return; }
    setAuthUI(data.session);
    if (initData) await linkTelegramAccount(data.session);
    else setAuthMessage("Вход выполнен. Для привязки Telegram открой Mini App через бота.");
  }

  async function signUp() {
    const email = $("#authEmail").value.trim();
    const password = $("#authPassword").value;
    if (!email || password.length < 8) { setAuthMessage("Укажи email и пароль не короче 8 символов."); return; }
    $("#signUpButton").disabled = true;
    const { data, error } = await supabaseClient.auth.signUp({ email, password });
    $("#signUpButton").disabled = false;
    if (error) { setAuthMessage("Не удалось создать аккаунт: " + error.message); return; }
    if (!data.session) {
      setAuthMessage("Проверь почту и подтверди email. Затем вернись сюда и войди.");
      return;
    }
    setAuthUI(data.session);
    if (initData) await linkTelegramAccount(data.session);
  }

  $("#signInButton").addEventListener("click", signIn);
  $("#signUpButton").addEventListener("click", signUp);
  $("#signOutButton").addEventListener("click", async () => {
    const { error } = await supabaseClient.auth.signOut();
    if (error) { setAuthMessage("Не удалось выйти. Попробуй ещё раз."); return; }
    setAuthUI(null);
    toast("Ты вышел из аккаунта.");
  });
  $("#saveOnboarding").addEventListener("click", async () => {
    if (!currentSession) { $("#onboardingMessage").textContent = "Сначала войди в аккаунт."; return; }
    if (!initData) { $("#onboardingMessage").textContent = "Анкету можно сохранить после открытия Mini App из Telegram."; return; }
    const profile = {
      goal: $("#onboardingGoal").value,
      experience: $("#onboardingExperience").value,
      training_place: $("#onboardingPlace").value,
    };
    $("#saveOnboarding").disabled = true;
    const { data, error } = await supabaseClient.functions.invoke("sasha-up-miniapp-auth", {
      body: { action: "save_profile", initData, profile },
      headers: { Authorization: "Bearer " + currentSession.access_token },
    });
    $("#saveOnboarding").disabled = false;
    if (error || !data?.profileSaved) {
      $("#onboardingMessage").textContent = "Не получилось сохранить анкету. Проверь подключение и попробуй ещё раз.";
      return;
    }
    $("#onboardingCard").hidden = true;
    toast("Анкета сохранена.");
  });

  if (supabaseClient) {
    refreshAuth();
    supabaseClient.auth.onAuthStateChange((_event, session) => {
      setAuthUI(session);
      if (session && initData) Promise.resolve().then(() => linkTelegramAccount(session));
    });
  } else {
    setAuthMessage("Модуль Supabase Auth не загрузился.");
  }

  const date = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  $("#todayLabel").textContent = date.charAt(0).toUpperCase() + date.slice(1);
  renderTimer();
})();