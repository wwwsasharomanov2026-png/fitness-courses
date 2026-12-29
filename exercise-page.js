(function(){
"use strict";
const root=document.getElementById("exercisePageRoot");
const catalog=window.FORM_EXERCISE_CATALOG;
const keys=window.FORM_EXERCISE_KEYS;
const visual=window.FORM_EXERCISE_VISUAL;
const videos={"squat":"C_VtOYc6j5c","push":"E--Ls5QtFqI","bridge":"wPM8icPu6H8","row":"WkNuYbWZ8g8","lunge":"sc-dej-TmEs","hinge":"hQgFixeXdZo","bench":"CayG6UYqL8g","inclinePress":"IP4oeKh1Sd4","cableFly":"XNf6TBErGys","pullup":"HRV5YKKaeVw","latPulldown":"JUruRn5Y6Zc","cableRow":"xQNrFHEMhI4","barbellRow":"vT2GjY_Umpw","lateralRaise":"XPPfnSEATJA","militaryPress":"Y0Bxr57uPbk","facePull":"0Po47vvj9g4","plank":"mH5Sfb_KTGg","dead":"g_BYB0R-4Ws","bird":"LaLKNS7mxrk","calf":"K_jsGgztcGU","press":"HzIiNhHhhtA","walk":"z3l-nIMIbPk","treadmillRun":"aKfJJ1TuyE4","bike":"MaI2Y9pLDJc","elliptical":"sHMemwz_HPU","rowingMachine":"4zWu1yuJ0_g","stairClimber":"ST-5lD69XqU","gobletSquat":"Elx2y-Qb1nM","legPress":"p5dCqF7wWUw","machineChestPress":"CIykDiF4sfg","seatedLegCurl":"_2Kd0d-JEUM","dumbbellBench":"SidmT09GXz8","barbellGluteBridge":"Zp26q4BY5HE","legExtension":"4ZDm5EbiFI8","splitSquat":"bwhl_9jN_3o","tricepsPushdown":"03RVTmYUMrU","dumbbellCurl":"avsdF7Wtqj8","seatedCalfRaise":"3ZRe_QpvRPg","hipAbduction":"zlqBk6xFO_8","cableCrunch":"NJQROeaBiVE","hyperextension":"7Z-FQ_yA7uM","farmersWalk":"nqGfgIVteoM","oneArmRow":"AL4AqxZNN0U","squatOrHack":"scs5XcsZuc8","benchOrMachine":"P8Hx90LdGH4","neutralLatPulldown":"kVB6SlEyjQM","legCurlLying":"vl5nUdE9mWM","cardioChoice":"sHMemwz_HPU"};
const videoOptions={};
const groups={
 legs:"Ноги и ягодицы",chest:"Грудь",back:"Спина",
 shoulders:"Плечи и руки",core:"Пресс и корпус",cardio:"Кардио"
};
function escapeHtml(value){
 return String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}
function showError(message){
 root.innerHTML='<div class="exercise-page-error"><h1>Упражнение не найдено</h1><p>'+escapeHtml(message)+'</p><a href="./index.html#exercise-library">Вернуться в библиотеку упражнений</a></div>';
}
const params=new URLSearchParams(window.location.search);
const key=params.get("id");
if(!catalog||!Array.isArray(keys)||typeof visual!=="function"){
 showError("Не удалось загрузить каталог. Обнови страницу чуть позже.");
 return;
}
if(!key||!Object.prototype.hasOwnProperty.call(catalog,key)){
 showError("Проверь ссылку или выбери упражнение в общей библиотеке.");
 return;
}
const item=catalog[key];
const group=groups[item.muscleGroup]||"Упражнения";
const image=visual(key).replace('loading="lazy" decoding="async"','loading="eager" fetchpriority="high" decoding="async"');
const related=keys.filter(other=>other!==key&&catalog[other].muscleGroup===item.muscleGroup).slice(0,3);
const videoOptionsForExercise=item.hasVerifiedVideo?(videoOptions[key]||(videos[key]?[{label:"Смотреть видеодемонстрацию",id:videos[key]}]:[])):[];
const videoId=videoOptionsForExercise[0]?.id||"";
const title=item.name+" — техника выполнения";
document.title=title+" | SASHA ROMANOV × FORM";
const description=(item.instructions||"Подробная техника выполнения упражнения.").slice(0,155);
const muscleLabels={legs:"Ноги и ягодицы",chest:"Грудные мышцы",back:"Мышцы спины",shoulders:"Плечевой пояс и руки",core:"Мышцы корпуса",cardio:"Общая работа тела"};
const muscleNotes={legs:"Область ног и ягодиц.",chest:"Область грудных мышц.",back:"Область мышц спины.",shoulders:"Плечевой пояс и руки.",core:"Область корпуса.",cardio:"Общая работа тела."};
const bodyBase='<circle cx="80" cy="27" r="15" class="body-head"/><path class="body-shape" d="M58 54 Q80 46 102 54 L111 111 L100 139 L96 170 L64 170 L60 139 L49 111 Z M57 61 L36 96 L26 139 Q25 147 32 149 L42 141 L55 105 L65 82 M103 61 L124 96 L134 139 Q135 147 128 149 L118 141 L105 105 L95 82 M64 166 L96 166 L102 221 L96 263 Q92 270 85 266 L80 224 L75 266 Q68 270 64 263 L58 221 Z"/>';
const bodyTargets={legs:'<path class="body-target" d="M60 155 L100 155 L104 221 L96 250 L84 222 L80 180 L76 222 L64 250 L56 221 Z"/>',chest:'<ellipse class="body-target" cx="68" cy="91" rx="14" ry="12"/><ellipse class="body-target" cx="92" cy="91" rx="14" ry="12"/>',back:'<path class="body-target" d="M64 64 Q80 55 96 64 L105 112 Q93 127 80 128 Q67 127 55 112 Z"/>',shoulders:'<ellipse class="body-target" cx="53" cy="69" rx="13" ry="12"/><ellipse class="body-target" cx="107" cy="69" rx="13" ry="12"/>',core:'<path class="body-target" d="M66 103 Q80 98 94 103 L96 151 Q80 160 64 151 Z"/>',cardio:'<path class="body-target" d="M58 54 L102 54 L111 111 L96 170 L64 170 L49 111 Z M64 166 L96 166 L102 221 L96 263 L85 266 L80 224 L75 266 L64 263 L58 221 Z"/>'};
function muscleDiagram(groupKey){
 const svg='<svg viewBox="0 0 160 280" role="img" aria-label="Условная схема тела"><g>'+bodyBase+(bodyTargets[groupKey]||bodyTargets.core)+'</g></svg>';
 return '<section class="exercise-muscle-card"><div class="exercise-muscle-head"><div><span class="exercise-muscle-kicker">АНАТОМИЧЕСКИЙ ОРИЕНТИР</span><h2>Какая область работает</h2></div><span class="exercise-muscle-chip">Основная зона</span></div><div class="exercise-muscle-layout"><div class="exercise-muscle-figure">'+svg+'<span>Выделена основная область</span></div><div class="exercise-muscle-legend"><span class="exercise-muscle-dot"></span><strong>'+escapeHtml(muscleLabels[groupKey]||"Рабочая область")+'</strong><p>'+escapeHtml(muscleNotes[groupKey]||"Общая рабочая область.")+'</p><small>Схема условная: она не показывает точную силу нагрузки на отдельные мышцы.</small></div></div></section>';
}
const amplitudeCues={squat:"Опускайся до глубины, на которой сохраняешь устойчивую стопу и контроль корпуса.",lunge:"Выбирай глубину выпада, при которой сохраняешь равновесие, а колено движется по линии стопы.",hinge:"Отводи таз назад до комфортного натяжения задней поверхности бёдер, не округляя спину.",bridge:"Поднимай таз до комфортной линии корпуса за счёт ягодиц, не переразгибая поясницу.",push:"Опускайся настолько, насколько можешь удержать корпус ровным и плечи в комфортном положении.",bench:"Опускай снаряд подконтрольно, не отбивая его и не провоцируя дискомфорт в плечах.",plank:"Амплитуда здесь не нужна: удерживай стабильную линию тела и прекращай подход, когда положение теряется.",dead:"Уменьши размах руки или ноги, если поясница начинает заметно менять положение."};
const amplitudeFallback={legs:"Выбирай глубину, в которой сохраняются равновесие, опора стоп и контроль корпуса.",chest:"Сохраняй комфортную траекторию плеч и локтей, не увеличивая растяжение через дискомфорт.",back:"Двигайся в диапазоне, где контролируешь лопатки и корпус без рывков.",shoulders:"Не гонись за максимальной высотой или глубиной. Останови движение до дискомфорта.",core:"Выбирай амплитуду, в которой корпус стабилен, а дыхание свободно.",cardio:"Подбирай длину шага и темп так, чтобы сохранять устойчивость и ровное дыхание."};
const amplitudeText=amplitudeCues[key]||amplitudeFallback[item.muscleGroup]||"Работай в комфортном диапазоне, сохраняя контроль.";
const muscleHtml=muscleDiagram(item.muscleGroup);
const trajectoryProfiles={
 squat:{label:"Таз вниз и вверх",detail:"Сгибай колени и тазобедренные суставы под контролем, затем возвращайся в стойку.",path:"M60 45 Q60 57 60 72"},
 push:{label:"Корпус к опоре и от неё",detail:"Сохраняй прямую линию тела: приблизь грудь к опоре и плавно оттолкнись.",path:"M38 52 Q53 58 68 52"},
 bridge:{label:"Таз вверх и вниз",detail:"Поднимай таз за счёт ягодиц, затем медленно возвращай его к полу.",path:"M60 68 Q60 51 60 39"},
 row:{label:"Локоть назад",detail:"Веди локоть к тазу, не разворачивая корпус, затем плавно выпрямляй руку.",path:"M81 47 Q94 43 103 51"},
 hinge:{label:"Таз назад и вперёд",detail:"Отводи таз назад при наклоне и возвращай его вперёд, сохраняя нейтральную спину.",path:"M60 59 Q42 58 30 49"},
 lunge:{label:"Шаг и контролируемое опускание",detail:"Сделай шаг назад, опустись в комфортную глубину и вернись в стойку.",path:"M60 47 Q72 60 79 75"},
 press:{label:"Вес вверх и вниз",detail:"Выжимай вес вверх по контролируемой траектории и опускай без рывка.",path:"M60 42 Q60 24 60 12"},
 raise:{label:"Руки в стороны",detail:"Поднимай руки через стороны до комфортного уровня, не раскачивая корпус.",path:"M60 43 Q79 31 94 25"},
 pull:{label:"Локти вниз / к корпусу",detail:"Веди локти по направлению к бокам или нижним рёбрам, затем контролируй возврат.",path:"M90 18 Q92 39 82 53"},
 static:{label:"Удержание положения",detail:"Это статическое упражнение: удерживай устойчивое положение и спокойно дыши.",path:""},
 dead:{label:"Противоположные рука и нога",detail:"Поочерёдно опускай противоположные руку и ногу, не теряя стабильности корпуса.",path:"M77 54 Q91 69 102 80"},
 bird:{label:"Противоположные рука и нога",detail:"Вытягивай руку и противоположную ногу, сохраняя таз неподвижным.",path:"M78 52 Q96 43 108 34"},
 walk:{label:"Шаг вперёд",detail:"Двигайся ритмично, сохраняя комфортный темп и устойчивость.",path:"M65 70 Q82 65 96 72"},
 bike:{label:"Плавное вращение педалей",detail:"Поддерживай ровное вращение, не раскачивая корпус и не заваливая колени.",path:"M45 73 Q60 53 77 73 Q60 91 45 73"},
 rowMachine:{label:"Ноги — корпус — руки",detail:"Отталкивайся ногами, затем подключай корпус и тяни рукоять к нижним рёбрам.",path:"M38 70 Q58 55 83 48"},
 curl:{label:"Сгибание и разгибание",detail:"Сгибай сустав плавно, затем медленно возвращайся в исходное положение.",path:"M80 53 Q96 44 91 29"},
 crunch:{label:"Рёбра к тазу",detail:"Скручивай грудную клетку к тазу, не тяни движение руками.",path:"M60 43 Q76 54 72 67"},
 extend:{label:"Разгибание под контролем",detail:"Разгибай сустав без рывка и плавно возвращайся, не бросая вес.",path:"M82 61 Q98 69 103 83"},
 abduct:{label:"Колени в стороны и обратно",detail:"Разводи бёдра плавно, затем возвращайся без рывка и раскачивания.",path:"M60 65 Q39 77 28 68"},
 hyper:{label:"Корпус вверх и вниз",detail:"Двигайся за счёт тазобедренных суставов и заканчивай в нейтральной линии.",path:"M60 48 Q74 35 89 29"}
};
const trajectoryKeyMap={
 squat:"squat",gobletSquat:"squat",legPress:"squat",squatOrHack:"squat",splitSquat:"lunge",lunge:"lunge",
 push:"push",bench:"press",inclinePress:"press",machineChestPress:"press",dumbbellBench:"press",benchOrMachine:"press",militaryPress:"press",press:"press",
 bridge:"bridge",barbellGluteBridge:"bridge",
 row:"row",cableRow:"row",barbellRow:"row",oneArmRow:"row",facePull:"row",
 hinge:"hinge",deadlift:"hinge",
 pullup:"pull",latPulldown:"pull",neutralLatPulldown:"pull",
 lateralRaise:"raise",
 plank:"static",dead:"dead",bird:"bird",
 walk:"walk",treadmillRun:"walk",cardioChoice:"walk",farmersWalk:"walk",stairClimber:"walk",
 bike:"bike",elliptical:"walk",rowingMachine:"rowMachine",
 calf:"extend",seatedCalfRaise:"extend",legExtension:"extend",legCurlLying:"curl",seatedLegCurl:"curl",dumbbellCurl:"curl",tricepsPushdown:"extend",
 cableCrunch:"crunch",hyperextension:"hyper",hipAbduction:"abduct",cableFly:"raise"
};
function movementTrajectory(exerciseKey,groupKey,phase){
 const profile=trajectoryProfiles[trajectoryKeyMap[exerciseKey]]||trajectoryProfiles.static;
 const active=phase==="move"&&profile.path;
 const marker='<defs><marker id="trajectoryArrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="none" stroke="#75c5ff" stroke-width="1.3"/></marker></defs>';
 const arrow=active?'<path class="exercise-trajectory-arrow" d="'+profile.path+'" marker-end="url(#trajectoryArrow)"/>':'';
 const runner=active?'<circle class="exercise-trajectory-runner" cx="0" cy="0" r="4.5" style="offset-path:path(\''+profile.path+'\')"/>':'';
 const source=phase==="start"?'<circle class="exercise-trajectory-origin" cx="60" cy="58" r="5"/>':'';
 const figure='<circle class="exercise-trajectory-head" cx="60" cy="17" r="8"/><path class="exercise-trajectory-body" d="M60 27 L60 56 M60 35 L39 48 L28 66 M60 35 L81 48 L92 66 M60 56 L45 83 M60 56 L75 83"/>';
 return '<svg viewBox="0 0 120 100" role="img" aria-label="'+(phase==="move"?"Схема направления движения: ":"Исходное положение: ")+escapeHtml(profile.label)+'">'+marker+figure+arrow+runner+source+'</svg>';
}
const initialTrajectory=trajectoryProfiles[trajectoryKeyMap[key]]||trajectoryProfiles.static;
const movementHtml='<section class="exercise-movement-card" aria-labelledby="movementGuideTitle"><div class="exercise-movement-heading"><div><span class="exercise-muscle-kicker">ПОШАГОВАЯ ДЕМОНСТРАЦИЯ</span><h2 id="movementGuideTitle">Разбери движение по фазам</h2><p>Схема меняется вместе с выбранным этапом.</p></div><div class="exercise-movement-tools"><span class="exercise-movement-count">2 ЭТАПА</span><button class="exercise-motion-toggle" id="exerciseMotionToggle" type="button" aria-pressed="false">Пауза анимации</button></div></div><div class="exercise-trajectory" id="exerciseTrajectory" data-phase="start"><div class="exercise-trajectory-visual">'+movementTrajectory(key,item.muscleGroup,"start")+'</div><div class="exercise-trajectory-copy"><span class="exercise-trajectory-label" id="exerciseTrajectoryLabel">ИСХОДНОЕ ПОЛОЖЕНИЕ</span><strong id="exerciseTrajectoryTitle">'+escapeHtml(initialTrajectory.label)+'</strong><p id="exerciseTrajectoryText">'+escapeHtml(item.startingPosition)+'</p><small>'+escapeHtml(initialTrajectory.detail)+'</small></div></div><div class="exercise-movement-progress" aria-hidden="true"><span class="is-current"></span><span></span></div><div class="exercise-movement-steps"><button class="exercise-movement-step is-active" type="button" data-movement-phase="start" aria-pressed="true"><span class="exercise-movement-visual"><svg viewBox="0 0 120 100" aria-hidden="true"><circle cx="60" cy="17" r="9"/><path d="M60 28 L60 58 M60 37 L39 48 M60 37 L81 48 M60 58 L44 83 M60 58 L76 83"/></svg><span class="exercise-movement-step-index">01</span></span><span class="exercise-movement-step-copy"><strong>Исходное положение</strong><span>'+escapeHtml(item.startingPosition)+'</span></span></button><button class="exercise-movement-step" type="button" data-movement-phase="move" aria-pressed="false"><span class="exercise-movement-visual"><svg viewBox="0 0 120 100" aria-hidden="true"><circle cx="60" cy="17" r="9"/><path d="M60 28 L60 58 M60 37 L39 48 M60 37 L81 48 M60 58 L44 83 M60 58 L76 83"/><path class="movement-arrow" d="M92 68 L108 68 M101 60 L109 68 L101 76"/></svg><span class="exercise-movement-step-index">02</span></span><span class="exercise-movement-step-copy"><strong>Выполнение движения</strong><span>'+escapeHtml(item.instructions)+'</span></span></button></div><div class="exercise-movement-focus" aria-live="polite"><span class="exercise-movement-focus-label">СЕЙЧАС ИЗУЧАЕМ</span><strong id="movementFocusTitle">Исходное положение</strong><p id="movementFocusText">'+escapeHtml(item.startingPosition)+'</p></div><p class="exercise-movement-note">Стрелка показывает общее направление действия, а не точную биомеханику или индивидуальную траекторию. Для сложных вариантов ориентируйся на описание и видеодемонстрацию.</p></section>';

const amplitudeHtml='<section class="exercise-amplitude-card"><div class="exercise-amplitude-number">05</div><div><span class="exercise-muscle-kicker">КОНТРОЛЬ ДВИЖЕНИЯ</span><h2>Твоя рабочая амплитуда</h2><p>'+escapeHtml(amplitudeText)+'</p><ul><li>Не форсируй крайнее положение.</li><li>Сохраняй контроль в обеих фазах.</li><li>При боли или резком дискомфорте остановись.</li></ul></div></section>';


const descriptionMeta=document.querySelector('meta[name="description"]');
if(descriptionMeta)descriptionMeta.setAttribute("content",description);
const breathingHtml=item.breathing?'<section class="exercise-page-section"><h2><span>04</span>Дыхание</h2><p>'+escapeHtml(item.breathing)+'</p></section>':"";
const workoutHint=item.workoutHint
 ?'<section class="exercise-page-section"><h2><span>04</span>Рабочий ориентир</h2><p>'+escapeHtml(item.workoutHint)+'</p></section>'
 :'';
const videoButton=videoOptionsForExercise.length
 ?'<div class="exercise-page-video-options" style="display:grid;gap:8px">'+videoOptionsForExercise.map(option=>'<button class="exercise-page-video-button" type="button" data-exercise-video-id="'+escapeHtml(option.id)+'" data-exercise-video-title="'+escapeHtml(option.label)+'">▶ '+escapeHtml(option.label)+'</button>').join("")+'</div>'
 :'<p class="exercise-page-video-foot">Видео для этого упражнения пока не добавлено. Используй фото, схему движения и пошаговое описание.</p>';
const relatedHtml=related.length
 ?'<section class="exercise-page-related"><h2>Ещё упражнения из этой группы</h2><div class="exercise-page-related-grid">'+related.map(other=>'<a class="exercise-page-related-link" href="./exercise.html?id='+encodeURIComponent(other)+'"><span>'+escapeHtml(catalog[other].name)+'</span><span aria-hidden="true">↗</span></a>').join("")+'</div></section>'
 :'';
root.innerHTML=
 '<nav class="exercise-page-crumb" aria-label="Навигация"><a href="./index.html">Главная</a><span> / </span><a href="./index.html#exercise-library">Библиотека упражнений</a><span> / </span><span>'+escapeHtml(item.name)+'</span></nav>'+
 '<section class="exercise-page-hero"><div><span class="exercise-page-kicker">'+escapeHtml(group)+'</span><h1 class="exercise-page-title">'+escapeHtml(item.name)+'</h1><p class="exercise-page-intro">'+escapeHtml(item.instructions)+'</p><div class="exercise-page-meta"><span>'+escapeHtml(group)+'</span><span>'+(videoId?"Сторонняя демонстрация YouTube":"Текст, фото и схема")+'</span><span>Техника под контролем</span></div></div><div class="exercise-page-hero-visual">'+(image||'<div class="exercise-page-error"><p>Фото для этого упражнения пока не добавлено.</p></div>')+'</div></section>'+
 '<div class="exercise-page-content"><div class="exercise-page-sections">'+
 '<section class="exercise-page-section"><h2><span>01</span>Исходное положение</h2><p>'+escapeHtml(item.startingPosition)+'</p></section>'+
 '<section class="exercise-page-section"><h2><span>02</span>Как выполнять</h2><p>'+escapeHtml(item.instructions)+'</p></section>'+
 muscleHtml+movementHtml+amplitudeHtml+breathingHtml+
 '<section class="exercise-page-section"><h2><span>03</span>Частые ошибки</h2><p>'+escapeHtml(item.commonErrors)+'</p></section>'+(item.adaptations?'<section class="exercise-page-section exercise-page-adaptations"><h2><span>04</span>Адаптация упражнения</h2><div class="exercise-page-adaptation-grid"><div class="exercise-page-adaptation-card"><span class="exercise-page-adaptation-label">Если пока тяжело</span><p>'+escapeHtml(item.adaptations.easier)+'</p></div><div class="exercise-page-adaptation-card"><span class="exercise-page-adaptation-label">Если нет оборудования</span><p>'+escapeHtml(item.adaptations.alternative)+'</p></div></div></section>':'')+
 workoutHint+
 '</div><aside class="exercise-page-aside"><div class="exercise-page-aside-card"><div class="eyebrow">Главный ориентир</div><h3>Сначала контроль, потом нагрузка</h3><p>Выполняй движение плавно, дыши свободно и сохраняй устойчивое положение. Не увеличивай вес, если теряешь контроль над техникой.</p></div><div class="exercise-page-aside-card"><div class="eyebrow">Видео и демонстрация</div><h3>'+(videoId?"Посмотри движение":"Пока без видео")+'</h3><p>'+(videoId?"Это сторонняя демонстрация с YouTube, а не авторская съёмка тренера. Сверяй показанный вариант с описанием на этой странице: техника может отличаться в зависимости от оборудования и индивидуальных особенностей.":"Для этого упражнения сейчас доступно текстовое описание и фото-пример, если он добавлен в каталог.")+'</p>'+videoButton+'</div></aside></div>'+
 relatedHtml+
 '<p class="exercise-page-disclaimer">Материал помогает разобраться в базовых ориентирах, но не заменяет индивидуальную оценку техники. Выбирай вариант и нагрузку по своему уровню. При боли, головокружении или резком дискомфорте остановись.</p>';

const movementButtons=[...root.querySelectorAll("[data-movement-phase]")];
const movementSteps=root.querySelector(".exercise-movement-steps");
if(movementSteps){
 movementSteps.setAttribute("aria-label","Этапы выполнения. Используй стрелки влево и вправо для переключения.");
 movementSteps.addEventListener("keydown",event=>{
  if(event.key!=="ArrowLeft"&&event.key!=="ArrowRight")return;
  const current=movementButtons.indexOf(document.activeElement);
  if(current<0)return;
  event.preventDefault();
  const next=event.key==="ArrowRight"?Math.min(current+1,movementButtons.length-1):Math.max(current-1,0);
  movementButtons[next].focus();
  movementButtons[next].click();
 });
}
movementButtons.forEach((button,index)=>button.setAttribute("aria-keyshortcuts",index===0?"ArrowLeft ArrowRight":"ArrowLeft ArrowRight"));
const movementTitle=document.getElementById("movementFocusTitle");
const movementText=document.getElementById("movementFocusText");
movementButtons.forEach(button=>button.addEventListener("click",()=>{
 const phase=button.dataset.movementPhase;
 movementButtons.forEach(item=>{const active=item===button;item.classList.toggle("is-active",active);item.setAttribute("aria-pressed",String(active));});
 const progress=root.querySelector(".exercise-movement-progress");
 if(progress)progress.querySelectorAll("span").forEach((step,index)=>step.classList.toggle("is-current",index===(phase==="start"?0:1)));
 const trajectory=document.getElementById("exerciseTrajectory");
 const trajectoryLabel=document.getElementById("exerciseTrajectoryLabel");
 const trajectoryTitle=document.getElementById("exerciseTrajectoryTitle");
 const trajectoryText=document.getElementById("exerciseTrajectoryText");
 const profile=trajectoryProfiles[trajectoryKeyMap[key]]||trajectoryProfiles.static;
 if(trajectory){
  trajectory.dataset.phase=phase;
  trajectory.querySelector(".exercise-trajectory-visual").innerHTML=movementTrajectory(key,item.muscleGroup,phase);
 }
 if(trajectoryLabel)trajectoryLabel.textContent=phase==="start"?"ИСХОДНОЕ ПОЛОЖЕНИЕ":"НАПРАВЛЕНИЕ ДВИЖЕНИЯ";
 if(trajectoryTitle)trajectoryTitle.textContent=profile.label;
 if(trajectoryText)trajectoryText.textContent=phase==="start"?item.startingPosition:profile.detail;
 if(movementTitle)movementTitle.textContent=phase==="start"?"Исходное положение":"Выполнение движения";
 if(movementText)movementText.textContent=phase==="start"?item.startingPosition:item.instructions;
}));
const motionToggle=document.getElementById("exerciseMotionToggle");
if(motionToggle){
 motionToggle.addEventListener("click",()=>{
  const trajectory=document.getElementById("exerciseTrajectory");
  const paused=trajectory.dataset.paused!=="true";
  trajectory.dataset.paused=String(paused);
  motionToggle.setAttribute("aria-pressed",String(paused));
  motionToggle.textContent=paused?"Продолжить анимацию":"Пауза анимации";
 });
}
const modal=document.getElementById("exercisePageVideoModal");
const frame=document.getElementById("exercisePageVideoFrame");
const closeButton=document.getElementById("exercisePageVideoClose");
const openButtons=[...root.querySelectorAll("[data-exercise-video-id]")];
let videoOpener=null;
function closeVideo(){
 modal.classList.remove("open");
 modal.hidden=true;
 frame.innerHTML="";
 document.body.style.overflow="";
 if(videoOpener&&videoOpener.isConnected)videoOpener.focus();
 videoOpener=null;
}
openButtons.forEach(openButton=>{
 openButton.addEventListener("click",()=>{
  videoOpener=openButton;
  const selectedVideoId=openButton.dataset.exerciseVideoId;
  const selectedVideoTitle=openButton.dataset.exerciseVideoTitle||item.name;
  const iframe=document.createElement("iframe");
  iframe.src="https://www.youtube-nocookie.com/embed/"+selectedVideoId+"?playsinline=1&rel=0";
  iframe.title="Техника выполнения: "+selectedVideoTitle;
  iframe.loading="eager";
  iframe.referrerPolicy="strict-origin-when-cross-origin";
  iframe.allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
  iframe.allowFullscreen=true;
  frame.replaceChildren(iframe);
  modal.hidden=false;
  modal.classList.add("open");
  document.body.style.overflow="hidden";
  closeButton.focus();
 });
});
closeButton.addEventListener("click",closeVideo);
modal.addEventListener("click",event=>{if(event.target===modal)closeVideo();});
document.addEventListener("keydown",event=>{
 if(modal.hidden)return;
 if(event.key==="Escape"){closeVideo();return;}
 if(event.key!=="Tab")return;
 const focusable=[...modal.querySelectorAll('button:not([disabled]),iframe,[href],[tabindex]:not([tabindex="-1"])')];
 if(!focusable.length){event.preventDefault();closeButton.focus();return;}
 const first=focusable[0],last=focusable[focusable.length-1];
 if(event.shiftKey&&(document.activeElement===first||!modal.contains(document.activeElement))){event.preventDefault();last.focus();}
 else if(!event.shiftKey&&(document.activeElement===last||!modal.contains(document.activeElement))){event.preventDefault();first.focus();}
});
})();