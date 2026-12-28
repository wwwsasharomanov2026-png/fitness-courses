/* FORM — reliable tab navigation with browser back/forward support */
(() => {
  const init = () => {
    const nav = document.getElementById("siteNav");
    const toggle = document.getElementById("menuToggle");
    if (!nav || window.__FORM_NAV_POLISH__) return;
    window.__FORM_NAV_POLISH__ = true;
    const hero=document.querySelector("main>.hero");
    if(hero)hero.id="hero";
    const sections=[...document.querySelectorAll("main>section")];
    const faq=sections.find(section=>!section.id);
    if(faq)faq.id="faq";
    const groups = {
      home:["hero","quick-start","trainer-story"],
      about:["approach","my-path","outcomes","reviews","faq"],
      programs:["programs"],
      training:["exercise-library","progress"],
      nutrition:["nutrition"],
      profile:["client-area","account","adminPanel"],
      contact:["how-to-start","equipment","consult","online-support","contact"]
    };
    const allIds=["hero","quick-start","client-area","account","adminPanel","programs","exercise-library","nutrition","approach","my-path","outcomes","how-to-start","equipment","consult","online-support","progress","reviews","trainer-story","faq","contact"];
    const byId=id=>document.getElementById(id);
    const allById=id=>[...document.querySelectorAll("[id]")].filter(element=>element.id===id);
    const screenForHash=hash=>{
      const id=(hash||"").replace(/^#/,"");
      if(!id||id==="top")return "home";
      for(const [screen,ids] of Object.entries(groups)) if(ids.includes(id)) return screen;
      const target=byId(id);
      if(target){
        let node=target;
        while(node&&node.parentElement&&node.parentElement!==document.querySelector("main"))node=node.parentElement;
        if(node){
          const rootId=node.id;
          for(const [screen,ids] of Object.entries(groups))if(ids.includes(rootId))return screen;
          if(node.classList?.contains("hero"))return "home";
        }
      }
      return null;
    };
    let activeScreen=null;
    const reduceMotion=()=>window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const restartScreenEnter=el=>{
      el.classList.remove("screen-enter");
      window.requestAnimationFrame(()=>{
        window.requestAnimationFrame(()=>{
          if(!el.isConnected||el.classList.contains("screen-hidden"))return;
          el.classList.add("screen-enter");
          window.setTimeout(()=>el.classList.remove("screen-enter"),560);
        });
      });
    };
    const showScreen=(name,updateHash=false,hashTarget=null)=>{
      const screen=groups[name]?name:"home";
      const ids=groups[screen];
      const changed=activeScreen!==screen;
      allIds.forEach(id=>{
        const elements=allById(id);
        if(!elements.length)return;
        const visible=ids.includes(id);
        elements.forEach(el=>{
          el.classList.toggle("screen-hidden",!visible);
          if(visible&&changed&&!reduceMotion()){
            restartScreenEnter(el);
          }else if(!visible){el.classList.remove("screen-enter")}
        });
      });
      document.querySelectorAll("[data-view]").forEach(link=>{
        const current=link.dataset.view===screen;
        link.classList.toggle("active",current);
        if(current)link.setAttribute("aria-current","page");
        else link.removeAttribute("aria-current");
      });
      if(updateHash){
        const target=hashTarget||ids[0],nextHash=target==="hero"?"#top":"#"+target;
        if(location.hash!==nextHash)history.pushState({screen,anchor:target},"",nextHash);
      }
      activeScreen=screen;
      document.documentElement.dataset.activeScreen=screen;
      window.scrollTo({top:0,behavior:reduceMotion()?"auto":"smooth"});
      nav.classList.remove("open");
      if(toggle)toggle.setAttribute("aria-expanded","false");
      window.dispatchEvent(new CustomEvent("form:screen-change",{detail:{screen}}));
    };
    window.__FORM_NAVIGATE_TO=(screen,anchor=null)=>showScreen(screen,true,anchor);
    try{if("scrollRestoration" in history)history.scrollRestoration="manual"}catch(_){}
    document.querySelectorAll("[data-view]").forEach(link=>{
      link.addEventListener("click",event=>{
        event.preventDefault();
        const anchor=link.dataset.anchor||null;
        const previousScreen=activeScreen;
        showScreen(link.dataset.view,true,anchor);
        if(anchor){
          window.setTimeout(()=>{
            const target=byId(anchor);
            if(target)target.scrollIntoView({behavior:reduceMotion()?"auto":"smooth",block:"start"});
          },previousScreen===link.dataset.view?0:100);
        }
      });
    });
    document.addEventListener("click",event=>{
      if(!nav.classList.contains("open"))return;
      if(event.target.closest("#siteNav, #menuToggle"))return;
      nav.classList.remove("open");
      if(toggle)toggle.setAttribute("aria-expanded","false");
    });
    document.addEventListener("click",event=>{
      const link=event.target.closest('a[href^="#"]');
      if(!link||link.dataset.view)return;
      const id=(link.getAttribute("href")||"").slice(1);
      if(!id)return;
      const screen=screenForHash(id);
      if(!screen)return;
      event.preventDefault();
      const changed=activeScreen!==screen;
      showScreen(screen,true,id);
      window.setTimeout(()=>{
        const target=byId(id);
        if(target&&id!=="hero"&&id!=="top")target.scrollIntoView({behavior:reduceMotion()?"auto":"smooth",block:"start"});
      },changed?100:0);
    });
    const restoreLocation=()=>{
      const id=(location.hash||"").replace(/^#/,"");
      const screen=screenForHash(id)||"home";
      showScreen(screen,false);
      if(id&&id!=="top"&&id!=="hero"&&groups[screen]?.includes(id)){
        window.setTimeout(()=>byId(id)?.scrollIntoView({behavior:reduceMotion()?"auto":"smooth",block:"start"}),100);
      }
    };
    window.addEventListener("hashchange",restoreLocation);
    window.addEventListener("popstate",()=>{
      if(window.__FORM_MODAL_SKIP_POPSTATE__){
        window.__FORM_MODAL_SKIP_POPSTATE__=false;
        return;
      }
      const modal=document.getElementById("modal");
      if(modal?.classList.contains("open")&&window.__FORM_MODAL_HISTORY__){
        window.__FORM_MODAL_HISTORY__=false;
        if(typeof window.closeModal==="function")window.closeModal();
        else modal.classList.remove("open");
        return;
      }
      restoreLocation();
    });
    window.addEventListener("pageshow",event=>{if(event.persisted)restoreLocation()});
    showScreen(screenForHash(location.hash)||"home",false);
  };
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});
  else init();
})();
