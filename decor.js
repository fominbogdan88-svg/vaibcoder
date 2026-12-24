/* Гирлянда, ёлочные шары и боке в стиле «квизли» */
(() => {
  const decor = document.getElementById("decor");
  if (!decor) return;
  const NS = "http://www.w3.org/2000/svg";
  const COLORS = ["#ffe3a8", "#ffcf5c", "#b7e9c0", "#cfe9ff", "#ff9d8a", "#e6ffd4", "#ffd1e0"];
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const hexA = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  };

  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("id", "garland-line");
  svg.setAttribute("preserveAspectRatio", "none");
  const path = document.createElementNS(NS, "path");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "rgba(217, 184, 119, 0.3)");
  path.setAttribute("stroke-width", "1.4");
  svg.appendChild(path);
  decor.appendChild(svg);

  const bulbLayer = document.createElement("div");
  bulbLayer.style.cssText = "position:absolute;inset:0;";
  decor.appendChild(bulbLayer);

  const BAUBLES = [
    { left: "5%", cls: "red", size: 54, top: 30 },
    { left: "12%", cls: "gold", size: 42, top: 12 },
    { left: "86%", cls: "green", size: 46, top: 20 },
    { left: "94%", cls: "red", size: 38, top: 6 }
  ];
  BAUBLES.forEach((b, i) => {
    const el = document.createElement("div");
    el.className = "bauble " + b.cls;
    el.style.left = b.left;
    el.style.top = b.top + "px";
    el.style.width = el.style.height = b.size + "px";
    if (!reduce) el.style.animationDelay = (i * 0.7).toFixed(2) + "s";
    decor.appendChild(el);
  });

  const ARCS = 3;
  const BASE_Y = 22;
  const HEIGHT = 150;

  function layout() {
    const w = Math.max(window.innerWidth, 320);
    const sag = Math.min(72, w * 0.052);
    svg.setAttribute("viewBox", `0 0 ${w} ${HEIGHT}`);
    svg.setAttribute("width", w);
    svg.setAttribute("height", HEIGHT);

    let d = "";
    for (let a = 0; a < ARCS; a++) {
      const x0 = (a * w) / ARCS;
      const x1 = ((a + 1) * w) / ARCS;
      const mid = (x0 + x1) / 2;
      d += `${a === 0 ? "M" : ""} ${x0} ${BASE_Y} Q ${mid} ${BASE_Y + sag * 2} ${x1} ${BASE_Y} `;
    }
    path.setAttribute("d", d);

    bulbLayer.innerHTML = "";
    const count = Math.max(10, Math.round(w / 92));
    const gap = w / count;
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5) * gap;
      const local = ((i + 0.5) / count) * ARCS % 1;
      const y = BASE_Y + sag * Math.sin(Math.PI * local) + 4;
      const color = COLORS[i % COLORS.length];
      const el = document.createElement("div");
      el.className = "bulb";
      el.style.left = x + "px";
      el.style.top = y + "px";
      el.style.background = `radial-gradient(circle at 34% 28%, #fffdf6, ${color} 58%, rgba(0,0,0,0.4))`;
      el.style.boxShadow = `0 0 12px 2px ${hexA(color, 0.55)}, 0 0 34px 9px ${hexA(color, 0.18)}`;
      if (!reduce) el.style.animationDelay = (Math.random() * 2.6).toFixed(2) + "s";
      bulbLayer.appendChild(el);
    }
  }

  let raf = null;
  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = null; layout(); });
  }

  layout();
  window.addEventListener("resize", schedule);
})();
