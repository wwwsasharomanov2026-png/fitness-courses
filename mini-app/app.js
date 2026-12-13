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
    beginWorkoutSession();
  };
  const closeTraining = () => {
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    stopTimer();
  };
  const programsBySlug = new Map([
    ["start", {slug:"start",title:"Тело с нуля",description:"Понятная база для постепенного развития силы и привычки тренироваться.",price:150,currency:"BYN"}],
    ["fat", {slug:"fat",title:"Похудение за 4 недели",description:"Силовая база и разумная нагрузка.",price:150,currency:"BYN"}],
    ["mass", {slug:"mass",title:"Набор мышечной массы",description:"Постепенное увеличение рабочих нагрузок.",price:150,currency:"BYN"}],
    ["strength", {slug:"strength",title:"Сила и выносливость",description:"Развитие силы и общей работоспособности.",price:150,currency:"BYN"}],
  ]);
  let activeProgram = null;
  const programModal = $("#programModal");
  const closeProgramModal = () => {
    programModal.classList.remove("open");
    programModal.setAttribute("aria-hidden", "true");
  };
  const showProgramDetails = async (slug) => {
    const program = programsBySlug.get(slug);
    if (!program) { toast("Не удалось загрузить программу."); return; }
    activeProgram = program;
    $("#programDetailTitle").textContent = program.title;
    $("#programDetailDescription").textContent = program.description || "Программа SASHA UP.";
    const meta = $("#programDetailMeta");
    meta.replaceChildren();
    [ "4 недели", program.price + " " + program.currency, "Онлайн-доступ" ].forEach(value => {
      const item = document.createElement("span");
      item.textContent = value;
      meta.appendChild(item);
    });
    const preview = $("#programContentPreview");
    preview.replaceChildren();
    const heading = document.createElement("b");
    heading.textContent = "Содержание программы";
    preview.appendChild(heading);
    const copy = document.createElement("p");
    copy.textContent = "Полное содержание доступно после входа и подтверждения покупки.";
    preview.appendChild(copy);
    $("#requestProgramButton").hidden = false;
    programModal.classList.add("open");
    programModal.setAttribute("aria-hidden", "false");

    if (!currentSession || !program.id || !supabaseClient) return;
    const { data, error } = await supabaseClient.from("program_content")
      .select("content").eq("program_id", program.id).maybeSingle();
    if (error || !data?.content) return;
    const content = data.content;
    const parseField = value => {
      if (Array.isArray(value)) return value;
      if (typeof value !== "string") return [];
      try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; }
      catch { return []; }
    };
    const bullets = parseField(content.bullets);
    const weeks = parseField(content.weeks);
    preview.replaceChildren();
    const paidHeading = document.createElement("b");
    paidHeading.textContent = "Полная программа доступна";
    preview.appendChild(paidHeading);
    if (bullets.length) {
      const list = document.createElement("ul");
      bullets.forEach(item => { const li = document.createElement("li"); li.textContent = String(item); list.appendChild(li); });
      preview.appendChild(list);
    }
    if (weeks.length) {
      const weekHeading = document.createElement("b");
      weekHeading.textContent = "План по неделям";
      weekHeading.style.display = "block";
      weekHeading.style.marginTop = "12px";
      preview.appendChild(weekHeading);
      weeks.forEach(week => {
        const title = Array.isArray(week) ? week[0] : String(week);
        const description = Array.isArray(week) ? week[1] : "";
        const item = document.createElement("p");
        item.textContent = String(title) + (description ? " — " + String(description).slice(0, 360) : "");
        preview.appendChild(item);
      });
    }
    $("#requestProgramButton").hidden = true;
  };
  $("#screen-workouts").addEventListener("click", event => {
    const button = event.target.closest(".start-workout");
    if (button) showProgramDetails(button.dataset.program);
  });
  $("#closeProgram").addEventListener("click", closeProgramModal);
  programModal.addEventListener("click", event => { if (event.target === programModal) closeProgramModal(); });

  $("#requestProgramButton").addEventListener("click", async () => {
    if (!currentSession?.user || !activeProgram?.id || !supabaseClient) {
      setAuthMessage("Сначала войди в аккаунт, чтобы создать заявку. Используй тот же email, что и на сайте.");
      closeProgramModal();
      showScreen("profile");
      return;
    }
    $("#requestProgramButton").disabled = true;
    const uid = currentSession.user.id;
    const { data: existing, error: existingError } = await supabaseClient.from("orders")
      .select("id").eq("user_id", uid).eq("program_id", activeProgram.id)
      .eq("status", "pending").is("archived_at", null).limit(1).maybeSingle();
    if (existingError) {
      $("#requestProgramButton").disabled = false;
      toast("Не удалось проверить существующую заявку.");
      return;
    }
    let orderId = existing?.id;
    if (!orderId) {
      const { data, error } = await supabaseClient.from("orders").insert({
        user_id: uid,
        program_id: activeProgram.id,
        amount: activeProgram.price,
        currency: activeProgram.currency,
        status: "pending",
      }).select("id").single();
      if (error || !data?.id) {
        $("#requestProgramButton").disabled = false;
        toast("Не удалось создать заявку. Попробуй позже.");
        return;
      }
      orderId = data.id;
    }
    $("#requestProgramButton").disabled = false;
    const message = "Здравствуйте! Хочу оформить программу «" + activeProgram.title + "». Номер заявки: " + orderId + ". Подскажите, пожалуйста, как подтвердить оплату.";
    const url = "https://wa.me/375256302262?text=" + encodeURIComponent(message);
    toast(existing ? "У тебя уже есть заявка на эту программу." : "Заявка создана. Открываю WhatsApp.");
    if (tg?.openLink) tg.openLink(url);
    else window.location.assign(url);
  });
  $("#tryProgram").addEventListener("click", () => {
    if (activeProgram) $("#trainingTitle").textContent = activeProgram.title + " · демо";
    closeProgramModal();
    openTraining();
  });
  $("#closeTraining").addEventListener("click", closeTraining);
  modal.addEventListener("click", event => { if (event.target === modal) closeTraining(); });

  const addSetRow = () => {
    const rows = $("#setRows");
    const number = rows.children.length + 1;
    const row = document.createElement("div");
    row.className = "set-row";
    row.innerHTML = `<b>${number}</b><input type="number" min="0" placeholder="Вес" aria-label="Вес подхода ${number}"><input type="number" min="0" placeholder="Повторы" aria-label="Повторения подхода ${number}"><button type="button" class="set-check" aria-label="Сохранить подход">○</button>`;
    rows.appendChild(row);
    return row;
  };
  $("#addSet").addEventListener("click", addSetRow);
  $("#setRows").addEventListener("click", event => {
    if (!event.target.classList.contains("set-check")) return;
    const row = event.target.closest(".set-row");
    if (row) saveWorkoutSet(row);
  });
  $("#setRows").addEventListener("change", event => {
    if (!event.target.matches("input")) return;
    const row = event.target.closest(".set-row");
    if (row) saveWorkoutSet(row);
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
  $("#finishTraining").addEventListener("click", async () => {
    if (currentSession && telegramLinked && activeWorkoutSessionId) {
      $("#finishTraining").disabled = true;
      const { error, data } = await supabaseClient.functions.invoke("sasha-up-miniapp-workout", {
        body: { action: "finish", session_id: activeWorkoutSessionId },
        headers: { Authorization: "Bearer " + currentSession.access_token },
      });
      if (!error && !data?.finished) { /* handled below as a failed finish */ }
      $("#finishTraining").disabled = false;
      if (error || !data?.finished) {
        $("#trainingSaveStatus").textContent = "Не удалось завершить сессию. Проверь интернет и повтори.";
        $("#trainingSaveStatus").className = "save-status error";
        return;
      }
      clearWorkoutSessionKeys(currentSession.user.id, activeWorkoutSessionId);
      activeWorkoutSessionId = null;
      activeWorkoutProgramName = null;
      $("#trainingSaveStatus").textContent = "Тренировка завершена и сохранена.";
      $("#trainingSaveStatus").className = "save-status saved";
      closeTraining();
      toast("Тренировка сохранена. Хорошая работа! 💪");
      await loadProgressData(currentSession);
    } else {
      closeTraining();
      toast("Демо завершено. Для сохранения войди и привяжи Telegram.");
    }
    secondsLeft = 90;
    renderTimer();
  });

  const filterPrograms = (filter) => {
    const categories = {
      "Все": null,
      "Похудение": ["fat"],
      "Масса": ["mass"],
      "Сила": ["strength"],
    };
    const allowed = categories[filter] ?? null;
    $(".workout-card").forEach(card => {
      const slug = card.querySelector(".start-workout")?.dataset.program;
      card.hidden = Boolean(allowed && !allowed.includes(slug));
    });
  };
  $(".filter").forEach(button => button.addEventListener("click", () => {
    $(".filter").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    filterPrograms(button.textContent.trim());
  }));

  const notificationsModal = $("#notificationsModal");
  const defaultNotificationSettings = {
    training: true, habits: true, achievements: true, messages: true,
    time: "19:00", days: [1,2,3,4,5], paused: false,
  };
  function applyNotificationSettings(settings = {}) {
    const value = { ...defaultNotificationSettings, ...settings };
    $("#notifyTraining").checked = value.training !== false;
    $("#notifyHabits").checked = value.habits !== false;
    $("#notifyAchievements").checked = value.achievements !== false;
    $("#notifyMessages").checked = value.messages !== false;
    $("#notifyTime").value = /^([01]\d|2[0-3]):[0-5]\d$/.test(value.time) ? value.time : "19:00";
    $("#notifyPaused").checked = value.paused === true;
    const days = Array.isArray(value.days) ? value.days.map(Number) : defaultNotificationSettings.days;
    $("#notifyDays input").forEach(input => { input.checked = days.includes(Number(input.value)); });
  }
  function openNotifications() {
    if (!currentSession) { toast("Сначала войди в аккаунт."); return; }
    applyNotificationSettings(currentSession.user.user_metadata?.sasha_up_notifications || {});
    notificationsModal.classList.add("open");
    notificationsModal.setAttribute("aria-hidden", "false");
  }
  function closeNotifications() {
    notificationsModal.classList.remove("open");
    notificationsModal.setAttribute("aria-hidden", "true");
  }
  $(".setting-row").forEach(button => button.addEventListener("click", () => {
    if (button.dataset.setting === "notifications") { openNotifications(); return; }
    const label = button.querySelector("b")?.textContent || "";
    if (label === "Связаться с тренером") { toast("Контакты тренера доступны в карточке программы."); return; }
    if (!currentSession) { toast("Войди в аккаунт, чтобы открыть настройки."); return; }
    if (label === "Моя цель") { $("#onboardingCard").hidden = false; toast("Измени анкету и сохрани новые данные."); return; }
    toast("Этот раздел добавим в следующем обновлении.");
  }));
  $("#closeNotifications").addEventListener("click", closeNotifications);
  notificationsModal.addEventListener("click", event => { if (event.target === notificationsModal) closeNotifications(); });
  $("#saveNotificationSettings").addEventListener("click", async () => {
    if (!currentSession) { $("#notificationMessage").textContent = "Сначала войди в аккаунт."; return; }
    const days = $("#notifyDays input:checked").map(input => Number(input.value));
    if (!days.length) { $("#notificationMessage").textContent = "Выбери хотя бы один день недели."; return; }
    const settings = {
      training: $("#notifyTraining").checked,
      habits: $("#notifyHabits").checked,
      achievements: $("#notifyAchievements").checked,
      messages: $("#notifyMessages").checked,
      time: $("#notifyTime").value || "19:00",
      days,
      paused: $("#notifyPaused").checked,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      updated_at: new Date().toISOString(),
    };
    $("#saveNotificationSettings").disabled = true;
    const { data, error } = await supabaseClient.auth.updateUser({
      data: { sasha_up_notifications: settings },
    });
    $("#saveNotificationSettings").disabled = false;
    if (error || !data?.user) {
      $("#notificationMessage").textContent = "Не удалось сохранить настройки. Попробуй ещё раз.";
      return;
    }
    currentSession = { ...currentSession, user: data.user };
    $("#notificationMessage").textContent = "Настройки сохранены в аккаунте.";
    toast("Настройки уведомлений сохранены.");
  });



  // Supabase Auth is shared with the existing website. The publishable key is public by design.
  const SUPABASE_URL = "https://kkxfgdjzwtfcnkzdbawt.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_0oUSqCTZLT5JIiqNJKepnA_IJQs9A3b";
  const supabaseClient = window.supabase?.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  let currentSession = null;
  const initData = tg?.initData || "";


  let telegramLinked = false;
  let telegramLinkPromise = null;
  let activeWorkoutSessionId = null;
  let activeWorkoutProgramName = null;
  const localDateString = () => {
    const date = new Date();
    return date.getFullYear() + "-" + String(date.getMonth()+1).padStart(2,"0") + "-" + String(date.getDate()).padStart(2,"0");
  };
  function clearWorkoutSessionKeys(userId, sessionId) {
    const prefixes = [
      "sasha_up_set_" + userId + "_" + sessionId + "_",
      "sasha_up_pending_set_" + userId + "_" + sessionId + "_",
    ];
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && prefixes.some(prefix => key.startsWith(prefix))) localStorage.removeItem(key);
    }
    localStorage.removeItem("sasha_up_active_session_" + userId);
  }
  async function beginWorkoutSession() {
    if (!currentSession || !telegramLinked || !supabaseClient) {
      activeWorkoutSessionId = null;
      $("#trainingSaveStatus").textContent = "Демо-режим: для сохранения войди и привяжи Telegram.";
      $("#trainingSaveStatus").className = "save-status";
      return;
    }
    $("#trainingSaveStatus").textContent = "Подключаем тренировочную сессию…";
    $("#trainingSaveStatus").className = "save-status";
    const { data, error } = await supabaseClient.functions.invoke("sasha-up-miniapp-workout", {
      body: { action: "start", program_name: activeProgram?.title || "Личный дневник" },
      headers: { Authorization: "Bearer " + currentSession.access_token },
    });
    if (error || !data?.ok || !data?.session?.id) {
      $("#trainingSaveStatus").textContent = "Не удалось создать или восстановить тренировку. Попробуй ещё раз.";
      $("#trainingSaveStatus").className = "save-status error";
      return;
    }
    activeWorkoutSessionId = data.session.id;
    activeWorkoutProgramName = data.session.program_name || activeProgram?.title || "Личный дневник";
    $("#trainingTitle").textContent = activeWorkoutProgramName;
    localStorage.setItem("sasha_up_active_session_" + currentSession.user.id, activeWorkoutSessionId);
    $("#trainingSaveStatus").textContent = data.resumed
      ? "Продолжаем незавершённую тренировку. Подходы сохраняются автоматически."
      : "Тренировка начата. Подходы сохраняются автоматически после ввода.";
    $("#trainingSaveStatus").className = "save-status saved";
    await retryPendingWorkoutSets();
    await restoreWorkoutSets();
  }
  async function restoreWorkoutSets() {
    if (!currentSession || !activeWorkoutSessionId || !supabaseClient) return;
    const { data, error } = await supabaseClient.from("workout_logs")
      .select("id,set_number,weight_kg,reps")
      .eq("user_id", currentSession.user.id)
      .eq("session_id", activeWorkoutSessionId)
      .order("set_number", { ascending: true });
    if (error || !Array.isArray(data)) return;
    for (const saved of data) {
      const setNumber = Number(saved.set_number);
      if (!Number.isInteger(setNumber) || setNumber < 1 || setNumber > 30) continue;
      while ($("#setRows").children.length < setNumber) addSetRow();
      const row = $("#setRows").children[setNumber - 1];
      const inputs = row.querySelectorAll("input");
      if (inputs[0]) inputs[0].value = saved.weight_kg ?? "";
      if (inputs[1]) inputs[1].value = saved.reps ?? "";
      const check = row.querySelector(".set-check");
      if (check) check.textContent = "✓";
      localStorage.setItem("sasha_up_set_" + currentSession.user.id + "_" + activeWorkoutSessionId + "_" + setNumber, saved.id);
    }
  }
  async function saveWorkoutSet(row) {
    if (!currentSession || !telegramLinked || !activeWorkoutSessionId || !supabaseClient) {
      $("#trainingSaveStatus").textContent = "Демо-режим: подход не отправлен в аккаунт.";
      $("#trainingSaveStatus").className = "save-status";
      return;
    }
    const inputs = row.querySelectorAll("input");
    const weightRaw = inputs[0]?.value?.trim() ?? "";
    const reps = Number(inputs[1]?.value);
    const weight = weightRaw === "" ? null : Number(weightRaw);
    if (!Number.isInteger(reps) || reps < 1 || reps > 100) {
      $("#trainingSaveStatus").textContent = "Укажи корректное количество повторений (1–100).";
      $("#trainingSaveStatus").className = "save-status error";
      return;
    }
    if (weight !== null && (!Number.isFinite(weight) || weight < 0 || weight > 2000)) {
      $("#trainingSaveStatus").textContent = "Проверь вес: допустимое значение от 0 до 2000 кг.";
      $("#trainingSaveStatus").className = "save-status error";
      return;
    }
    const setNumber = [...$("#setRows").children].indexOf(row) + 1;
    const userId = currentSession.user.id;
    const sessionId = activeWorkoutSessionId;
    const idKey = "sasha_up_set_" + userId + "_" + sessionId + "_" + setNumber;
    let operationId = localStorage.getItem(idKey);
    if (!operationId) {
      const { data: existingSet } = await supabaseClient.from("workout_logs")
        .select("id").eq("user_id", userId).eq("session_id", sessionId)
        .eq("set_number", setNumber).maybeSingle();
      operationId = existingSet?.id || crypto.randomUUID();
      localStorage.setItem(idKey, operationId);
    }
    const payload = {
      action: "save_set",
      session_id: sessionId,
      operation_id: operationId,
      set_number: setNumber,
      exercise: "Жим лёжа",
      reps,
      weight_kg: weight,
      program_name: activeWorkoutProgramName || activeProgram?.title || "Личный дневник",
      workout_date: localDateString(),
      notes: null,
    };
    const pendingKey = "sasha_up_pending_set_" + userId + "_" + sessionId + "_" + setNumber;
    const check = row.querySelector(".set-check");
    if (check) { check.disabled = true; check.textContent = "…"; }
    const { data, error } = await supabaseClient.functions.invoke("sasha-up-miniapp-workout", {
      body: payload,
      headers: { Authorization: "Bearer " + currentSession.access_token },
    });
    if (check) { check.disabled = false; check.textContent = error || !data?.saved ? "↻" : "✓"; }
    if (error || !data?.saved) {
      localStorage.setItem(pendingKey, JSON.stringify(payload));
      $("#trainingSaveStatus").textContent = "Нет подтверждения сервера. Подход поставлен в очередь повторной отправки.";
      $("#trainingSaveStatus").className = "save-status error";
      return;
    }
    localStorage.removeItem(pendingKey);
    $("#trainingSaveStatus").textContent = "Подход " + setNumber + " сохранён.";
    $("#trainingSaveStatus").className = "save-status saved";
  }
  async function retryPendingWorkoutSets() {
    if (!currentSession || !activeWorkoutSessionId || !supabaseClient) return;
    const prefix = "sasha_up_pending_set_" + currentSession.user.id + "_" + activeWorkoutSessionId + "_";
    const pending = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix)) pending.push(key);
    }
    for (const key of pending) {
      try {
        const payload = JSON.parse(localStorage.getItem(key) || "null");
        if (!payload || payload.session_id !== activeWorkoutSessionId) continue;
        const { data, error } = await supabaseClient.functions.invoke("sasha-up-miniapp-workout", {
          body: payload,
          headers: { Authorization: "Bearer " + currentSession.access_token },
        });
        if (!error && data?.saved) localStorage.removeItem(key);
      } catch (_) { /* Keep failed queue entries for a later retry. */ }
    }
  }
  window.addEventListener("online", retryPendingWorkoutSets);

  const setAuthMessage = (message) => { $("#authMessage").textContent = message; };
  const setAuthUI = (session) => {
    currentSession = session || null;
    if (!currentSession) telegramLinked = false;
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
      const displayName = session.user.user_metadata?.display_name || session.user.email || "Аккаунт SASHA UP";
      $("#profileName").textContent = displayName;
      $("#onboardingName").value = session.user.user_metadata?.display_name || "";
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
    if (!initData || !session?.access_token || !supabaseClient) return false;
    if (telegramLinkPromise) return telegramLinkPromise;
    telegramLinkPromise = (async () => {
    const invokeAuth = (body) => supabaseClient.functions.invoke("sasha-up-miniapp-auth", {
      body,
      headers: { Authorization: "Bearer " + session.access_token },
    });
    const status = await invokeAuth({ action: "status", initData });
    if (status.error || !status.data?.ok) {
      console.error("Mini App Telegram status failed:", status.error?.message || status.data?.error || "unknown");
      setAuthMessage("Не удалось проверить связь с Telegram. Закрой приложение, открой его снова через бота и повтори вход.");
      telegramLinked = false;
      return false;
    }
    let data = status.data;
    if (!data.linked) {
      const confirmed = window.confirm(
        "Привязать этот Telegram-аккаунт к текущему аккаунту SASHA UP? Тренировки и прогресс будут доступны в обоих интерфейсах."
      );
      if (!confirmed) {
        telegramLinked = false;
        $("#connectionState").innerHTML = "<i></i> Telegram не привязан";
        $("#profileStatus").textContent = "Ожидает подтверждения привязки";
        setAuthMessage("Привязка не выполнена. Подтверди её, когда будешь готов.");
        return false;
      }
      const linked = await invokeAuth({ action: "link", initData, confirmLink: true });
      if (linked.error || !linked.data?.ok) {
        const errorCode = linked.data?.error;
        console.error("Mini App Telegram link failed:", linked.error?.message || errorCode || "unknown");
        setAuthMessage(errorCode === "ACCOUNT_ALREADY_LINKED" || errorCode === "ACCOUNT_LINK_CONFLICT"
          ? "Этот Telegram или аккаунт уже связан с другой учётной записью. Не создавай второй аккаунт — потребуется проверка привязки."
          : "Не удалось привязать Telegram. Попробуй ещё раз.");
        telegramLinked = false;
        return false;
      }
      data = linked.data;
    }
    telegramLinked = true;
    $("#connectionState").innerHTML = "<i></i> Telegram привязан";
    $("#profileStatus").textContent = "Аккаунт сайта и Telegram связаны";
    setAuthMessage(data.linked ? "Telegram уже связан с твоим аккаунтом SASHA UP." : "Готово! Telegram связан с твоим аккаунтом SASHA UP.");
    await loadMemberProfile(session);
    await loadProgressData(session);
    await loadBodyMeasurements(session);
    return true;
    })();
    try { return await telegramLinkPromise; }
    finally { telegramLinkPromise = null; }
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

  async function loadProgressData(session) {
    if (!supabaseClient || !session?.user?.id) return;
    const userId = session.user.id;
    const [sessionsResult, logsResult, bestResult] = await Promise.all([
      supabaseClient.from("workout_sessions")
        .select("id,program_name,workout_date,started_at,finished_at", { count: "exact" })
        .eq("user_id", userId).not("finished_at", "is", null).order("started_at", { ascending: false }).limit(120),
      supabaseClient.from("workout_logs")
        .select("id,exercise,reps,weight_kg,workout_date,created_at,program_name", { count: "exact" })
        .eq("user_id", userId).order("created_at", { ascending: false }).limit(500),
      supabaseClient.from("workout_logs").select("weight_kg")
        .eq("user_id", userId).not("weight_kg", "is", null)
        .order("weight_kg", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (sessionsResult.error || logsResult.error) {
      console.warn("Mini App progress could not be loaded.");
      return;
    }
    const sessions = Array.isArray(sessionsResult.data) ? sessionsResult.data : [];
    const logs = Array.isArray(logsResult.data) ? logsResult.data : [];
    const completed = sessions;
    const best = Number(bestResult.data?.weight_kg ?? 0);
    const today = new Date();
    const dateKey = date => date.getFullYear() + "-" + String(date.getMonth()+1).padStart(2,"0") + "-" + String(date.getDate()).padStart(2,"0");
    const dayKeys = Array.from({length:7},(_,index) => {
      const day = new Date(today);
      day.setDate(today.getDate() - (6-index));
      return dateKey(day);
    });
    const dailyCounts = dayKeys.map(key => completed.filter(item => item.workout_date === key).length);
    const weeklyCount = dailyCounts.reduce((sum,value)=>sum+value,0);
    const totalCompleted = sessionsResult.count ?? completed.length;
    const totalLoggedSets = logsResult.count ?? logs.length;
    $("#homeWorkoutCount").textContent = String(totalCompleted);
    $("#homePersonalBest").textContent = best > 0 ? best + " кг" : "—";
    $("#homeWeekProgress").textContent = weeklyCount + "/3";
    $("#progressWorkoutCount").textContent = String(totalCompleted);
    $("#progressTotalSets").textContent = String(totalLoggedSets);
    $("#progressBest").textContent = best > 0 ? best + " кг" : "—";
    const bars = $(".chart-bars i");
    const maxCount = Math.max(1,...dailyCounts);
    bars.forEach((bar,index) => {
      const count = dailyCounts[index] ?? 0;
      bar.style.setProperty("--h", (count ? Math.max(8, count / maxCount * 100) : 0) + "%");
      bar.title = dayKeys[index] + ": " + count + " тренировок";
    });
    $("#progressChartHint").textContent = completed.length
      ? "Завершённые тренировки за последние 7 дней: " + weeklyCount + "."
      : "Завершённые тренировки появятся здесь после первой сохранённой сессии.";
    const recordsNode = $("#personalRecords");
    if (recordsNode) {
      recordsNode.replaceChildren();
      const records = new Map();
      logs.forEach(log => {
        const exercise = typeof log.exercise === "string" ? log.exercise.trim() : "";
        const weight = Number(log.weight_kg);
        if (!exercise || !Number.isFinite(weight) || weight <= 0) return;
        const previous = records.get(exercise);
        if (!previous || weight > previous.weight) records.set(exercise, {
          weight, reps: Number(log.reps) || null, date: log.workout_date || null,
        });
      });
      const ranked = [...records.entries()].sort((a,b) => b[1].weight - a[1].weight).slice(0,8);
      if (!ranked.length) {
        const empty = document.createElement("p"); empty.className = "muted";
        empty.textContent = "Пока нет записанных рекордов. Сохраняй подходы с весом — лучшие результаты появятся здесь.";
        recordsNode.appendChild(empty);
      } else {
        ranked.forEach(([exercise, result], index) => {
          const row = document.createElement("div"); row.className = "record-row";
          const title = document.createElement("div"); title.className = "record-title";
          const name = document.createElement("b"); name.textContent = exercise;
          const detail = document.createElement("small");
          detail.textContent = (result.reps ? result.reps + " повт. · " : "") +
            (result.date ? new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" }).format(new Date(result.date + "T00:00:00")) : "дата не указана");
          title.append(name, detail);
          const value = document.createElement("strong"); value.textContent = result.weight.toLocaleString("ru-RU") + " кг";
          row.append(title, value); recordsNode.appendChild(row);
        });
      }
    }
    const recent = $("#recentWorkouts");
    recent.replaceChildren();
    completed.slice(0,5).forEach(item => {
      const row = document.createElement("div"); row.className = "recent-workout";
      const info = document.createElement("div");
      const title = document.createElement("b"); title.textContent = item.program_name || "Тренировка";
      const date = document.createElement("small");
      date.textContent = item.workout_date ? new Intl.DateTimeFormat("ru-RU",{day:"numeric",month:"short"}).format(new Date(item.workout_date+"T00:00:00")) : "Дата не указана";
      info.append(title,date);
      const state = document.createElement("strong"); state.textContent = "ЗАВЕРШЕНА";
      row.append(info,state); recent.appendChild(row);
    });
    if (!completed.length) {
      const hint = document.createElement("p");
      hint.className = "muted";
      hint.textContent = "Пока нет завершённых тренировок.";
      recent.appendChild(hint);
    }
  }


  function measurementValue(id) {
    const raw = $("#" + id).value.trim();
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  }
  async function loadBodyMeasurements(session = currentSession) {
    const history = $("#measurementHistory");
    if (!session?.user?.id || !supabaseClient) {
      $("#measurementMessage").textContent = "Войди в аккаунт, чтобы вести личный дневник.";
      history.innerHTML = '<p class="muted">История доступна после входа.</p>';
      return;
    }
    const { data, error } = await supabaseClient.from("sasha_up_body_measurements")
      .select("id,measured_on,weight_kg,waist_cm,chest_cm,hips_cm,arm_cm,thigh_cm,notes")
      .eq("user_id", session.user.id)
      .order("measured_on", { ascending: false }).order("created_at", { ascending: false }).limit(12);
    if (error) {
      console.warn("Body measurements unavailable:", error.message);
      $("#measurementMessage").textContent = "Дневник подготовлен. Для сохранения потребуется включить миграцию базы данных.";
      history.innerHTML = '<p class="muted">История замеров станет доступна после настройки таблицы дневника.</p>';
      return;
    }
    $("#measurementMessage").textContent = data?.length
      ? "Последние записи твоего дневника."
      : "Пока нет записей. Добавь первые замеры выше.";
    history.replaceChildren();
    if (!data?.length) {
      const empty = document.createElement("p"); empty.className = "muted";
      empty.textContent = "Сохрани первые показатели — здесь появится история.";
      history.appendChild(empty); return;
    }
    data.forEach((item, index) => {
      const row = document.createElement("article"); row.className = "measurement-entry";
      const head = document.createElement("div"); head.className = "measurement-entry-head";
      const date = document.createElement("b");
      date.textContent = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", year: "numeric" })
        .format(new Date(item.measured_on + "T00:00:00"));
      const weight = document.createElement("strong");
      weight.textContent = item.weight_kg == null ? "Вес не указан" : Number(item.weight_kg).toLocaleString("ru-RU") + " кг";
      head.append(date, weight); row.append(head);
      const values = [
        ["Талия", item.waist_cm], ["Грудь", item.chest_cm], ["Бёдра", item.hips_cm],
        ["Рука", item.arm_cm], ["Бедро", item.thigh_cm],
      ].filter(([, value]) => value != null);
      if (values.length) {
        const metrics = document.createElement("div"); metrics.className = "measurement-entry-metrics";
        values.forEach(([label, value]) => {
          const chip = document.createElement("span");
          chip.textContent = label + ": " + Number(value).toLocaleString("ru-RU") + " см";
          metrics.appendChild(chip);
        });
        row.appendChild(metrics);
      }
      if (item.notes) {
        const note = document.createElement("p"); note.className = "measurement-entry-note";
        note.textContent = item.notes; row.appendChild(note);
      }
      history.appendChild(row);
    });
  }
  $("#measurementDate").value = localDateString();
  $("#measurementForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (!currentSession?.user?.id || !supabaseClient) {
      $("#measurementMessage").textContent = "Сначала войди в аккаунт.";
      return;
    }
    const fields = [
      ["weight_kg", "measurementWeight", 25, 350],
      ["waist_cm", "measurementWaist", 30, 250],
      ["chest_cm", "measurementChest", 30, 250],
      ["hips_cm", "measurementHips", 30, 250],
      ["arm_cm", "measurementArm", 10, 100],
      ["thigh_cm", "measurementThigh", 20, 150],
    ];
    const payload = { user_id: currentSession.user.id, measured_on: $("#measurementDate").value };
    if (!payload.measured_on) {
      $("#measurementMessage").textContent = "Укажи дату замера.";
      return;
    }
    let hasValue = false;
    for (const [column, id, min, max] of fields) {
      const raw = $("#" + id).value.trim();
      const value = measurementValue(id);
      if (raw && (value === null || value < min || value > max)) {
        $("#measurementMessage").textContent = "Проверь значение поля: " + $("#" + id).closest("label").firstChild.textContent;
        return;
      }
      payload[column] = value;
      if (value !== null) hasValue = true;
    }
    payload.notes = $("#measurementNotes").value.trim().slice(0, 500) || null;
    if (!hasValue && !payload.notes) {
      $("#measurementMessage").textContent = "Добавь хотя бы один показатель или заметку.";
      return;
    }
    const button = $("#saveMeasurement");
    button.disabled = true;
    $("#measurementMessage").textContent = "Сохраняем запись…";
    const { error } = await supabaseClient.from("sasha_up_body_measurements").insert(payload);
    button.disabled = false;
    if (error) {
      console.warn("Body measurement save failed:", error.message);
      $("#measurementMessage").textContent = "Не удалось сохранить. Возможно, миграция дневника ещё не применена.";
      return;
    }
    $("#measurementForm").querySelectorAll('input[type="number"], textarea').forEach(input => { input.value = ""; });
    $("#measurementDate").value = localDateString();
    toast("Замеры сохранены.");
    await loadBodyMeasurements(currentSession);
  });

  async function loadPrograms() {
    if (!supabaseClient) return;
    const { data, error } = await supabaseClient
      .from("programs")
      .select("id,slug,title,description,price,currency")
      .eq("is_published", true)
      .order("created_at", { ascending: true });
    if (error || !Array.isArray(data) || data.length === 0) {
      console.warn("Mini App program catalog uses safe preview fallback.", error?.message || "");
      return;
    }
    programsBySlug.clear();
    data.forEach(program => programsBySlug.set(program.slug, program));
    const list = $("#screen-workouts .workout-list");
    list.replaceChildren();
    const coverBySlug = { start:"cover-one", fat:"cover-two", mass:"cover-three", strength:"cover-four" };
    const tagBySlug = { start:"УНИВЕРСАЛЬНАЯ БАЗА", fat:"ЦЕЛЬ — ПОХУДЕНИЕ", mass:"ЦЕЛЬ — МАССА", strength:"ЦЕЛЬ — СИЛА" };
    data.forEach((program, index) => {
      const card = document.createElement("article");
      card.className = "workout-card";
      const cover = document.createElement("div");
      cover.className = "workout-cover " + (coverBySlug[program.slug] || "cover-one");
      const number = document.createElement("span"); number.textContent = String(index + 1).padStart(2, "0");
      const artTitle = document.createElement("b"); artTitle.textContent = program.slug === "fat" ? "LEAN\nMODE" : program.slug === "mass" ? "BUILD\nUP" : program.slug === "strength" ? "POWER\nDRIVE" : "BASE\nBODY";
      cover.append(number, artTitle);
      const body = document.createElement("div"); body.className = "workout-body";
      const tag = document.createElement("span"); tag.className = "pill " + (index % 2 ? "cyan" : "blue"); tag.textContent = tagBySlug[program.slug] || "SASHA UP";
      const title = document.createElement("h3"); title.textContent = program.title;
      const desc = document.createElement("p"); desc.textContent = program.description || "Программа тренировок SASHA UP.";
      const meta = document.createElement("div"); meta.className = "program-meta";
      ["4 недели", String(program.price) + " " + program.currency].forEach(value => { const span = document.createElement("span"); span.textContent = value; meta.appendChild(span); });
      const button = document.createElement("button"); button.className = "btn secondary start-workout"; button.dataset.program = program.slug; button.textContent = "Открыть программу →";
      body.append(tag,title,desc,meta,button); card.append(cover,body); list.appendChild(card);
    });
    const recommended = data.find(program => program.slug === "start") || data[0];
    if (recommended) {
      $("#screen-home .featured .program-info h3").textContent = recommended.title;
      $("#screen-home .featured .program-info p").textContent = recommended.description || "Программа SASHA UP.";
      programsBySlug.set(recommended.slug, recommended);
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
      await loadProgressData(data.session);
      await loadBodyMeasurements(data.session);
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
    const displayName = $("#onboardingName").value.trim().slice(0, 60);
    if (!displayName) { $("#onboardingMessage").textContent = "Напиши, как к тебе обращаться."; return; }
    const { error: nameError } = await supabaseClient.auth.updateUser({ data: { display_name: displayName } });
    if (nameError) { $("#onboardingMessage").textContent = "Не удалось сохранить имя. Попробуй ещё раз."; return; }
    $("#profileName").textContent = displayName;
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


  $("#calculateNutrition").addEventListener("click", () => {
    const weight = Number($("#nutritionWeight").value);
    const height = Number($("#nutritionHeight").value);
    const age = Number($("#nutritionAge").value);
    const sex = $("#nutritionSex").value;
    const activity = Number($("#nutritionActivity").value);
    const goal = $("#nutritionGoal").value;
    if (!Number.isFinite(weight) || weight < 35 || weight > 250 ||
        !Number.isFinite(height) || height < 130 || height > 230 ||
        !Number.isInteger(age) || age < 18 || age > 90 ||
        !Number.isFinite(activity)) {
      toast("Проверь вес, рост и возраст. Калькулятор рассчитан для взрослых.");
      return;
    }
    const bmr = 10 * weight + 6.25 * height - 5 * age + (sex === "male" ? 5 : -161);
    const maintenance = bmr * activity;
    const target = Math.round(maintenance * (goal === "lose" ? 0.88 : goal === "gain" ? 1.08 : 1) / 50) * 50;
    const protein = Math.round(weight * 1.6);
    const fat = Math.round(weight * 0.8);
    const carbs = Math.max(0, Math.round((target - protein * 4 - fat * 9) / 4));
    const format = value => new Intl.NumberFormat("ru-RU").format(value);
    $("#nutritionCalories").textContent = format(target) + " ккал";
    $("#nutritionProtein").textContent = format(protein) + " г";
    $("#nutritionFat").textContent = format(fat) + " г";
    $("#nutritionCarbs").textContent = format(carbs) + " г";
    let water = "Ориентир по воде: примерно " + format(Math.round(weight * 30 / 100) * 100) + "–" + format(Math.round(weight * 35 / 100) * 100) + " мл в день. Учитывай жару, потоотделение и рекомендации врача.";
    if (target < (sex === "male" ? 1500 : 1200)) {
      water += " Расчёт калорий получился низким — не используй его как план питания без консультации специалиста.";
    }
    $("#nutritionWater").textContent = water;
    $("#nutritionResults").hidden = false;
  });

  if (supabaseClient) {
    loadPrograms();
    refreshAuth();
    supabaseClient.auth.onAuthStateChange((_event, session) => {
      setAuthUI(session);
      if (session && initData) Promise.resolve().then(() => linkTelegramAccount(session));
      else if (session) Promise.resolve().then(async () => { await loadProgressData(session); await loadBodyMeasurements(session); });
    });
  } else {
    setAuthMessage("Модуль Supabase Auth не загрузился.");
  }

  const date = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  $("#todayLabel").textContent = date.charAt(0).toUpperCase() + date.slice(1);
  renderTimer();
})();