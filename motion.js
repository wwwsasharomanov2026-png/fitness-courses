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
      ".consult", ".exercise-card", ".food-card", ".contact",
      ".nutrition-goal-panel", ".payment-info", ".finder", ".history-panel"
    ];
    const items = [...new Set(selectors.flatMap(selector => [...document.querySelectorAll(selector)]))];
    if (!items.length) return;
    body.classList.add("motion-ready");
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
