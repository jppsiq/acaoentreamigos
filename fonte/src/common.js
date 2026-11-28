import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { firebaseConfig } from './firebase-config.js';

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

export const RIFA = {
  nome: 'Ação entre Amigos',
  nucleo: 'Núcleo Cajueiro Pequenino',
  preco: 15,
  pix: '10902689000101',
  pixTitular: 'CEBUDV, Núcleo Cajueiro Pequenino',
  premio1: 'Drone Obstacle Avoidance KY102',
  premio1Curto: 'drone',
  premio2: 'Kit de Pedras Ornamentais',
  premio2Curto: 'kit de pedras',
  totalInicial: 350,
  dataSorteioInicial: '2026-12-20',
  prazoReservaInicial: 3,
};

export const ST = { D: 'D', R: 'R', V: 'V' };
export const ST_NOME = { D: 'Disponível', R: 'Reservado', V: 'Vendido' };

export const pad = (n, total = 350) => String(n).padStart(Math.max(3, String(total).length), '0');
export const brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const fmtData = (iso) => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
export const fmtDataHora = (ms) => {
  if (!ms) return '';
  const d = new Date(ms);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' +
    d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};
export const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function contar(grid) {
  let D = 0, R = 0, V = 0;
  for (const c of grid || '') { if (c === 'R') R++; else if (c === 'V') V++; else D++; }
  return { D, R, V, total: (grid || '').length };
}

export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}

// Inteiro uniforme em [0, n) usando o gerador criptográfico do navegador,
// com amostragem por rejeição (descarta valores do "resto" para não haver viés).
export function randomInt(n) {
  if (!Number.isInteger(n) || n <= 0) throw new Error('n inválido');
  const max = 0x100000000; // 2^32
  const limite = max - (max % n);
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limite) return buf[0] % n;
  }
}

export async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; }
  catch {
    const t = el('textarea', { style: 'position:fixed;opacity:0' }); t.value = texto; document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch {} t.remove(); return ok;
  }
}

export function toast(msg, tipo = '') {
  let box = document.getElementById('toasts');
  if (!box) { box = el('div', { id: 'toasts', 'aria-live': 'polite' }); document.body.append(box); }
  const t = el('div', { class: 'toast ' + tipo, text: msg });
  box.append(t);
  setTimeout(() => t.classList.add('sai'), 3200);
  setTimeout(() => t.remove(), 3700);
}
