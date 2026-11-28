// Tela do sorteio: céu noturno, cajueiros, roletas de dígitos, fogos de artifício,
// cajus caindo e sons sintetizados. Feita para ser exibida em tela de computador.
import { el, randomInt } from './common.js';

const CORES_FOGOS = ['#ffcc06', '#ff5a36', '#ffffff', '#7ee08a', '#ff9f1c', '#ffe680', '#e8344e'];
const rnd = (a, b) => a + Math.random() * (b - a); // só para efeitos visuais (o sorteio usa randomInt)

// ---------------- Desenho (SVG) ----------------
function caju(id) {
  return `<symbol id="${id}" viewBox="-20 -36 40 84">
    <defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffd23f"/><stop offset=".45" stop-color="#ff8a1f"/><stop offset="1" stop-color="#e2322b"/></linearGradient></defs>
    <path d="M0,-34 C2,-30 3,-28 2,-26" stroke="#5b3a1a" stroke-width="2.5" fill="none"/>
    <path d="M0,-27 C9,-27 15,-10 16,6 C17,20 9,27 0,27 C-9,27 -17,20 -16,6 C-15,-10 -9,-27 0,-27 Z" fill="url(#${id}g)"/>
    <path d="M-7,-14 C-9,-4 -9,6 -6,14" stroke="#fff" stroke-opacity=".45" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M-9,27 C-14,33 -10,45 -1,44 C4,44 5,38 3,35 C1,32 6,30 9,27 Z" fill="#8e8a5c" stroke="#5e5a36" stroke-width="1.5"/>
  </symbol>`;
}

function cajueiro(x, base, s, flip, tons) {
  const [escuro, medio, claro] = tons;
  const f = flip ? -1 : 1;
  const copa = [];
  const blobs = [[-120, -230, 95], [-40, -275, 105], [60, -265, 100], [140, -220, 85], [-170, -170, 70], [190, -160, 70],
    [-80, -190, 90], [30, -200, 100], [110, -185, 80], [-10, -310, 75], [-130, -280, 60], [120, -300, 60]];
  blobs.forEach(([bx, by, r], i) => {
    copa.push(`<circle cx="${bx}" cy="${by}" r="${r}" fill="${i % 3 === 0 ? escuro : medio}"/>`);
  });
  blobs.slice(0, 8).forEach(([bx, by, r]) => {
    copa.push(`<circle cx="${bx - r * 0.25}" cy="${by - r * 0.3}" r="${r * 0.45}" fill="${claro}" opacity=".55"/>`);
  });
  const frutos = [[-150, -128], [-60, -122], [40, -118], [150, -112], [-110, -170], [90, -150], [0, -160], [-200, -100], [215, -92], [-20, -205], [130, -190]]
    .map(([cx, cy], i) => `<use href="#caju${i % 2}" x="${cx - 14}" y="${cy}" width="28" height="59" transform="rotate(${(i % 3 - 1) * 10} ${cx} ${cy})"/>`);
  return `<g transform="translate(${x} ${base}) scale(${s * f} ${s})">
    <path d="M-14,0 C-18,-40 -40,-70 -70,-110 C-85,-130 -110,-145 -140,-150 L-132,-138 C-105,-130 -80,-110 -62,-90 C-50,-120 -30,-150 -8,-170
             L4,-166 C-12,-140 -26,-110 -30,-80 C-10,-110 30,-140 80,-150 L84,-138 C40,-126 6,-96 -6,-60 C-2,-40 6,-20 14,0 Z" fill="#4a2f17"/>
    <path d="M-6,0 C-8,-30 -20,-55 -36,-80" stroke="#6b4423" stroke-width="5" fill="none" opacity=".6"/>
    <g transform="translate(0 -40) scale(1.12 0.82) translate(0 40)">${copa.join('')}</g>
    ${frutos.join('')}
  </g>`;
}

