const API_URL = "https://kkxfgdjzwtfcnkzdbawt.supabase.co/functions/v1/sasha-up-miniapp-api";
const tg = window.Telegram?.WebApp;
const $ = (id) => document.getElementById(id);
let initData = "";
let profile = null;
let activeSession = null;
let savedSets = [];
let pendingSet = null;
let availablePrograms = [];
let restInterval = null;
let restDeadline = 0;
let sessionStartedAt = 0;
let elapsedInterval = null;
let plannedExercises = [];
let plannedExerciseIndex = 0;
let plannedDayTitle = "";
let historyCache = [];
let measurements = [];
let exerciseHistoryRequest = 0;

function showError(message) {
  $("loading").hidden = true; $("app").hidden = true; $("error").hidden = false;
  $("errorText").textContent = message;
}
async function api(action, payload = {}) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: { "content-type": "application/json", "authorization": "tma " + initData },
    body: JSON.stringify({ action, ...payload })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.error) throw new Error(result.error || "Ошибка сервера");
  return result;
}
function setConnection(text, ok = true) { $("connection").textContent = text; $("connection").style.color = ok ? "var(--green)" : "var(--danger)"; }
function formatTime(seconds) { return String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0"); }
function renderSets() {
  $("setCount").textContent = savedSets.length + " подходов";
  $("statSets").textContent = savedSets.length;
  $("setList").innerHTML = savedSets.length ? savedSets.map((set,index)=>'<div class="set-row"><span><strong>'+escapeHtml(set.exercise)+'</strong><br><small>Подход '+set.set_number+'</small></span><b>'+(set.weight_kg===null?"Без веса":set.weight_kg+" кг")+' × '+set.reps+'</b></div>').join("") : '<p class="muted">Пока нет подходов.</p>';
}
function escapeHtml(value) { return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function renderSession() {
  const active = !!activeSession;
  $("activeWorkout").hidden = !active;
  $("sessionBadge").textContent = active ? "В процессе" : "Не начата";
  $("sessionBadge").classList.toggle("active",active);
  $("sessionTitle").textContent = active ? (activeSession.program_name || "Тренировка") : "Готов начать?";
  $("sessionDescription").textContent = active ? "Тренировка уже идёт. Каждый сохранённый подход останется в дневнике." : "Запусти занятие, добавляй упражнения и сохраняй каждый подход по мере выполнения.";
  $("sessionActions").innerHTML = active
    ? '<button class="secondary full" id="resumeWorkout">Продолжить тренировку ↓</button>'
    : '<label class="program-picker">План тренировки<select id="workoutProgram"><option value="">Свободная тренировка</option></select></label><button id="startWorkout" class="primary full">Начать тренировку <span>→</span></button>';
  $("startWorkout")?.addEventListener("click",startWorkout);
  populateProgramPicker();
  $("resumeWorkout")?.addEventListener("click",()=>$("activeWorkout").scrollIntoView({behavior:"smooth"}));
  if(active){startElapsedTicker();renderSets();}else stopElapsedTicker();
}
function updateElapsed(){if(!activeSession)return;const seconds=Math.max(0,Math.floor((Date.now()-sessionStartedAt)/1000));$("elapsed").textContent=formatTime(seconds);}
function startElapsedTicker(){stopElapsedTicker();sessionStartedAt=Date.parse(activeSession.started_at);updateElapsed();elapsedInterval=setInterval(updateElapsed,1000);}
function stopElapsedTicker(){if(elapsedInterval)clearInterval(elapsedInterval);elapsedInterval=null;}
async function bootstrap() {
  if(!tg) throw new Error("Это приложение нужно открыть внутри Telegram.");
  tg.ready(); tg.expand();
  tg.setHeaderColor?.("#081321"); tg.setBackgroundColor?.("#081321");
  initData = tg.initData || "";
  if(!initData) throw new Error("Telegram не передал данные авторизации. Закрой приложение и открой его заново через бота.");
  const [data,programData] = await Promise.all([api("bootstrap"),api("programs")]);
  availablePrograms = programData.programs || [];
  profile = data.profile || {};
  measurements = Array.isArray(data.measurements) ? data.measurements : [];
  activeSession = data.active_session || null;
  savedSets = data.active_sets || [];
  const user = data.telegram_user || {};
  $("firstName").textContent = user.first_name || "спортсмен";
  $("avatar").textContent = (user.first_name || "S").slice(0,1).toUpperCase();
  $("statSessions").textContent = data.stats?.sessions ?? "0";
  $("statSets").textContent = data.stats?.sets ?? savedSets.length;
  $("statGoal").textContent = profile.goal || "Не задана";
  $("weekSessions").textContent = data.stats?.week_sessions ?? "—";
  $("weekVolume").textContent = data.stats?.week_volume_kg !== undefined ? Number(data.stats.week_volume_kg).toLocaleString("ru-RU") + " кг" : "—";
  setConnection("Подключено");
  $("loading").hidden = true; $("error").hidden = true; $("app").hidden = false;
  renderSession();
  if(activeSession?.program_slug && activeSession?.program_week && activeSession?.program_day) await restorePlannedWorkout();
}
function populateProgramPicker(){
  const select=$("workoutProgram");if(!select)return;
  const selected=select.value;
  select.innerHTML='<option value="">Свободная тренировка</option>'+availablePrograms.map(p=>'<option value="'+escapeHtml(p.slug)+'" '+(!p.owned?'disabled':'')+'>'+escapeHtml(p.title)+(p.owned?'':' · не куплена')+'</option>').join("");
  if([...select.options].some(option=>option.value===selected))select.value=selected;
}
async function startWorkout(programSlugOverride = null, programWeek = null, programDay = null) {
  if (!programWeek || !programDay) { plannedExercises = []; plannedExerciseIndex = 0; plannedDayTitle = ""; }
  const button = $("startWorkout");
  if (button) button.disabled = true;
  try {
    const programSlug = programSlugOverride ?? ($("workoutProgram")?.value || "");
    const data = await api("start_workout", { program_slug: programSlug, program_week: programWeek, program_day: programDay });
    activeSession = data.session; savedSets = [];
    renderSession();
    if (plannedExercises.length) loadPlannedExercise(0);
    $("activeWorkout").scrollIntoView({ behavior: "smooth" });
  } catch (error) { alert(error.message); }
  finally { if ($("startWorkout")) $("startWorkout").disabled = false; }
}

async function loadExerciseHistory(){
  const name=$("exercise").value.trim(),hint=$("exerciseHistoryHint"),requestId=++exerciseHistoryRequest;
  if(!name||!activeSession){hint.textContent="";return;}
  hint.textContent="Ищем предыдущий результат…";
  try{
    const data=await api("exercise_history",{exercise:name});
    if(requestId!==exerciseHistoryRequest||$("exercise").value.trim()!==name)return;
    const rows=data.history||[];
    if(!rows.length){hint.textContent="Для этого упражнения пока нет прошлых записей.";return;}
    const latest=rows[0],weight=latest.weight_kg===null||latest.weight_kg===undefined?null:Number(latest.weight_kg);
    const date=latest.workout_date?new Date(latest.workout_date+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:"short"}):"ранее";
    hint.innerHTML='Последний раз ('+escapeHtml(date)+'): <b>'+(weight===null?"без веса":weight+" кг")+' × '+Number(latest.reps||0)+'</b> · подход '+Number(latest.set_number||1)+' <button type="button" class="history-use-button" id="usePreviousSet">Подставить</button>';
    $("usePreviousSet")?.addEventListener("click",()=>{
      $("weight").value=weight===null?"":weight;
      $("reps").value=Number(latest.reps||10);
      $("setNumber").value=1;
      hint.textContent="Предыдущие значения подставлены. При необходимости измени их перед сохранением.";
    });
  }catch(error){if(requestId===exerciseHistoryRequest)hint.textContent="Не удалось загрузить прошлый результат."; }
}

async function saveSet() {
  if(!activeSession)return;
  const exercise=$("exercise").value.trim(), setNumber=Number($("setNumber").value), reps=Number($("reps").value), weight=$("weight").value===""?null:Number($("weight").value);
  if(!exercise||!Number.isInteger(setNumber)||setNumber<1||setNumber>30||!Number.isInteger(reps)||reps<1||reps>100||(weight!==null&&(!Number.isFinite(weight)||weight<0||weight>2000))){$("saveHint").textContent="Проверь упражнение, номер подхода, повторения и вес.";return;}
  const button=$("saveSet");
  const current={session_id:activeSession.id,exercise,set_number:setNumber,reps,weight_kg:weight};
  if(pendingSet && JSON.stringify(pendingSet.payload)!==JSON.stringify(current)){
    $("saveHint").textContent="Предыдущий подход ещё не подтверждён. Повтори его с теми же данными — тогда дубликат не создастся.";
    return;
  }
  if(!pendingSet)pendingSet={client_set_id:crypto.randomUUID(),payload:current};
  button.disabled=true;button.textContent="Сохраняем…";
  try{
    const data=await api("save_set",{...pendingSet.payload,client_set_id:pendingSet.client_set_id});
    pendingSet=null;
    savedSets=data.sets||[...savedSets,data.set];
    renderSets(); $("saveHint").textContent="Подход сохранён. Можно переходить к следующему.";
    $("setNumber").value=Math.min(30,setNumber+1);
    $("reps").focus();
    const plannedItem=plannedExercises[plannedExerciseIndex];
    if(plannedItem && savedSets.filter(x=>x.exercise===plannedItem.name).length>=plannedItem.sets && plannedExerciseIndex<plannedExercises.length-1) loadPlannedExercise(plannedExerciseIndex+1);
    startRest(plannedItem?.rest || 90);
  }catch(error){
    $("saveHint").textContent="Не получилось получить подтверждение. Нажми «Повторить сохранение» с теми же данными — система проверит прежний запрос и не добавит дубль. "+error.message;
  }finally{
    button.disabled=false;
    button.textContent=pendingSet?"Повторить сохранение":"Сохранить подход";
  }
}
async function finishWorkout() {
  if(!activeSession)return;
  const confirmed=await (tg.showConfirm?new Promise(resolve=>tg.showConfirm("Завершить тренировку? Все сохранённые подходы останутся в дневнике.",resolve)):Promise.resolve(confirm("Завершить тренировку? Все сохранённые подходы останутся в дневнике.")));
  if(!confirmed)return;
  const button=$("finishWorkout");button.disabled=true;button.textContent="Завершаем…";
  try{
    await api("finish_workout",{session_id:activeSession.id});
    activeSession=null;savedSets=[];plannedExercises=[];plannedExerciseIndex=0;plannedDayTitle="";$("plannedExerciseNav").hidden=true;stopRest();renderSession();
    $("sessionDescription").textContent="Занятие завершено. Отличная работа — прогресс сохранён.";
    $("activeWorkout").hidden=true;
    const data=await api("bootstrap");$("statSessions").textContent=data.stats?.sessions??"—";$("statSets").textContent=data.stats?.sets??"—";
  }catch(error){alert("Не удалось завершить тренировку: "+error.message);}
  finally{button.disabled=false;button.textContent="Завершить тренировку";}
}
function startRest(seconds=90){stopRest();restDeadline=Date.now()+Math.max(1,Number(seconds)||90)*1000;tickRest();restInterval=setInterval(tickRest,250);}
function tickRest(){const remaining=Math.max(0,Math.ceil((restDeadline-Date.now())/1000));$("restDisplay").textContent=formatTime(remaining);if(remaining===0)stopRest();}
function stopRest(){if(restInterval)clearInterval(restInterval);restInterval=null;restDeadline=0;}
function openTab(tab){
  const panel=$("tabPanel"),title=$("tabTitle"),content=$("tabContent");panel.hidden=false;
  const views={
    history:["Дневник",'<p class="muted">Все завершённые занятия и нагрузка — из общего дневника SASHA UP.</p><div class="history-filters"><button class="filter-chip active" data-history-filter="all">Всё время</button><button class="filter-chip" data-history-filter="30">30 дней</button></div><div id="historySummary" class="history-summary"></div><div id="historyRows" class="tab-content-list"></div>'],
    programs:["Программы",'<p class="muted">Доступные и купленные программы SASHA UP.</p><div id="programRows" class="tab-content-list"></div>'],
    profile:["Профиль",'<p class="muted">Заполни основные данные — они помогут точнее подбирать нагрузку и отслеживать изменения.</p><div class="profile-form"><label>Моя цель<select id="profileGoal"><option value="">Выбери цель</option><option>Похудение</option><option>Набор мышечной массы</option><option>Сила и выносливость</option><option>Поддержание формы</option><option>Общее здоровье</option></select></label><label>Опыт тренировок<select id="profileExperience"><option value="">Выбери опыт</option><option>Новичок</option><option>До 1 года</option><option>1–3 года</option><option>3+ лет</option></select></label><label>Где тренируюсь<select id="profilePlace"><option value="">Выбери место</option><option>Тренажёрный зал</option><option>Дома</option><option>Уличная площадка</option><option>Зал и дом</option></select></label><label>Удобные дни<input id="profileDays" maxlength="120" placeholder="Например: Пн, Ср, Пт"></label><label>Заметка о себе<textarea id="profileNotes" rows="3" maxlength="1000" placeholder="Ограничения, предпочтения, что важно учесть…"></textarea></label><button class="primary full" id="saveProfile">Сохранить профиль</button><p class="muted" id="profileStatus"></p></div><div class="profile-measurements"><div class="section-heading"><div><p class="eyebrow">ДИНАМИКА</p><h3>Параметры тела</h3></div></div><p class="muted">Записывай вес и при желании рост. Измерения видны только в твоём профиле.</p><div class="measurement-inputs"><label>Вес, кг<input id="measureWeight" type="number" min="25" max="350" step="0.1" placeholder="Например, 78.5"></label><label>Рост, см<input id="measureHeight" type="number" min="100" max="250" step="0.5" placeholder="Необязательно"></label></div><button class="secondary full" id="saveMeasurement">Добавить измерение</button><p id="measurementStatus" class="muted"></p><div id="measurementHistory" class="measurement-history"></div></div>'],
    notifications:["Уведомления",'<p class="muted">Выбери, какие напоминания хочешь получать в Telegram.</p>'+["Тренировки","Достижения","Привычки","Сообщения"].map((x,i)=>'<label class="setting-row"><span>'+x+'<small>Настройка категории уведомлений</small></span><input type="checkbox" data-notification="'+["training","achievements","habits","messages"][i]+'" checked></label>').join("")+'<button class="primary full" id="saveNotifications">Сохранить настройки</button><p id="notificationStatus" class="muted"></p>']
  };
  title.textContent=views[tab][0];content.innerHTML=views[tab][1];
  if(tab==="history")loadHistory();
  if(tab==="profile")loadProfile();
  if(tab==="programs")loadPrograms();
  if(tab==="notifications")loadNotificationSettings();
}

function renderMeasurements(){
  const target=$("measurementHistory");if(!target)return;
  if(!measurements.length){target.innerHTML='<div class="empty-state"><strong>Измерений пока нет</strong><p>Добавь первое значение — здесь появится история изменений.</p></div>';return;}
  const recent=measurements.slice(-8),weights=recent.map(x=>Number(x.weight_kg)).filter(Number.isFinite),min=Math.min(...weights),max=Math.max(...weights),range=Math.max(1,max-min);
  const bars=recent.map(x=>{const h=Number(x.weight_kg),height=weights.length===1?52:24+((h-min)/range)*48;return '<div class="measurement-bar" title="'+escapeHtml(x.date)+' · '+h+' кг"><span style="height:'+height+'px"></span><small>'+escapeHtml(String(x.date||"").slice(5))+'</small></div>';}).join("");
  const latest=measurements[measurements.length-1];
  target.innerHTML='<div class="measurement-latest"><div><small>Последний вес</small><strong>'+Number(latest.weight_kg).toLocaleString("ru-RU")+' кг</strong></div><div><small>Записей</small><strong>'+measurements.length+'</strong></div></div><div class="measurement-chart">'+bars+'</div><div class="measurement-list">'+measurements.slice().reverse().slice(0,6).map(x=>'<div><span>'+formatHistoryDate(x.date)+'</span><b>'+Number(x.weight_kg).toLocaleString("ru-RU")+' кг</b><small>'+(x.height_cm?Number(x.height_cm)+' см':'')+'</small></div>').join("")+'</div>';
}
async function loadProfile(){
  const setSelectValue=(id,value)=>{const select=$(id),v=String(value||"");if(v&&!Array.from(select.options).some(option=>option.value===v)){const option=document.createElement("option");option.value=v;option.textContent=v;select.appendChild(option);}select.value=v;};
  setSelectValue("profileGoal",profile.goal);setSelectValue("profileExperience",profile.experience);setSelectValue("profilePlace",profile.training_place);
  $("profileDays").value=profile.preferred_days||"";$("profileNotes").value=profile.notes||"";
  const latest=measurements[measurements.length-1];if(latest){$("measureWeight").value=latest.weight_kg;$("measureHeight").value=latest.height_cm||"";}
  renderMeasurements();
  $("saveProfile").addEventListener("click",async()=>{
    const button=$("saveProfile");button.disabled=true;
    const next={goal:$("profileGoal").value,experience:$("profileExperience").value,training_place:$("profilePlace").value,preferred_days:$("profileDays").value,notes:$("profileNotes").value};
    try{await api("save_profile",{profile:next});profile=next;$("statGoal").textContent=profile.goal||"Не задана";$("profileStatus").textContent="Профиль сохранён.";}
    catch(e){$("profileStatus").textContent="Не удалось сохранить: "+e.message;}finally{button.disabled=false;}
  });
  $("saveMeasurement").addEventListener("click",async()=>{
    const button=$("saveMeasurement");button.disabled=true;
    try{const data=await api("save_measurement",{weight_kg:$("measureWeight").value,height_cm:$("measureHeight").value});measurements=data.measurements||measurements;renderMeasurements();$("measurementStatus").textContent="Измерение сохранено.";}
    catch(e){$("measurementStatus").textContent=e.message;}finally{button.disabled=false;}
  });
}

function formatHistoryDate(value){
  if(!value)return "Дата не указана";
  const date=new Date(value+"T12:00:00");
  return Number.isNaN(date.getTime())?escapeHtml(value):date.toLocaleDateString("ru-RU",{day:"numeric",month:"long",year:"numeric"});
}
function renderHistory(filter="all"){
  const target=$("historyRows"),summary=$("historySummary");
  const sessions=filter==="30"?historyCache.filter(x=>Date.now()-new Date(x.workout_date+"T23:59:59").getTime()<=30*86400000):historyCache;
  const sets=sessions.reduce((sum,x)=>sum+Number(x.set_count||0),0);
  const volume=sessions.reduce((sum,x)=>sum+Number(x.volume_kg||0),0);
  summary.innerHTML='<div><strong>'+sessions.length+'</strong><small>тренировок</small></div><div><strong>'+sets+'</strong><small>подходов</small></div><div><strong>'+Math.round(volume).toLocaleString("ru-RU")+' кг</strong><small>объём</small></div>';
  if(!sessions.length){target.innerHTML='<div class="empty-state"><strong>Пока нет тренировок</strong><p>Завершённые занятия появятся здесь. Начни с одной тренировки — дальше будет что сравнивать.</p></div>';return;}
  target.innerHTML=sessions.map((x,index)=>{
    const exercises=Array.isArray(x.exercises)?x.exercises:[];
    const details=exercises.map(e=>'<div class="history-exercise"><span><b>'+escapeHtml(e.exercise)+'</b><small>'+Number(e.sets||0)+' подходов · '+Number(e.reps||0)+' повторений</small></span><span class="history-exercise-value">'+(e.best_weight_kg!==null&&e.best_weight_kg!==undefined?escapeHtml(e.best_weight_kg)+' кг':'—')+'</span></div>').join("");
    return '<details class="history-session"><summary><span class="history-session-main"><b>'+escapeHtml(x.program_name||"Тренировка")+'</b><small>'+formatHistoryDate(x.workout_date)+'</small></span><span class="history-session-meta"><b>'+Number(x.set_count||0)+' подх.</b><small>'+Number(x.duration_minutes||0)+' мин</small></span></summary><div class="history-session-details"><div class="history-metrics"><span>Объём <b>'+Math.round(Number(x.volume_kg||0)).toLocaleString("ru-RU")+' кг</b></span><span>Упражнений <b>'+exercises.length+'</b></span></div>'+(details||'<p class="muted">Нет детализации упражнений для этого занятия.</p>')+'</div></details>';
  }).join("");
}
async function loadHistory(){
  const target=$("historyRows");target.innerHTML='<p class="muted">Загружаем дневник…</p>';
  try{
    const data=await api("history");historyCache=data.sessions||[];
    document.querySelectorAll("[data-history-filter]").forEach(button=>button.addEventListener("click",()=>{
      document.querySelectorAll("[data-history-filter]").forEach(item=>item.classList.toggle("active",item===button));
      renderHistory(button.dataset.historyFilter);
    }));
    renderHistory("all");
  }catch(e){target.textContent=e.message;}
}
async function loadPrograms(){
  const target=$("programRows");if(!target)return;target.innerHTML='<p class="muted">Загружаем…</p>';
  try{
    const data=await api("programs");
    target.innerHTML=(data.programs||[]).map(x=>'<article class="program-item"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.description||"")+' · '+escapeHtml(x.price)+' '+escapeHtml(x.currency)+'</small><p class="muted">'+(x.owned?'Доступ открытый':'Доступ после покупки и подтверждения оплаты')+'</p><button class="secondary full" data-open-program="'+escapeHtml(x.slug)+'">'+(x.owned?'Открыть программу':'Подробнее')+' →</button></article>').join("")||'<p class="muted">Программы пока не найдены.</p>';
    target.querySelectorAll("[data-open-program]").forEach(button=>button.addEventListener("click",()=>openProgram(button.dataset.openProgram)));
  }catch(e){target.textContent=e.message;}
}
function parseWeekDays(text) {
  const days = [];
  const normalized = String(text || "").replace(/\\n/g, "\n");
  const pattern = /(?:^|\n)\s*(Пн|Вт|Ср|Чт|Пт|Сб|Вс)\s*:\s*([^\n]+)/g;
  let match;
  while ((match = pattern.exec(normalized)) !== null) {
    const exercises = match[2].split(";").map(part => part.trim()).filter(Boolean).map(raw => {
      const parsed = raw.match(/^(.+?)\s+(\d+)\s*[×xх]\s*([\d–—-]+(?:\s*на сторону)?)(?:\s*(сек|с|мин|м))?(?:\s*·\s*отдых\s*(\d+)\s*с)?(?:\s+.*)?$/i);
      if (!parsed) return { name: raw, sets: 1, reps: "", unit: "", rest: 90, raw };
      return { name: parsed[1].trim(), sets: Number(parsed[2]), reps: parsed[3].trim(), unit: parsed[4] || "", rest: Number(parsed[5] || 90), raw };
    });
    days.push({ name: match[1], exercises });
  }
  return days;
}
function loadPlannedExercise(index) {
  if (!plannedExercises.length || index < 0 || index >= plannedExercises.length) return;
  plannedExerciseIndex = index;
  const item = plannedExercises[index];
  $("exercise").value = item.name;
  loadExerciseHistory();
  $("setNumber").value = 1;
  $("reps").value = Number((item.reps.match(/\d+/) || [10])[0]);
  $("saveHint").textContent = `План: ${plannedDayTitle} · упражнение ${index + 1} из ${plannedExercises.length} · ${item.sets} подход(а/ов) × ${item.reps || "по плану"} · отдых ${item.rest} с.`;
  $("restDisplay").textContent = formatTime(item.rest);
  $("plannedExerciseNav").hidden = false;
  $("plannedExerciseNav").textContent = index + 1 < plannedExercises.length ? "Следующее упражнение →" : "Последнее упражнение";
  $("plannedExerciseNav").disabled = index + 1 >= plannedExercises.length;
}
async function startPlannedDay(slug, weekNo, dayCode, exercises) {
  if (!exercises.length) { alert("В этом дне пока не удалось распознать список упражнений."); return; }
  plannedExercises = exercises;
  plannedDayTitle = "Неделя " + weekNo + " · " + dayCode;
  await startWorkout(slug, weekNo, dayCode);
}
async function restorePlannedWorkout() {
  try {
    const data = await api("program_detail", { slug: activeSession.program_slug });
    if (!data.owned || !data.content) return;
    const week = data.content.weeks?.[Number(activeSession.program_week) - 1];
    const body = Array.isArray(week) ? week[1] : week?.content;
    const day = parseWeekDays(body).find(item => item.name === activeSession.program_day);
    if (!day?.exercises?.length) return;
    plannedExercises = day.exercises;
    plannedDayTitle = "Неделя " + activeSession.program_week + " · " + activeSession.program_day;
    const counts = plannedExercises.map(item => savedSets.filter(set => set.exercise === item.name).length);
    let next = counts.findIndex((count, index) => count < plannedExercises[index].sets);
    if (next < 0) next = plannedExercises.length - 1;
    loadPlannedExercise(next);
    $("setNumber").value = Math.min(30, counts[next] + 1);
    if (counts.every((count, index) => count >= plannedExercises[index].sets)) {
      $("saveHint").textContent = "Все упражнения этого дня отмечены в дневнике. Можно завершить тренировку или добавить дополнительные подходы.";
      $("plannedExerciseNav").hidden = true;
    }
  } catch (error) { console.warn("Could not restore planned workout:", error); }
}
function renderStructuredValue(value) {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return "<ul>" + value.map(item => "<li>" + renderStructuredValue(item) + "</li>").join("") + "</ul>";
  if (typeof value === "object") return Object.entries(value).map(([key,item]) => '<div class="history-item"><strong>' + escapeHtml(key.replace(/[_-]/g," ")) + "</strong>" + renderStructuredValue(item) + "</div>").join("");
  return "<p>" + escapeHtml(value) + "</p>";
}
function renderProgramWeeks(content, slug) {
  const weeks = Array.isArray(content.weeks) ? content.weeks : [];
  if (!weeks.length) return '<p class="muted">В программе пока нет недельного плана.</p>';
  return weeks.map((week, weekIndex) => {
    const title = Array.isArray(week) ? week[0] : week.title;
    const body = Array.isArray(week) ? week[1] : week.content;
    const normalizedBody = String(body || "").replace(/\\n/g, "\n");
    const days = parseWeekDays(normalizedBody);
    const intro = normalizedBody.split(/\n\s*\n/)[0];
    const dayHtml = days.length ? days.map(day => {
      const safeData = encodeURIComponent(JSON.stringify(day.exercises));
      return '<article class="plan-day"><div class="plan-day-head"><strong>' + escapeHtml(day.name) + '</strong><span>' + day.exercises.length + ' упражнений</span></div><ul>' + day.exercises.map(x => '<li><b>' + escapeHtml(x.name) + '</b><small>' + (x.sets ? x.sets + ' × ' : '') + escapeHtml((x.reps || x.raw) + (x.unit ? ' ' + x.unit : '')) + (x.rest ? ' · отдых ' + x.rest + ' с' : '') + '</small></li>').join("") + '</ul><button class="primary full" data-start-day="' + escapeHtml(slug) + '" data-week="' + weekIndex + '" data-day="' + escapeHtml(day.name) + '" data-exercises="' + safeData + '">Начать эту тренировку →</button></article>';
    }).join("") : '<p class="muted">Дни тренировок в этом разделе не распознаны автоматически. Ниже доступно описание недели.</p>';
    return '<section class="week-card"><div class="week-title"><span>НЕДЕЛЯ ' + (weekIndex + 1) + '</span><h3>' + escapeHtml(title || ('Неделя ' + (weekIndex + 1))) + '</h3></div><p class="week-intro">' + escapeHtml(intro) + '</p>' + dayHtml + '</section>';
  }).join("");
}
async function openProgram(slug){
  const target=$("programRows");if(!target)return;target.innerHTML='<p class="muted">Загружаем программу…</p>';
  try{
    const data=await api("program_detail",{slug});
    const p=data.program||{};
    let html='<button class="secondary" id="backToPrograms">← Все программы</button><article class="program-item"><strong>'+escapeHtml(p.title||"Программа")+'</strong><small>'+escapeHtml(p.description||"")+'</small>';
    if(!data.owned)html+='<p class="muted">Материалы откроются здесь после покупки и подтверждения оплаты администратором.</p>';
    else {
      const content=data.content||{};
      html += '<div class="program-meta">' + escapeHtml(content.tag || "План тренировок") + '</div>';
      html += renderProgramWeeks(content, slug);
      if(content.nutrition)html += '<section class="history-item"><strong>' + escapeHtml(content.nutrition.title || "Питание") + '</strong>' + renderStructuredValue(content.nutrition.intro || "") + renderStructuredValue(content.nutrition.items || []) + '</section>';
      if(content.meal_examples)html += '<section class="history-item"><strong>Примеры приёмов пищи</strong>' + renderStructuredValue(content.meal_examples) + '</section>';
      if(content.recovery)html += '<section class="history-item"><strong>' + escapeHtml(content.recovery.title || "Восстановление") + '</strong>' + renderStructuredValue(content.recovery.intro || "") + renderStructuredValue(content.recovery.items || []) + '</section>';
      if(Array.isArray(content.bullets) && content.bullets.length)html += '<section class="history-item"><strong>Важно помнить</strong><ul>' + content.bullets.map(x=>'<li>'+escapeHtml(x)+'</li>').join("") + '</ul></section>';
    }
    target.innerHTML=html+'</article>';
    $("backToPrograms").addEventListener("click",loadPrograms);
    target.querySelectorAll("[data-start-day]").forEach(button => button.addEventListener("click", () => {
      let exercises=[];try{exercises=JSON.parse(decodeURIComponent(button.dataset.exercises));}catch{}
      startPlannedDay(button.dataset.startDay, Number(button.dataset.week)+1, button.dataset.day, exercises);
    }));
  }catch(e){target.textContent=e.message;}
}
async function loadNotificationSettings(){
  try{const data=await api("get_notifications");document.querySelectorAll("[data-notification]").forEach(input=>input.checked=data.settings?.[input.dataset.notification]!==false);}catch(e){$("notificationStatus").textContent=e.message;}
  $("saveNotifications")?.addEventListener("click",async()=>{
    const settings={};document.querySelectorAll("[data-notification]").forEach(input=>settings[input.dataset.notification]=input.checked);
    try{await api("save_notifications",{settings});$("notificationStatus").textContent="Настройки сохранены.";}catch(e){$("notificationStatus").textContent="Не удалось сохранить: "+e.message;}
  });
}
$("retry").addEventListener("click",()=>{ $("error").hidden=true;$("loading").hidden=false;bootstrap().catch(e=>showError(e.message));});
$("saveSet").addEventListener("click",saveSet);
$("exercise").addEventListener("change",loadExerciseHistory);
$("plannedExerciseNav").addEventListener("click",()=>loadPlannedExercise(plannedExerciseIndex+1));
$("finishWorkout").addEventListener("click",finishWorkout);
$("restStart").addEventListener("click",startRest);
$("restReset").addEventListener("click",()=>{stopRest();$("restDisplay").textContent="01:30";});
document.querySelectorAll("[data-tab]").forEach(button=>button.addEventListener("click",()=>openTab(button.dataset.tab)));
$("closeTab").addEventListener("click",()=>{$("tabPanel").hidden=true;});
bootstrap().catch(error=>{setConnection("Нет соединения",false);showError(error.message);});