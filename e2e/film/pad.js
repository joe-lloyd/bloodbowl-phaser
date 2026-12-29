// Draws a controller and shows a gamepad reading on it. Shared by the dock and the closing card.
window.PAD = (() => {
  const C = { a: "#5dc264", b: "#e2574c", x: "#4a90e2", y: "#f2c14e", amber: "#ffbf47" };
  const face = { a: [336, 142], b: [365, 113], x: [307, 113], y: [336, 84] };
  const I = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 };
  const btn = (id, body) => `<g id="p-${id}" class="btn">${body}</g>`;
  const svg = `<svg class="pad" viewBox="0 0 460 262" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="shell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b4757"/><stop offset="1" stop-color="#142a37"/></linearGradient>
      <clipPath id="lt-clip"><path d="M88 34 Q92 6 122 6 Q142 6 142 24 L142 40 L88 44 Z"/></clipPath>
      <clipPath id="rt-clip"><path d="M372 34 Q368 6 338 6 Q318 6 318 24 L318 40 L372 44 Z"/></clipPath>
    </defs>
    ${btn("lt", `<path class="idle" d="M88 34 Q92 6 122 6 Q142 6 142 24 L142 40 L88 44 Z"/><rect id="lt-fill" clip-path="url(#lt-clip)" x="80" y="4" width="70" height="44" fill="${C.amber}" opacity="0"/><text x="118" y="30">LT</text>`)}
    ${btn("rt", `<path class="idle" d="M372 34 Q368 6 338 6 Q318 6 318 24 L318 40 L372 44 Z"/><rect id="rt-fill" clip-path="url(#rt-clip)" x="310" y="4" width="70" height="44" fill="${C.amber}" opacity="0"/><text x="342" y="30">RT</text>`)}
    ${btn("lb", `<path class="idle key" d="M74 62 Q82 46 116 43 L168 43 Q176 43 176 52 L176 66 L74 74 Z"/><text x="126" y="58">LB</text>`)}
    ${btn("rb", `<path class="idle key" d="M386 62 Q378 46 344 43 L292 43 Q284 43 284 52 L284 66 L386 74 Z"/><text x="334" y="58">RB</text>`)}
    <path d="M118 66 C90 66 70 76 58 104 C40 148 20 206 33 236 C44 260 74 250 96 224 C110 206 124 199 150 199 L310 199 C336 199 350 206 364 224 C386 250 416 260 427 236 C440 206 420 148 402 104 C390 76 370 66 342 66 Z" fill="url(#shell)" stroke="#46697b" stroke-width="2"/>
    <circle cx="124" cy="113" r="31" fill="#0a1a25" stroke="#46697b" stroke-width="2"/>
    <g id="p-ls" class="btn"><circle class="idle key stick" cx="124" cy="113" r="22"/><circle cx="124" cy="113" r="13" fill="none" stroke="#7ea0b2" stroke-width="2" opacity=".6"/></g>
    <circle cx="284" cy="162" r="31" fill="#0a1a25" stroke="#46697b" stroke-width="2"/>
    <g id="p-r3" class="btn"><circle class="idle key stick" cx="284" cy="162" r="22"/><circle cx="284" cy="162" r="13" fill="none" stroke="#7ea0b2" stroke-width="2" opacity=".6"/></g>
    <path class="idle" d="M166 138 h20 v14 h14 v20 h-14 v14 h-20 v-14 h-14 v-20 h14 Z"/>
    ${btn("view", `<circle class="idle key" cx="204" cy="106" r="10"/><path d="M199 102 h7 v5 h-7 Z M202 105 h7 v5 h-7 Z" class="ink"/>`)}
    ${btn("menu", `<circle class="idle key" cx="256" cy="106" r="10"/><path d="M251 102 h10 M251 106 h10 M251 110 h10" class="ink"/>`)}
    ${Object.entries(face).map(([id, [x, y]]) => btn(id, `<circle class="key face" cx="${x}" cy="${y}" r="15" style="--c:${C[id]}"/><text x="${x}" y="${y + 6}" class="letter" style="--c:${C[id]}">${id.toUpperCase()}</text>`)).join("")}
  </svg>`;
  const css = `
    .pad { overflow: visible; font: 700 15px "Barlow Condensed", sans-serif; }
    .pad text { fill: #b2c8d2; text-anchor: middle; }
    .pad .idle { fill: #1c3645; stroke: #46697b; stroke-width: 2; }
    .pad .ink { fill: none; stroke: #b2c8d2; stroke-width: 1.6; }
    .pad .face { fill: #0f222e; stroke: var(--c); stroke-width: 2.5; }
    .pad .letter { fill: var(--c); font-size: 17px; }
    .pad .on .key { fill: ${C.amber}; stroke: #fff3d6; filter: drop-shadow(0 0 9px ${C.amber}); }
    .pad .on .face { fill: var(--c); stroke: #fff; filter: drop-shadow(0 0 12px var(--c)); }
    .pad .on text, .pad .on .letter { fill: #07131c; }
    .pad .on .ink { stroke: #07131c; }
    .pad .tilt .stick { fill: ${C.amber}; stroke: #fff3d6; filter: drop-shadow(0 0 9px ${C.amber}); }`;
  const show = ({ b, a }) => {
    for (const id of ["a", "b", "x", "y", "lb", "rb", "view", "menu"]) document.getElementById(`p-${id}`).classList.toggle("on", b[I[id]] > 0.5);
    for (const id of ["lt", "rt"]) {
      const v = b[I[id]];
      const fill = document.getElementById(`${id}-fill`);
      fill.setAttribute("opacity", v > 0.02 ? 0.95 : 0);
      fill.setAttribute("y", String(46 - 42 * v));
      document.getElementById(`p-${id}`).classList.toggle("on", v > 0.5);
    }
    const tilt = (id, x, y, pressed) => {
      const g = document.getElementById(id);
      g.setAttribute("transform", `translate(${x * 13} ${y * 13})`);
      g.classList.toggle("tilt", Math.hypot(x, y) > 0.3 || pressed);
    };
    tilt("p-ls", a[0], a[1], b[I.l3] > 0.5);
    tilt("p-r3", a[2], a[3], b[I.r3] > 0.5);
  };
  const chip = (name) => `<b class="chip" style="--c:${C[name.toLowerCase()] ?? C.amber}">${name}</b>`;
  const rich = (text) => text.replace(/\[([^\]]+)\]/g, (_, name) => chip(name));
  return { svg, css, show, rich, C, face };
})();