function cena() {
  const tons1 = ['#0a3d22', '#0f5530', '#2f8a4a'];
  const tons2 = ['#08321c', '#0c4627', '#24733e'];
  return `<svg class="sort-cena" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>${caju('caju0')}${caju('caju1')}
      <linearGradient id="morro1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d4a28"/><stop offset="1" stop-color="#062a16"/></linearGradient>
      <linearGradient id="morro2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a3a20"/><stop offset="1" stop-color="#041d0f"/></linearGradient>
    </defs>
    <path d="M0,760 C200,700 380,720 560,745 C760,772 900,705 1100,712 C1300,720 1450,690 1600,705 L1600,900 L0,900 Z" fill="url(#morro1)"/>
    ${cajueiro(170, 820, 1.05, false, tons1)}
    ${cajueiro(1440, 815, 1.1, true, tons1)}
    ${cajueiro(470, 860, 0.62, true, tons2)}
    ${cajueiro(1150, 860, 0.68, false, tons2)}
    <path d="M0,830 C260,800 520,820 800,835 C1080,850 1330,810 1600,822 L1600,900 L0,900 Z" fill="url(#morro2)"/>
    ${Array.from({ length: 70 }, (_, i) => { const gx = i * 23 + (i % 3) * 5; return `<path d="M${gx},900 q3,-${18 + (i % 5) * 4} 7,-${26 + (i % 4) * 5}" stroke="#165c33" stroke-width="3" fill="none"/>`; }).join('')}
  </svg>`;
}

function estrelas(n) {
  return Array.from({ length: n }, () => `<i style="left:${rnd(0, 100)}%;top:${rnd(0, 62)}%;animation-delay:${rnd(0, 4)}s;transform:scale(${rnd(0.4, 1.3)})"></i>`).join('');
}

// ---------------- Som (Web Audio, sem arquivos) ----------------
function criarSom(mudo) {
  let ctx = null, master = null, rufar = null;
  const ok = () => {
    if (mudo()) return false;
    try {
      if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination); }
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    } catch { return false; }
  };
  const ruido = (dur) => {
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = b; return s;
  };
  const nota = (freq, ini, dur, tipo = 'triangle', vol = 0.18) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = tipo; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, ini); g.gain.exponentialRampToValueAtTime(vol, ini + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ini + dur);
    o.connect(g).connect(master); o.start(ini); o.stop(ini + dur + 0.05);
  };
  return {
    tique() { if (!ok()) return; const t = ctx.currentTime; nota(1600 + rnd(-80, 80), t, 0.04, 'square', 0.035); },
    baque() { if (!ok()) return; const t = ctx.currentTime; nota(140, t, 0.35, 'sine', 0.4); nota(70, t, 0.4, 'sine', 0.3); },
    rufarIniciar() {
      if (!ok() || rufar) return;
      const s = ruido(2); s.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.7;
      const g = ctx.createGain(); g.gain.value = 0.0;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 17; const lg = ctx.createGain(); lg.gain.value = 0.05;
      lfo.connect(lg).connect(g.gain); g.gain.setValueAtTime(0.06, ctx.currentTime);
      s.connect(bp).connect(g).connect(master); s.start(); lfo.start();
      rufar = { s, lfo, g };
    },
    rufarCrescer(nivel) { if (rufar && ctx) rufar.g.gain.setTargetAtTime(0.05 + nivel * 0.12, ctx.currentTime, 0.2); },
    rufarParar() { if (!rufar) return; try { rufar.s.stop(); rufar.lfo.stop(); } catch {} rufar = null; },
    fanfarra() {
      if (!ok()) return; const t = ctx.currentTime;
      [[523.25, 0], [659.25, 0.14], [783.99, 0.28], [1046.5, 0.42]].forEach(([f, d]) => { nota(f, t + d, 0.5, 'sawtooth', 0.08); nota(f, t + d, 0.6, 'triangle', 0.16); });
      [523.25, 659.25, 783.99, 1046.5].forEach((f) => nota(f, t + 0.62, 1.6, 'triangle', 0.12));
    },
    estouro() {
      if (!ok()) return; const t = ctx.currentTime; const s = ruido(0.6);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = rnd(600, 1400);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      s.connect(lp).connect(g).connect(master); s.start(t); s.stop(t + 0.6);
    },
    fechar() { this.rufarParar(); try { ctx && ctx.close(); } catch {} ctx = null; },
  };
}

