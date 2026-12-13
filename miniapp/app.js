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
  $("startWorkout")?.addEventListener("click",()=>startWorkout());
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
async function startWorkout(programSlugOverride = null, programWeek = null, programDay = null, templateExercises = null, templateTitle = "") {
  if (!programWeek || !programDay) { plannedExercises = Array.isArray(templateExercises) ? templateExercises : []; plannedExerciseIndex = 0; plannedDayTitle = templateTitle || ""; }
  const button = $("startWorkout");
  if (button) button.disabled = true;
  try {
    const programSlug = programSlugOverride ?? ($("workoutProgram")?.value || "");
    const data = await api("start_workout", { program_slug: programSlug, program_week: programWeek, program_day: programDay });
    activeSession = data.session; savedSets = []; hapticFeedback("light");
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
    const weighted=rows.filter(row=>row.weight_kg!==null&&row.weight_kg!==undefined&&Number.isFinite(Number(row.weight_kg)));
    const bestWeight=weighted.reduce((best,row)=>!best||Number(row.weight_kg)>Number(best.weight_kg)?row:best,null);
    const bestReps=rows.reduce((best,row)=>!best||Number(row.reps||0)>Number(best.reps||0)?row:best,null);
    const bestVolume=rows.reduce((best,row)=>{const volume=Number(row.weight_kg||0)*Number(row.reps||0);return !best||volume>best.volume?{row,volume}:best;},null);
    hint.innerHTML='<div class="exercise-history-latest">Последний раз ('+escapeHtml(date)+'): <b>'+(weight===null?"без веса":weight+" кг")+' × '+Number(latest.reps||0)+'</b> · подход '+Number(latest.set_number||1)+' <button type="button" class="history-use-button" id="usePreviousSet">Подставить</button></div><div class="exercise-record-grid"><div><small>Лучший вес</small><b>'+(bestWeight?Number(bestWeight.weight_kg).toLocaleString("ru-RU")+" кг":"—")+'</b></div><div><small>Больше повторений</small><b>'+(bestReps?Number(bestReps.reps||0):"—")+'</b></div><div><small>Лучший объём за подход</small><b>'+(bestVolume&&bestVolume.volume>0?Math.round(bestVolume.volume).toLocaleString("ru-RU")+" кг":"—")+'</b></div></div>';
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
  if(!pendingSet)pendingSet={client_set_id:createClientSetId(),payload:current};
  button.disabled=true;button.textContent="Сохраняем…";
  try{
    const data=await api("save_set",{...pendingSet.payload,client_set_id:pendingSet.client_set_id});
    pendingSet=null;
    savedSets=data.sets||[...savedSets,data.set]; hapticFeedback("success");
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
  if(pendingSet){$("saveHint").textContent="Сначала повтори сохранение последнего подхода и дождись подтверждения. После этого можно завершить тренировку.";return;}
  const confirmed=await (tg.showConfirm?new Promise(resolve=>tg.showConfirm("Завершить тренировку? Все сохранённые подходы останутся в дневнике.",resolve)):Promise.resolve(confirm("Завершить тренировку? Все сохранённые подходы останутся в дневнике.")));
  if(!confirmed)return;
  const button=$("finishWorkout");button.disabled=true;button.textContent="Завершаем…";
  try{
    await api("finish_workout",{session_id:activeSession.id});
    hapticFeedback("success");activeSession=null;savedSets=[];plannedExercises=[];plannedExerciseIndex=0;plannedDayTitle="";$("plannedExerciseNav").hidden=true;stopRest();renderSession();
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
  document.querySelectorAll(".bottom-nav-item").forEach(item=>{item.classList.remove("is-active");item.removeAttribute("aria-current");});
  const matchingNav=document.querySelector('[data-bottom-tab="'+tab+'"]');
  if(matchingNav){matchingNav.classList.add("is-active");matchingNav.setAttribute("aria-current","page");}
  const views={
    builder:["Конструктор тренировок",'<p class="muted">Собери свой план из упражнений SASHA UP. Настройки сохраняются на этом устройстве.</p><div class="builder-create"><input id="builderName" maxlength="60" placeholder="Название тренировки, например: Спина + бицепс"><div class="builder-add-row"><select id="builderExercise"><option value="">Выбери упражнение</option></select><button class="secondary" id="builderAdd">Добавить</button></div><div id="builderExerciseRows" class="builder-exercise-list"></div><button class="primary full" id="builderSave">Сохранить мой план</button><p id="builderStatus" class="muted"></p></div><div class="section-heading builder-heading"><h3>Сохранённые планы</h3></div><div id="savedWorkoutPlans" class="saved-workout-plans"></div>'],
    templates:["Шаблоны тренировок",'<p class="muted">Готовые варианты занятий. Это основа, которую можно адаптировать под свой уровень и самочувствие.</p><div id="workoutTemplateRows" class="workout-template-list"></div>'],
    library:["Библиотека упражнений",'<p class="muted">Подсказки по технике, мышцам и оборудованию. Выбирай упражнение под свой уровень.</p><div class="library-tools"><input id="exerciseSearch" type="search" placeholder="Найти упражнение или мышцу…"><div id="libraryCategories" class="library-categories"></div></div><div id="exerciseLibraryRows" class="exercise-library-list"></div>'],
    history:["Дневник",'<p class="muted">Все завершённые занятия и нагрузка — из общего дневника SASHA UP.</p><div class="history-filters"><button class="filter-chip active" data-history-filter="all">Всё время</button><button class="filter-chip" data-history-filter="30">30 дней</button></div><div id="historySummary" class="history-summary"></div><div id="historyRows" class="tab-content-list"></div>'],
    programs:["Программы",'<p class="muted">Доступные и купленные программы SASHA UP.</p><div id="programRows" class="tab-content-list"></div>'],
    profile:["Профиль",'<p class="muted">Заполни основные данные — они помогут точнее подбирать нагрузку и отслеживать изменения.</p><div class="profile-form"><label>Моя цель<select id="profileGoal"><option value="">Выбери цель</option><option>Похудение</option><option>Набор мышечной массы</option><option>Сила и выносливость</option><option>Поддержание формы</option><option>Общее здоровье</option></select></label><label>Опыт тренировок<select id="profileExperience"><option value="">Выбери опыт</option><option>Новичок</option><option>До 1 года</option><option>1–3 года</option><option>3+ лет</option></select></label><label>Где тренируюсь<select id="profilePlace"><option value="">Выбери место</option><option>Тренажёрный зал</option><option>Дома</option><option>Уличная площадка</option><option>Зал и дом</option></select></label><label>Удобные дни<input id="profileDays" maxlength="120" placeholder="Например: Пн, Ср, Пт"></label><label>Заметка о себе<textarea id="profileNotes" rows="3" maxlength="1000" placeholder="Ограничения, предпочтения, что важно учесть…"></textarea></label><button class="primary full" id="saveProfile">Сохранить профиль</button><p class="muted" id="profileStatus"></p></div><div class="profile-measurements"><div class="section-heading"><div><p class="eyebrow">ДИНАМИКА</p><h3>Параметры тела</h3></div></div><p class="muted">Записывай вес и при желании рост. Измерения видны только в твоём профиле.</p><div class="measurement-inputs"><label>Вес, кг<input id="measureWeight" type="number" min="25" max="350" step="0.1" placeholder="Например, 78.5"></label><label>Рост, см<input id="measureHeight" type="number" min="100" max="250" step="0.5" placeholder="Необязательно"></label></div><button class="secondary full" id="saveMeasurement">Добавить измерение</button><p id="measurementStatus" class="muted"></p><div id="measurementHistory" class="measurement-history"></div></div>'],
    notifications:["Уведомления",'<p class="muted">Выбери, какие напоминания хочешь получать в Telegram.</p>'+["Тренировки","Достижения","Привычки","Сообщения"].map((x,i)=>'<label class="setting-row"><span>'+x+'<small>Настройка категории уведомлений</small></span><input type="checkbox" data-notification="'+["training","achievements","habits","messages"][i]+'" checked></label>').join("")+'<button class="primary full" id="saveNotifications">Сохранить настройки</button><p id="notificationStatus" class="muted"></p>']
  };
  title.textContent=views[tab][0];content.innerHTML=views[tab][1];
  if(tab==="builder")loadWorkoutBuilder();
  if(tab==="templates")loadWorkoutTemplates();
  if(tab==="library")loadExerciseLibrary();
  if(tab==="history")loadHistory();
  if(tab==="profile")loadProfile();
  if(tab==="programs")loadPrograms();
  if(tab==="notifications")loadNotificationSettings();
}




const CUSTOM_PLANS_KEY="sasha_up_custom_workout_plans_v1";
let builderDraft=[];
function readCustomPlans(){
 try{
  const value=JSON.parse(localStorage.getItem(CUSTOM_PLANS_KEY)||"[]");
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
 target.querySelectorAll("[data-edit-plan]").forEach(b=>b.addEventListener("click",()=>{const p=readCustomPlans().find(x=>x.id===b.dataset.editPlan);if(!p)return;$("builderName").value=p.name;builderDraft=p.exercises.map(x=>({...x}));$("builderStatus").textContent="План загружен для редактирования. Нажми «Сохранить мой план», чтобы обновить его.";renderBuilderDraft();$("builderName").scrollIntoView({behavior:"smooth",block:"center"});}));
 target.querySelectorAll("[data-delete-plan]").forEach(b=>b.addEventListener("click",()=>{if(!confirm("Удалить этот план?"))return;if(!writeCustomPlans(readCustomPlans().filter(x=>x.id!==b.dataset.deletePlan))){alert("Не удалось удалить план: хранилище браузера недоступно.");return;}renderSavedWorkoutPlans();}));
}
function loadWorkoutBuilder(){
 builderDraft=[];const select=$("builderExercise");
 select.innerHTML='<option value="">Выбери упражнение</option>'+EXERCISE_LIBRARY.map((x,i)=>'<option value="'+i+'">'+escapeHtml(x.group+" · "+x.name)+'</option>').join("");
 $("builderAdd").addEventListener("click",()=>{const i=Number(select.value);if(select.value===""||!EXERCISE_LIBRARY[i])return;const x=EXERCISE_LIBRARY[i];builderDraft.push({name:x.name,sets:3,reps:"10–12",unit:"",rest:90,raw:x.name});select.value="";renderBuilderDraft();});
 $("builderSave").addEventListener("click",()=>{const name=$("builderName").value.trim();if(!name){$("builderStatus").textContent="Дай тренировке название.";return;}if(!builderDraft.length){$("builderStatus").textContent="Добавь хотя бы одно упражнение.";return;}
 const plans=readCustomPlans(),existing=plans.find(p=>p.name===name);const id=existing?.id||("custom-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7));const next={id,name,exercises:builderDraft.map(x=>({...x})),updated_at:new Date().toISOString()};const updated=existing?plans.map(p=>p.id===id?next:p):[next,...plans];if(!writeCustomPlans(updated)){$("builderStatus").textContent="Не удалось сохранить план: разреши хранение данных в браузере и попробуй снова.";return;}$("builderStatus").textContent="План сохранён на этом устройстве.";renderSavedWorkoutPlans();});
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

const FAVORITE_EXERCISES_KEY="sasha_up_favorite_exercises_v1";
function readFavoriteExercises(){
  try{
    const saved=JSON.parse(localStorage.getItem(FAVORITE_EXERCISES_KEY)||"[]");
    if(!Array.isArray(saved))return [];
    const validNames=new Set(EXERCISE_LIBRARY.map(item=>item.name));
    return [...new Set(saved.filter(name=>typeof name==="string"&&validNames.has(name)))];
  }catch(error){console.warn("Could not read favorite exercises:",error);return [];}
}
function writeFavoriteExercises(names){
  try{localStorage.setItem(FAVORITE_EXERCISES_KEY,JSON.stringify(names));return true;}
  catch(error){console.warn("Could not save favorite exercises:",error);return false;}
}
function renderMuscleMap(group){
  const back=group==="Спина";
  const cardio=group==="Кардио";
  const highlights={
    "Грудь":'<path d="M37 31 Q49 27 49 43 Q45 48 36 44 Q30 40 37 31Z"/><path d="M51 43 Q51 27 63 31 Q70 40 64 44 Q55 48 51 43Z"/>',
    "Спина":'<path d="M37 28 Q27 31 30 47 L42 58 L48 48 L48 31Z"/><path d="M63 28 Q73 31 70 47 L58 58 L52 48 L52 31Z"/>',
    "Ноги":'<path d="M39 66 Q48 66 48 77 L46 91 L39 91 L35 78Z"/><path d="M52 77 Q52 66 61 66 L65 78 L61 91 L54 91Z"/>',
    "Плечи":'<circle cx="31" cy="31" r="7"/><circle cx="69" cy="31" r="7"/>',
    "Руки":'<path d="M27 37 Q20 42 23 54 L29 58 Q34 49 34 41Z"/><path d="M73 37 Q80 42 77 54 L71 58 Q66 49 66 41Z"/>',
    "Кор":'<rect x="43" y="46" width="6" height="8" rx="2"/><rect x="51" y="46" width="6" height="8" rx="2"/><rect x="43" y="56" width="6" height="8" rx="2"/><rect x="51" y="56" width="6" height="8" rx="2"/><rect x="43" y="66" width="6" height="7" rx="2"/><rect x="51" y="66" width="6" height="7" rx="2"/>'
  };
  const body='<circle class="muscle-body" cx="50" cy="10" r="7"/><path class="muscle-body" d="M44 18 L56 18 L59 25 Q68 27 67 43 L62 69 L57 69 L56 52 L55 74 L61 104 L53 105 L49 77 L46 105 L38 104 L44 74 L45 52 L43 69 L38 69 L33 43 Q32 27 41 25Z"/><path class="muscle-body" d="M39 27 Q32 27 29 38 L21 57 L26 60 L39 43 M61 27 Q68 27 71 38 L79 57 L74 60 L61 43"/>';
  const cardioIcon='<path class="cardio-heart" d="M50 78 C42 70 24 57 29 43 C33 31 46 32 50 42 C55 31 68 31 72 43 C77 57 58 71 50 78Z"/><path class="cardio-pulse" d="M24 55h14l6-11 9 23 7-14h16"/>';
  return '<div class="muscle-map-wrap '+(back?'is-back':'')+(cardio?' is-cardio':'')+'"><svg class="muscle-map" viewBox="0 0 100 112" role="img" aria-label="Условная схема нагрузки: '+escapeHtml(group)+'">'+(cardio?cardioIcon:body+'<g class="muscle-highlight">'+(highlights[group]||"")+'</g>')+'</svg><span><b>'+escapeHtml(group)+'</b><small>'+(cardio?'Кардионагрузка':back?'Вид сзади · основные мышцы':'Вид спереди · основные мышцы')+'</small></span></div>';
}
function renderMotionGuide(item){
  const name=item.name.toLocaleLowerCase("ru");
  let type="press",direction="вверх";
  if(/тяга/.test(name)){type="pull";direction="к корпусу";}
  else if(/присед|жим ногами/.test(name)){type="squat";direction="вверх";}
  else if(/румынская|ягодичный мост/.test(name)){type="hinge";direction="тазом вперёд";}
  else if(/махи/.test(name)){type="raise";direction="в стороны";}
  else if(/бицепс|разгибание рук/.test(name)){type="curl";direction="сгибай / разгибай";}
  else if(/планка|скручивания/.test(name)){type="core";direction="держи корпус";}
  else if(item.group==="Кардио"){type="cardio";direction="ровный ритм";}
  else if(/отжимания/.test(name)){type="pushup";direction="от пола";}
  else if(item.group==="Плечи"&&/жим/.test(name)){type="overhead";direction="над головой";}
  else if(/велотренажёр/.test(name)){type="bike";direction="ровное вращение";}
  const poses={
    press:[
      '<path d="M12 38h48M18 33v10M54 33v10M24 28l24 0" class="guide-equipment"/><circle cx="23" cy="21" r="4" class="guide-person"/><path d="M27 24l15 4 9-7M38 27l-7-8" class="guide-person"/>',
      '<path d="M12 38h48M18 33v10M54 33v10M24 17h24" class="guide-equipment"/><circle cx="23" cy="21" r="4" class="guide-person"/><path d="M27 24l15-3 9-3M38 21l-7-8" class="guide-person"/><path d="M47 29V13m-4 4 4-4 4 4" class="guide-arrow"/>',
      '<path d="M12 38h48M18 33v10M54 33v10M24 28h24" class="guide-equipment"/><circle cx="23" cy="21" r="4" class="guide-person"/><path d="M27 24l15 4 9-7M38 27l-7-8" class="guide-person"/>'
    ],
    pull:[
      '<path d="M15 43h42M23 43V25M50 43V25M23 25h27" class="guide-equipment"/><circle cx="35" cy="12" r="4" class="guide-person"/><path d="M35 16v13m0-7-9 9m9-9 9 9" class="guide-person"/>',
      '<path d="M15 43h42M23 43V25M50 43V25M23 25h27" class="guide-equipment"/><circle cx="35" cy="12" r="4" class="guide-person"/><path d="M35 16v13m0-7-5-3m5 3 5-3M25 14h20" class="guide-person"/><path d="M35 4v9m-4-4 4 4 4-4" class="guide-arrow"/>',
      '<path d="M15 43h42M23 43V25M50 43V25M23 25h27" class="guide-equipment"/><circle cx="35" cy="12" r="4" class="guide-person"/><path d="M35 16v13m0-7-9 9m9-9 9 9" class="guide-person"/>'
    ],
    squat:[
      '<circle cx="31" cy="9" r="4" class="guide-person"/><path d="M31 13v13l-9 9m9-9 9 9m-9-9-8 9m8-9 9 9" class="guide-person"/><path d="M17 37h30" class="guide-equipment"/>',
      '<circle cx="31" cy="19" r="4" class="guide-person"/><path d="M31 23l-2 8-11 5m11-5 12 4m-12-4-8 9m8-9 11 8" class="guide-person"/><path d="M15 44h34" class="guide-equipment"/><path d="M51 31v-13m-4 4 4-4 4 4" class="guide-arrow"/>',
      '<circle cx="31" cy="9" r="4" class="guide-person"/><path d="M31 13v13l-9 9m9-9 9 9m-9-9-8 9m8-9 9 9" class="guide-person"/><path d="M17 37h30" class="guide-equipment"/>'
    ],
    hinge:[
      '<circle cx="29" cy="11" r="4" class="guide-person"/><path d="M32 15l12 10-7 12m-5-22-9 13-7 11" class="guide-person"/><path d="M14 41h35" class="guide-equipment"/>',
      '<circle cx="25" cy="19" r="4" class="guide-person"/><path d="M29 22l16 2 7 11m-23-13-13 12-1 7" class="guide-person"/><path d="M13 44h38" class="guide-equipment"/><path d="M47 7v13m-4-4 4 4 4-4" class="guide-arrow"/>',
      '<circle cx="29" cy="11" r="4" class="guide-person"/><path d="M32 15l12 10-7 12m-5-22-9 13-7 11" class="guide-person"/><path d="M14 41h35" class="guide-equipment"/>'
    ],
    raise:[
      '<circle cx="35" cy="9" r="4" class="guide-person"/><path d="M35 13v17m0-11-9 10m9-10 9 10m-9 1-7 15m7-15 7 15" class="guide-person"/>',
      '<circle cx="35" cy="9" r="4" class="guide-person"/><path d="M35 13v17m0-11-17-5m17 5 17-5m-17 16-7 15m7-15 7 15" class="guide-person"/><path d="M14 16l5-3m-5 3 5 3M56 16l-5-3m5 3-5 3" class="guide-arrow"/>',
      '<circle cx="35" cy="9" r="4" class="guide-person"/><path d="M35 13v17m0-11-9 10m9-10 9 10m-9 1-7 15m7-15 7 15" class="guide-person"/>'
    ],
    curl:[
      '<circle cx="35" cy="9" r="4" class="guide-person"/><path d="M35 13v18m0-11-10 10m10-10 10 10m-10 1-7 15m7-15 7 15" class="guide-person"/>',
      '<circle cx="35" cy="9" r="4" class="guide-person"/><path d="M35 13v18m0-11-9 2-1-10m10 8 9 2 1-10m-10 19-7 15m7-15 7 15" class="guide-person"/><path d="M19 28v-9m-3 4 3-4 3 4M51 28v-9m-3 4 3-4 3 4" class="guide-arrow"/>',
      '<circle cx="35" cy="9" r="4" class="guide-person"/><path d="M35 13v18m0-11-10 10m10-10 10 10m-10 1-7 15m7-15 7 15" class="guide-person"/>'
    ],
    core:[
      '<circle cx="17" cy="24" r="4" class="guide-person"/><path d="M21 27l18 3 12 7m-30-10-6 13m24-10 5 8" class="guide-person"/><path d="M10 44h49" class="guide-equipment"/>',
      '<circle cx="17" cy="24" r="4" class="guide-person"/><path d="M21 27l14-8 15 3m-29 5-6 13m30-18 6 13" class="guide-person"/><path d="M10 44h49" class="guide-equipment"/><path d="M41 6l8 7-8 2" class="guide-arrow"/>',
      '<circle cx="17" cy="24" r="4" class="guide-person"/><path d="M21 27l18 3 12 7m-30-10-6 13m24-10 5 8" class="guide-person"/><path d="M10 44h49" class="guide-equipment"/>'
    ],
    overhead:[
      '<circle cx="35" cy="12" r="4" class="guide-person"/><path d="M35 16v16m0-10-10 8m10-8 10 8m-10 10-7 12m7-12 7 12" class="guide-person"/><path d="M21 21h-5m5 0-3-3m3 3-3 3M49 21h5m-5 0 3-3m-3 3 3 3" class="guide-arrow"/>',
      '<circle cx="35" cy="12" r="4" class="guide-person"/><path d="M35 16v16m0-10-8-10m8 10 8-10m-8 20-7 12m7-12 7 12" class="guide-person"/><path d="M27 10V3m-3 4 3-4 3 4M43 10V3m-3 4 3-4 3 4" class="guide-arrow"/>',
      '<circle cx="35" cy="12" r="4" class="guide-person"/><path d="M35 16v16m0-10-10 8m10-8 10 8m-10 10-7 12m7-12 7 12" class="guide-person"/>'
    ],
    pushup:[
      '<circle cx="17" cy="22" r="4" class="guide-person"/><path d="M21 24l17 4 14 7m-17-6-10 10m10-10 8 11" class="guide-person"/><path d="M9 43h53" class="guide-equipment"/>',
      '<circle cx="17" cy="22" r="4" class="guide-person"/><path d="M21 24l17 4 14 7m-17-6-6 4m6-4 8 11" class="guide-person"/><path d="M9 43h53" class="guide-equipment"/><path d="M44 12v10m-4-4 4 4 4-4" class="guide-arrow"/>',
      '<circle cx="17" cy="22" r="4" class="guide-person"/><path d="M21 24l17 4 14 7m-17-6-10 10m10-10 8 11" class="guide-person"/><path d="M9 43h53" class="guide-equipment"/>'
    ],
    bike:[
      '<circle cx="19" cy="35" r="11" class="guide-equipment"/><circle cx="51" cy="35" r="11" class="guide-equipment"/><path d="M19 35l12-16 9 16H19l8-10h13l11 10M31 19h-7m7 0 5-5" class="guide-equipment"/><circle cx="34" cy="8" r="4" class="guide-person"/><path d="M34 12l-4 8 10 5 5-8" class="guide-person"/>',
      '<circle cx="19" cy="35" r="11" class="guide-equipment"/><circle cx="51" cy="35" r="11" class="guide-equipment"/><path d="M19 35l12-16 9 16H19l8-10h13l11 10M31 19h-7m7 0 5-5" class="guide-equipment"/><circle cx="34" cy="8" r="4" class="guide-person"/><path d="M34 12l-4 8 10 5 5-8" class="guide-person"/><path d="M58 14l4 4-4 4" class="guide-arrow"/>',
      '<circle cx="19" cy="35" r="11" class="guide-equipment"/><circle cx="51" cy="35" r="11" class="guide-equipment"/><path d="M19 35l12-16 9 16H19l8-10h13l11 10M31 19h-7m7 0 5-5" class="guide-equipment"/><circle cx="34" cy="8" r="4" class="guide-person"/><path d="M34 12l-4 8 10 5 5-8" class="guide-person"/>'
    ],
    cardio:[
      '<circle cx="35" cy="9" r="4" class="guide-person"/><path d="M35 13l-5 13 10 7m-10-7-9 8m9-8-4 14m4-14 11 13" class="guide-person"/>',
      '<circle cx="35" cy="9" r="4" class="guide-person"/><path d="M35 13l-5 13 10 7m-10-7-12 3m12-3-7 15m7-15 14 9" class="guide-person"/><path d="M13 12l5-4m-5 4 6 2M55 12l-5-4m5 4-6 2" class="guide-arrow"/>',
      '<circle cx="35" cy="9" r="4" class="guide-person"/><path d="M35 13l-5 13 10 7m-10-7-9 8m9-8-4 14m4-14 11 13" class="guide-person"/>'
    ]
  };
  const phases=["Исходное","Движение","Завершение"],notes={
    press:["Зафиксируй корпус и положение плеч.","Двигай вес плавно, без рывка.","Вернись под контроль, не бросай вес."],
    pull:["Сохрани устойчивую посадку или наклон.","Веди локти по траектории к корпусу.","Медленно верни снаряд в исходное положение."],
    squat:["Стопы устойчиво, корпус собран.","Сгибай таз и колени в контролируемой амплитуде.","Поднимись без резкого выпрямления коленей."],
    hinge:["Сохрани нейтральное положение спины.","Отведи таз назад или выполни движение тазом.","Вернись в стойку без переразгибания поясницы."],
    raise:["Плечи опущены, локти слегка согнуты.","Поднимай руки по контролируемой дуге.","Опускай медленно, не бросай гантели."],
    curl:["Локти рядом с корпусом, кисти нейтральны.","Сгибай или разгибай руки без раскачки.","Вернись плавно, сохраняя контроль."],
    core:["Займи устойчивое положение и напряги корпус.","Дыши ровно, удерживая контролируемое движение.","Остановись до потери техники."],
    cardio:["Начни с комфортного темпа.","Поддерживай ровный ритм и дыхание.","Постепенно снизь темп для заминки."],
    overhead:["Сядь устойчиво, гантели у плеч.","Выжимай вверх без сильного прогиба в пояснице.","Опускай к плечам плавно и подконтрольно."],
    pushup:["Прими упор лёжа, тело держи прямой линией.","Сгибай локти и опускай грудь под контролем.","Оттолкнись от пола без провисания таза."],
    bike:["Настрой сиденье и начни с лёгкого сопротивления.","Крути педали в ровном ритме.","Снизь сопротивление и спокойно заверши работу."]
  };
  return '<div class="exercise-motion-guide" aria-label="Схема движения: '+escapeHtml(item.name)+'"><div class="motion-guide-head"><b>Как выглядит движение</b><span>'+escapeHtml(direction)+'</span></div><div class="motion-guide-steps">'+phases.map((phase,index)=>'<div class="motion-step"><svg viewBox="0 0 70 52" role="img" aria-label="'+phase+'">'+poses[type][index]+'</svg><b>'+phase+'</b><small>'+notes[type][index]+'</small></div>').join("")+'</div><p class="motion-guide-note">Схема условная: выполняй упражнение в комфортной амплитуде и ориентируйся на описание техники ниже.</p></div>';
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
      return '<article class="exercise-library-card"><div class="exercise-library-top"><span class="library-group">'+escapeHtml(item.group)+'</span><div class="library-card-actions"><span class="library-level">'+escapeHtml(item.level)+'</span><button type="button" class="favorite-toggle '+(isFavorite?'is-favorite':'')+'" data-favorite="'+original+'" aria-label="'+(isFavorite?'Убрать из избранного':'Добавить в избранное')+'" aria-pressed="'+isFavorite+'">'+(isFavorite?'★':'☆')+'</button></div></div><h3>'+escapeHtml(item.name)+'</h3><p class="library-target">'+escapeHtml(item.target)+'</p>'+renderMuscleMap(item.group)+renderMotionGuide(item)+'<div class="library-meta"><span>Оборудование: '+escapeHtml(item.equipment)+'</span></div><details><summary>Техника выполнения</summary><ol>'+item.steps.map(step=>'<li>'+escapeHtml(step)+'</li>').join("")+'</ol><p class="library-mistakes"><b>Обрати внимание:</b> '+escapeHtml(item.mistakes)+'</p></details><button class="secondary full" data-library-use="'+original+'">Выбрать упражнение</button></article>';
    }).join(""):'<div class="empty-state"><strong>'+(activeCategory==="Избранное"?"Избранных упражнений пока нет":"Ничего не найдено")+'</strong><p>'+(activeCategory==="Избранное"?"Отмечай упражнения звёздочкой — они появятся здесь.":"Попробуй другое название или категорию.")+'</p></div>';
    rowsEl.querySelectorAll("[data-favorite]").forEach(button=>button.addEventListener("click",()=>{
      const item=EXERCISE_LIBRARY[Number(button.dataset.favorite)];if(!item)return;
      const current=readFavoriteExercises(),next=current.includes(item.name)?current.filter(name=>name!==item.name):[...current,item.name];
      if(!writeFavoriteExercises(next)){alert("Не удалось сохранить избранное на этом устройстве.");return;}
      render();
    }));
    rowsEl.querySelectorAll("[data-library-use]").forEach(button=>button.addEventListener("click",()=>{
      const item=EXERCISE_LIBRARY[Number(button.dataset.libraryUse)];
      if(!item)return;
      if(!activeSession){$("exerciseSearch").focus();$("tabContent").insertAdjacentHTML("afterbegin",'<p class="library-prompt" id="libraryPrompt">Чтобы добавить упражнение в занятие, сначала начни тренировку на главном экране.</p>');return;}
      $("exercise").value=item.name;$("setNumber").value=1;loadExerciseHistory();$("tabPanel").hidden=true;$("activeWorkout").scrollIntoView({behavior:"smooth"});
    }));
    categoriesEl.querySelectorAll("[data-library-category]").forEach(button=>button.addEventListener("click",()=>{activeCategory=button.dataset.libraryCategory;render();}));
  };
  search.addEventListener("input",render);render();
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
$("closeTab").addEventListener("click",()=>{$("tabPanel").hidden=true;document.querySelectorAll(".bottom-nav-item").forEach(item=>{item.classList.remove("is-active");item.removeAttribute("aria-current");});document.querySelector("[data-bottom-home]")?.classList.add("is-active");document.querySelector("[data-bottom-home]")?.setAttribute("aria-current","page");});
document.querySelectorAll("[data-bottom-tab]").forEach(button=>button.addEventListener("click",()=>{
  document.querySelectorAll(".bottom-nav-item").forEach(item=>{item.classList.remove("is-active");item.removeAttribute("aria-current");});
  button.classList.add("is-active");button.setAttribute("aria-current","page");
  openTab(button.dataset.bottomTab);
  $("tabPanel").scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
}));
document.querySelector("[data-bottom-home]")?.addEventListener("click",()=>{
  document.querySelectorAll(".bottom-nav-item").forEach(item=>{item.classList.remove("is-active");item.removeAttribute("aria-current");});
  document.querySelector("[data-bottom-home]").classList.add("is-active");document.querySelector("[data-bottom-home]").setAttribute("aria-current","page");
  $("tabPanel").hidden=true;
  window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
});
document.querySelector("[data-bottom-workout]")?.addEventListener("click",()=>{
  document.querySelectorAll(".bottom-nav-item").forEach(item=>{item.classList.remove("is-active");item.removeAttribute("aria-current");});
  document.querySelector("[data-bottom-workout]").classList.add("is-active");document.querySelector("[data-bottom-workout]").setAttribute("aria-current","page");
  $("tabPanel").hidden=true;
  (activeSession?$("activeWorkout"):$("startWorkout")?.closest(".section"))?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
});

bootstrap().catch(error=>{setConnection("Нет соединения",false);showError(error.message);});