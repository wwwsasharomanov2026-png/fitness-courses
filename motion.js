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
      ".card", ".aboutbox:not(#progress .aboutbox)", ".trainer-photo", ".path-photo",
      ".consult", ".exercise-card", ".food-card", ".contact", ".review-example", ".review-proof-strip", ".program-assurance", ".nutrition-goal", ".journey-tools",
      ".nutrition-goal-panel", ".payment-info", ".finder",
      ".progress-overview-card", ".progress-overview-trend", ".progress-overview-empty",
      ".account-flow-step", ".supplement-card", ".weekly-average-grid > div", ".diary-trend", ".diary-entry",
      "#main-content>section>.wrap>.head", ".account-flow-step",
      ".diary-entry", ".diary-trend", ".nutrition-form", ".exercise-search",
      ".exercise-filters", ".program-assurance"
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


/* Subtle pointer-driven depth for large cards. Disabled on touch and reduced-motion devices. */
(() => {
  const init = () => {
    const finePointer = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!finePointer || reducedMotion) return;
    const selector = [
      ".art.form-hero-preview",
      "#programs .program-card",
      ".client-tile",
      ".finder-entry-card",
      ".exercise-card",
      ".journey-tool",
      ".review-example",
      ".payment-info",
      ".progress-overview-card",
      ".account-flow-step",
      ".supplement-card",
      ".weekly-average-grid > div",
      ".nutrition-form",
      ".history-panel",
      ".diary-four-week-report"
    ].join(",");
    document.querySelectorAll(selector).forEach(card => {
      if (card.closest("#workoutDiary") || card.dataset.depthReady === "true") return;
      card.dataset.depthReady = "true";
      card.classList.add("depth-tilt");
      let frame = 0;
      card.addEventListener("pointermove", event => {
        const rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
        const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
        const tiltX = (0.5 - y) * 7;
        const tiltY = (x - 0.5) * 8;
        if (frame) cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          card.style.setProperty("--tilt-x", tiltX.toFixed(2) + "deg");
          card.style.setProperty("--tilt-y", tiltY.toFixed(2) + "deg");
          card.style.setProperty("--depth-glow-x", (x * 100).toFixed(1) + "%");
          card.style.setProperty("--depth-glow-y", (y * 100).toFixed(1) + "%");
          card.classList.add("is-depth-active");
          frame = 0;
        });
      }, { passive: true });
      card.addEventListener("pointerleave", () => {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        card.classList.remove("is-depth-active");
        card.style.setProperty("--tilt-x", "0deg");
        card.style.setProperty("--tilt-y", "0deg");
        card.style.setProperty("--depth-glow-x", "50%");
        card.style.setProperty("--depth-glow-y", "0%");
      }, { passive: true });
    });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
