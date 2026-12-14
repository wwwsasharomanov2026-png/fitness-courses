/* Progressive reveal effects. Content remains visible if motion is unavailable. */
(() => {
  const start = () => {
    const body = document.body;
    if (!body) return;
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) return;
    const selectors = [
      ".hero > div:first-child", ".hero > .art", ".stats > .stat",
      ".journey-step", ".journey-tool", ".program-card", ".client-tile",
      ".card", ".aboutbox", ".trainer-photo", ".path-photo",
      ".consult", ".exercise-card", ".food-card", ".contact", ".review-example", ".review-proof-strip", ".program-assurance", ".nutrition-goal", ".journey-tools",
      ".nutrition-goal-panel", ".payment-info", ".finder", ".history-panel"
    ];
    const items = [...new Set(selectors.flatMap(selector => [...document.querySelectorAll(selector)]))];
    if (!items.length) return;
    body.classList.add("motion-ready");
    const heroCopy = document.querySelector(".hero-copy");
    if (heroCopy) {
      [...heroCopy.children].forEach(child => child.setAttribute("data-reveal-child", ""));
    }
    items.forEach((item, index) => {
      item.setAttribute("data-reveal", "");
      const siblingIndex = item.parentElement ? [...item.parentElement.children].indexOf(item) : index;
      item.style.setProperty("--reveal-delay", Math.min(siblingIndex, 4) * 75 + "ms");
    });
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -35px 0px" });
    items.forEach(item => observer.observe(item));
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();

/* Reading progress and accessible back-to-top control */
(() => {
  const init = () => {
    if (!document.body || document.getElementById("pageProgress")) return;
    const bar = document.createElement("div");
    bar.id = "pageProgress";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-label", "Прогресс просмотра страницы");
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", "100");
    bar.setAttribute("aria-valuenow", "0");
    const fill = document.createElement("span");
    bar.appendChild(fill);
    document.body.appendChild(bar);
    const top = document.createElement("button");
    top.id = "backToTop";
    top.type = "button";
    top.setAttribute("aria-label", "Вернуться наверх");
    top.title = "Наверх";
    top.innerHTML = '<span aria-hidden="true">↑</span>';
    document.body.appendChild(top);
    top.addEventListener("click", () => window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"}));
    let scheduled = false;
    const update = () => {
      scheduled = false;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const pct = Math.max(0, Math.min(100, window.scrollY / max * 100));
      fill.style.transform = "scaleX(" + (pct / 100) + ")";
      bar.setAttribute("aria-valuenow", String(Math.round(pct)));
      top.classList.toggle("is-visible", window.scrollY > 520);
    };
    window.addEventListener("scroll", () => {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(update);
    }, {passive:true});
    window.addEventListener("resize", update, {passive:true});
    update();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once:true});
  else init();
})();
