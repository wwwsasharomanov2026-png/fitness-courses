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
let restDurationSeconds = 90;
let sessionStartedAt = 0;
let elapsedInterval = null;
let plannedExercises = [];
let plannedExerciseIndex = 0;
let plannedDayTitle = "";
let historyCache = [];
let measurements = [];
let exerciseHistoryRequest = 0;
let pendingLibraryExercise = "";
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
  const latestIndex=savedSets.length-1;
  $("setList").innerHTML = savedSets.length ? savedSets.map((set,index)=>'<div class="set-row '+(index===latestIndex?'is-latest':'')+'"><span class="set-row-main"><i>'+(index+1)+'</i><span><strong>'+escapeHtml(set.exercise)+'</strong><small>Подход '+set.set_number+(index===latestIndex?' · последний сохранённый':'')+'</small></span></span><b>'+(set.weight_kg===null?"Без веса":set.weight_kg+" кг")+' × '+set.reps+'</b></div>').join("") : '<p class="muted set-list-empty">Пока нет подходов. Сохрани первый — он появится здесь.</p>';
  updateActiveExerciseGuide();
  updateWorkoutProgress();
}
function updateWorkoutProgress(){
  const card=$("plannedProgress");if(!card)return;
  if(!plannedExercises.length){card.hidden=true;return;}
  const total=plannedExercises.reduce((sum,item)=>sum+Math.max(1,Number(item.sets)||1),0);
  const completed=plannedExercises.reduce((sum,item)=>sum+Math.min(Math.max(1,Number(item.sets)||1),savedSets.filter(set=>set.exercise===item.name).length),0);
  const percent=total?Math.round(completed/total*100):0;
  const current=plannedExercises[plannedExerciseIndex];
  card.hidden=false;
  $("plannedProgressTitle").textContent=plannedDayTitle||"Выполнение плана";
  $("plannedProgressCount").textContent=completed+" / "+total;
  $("plannedProgressDetail").textContent=current?"Сейчас: "+current.name:"Подходы по плану";
  $("plannedProgressPercent").textContent=percent+"%";
  $("plannedProgressFill").style.width=percent+"%";
  $("plannedProgressBar").setAttribute("aria-valuenow",String(percent));
  const next=plannedExercises[plannedExerciseIndex+1],preview=$("nextExercisePreview");
  preview.hidden=!next;
  preview.innerHTML=next?'<span>ДАЛЕЕ</span><b>'+escapeHtml(next.name)+'</b><small>'+Math.max(1,Number(next.sets)||1)+' подход(а/ов) · '+escapeHtml(next.reps||"по плану")+'</small>':"";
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
    $("workoutComplete").hidden = true;
    renderSession();
    if (plannedExercises.length) loadPlannedExercise(0);
    if (pendingLibraryExercise) {
      $("exercise").value = pendingLibraryExercise;
      $("setNumber").value = 1;
      $("saveHint").textContent = "Выбрано из библиотеки: " + pendingLibraryExercise + ". Укажи вес и повторения, затем сохрани подход.";
      pendingLibraryExercise = "";
      loadExerciseHistory();
    }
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
function buildWorkoutCompletionSummary(){
  const rows=Array.isArray(savedSets)?savedSets.slice():[];
  const byExercise=new Map();
  let volume=0,weightedSets=0;
  for(const row of rows){
    const name=String(row.exercise||"Упражнение");
    byExercise.set(name,(byExercise.get(name)||0)+1);
    const weight=row.weight_kg===null||row.weight_kg===undefined?null:Number(row.weight_kg);
    const reps=Number(row.reps||0);
    if(weight!==null&&Number.isFinite(weight)&&weight>=0&&Number.isFinite(reps)&&reps>0){volume+=weight*reps;weightedSets++;}
  }
  const started=Date.parse(activeSession?.started_at||"");
  const durationSeconds=Number.isFinite(started)?Math.max(0,Math.floor((Date.now()-started)/1000)):0;
  return {title:activeSession?.program_name||"Тренировка",rows,exerciseCount:byExercise.size,setCount:rows.length,volume,weightedSets,durationSeconds,exercises:[...byExercise.entries()]};
}
function renderWorkoutCompletion(summary){
  const panel=$("workoutComplete");
  if(!panel)return;
  $("completionSubtitle").textContent=summary.rows.length
    ? "Занятие сохранено. Посмотри на объём работы и зафиксируй свой результат."
    : "Занятие завершено. В следующий раз добавь упражнения и сохрани подходы — они появятся в итогах.";
  const volumeLabel=summary.weightedSets?Math.round(summary.volume).toLocaleString("ru-RU")+" кг":"—";
  $("completionMetrics").innerHTML=[
    ["Время",formatTime(summary.durationSeconds)],
    ["Подходы",String(summary.setCount)],
    ["Упражнения",String(summary.exerciseCount)],
    ["Объём с указанным весом",volumeLabel]
  ].map(([label,value])=>'<div><small>'+escapeHtml(label)+'</small><strong>'+escapeHtml(value)+'</strong></div>').join("");
  $("completionExercises").innerHTML=summary.exercises.length
    ?summary.exercises.map(([name,count])=>'<div><span>'+escapeHtml(name)+'</span><b>'+count+' '+(count===1?"подход":count>=2&&count<=4?"подхода":"подходов")+'</b></div>').join("")
    :'<p class="muted">Нет сохранённых подходов.</p>';
  panel.hidden=false;
  panel.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
}
async function finishWorkout() {
  if(!activeSession)return;
  if(pendingSet){$("saveHint").textContent="Сначала повтори сохранение последнего подхода и дождись подтверждения. После этого можно завершить тренировку.";return;}
  const confirmed=await (tg.showConfirm?new Promise(resolve=>tg.showConfirm("Завершить тренировку? Все сохранённые подходы останутся в дневнике.",resolve)):Promise.resolve(confirm("Завершить тренировку? Все сохранённые подходы останутся в дневнике.")));
  if(!confirmed)return;
  const button=$("finishWorkout");button.disabled=true;button.textContent="Завершаем…";
  const summary=buildWorkoutCompletionSummary();
  try{
    await api("finish_workout",{session_id:activeSession.id});
    hapticFeedback("success");
    activeSession=null;savedSets=[];plannedExercises=[];plannedExerciseIndex=0;plannedDayTitle="";
    $("plannedExerciseNav").hidden=true;$("plannedProgress").hidden=true;$("activeMusclePanel").hidden=true;
    stopRest();renderSession();
    $("sessionDescription").textContent="Занятие завершено. Отличная работа — прогресс сохранён.";
    $("activeWorkout").hidden=true;
    renderWorkoutCompletion(summary);
    try{
      const data=await api("bootstrap");
      $("statSessions").textContent=data.stats?.sessions??"—";
      $("statSets").textContent=data.stats?.sets??"—";
    }catch(refreshError){console.warn("Workout saved, but dashboard stats refresh failed:",refreshError);}
  }catch(error){alert("Не удалось завершить тренировку: "+error.message);}
  finally{button.disabled=false;button.textContent="Завершить тренировку";}
}
function startRest(seconds=restDurationSeconds){stopRest();restDurationSeconds=Math.max(1,Number(seconds)||90);restDeadline=Date.now()+restDurationSeconds*1000;tickRest();restInterval=setInterval(tickRest,250);}
function tickRest(){const remaining=Math.max(0,Math.ceil((restDeadline-Date.now())/1000));$("restDisplay").textContent=formatTime(remaining);const progress=restDurationSeconds?Math.min(1,Math.max(0,1-remaining/restDurationSeconds)):0;$("restClock")?.style.setProperty("--rest-progress",(progress*360)+"deg");if(remaining===0)stopRest();}
function stopRest(){if(restInterval)clearInterval(restInterval);restInterval=null;restDeadline=0;}
function openTab(tab){
  const panel=$("tabPanel"),title=$("tabTitle"),content=$("tabContent");panel.hidden=false;
  document.querySelectorAll(".bottom-nav-item").forEach(item=>{item.classList.remove("is-active");item.removeAttribute("aria-current");});
  const matchingNav=document.querySelector('[data-bottom-tab="'+tab+'"]');
  if(matchingNav){matchingNav.classList.add("is-active");matchingNav.setAttribute("aria-current","page");}
  const views={
    builder:["Конструктор тренировок",'<p class="muted">Собери свой план из упражнений SASHA UP. Настройки сохраняются на этом устройстве.</p><div class="builder-create"><input id="builderName" maxlength="60" placeholder="Название тренировки, например: Спина + бицепс"><div class="builder-add-row"><select id="builderExercise"><option value="">Выбери упражнение</option></select><button class="secondary" id="builderAdd">Добавить</button></div><div id="builderExerciseRows" class="builder-exercise-list"></div><button class="primary full" id="builderSave">Сохранить мой план</button><p id="builderStatus" class="muted"></p></div><div class="section-heading builder-heading"><h3>Сохранённые планы</h3></div><div id="savedWorkoutPlans" class="saved-workout-plans"></div>'],
    templates:["Шаблоны тренировок",'<p class="muted">Готовые варианты занятий. Это основа, которую можно адаптировать под свой уровень и самочувствие.</p><div id="workoutTemplateRows" class="workout-template-list"></div>'],
    library:["Библиотека упражнений",'<p class="muted">Подсказки по технике, мышцам и оборудованию. Выбирай упражнение под свой уровень.</p><div class="library-overview"><div><span class="library-overview-icon">✦</span><strong id="libraryTotal">19</strong><small>упражнений в базе</small></div><div><span class="library-overview-icon">◎</span><strong id="libraryVisible">19</strong><small>показано сейчас</small></div><div><span class="library-overview-icon">★</span><strong id="libraryFavorites">0</strong><small>в избранном</small></div></div><div class="library-tools"><input id="exerciseSearch" type="search" placeholder="Найти упражнение или мышцу…"><div id="libraryCategories" class="library-categories"></div></div><div id="exerciseLibraryRows" class="exercise-library-list"></div>'],
    history:["Дневник",'<div class="history-intro"><span class="eyebrow">ТВОЯ ДИНАМИКА</span><p>Здесь собраны завершённые тренировки, нагрузка и лучшие сохранённые показатели. Все цифры — из твоего дневника.</p></div><div class="history-filters" role="group" aria-label="Период дневника"><button class="filter-chip active" data-history-filter="all" aria-pressed="true">Всё время</button><button class="filter-chip" data-history-filter="90" aria-pressed="false">90 дней</button><button class="filter-chip" data-history-filter="30" aria-pressed="false">30 дней</button><button class="filter-chip" data-history-filter="7" aria-pressed="false">7 дней</button></div><div id="historySummary" class="history-summary"></div><section class="history-trend-card"><div class="history-section-head"><div><span class="eyebrow">НАГРУЗКА</span><h3>Последние 6 недель</h3></div><small>Объём, кг</small></div><div id="historyTrend" class="history-trend" role="img" aria-label="Объём тренировок по неделям"></div></section><section class="history-records-card"><div class="history-section-head"><div><span class="eyebrow">ТВОИ ПОКАЗАТЕЛИ</span><h3>Лучший сохранённый вес</h3></div></div><div id="historyRecords" class="history-records"></div></section><div class="history-list-head"><div><span class="eyebrow">ИСТОРИЯ</span><h3>Завершённые тренировки</h3></div><small id="historyCount"></small></div><div id="historyRows" class="tab-content-list"></div>'],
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
  const zones={
    "Грудь":'<ellipse cx="50" cy="48" rx="14" ry="7"/>',
    "Спина":'<ellipse cx="50" cy="45" rx="13" ry="10"/>',
    "Ноги":'<ellipse cx="42" cy="83" rx="6" ry="13"/><ellipse cx="58" cy="83" rx="6" ry="13"/>',
    "Плечи":'<circle cx="32" cy="37" r="6"/><circle cx="68" cy="37" r="6"/>',
    "Руки":'<ellipse cx="25" cy="56" rx="5" ry="12"/><ellipse cx="75" cy="56" rx="5" ry="12"/>',
    "Кор":'<ellipse cx="50" cy="62" rx="10" ry="12"/>',
    "Кардио":'<path d="M50 54 C39 44 31 57 50 72 C69 57 61 44 50 54Z"/>'
  };
  return '<div class="muscle-map-wrap"><svg class="muscle-map" viewBox="0 0 100 112" role="img" aria-label="Схематичная зона нагрузки: '+escapeHtml(group)+'"><circle class="muscle-body" cx="50" cy="12" r="8"/><path class="muscle-body" d="M39 25 Q50 21 61 25 L66 56 L60 70 L58 103 L51 103 L50 75 L49 103 L42 103 L40 70 L34 56Z"/><path class="muscle-body" d="M39 27 L24 55 L28 59 L43 39 M61 27 L76 55 L72 59 L57 39" /><g class="muscle-highlight">'+(zones[group]||"")+'</g></svg><span><b>ОСНОВНАЯ ЗОНА</b><small>Схема целевых мышц</small></span></div>';
}
function updateActiveExerciseGuide(){
  const panel=$("activeMusclePanel");
  if(!panel)return;
  const name=$("exercise").value.trim().toLocaleLowerCase("ru");
  const item=EXERCISE_LIBRARY.find(entry=>entry.name.toLocaleLowerCase("ru")===name);
  if(!item){panel.hidden=true;panel.innerHTML="";return;}
  const count=savedSets.filter(set=>set.exercise===item.name).length;
  panel.hidden=false;
  panel.innerHTML='<div class="active-muscle-heading"><span class="eyebrow">ФОКУС УПРАЖНЕНИЯ</span><b>'+escapeHtml(item.group)+'</b></div>'+renderMuscleMap(item.group)+'<p class="active-muscle-target">'+escapeHtml(item.target)+'</p><div class="active-muscle-footer"><span>Сохранено подходов</span><strong>'+count+'</strong></div>';
}
function loadExerciseLibrary(){
  const categories=["Все","Избранное","Грудь","Спина","Ноги","Плечи","Руки","Кор","Кардио"];
  let activeCategory="Все";
  const categoriesEl=$("libraryCategories"),rowsEl=$("exerciseLibraryRows"),search=$("exerciseSearch");
  const totalEl=$("libraryTotal"),visibleEl=$("libraryVisible"),favoritesEl=$("libraryFavorites");
  if(totalEl)totalEl.textContent=EXERCISE_LIBRARY.length;
  const render=()=>{
    const favorites=readFavoriteExercises();
    categoriesEl.innerHTML=categories.map(category=>'<button class="filter-chip '+(activeCategory===category?'active':'')+'" data-library-category="'+escapeHtml(category)+'">'+(category==="Избранное"?"★ ":"")+escapeHtml(category)+(category==="Избранное"?' <span class="favorite-count">'+favorites.length+'</span>':"")+'</button>').join("");
    const query=search.value.trim().toLocaleLowerCase("ru");
    const filtered=EXERCISE_LIBRARY.filter(item=>(activeCategory==="Все"||(activeCategory==="Избранное"?favorites.includes(item.name):item.group===activeCategory))&&[item.name,item.group,item.equipment,item.target].join(" ").toLocaleLowerCase("ru").includes(query));
    if(visibleEl)visibleEl.textContent=filtered.length;
    if(favoritesEl)favoritesEl.textContent=favorites.length;
    rowsEl.innerHTML=filtered.length?filtered.map(item=>{
      const original=EXERCISE_LIBRARY.indexOf(item),isFavorite=favorites.includes(item.name);
      return '<article class="exercise-library-card" data-exercise-group="'+escapeHtml(item.group)+'"><div class="exercise-library-top"><span class="library-group">'+escapeHtml(item.group)+'</span><div class="library-card-actions"><span class="library-level">'+escapeHtml(item.level)+'</span><button type="button" class="favorite-toggle '+(isFavorite?'is-favorite':'')+'" data-favorite="'+original+'" aria-label="'+(isFavorite?'Убрать из избранного':'Добавить в избранное')+'" aria-pressed="'+isFavorite+'">'+(isFavorite?'★':'☆')+'</button></div></div><div class="library-card-heading"><span class="library-card-index">EXERCISE / '+String(original+1).padStart(2,"0")+'</span><h3>'+escapeHtml(item.name)+'</h3></div><p class="library-target">'+escapeHtml(item.target)+'</p>'+renderMuscleMap(item.group)+'<div class="library-meta"><span class="library-equipment-icon">⌁</span><span>Оборудование: '+escapeHtml(item.equipment)+'</span></div><details class="technique-details"><summary><span>Техника выполнения</span><small>'+item.steps.length+' шага</small></summary><ol>'+item.steps.map(step=>'<li>'+escapeHtml(step)+'</li>').join("")+'</ol><p class="library-mistakes"><b>Обрати внимание:</b> '+escapeHtml(item.mistakes)+'</p></details><button class="secondary full" data-library-use="'+original+'">Выбрать упражнение <span aria-hidden="true">→</span></button></article>';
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
      if(!activeSession){pendingLibraryExercise=item.name;$("libraryPrompt")?.remove();$("tabContent").insertAdjacentHTML("afterbegin",'<div class="library-prompt" id="libraryPrompt" role="status"><div><b>Упражнение выбрано</b><span>'+escapeHtml(item.name)+'</span><small>Начни тренировку — упражнение уже будет подставлено в форму.</small></div><button type="button" class="primary" data-library-start-workout>Начать тренировку →</button></div>');$("libraryPrompt").scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"nearest"});$("libraryPrompt").querySelector("[data-library-start-workout]").addEventListener("click",()=>{$("tabPanel").hidden=true;$("startWorkout").scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"});$("startWorkout").focus();});return;}
      $("exercise").value=item.name;$("setNumber").value=1;loadExerciseHistory();$("saveHint").textContent="Выбрано из библиотеки: "+item.name+". Укажи вес и повторения, затем сохрани подход.";hapticFeedback("light");$("tabPanel").hidden=true;$("activeWorkout").scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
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
function getHistoryDate(value){
  if(!value)return null;
  const date=new Date(String(value).slice(0,10)+"T12:00:00");
  return Number.isNaN(date.getTime())?null:date;
}
function getWeekStart(date){
  const day=new Date(date.getFullYear(),date.getMonth(),date.getDate());
  day.setDate(day.getDate()-((day.getDay()+6)%7));
  return day;
}
function renderHistoryTrend(){
  const target=$("historyTrend");if(!target)return;
  const current=getWeekStart(new Date()),weeks=[];
  for(let offset=5;offset>=0;offset--){
    const start=new Date(current);start.setDate(start.getDate()-offset*7);
    const end=new Date(start);end.setDate(end.getDate()+7);
    const volume=historyCache.reduce((sum,session)=>{
      const date=getHistoryDate(session.workout_date);
      return date&&date>=start&&date<end?sum+Math.max(0,Number(session.volume_kg)||0):sum;
    },0);
    weeks.push({start,volume});
  }
  const max=Math.max(0,...weeks.map(x=>x.volume));
  target.innerHTML=weeks.map(week=>{
    const height=max?Math.max(5,week.volume/max*100):4;
    const label=week.start.toLocaleDateString("ru-RU",{day:"numeric",month:"short"});
    const value=week.volume?Math.round(week.volume).toLocaleString("ru-RU")+" кг":"Нет данных";
    return '<div class="history-week-bar" title="'+escapeHtml(label+": "+value)+'"><div class="history-week-track"><span style="height:'+height+'%"></span></div><b>'+(week.volume?Math.round(week.volume).toLocaleString("ru-RU"):"—")+'</b><small>'+escapeHtml(label)+'</small></div>';
  }).join("");
  target.setAttribute("aria-label","Недельный объём за последние шесть недель: "+weeks.map(x=>Math.round(x.volume)+" килограммов").join(", "));
}
function renderHistoryRecords(){
  const target=$("historyRecords");if(!target)return;
  const best=new Map();
  historyCache.forEach(session=>(Array.isArray(session.exercises)?session.exercises:[]).forEach(item=>{
    const weight=Number(item.best_weight_kg);
    if(!item.exercise||!Number.isFinite(weight)||weight<=0)return;
    const current=best.get(item.exercise);
    if(!current||weight>current.weight)best.set(item.exercise,{weight,date:session.workout_date});
  }));
  const rows=[...best.entries()].sort((a,b)=>b[1].weight-a[1].weight).slice(0,4);
  target.innerHTML=rows.length?rows.map(([name,record],index)=>'<div class="history-record"><span class="history-record-rank">'+String(index+1).padStart(2,"0")+'</span><span class="history-record-name"><b>'+escapeHtml(name)+'</b><small>Максимальный сохранённый вес · '+formatHistoryDate(record.date)+'</small></span><strong>'+escapeHtml(String(record.weight).replace(".",","))+' <small>кг</small></strong></div>').join(""):'<div class="history-record-empty">Показатели появятся после сохранения подходов с весом.</div>';
}
function renderHistory(filter="all"){
  const target=$("historyRows"),summary=$("historySummary");
  const days=filter==="all"?0:Number(filter)||0;
  const cutoff=days?Date.now()-days*86400000:0;
  const sessions=historyCache.filter(session=>{
    const date=getHistoryDate(session.workout_date);
    return !days||(date&&date.getTime()+86400000>=cutoff);
  });
  const sets=sessions.reduce((sum,x)=>sum+Math.max(0,Number(x.set_count)||0),0);
  const volume=sessions.reduce((sum,x)=>sum+Math.max(0,Number(x.volume_kg)||0),0);
  const durations=sessions.map(x=>Number(x.duration_minutes)||0).filter(x=>x>0);
  const averageDuration=durations.length?Math.round(durations.reduce((sum,x)=>sum+x,0)/durations.length):0;
  summary.innerHTML=[
    [String(sessions.length),"тренировок"],
    [String(sets),"подходов"],
    [volume?Math.round(volume).toLocaleString("ru-RU")+" кг":"—","объём работы"],
    [averageDuration?averageDuration+" мин":"—","средняя длительность"]
  ].map(([value,label])=>'<div><strong>'+escapeHtml(value)+'</strong><small>'+escapeHtml(label)+'</small></div>').join("");
  $("historyCount").textContent=sessions.length+" занятий";
  if(!sessions.length){target.innerHTML='<div class="empty-state"><strong>За этот период тренировок нет</strong><p>Выбери другой период или начни новую тренировку. Сохранённые занятия появятся здесь автоматически.</p></div>';return;}
  target.innerHTML=sessions.map(x=>{
    const exercises=Array.isArray(x.exercises)?x.exercises:[];
    const details=exercises.map(e=>'<div class="history-exercise"><span><b>'+escapeHtml(e.exercise)+'</b><small>'+Number(e.sets||0)+' подходов · '+Number(e.reps||0)+' повторений</small></span><span class="history-exercise-value">'+(e.best_weight_kg!==null&&e.best_weight_kg!==undefined&&Number(e.best_weight_kg)>0?escapeHtml(e.best_weight_kg)+' кг':'Без веса')+'</span></div>').join("");
    const volume=Number(x.volume_kg)||0;
    return '<details class="history-session"><summary><span class="history-session-main"><b>'+escapeHtml(x.program_name||"Тренировка")+'</b><small>'+formatHistoryDate(x.workout_date)+'</small></span><span class="history-session-meta"><b>'+Number(x.set_count||0)+' подх.</b><small>'+Number(x.duration_minutes||0)+' мин</small></span></summary><div class="history-session-details"><div class="history-metrics"><span>Объём <b>'+(volume?Math.round(volume).toLocaleString("ru-RU")+" кг":"—")+'</b></span><span>Упражнений <b>'+exercises.length+'</b></span></div>'+(details||'<p class="muted">Нет детализации упражнений для этого занятия.</p>')+'</div></details>';
  }).join("");
}
async function loadHistory(){
  const target=$("historyRows");target.innerHTML='<p class="muted">Загружаем дневник…</p>';
  try{
    const data=await api("history");historyCache=Array.isArray(data.sessions)?data.sessions:[];
    renderHistoryTrend();renderHistoryRecords();
    document.querySelectorAll("[data-history-filter]").forEach(button=>button.addEventListener("click",()=>{
      document.querySelectorAll("[data-history-filter]").forEach(item=>{
        const active=item===button;item.classList.toggle("active",active);item.setAttribute("aria-pressed",String(active));
      });
      renderHistory(button.dataset.historyFilter);
    }));
    renderHistory("all");
  }catch(e){target.innerHTML='<div class="empty-state"><strong>Не удалось загрузить дневник</strong><p>'+escapeHtml(e.message)+'</p><button class="secondary" id="retryHistory">Повторить</button></div>';$("retryHistory")?.addEventListener("click",loadHistory);}
}

async function loadPrograms(){
  const target=$("programRows");if(!target)return;target.innerHTML='<p class="muted">Загружаем…</p>';
  try{
    const data=await api("programs");
    target.innerHTML=(data.programs||[]).map(x=>{
      const isActive=!!activeSession&&activeSession.program_slug===x.slug;
      const statusClass=isActive?"is-active":x.owned?"is-owned":"is-available";
      const statusText=isActive?"Активна":x.owned?"Приобретена":"Доступна";
      const accessText=x.owned?"Материалы программы доступны.": "Доступ к тренировкам откроется после покупки и подтверждения оплаты.";
      return '<article class="program-item"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.description||"")+' · '+escapeHtml(x.price)+' '+escapeHtml(x.currency)+'</small><span class="program-status '+statusClass+'">'+statusText+'</span><p class="muted">'+accessText+'</p><button class="secondary full" data-open-program="'+escapeHtml(x.slug)+'">'+(x.owned?'Открыть программу':'Подробнее')+' →</button></article>';
    }).join("")||'<p class="muted">Программы пока не найдены.</p>';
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
  updateActiveExerciseGuide();
  loadExerciseHistory();
  $("setNumber").value = 1;
  $("reps").value = Number((item.reps.match(/\d+/) || [10])[0]);
  $("saveHint").textContent = `План: ${plannedDayTitle} · упражнение ${index + 1} из ${plannedExercises.length} · ${item.sets} подход(а/ов) × ${item.reps || "по плану"} · отдых ${item.rest} с.`;
  restDurationSeconds=Math.max(1,Number(item.rest)||90);$("restDisplay").textContent = formatTime(restDurationSeconds);$("restClock")?.style.setProperty("--rest-progress","0deg");
  $("plannedExerciseNav").hidden = false;
  $("plannedExerciseNav").textContent = index + 1 < plannedExercises.length ? "Следующее упражнение →" : "Последнее упражнение";
  $("plannedExerciseNav").disabled = index + 1 >= plannedExercises.length;
  updateWorkoutProgress();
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
$("exercise").addEventListener("input",updateActiveExerciseGuide);
$("exercise").addEventListener("change",()=>{updateActiveExerciseGuide();loadExerciseHistory();});
$("plannedExerciseNav").addEventListener("click",()=>loadPlannedExercise(plannedExerciseIndex+1));
$("finishWorkout").addEventListener("click",finishWorkout);
$("completionHome").addEventListener("click",()=>{
  $("workoutComplete").hidden=true;
  window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
});
$("restStart").addEventListener("click",startRest);
$("restReset").addEventListener("click",()=>{stopRest();$("restDisplay").textContent=formatTime(restDurationSeconds);$("restClock")?.style.setProperty("--rest-progress","0deg");});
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