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
 '<section class="exercise-page-section"><h2><span>03</span>Частые ошибки</h2><p>'+escapeHtml(item.commonErrors)+'</p></section>'+
 workoutHint+
 '</div><aside class="exercise-page-aside"><div class="exercise-page-aside-card"><div class="eyebrow">Главный ориентир</div><h3>Сначала контроль, потом нагрузка</h3><p>Выполняй движение плавно, дыши свободно и сохраняй устойчивое положение. Не увеличивай вес, если теряешь контроль над техникой.</p></div><div class="exercise-page-aside-card"><div class="eyebrow">Видео и демонстрация</div><h3>'+(videoId?"Посмотри движение":"Пока без видео")+'</h3><p>'+(videoId?"Видеодемонстрация откроется поверх страницы.":"Для этого упражнения сейчас доступно текстовое описание и фото-пример, если он добавлен в каталог.")+'</p>'+videoButton+'</div></aside></div>'+
 relatedHtml+
 '<p class="exercise-page-disclaimer">Материал помогает разобраться в базовых ориентирах, но не заменяет индивидуальную оценку техники. Выбирай вариант и нагрузку по своему уровню. При боли, головокружении или резком дискомфорте остановись.</p>';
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