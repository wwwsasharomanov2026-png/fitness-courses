(function(){
"use strict";
const root=document.getElementById("exercisePageRoot");
const catalog=window.FORM_EXERCISE_CATALOG;
const keys=window.FORM_EXERCISE_KEYS;
const visual=window.FORM_EXERCISE_VISUAL;
const videos={
 squat:"pSRbiqeM12Q",push:"zR31Ytxj9E4",bridge:"iU423T5b99w",
 row:"rsd9ul7QIpc",lunge:"f7EBbPsfPWI",hinge:"ZaeoXY6Ikq4",
 plank:"CJLfecsC9KQ",dead:"r7thg-rW5W8",bird:"uWLFT9MJQ18",
 calf:"CtpPV2FBkG4",press:"rO_iEImwHyo",walk:"AdqrTg_hpEQ"
};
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
const image=visual(key);
const related=keys.filter(other=>other!==key&&catalog[other].muscleGroup===item.muscleGroup).slice(0,3);
const videoId=videos[key]||"";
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
const movementHtml='<section class="exercise-movement-card" aria-labelledby="movementGuideTitle"><div class="exercise-movement-heading"><div><span class="exercise-muscle-kicker">ПОШАГОВАЯ ДЕМОНСТРАЦИЯ</span><h2 id="movementGuideTitle">Разбери движение по фазам</h2><p>Переключай этапы и сверяйся с подсказками.</p></div><span class="exercise-movement-count">2 ЭТАПА</span></div><div class="exercise-movement-steps"><button class="exercise-movement-step is-active" type="button" data-movement-phase="start" aria-pressed="true"><span class="exercise-movement-visual"><svg viewBox="0 0 120 100" aria-hidden="true"><circle cx="60" cy="17" r="9"/><path d="M60 28 L60 58 M60 37 L39 48 M60 37 L81 48 M60 58 L44 83 M60 58 L76 83"/></svg><span class="exercise-movement-step-index">01</span></span><span class="exercise-movement-step-copy"><strong>Исходное положение</strong><span>'+escapeHtml(item.startingPosition)+'</span></span></button><button class="exercise-movement-step" type="button" data-movement-phase="move" aria-pressed="false"><span class="exercise-movement-visual"><svg viewBox="0 0 120 100" aria-hidden="true"><circle cx="60" cy="17" r="9"/><path d="M60 28 L60 58 M60 37 L39 48 M60 37 L81 48 M60 58 L44 83 M60 58 L76 83"/><path class="movement-arrow" d="M92 68 L108 68 M101 60 L109 68 L101 76"/></svg><span class="exercise-movement-step-index">02</span></span><span class="exercise-movement-step-copy"><strong>Выполнение движения</strong><span>'+escapeHtml(item.instructions)+'</span></span></button></div><div class="exercise-movement-focus" aria-live="polite"><span class="exercise-movement-focus-label">СЕЙЧАС ИЗУЧАЕМ</span><strong id="movementFocusTitle">Исходное положение</strong><p id="movementFocusText">'+escapeHtml(item.startingPosition)+'</p></div><p class="exercise-movement-note">Иллюстрация условная и показывает последовательность разбора, а не точную биомеханику конкретного упражнения. Ориентируйся на описание и видеодемонстрацию, если она доступна.</p></section>';

const amplitudeHtml='<section class="exercise-amplitude-card"><div class="exercise-amplitude-number">05</div><div><span class="exercise-muscle-kicker">КОНТРОЛЬ ДВИЖЕНИЯ</span><h2>Твоя рабочая амплитуда</h2><p>'+escapeHtml(amplitudeText)+'</p><ul><li>Не форсируй крайнее положение.</li><li>Сохраняй контроль в обеих фазах.</li><li>При боли или резком дискомфорте остановись.</li></ul></div></section>';


const descriptionMeta=document.querySelector('meta[name="description"]');
if(descriptionMeta)descriptionMeta.setAttribute("content",description);
const workoutHint=item.workoutHint
 ?'<section class="exercise-page-section"><h2><span>04</span>Рабочий ориентир</h2><p>'+escapeHtml(item.workoutHint)+'</p></section>'
 :'';
const videoButton=videoId
 ?'<button class="exercise-page-video-button" id="exercisePageVideoOpen" type="button">▶ Смотреть видеодемонстрацию</button>'
 :'<p class="exercise-page-video-foot">Проверенная видеодемонстрация для этого упражнения пока не добавлена. Используй фото и пошаговое описание.</p>';
const relatedHtml=related.length
 ?'<section class="exercise-page-related"><h2>Ещё упражнения из этой группы</h2><div class="exercise-page-related-grid">'+related.map(other=>'<a class="exercise-page-related-link" href="./exercise.html?id='+encodeURIComponent(other)+'"><span>'+escapeHtml(catalog[other].name)+'</span><span aria-hidden="true">↗</span></a>').join("")+'</div></section>'
 :'';
root.innerHTML=
 '<nav class="exercise-page-crumb" aria-label="Навигация"><a href="./index.html">Главная</a><span> / </span><a href="./index.html#exercise-library">Библиотека упражнений</a><span> / </span><span>'+escapeHtml(item.name)+'</span></nav>'+
 '<section class="exercise-page-hero"><div><span class="exercise-page-kicker">'+escapeHtml(group)+'</span><h1 class="exercise-page-title">'+escapeHtml(item.name)+'</h1><p class="exercise-page-intro">'+escapeHtml(item.instructions)+'</p><div class="exercise-page-meta"><span>'+escapeHtml(group)+'</span><span>'+(videoId?"Есть видеодемонстрация":"Текст и фото")+'</span><span>Техника под контролем</span></div></div><div class="exercise-page-hero-visual">'+(image||'<div class="exercise-page-error"><p>Фото для этого упражнения пока не добавлено.</p></div>')+'</div></section>'+
 '<div class="exercise-page-content"><div class="exercise-page-sections">'+
 '<section class="exercise-page-section"><h2><span>01</span>Исходное положение</h2><p>'+escapeHtml(item.startingPosition)+'</p></section>'+
 '<section class="exercise-page-section"><h2><span>02</span>Как выполнять</h2><p>'+escapeHtml(item.instructions)+'</p></section>'+
 muscleHtml+movementHtml+amplitudeHtml+
 '<section class="exercise-page-section"><h2><span>03</span>Частые ошибки</h2><p>'+escapeHtml(item.commonErrors)+'</p></section>'+
 workoutHint+
 '</div><aside class="exercise-page-aside"><div class="exercise-page-aside-card"><div class="eyebrow">Главный ориентир</div><h3>Сначала контроль, потом нагрузка</h3><p>Выполняй движение плавно, дыши свободно и сохраняй устойчивое положение. Не увеличивай вес, если теряешь контроль над техникой.</p></div><div class="exercise-page-aside-card"><div class="eyebrow">Видео и демонстрация</div><h3>'+(videoId?"Посмотри движение":"Пока без видео")+'</h3><p>'+(videoId?"Видеодемонстрация откроется поверх страницы.":"Для этого упражнения сейчас доступно текстовое описание и фото-пример, если он добавлен в каталог.")+'</p>'+videoButton+'</div></aside></div>'+
 relatedHtml+
 '<p class="exercise-page-disclaimer">Материал помогает разобраться в базовых ориентирах, но не заменяет индивидуальную оценку техники. Выбирай вариант и нагрузку по своему уровню. При боли, головокружении или резком дискомфорте остановись.</p>';

const movementButtons=[...root.querySelectorAll("[data-movement-phase]")];
const movementTitle=document.getElementById("movementFocusTitle");
const movementText=document.getElementById("movementFocusText");
movementButtons.forEach(button=>button.addEventListener("click",()=>{
 const phase=button.dataset.movementPhase;
 movementButtons.forEach(item=>{const active=item===button;item.classList.toggle("is-active",active);item.setAttribute("aria-pressed",String(active));});
 if(movementTitle)movementTitle.textContent=phase==="start"?"Исходное положение":"Выполнение движения";
 if(movementText)movementText.textContent=phase==="start"?item.startingPosition:item.instructions;
}));
const modal=document.getElementById("exercisePageVideoModal");
const frame=document.getElementById("exercisePageVideoFrame");
const closeButton=document.getElementById("exercisePageVideoClose");
const openButton=document.getElementById("exercisePageVideoOpen");
function closeVideo(){
 modal.classList.remove("open");
 modal.hidden=true;
 frame.innerHTML="";
 document.body.style.overflow="";
}
if(openButton&&videoId){
 openButton.addEventListener("click",()=>{
  const iframe=document.createElement("iframe");
  iframe.src="https://www.youtube-nocookie.com/embed/"+videoId+"?playsinline=1&rel=0";
  iframe.title="Техника выполнения: "+item.name;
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
}
closeButton.addEventListener("click",closeVideo);
modal.addEventListener("click",event=>{if(event.target===modal)closeVideo();});
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!modal.hidden)closeVideo();});
})();