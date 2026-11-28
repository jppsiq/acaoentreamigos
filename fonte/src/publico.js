import { doc, onSnapshot } from 'firebase/firestore';
import { db, RIFA, contar, pad, fmtData, fmtDataHora, el, copiar, toast } from './common.js';

const $ = (id) => document.getElementById(id);
let estado = null;

// Galeria do drone
document.querySelectorAll('.miniaturas button').forEach((b) => b.addEventListener('click', () => {
  $('fotoDrone').src = b.dataset.src;
  document.querySelectorAll('.miniaturas button').forEach((x) => x.classList.toggle('ativo', x === b));
}));

$('copiarPix').addEventListener('click', async () => {
  const ok = await copiar(RIFA.pix);
  toast(ok ? 'Chave PIX copiada!' : 'Não consegui copiar. Copie manualmente: ' + RIFA.pix, ok ? '' : 'erro');
});
$('soDisp').addEventListener('change', () => render());

function render() {
  if (!estado) return;
  const grid = estado.grid || '';
  const total = estado.total || grid.length;
  const c = contar(grid);
  $('cD').textContent = c.D; $('cR').textContent = c.R; $('cV').textContent = c.V;
  $('bV').style.width = (100 * c.V / total) + '%';
  $('bR').style.width = (100 * c.R / total) + '%';
  if (estado.drawDate) $('dataSorteio').textContent = 'Sorteio: ' + fmtData(estado.drawDate);
  $('avisoEncerrado').classList.toggle('oculto', !estado.salesClosed);

  const res = estado.results || {};
  const ganhadores = new Set([res.first?.number, res.second?.number].filter(Boolean));
  const so = $('soDisp').checked;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < total; i++) {
    const s = grid[i] || 'D';
    if (so && s !== 'D') continue;
    const n = i + 1;
    const nome = s === 'D' ? 'disponível' : s === 'R' ? 'reservado' : 'vendido';
    frag.append(el('div', { class: 'pt ' + s + (ganhadores.has(n) ? ' ganhador' : ''), role: 'img', 'aria-label': `Número ${pad(n, total)}, ${nome}`, text: pad(n, total) }));
  }
  $('grade').replaceChildren(frag);

  const temRes = res.first || res.second;
  $('ganhadores').classList.toggle('oculto', !temRes);
  if (temRes) {
    const card = (r, rotulo, premio) => r
      ? el('div', { class: 'gan' }, el('small', { text: rotulo }), el('b', { text: pad(r.number, total) }), el('span', { text: premio }),
          el('div', { style: 'font-size:12px;color:var(--cinza);margin-top:4px', text: 'Sorteado em ' + fmtDataHora(r.at) }))
      : el('div', { class: 'gan aguardando' }, el('small', { text: rotulo }), el('b', { text: 'Aguardando sorteio' }), el('span', { text: premio }));
    $('ganLista').replaceChildren(card(res.first, '1º prêmio', RIFA.premio1), card(res.second, '2º prêmio', RIFA.premio2));
  }
}

function conectar() {
  const timer = setTimeout(() => { if (!estado) $('aoVivoTxt').textContent = 'Carregando… verifique sua internet'; }, 10000);
  onSnapshot(doc(db, 'public', 'state'), (snap) => {
    clearTimeout(timer);
    $('aoVivo').classList.add('on');
    $('aoVivoTxt').textContent = 'Ao vivo';
    if (!snap.exists()) {
      estado = { total: RIFA.totalInicial, grid: 'D'.repeat(RIFA.totalInicial), drawDate: RIFA.dataSorteioInicial, results: {} };
    } else estado = snap.data();
    render();
  }, (err) => {
    console.error(err);
    $('aoVivo').classList.remove('on');
    $('aoVivoTxt').textContent = 'Sem conexão. Recarregue a página.';
  });
}
conectar();
