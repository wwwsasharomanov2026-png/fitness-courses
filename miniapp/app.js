const API_URL = "https://kkxfgdjzwtfcnkzdbawt.supabase.co/functions/v1/sasha-up-miniapp-api";
const tg = window.Telegram?.WebApp;
const $ = (id) => document.getElementById(id);
let initData = "";
let profile = null;
let profileSaveOperation = null;
let notificationSaveOperation = null;
const PROFILE_INPUTS={goal:"profileGoal",experience:"profileExperience",training_place:"profilePlace",preferred_days:"profileDays",notes:"profileNotes"};
function changedFields(current,baseline){return Object.fromEntries(Object.entries(current).filter(([key,value])=>value!==baseline[key]));}
function showProfileGoal(){
  const goalLabels={fat:"Похудение",mass:"Набор массы",start:"Старт",strength:"Сила","Снижение жировой массы":"Похудение","Набор мышечной массы":"Набор массы","Сила и выносливость":"Сила","Тело с нуля":"Старт"};
  $("statGoal").textContent=goalLabels[profile?.goal]||profile?.goal||"Не задана";
}
let activeSession = null;
let savedSets = [];
let canDeleteSet = false;
let dashboardSetTotal = null;
let recentWorkoutRequest = 0;
let pendingSet = null;
let pendingSetStorageKey = "";
let pendingMeasurementStorageKey = "";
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
function createClientSetId(){
  if(window.crypto?.randomUUID)return window.crypto.randomUUID();
  const bytes=new Uint8Array(16);
  if(window.crypto?.getRandomValues)window.crypto.getRandomValues(bytes);else for(let i=0;i<bytes.length;i++)bytes[i]=Math.floor(Math.random()*256);
  bytes[6]=(bytes[6]&0x0f)|0x40;bytes[8]=(bytes[8]&0x3f)|0x80;
  const hex=[...bytes].map(x=>x.toString(16).padStart(2,"0")).join("");
  return hex.slice(0,8)+"-"+hex.slice(8,12)+"-"+hex.slice(12,16)+"-"+hex.slice(16,20)+"-"+hex.slice(20);
}
const WORKOUT_TEMPLATES = [
{id:"full-body",name:"Всё тело",tag:"FULL BODY",level:"Начальный",duration:"40–55 мин",description:"Базовая тренировка основных мышечных групп.",exercises:[["Приседания с собственным весом",3,"10–12",90],["Жим гантелей лёжа",3,"10–12",90],["Тяга верхнего блока",3,"10–12",90],["Жим гантелей сидя",2,"10–12",75],["Планка",3,"30",60]]},
{id:"upper",name:"Верх тела",tag:"UPPER BODY",level:"Начальный",duration:"40–55 мин",description:"Грудь, спина, плечи и руки.",exercises:[["Жим гантелей лёжа",3,"8–12",90],["Тяга верхнего блока",3,"8–12",90],["Жим гантелей сидя",3,"10–12",75],["Подъём гантелей на бицепс",2,"10–12",60],["Разгибание рук на блоке",2,"10–12",60]]},
{id:"lower",name:"Низ тела",tag:"LOWER BODY",level:"Начальный",duration:"35–50 мин",description:"Ноги и ягодицы с контролем техники.",exercises:[["Приседания с собственным весом",3,"10–12",90],["Жим ногами",3,"10–12",90],["Румынская тяга",3,"10",90],["Ягодичный мост",3,"12–15",60]]},
{id:"push",name:"Жимовая",tag:"PUSH",level:"Средний",duration:"40–55 мин",description:"Грудь, плечи и трицепс.",exercises:[["Жим штанги лёжа",3,"8–10",120],["Жим гантелей сидя",3,"10",90],["Отжимания от пола",2,"до комфортного предела",75],["Махи гантелями в стороны",3,"12–15",60],["Разгибание рук на блоке",3,"10–12",60]]}
].map(t=>({...t,exercises:t.exercises.map(([name,sets,reps,rest])=>({name,sets,reps,unit:"",rest,raw:name}))}));

const EXERCISE_LIBRARY = [
 {name:"Жим штанги лёжа",group:"Грудь",equipment:"Штанга, скамья",level:"Средний",target:"Большая грудная мышца, трицепс, передняя дельта",steps:["Ляг на скамью, сведи и опусти лопатки, стопы поставь на пол.","Возьми гриф чуть шире плеч и сними его над грудью.","Опускай подконтрольно к нижней части груди, сохраняя запястья над локтями.","Выжми вверх без отбива и чрезмерного прогиба в пояснице."],mistakes:"Отбивать гриф от груди, разводить локти строго в стороны, терять опору стоп."},
 {name:"Жим гантелей лёжа",group:"Грудь",equipment:"Гантели, скамья",level:"Начальный",target:"Грудные мышцы, трицепс",steps:["Удерживай гантели над грудью, лопатки собраны.","Опускай гантели по дуге до комфортной глубины.","Выжми вверх, не сталкивая гантели резко друг с другом."],mistakes:"Слишком глубокое опускание при дискомфорте в плечах, резкие движения."},
 {name:"Отжимания от пола",group:"Грудь",equipment:"Собственный вес",level:"Начальный",target:"Грудь, трицепс, мышцы корпуса",steps:["Поставь ладони немного шире плеч, тело держи прямой линией.","Опускай грудь к полу, сгибая локти под комфортным углом.","Оттолкнись от пола и сохрани напряжение корпуса."],mistakes:"Провисание таза, поднятая голова, неполная контролируемая амплитуда."},
 {name:"Тяга верхнего блока",group:"Спина",equipment:"Блочный тренажёр",level:"Начальный",target:"Широчайшие мышцы спины, бицепс",steps:["Сядь устойчиво, зафиксируй бёдра под упорами.","Начни движение лопатками и тяни рукоять к верхней части груди.","Медленно верни рукоять вверх, не бросая вес."],mistakes:"Раскачка корпусом, тяга за голову, чрезмерное отклонение назад."},
 {name:"Тяга гантели одной рукой",group:"Спина",equipment:"Гантель, опора",level:"Начальный",target:"Широчайшие мышцы, ромбовидные мышцы",steps:["Упрись свободной рукой и коленом в скамью, спину держи нейтрально.","Тяни гантель к тазу, направляя локоть вдоль корпуса.","Опускай вес плавно, не разворачивая корпус."],mistakes:"Скручивание корпуса, рывок плечом, округление спины."},
 {name:"Горизонтальная тяга блока",group:"Спина",equipment:"Блочный тренажёр",level:"Начальный",target:"Средняя часть спины, широчайшие, бицепс",steps:["Сядь устойчиво, колени слегка согнуты.","Потяни рукоять к поясу, сводя лопатки без рывка.","Вернись вперёд, сохраняя контроль над весом."],mistakes:"Сильная раскачка, округление поясницы, подъём плеч к ушам."},
 {name:"Приседания с собственным весом",group:"Ноги",equipment:"Собственный вес",level:"Начальный",target:"Квадрицепсы, ягодичные мышцы",steps:["Поставь стопы примерно на ширине плеч.","Отведи таз назад и согни колени, сохраняя опору на всю стопу.","Поднимись, направляя колени по линии носков."],mistakes:"Отрыв пяток, сведение коленей внутрь, потеря равновесия."},
 {name:"Приседания со штангой",group:"Ноги",equipment:"Штанга, стойки",level:"Продвинутый",target:"Квадрицепсы, ягодичные мышцы, мышцы корпуса",steps:["Установи гриф на устойчивую позицию и сними его со стоек.","Сделай контролируемый вдох, напряги корпус и начни присед.","Опускайся до глубины, которую контролируешь без потери нейтрального положения спины.","Встань, сохраняя колени по линии носков."],mistakes:"Потеря напряжения корпуса, завал коленей, глубина через боль или потерю контроля."},
 {name:"Жим ногами",group:"Ноги",equipment:"Тренажёр жим ногами",level:"Начальный",target:"Квадрицепсы, ягодичные мышцы",steps:["Поставь стопы на платформу примерно на ширине плеч.","Опускай платформу до комфортной глубины, не отрывая таз от спинки.","Выжми платформу, не блокируя колени резко."],mistakes:"Отрыв таза, слишком глубокое опускание, резкое выпрямление коленей."},
 {name:"Румынская тяга",group:"Ноги",equipment:"Штанга или гантели",level:"Средний",target:"Задняя поверхность бедра, ягодичные мышцы",steps:["Встань устойчиво, слегка согни колени.","Отводи таз назад, ведя вес близко к ногам.","Опускайся до натяжения задней поверхности бедра при нейтральной спине.","Вернись в стойку за счёт движения тазом вперёд."],mistakes:"Превращать движение в присед, округлять спину, уводить вес далеко от ног."},
 {name:"Ягодичный мост",group:"Ноги",equipment:"Собственный вес или штанга",level:"Начальный",target:"Большие ягодичные мышцы",steps:["Ляг на спину, согни колени, стопы поставь на пол.","Подними таз, напрягая ягодицы и сохраняя рёбра собранными.","Опустись плавно, не теряя контроля."],mistakes:"Чрезмерный прогиб в пояснице, толчок шеей, слишком широкая постановка стоп."},
 {name:"Жим гантелей сидя",group:"Плечи",equipment:"Гантели, скамья",level:"Средний",target:"Дельтовидные мышцы, трицепс",steps:["Сядь устойчиво, гантели расположи у уровня плеч.","Выжми гантели вверх по естественной траектории.","Опусти до комфортного уровня, не проваливаясь в плечах."],mistakes:"Сильный прогиб поясницы, удар гантелей сверху, боль в плечевом суставе."},
 {name:"Махи гантелями в стороны",group:"Плечи",equipment:"Гантели",level:"Начальный",target:"Средняя часть дельтовидных мышц",steps:["Слегка согни локти и наклони корпус совсем немного.","Подними руки в стороны примерно до уровня плеч.","Опускай гантели медленно, сохраняя контроль."],mistakes:"Раскачка, рывок корпусом, подъём плеч к ушам."},
 {name:"Подъём гантелей на бицепс",group:"Руки",equipment:"Гантели",level:"Начальный",target:"Бицепс плеча, мышцы предплечья",steps:["Встань устойчиво, локти держи рядом с корпусом.","Согни руки, не раскачивая туловище.","Опусти гантели медленно до комфортного разгибания."],mistakes:"Раскачка, уход локтей вперёд, бросание веса вниз."},
 {name:"Разгибание рук на блоке",group:"Руки",equipment:"Верхний блок, рукоять",level:"Начальный",target:"Трицепс",steps:["Встань устойчиво, локти прижми к корпусу.","Разогни руки вниз, не двигая плечами.","Верни рукоять вверх под контролем."],mistakes:"Разведение локтей, наклон всем корпусом, слишком большой вес."},
 {name:"Планка",group:"Кор",equipment:"Собственный вес",level:"Начальный",target:"Мышцы корпуса",steps:["Поставь локти под плечами и вытяни тело в одну линию.","Напряги пресс и ягодицы, спокойно дыши.","Заверши подход до потери положения корпуса."],mistakes:"Провисание поясницы, задержка дыхания, слишком долгое удержание с плохой техникой."},
 {name:"Скручивания",group:"Кор",equipment:"Коврик",level:"Начальный",target:"Прямая мышца живота",steps:["Ляг на спину, согни колени, поясницу держи комфортно.","Подними верх спины за счёт сокращения мышц живота.","Медленно вернись вниз, не тяни голову руками."],mistakes:"Рывок шеей, попытка сесть полностью, инерция."},
 {name:"Ходьба на беговой дорожке",group:"Кардио",equipment:"Беговая дорожка",level:"Начальный",target:"Сердечно-сосудистая выносливость",steps:["Начни с комфортной скорости и небольшой разминки.","Поддерживай темп, при котором можешь говорить короткими фразами.","Снизь скорость в конце для заминки."],mistakes:"Сразу начинать с высокой скорости, постоянно держаться за поручни, игнорировать головокружение."},
 {name:"Велотренажёр",group:"Кардио",equipment:"Велотренажёр",level:"Начальный",target:"Сердечно-сосудистая выносливость, мышцы ног",steps:["Настрой высоту сиденья так, чтобы колено оставалось слегка согнутым в нижней точке.","Начни с лёгкого сопротивления и постепенно выйди на рабочий темп.","Заверши занятие спокойным вращением педалей."],mistakes:"Слишком низкое сиденье, чрезмерное сопротивление с первых минут, резкая остановка после интенсивной работы."}
];