// ---------------- Fogos e chuva de cajus (canvas) ----------------
function criarFogos(canvas, frente, som) {
  const cx = canvas.getContext('2d'), fx = frente.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const ajustar = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    for (const c of [canvas, frente]) { c.width = W * dpr; c.height = H * dpr; c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0); }
  };
  ajustar(); window.addEventListener('resize', ajustar);
  const foguetes = [], faiscas = [], cajus = [], confete = [];
  let ativo = true, lancando = false, chovendo = false, ultimo = 0, proxLanc = 0;
  const imgCaju = new Image();
  imgCaju.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -36 40 84"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd23f"/><stop offset=".45" stop-color="#ff8a1f"/><stop offset="1" stop-color="#e2322b"/></linearGradient></defs><path d="M0,-34 C2,-30 3,-28 2,-26" stroke="#5b3a1a" stroke-width="2.5" fill="none"/><path d="M0,-27 C9,-27 15,-10 16,6 C17,20 9,27 0,27 C-9,27 -17,20 -16,6 C-15,-10 -9,-27 0,-27 Z" fill="url(#g)"/><path d="M-7,-14 C-9,-4 -9,6 -6,14" stroke="#fff" stroke-opacity=".45" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M-9,27 C-14,33 -10,45 -1,44 C4,44 5,38 3,35 C1,32 6,30 9,27 Z" fill="#8e8a5c" stroke="#5e5a36" stroke-width="1.5"/></svg>`);

  function lancar(x) {
    const alvoY = rnd(H * 0.12, H * 0.45);
    foguetes.push({ x: x ?? rnd(W * 0.1, W * 0.9), y: H * 0.92, vx: rnd(-1, 1), vy: -Math.sqrt(2 * 0.12 * (H * 0.92 - alvoY)), cor: CORES_FOGOS[randomVisual(CORES_FOGOS.length)] });
  }
  function randomVisual(n) { return Math.floor(Math.random() * n); }
  function explodir(f) {
    const n = Math.floor(rnd(70, 120)); const forma = Math.random();
    const cor2 = CORES_FOGOS[randomVisual(CORES_FOGOS.length)];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-0.05, 0.05);
      let v = rnd(2.2, 5.2); if (forma < 0.3) v = 4.2 + Math.sin(a * 5) * 1.2; // estrela
      faiscas.push({ x: f.x, y: f.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vida: rnd(55, 85), max: 85, cor: i % 3 ? f.cor : cor2, brilho: Math.random() < 0.3 });
    }
    som.estouro();
  }
  function chuva(n) {
    for (let i = 0; i < n; i++) cajus.push({ x: rnd(0, W), y: rnd(-H * 0.6, -30), vy: rnd(1.6, 3.4), vx: rnd(-0.6, 0.6), r: rnd(0, 6.28), vr: rnd(-0.05, 0.05), s: rnd(26, 46), osc: rnd(0, 6.28) });
    for (let i = 0; i < n * 3; i++) confete.push({ x: rnd(0, W), y: rnd(-H * 0.5, -10), vy: rnd(1.5, 3.2), vx: rnd(-1, 1), r: rnd(0, 6.28), vr: rnd(-0.2, 0.2), w: rnd(6, 11), h: rnd(3, 6), cor: CORES_FOGOS[randomVisual(CORES_FOGOS.length)], osc: rnd(0, 6.28) });
  }
  function quadro(t) {
    if (!ativo) return;
    const dt = Math.min(2.5, (t - (ultimo || t)) / 16.67); ultimo = t;
    // rastro: escurece aos poucos sem apagar
    cx.globalCompositeOperation = 'destination-out'; cx.fillStyle = 'rgba(0,0,0,0.22)'; cx.fillRect(0, 0, W, H);
    cx.globalCompositeOperation = 'lighter';
    if (lancando && t > proxLanc) { lancar(); if (Math.random() < 0.35) lancar(); proxLanc = t + rnd(280, 750); }
    for (let i = foguetes.length - 1; i >= 0; i--) {
      const f = foguetes[i]; f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 0.12 * dt;
      cx.fillStyle = '#fff3c4'; cx.beginPath(); cx.arc(f.x, f.y, 2.4, 0, 6.28); cx.fill();
      cx.fillStyle = 'rgba(255,200,80,.5)'; cx.beginPath(); cx.arc(f.x - f.vx, f.y + 6, 1.6, 0, 6.28); cx.fill();
      if (f.vy >= -0.4) { explodir(f); foguetes.splice(i, 1); }
    }
    for (let i = faiscas.length - 1; i >= 0; i--) {
      const p = faiscas[i]; p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.045 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vida -= dt;
      const a = Math.max(0, p.vida / p.max);
      cx.globalAlpha = p.brilho ? a * (0.5 + 0.5 * Math.sin(t / 40 + i)) : a;
      cx.fillStyle = p.cor; cx.beginPath(); cx.arc(p.x, p.y, 2.2, 0, 6.28); cx.fill();
      if (p.vida <= 0) faiscas.splice(i, 1);
    }
    cx.globalAlpha = 1;
    // frente: cajus e confete
    fx.clearRect(0, 0, W, H);
    if (chovendo && cajus.length < 26 && Math.random() < 0.08) chuva(1);
    for (let i = cajus.length - 1; i >= 0; i--) {
      const c = cajus[i]; c.osc += 0.03 * dt; c.x += (c.vx + Math.sin(c.osc) * 0.6) * dt; c.y += c.vy * dt; c.r += c.vr * dt;
      fx.save(); fx.translate(c.x, c.y); fx.rotate(c.r); fx.drawImage(imgCaju, -c.s / 2, -c.s, c.s, c.s * 2.1); fx.restore();
      if (c.y > H + 80) cajus.splice(i, 1);
    }
    for (let i = confete.length - 1; i >= 0; i--) {
      const c = confete[i]; c.osc += 0.08 * dt; c.x += (c.vx + Math.sin(c.osc)) * dt; c.y += c.vy * dt; c.r += c.vr * dt;
      fx.save(); fx.translate(c.x, c.y); fx.rotate(c.r); fx.scale(1, Math.abs(Math.sin(c.osc))); fx.fillStyle = c.cor; fx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); fx.restore();
      if (c.y > H + 20) confete.splice(i, 1);
    }
    requestAnimationFrame(quadro);
  }
  requestAnimationFrame(quadro);
  return {
    festa() { lancando = true; chovendo = true; for (let i = 0; i < 4; i++) setTimeout(() => lancar(W * (0.15 + i * 0.23)), i * 160); chuva(18); },
    acalmar() { lancando = false; chovendo = false; },
    lancar,
    parar() { ativo = false; window.removeEventListener('resize', ajustar); },
  };
}

