/* Lightweight reveal for standalone program pages; content stays visible without IO. */
(() => {
  const init = () => {
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) return;
    const nodes = [...document.querySelectorAll("main>.panel, main>section:not(.hero), footer")];
    if (!nodes.length) return;
    document.body.classList.add("fx-ready");
    nodes.forEach((node, i) => {
      node.setAttribute("data-fx-reveal", "");
      node.style.setProperty("--fx-delay", (i % 3) * 65 + "ms");
    });
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("fx-visible");
        observer.unobserve(entry.target);
      });
    }, {threshold:.08, rootMargin:"0px 0px -28px 0px"});
    nodes.forEach(node => observer.observe(node));
    // Keep every section readable even if a fast scroll skips its observer threshold.
    window.setTimeout(() => {
      nodes.forEach(node => node.classList.add("fx-visible"));
      observer.disconnect();
    }, 1600);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once:true});
  else init();
})();