function showError(message) {
  $("loading").hidden = true; $("app").hidden = true; $("error").hidden = false;
  $("errorText").textContent = message;
  if(!tg?.initData)$("error").after($("assistantCard"));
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
function hapticFeedback(kind="light"){
  try{
    const feedback=tg?.HapticFeedback;
    if(kind==="success"||kind==="error") feedback?.notificationOccurred?.(kind);
    else feedback?.impactOccurred?.(kind);
  }catch(error){console.debug("Haptic feedback unavailable:",error);}
}
function formatTime(seconds) { return String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0"); }
function applyDashboardStats(stats = {}) {
  stats = stats && typeof stats === "object" ? stats : {};
  const integerOrNull = value => value != null && value !== "" && Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : null;
  const sessions = integerOrNull(stats.sessions);
  dashboardSetTotal = integerOrNull(stats.sets);
  const weekSessions = integerOrNull(stats.week_sessions);
  const volume = stats.week_volume_kg != null && stats.week_volume_kg !== "" && Number.isFinite(Number(stats.week_volume_kg)) && Number(stats.week_volume_kg) >= 0 ? Number(stats.week_volume_kg) : null;
  $("statSessions").textContent = sessions ?? "—";
  $("statSets").textContent = dashboardSetTotal ?? "—";
  $("weekSessions").textContent = weekSessions ?? "—";
  $("weekVolume").textContent = volume === null ? "—" : volume.toLocaleString("ru-RU") + " кг";
  // Unknown totals must not imply a first workout has never been completed.
  $("starterGuide").hidden = sessions === null || sessions > 0;
}
function applyConfirmedSetList(next) {
  const previousCount = savedSets.length;
  savedSets = Array.isArray(next) ? next : savedSets;
  if (dashboardSetTotal !== null) {
    dashboardSetTotal = Math.max(0, dashboardSetTotal + savedSets.length - previousCount);
    $("statSets").textContent = dashboardSetTotal;
  }
}
function renderSets() {
  // The home card is the server's all-time set total. This count is session-local.
  $("setCount").textContent = savedSets.length + " подходов";
  $("setList").innerHTML = savedSets.length ? savedSets.map(set=>'<div class="set-row"><span><strong>'+escapeHtml(set.exercise)+'</strong><br><small>Подход '+set.set_number+'</small></span><b>'+(set.weight_kg===null?"Без веса":set.weight_kg+" кг")+' × '+set.reps+'</b>'+(canDeleteSet?'<button class="secondary set-delete" type="button" data-delete-set="'+escapeHtml(set.id)+'" aria-label="Удалить подход">Удалить</button>':'')+'</div>').join("") : '<p class="muted">Пока нет подходов.</p>';
  $("setList").querySelectorAll("[data-delete-set]").forEach(button=>button.addEventListener("click",()=>deleteSet(button.dataset.deleteSet,button)));
}
function escapeHtml(value) { return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function renderSession() {
  const active = !!activeSession;
  $("activeWorkout").hidden = !active;
  $("sessionBadge").textContent = active ? "В процессе" : "Не начата";
  $("sessionBadge").classList.toggle("active",active);
  $("sessionTitle").textContent = active ? (activeSession.program_name || "Тренировка") : "Готов начать?";
  if(!active)$("sessionDescription").textContent = "Выбери программу или начни свободно.";
  $("sessionActions").innerHTML = active
    ? '<button class="secondary full" id="resumeWorkout">Продолжить тренировку ↓</button>'
    : '<label class="program-picker">План тренировки<select id="workoutProgram"><option value="">Свободная тренировка</option></select></label><button id="startWorkout" class="primary full">Начать тренировку <span>→</span></button>';
  $("startWorkout")?.addEventListener("click",()=>startWorkout());
  populateProgramPicker();
  $("resumeWorkout")?.addEventListener("click",()=>$("activeWorkout").scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"}));
  if(active){startElapsedTicker();renderSets();}else stopElapsedTicker();
}
const LONG_SESSION_SECONDS=6*60*60;
function updateElapsed(){
  if(!activeSession)return;
  const seconds=Math.floor((Date.now()-sessionStartedAt)/1000);
  const valid=Number.isFinite(seconds)&&seconds>=0;
  const hours=Math.floor(seconds/3600);
  const time=valid ? (hours ? hours+":" : "")+formatTime(seconds%3600) : "—";
  const hint=!valid ? "Время начала неизвестно. Можно продолжить или завершить тренировку."
    : seconds>LONG_SESSION_SECONDS ? "Тренировка началась давно. Продолжи или заверши её. Сохранённые подходы останутся в дневнике."
    : "Тренировка уже идёт. Каждый сохранённый подход останется в дневнике.";
  const caption=valid ? "Время с начала тренировки, включая паузы." : "Время начала неизвестно.";
  for(const [id,text] of [["elapsed",time],["elapsedHint",caption],["sessionDescription",hint]]){
    if($(id).textContent!==text)$(id).textContent=text;
  }
}
function startElapsedTicker(){stopElapsedTicker();sessionStartedAt=Date.parse(activeSession.started_at);updateElapsed();elapsedInterval=setInterval(updateElapsed,1000);}
function stopElapsedTicker(){if(elapsedInterval)clearInterval(elapsedInterval);elapsedInterval=null;}
async function bootstrap() {
  if(!tg) throw new Error("Это приложение нужно открыть внутри Telegram.");
  tg.ready(); tg.expand();
  tg.setHeaderColor?.("#081321"); tg.setBackgroundColor?.("#081321");
  initData = tg.initData || "";
  if(!initData) throw new Error("Telegram не передал данные авторизации. Закрой приложение и открой его заново через бота.");
  if($("error").nextElementSibling===$("assistantCard"))$("statGoal").closest(".stats-grid").after($("assistantCard"));
  const [data,programData] = await Promise.all([
    api("bootstrap",{library_client_version:2,set_client_version:2}),
    api("programs").catch(error=>{
      console.warn("Program catalog unavailable; opening the workout diary anyway:",error);
      return {programs:[]};
    })
  ]);
  availablePrograms = programData.programs || [];
  profile = data.profile || {};
  measurements = Array.isArray(data.measurements) ? data.measurements : [];
  canDeleteSet = data.capabilities?.delete_set===true;
  const previousSessionId=activeSession?.id;
  activeSession = data.active_session || null;
  if(previousSessionId!==activeSession?.id){
    plannedExercises=[];plannedExerciseIndex=0;plannedDayTitle="";$("plannedExerciseNav").hidden=true;
    stopRest();$("restDisplay").textContent="01:30";
  }
  const user = data.telegram_user || {};
  await scopeLocalLibraryToAccount(user.id);
  const librarySynced=await initializeUserLibrary(data.user_library||{},data.library_available===true&&data.library_client_version===2,data.library_revision||0);
  savedSets = data.active_sets || [];
  const nextSetKey = "sasha_up_pending_set_v1:" + String(user.id || "");
  if(pendingSetStorageKey && pendingSetStorageKey!==nextSetKey){
    // Leave the previous account's unconfirmed set in its own storage slot.
    pendingSet=null;
    exerciseHistoryRequest++;
    $("exerciseHistoryHint").textContent="";
    fillPendingSetFields({exercise:"",set_number:1,reps:10,weight_kg:null});
    $("saveHint").textContent="";
    $("saveSet").disabled=false;
    $("saveSet").textContent="Сохранить подход";
  }
  pendingSetStorageKey = nextSetKey;
  const previousMeasurementKey = pendingMeasurementStorageKey;
  pendingMeasurementStorageKey = "sasha_up_pending_measurement_v1:" + String(user.id || "");
  if(previousMeasurementKey !== pendingMeasurementStorageKey && $("measureWeight")){
    if($("tabPanel").hidden)$("tabContent").replaceChildren();
    else openTab("profile");
  }
  $("firstName").textContent = user.first_name || "спортсмен";
  $("avatar").textContent = (user.first_name || "S").slice(0,1).toUpperCase();
  applyDashboardStats(data.stats);
  showProfileGoal();

  loadRecentWorkoutPreview();
  renderWeightProgress();
  if(!cloudLibraryConflict){
    setConnection(librarySynced?"Подключено · планы и избранное в облаке":"Подключено · планы и избранное на устройстве");
  }
  $("loading").hidden = true; $("error").hidden = true; $("app").hidden = false;
  renderSession();
  if(activeSession?.program_slug && activeSession?.program_week && activeSession?.program_day) await restorePlannedWorkout();
  restorePendingSetForSession();
}
function populateProgramPicker(){
  const select=$("workoutProgram");if(!select)return;
  const selected=select.value;
  select.innerHTML='<option value="">Свободная тренировка</option>'+availablePrograms.map(p=>'<option value="'+escapeHtml(p.slug)+'" '+(!p.owned?'disabled':'')+'>'+escapeHtml(p.title)+(p.owned?'':' · не куплена')+'</option>').join("");
  if([...select.options].some(option=>option.value===selected))select.value=selected;
}
async function startWorkout(programSlugOverride = null, programWeek = null, programDay = null, templateExercises = null, templateTitle = "") {
  if (!programWeek || !programDay) { plannedExercises = Array.isArray(templateExercises) ? templateExercises : []; plannedExerciseIndex = 0; plannedDayTitle = templateTitle || ""; }
  const button = $("startWorkout");
  if (button) button.disabled = true;
  try {
    const programSlug = programSlugOverride ?? ($("workoutProgram")?.value || "");
    const data = await api("start_workout", { program_slug: programSlug, program_week: programWeek, program_day: programDay });
    activeSession = data.session; savedSets = []; hapticFeedback("light");
    resetRest();
    renderSession();
    if (plannedExercises.length) loadPlannedExercise(0);
    $("activeWorkout").scrollIntoView({behavior:window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches?"auto":"smooth"});
  } catch (error) {
    // Another client may have started the shared session after this Mini App
    // loaded. Recover the canonical server session instead of leaving this
    // screen in a stale "not started" state.
    let recovered = false;
    try {
      const latest = await api("bootstrap",{library_client_version:2,set_client_version:2});
      if (latest.active_session) {
        activeSession = latest.active_session;
        savedSets = latest.active_sets || [];
        plannedExercises=[];plannedExerciseIndex=0;plannedDayTitle="";$("plannedExerciseNav").hidden=true;
        stopRest();$("restDisplay").textContent="01:30";
        applyDashboardStats(latest.stats);
        renderSession();
        if (activeSession.program_slug && activeSession.program_week && activeSession.program_day) await restorePlannedWorkout();
        restorePendingSetForSession();
        $("sessionDescription").textContent = "Нашёл активную тренировку, начатую в другом окне или на сайте. Продолжаем её.";
        recovered = true;
      }
    } catch (refreshError) {
      console.warn("Could not recover active workout after start conflict:", refreshError);
    }
    if (!recovered) alert(error.message);
  }
  finally { if ($("startWorkout")) $("startWorkout").disabled = false; }
}

// Only untouched values copied from history belong to the old exercise.
const historyFieldSources=new Map();
for(const field of ["weight","reps"]){
  $(field).addEventListener("input",()=>historyFieldSources.delete(field));
}
async function loadExerciseHistory(){
  const name=$("exercise").value.trim(),hint=$("exerciseHistoryHint"),requestId=++exerciseHistoryRequest;
  for(const [field,source] of historyFieldSources){
    if(source===name.toLowerCase())continue;
    $(field).value=$(field).defaultValue;
    historyFieldSources.delete(field);
  }
  if(!name||!activeSession){hint.textContent="";return;}
  hint.textContent="Ищем предыдущий результат…";
  try{
    const data=await api("exercise_history",{exercise:name});
    if(requestId!==exerciseHistoryRequest||$("exercise").value.trim()!==name)return;
    const rows=data.history||[];
    if(!rows.length){hint.textContent="Для этого упражнения пока нет прошлых записей.";return;}
    const latest=rows[0],weight=latest.weight_kg===null||latest.weight_kg===undefined?null:Number(latest.weight_kg);
    const date=latest.workout_date?new Date(latest.workout_date+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:"short"}):"ранее";
    const weighted=rows.filter(row=>row.weight_kg!==null&&row.weight_kg!==undefined&&Number.isFinite(Number(row.weight_kg)));
    const bestWeight=weighted.reduce((best,row)=>!best||Number(row.weight_kg)>Number(best.weight_kg)?row:best,null);
    const bestReps=rows.reduce((best,row)=>!best||Number(row.reps||0)>Number(best.reps||0)?row:best,null);
    const bestVolume=rows.reduce((best,row)=>{const volume=Number(row.weight_kg||0)*Number(row.reps||0);return !best||volume>best.volume?{row,volume}:best;},null);
    hint.innerHTML='<div class="exercise-history-latest">Последний раз ('+escapeHtml(date)+'): <b>'+(weight===null?"без веса":weight+" кг")+' × '+Number(latest.reps||0)+'</b> · подход '+Number(latest.set_number||1)+' <button type="button" class="history-use-button" id="usePreviousSet">Подставить</button></div><div class="exercise-record-grid"><div><small>Лучший вес</small><b>'+(bestWeight?Number(bestWeight.weight_kg).toLocaleString("ru-RU")+" кг":"—")+'</b></div><div><small>Больше повторений</small><b>'+(bestReps?Number(bestReps.reps||0):"—")+'</b></div><div><small>Лучший объём за подход</small><b>'+(bestVolume&&bestVolume.volume>0?Math.round(bestVolume.volume).toLocaleString("ru-RU")+" кг":"—")+'</b></div></div>';
    $("usePreviousSet")?.addEventListener("click",()=>{
      if(requestId!==exerciseHistoryRequest || $("exercise").value.trim()!==name)return;
      historyFieldSources.set("weight",name.toLowerCase());
      historyFieldSources.set("reps",name.toLowerCase());
      $("weight").value=weight===null?"":weight;
      $("reps").value=Number(latest.reps||10);
      hint.textContent="Вес и повторения подставлены. Номер подхода сохранён. При необходимости измени значения перед сохранением.";
    });
  }catch(error){if(requestId===exerciseHistoryRequest)hint.textContent="Не удалось загрузить прошлый результат."; }
}

function persistPendingSet(){
  if(!pendingSetStorageKey)return;
  try{
    if(pendingSet)localStorage.setItem(pendingSetStorageKey,JSON.stringify(pendingSet));
    else localStorage.removeItem(pendingSetStorageKey);
  }catch(error){console.warn("Could not persist pending workout set:",error);}
}
function fillPendingSetFields(payload){
  historyFieldSources.clear();
  $("exercise").value=payload.exercise;
  $("setNumber").value=payload.set_number;
  $("reps").value=payload.reps;
  $("weight").value=payload.weight_kg===null?"":payload.weight_kg;
}
function restorePendingSetForSession(){
  if(!pendingSetStorageKey)return;
  try{
    const raw=localStorage.getItem(pendingSetStorageKey);
    if(!raw)return;
    const candidate=JSON.parse(raw),payload=candidate?.payload;
    const validId=value=>typeof value==="string"&&/^[0-9a-f-]{36}$/i.test(value);
    if(!validId(candidate?.client_set_id)||!payload||payload.session_id!==activeSession?.id||!validId(payload.session_id)||typeof payload.exercise!=="string"||!payload.exercise.trim()||!Number.isInteger(payload.set_number)||!Number.isInteger(payload.reps)){
      localStorage.removeItem(pendingSetStorageKey);
      return;
    }
    pendingSet={client_set_id:candidate.client_set_id,payload};
    fillPendingSetFields(payload);
    $("saveHint").textContent="Есть подход, который не получил подтверждение. Повтори сохранение — система использует прежний ID и не создаст дубль.";
    $("saveSet").textContent="Повторить сохранение";
  }catch(error){
    console.warn("Could not restore pending workout set:",error);
    try{localStorage.removeItem(pendingSetStorageKey);}catch{}
  }
}
// A fast response advances the set number before the second tap of a double tap.
let lastConfirmedSetSession=null, nextSetAllowedAt=0;
let workoutMutation=null;
function currentWorkoutMutation(){
  return !!workoutMutation&&workoutMutation.accountKey===pendingSetStorageKey&&workoutMutation.sessionId===activeSession?.id;
}
function beginWorkoutMutation(){
  if(!activeSession||currentWorkoutMutation())return null;
  const operation={accountKey:pendingSetStorageKey,sessionId:activeSession.id};
  workoutMutation=operation;return operation;
}
function isWorkoutMutationCurrent(operation){
  return workoutMutation===operation&&operation.accountKey===pendingSetStorageKey&&operation.sessionId===activeSession?.id;
}
function endWorkoutMutation(operation){
  if(workoutMutation===operation)workoutMutation=null;
}
async function saveSet() {
  if(!activeSession || currentWorkoutMutation() || (activeSession===lastConfirmedSetSession && Date.now()<nextSetAllowedAt))return;
  const exercise=$("exercise").value.trim(), setNumber=Number($("setNumber").value), reps=Number($("reps").value), weight=$("weight").value===""?null:Number($("weight").value);
  const valid=!!exercise&&Number.isInteger(setNumber)&&setNumber>=1&&setNumber<=30&&Number.isInteger(reps)&&reps>=1&&reps<=100&&(weight===null||(Number.isFinite(weight)&&weight>=0&&weight<=2000));
  const button=$("saveSet");
  const current={session_id:activeSession.id,exercise,set_number:setNumber,reps,weight_kg:weight};
  if(pendingSet && (!valid||JSON.stringify(pendingSet.payload)!==JSON.stringify(current))){
    fillPendingSetFields(pendingSet.payload);
    button.textContent="Повторить сохранение";
    $("saveHint").textContent="Вернул данные неподтверждённого подхода. Проверь их и снова нажми «Повторить сохранение». Дубликат не появится.";
    return;
  }
  if(!valid){$("saveHint").textContent="Проверь упражнение, номер подхода, повторения и вес.";return;}
  if(!pendingSet){pendingSet={client_set_id:createClientSetId(),payload:current};persistPendingSet();}
  const operation=beginWorkoutMutation();if(!operation)return;
  button.disabled=true;button.textContent="Сохраняем…";
  try{
    const data=await api("save_set",{...pendingSet.payload,client_set_id:pendingSet.client_set_id});
    if(!isWorkoutMutationCurrent(operation))return;
    if(data.deleted===true||data.set?.deleted===true){
      pendingSet=null;persistPendingSet();
      applyConfirmedSetList(Array.isArray(data.sets)?data.sets:savedSets);
      renderSets();$("saveHint").textContent="Этот подход уже был удалён. Дневник обновлён; повторная запись не создана.";
      return;
    }
    if(data.set?.status)throw new Error("Подход не был сохранён. Обнови тренировку и проверь данные.");
    lastConfirmedSetSession=activeSession;
    nextSetAllowedAt=Date.now()+400;
    pendingSet=null;persistPendingSet();
    applyConfirmedSetList(data.sets || (data.set ? [...savedSets,data.set] : savedSets)); hapticFeedback("success");
    renderSets(); $("saveHint").textContent="Подход сохранён. Можно переходить к следующему.";
    $("setNumber").value=Math.min(30,setNumber+1);
    if(!window.matchMedia?.("(pointer:coarse)")?.matches)$("reps").focus();
    const plannedItem=plannedExercises[plannedExerciseIndex];
    const restSeconds=restSecondsForExercise(exercise);
    if(plannedItem?.name===exercise && savedSets.filter(x=>x.exercise===plannedItem.name).length>=plannedItem.sets && plannedExerciseIndex<plannedExercises.length-1) loadPlannedExercise(plannedExerciseIndex+1);
    startRest(restSeconds);
  }catch(error){
    if(!isWorkoutMutationCurrent(operation))return;
    $("saveHint").textContent="Не получилось получить подтверждение. Нажми «Повторить сохранение» с теми же данными — система проверит прежний запрос и не добавит дубль. "+error.message;
  }finally{
    const current=isWorkoutMutationCurrent(operation);endWorkoutMutation(operation);
    if(current){
      button.disabled=false;
      button.textContent=pendingSet?"Повторить сохранение":"Сохранить подход";
    }
  }
}
async function deleteSet(setId,button){
  if(!canDeleteSet||!activeSession||!setId||currentWorkoutMutation())return;
  if(pendingSet){$("saveHint").textContent="Сначала подтверди сохранение последнего подхода.";return;}
  const operation=beginWorkoutMutation();if(!operation)return;
  try{
    const confirmDelete=await (tg.showConfirm?new Promise(resolve=>tg.showConfirm("Удалить этот подход из тренировки? Он исчезнет и из дневника на сайте.",resolve)):Promise.resolve(confirm("Удалить этот подход из тренировки? Он исчезнет и из дневника на сайте.")));
    if(!confirmDelete||!canDeleteSet||pendingSet||!isWorkoutMutationCurrent(operation))return;
    button.disabled=true;button.textContent="Удаляем…";
    const result=await api("delete_set",{session_id:operation.sessionId,set_id:setId});
    if(!isWorkoutMutationCurrent(operation))return;
    applyConfirmedSetList(Array.isArray(result.sets)?result.sets:savedSets.filter(set=>set.id!==setId));
    hapticFeedback("success");renderSets();$("saveHint").textContent="Подход удалён. Дневник обновлён.";
  }catch(error){
    if(isWorkoutMutationCurrent(operation))$("saveHint").textContent="Не удалось удалить подход: "+error.message;
  }finally{
    const current=isWorkoutMutationCurrent(operation);endWorkoutMutation(operation);
    if(current&&button.isConnected){button.disabled=false;button.textContent="Удалить";}
  }
}
async function finishWorkout() {
  if(!activeSession||currentWorkoutMutation())return;
  if(pendingSet){$("saveHint").textContent="Сначала повтори сохранение последнего подхода и дождись подтверждения. После этого можно завершить тренировку.";return;}
  const operation=beginWorkoutMutation();if(!operation)return;
  const button=$("finishWorkout");
  try{
    const confirmed=await (tg.showConfirm?new Promise(resolve=>tg.showConfirm("Завершить тренировку? Все сохранённые подходы останутся в дневнике.",resolve)):Promise.resolve(confirm("Завершить тренировку? Все сохранённые подходы останутся в дневнике.")));
    if(!confirmed||pendingSet||!isWorkoutMutationCurrent(operation))return;
    button.disabled=true;button.textContent="Завершаем…";
    await api("finish_workout",{session_id:operation.sessionId});
    if(!isWorkoutMutationCurrent(operation))return;
    hapticFeedback("success");activeSession=null;savedSets=[];plannedExercises=[];plannedExerciseIndex=0;plannedDayTitle="";$("plannedExerciseNav").hidden=true;resetRest();renderSession();
    $("sessionDescription").textContent="Занятие завершено. Отличная работа — прогресс сохранён.";
    $("activeWorkout").hidden=true;
    const [statsResult] = await Promise.allSettled([
      (async () => { const data = await api("bootstrap"); if(operation.accountKey===pendingSetStorageKey&&!activeSession)applyDashboardStats(data.stats); })(),
      loadRecentWorkoutPreview(),
    ]);
    if (statsResult.status === "rejected" && operation.accountKey===pendingSetStorageKey && !activeSession) {
      console.warn("Workout finished; statistics refresh deferred:", statsResult.reason);
      $("sessionDescription").textContent="Занятие завершено и сохранено. Статистика обновится при следующем запуске.";
    }
  }catch(error){if(isWorkoutMutationCurrent(operation))alert("Не удалось завершить тренировку: "+error.message);}
  finally{
    const current=isWorkoutMutationCurrent(operation)||(workoutMutation===operation&&operation.accountKey===pendingSetStorageKey&&!activeSession);
    endWorkoutMutation(operation);
    if(current){button.disabled=false;button.textContent="Завершить тренировку";}
  }
}
function normalizeRestSeconds(seconds){
  if(seconds===null||seconds===undefined||seconds==="")return 90;
  const duration=Number(seconds);
  return Number.isFinite(duration)&&duration>=0?Math.round(duration):90;
}
function restSecondsForExercise(exercise=$("exercise").value.trim()){
  const item=plannedExercises[plannedExerciseIndex];
  return normalizeRestSeconds(item?.name===exercise?item.rest:90);
}
function startRest(seconds=restSecondsForExercise()){
  stopRest();
  const duration=normalizeRestSeconds(seconds);
  $("restDisplay").textContent=formatTime(duration);
  if(duration===0)return;
  restDeadline=Date.now()+duration*1000;
  tickRest();if(restDeadline)restInterval=setInterval(tickRest,250);
}
function resetRest(){stopRest();$("restDisplay").textContent=formatTime(restSecondsForExercise());}
function tickRest(){const remaining=Math.max(0,Math.ceil((restDeadline-Date.now())/1000));$("restDisplay").textContent=formatTime(remaining);if(remaining===0)stopRest();}
function stopRest(){if(restInterval)clearInterval(restInterval);restInterval=null;restDeadline=0;}
let tabReturn = null;
function openTab(tab, trigger, targetId){
  tabReturn = trigger ? {trigger, top:window.scrollY} : null;
  const panel=$("tabPanel"),title=$("tabTitle"),content=$("tabContent");panel.hidden=false;
  document.querySelectorAll(".bottom-nav-item").forEach(item=>{item.classList.remove("is-active");item.removeAttribute("aria-current");});
  const matchingNav=document.querySelector('[data-bottom-tab="'+tab+'"]');
  if(matchingNav){matchingNav.classList.add("is-active");matchingNav.setAttribute("aria-current","page");}
  const views={
    builder:["Конструктор тренировок",'<p class="muted">Собери свой план из упражнений SASHA UP. Планы сохраняются в аккаунте, если облако подключено. Иначе на этом устройстве.</p><div class="builder-create"><input id="builderName" maxlength="60" placeholder="Название тренировки, например: Спина + бицепс"><div class="builder-add-row"><select id="builderExercise"><option value="">Выбери упражнение</option></select><button class="secondary" id="builderAdd">Добавить</button></div><div id="builderExerciseRows" class="builder-exercise-list"></div><button class="primary full" id="builderSave">Сохранить мой план</button><p id="builderStatus" class="muted"></p></div><div class="section-heading builder-heading"><h3>Сохранённые планы</h3></div><div id="savedWorkoutPlans" class="saved-workout-plans"></div>'],
    templates:["Шаблоны тренировок",'<p class="muted">Готовые варианты занятий. Это основа, которую можно адаптировать под свой уровень и самочувствие.</p><div id="workoutTemplateRows" class="workout-template-list"></div>'],
    library:["Библиотека упражнений",'<p class="muted">Подсказки по технике, мышцам и оборудованию. Выбирай упражнение под свой уровень.</p><div class="library-tools"><input id="exerciseSearch" type="search" placeholder="Найти упражнение или мышцу…"><div id="libraryCategories" class="library-categories"></div></div><div id="exerciseLibraryRows" class="exercise-library-list"></div>'],
    history:["Дневник",'<p class="muted">Все завершённые занятия и нагрузка — из общего дневника SASHA UP.</p><div class="history-filters"><button class="filter-chip active" data-history-filter="all">Всё время</button><button class="filter-chip" data-history-filter="30">30 дней</button></div><div id="historySummary" class="history-summary"></div><div id="historyRows" class="tab-content-list"></div>'],
    programs:["Программы",'<p class="muted">Доступные и купленные программы SASHA UP.</p><div id="programRows" class="tab-content-list"></div>'],
    profile:["Профиль",'<p class="muted">Заполни основные данные — они помогут точнее подбирать нагрузку и отслеживать изменения.</p><div class="profile-form"><label>Моя цель<select id="profileGoal"><option value="">Выбери цель</option><option>Похудение</option><option>Набор мышечной массы</option><option>Сила и выносливость</option><option>Поддержание формы</option><option>Общее здоровье</option></select></label><label>Опыт тренировок<select id="profileExperience"><option value="">Выбери опыт</option><option>Новичок</option><option>До 1 года</option><option>1–3 года</option><option>3+ лет</option></select></label><label>Где тренируюсь<select id="profilePlace"><option value="">Выбери место</option><option>Тренажёрный зал</option><option>Дома</option><option>Уличная площадка</option><option>Зал и дом</option></select></label><label>Удобные дни<input id="profileDays" maxlength="120" placeholder="Например: Пн, Ср, Пт"></label><label>Заметка о себе<textarea id="profileNotes" rows="3" maxlength="1000" placeholder="Ограничения, предпочтения, что важно учесть…"></textarea></label><button class="primary full" id="saveProfile">Сохранить профиль</button><p class="muted" id="profileStatus" role="status"></p></div><div class="profile-measurements"><div class="section-heading"><div><p class="eyebrow">ДИНАМИКА</p><h3 id="measurementTitle" tabindex="-1">Параметры тела</h3></div></div><p class="muted">Записывай вес и при желании рост. Измерения видны только в твоём профиле.</p><div class="measurement-inputs"><label>Вес, кг<input id="measureWeight" type="number" min="25" max="350" step="0.1" placeholder="Например, 78.5"></label><label>Рост, см<input id="measureHeight" type="number" min="100" max="250" step="0.5" placeholder="Необязательно"></label></div><button class="secondary full" id="saveMeasurement">Добавить измерение</button><p id="measurementStatus" class="muted"></p><div id="measurementHistory" class="measurement-history"></div></div>'],
    notifications:["Уведомления",'<p class="muted">Выбери, какие напоминания хочешь получать в Telegram.</p>'+["Тренировки","Достижения","Привычки","Сообщения"].map((x,i)=>'<label class="setting-row"><span>'+x+'<small>Настройка категории уведомлений</small></span><input type="checkbox" data-notification="'+["training","achievements","habits","messages"][i]+'" checked></label>').join("")+'<button class="primary full" id="saveNotifications">Сохранить настройки</button><p id="notificationStatus" role="status" class="muted"></p>']
  };
  title.textContent=views[tab][0];content.innerHTML=views[tab][1];
  if(tab==="builder")loadWorkoutBuilder();
  if(tab==="templates")loadWorkoutTemplates();
  if(tab==="library")loadExerciseLibrary();
  if(tab==="history")loadHistory();
  if(tab==="profile")loadProfile();
  if(tab==="programs")loadPrograms();
  if(tab==="notifications")loadNotificationSettings();
  const reduceMotion=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const target=targetId && $(targetId);
  (target || title).focus({preventScroll:true});
  const headerBottom=document.querySelector(".topbar").getBoundingClientRect().bottom;
  const top=window.scrollY+(target || panel).getBoundingClientRect().top-headerBottom-12;
  window.scrollTo({top,behavior:reduceMotion?"instant":"smooth"});
}




const LEGACY_CUSTOM_PLANS_KEY="sasha_up_custom_workout_plans_v1";
let CUSTOM_PLANS_KEY=LEGACY_CUSTOM_PLANS_KEY;
let builderDraft=[];
function readCustomPlans(){return readCustomPlansAt(CUSTOM_PLANS_KEY);}
function readCustomPlansAt(key){
 try{
  const value=JSON.parse(localStorage.getItem(key)||"[]");
  if(!Array.isArray(value))return [];
  return value.filter(p=>p&&typeof p.id==="string"&&typeof p.name==="string"&&Array.isArray(p.exercises)&&p.exercises.length>0&&p.exercises.every(x=>x&&typeof x.name==="string"&&x.name.trim()&&typeof x.reps==="string"&&Number.isFinite(Number(x.sets))&&Number(x.sets)>=1&&Number.isFinite(Number(x.rest))));
 }catch{return [];}
}
function writeCustomPlans(plans){
 try{localStorage.setItem(CUSTOM_PLANS_KEY,JSON.stringify(plans));return true;}
 catch(error){console.warn("Could not save workout plans:",error);return false;}
}
function renderBuilderDraft(){
 const target=$("builderExerciseRows");if(!target)return;
 target.innerHTML=builderDraft.length?builderDraft.map((item,index)=>'<article class="builder-exercise"><div class="builder-exercise-title"><b>'+String(index+1).padStart(2,"0")+'. '+escapeHtml(item.name)+'</b><button class="ghost builder-remove" data-remove="'+index+'" aria-label="Удалить упражнение">×</button></div><div class="builder-fields"><label>Подходы<input type="number" min="1" max="10" value="'+item.sets+'" data-field="sets" data-index="'+index+'"></label><label>Повторения<input type="text" maxlength="20" value="'+escapeHtml(item.reps)+'" data-field="reps" data-index="'+index+'"></label><label>Отдых, сек<input type="number" min="0" max="600" step="5" value="'+item.rest+'" data-field="rest" data-index="'+index+'"></label></div><div class="builder-order"><button class="ghost" data-move="-1" data-index="'+index+'" '+(index===0?"disabled":"")+'>↑ Выше</button><button class="ghost" data-move="1" data-index="'+index+'" '+(index===builderDraft.length-1?"disabled":"")+'>↓ Ниже</button></div></article>').join(""):'<div class="empty-state"><strong>Пока пусто</strong><p>Добавь упражнения из списка выше.</p></div>';
 target.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{builderDraft.splice(Number(b.dataset.remove),1);renderBuilderDraft();}));
 target.querySelectorAll("[data-move]").forEach(b=>b.addEventListener("click",()=>{const i=Number(b.dataset.index),j=i+Number(b.dataset.move);if(j<0||j>=builderDraft.length)return;[builderDraft[i],builderDraft[j]]=[builderDraft[j],builderDraft[i]];renderBuilderDraft();}));
 target.querySelectorAll("[data-field]").forEach(input=>input.addEventListener("change",()=>{const item=builderDraft[Number(input.dataset.index)],field=input.dataset.field;if(field==="sets")item.sets=Math.max(1,Math.min(10,Number(input.value)||1));if(field==="rest")item.rest=Math.max(0,Math.min(600,Number(input.value)||0));if(field==="reps")item.reps=input.value.trim()||"10";}));
}
function renderSavedWorkoutPlans(){
 const target=$("savedWorkoutPlans");if(!target)return;const plans=readCustomPlans();
 target.innerHTML=plans.length?plans.map(p=>'<article class="saved-plan-card"><div><b>'+escapeHtml(p.name)+'</b><small>'+p.exercises.length+' упражнений · '+p.exercises.reduce((n,x)=>n+Number(x.sets||0),0)+' подходов</small></div><div class="saved-plan-actions"><button class="primary" data-launch-plan="'+escapeHtml(p.id)+'">Начать</button><button class="ghost" data-edit-plan="'+escapeHtml(p.id)+'">Изменить</button><button class="ghost" data-delete-plan="'+escapeHtml(p.id)+'">Удалить</button></div></article>').join(""):'<div class="empty-state"><strong>Сохранённых планов пока нет</strong><p>Создай первый — он появится здесь.</p></div>';
 target.querySelectorAll("[data-launch-plan]").forEach(b=>b.addEventListener("click",()=>{if(activeSession){alert("Сначала заверши текущую тренировку.");return;}const p=readCustomPlans().find(x=>x.id===b.dataset.launchPlan);if(p)startWorkout("",null,null,p.exercises,p.name);}));
 target.querySelectorAll("[data-edit-plan]").forEach(b=>b.addEventListener("click",()=>{const p=readCustomPlans().find(x=>x.id===b.dataset.editPlan);if(!p)return;$("builderName").dataset.editId=p.id;$("builderName").value=p.name;builderDraft=p.exercises.map(x=>({...x}));$("builderStatus").textContent="План загружен для редактирования. Нажми «Сохранить мой план», чтобы обновить его.";renderBuilderDraft();$("builderName").scrollIntoView({behavior:"smooth",block:"center"});}));
 target.querySelectorAll("[data-delete-plan]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Удалить этот план?"))return;const previous=readCustomPlans();const result=await commitLibraryChange(librarySnapshot(previous.filter(x=>x.id!==b.dataset.deletePlan)));if(!result.ok){alert(result.message);return;}renderSavedWorkoutPlans();}));
}
function loadWorkoutBuilder(){
 let lastCreatedId=null;
 builderDraft=[];const select=$("builderExercise");$("builderName").maxLength=60;
 select.innerHTML='<option value="">Выбери упражнение</option>'+EXERCISE_LIBRARY.map((x,i)=>'<option value="'+i+'">'+escapeHtml(x.group+" · "+x.name)+'</option>').join("");
 $("builderAdd").addEventListener("click",()=>{if(builderDraft.length>=25){$("builderStatus").textContent="В одном плане может быть не больше 25 упражнений.";return;}const i=Number(select.value);if(select.value===""||!EXERCISE_LIBRARY[i])return;const x=EXERCISE_LIBRARY[i];builderDraft.push({name:x.name,sets:3,reps:"10–12",unit:"",rest:90,raw:x.name});select.value="";renderBuilderDraft();});
 $("builderSave").addEventListener("click",async()=>{const name=$("builderName").value.trim();if(!name){$("builderStatus").textContent="Дай тренировке название.";return;}if(!builderDraft.length){$("builderStatus").textContent="Добавь хотя бы одно упражнение.";return;}
 const plans=readCustomPlans();
 const editId=$("builderName").dataset.editId;
 const existing=plans.find(p=>editId ? p.id===editId : p.id===lastCreatedId && p.name===name);
 if(editId && !existing){
   $("builderStatus").textContent="Этот план уже удалён. Открой «Мои планы» заново, чтобы создать новый.";
   return;
 }
 if(plans.some(p=>p.name===name&&p.id!==existing?.id)){
   $("builderStatus").textContent="План с таким названием уже есть. Выбери другое название или открой нужный план через «Изменить».";
   return;
 }
 if(!existing&&plans.length>=50){$("builderStatus").textContent="Можно сохранить не больше 50 планов.";return;}const id=existing?.id||("custom-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7));const next={id,name,exercises:builderDraft.map(x=>({...x})),updated_at:new Date().toISOString()};const updated=existing?plans.map(p=>p.id===id?next:p):[next,...plans];const status=$("builderStatus");status.textContent=cloudLibraryReady?"Сохраняю план в облако…":"Сохраняю план…";const result=await commitLibraryChange(librarySnapshot(updated));if(!result.ok){status.textContent=result.message;return;}if(!existing)lastCreatedId=id;renderSavedWorkoutPlans();status.textContent=result.synced?"План сохранён и синхронизирован с аккаунтом.":"План сохранён на устройстве. Облачная синхронизация включится после подключения хранилища.";});
 renderBuilderDraft();renderSavedWorkoutPlans();
}

function loadWorkoutTemplates(){
 const target=$("workoutTemplateRows");
 target.innerHTML=WORKOUT_TEMPLATES.map(t=>'<article class="workout-template-card"><div class="template-card-top"><span>'+escapeHtml(t.tag)+'</span><small>'+escapeHtml(t.level)+' · '+escapeHtml(t.duration)+'</small></div><h3>'+escapeHtml(t.name)+'</h3><p>'+escapeHtml(t.description)+'</p><div class="template-exercise-list">'+t.exercises.map((x,i)=>'<div><span>'+String(i+1).padStart(2,"0")+' · '+escapeHtml(x.name)+'</span><b>'+x.sets+' × '+escapeHtml(x.reps)+'</b></div>').join("")+'</div><button class="primary full" data-start-template="'+escapeHtml(t.id)+'">Начать эту тренировку →</button></article>').join("");
 target.querySelectorAll("[data-start-template]").forEach(button=>button.addEventListener("click",()=>{
  if(activeSession){alert("Сначала заверши текущую тренировку. Уже сохранённые подходы останутся в дневнике.");return;}
  const t=WORKOUT_TEMPLATES.find(x=>x.id===button.dataset.startTemplate);if(t)startWorkout("",null,null,t.exercises,t.name);
 }));
}

const LEGACY_FAVORITE_EXERCISES_KEY="sasha_up_favorite_exercises_v1";
let FAVORITE_EXERCISES_KEY=LEGACY_FAVORITE_EXERCISES_KEY;
let CLOUD_LIBRARY_SYNCED_KEY="sasha_up_user_library_cloud_synced_v1";
let cloudLibraryReady=false;
let cloudLibraryRevision=0;
let cloudLibraryConflict=false;
let cloudLibraryBusy=null;
let cloudLibraryEpoch=0;
let cloudLibraryRecoverLocal=false;
let CLOUD_LIBRARY_BASELINE_KEY="sasha_up_user_library_cloud_base_v2";
function readFavoriteExercises(){return readFavoriteExercisesAt(FAVORITE_EXERCISES_KEY);}
function readFavoriteExercisesAt(key){
  try{
    const saved=JSON.parse(localStorage.getItem(key)||"[]");
    if(!Array.isArray(saved))return [];
    const validNames=new Set(EXERCISE_LIBRARY.map(item=>item.name));
    return [...new Set(saved.filter(name=>typeof name==="string"&&validNames.has(name)))];
  }catch(error){console.warn("Could not read favorite exercises:",error);return [];}
}
function writeFavoriteExercises(names){
  try{localStorage.setItem(FAVORITE_EXERCISES_KEY,JSON.stringify(names));return true;}
  catch(error){console.warn("Could not save favorite exercises:",error);return false;}
}

async function scopeLocalLibraryToAccount(telegramUserId){
  if(!/^\d+$/.test(String(telegramUserId||"")))throw new Error("Не удалось определить Telegram-аккаунт для сохранения данных.");
  cloudLibraryEpoch++;cloudLibraryBusy=null;
  const accountId=String(telegramUserId);
  const plansKey=LEGACY_CUSTOM_PLANS_KEY+":"+accountId;
  const favoritesKey=LEGACY_FAVORITE_EXERCISES_KEY+":"+accountId;
  const syncKey="sasha_up_user_library_cloud_synced_v1:"+accountId;
  const legacyClaimKey="sasha_up_user_library_legacy_claimed_v1";
  const accountStorageExists=localStorage.getItem(plansKey)!==null||localStorage.getItem(favoritesKey)!==null;
  if(!accountStorageExists&&localStorage.getItem(legacyClaimKey)!=="1"){
    const legacyPlans=readCustomPlansAt(LEGACY_CUSTOM_PLANS_KEY),legacyFavorites=readFavoriteExercisesAt(LEGACY_FAVORITE_EXERCISES_KEY);
    if(legacyPlans.length||legacyFavorites.length){
      const message="На этом устройстве найдены ранее сохранённые планы тренировок и избранные упражнения. Перенести их в текущий Telegram-аккаунт?";
      const accepted=await new Promise(resolve=>{
        if(typeof tg?.showConfirm==="function")tg.showConfirm(message,resolve);
        else resolve(window.confirm(message));
      });
      if(accepted){
        localStorage.setItem(plansKey,JSON.stringify(legacyPlans));
        localStorage.setItem(favoritesKey,JSON.stringify(legacyFavorites));
        localStorage.removeItem(LEGACY_CUSTOM_PLANS_KEY);
        localStorage.removeItem(LEGACY_FAVORITE_EXERCISES_KEY);
      }
      localStorage.setItem(legacyClaimKey,"1");
    }
  }
  CUSTOM_PLANS_KEY=plansKey;
  FAVORITE_EXERCISES_KEY=favoritesKey;
  CLOUD_LIBRARY_SYNCED_KEY=syncKey;
  CLOUD_LIBRARY_BASELINE_KEY="sasha_up_user_library_cloud_base_v2:"+accountId;
}
function librarySnapshot(plans=readCustomPlans(),favorites=readFavoriteExercises()){
  return {custom_workout_plans:plans,favorite_exercises:favorites};
}
function validLibrary(value){
  return value&&Array.isArray(value.custom_workout_plans)&&Array.isArray(value.favorite_exercises);
}
function canonicalLibrary(value){
  if(Array.isArray(value))return "["+value.map(canonicalLibrary).join(",")+"]";
  if(value&&typeof value==="object")return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+canonicalLibrary(value[k])).join(",")+"}";
  return JSON.stringify(value);
}
function libraryEqual(a,b){return canonicalLibrary(a)===canonicalLibrary(b);}
function libraryLimitError(value){
  if(value.custom_workout_plans.length>50||value.favorite_exercises.length>100)return "Объём библиотеки превышает лимит. Локальные данные сохранены. Уменьши число планов или избранных упражнений.";
  if(new TextEncoder().encode(JSON.stringify(value)).length>100000)return "Объём библиотеки превышает лимит. Локальные данные сохранены. Уменьши число упражнений в планах.";
  return "";
}
function applyLocalLibrary(value){
  const beforePlans=localStorage.getItem(CUSTOM_PLANS_KEY),beforeFavorites=localStorage.getItem(FAVORITE_EXERCISES_KEY);
  try{
    localStorage.setItem(CUSTOM_PLANS_KEY,JSON.stringify(value.custom_workout_plans));
    localStorage.setItem(FAVORITE_EXERCISES_KEY,JSON.stringify(value.favorite_exercises));
    return true;
  }catch(error){
    try{if(beforePlans===null)localStorage.removeItem(CUSTOM_PLANS_KEY);else localStorage.setItem(CUSTOM_PLANS_KEY,beforePlans);}catch{}
    try{if(beforeFavorites===null)localStorage.removeItem(FAVORITE_EXERCISES_KEY);else localStorage.setItem(FAVORITE_EXERCISES_KEY,beforeFavorites);}catch{}
    return false;
  }
}
function rememberCloudLibrary(value){
  if(!applyLocalLibrary(value))return false;
  try{
    localStorage.setItem(CLOUD_LIBRARY_BASELINE_KEY,JSON.stringify(value));
    localStorage.setItem(CLOUD_LIBRARY_SYNCED_KEY,"1");
    return true;
  }catch{return false;}
}
function pauseLibrary(message){
  cloudLibraryReady=false;cloudLibraryConflict=true;setConnection(message,false);
}
function mergeCloudLibrary(local,remote,base=null){
  const ids=new Set([...local.custom_workout_plans,...remote.custom_workout_plans,...(base?.custom_workout_plans||[])].map(p=>p.id));
  const lm=new Map(local.custom_workout_plans.map(p=>[p.id,p]));
  const rm=new Map(remote.custom_workout_plans.map(p=>[p.id,p]));
  const bm=new Map((base?.custom_workout_plans||[]).map(p=>[p.id,p]));
  const plans=[];
  for(const id of ids){
    const l=lm.get(id),r=rm.get(id),b=bm.get(id);
    let next;
    if(base){
      if(libraryEqual(l,r))next=l;
      else if(libraryEqual(l,b))next=r;
      else if(libraryEqual(r,b))next=l;
      else return null;
    }else if(!l||!r||libraryEqual(l,r))next=l||r;
    else if(Date.parse(l.updated_at||"")>Date.parse(r.updated_at||""))next=l;
    else if(Date.parse(r.updated_at||"")>Date.parse(l.updated_at||""))next=r;
    else return null;
    if(next)plans.push(next);
  }
  plans.sort((a,b)=>(Date.parse(b.updated_at)||0)-(Date.parse(a.updated_at)||0));
  const allFav=new Set([...local.favorite_exercises,...remote.favorite_exercises,...(base?.favorite_exercises||[])]);
  const favorites=[...allFav].filter(name=>{
    const l=local.favorite_exercises.includes(name),r=remote.favorite_exercises.includes(name),b=base?.favorite_exercises.includes(name)||false;
    return base?(l===r?l:l===b?r:l):l||r;
  });
  return librarySnapshot(plans,favorites);
}
async function persistUserLibrary(value){
  if(!cloudLibraryReady)return {ok:false,message:"Облачное сохранение сейчас недоступно."};
  const limit=libraryLimitError(value);if(limit)return {ok:false,message:limit};
  const epoch=cloudLibraryEpoch;
  try{
    const result=await api("save_user_library",{library_client_version:2,revision:cloudLibraryRevision,library:value});
    if(epoch!==cloudLibraryEpoch)return {ok:false,message:"Аккаунт изменился. Открой библиотеку заново."};
    if(result?.conflict){
      pauseLibrary("Облако изменилось · перезапусти приложение");
      return {ok:false,message:"Библиотека изменилась на другом устройстве. Текущие данные сохранены. Перезапусти Mini App и повтори действие."};
    }
    if(result?.ok!==true||!validLibrary(result.user_library)||!Number.isSafeInteger(result.revision)||result.revision<cloudLibraryRevision)throw new Error("Сохранение не подтверждено");
    cloudLibraryRevision=result.revision;
    if(!rememberCloudLibrary(result.user_library)){
      pauseLibrary("Сохранено в облаке · обнови приложение");
      return {ok:false,message:"Изменение сохранено в облаке, но локальный кэш не обновился. Перезапусти Mini App."};
    }
    return {ok:true,synced:true};
  }catch(error){
    if(epoch!==cloudLibraryEpoch)return {ok:false,message:"Аккаунт изменился. Открой библиотеку заново."};
    console.warn("Cloud library sync failed:",error);
    pauseLibrary("Облако не подтвердило запись · перезапусти приложение");
    return {ok:false,message:"Не удалось подтвердить облачное сохранение. Локальные данные не изменены. Перезапусти Mini App и проверь библиотеку."};
  }
}
async function commitLibraryChange(value){
  if(cloudLibraryBusy)return {ok:false,message:"Подожди, предыдущая запись ещё сохраняется."};
  if((cloudLibraryConflict&&!cloudLibraryRecoverLocal)||(!cloudLibraryReady&&localStorage.getItem(CLOUD_LIBRARY_SYNCED_KEY)==="1"))return {ok:false,message:"Облачная библиотека недоступна или изменилась. Перезапусти Mini App; данные не изменены."};
  const limit=libraryLimitError(value);
  if(limit&&(cloudLibraryReady||!cloudLibraryRecoverLocal||JSON.stringify(value).length>=JSON.stringify(librarySnapshot()).length))return {ok:false,message:limit};
  const operation={epoch:cloudLibraryEpoch};cloudLibraryBusy=operation;
  try{
    if(cloudLibraryReady)return await persistUserLibrary(value);
    return applyLocalLibrary(value)?{ok:true,synced:false}:{ok:false,message:"Не удалось сохранить данные: проверь хранилище браузера."};
  }finally{if(cloudLibraryBusy===operation)cloudLibraryBusy=null;}
}
async function initializeUserLibrary(remote={},available=false,revision=0){
  cloudLibraryRevision=Number.isSafeInteger(Number(revision))?Number(revision):0;
  cloudLibraryConflict=false;cloudLibraryRecoverLocal=false;cloudLibraryReady=available&&validLibrary(remote);
  const local=librarySnapshot();
  const hasCloudBaseline=localStorage.getItem(CLOUD_LIBRARY_SYNCED_KEY)==="1";
  if(!cloudLibraryReady){
    if(hasCloudBaseline)pauseLibrary("Облако недоступно · локальные данные сохранены");
    return false;
  }
  let base=null;
  try{const parsed=JSON.parse(localStorage.getItem(CLOUD_LIBRARY_BASELINE_KEY)||"null");if(validLibrary(parsed))base=parsed;}catch{}
  let merged;
  if(hasCloudBaseline&&base&&libraryEqual(local,base))merged=remote;
  else if(hasCloudBaseline&&!base&&!libraryEqual(local,remote)){
    pauseLibrary("Локальная и облачная версии различаются · данные сохранены");
    return false;
  }else merged=mergeCloudLibrary(local,remote,base);
  if(!merged||libraryLimitError(merged)){
    pauseLibrary("Не удалось безопасно объединить планы · локальные данные сохранены");
    cloudLibraryRecoverLocal=!hasCloudBaseline;
    return false;
  }
  if(!libraryEqual(merged,remote)){
    const result=await persistUserLibrary(merged);return result.ok;
  }
  if(!rememberCloudLibrary(remote)){
    pauseLibrary("Не удалось обновить локальный кэш");
    return false;
  }
  return true;
}
function renderMuscleMap(group){
  const zones={
    "Грудь":'<ellipse cx="50" cy="48" rx="14" ry="7"/>',
    "Спина":'<ellipse cx="50" cy="45" rx="13" ry="10"/>',
    "Ноги":'<ellipse cx="42" cy="83" rx="6" ry="13"/><ellipse cx="58" cy="83" rx="6" ry="13"/>',
    "Плечи":'<circle cx="32" cy="37" r="6"/><circle cx="68" cy="37" r="6"/>',
    "Руки":'<ellipse cx="25" cy="56" rx="5" ry="12"/><ellipse cx="75" cy="56" rx="5" ry="12"/>',
    "Кор":'<ellipse cx="50" cy="62" rx="10" ry="12"/>',
    "Кардио":'<path d="M50 54 C39 44 31 57 50 72 C69 57 61 44 50 54Z"/>'
  };
  return '<div class="muscle-map-wrap"><svg class="muscle-map" viewBox="0 0 100 112" role="img" aria-label="Схематичная зона нагрузки: '+escapeHtml(group)+'"><circle class="muscle-body" cx="50" cy="12" r="8"/><path class="muscle-body" d="M39 25 Q50 21 61 25 L66 56 L60 70 L58 103 L51 103 L50 75 L49 103 L42 103 L40 70 L34 56Z"/><path class="muscle-body" d="M39 27 L24 55 L28 59 L43 39 M61 27 L76 55 L72 59 L57 39" /><g class="muscle-highlight">'+(zones[group]||"")+'</g></svg><span>Зона нагрузки · схема</span></div>';
}
function loadExerciseLibrary(){
  const categories=["Все","Избранное","Грудь","Спина","Ноги","Плечи","Руки","Кор","Кардио"];
  let activeCategory="Все";
  const categoriesEl=$("libraryCategories"),rowsEl=$("exerciseLibraryRows"),search=$("exerciseSearch");
  const render=()=>{
    const favorites=readFavoriteExercises();
    categoriesEl.innerHTML=categories.map(category=>'<button class="filter-chip '+(activeCategory===category?'active':'')+'" data-library-category="'+escapeHtml(category)+'">'+(category==="Избранное"?"★ ":"")+escapeHtml(category)+(category==="Избранное"?' <span class="favorite-count">'+favorites.length+'</span>':"")+'</button>').join("");
    const query=search.value.trim().toLocaleLowerCase("ru");
    const filtered=EXERCISE_LIBRARY.filter(item=>(activeCategory==="Все"||(activeCategory==="Избранное"?favorites.includes(item.name):item.group===activeCategory))&&[item.name,item.group,item.equipment,item.target].join(" ").toLocaleLowerCase("ru").includes(query));
    rowsEl.innerHTML=filtered.length?filtered.map(item=>{
      const original=EXERCISE_LIBRARY.indexOf(item),isFavorite=favorites.includes(item.name);
      return '<article class="exercise-library-card"><div class="exercise-library-top"><span class="library-group">'+escapeHtml(item.group)+'</span><div class="library-card-actions"><span class="library-level">'+escapeHtml(item.level)+'</span><button type="button" class="favorite-toggle '+(isFavorite?'is-favorite':'')+'" data-favorite="'+original+'" aria-label="'+(isFavorite?'Убрать из избранного':'Добавить в избранное')+'" aria-pressed="'+isFavorite+'">'+(isFavorite?'★':'☆')+'</button></div></div><h3>'+escapeHtml(item.name)+'</h3><p class="library-target">'+escapeHtml(item.target)+'</p>'+renderMuscleMap(item.group)+'<div class="library-meta"><span>Оборудование: '+escapeHtml(item.equipment)+'</span></div><details><summary>Техника выполнения</summary><ol>'+item.steps.map(step=>'<li>'+escapeHtml(step)+'</li>').join("")+'</ol><p class="library-mistakes"><b>Обрати внимание:</b> '+escapeHtml(item.mistakes)+'</p></details><button class="secondary full" data-library-use="'+original+'">Выбрать упражнение</button></article>';
    }).join(""):'<div class="empty-state"><strong>'+(activeCategory==="Избранное"?"Избранных упражнений пока нет":"Ничего не найдено")+'</strong><p>'+(activeCategory==="Избранное"?"Отмечай упражнения звёздочкой — они появятся здесь.":"Попробуй другое название или категорию.")+'</p></div>';
    rowsEl.querySelectorAll("[data-favorite]").forEach(button=>button.addEventListener("click",async()=>{
      const item=EXERCISE_LIBRARY[Number(button.dataset.favorite)];if(!item)return;
      const current=readFavoriteExercises(),next=current.includes(item.name)?current.filter(name=>name!==item.name):[...current,item.name];
      const result=await commitLibraryChange(librarySnapshot(readCustomPlans(),next));if(!result.ok){alert(result.message);return;}render();if(!result.synced)setConnection("Избранное сохранено локально",false);
    }));
    rowsEl.querySelectorAll("[data-library-use]").forEach(button=>button.addEventListener("click",()=>{
      const item=EXERCISE_LIBRARY[Number(button.dataset.libraryUse)];
      if(!item)return;
      if(!activeSession){
        let prompt=$("libraryPrompt");
        if(!prompt){
          prompt=document.createElement("p");
          prompt.id="libraryPrompt";
          prompt.className="library-prompt";
          prompt.setAttribute("role","status");
        }
        button.after(prompt);
        prompt.textContent="Сначала начни тренировку на главном экране. Затем выбери упражнение здесь.";
        button.scrollIntoView({block:"center",behavior:"instant"});
        return;
      }
      const lastSet=savedSets.reduce((last,set)=>
        set.exercise.trim().toLowerCase()===item.name.toLowerCase()
          ? Math.max(last,Number(set.set_number)||0) : last,0);
      $("exercise").value=item.name;
      $("setNumber").value=Math.min(30,lastSet+1);
      loadExerciseHistory();
      if(!restDeadline)resetRest();
      showWorkout();
      const heading=$("activeWorkout").querySelector("h2");
      heading.tabIndex=-1;
      heading.focus({preventScroll:true});
    }));
    categoriesEl.querySelectorAll("[data-library-category]").forEach(button=>button.addEventListener("click",()=>{activeCategory=button.dataset.libraryCategory;render();}));
  };
  search.addEventListener("input",render);render();
}

function renderWeightProgress(){
  const target=$("weightProgressContent");
  if(!target)return;
  const valid=measurements.filter(item=>Number.isFinite(Number(item.weight_kg))&&Number(item.weight_kg)>0);
  if(!valid.length){
    target.innerHTML='<div class="weight-progress-empty"><strong>Пока нет записей о весе</strong><p>Добавь первое измерение, чтобы отслеживать изменения со временем. Вес — только один из показателей прогресса.</p><button type="button" class="secondary" id="addFirstMeasurement">Добавить измерение</button></div>';
    $("addFirstMeasurement")?.addEventListener("click",event=>openTab("profile",event.currentTarget,"measurementTitle"));
    return;
  }
  const latest=valid[valid.length-1],previous=valid.length>1?valid[valid.length-2]:null;
  const current=Number(latest.weight_kg);
  const delta=previous?current-Number(previous.weight_kg):null;
  const deltaText=delta===null?"Первая запись":(delta>0?"+":"")+delta.toLocaleString("ru-RU",{maximumFractionDigits:1})+" кг";
  const deltaClass=delta===null?"neutral":delta>0?"up":delta<0?"down":"neutral";
  target.innerHTML='<div class="weight-progress-main"><div><small>Последнее измерение</small><strong>'+current.toLocaleString("ru-RU",{maximumFractionDigits:1})+' <span>кг</span></strong><small>'+formatHistoryDate(latest.date)+'</small></div><div class="weight-progress-change '+deltaClass+'"><small>К предыдущей записи</small><b>'+escapeHtml(deltaText)+'</b></div></div><p class="weight-progress-note">'+(previous?"Изменение между двумя последними измерениями. Направление изменения само по себе не оценивает результат.":"Добавь следующее измерение позже — появится сравнение.")+'</p>';
}
function renderMeasurements(){
  const target=$("measurementHistory");if(!target)return;
  if(!measurements.length){target.innerHTML='<div class="empty-state"><strong>Измерений пока нет</strong><p>Добавь первое значение — здесь появится история изменений.</p></div>';return;}
  const recent=measurements.slice(-8),weights=recent.map(x=>Number(x.weight_kg)).filter(Number.isFinite),min=Math.min(...weights),max=Math.max(...weights),range=Math.max(1,max-min);
  const bars=recent.map(x=>{const h=Number(x.weight_kg),height=weights.length===1?52:24+((h-min)/range)*48;return '<div class="measurement-bar" title="'+escapeHtml(x.date)+' · '+h+' кг"><span style="height:'+height+'px"></span><small>'+escapeHtml(String(x.date||"").slice(5))+'</small></div>';}).join("");
  const latest=measurements[measurements.length-1];
  target.innerHTML='<div class="measurement-latest"><div><small>Последний вес</small><strong>'+Number(latest.weight_kg).toLocaleString("ru-RU")+' кг</strong></div><div><small>Записей</small><strong>'+measurements.length+'</strong></div></div><div class="measurement-chart">'+bars+'</div><div class="measurement-list">'+measurements.slice().reverse().slice(0,6).map(x=>'<div><span>'+formatHistoryDate(x.date)+'</span><b>'+Number(x.weight_kg).toLocaleString("ru-RU")+' кг</b><small>'+(x.height_cm?Number(x.height_cm)+' см':'')+'</small></div>').join("")+'</div>';
}
function readPendingMeasurement(key){
  try{
    const pending=JSON.parse(localStorage.getItem(key)||"null");
    return pending?.client_operation_id ? pending : null;
  }catch{return null;}
}
async function loadProfile(){
  const accountKey=pendingMeasurementStorageKey;
  const fields=Object.fromEntries(Object.entries(PROFILE_INPUTS).map(([key,id])=>[key,$(id)]));
  const profileButton=$("saveProfile"),profileStatus=$("profileStatus");
  const isCurrent=()=>profileButton.isConnected&&accountKey===pendingMeasurementStorageKey;
  const setValue=(field,value)=>{const v=String(value??"");if(field.tagName==="SELECT"&&v&&!Array.from(field.options).some(option=>option.value===v)){const option=document.createElement("option");option.value=v;option.textContent=v;field.appendChild(option);}field.value=v;};
  const formValues=()=>Object.fromEntries(Object.entries(fields).map(([key,field])=>[key,field.value.trim()]));
  let baseline;
  const paintProfile=next=>{Object.entries(fields).forEach(([key,field])=>setValue(field,next?.[key]));baseline=formValues();};
  const setProfileBusy=busy=>{Object.values(fields).forEach(field=>field.disabled=busy);profileButton.disabled=busy;profileButton.textContent=busy?"Сохраняем профиль…":"Сохранить профиль";};
  paintProfile(profile);
  const pendingProfile=profileSaveOperation?.accountKey===accountKey?profileSaveOperation:null;
  if(pendingProfile){
    // Reopening while a save is in flight must not expose stale editable fields.
    setProfileBusy(true);profileStatus.textContent="Сохраняем профиль…";
    pendingProfile.promise.then(saved=>{
      if(!isCurrent())return;paintProfile(saved);profileStatus.textContent="Профиль сохранён.";
    }).catch(error=>{
      if(!isCurrent())return;Object.entries(pendingProfile.patch).forEach(([key,value])=>setValue(fields[key],value));profileStatus.textContent="Не удалось сохранить: "+error.message;
    }).finally(()=>{if(isCurrent())setProfileBusy(false);});
  }
  const measurementKey=pendingMeasurementStorageKey;
  const draft=readPendingMeasurement(measurementKey);
  const values=draft ?? measurements[measurements.length-1];
  $("measureWeight").value=values?.weight_kg ?? "";
  $("measureHeight").value=values?.height_cm ?? "";
  if(draft){
    $("measurementStatus").textContent="Сохранение замера не подтверждено. Проверь данные и повтори сохранение.";
    $("saveMeasurement").textContent="Повторить сохранение";
  }
  renderMeasurements();
  profileButton.addEventListener("click",async()=>{
    if(!isCurrent()||profileSaveOperation?.accountKey===accountKey)return;
    const patch=changedFields(formValues(),baseline);
    if(!Object.keys(patch).length){profileStatus.textContent="Нет изменений для сохранения.";return;}
    setProfileBusy(true);profileStatus.textContent="Сохраняем профиль…";
    const operation={accountKey,patch,promise:api("save_profile",{profile:patch}).then(data=>{
      const saved=data.profile;
      if(!saved||typeof saved!=="object"||Array.isArray(saved)||Object.keys(PROFILE_INPUTS).some(key=>!Object.prototype.hasOwnProperty.call(saved,key)||(saved[key]!==null&&typeof saved[key]!=="string"))){
        throw new Error("Сервер не подтвердил полные данные профиля.");
      }
      if(accountKey===pendingMeasurementStorageKey){profile=saved;showProfileGoal();}
      return saved;
    })};
    profileSaveOperation=operation;
    try{
      const saved=await operation.promise;
      if(isCurrent()){paintProfile(saved);profileStatus.textContent="Профиль сохранён.";}
    }catch(error){if(isCurrent())profileStatus.textContent="Не удалось сохранить: "+error.message;}
    finally{
      if(profileSaveOperation===operation)profileSaveOperation=null;
      if(isCurrent())setProfileBusy(false);
    }
  });
  $("saveMeasurement").addEventListener("click",async()=>{
    if(measurementKey!==pendingMeasurementStorageKey)return;
    const button=$("saveMeasurement"),status=$("measurementStatus");button.disabled=true;
    try{
      let pending=readPendingMeasurement(measurementKey);
      if(!pending){
        pending={client_operation_id:createClientSetId(),weight_kg:$("measureWeight").value,height_cm:$("measureHeight").value};
        localStorage.setItem(pendingMeasurementStorageKey,JSON.stringify(pending));
      }else{
        $("measureWeight").value=pending.weight_kg;
        $("measureHeight").value=pending.height_cm;
        status.textContent="Повторяю сохранение ранее начатого замера…";
      }
      const data=await api("save_measurement",pending);
      if(measurementKey!==pendingMeasurementStorageKey)return;
      const stored=readPendingMeasurement(pendingMeasurementStorageKey);
      if(stored?.client_operation_id===pending.client_operation_id)localStorage.removeItem(pendingMeasurementStorageKey);
      button.textContent="Добавить измерение";
      measurements=data.measurements||measurements;renderMeasurements();renderWeightProgress();
      status.textContent=data.atomic_sync===false
        ?"Измерение сохранено. Резервный режим пока не защищает от дублей при потере ответа."
        :"Измерение сохранено.";
    }catch(e){status.textContent=e.message+" Повтори сохранение — запрос будет отправлен с тем же номером операции.";}
    finally{button.disabled=false;}
  });
}

async function loadRecentWorkoutPreview(){
  const target=$("recentWorkoutRows");
  if(!target)return;
  const requestId=++recentWorkoutRequest;
  try{
    const data=await api("history");
    if(requestId!==recentWorkoutRequest)return;
    const sessions=Array.isArray(data.sessions)?data.sessions:[];
    historyCache=sessions;
    renderAchievements();
    const latest=sessions.slice(0,3);
    if(!latest.length){
      target.innerHTML='<div class="recent-workout-empty"><strong>Здесь появится твой прогресс</strong><p>Заверши первую тренировку — и последние занятия будут собраны в одном месте.</p></div>';
    }else{
      target.innerHTML=latest.map(x=>'<article class="recent-workout-item"><span class="recent-workout-icon" aria-hidden="true">↗</span><span class="recent-workout-copy"><b>'+escapeHtml(x.program_name||"Тренировка")+'</b><small>'+(x.legacy?"Старая запись · ":"")+formatHistoryDate(x.workout_date)+'</small></span><span class="recent-workout-meta"><b>'+Number(x.set_count||0)+'</b><small>подходов</small></span></article>').join("");
    }
  }catch(error){
    if(requestId!==recentWorkoutRequest)return;
    target.innerHTML='<p class="muted">История тренировок появится здесь после обновления данных.</p>';
    const achievements=$("achievementContent");
    if(achievements)achievements.innerHTML='<p class="muted">Не удалось загрузить достижения. Проверь подключение и открой приложение позже.</p>';
  }

}

function renderAchievements(){
  const target=$("achievementContent");
  if(!target)return;
  const count=historyCache.filter(item=>item.legacy!==true).length;
  const milestones=[
    {value:1,title:"Первый шаг",description:"Первая завершённая тренировка"},
    {value:5,title:"Вошёл в ритм",description:"Пять завершённых тренировок"},
    {value:10,title:"Стабильность",description:"Десять завершённых тренировок"},
    {value:25,title:"Сильная привычка",description:"Двадцать пять завершённых тренировок"}
  ];
  const next=milestones.find(item=>count<item.value);
  const cards=milestones.map(item=>{
    const earned=count>=item.value;
    return '<article class="achievement-card '+(earned?'earned':'locked')+'"><span class="achievement-icon" aria-hidden="true">'+(earned?'✓':'·')+'</span><span class="achievement-copy"><b>'+item.title+'</b><small>'+item.description+'</small></span><span class="achievement-status">'+(earned?'Получено':item.value+' трен.')+'</span></article>';
  }).join("");
  const remaining=next?next.value-count:0;
  const word=remaining===1?"тренировка":(remaining>=2&&remaining<=4?"тренировки":"тренировок");
  const progress=next?'<p class="achievement-progress">До следующего достижения: <b>'+remaining+'</b> '+word+'.</p>':'<p class="achievement-progress">Все текущие отметки получены. Продолжай в своём темпе.</p>';
  target.innerHTML=count?'<div class="achievement-summary"><strong>'+count+'</strong><span>завершённых тренировок</span></div><div class="achievement-grid">'+cards+'</div>'+progress:'<div class="achievement-empty"><strong>Первое достижение уже рядом</strong><p>Заверши первую тренировку — и она появится здесь. Отмечаем только занятия, которые действительно попали в дневник.</p></div>';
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
  summary.innerHTML='<div><strong>'+sessions.length+'</strong><small>занятий и записей</small></div><div><strong>'+sets+'</strong><small>подходов</small></div><div><strong>'+Math.round(volume).toLocaleString("ru-RU")+' кг</strong><small>объём</small></div>';
  if(!sessions.length && filter==="30" && historyCache.length){
    target.innerHTML='<div class="empty-state"><strong>За последние 30 дней записей нет</strong><p>Выбери «Всё время», чтобы увидеть предыдущие занятия.</p></div>';
    return;
  }
  if(!sessions.length){target.innerHTML='<div class="empty-state"><strong>Пока нет записей</strong><p>Завершённые занятия и старые записи появятся здесь. Начни с одной тренировки — дальше будет что сравнивать.</p></div>';return;}
  target.innerHTML=sessions.map((x,index)=>{
    const exercises=Array.isArray(x.exercises)?x.exercises:[];
    const details=exercises.map(e=>'<div class="history-exercise"><span><b>'+escapeHtml(e.exercise)+'</b><small>'+Number(e.sets||0)+' подходов · '+Number(e.reps||0)+' повторений</small></span><span class="history-exercise-value">'+(e.best_weight_kg!==null&&e.best_weight_kg!==undefined?escapeHtml(e.best_weight_kg)+' кг':'—')+'</span></div>').join("");
    return '<details class="history-session"><summary><span class="history-session-main"><b>'+escapeHtml(x.program_name||"Тренировка")+'</b><small>'+(x.legacy?"Старая запись · ":"")+formatHistoryDate(x.workout_date)+'</small></span><span class="history-session-meta"><b>'+Number(x.set_count||0)+' подх.</b><small>'+Number(x.duration_minutes||0)+' мин</small></span></summary><div class="history-session-details"><div class="history-metrics"><span>Объём <b>'+Math.round(Number(x.volume_kg||0)).toLocaleString("ru-RU")+' кг</b></span><span>Упражнений <b>'+exercises.length+'</b></span></div>'+(details||'<p class="muted">Нет детализации упражнений для этого занятия.</p>')+'</div></details>';
  }).join("");
}
async function loadHistory(){
  const target=$("historyRows");target.innerHTML='<p class="muted">Загружаем дневник…</p>';
  let filter="all", loaded=false;
  const buttons=document.querySelectorAll("[data-history-filter]");
  function selectFilter(value){
    filter=value;
    buttons.forEach(button=>{
      const selected=button.dataset.historyFilter===filter;
      button.classList.toggle("active",selected);
      button.setAttribute("aria-pressed",String(selected));
    });
    if(loaded)renderHistory(filter);
  }
  buttons.forEach(button=>button.addEventListener("click",()=>selectFilter(button.dataset.historyFilter)));
  selectFilter(filter);
  try{
    const data=await api("history");
    if(target!==$("historyRows"))return;
    historyCache=data.sessions||[];
    loaded=true;
    renderHistory(filter);
  }catch(e){target.textContent=e.message;}
}
async function loadPrograms(origin){
  const target=$("programRows");if(!target)return;target.innerHTML='<p class="muted">Загружаем…</p>';
  try{
    const data=await api("programs");
    target.innerHTML=(data.programs||[]).map(x=>'<article class="program-item"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.description||"")+' · '+escapeHtml(x.price)+' '+escapeHtml(x.currency)+'</small><p class="muted">'+(x.owned?'Доступ открытый':'Доступ после покупки и подтверждения оплаты')+'</p><button class="secondary full" data-open-program="'+escapeHtml(x.slug)+'">'+(x.owned?'Открыть программу':'Подробнее')+' →</button></article>').join("")||'<p class="muted">Программы пока не найдены.</p>';
    const buttons=Array.from(target.querySelectorAll("[data-open-program]"));
    buttons.forEach(button=>button.addEventListener("click",()=>openProgram(button.dataset.openProgram)));
    if(origin && target.isConnected && !$("tabPanel").hidden){
      const selected=buttons.find(button=>button.dataset.openProgram===origin.slug);
      if(selected){
        selected.focus({preventScroll:true});
        window.scrollTo({top:origin.top,behavior:"instant"});
      }
    }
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
  if(!restDeadline) $("restDisplay").textContent = formatTime(normalizeRestSeconds(item.rest));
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
  const top=window.scrollY;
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
      const afterCycle = content.afterCycle || content.after_cycle;
      if(afterCycle){
        html += '<section class="history-item after-cycle"><strong>' + escapeHtml(afterCycle.title || "После цикла") + '</strong>' + renderStructuredValue(afterCycle.intro || "") + renderStructuredValue(afterCycle.items || []) + '</section>';
      }
      if(Array.isArray(content.bullets) && content.bullets.length)html += '<section class="history-item"><strong>Важно помнить</strong><ul>' + content.bullets.map(x=>'<li>'+escapeHtml(x)+'</li>').join("") + '</ul></section>';
    }
    target.innerHTML=html+'</article>';
    if(!target.isConnected || $("tabPanel").hidden)return;
    const back=target.querySelector("#backToPrograms");
    back.addEventListener("click",()=>loadPrograms({slug,top}));
    back.focus({preventScroll:true});
    back.scrollIntoView({block:"center",behavior:"instant"});
    target.querySelectorAll("[data-start-day]").forEach(button => button.addEventListener("click", () => {
      let exercises=[];try{exercises=JSON.parse(decodeURIComponent(button.dataset.exercises));}catch{}
      startPlannedDay(button.dataset.startDay, Number(button.dataset.week)+1, button.dataset.day, exercises);
    }));
  }catch(e){target.textContent=e.message;}
}
async function loadNotificationSettings(){
  const accountKey=pendingMeasurementStorageKey;
  const inputs=[...document.querySelectorAll("[data-notification]")];
  const save=$("saveNotifications"),status=$("notificationStatus");
  const isCurrent=()=>save.isConnected&&accountKey===pendingMeasurementStorageKey;
  const formValues=()=>Object.fromEntries(inputs.map(input=>[input.dataset.notification,input.checked]));
  let baseline;
  const paintSettings=data=>{
    if(!data.settings||typeof data.settings!=="object"||Array.isArray(data.settings)||inputs.some(input=>Object.prototype.hasOwnProperty.call(data.settings,input.dataset.notification)&&typeof data.settings[input.dataset.notification]!=="boolean"))throw new Error("Некорректные данные настроек.");
    inputs.forEach(input=>input.checked=data.settings[input.dataset.notification]!==false);
    baseline=formValues();
  };
  const setBusy=busy=>{inputs.forEach(input=>input.disabled=busy);save.disabled=busy;};
  setBusy(true);
  const pending=notificationSaveOperation?.accountKey===accountKey?notificationSaveOperation:null;
  status.textContent=pending?"Сохраняем настройки…":"Загружаем настройки…";
  try{
    // Do not load a snapshot from before a pending save on the previous tab.
    if(pending)await pending.promise.catch(()=>{});
    const data=await api("get_notifications");
    if(!isCurrent())return;
    paintSettings(data);status.textContent="";setBusy(false);
  }catch{
    if(!isCurrent())return;
    status.textContent="Не удалось загрузить настройки. Повтори попытку.";
    save.textContent="Повторить загрузку";
    save.disabled=false;
    save.addEventListener("click",()=>{
      save.textContent="Сохранить настройки";
      loadNotificationSettings();
    },{once:true});
    return;
  }
  save.addEventListener("click",async()=>{
    if(!isCurrent()||notificationSaveOperation?.accountKey===accountKey)return;
    const patch=changedFields(formValues(),baseline);
    if(!Object.keys(patch).length){status.textContent="Нет изменений для сохранения.";return;}
    setBusy(true);status.textContent="Сохраняем настройки…";
    const operation={accountKey,promise:api("save_notifications",{settings:patch}).then(data=>{if(data.ok!==true)throw new Error("Сервер не подтвердил сохранение настроек.");return data;})};
    notificationSaveOperation=operation;
    try{
      await operation.promise;
      if(notificationSaveOperation===operation)notificationSaveOperation=null;
      baseline={...baseline,...patch};
      if(!isCurrent())return;
      // The write is confirmed even if refreshing the other categories fails.
      status.textContent="Настройки сохранены.";
      try{
        const data=await api("get_notifications");
        if(isCurrent())paintSettings(data);
      }catch{if(isCurrent())status.textContent="Настройки сохранены. Не удалось обновить остальные параметры — открой раздел снова.";}
    }catch(error){if(isCurrent())status.textContent="Не удалось сохранить: "+error.message;}
    finally{
      if(notificationSaveOperation===operation)notificationSaveOperation=null;
      if(isCurrent())setBusy(false);
    }
  });
}
$("openFullHistory")?.addEventListener("click",event=>openTab("history",event.currentTarget));
$("chatLink").addEventListener("click",event=>{
  // A Telegram link alone does not close the WebApp on modern clients.
  // Leave the native chat visible by explicitly closing after opening the link.
  const hint=$("chatHelp");
  if(!tg?.initData?.trim() || typeof tg.openTelegramLink!=="function")return;
  try{
    tg.openTelegramLink(event.currentTarget.href);
    // Telegram API 7.0+ keeps the Mini App open after openTelegramLink().
    if(typeof tg.close==="function" &&
       (typeof tg.isVersionAtLeast!=="function" || tg.isVersionAtLeast("7.0")))tg.close();
  }catch{
    hint.hidden=false;
    return; // Real href remains a fallback if either native step throws.
  }
  event.preventDefault();
  // Only shown if the client keeps the WebApp visible; do not steal focus.
  hint.hidden=false;
});
$("retry").addEventListener("click",()=>{ $("error").hidden=true;$("loading").hidden=false;bootstrap().catch(e=>showError(e.message));});
$("starterWorkoutLink").addEventListener("click",()=>{
  $("todayWorkoutSection").scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
  $("startWorkout")?.focus({preventScroll:true});
});
$("saveSet").addEventListener("click",saveSet);
$("exercise").addEventListener("change",()=>{loadExerciseHistory();if(!restDeadline)resetRest();});
$("plannedExerciseNav").addEventListener("click",()=>loadPlannedExercise(plannedExerciseIndex+1));
$("finishWorkout").addEventListener("click",finishWorkout);
$("restStart").addEventListener("click",()=>startRest());
$("restReset").addEventListener("click",resetRest);
document.querySelectorAll("[data-tab]").forEach(button=>button.addEventListener("click",()=>openTab(button.dataset.tab,button)));
$("closeTab").addEventListener("click",()=>{
  $("tabPanel").hidden=true;
  document.querySelectorAll(".bottom-nav-item").forEach(item=>{item.classList.remove("is-active");item.removeAttribute("aria-current");});
  const home=document.querySelector("[data-bottom-home]");
  home?.classList.add("is-active");home?.setAttribute("aria-current","page");
  const origin = tabReturn;
  tabReturn = null;
  if(origin?.trigger.isConnected){
    window.scrollTo({top:origin.top,behavior:"instant"});
    origin.trigger.focus({preventScroll:true});
    return;
  }
  window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
  home?.focus({preventScroll:true});
});
$("tabPanel").addEventListener("keydown",event=>{
  if(event.key!=="Escape" || event.defaultPrevented || event.isComposing)return;
  if(event.target.type==="search" && event.target.value)return;
  event.preventDefault();
  ($("backToPrograms") || $("closeTab")).click();
});
document.querySelectorAll("[data-bottom-tab]").forEach(button=>button.addEventListener("click",()=>{
  document.querySelectorAll(".bottom-nav-item").forEach(item=>{item.classList.remove("is-active");item.removeAttribute("aria-current");});
  button.classList.add("is-active");button.setAttribute("aria-current","page");
  openTab(button.dataset.bottomTab);
}));
document.querySelector("[data-bottom-home]")?.addEventListener("click",()=>{
  document.querySelectorAll(".bottom-nav-item").forEach(item=>{item.classList.remove("is-active");item.removeAttribute("aria-current");});
  document.querySelector("[data-bottom-home]").classList.add("is-active");document.querySelector("[data-bottom-home]").setAttribute("aria-current","page");
  $("tabPanel").hidden=true;
  window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
});
function showWorkout(){
  document.querySelectorAll(".bottom-nav-item").forEach(item=>{item.classList.remove("is-active");item.removeAttribute("aria-current");});
  document.querySelector("[data-bottom-workout]").classList.add("is-active");document.querySelector("[data-bottom-workout]").setAttribute("aria-current","page");
  $("tabPanel").hidden=true;
  (activeSession?$("activeWorkout"):$("startWorkout")?.closest(".section"))?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
}
document.querySelector("[data-bottom-workout]")?.addEventListener("click",showWorkout);

bootstrap().catch(error=>{setConnection("Нет соединения",false);showError(error.message);});