// ---------------- Tela ----------------
let atual = null;
const mudoKey = 'rifa-som-mudo';
const lerMudo = () => { try { return localStorage.getItem(mudoKey) === '1'; } catch { return false; } };
const gravarMudo = (v) => { try { localStorage.setItem(mudoKey, v ? '1' : '0'); } catch {} };

export function animarSorteio({ tela, nums, vencedor, largura, rotulo, premio, imgPremio, teste, rapido, nomeGanhador }) {
  if (atual) atual.fechar();
  const fmt = (n) => String(n).padStart(largura, '0');
  let mudo = lerMudo();
  const som = criarSom(() => mudo);
  const timers = [];
  const depois = (ms, fn) => timers.push(setTimeout(fn, ms));

  tela.className = 'sorteio-tela' + (teste ? ' teste' : '');
  const fogosCv = el('canvas', { class: 'sort-fogos' });
  const frenteCv = el('canvas', { class: 'sort-frente' });
  const ceu = el('div', { class: 'sort-ceu' }); ceu.innerHTML = `<div class="sort-estrelas">${estrelas(110)}</div><div class="sort-lua"></div>`;
  const cenaEl = el('div', { class: 'sort-cena-box' }); cenaEl.innerHTML = cena();

  const btnSom = el('button', { class: 'sort-ctrl', title: 'Som', 'aria-label': 'Ligar ou desligar o som', text: mudo ? '🔇' : '🔊' });
  btnSom.onclick = () => { mudo = !mudo; gravarMudo(mudo); btnSom.textContent = mudo ? '🔇' : '🔊'; if (mudo) som.rufarParar(); };
  const btnTela = el('button', { class: 'sort-ctrl', title: 'Tela cheia', 'aria-label': 'Tela cheia', text: '⛶' });
  btnTela.onclick = () => { try { document.fullscreenElement ? document.exitFullscreen() : tela.requestFullscreen(); } catch {} };
  const btnX = el('button', { class: 'sort-ctrl oculto', title: 'Fechar', 'aria-label': 'Fechar', text: '✕' });

  const reels = el('div', { class: 'num girando', 'aria-hidden': 'true' });
  const digitos = fmt(vencedor).split('');
  const strips = digitos.map((d, i) => {
    const qtd = 28 + i * 14;
    const strip = el('div', { class: 'sort-strip' });
    for (let k = 0; k < qtd; k++) strip.append(el('span', { text: String(Math.floor(Math.random() * 10)) }));
    strip.append(el('span', { text: d }));
    reels.append(el('div', { class: 'sort-reel' }, strip));
    return { strip, qtd };
  });
  const painelNum = el('div', { class: 'sort-painel' }, reels);
  const status = el('div', { class: 'sort-status', 'aria-live': 'polite', text: rapido ? '' : `Sorteando entre ${nums.length} números…` });
  const nomeEl = el('div', { class: 'sort-nome oculto' });
  const btnNome = el('button', { class: 'btn btn-claro oculto', text: 'Mostrar nome do ganhador' });
  const btnFechar = el('button', { class: 'btn btn-amarelo oculto', text: 'Fechar' });
  const premioCard = imgPremio ? el('div', { class: 'sort-premio' }, el('img', { src: imgPremio, alt: '' }), el('span', { text: rotulo })) : null;

  tela.replaceChildren(...[
    ceu, fogosCv, cenaEl,
    teste ? el('div', { class: 'sort-teste-marca', text: 'TESTE' }) : null,
    el('div', { class: 'sort-ctrls' }, btnSom, btnTela, btnX),
    el('div', { class: 'sort-conteudo' },
      teste ? el('div', { class: 'faixa-teste', text: 'MODO TESTE · NÃO VALE' }) : null,
      el('div', { class: 'sort-marca' }, el('b', { text: 'Ação entre Amigos' }), el('small', { text: 'Núcleo Cajueiro Pequenino' })),
      el('div', { class: 'rot', text: `Sorteio do ${rotulo}` }),
      el('div', { class: 'sub', text: premio }),
      painelNum, status, nomeEl,
      el('div', { class: 'sort-botoes' }, btnNome, btnFechar)),
    premioCard, frenteCv,
  ].filter(Boolean));

  const fogos = criarFogos(fogosCv, frenteCv, som);
  const fechar = () => {
    timers.forEach(clearTimeout); fogos.parar(); som.fechar();
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch {}
    tela.classList.add('oculto'); tela.replaceChildren(); atual = null;
  };
  btnFechar.onclick = fechar; btnX.onclick = fechar;
  btnNome.onclick = () => { nomeEl.classList.remove('oculto'); btnNome.classList.add('oculto'); };
  atual = { fechar };

  const final = () => {
    som.rufarParar();
    const n = el('div', { class: 'num final', text: fmt(vencedor) });
    painelNum.replaceChildren(n);
    painelNum.classList.add('ganhou');
    status.textContent = teste ? 'Resultado de teste. Nada foi gravado.' : 'Número sorteado!';
    status.classList.add('final');
    if (nomeGanhador) { nomeEl.textContent = nomeGanhador; btnNome.classList.remove('oculto'); }
    btnFechar.classList.remove('oculto'); btnX.classList.remove('oculto');
    som.fanfarra();
    fogos.festa();
    depois(16000, () => fogos.acalmar());
  };

  if (rapido || nums.length < 2) { final(); return { fechar }; }

  // Roletas: cada dígito para em sequência, o último com mais suspense.
  som.rufarIniciar();
  const duracoes = strips.map((_, i) => 4200 + i * 1400 + (i === strips.length - 1 ? 900 : 0));
  requestAnimationFrame(() => requestAnimationFrame(() => {
    strips.forEach(({ strip, qtd }, i) => {
      strip.style.transition = `transform ${duracoes[i]}ms cubic-bezier(.12,.62,.18,1)`;
      strip.style.transform = `translateY(calc(-${qtd} * var(--alt)))`;
      depois(duracoes[i], () => { strip.parentElement.classList.add('parou'); som.baque(); som.rufarCrescer((i + 1) / strips.length); });
    });
  }));
  // tique a cada dígito que passa (só som)
  const ultimos = strips.map(() => 0);
  const ini = performance.now();
  const total = Math.max(...duracoes);
  const vigiar = (t) => {
    if (!atual || t - ini > total + 200) return;
    strips.forEach(({ strip }, i) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(strip).transform);
      const alt = strip.firstChild.offsetHeight || 1;
      const idx = Math.floor(-m.m42 / alt);
      if (idx !== ultimos[i]) { ultimos[i] = idx; if (i === strips.length - 1 || Math.random() < 0.35) som.tique(); }
    });
    requestAnimationFrame(vigiar);
  };
  requestAnimationFrame(vigiar);
  depois(total + 350, final);
  return { fechar };
}
