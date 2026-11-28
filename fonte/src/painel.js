import { initializeApp } from 'firebase/app';
import { getAuth, initializeAuth, inMemoryPersistence, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { doc, collection, query, orderBy, limit, onSnapshot, runTransaction, getDoc, getDocs, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { app, db, RIFA, ST_NOME, pad, brl, fmtData, fmtDataHora, hojeISO, contar, el, randomInt, copiar, toast } from './common.js';
import { firebaseConfig } from './firebase-config.js';
import { animarSorteio } from './animacao.js';

const auth = getAuth(app);
const $ = (id) => document.getElementById(id);
const DIA = 86400000;

const S = {
  user: null, admin: null, ownerUid: null,
  pub: null, points: new Map(), admins: new Map(), log: [], logLimite: 200, draws: {},
  aba: 'pontos', filtro: 'todos', busca: '', selecionando: false, sel: new Set(),
  ficha: null, // { tipo:'um'|'lote', nums:[...], vs: Map, ... }
  salvando: false, criandoDono: false,
};
let unsubs = [];
const parar = () => { unsubs.forEach((u) => u()); unsubs = []; };

class Erro extends Error { constructor(code, msg, extra) { super(msg); this.code = code; this.extra = extra; } }
const k = (n) => String(n).padStart(4, '0'); // id do documento do ponto
const P = (n) => pad(n, S.pub?.total || 350);
const nomeAdmin = (uid, reserva) => (S.admins.get(uid)?.name || reserva || 'Alguém');
const primeiroNome = (s) => (s || '').trim().split(/\s+/)[0] || '';
const normaliza = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const pontoDe = (n) => S.points.get(n) || { status: 'D', v: 0 };
const statusDe = (n) => (S.pub?.grid?.[n - 1]) || 'D';
const prazo = () => S.pub?.staleDays || RIFA.prazoReservaInicial;
const antigo = (p) => p.status === 'R' && !p.pacote && p.reservedAt && Date.now() - p.reservedAt > prazo() * DIA;
const fechado = () => !!S.pub?.salesClosed;
// Lista de números com sequências compactadas: "041 a 050, 060 e 061"
const listaNums = (nums) => {
  const s = [...new Set(nums)].sort((a, b) => a - b); const partes = [];
  for (let i = 0; i < s.length;) {
    let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    if (j - i >= 2) partes.push(`${P(s[i])} a ${P(s[j])}`); else for (let t = i; t <= j; t++) partes.push(P(s[t]));
    i = j + 1;
  }
  return partes.length <= 1 ? partes.join('') : partes.slice(0, -1).join(', ') + ' e ' + partes[partes.length - 1];
};
const mesmaPessoa = (a, b) => normaliza(a) === normaliza(b);
function msgErro(e) {
  const c = e?.code || '';
  if (c === 'permission-denied') return 'Sem permissão para esta ação.';
  if (c === 'unavailable' || c === 'auth/network-request-failed') return 'Sem conexão com a internet. Tente de novo.';
  if (c === 'auth/invalid-credential' || c === 'auth/wrong-password' || c === 'auth/user-not-found' || c === 'auth/invalid-email') return 'Usuário ou senha incorretos.';
  if (c === 'auth/too-many-requests') return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
  if (c === 'auth/email-already-in-use') return 'Este usuário já existe. Escolha outro.';
  if (c === 'auth/weak-password') return 'Senha fraca: use pelo menos 6 caracteres.';
  return e?.message || 'Algo deu errado.';
}

// ============ LOGINS (usuário e senha) ============
// O Firebase exige um e-mail; usamos "usuario@<domínio do projeto>", que não recebe mensagens.
const DOMINIO = `${firebaseConfig.projectId}.firebaseapp.com`;
function limpaUsuario(u) {
  return (u || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, '');
}
function emailDe(u) {
  const x = limpaUsuario(u);
  return x.includes('@') ? x : `${x}@${DOMINIO}`;
}
function usuarioValido(u) { return /^[a-z0-9][a-z0-9._-]{1,29}$/.test(limpaUsuario(u)); }
const usuarioDoEmail = (e) => (e || '').endsWith('@' + DOMINIO) ? e.slice(0, -DOMINIO.length - 1) : (e || '');

document.addEventListener('change', (e) => {
  const v = e.target.closest('[data-ver]'); if (!v) return;
  v.dataset.ver.split(',').forEach((id) => { $(id).type = v.checked ? 'text' : 'password'; });
});

// ============ TELAS ============
function tela(id) {
  ['telaCarregando', 'telaLogin', 'telaPrimeiro', 'telaSemAcesso', 'telaIniciar', 'app'].forEach((t) => $(t).classList.toggle('oculto', t !== id));
  $('nav').classList.toggle('oculto', id !== 'app');
  if (id !== 'app') $('barraSel').classList.add('oculto');
}

$('formLogin').addEventListener('submit', async (e) => {
  e.preventDefault();
  const u = $('lgUsuario').value, s = $('lgSenha').value;
  $('lgErro').textContent = '';
  if (!limpaUsuario(u) || !s) { $('lgErro').textContent = 'Informe usuário e senha.'; return; }
  const b = $('btnEntrar'); b.disabled = true; b.textContent = 'Entrando…';
  try { await signInWithEmailAndPassword(auth, emailDe(u), s); $('lgSenha').value = ''; }
  catch (err) { $('lgErro').textContent = msgErro(err); }
  finally { b.disabled = false; b.textContent = 'Entrar'; }
});

$('formPrimeiro').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = $('pmNome').value.trim().replace(/\s+/g, ' '), u = $('pmUsuario').value, s1 = $('pmSenha').value, s2 = $('pmSenha2').value;
  const erro = (m) => { $('pmErro').textContent = m; };
  if (!nome) return erro('Informe seu nome.');
  if (!usuarioValido(u)) return erro('Usuário: de 2 a 30 letras ou números, sem espaços nem acentos.');
  if (s1.length < 6) return erro('A senha precisa ter pelo menos 6 caracteres.');
  if (s1 !== s2) return erro('As duas senhas não são iguais.');
  erro('');
  const b = $('btnPrimeiro'); b.disabled = true; b.textContent = 'Criando…';
  S.criandoDono = true;
  try {
    const cred = await createUserWithEmailAndPassword(auth, emailDe(u), s1);
    const uid = cred.user.uid;
    const lote = writeBatch(db);
    lote.set(doc(db, 'admins', uid), { name: nome, usuario: limpaUsuario(u), role: 'owner', at: Date.now() });
    lote.set(doc(db, 'meta', 'owner'), { uid });
    await lote.commit();
    toast('Pronto! Seu login de responsável foi criado.');
  } catch (err) {
    erro(msgErro(err));
    if (auth.currentUser) { try { await signOut(auth); } catch {} }
  } finally { S.criandoDono = false; b.disabled = false; b.textContent = 'Criar meu login e entrar'; }
});

document.querySelectorAll('[data-sair]').forEach((b) => b.addEventListener('click', async () => { parar(); await signOut(auth); }));

async function telaDeEntrada() {
  tela('telaCarregando');
  let temDono = true;
  try { temDono = (await getDoc(doc(db, 'meta', 'owner'))).exists(); } catch (e) { console.error(e); }
  if (S.user) return; // entrou enquanto verificava
  tela(temDono ? 'telaLogin' : 'telaPrimeiro');
}

onAuthStateChanged(auth, (u) => { S.user = u; tentativas = 0; reiniciarSessao(); });
function reiniciarSessao() {
  const u = S.user;
  parar();
  S.admin = null;
  $('quem').textContent = '';
  if (!u) { telaDeEntrada(); return; }
  tela('telaCarregando');
  // Escuta o próprio registro de organizadora.
  unsubs.push(onSnapshot(doc(db, 'admins', u.uid), { includeMetadataChanges: true }, (snap) => {
    // espera o servidor confirmar (uma gravação local ainda não vale para as regras)
    if (snap.metadata?.hasPendingWrites || snap.metadata?.fromCache) return;
    if (snap.exists()) {
      const jaEra = !!S.admin;
      S.admin = snap.data();
      $('quem').textContent = S.admin.name || '';
      if (!jaEra) iniciarPainel();
    } else {
      if (S.admin) { parar(); S.admin = null; toast('Seu acesso foi removido.', 'erro'); }
      if (S.criandoDono) return;
      tela('telaSemAcesso');
    }
  }, (e) => { console.error(e); if (!S.criandoDono) tela('telaSemAcesso'); }));
}

// ============ PAINEL ============
let tentativas = 0;
function falhaLeitura(e) {
  console.error(e);
  if (e?.code === 'permission-denied' && S.admin && tentativas < 3) {
    tentativas++;
    setTimeout(() => { parar(); S.admin = null; S.pub = null; S.pontosOk = false; reiniciarSessao(); }, 1500 * tentativas);
  }
}
function iniciarPainel() {
  tela('telaCarregando');
  const u = S.user;
  const timer = setTimeout(() => { if (!S.pub) toast('Demorando para carregar. Verifique a internet.', 'erro'); }, 10000);
  let pubOk = false;
  unsubs.push(onSnapshot(doc(db, 'public', 'state'), (snap) => {
    clearTimeout(timer);
    if (!snap.exists()) { S.pub = null; tela('telaIniciar'); return; }
    S.pub = snap.data();
    if (!pubOk) { pubOk = true; tela('app'); }
    else if (!$('telaIniciar').classList.contains('oculto')) tela('app');
    renderTudo();
  }, (e) => { console.error(e); toast(msgErro(e), 'erro'); }));
  unsubs.push(onSnapshot(collection(db, 'points'), (qs) => {
    const novo = new Map();
    qs.forEach((d) => novo.set(Number(d.id), d.data()));
    S.points = novo; S.pontosOk = true;
    verificarConflitoAoVivo();
    renderTudo();
  }, falhaLeitura));
  unsubs.push(onSnapshot(collection(db, 'admins'), (qs) => {
    S.admins = new Map(); qs.forEach((d) => S.admins.set(d.id, d.data()));
    renderTudo();
  }, falhaLeitura));
  unsubs.push(onSnapshot(doc(db, 'meta', 'owner'), (s) => { S.ownerUid = s.exists() ? s.data().uid : null; renderAjustes(); }, () => {}));
  unsubs.push(onSnapshot(collection(db, 'draws'), (qs) => {
    S.draws = {}; qs.forEach((d) => { S.draws[d.id] = d.data(); }); renderSorteio();
  }, falhaLeitura));
  assinarLog();
}

function assinarLog() {
  if (S.unsubLog) S.unsubLog();
  S.unsubLog = onSnapshot(query(collection(db, 'log'), orderBy('at', 'desc'), limit(S.logLimite)), (qs) => {
    S.log = []; qs.forEach((d) => S.log.push(d.data())); renderLog();
  }, falhaLeitura);
  unsubs.push(() => S.unsubLog && S.unsubLog());
}
$('maisLog').addEventListener('click', () => { S.logLimite += 200; assinarLog(); });

$('btnIniciar').addEventListener('click', async () => {
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'public', 'state');
      const s = await tx.get(ref);
      if (s.exists()) return;
      tx.set(ref, {
        total: RIFA.totalInicial, grid: 'D'.repeat(RIFA.totalInicial), drawDate: RIFA.dataSorteioInicial,
        staleDays: RIFA.prazoReservaInicial, salesClosed: false, closedAt: null,
        results: { first: null, second: null }, updatedAt: Date.now(),
      });
      tx.set(doc(collection(db, 'log')), { at: Date.now(), by: S.user.uid, byName: S.admin.name, type: 'config', detail: `Rifa iniciada com ${RIFA.totalInicial} pontos` });
    });
  } catch (e) { toast(msgErro(e), 'erro'); }
});

// Navegação
document.querySelectorAll('#nav button').forEach((b) => b.addEventListener('click', () => {
  S.aba = b.dataset.aba;
  document.querySelectorAll('#nav button').forEach((x) => x.classList.toggle('ativo', x === b));
  document.querySelectorAll('.aba').forEach((a) => a.classList.toggle('oculto', a.id !== 'aba-' + S.aba));
  if (S.aba !== 'pontos') sairSelecao();
  window.scrollTo(0, 0);
}));

function renderTudo() {
  if (!S.pub) return;
  renderResumo(); renderGrade(); renderCompradores(); renderSorteio(); renderAjustes(); renderLog();
  if (S.ficha && !S.salvando) atualizarMetaFicha();
}

// ============ RESUMO ============
function renderResumo() {
  const c = contar(S.pub.grid);
  const card = (cls, v, r) => el('div', { class: 'r ' + cls }, el('b', { text: v }), el('small', { text: r }));
  $('resumo').replaceChildren(
    card('', c.total, 'Total'), card('D', c.D, 'Disponíveis'), card('R', c.R, 'Reservados'), card('V', c.V, 'Vendidos'),
    card('din', brl(c.V * RIFA.preco), 'Arrecadado'), card('din', brl(c.R * RIFA.preco), 'Pendente'),
  );
  const porVend = new Map(); const nomesVend = new Map();
  for (const [n, p] of S.points) if (p.status === 'V' && statusDe(n) === 'V') {
    const kk = p.seller || '?'; porVend.set(kk, (porVend.get(kk) || 0) + 1); if (p.sellerName) nomesVend.set(kk, p.sellerName);
  }
  const chips = [...porVend.entries()].sort((a, b) => b[1] - a[1]).map(([uid, q]) =>
    el('span', { text: `${uid === '?' ? 'Sem vendedora' : nomeAdmin(uid, nomesVend.get(uid))}: ${q} vendido${q > 1 ? 's' : ''} (${brl(q * RIFA.preco)})` }));
  const nAnt = [...S.points.values()].filter(antigo).length;
  if (nAnt) chips.push(el('span', { class: 'alerta', role: 'button', tabindex: '0', style: 'cursor:pointer', text: `${nAnt} reserva${nAnt > 1 ? 's' : ''} com mais de ${prazo()} dias · ver`, onclick: () => document.querySelector('#filtros [data-f="antigo"]').click() }));
  $('porAdmin').replaceChildren(...chips);
  $('avisoFechado').classList.toggle('oculto', !fechado());
  $('btnSelecionar').classList.toggle('oculto', fechado());
  $('btnFaixa').classList.toggle('oculto', fechado());
}

// ============ GRADE ============
$('busca').addEventListener('input', (e) => { S.busca = e.target.value; renderGrade(); });
document.querySelectorAll('#filtros button').forEach((b) => b.addEventListener('click', () => {
  S.filtro = b.dataset.f;
  document.querySelectorAll('#filtros button').forEach((x) => x.classList.toggle('ativo', x === b));
  renderGrade();
}));

function passaFiltro(n) {
  const s = statusDe(n);
  const p = pontoDe(n);
  if (S.filtro === 'antigo') { if (!(s === 'R' && antigo(p))) return false; }
  else if (S.filtro !== 'todos' && s !== S.filtro) return false;
  const b = S.busca.trim();
  if (!b) return true;
  if (/^\d+$/.test(b)) return String(n) === String(Number(b)) || P(n).includes(b);
  return (s !== 'D' && normaliza(p.buyer).includes(normaliza(b))) || normaliza(p.resp).includes(normaliza(b));
}

function renderGrade() {
  if (!S.pub) return;
  const total = S.pub.total;
  const frag = document.createDocumentFragment();
  let mostrados = 0;
  for (let n = 1; n <= total; n++) {
    if (!passaFiltro(n)) continue;
    mostrados++;
    const s = statusDe(n);
    const p = pontoDe(n);
    const cls = ['pt', s];
    if (s === 'R' && antigo(p)) cls.push('antigo');
    if (S.sel.has(n)) cls.push('sel');
    const rot = `${P(n)} ${ST_NOME[s]}${s !== 'D' && p.buyer ? ', ' + p.buyer : ''}${p.resp ? ` · a ser vendido por ${p.resp}` : ''}`;
    frag.append(el('button', { class: cls.join(' '), dataset: { n }, 'aria-label': rot, title: rot, text: P(n) }));
  }
  $('grade').replaceChildren(frag);
  $('grade').classList.toggle('modo-sel', S.selecionando);
  $('contagem').textContent = mostrados === total ? `${total} pontos` : `Mostrando ${mostrados} de ${total}`;
}
$('grade').addEventListener('click', (e) => {
  const b = e.target.closest('.pt'); if (!b) return;
  if (!S.pontosOk) { toast('Carregando os dados, aguarde um instante.'); return; }
  const n = Number(b.dataset.n);
  if (S.selecionando) alternarSel(n); else abrirFicha(n);
});

// ============ SELEÇÃO MÚLTIPLA ============
$('btnSelecionar').addEventListener('click', () => { S.selecionando ? sairSelecao() : entrarSelecao(); });
function entrarSelecao() {
  S.selecionando = true; S.sel.clear();
  $('btnSelecionar').textContent = 'Sair da seleção'; $('btnSelecionar').classList.replace('btn-claro', 'btn-amarelo'); $('btnFaixa').disabled = true;
  renderSel(); renderGrade();
}
function sairSelecao() {
  S.selecionando = false; S.sel.clear();
  $('btnSelecionar').textContent = 'Selecionar vários'; $('btnSelecionar').classList.replace('btn-amarelo', 'btn-claro'); $('btnFaixa').disabled = false;
  renderSel(); renderGrade();
}
function alternarSel(n) {
  const s = statusDe(n);
  if (s === 'V') { toast(`O ${P(n)} já está vendido. Abra a ficha dele fora do modo de seleção.`); return; }
  S.sel.has(n) ? S.sel.delete(n) : S.sel.add(n);
  renderSel(); renderGrade();
}
function renderSel() {
  const on = S.selecionando;
  $('barraSel').classList.toggle('oculto', !on);
  if (!on) return;
  const nums = [...S.sel].sort((a, b) => a - b);
  $('selInfo').textContent = nums.length ? `${nums.length} selecionado${nums.length > 1 ? 's' : ''}: ${listaNums(nums)} · ${brl(nums.length * RIFA.preco)}` : 'Toque nos números para selecionar';
  $('selReservar').disabled = !nums.length;
  $('selVender').disabled = !nums.length;
}
$('selLimpar').addEventListener('click', sairSelecao);
$('selReservar').addEventListener('click', () => abrirLote([...S.sel], 'R'));
$('selVender').addEventListener('click', () => abrirLote([...S.sel], 'V'));

// ============ FAIXA DE NÚMEROS ============
const MAX_FAIXA = 200;
$('btnFaixa').addEventListener('click', abrirFaixa);
function abrirFaixa() {
  if (fechado()) return;
  const F = { acao: 'R' };
  const de = el('input', { type: 'number', id: 'fxDe', inputmode: 'numeric', min: '1', max: String(S.pub.total), placeholder: 'De' });
  const ate = el('input', { type: 'number', id: 'fxAte', inputmode: 'numeric', min: '1', max: String(S.pub.total), placeholder: 'Até' });
  const resumo = el('div', { class: 'faixa-resumo', id: 'fxResumo', text: 'Informe o primeiro e o último número.' });
  const F0 = 'P';
  F.acao = F0;
  const seg = el('div', { class: 'segmento' },
    el('button', { class: 'D ativo', dataset: { a: 'P' }, text: 'Definir vendedor' }),
    el('button', { class: 'R', dataset: { a: 'R' }, text: 'Reservar' }), el('button', { class: 'V', dataset: { a: 'V' }, text: 'Vender' }));
  const continuar = el('button', { class: 'btn btn-verde btn-bloco', id: 'fxContinuar', disabled: true, text: 'Continuar' });
  const calc = () => {
    const a = Math.floor(Number(de.value)), b = Math.floor(Number(ate.value));
    const tot = S.pub.total;
    if (!a || !b) { resumo.textContent = 'Informe o primeiro e o último número.'; continuar.disabled = true; return null; }
    if (a < 1 || b > tot || a > b) { resumo.textContent = `Use números de 1 a ${tot}, com o primeiro menor ou igual ao último.`; continuar.disabled = true; return null; }
    if (b - a + 1 > MAX_FAIXA) { resumo.textContent = `No máximo ${MAX_FAIXA} números por vez.`; continuar.disabled = true; return null; }
    const nums = []; for (let n = a; n <= b; n++) nums.push(n);
    const D = nums.filter((n) => statusDe(n) === 'D').length, R = nums.filter((n) => statusDe(n) === 'R'), V = nums.filter((n) => statusDe(n) === 'V');
    const donos = [...new Set(R.map((n) => pontoDe(n).buyer).filter(Boolean))];
    resumo.textContent = `${nums.length} número${nums.length > 1 ? 's' : ''} (${listaNums(nums)}), ${brl(nums.length * RIFA.preco)}. ` +
      `${D} disponíve${D === 1 ? 'l' : 'is'}` + (R.length ? `, ${R.length} reservado${R.length > 1 ? 's' : ''} (${donos.slice(0, 3).join(', ')}${donos.length > 3 ? '…' : ''})` : '') +
      (V.length ? `, ${V.length} já vendido${V.length > 1 ? 's' : ''}${F.acao === 'P' ? '' : ` (fica${V.length > 1 ? 'm' : ''} de fora)`}` : '') + '.';
    continuar.disabled = F.acao !== 'P' && V.length === nums.length;
    return nums;
  };
  de.addEventListener('input', calc); ate.addEventListener('input', calc);
  seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; F.acao = b.dataset.a; seg.querySelectorAll('button').forEach((x) => x.classList.toggle('ativo', x === b)); calc(); });
  continuar.addEventListener('click', () => { const nums = calc(); if (!nums) return; if (F.acao === 'P') abrirDesignar(nums); else abrirLote(nums, F.acao); });
  S.ficha = null;
  abrirFolha([
    el('div', { class: 'folha-topo' }, el('h2', { text: 'Faixa de números' }), el('button', { class: 'fechar', 'aria-label': 'Fechar', text: '✕', onclick: fecharFolha })),
    el('p', { class: 'ajuda', text: 'Defina quem vai vender uma série (ex.: 41 a 50 a ser vendido por Fulano; os números continuam disponíveis), reserve ou registre a venda de uma série (ex.: 31 a 40 comprados por Sicrano).' }),
    el('div', { class: 'faixa-linha' }, de, el('span', { text: 'até' }), ate),
    seg, resumo, continuar,
    el('button', { class: 'btn btn-claro btn-bloco', style: 'margin-top:8px', text: 'Cancelar', onclick: fecharFolha }),
  ]);
  setTimeout(() => de.focus(), 100);
}

function abrirDesignar(nums) {
  const vs = new Map(nums.map((n) => [n, pontoDe(n).v || 0]));
  const atuais = [...new Set(nums.map((n) => pontoDe(n).resp).filter(Boolean))];
  const inp = el('input', { type: 'text', id: 'dgNome', autocomplete: 'off', autocapitalize: 'words', list: 'listaVend', value: atuais.length === 1 ? atuais[0] : '' });
  const erro = el('div', { class: 'erro-campo' });
  const btn = el('button', { class: 'btn btn-verde btn-bloco', id: 'dgSalvar', text: 'Salvar vendedor' });
  const vendedores = [...new Set([...S.points.values()].map((x) => x.resp).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  S.ficha = { tipo: 'designar', nums, vs };
  abrirFolha([
    el('div', { class: 'folha-topo' }, el('h2', { text: 'Definir vendedor' }), el('button', { class: 'fechar', 'aria-label': 'Fechar', text: '✕', onclick: () => !S.salvando && fecharFolha() })),
    el('div', { id: 'fConflito' }),
    el('div', { class: 'numeros-lote' }, el('span', { text: listaNums(nums) })),
    el('p', { class: 'ajuda', text: `${nums.length} número${nums.length > 1 ? 's' : ''}. O status de cada um não muda: disponíveis continuam disponíveis.` + (atuais.length ? ` Hoje: ${atuais.slice(0, 3).join(', ')}${atuais.length > 3 ? '…' : ''}.` : '') }),
    el('div', { class: 'campo' }, el('label', { for: 'dgNome', text: 'A ser vendido por' }), inp, erro),
    el('datalist', { id: 'listaVend' }, ...vendedores.map((x) => el('option', { value: x }))),
    btn,
    el('button', { class: 'btn btn-claro btn-bloco', style: 'margin-top:8px', text: 'Cancelar', onclick: () => !S.salvando && fecharFolha() }),
  ]);
  btn.onclick = async () => {
    const nome = inp.value.trim().replace(/\s+/g, ' ');
    if (!nome) { erro.textContent = 'Informe quem vai vender.'; return; }
    const jaMudados = nums.filter((n) => (pontoDe(n).v || 0) !== vs.get(n));
    if (jaMudados.length) { mostrarConflito(jaMudados); return; }
    S.salvando = true; btn.disabled = true; btn.textContent = 'Salvando…';
    try {
      await designar(nums, nome, vs);
      S.salvando = false; fecharFolha(); toast(`${listaNums(nums)}: a ser vendido por ${nome}`);
    } catch (e) {
      S.salvando = false; btn.disabled = false; btn.textContent = 'Salvar vendedor';
      if (e.code === 'conflito') mostrarConflito(e.extra); else toast(msgErro(e), 'erro');
    }
  };
  setTimeout(() => inp.focus(), 100);
}
async function designar(nums, nome, vs) {
  const uid = S.user.uid; const byName = S.admin.name || '';
  await runTransaction(db, async (tx) => {
    const st = (await tx.get(doc(db, 'public', 'state'))).data();
    if (st.salesClosed) throw new Erro('fechado', 'As vendas já foram encerradas.');
    const refs = nums.map((n) => doc(db, 'points', k(n)));
    const snaps = await Promise.all(refs.map((r) => tx.get(r)));
    const atuais = snaps.map((sn) => (sn.exists() ? sn.data() : { status: 'D', v: 0 }));
    const conflitos = nums.filter((n, i) => (atuais[i].v || 0) !== vs.get(n));
    if (conflitos.length) throw new Erro('conflito', 'Alterado por outra pessoa', conflitos);
    const agora = Date.now();
    atuais.forEach((cur, i) => {
      tx.set(refs[i], { ...cur, status: cur.status || 'D', resp: nome, grupo: mesmaPessoa(cur.resp, nome) ? (cur.grupo || '') : '', v: (cur.v || 0) + 1, updatedAt: agora, updatedBy: uid, updatedByName: byName });
    });
    tx.set(doc(collection(db, 'log')), { at: agora, by: uid, byName, type: 'resp', detail: `${listaNums(nums)}: a ser vendido por ${nome}` });
  });
}

// ============ FICHA (um ponto ou lote) ============
function abrirFolha(conteudo) {
  $('folha').replaceChildren(...conteudo);
  $('folha').classList.remove('oculto'); $('fundo').classList.remove('oculto');
  document.body.style.overflow = 'hidden';
  $('folha').scrollTop = 0;
}
function fecharFolha() {
  $('folha').classList.add('oculto'); $('fundo').classList.add('oculto');
  document.body.style.overflow = '';
  S.ficha = null;
}
$('fundo').addEventListener('click', () => { if (!S.salvando) fecharFolha(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.ficha && !S.salvando) fecharFolha(); });

function opcoesVendedora(selecionada) {
  const sel = el('select', { id: 'fVend' });
  const lista = [...S.admins.entries()].sort((a, b) => (a[1].name || '').localeCompare(b[1].name || ''));
  for (const [uid, a] of lista) { const o = el('option', { value: uid, text: a.name || a.email }); if (uid === selecionada) o.selected = true; sel.append(o); }
  return sel;
}

function abrirFicha(n) {
  const p = pontoDe(n);
  const s = statusDe(n);
  S.ficha = { tipo: 'um', nums: [n], vs: new Map([[n, p.v || 0]]), original: s, alvo: s, pag: p.payMethod || 'pix' };
  montarFicha();
}
function abrirLote(nums, alvo, opts = {}) {
  const todos = [...new Set(nums)].sort((a, b) => a - b);
  const vendidos = todos.filter((n) => statusDe(n) === 'V');
  nums = todos.filter((n) => statusDe(n) !== 'V');
  if (vendidos.length) toast(`${listaNums(vendidos)}: já vendido${vendidos.length > 1 ? 's' : ''}, fica${vendidos.length > 1 ? 'm' : ''} de fora.`);
  if (!nums.length) return false;
  const vs = new Map(nums.map((n) => [n, pontoDe(n).v || 0]));
  // Pré-preenche se todos os reservados são da mesma pessoa
  const reservados = nums.map(pontoDe).filter((p) => p.status === 'R' && p.buyer);
  const ref = reservados.length && reservados.every((p) => mesmaPessoa(p.buyer, reservados[0].buyer)) ? reservados[0] : {};
  S.ficha = { tipo: 'lote', nums, vs, alvo, pag: 'pix', pre: ref };
  montarFicha();
  return true;
}

function montarFicha() {
  const f = S.ficha;
  const um = f.tipo === 'um';
  const n = f.nums[0];
  const p = um ? pontoDe(n) : (f.pre || {});
  const ro = fechado();
  const topo = el('div', { class: 'folha-topo' },
    el('div', {}, el('h2', { text: um ? `Ponto ${P(n)}` : (f.alvo === 'R' ? 'Reservar números' : 'Vender números') }),
      um ? el('span', { class: 'badge ' + f.original, id: 'fBadge', text: ST_NOME[f.original] }) : null),
    el('button', { class: 'fechar', 'aria-label': 'Fechar', text: '✕', onclick: () => !S.salvando && fecharFolha() }));
  const partes = [topo, el('div', { id: 'fConflito' })];

  if (ro) partes.push(el('div', { class: 'avisoFechado', text: 'Vendas encerradas: este ponto não pode mais ser alterado.' }));

  if (um) {
    partes.push(el('div', { class: 'campo campo-resp' }, el('label', { for: 'fResp' }, 'A ser vendido por ', p.grupo ? el('span', { class: 'tag', text: p.grupo }) : null),
      el('input', { type: 'text', id: 'fResp', autocomplete: 'off', autocapitalize: 'words', disabled: ro, value: p.resp || '', list: 'listaVend', placeholder: 'Membro responsável por vender este número' })));
    const seg = el('div', { class: 'segmento', role: 'radiogroup', 'aria-label': 'Status' });
    for (const s of ['D', 'R', 'V']) {
      seg.append(el('button', { class: s + (f.alvo === s ? ' ativo' : ''), role: 'radio', 'aria-checked': String(f.alvo === s), disabled: ro, text: ST_NOME[s], onclick: () => { f.alvo = s; atualizarVisFicha(); } }));
    }
    partes.push(seg);
  } else {
    partes.push(f.nums.length > 16
      ? el('div', { class: 'numeros-lote' }, el('span', { text: listaNums(f.nums) }))
      : el('div', { class: 'numeros-lote' }, ...f.nums.map((x) => el('span', { text: P(x) }))));
    const outros = f.nums.filter((x) => statusDe(x) === 'R' && pontoDe(x).buyer && !mesmaPessoa(pontoDe(x).buyer, f.pre?.buyer || ''));
    if (outros.length) partes.push(el('p', { class: 'ajuda', text: `${outros.length} destes números já estão reservados para outra pessoa. Ao salvar, eles passam para o nome abaixo.` }));
    const vends = [...new Set(f.nums.map((x) => pontoDe(x).resp).filter(Boolean))];
    if (vends.length) partes.push(el('p', { class: 'ajuda', text: `A ser vendido por: ${vends.slice(0, 4).join(', ')}${vends.length > 4 ? '…' : ''}. Isso não muda.` }));
    partes.push(el('div', { class: 'total-lote', text: `${f.nums.length} número${f.nums.length > 1 ? 's' : ''} · ${brl(f.nums.length * RIFA.preco)}` }));
  }

  const dados = el('div', { id: 'fDados' },
    el('div', { class: 'campo' }, el('label', { for: 'fNome' }, 'Nome do comprador ', el('em', { text: '*' })),
      el('input', { type: 'text', id: 'fNome', autocomplete: 'off', autocapitalize: 'words', disabled: ro, value: p.buyer || '', list: 'listaNomes' }),
      el('div', { class: 'erro-campo', id: 'fNomeErro' })),
    el('div', { class: 'campo' }, el('label', { for: 'fTel', text: 'Telefone / WhatsApp' }),
      el('input', { type: 'tel', id: 'fTel', inputmode: 'tel', autocomplete: 'off', placeholder: '(85) 9 0000-0000', disabled: ro, value: p.phone || '' })),
    el('div', { class: 'campo' }, el('label', { for: 'fVend', text: 'Quem registrou a venda (organizadora)' }), opcoesVendedora(p.seller || S.user.uid)),
    el('div', { id: 'fPagamento' },
      el('div', { class: 'campo' }, el('label', { text: 'Forma de pagamento' }),
        el('div', { class: 'opcoes2', id: 'fPag' },
          el('button', { dataset: { v: 'pix' }, disabled: ro, text: 'PIX' }), el('button', { dataset: { v: 'dinheiro' }, disabled: ro, text: 'Dinheiro' }))),
      el('div', { class: 'campo' }, el('label', { for: 'fData', text: 'Data do pagamento' }),
        el('input', { type: 'date', id: 'fData', disabled: ro, value: p.payDate || hojeISO() }))),
    el('div', { class: 'campo' }, el('label', { for: 'fObs', text: 'Observações' }),
      el('textarea', { id: 'fObs', disabled: ro }, p.obs || '')),
  );
  if (ro) dados.querySelector('#fVend').disabled = true;
  partes.push(dados);
  const nomes = [...new Set([...S.points.values()].filter((x) => x.buyer && x.status !== 'D').map((x) => x.buyer))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  partes.push(el('datalist', { id: 'listaNomes' }, ...nomes.map((x) => el('option', { value: x }))));
  const vendedores = [...new Set([...S.points.values()].map((x) => x.resp).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  partes.push(el('datalist', { id: 'listaVend' }, ...vendedores.map((x) => el('option', { value: x }))));
  partes.push(el('div', { class: 'meta', id: 'fMeta' }));
  const acoes = el('div', { class: 'acoes' },
    ro ? null : el('button', { class: 'btn btn-verde btn-bloco', id: 'fSalvar', onclick: salvarFicha }, 'Salvar'),
    el('button', { class: 'btn btn-whats btn-bloco', id: 'fWhats', onclick: abrirWhats }, 'Enviar mensagem no WhatsApp'),
    el('button', { class: 'btn btn-claro btn-bloco', onclick: () => !S.salvando && fecharFolha() }, ro ? 'Fechar' : 'Cancelar'));
  partes.push(acoes);
  abrirFolha(partes);
  $('fPag').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; f.pag = b.dataset.v; atualizarVisFicha(); });
  $('fTel').addEventListener('input', atualizarVisFicha);
  atualizarVisFicha(); atualizarMetaFicha();
  if (!ro && !um) setTimeout(() => $('fNome').focus(), 100);
}

function atualizarVisFicha() {
  const f = S.ficha; if (!f) return;
  const um = f.tipo === 'um';
  if (um) $('folha').querySelectorAll('.segmento button').forEach((b, i) => {
    const s = ['D', 'R', 'V'][i]; b.classList.toggle('ativo', f.alvo === s); b.setAttribute('aria-checked', String(f.alvo === s));
  });
  $('fDados').classList.toggle('oculto', f.alvo === 'D');
  $('fPagamento').classList.toggle('oculto', f.alvo !== 'V');
  $('fPag').querySelectorAll('button').forEach((b) => b.classList.toggle('ativo', b.dataset.v === f.pag));
  const sv = $('fSalvar');
  if (sv) {
    let txt = 'Salvar';
    if (um && f.original === 'R' && f.alvo === 'D') txt = 'Liberar reserva';
    else if (um && f.original === 'V' && f.alvo !== 'V') txt = 'Desfazer venda';
    else if (f.alvo === 'R' && (!um || f.original === 'D')) txt = 'Reservar';
    else if (f.alvo === 'V' && (!um || f.original !== 'V')) txt = 'Confirmar venda';
    sv.textContent = txt;
    sv.className = 'btn btn-bloco ' + (txt === 'Desfazer venda' ? 'btn-perigo' : f.alvo === 'R' ? 'btn-amarelo' : f.alvo === 'V' ? 'btn-escuro' : 'btn-verde');
  }
  const tel = $('fTel')?.value || '';
  $('fWhats').classList.toggle('oculto', f.alvo === 'D' || tel.replace(/\D/g, '').length < 10);
}

function atualizarMetaFicha() {
  const f = S.ficha; if (!f || !$('fMeta')) return;
  const meta = $('fMeta');
  if (f.tipo !== 'um') { meta.classList.add('oculto'); return; }
  const p = pontoDe(f.nums[0]);
  const linhas = [];
  if (p.status === 'R' && p.reservedAt) {
    const dias = Math.floor((Date.now() - p.reservedAt) / DIA);
    linhas.push(`Reservado em ${fmtDataHora(p.reservedAt)} (${dias === 0 ? 'hoje' : dias === 1 ? 'há 1 dia' : `há ${dias} dias`}).`);
  }
  if (p.status === 'V' && p.soldAt) linhas.push(`Venda registrada em ${fmtDataHora(p.soldAt)}.`);
  if (p.updatedAt) linhas.push(`Última alteração: ${nomeAdmin(p.updatedBy, p.updatedByName)}, ${fmtDataHora(p.updatedAt)}.`);
  meta.textContent = linhas.join(' ') || 'Nenhuma alteração registrada ainda.';
  meta.classList.toggle('velho', antigo(p));
}

// Outra pessoa alterou um ponto que está aberto aqui?
function verificarConflitoAoVivo() {
  const f = S.ficha; if (!f || S.salvando) return;
  const mudados = f.nums.filter((n) => (pontoDe(n).v || 0) !== f.vs.get(n));
  if (!mudados.length) { $('fConflito')?.replaceChildren(); return; }
  mostrarConflito(mudados);
}
function mostrarConflito(nums) {
  const box = $('fConflito'); if (!box) return;
  const desc = nums.map((n) => { const p = pontoDe(n); return `${P(n)} (agora ${ST_NOME[p.status || 'D'].toLowerCase()}${p.buyer && p.status !== 'D' ? ', ' + p.buyer : ''}, por ${nomeAdmin(p.updatedBy, p.updatedByName)} às ${fmtDataHora(p.updatedAt).split(' ')[1] || ''})`; }).join('; ');
  box.replaceChildren(el('div', { class: 'conflito' },
    el('div', { text: `Atenção: ${nums.length > 1 ? 'estes pontos foram alterados' : 'este ponto foi alterado'} por outra pessoa enquanto você editava: ${desc}. Nada do que você digitou foi salvo.` }),
    el('button', { class: 'btn btn-claro btn-bloco', text: 'Recarregar com os dados atuais', onclick: () => {
      const f = S.ficha; if (!f) return;
      if (f.tipo === 'um') abrirFicha(f.nums[0]);
      else if (f.tipo === 'designar') abrirDesignar(f.nums);
      else { const livres = f.nums.filter((n) => statusDe(n) !== 'V'); if (!livres.length) fecharFolha(); else abrirLote(livres, f.alvo); }
    } })));
  $('folha').scrollTop = 0;
}

async function confirmar(titulo, texto, botao = 'Confirmar', perigo = true) {
  return new Promise((res) => {
    const caixa = el('div', { class: 'fundo', style: 'z-index:150;display:flex;align-items:center;justify-content:center;padding:16px' },
      el('div', { class: 'cartao', style: 'max-width:440px;width:100%' },
        el('h3', { style: 'margin:0 0 8px;font-size:20px', text: titulo }),
        el('p', { style: 'margin:0 0 16px', text: texto }),
        el('div', { class: 'acoes' },
          el('button', { class: 'btn btn-bloco ' + (perigo ? 'btn-escuro' : 'btn-verde'), id: 'cfSim', text: botao }),
          el('button', { class: 'btn btn-claro btn-bloco', id: 'cfNao', text: 'Voltar' }))));
    document.body.append(caixa);
    caixa.querySelector('#cfSim').onclick = () => { caixa.remove(); res(true); };
    caixa.querySelector('#cfNao').onclick = () => { caixa.remove(); res(false); };
  });
}

async function salvarFicha() {
  const f = S.ficha; if (!f || S.salvando) return;
  const um = f.tipo === 'um';
  const alvo = f.alvo;
  const dados = {
    buyer: ($('fNome').value || '').trim().replace(/\s+/g, ' '),
    resp: um ? ($('fResp').value || '').trim().replace(/\s+/g, ' ') : undefined,
    phone: ($('fTel').value || '').trim(),
    seller: $('fVend').value || S.user.uid,
    payMethod: f.pag, payDate: $('fData').value || hojeISO(),
    obs: ($('fObs').value || '').trim(),
  };
  // Se outra pessoa já mexeu nestes pontos, nem tenta: mostra o aviso
  const jaMudados = f.nums.filter((n) => (pontoDe(n).v || 0) !== f.vs.get(n));
  if (jaMudados.length) { mostrarConflito(jaMudados); return; }
  if (alvo !== 'D' && !dados.buyer) { $('fNomeErro').textContent = 'Informe o nome do responsável ou comprador.'; $('fNome').focus(); return; }
  $('fNomeErro').textContent = '';
  const desfazVenda = f.nums.filter((n) => statusDe(n) === 'V' && alvo !== 'V');
  if (desfazVenda.length) {
    const ok = await confirmar('Tem certeza?', `Isso desfaz uma venda (${listaNums(desfazVenda)}). O valor sai do total arrecadado.`, 'Sim, desfazer a venda');
    if (!ok) return;
  }
  const transferidos = alvo !== 'D' ? f.nums.filter((n) => statusDe(n) === 'R' && pontoDe(n).buyer && !mesmaPessoa(pontoDe(n).buyer, dados.buyer)) : [];
  if (transferidos.length) {
    const donos = [...new Set(transferidos.map((n) => pontoDe(n).buyer))];
    const ok = await confirmar('Transferir reserva?', `${listaNums(transferidos)} ${transferidos.length > 1 ? 'estavam reservados' : 'estava reservado'} para ${donos.slice(0, 3).join(', ')}${donos.length > 3 ? ' e outros' : ''}. ${alvo === 'V' ? 'A venda será registrada' : 'A reserva passa'} para ${dados.buyer}.`, 'Sim, transferir', false);
    if (!ok) return;
  }
  if (um && alvo === 'D' && f.original === 'R') {
    const ok = await confirmar('Liberar reserva?', `O ponto ${P(f.nums[0])} volta a ficar disponível e os dados do comprador são apagados da ficha.`, 'Liberar', false);
    if (!ok) return;
  }
  // Nada mudou?
  if (um) {
    const p = pontoDe(f.nums[0]);
    const igual = alvo === (p.status || 'D') && dados.resp === (p.resp || '') && (alvo === 'D' || (
      dados.buyer === (p.buyer || '') && dados.phone === (p.phone || '') && dados.seller === (p.seller || '') && dados.obs === (p.obs || '') &&
      (alvo !== 'V' || (dados.payMethod === p.payMethod && dados.payDate === p.payDate))));
    if (igual) { fecharFolha(); return; }
  }
  S.salvando = true;
  const btn = $('fSalvar'); const txt = btn.textContent; btn.disabled = true; btn.textContent = 'Salvando…';
  try {
    await aplicar(f.nums, alvo, dados, f.vs, { lote: !um });
    toast(alvo === 'V' ? 'Venda registrada!' : alvo === 'R' ? 'Reserva registrada!' : 'Ponto liberado.');
    S.salvando = false;
    if (um) fecharFolha();
    else { sairSelecao(); fecharFolha(); }
  } catch (e) {
    S.salvando = false;
    btn.disabled = false; btn.textContent = txt;
    if (e.code === 'conflito') { mostrarConflito(e.extra); }
    else toast(msgErro(e), 'erro');
  }
}

async function aplicar(nums, alvo, dados, vs, opts = {}) {
  const uid = S.user.uid; const byName = S.admin.name || '';
  await runTransaction(db, async (tx) => {
    const sRef = doc(db, 'public', 'state');
    const sSnap = await tx.get(sRef);
    if (!sSnap.exists()) throw new Erro('estado', 'Rifa não iniciada.');
    const st = sSnap.data();
    if (st.salesClosed) throw new Erro('fechado', 'As vendas já foram encerradas. Nenhum ponto pode mudar.');
    const refs = nums.map((n) => doc(db, 'points', k(n)));
    const atuais = [];
    const snaps = await Promise.all(refs.map((r) => tx.get(r)));
    snaps.forEach((sn) => atuais.push(sn.exists() ? sn.data() : { status: 'D', v: 0 }));
    const conflitos = nums.filter((n, i) => (atuais[i].v || 0) !== vs.get(n));
    if (conflitos.length) throw new Erro('conflito', 'Alterado por outra pessoa', conflitos);
    for (const n of nums) if (n > st.total) throw new Erro('fora', `O número ${P(n)} não existe mais.`);
    const grid = st.grid.split('');
    const agora = Date.now();
    nums.forEach((n, i) => {
      const cur = atuais[i]; const de = cur.status || 'D';
      const mesmo = de !== 'D' && mesmaPessoa(cur.buyer, dados.buyer);
      // Em lote, campos opcionais em branco mantêm o que já estava anotado para a mesma pessoa
      const manter = (campo) => (opts.lote && !dados[campo] && mesmo ? (cur[campo] || '') : dados[campo]);
      const resp = dados.resp !== undefined ? dados.resp : (cur.resp || '');
      const grupo = mesmaPessoa(resp, cur.resp) ? (cur.grupo || '') : '';
      const novo = alvo === 'D'
        ? { status: 'D', resp, grupo, v: (cur.v || 0) + 1, updatedAt: agora, updatedBy: uid, updatedByName: byName }
        : {
          status: alvo, resp, grupo, buyer: dados.buyer, phone: manter('phone'), seller: dados.seller, sellerName: nomeAdmin(dados.seller, ''), obs: manter('obs'),
          payMethod: alvo === 'V' ? dados.payMethod : '', payDate: alvo === 'V' ? dados.payDate : '',
          reservedAt: alvo === 'R' ? (de === 'R' && mesmo && cur.reservedAt ? cur.reservedAt : agora) : (cur.reservedAt || null),
          soldAt: alvo === 'V' ? (de === 'V' && cur.soldAt ? cur.soldAt : agora) : null,
          v: (cur.v || 0) + 1, updatedAt: agora, updatedBy: uid, updatedByName: byName,
        };
      tx.set(refs[i], novo);
      grid[n - 1] = alvo;
      tx.set(doc(collection(db, 'log')), {
        at: agora, by: uid, byName, type: de === alvo ? 'edit' : 'status', num: n, from: de, to: alvo,
        buyer: alvo === 'D' ? (cur.buyer || '') : dados.buyer,
      });
    });
    tx.update(sRef, { grid: grid.join(''), updatedAt: agora });
  });
}

// ============ WHATSAPP ============
function telefoneWhats(t) {
  let d = (t || '').replace(/\D/g, '');
  d = d.replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d.length >= 12 ? d : null;
}
function mensagem(nome, nums, status) {
  const lista = listaNums(nums);
  const plural = nums.length > 1;
  const valor = brl(nums.length * RIFA.preco);
  const data = S.pub?.drawDate ? fmtData(S.pub.drawDate) : '';
  const eu = primeiroNome(S.admin?.name);
  const oi = `Olá, ${primeiroNome(nome)}! ${eu ? `Aqui é ${eu}, da` : 'Aqui é da'} Ação entre Amigos do Núcleo Cajueiro Pequenino.`;
  if (status === 'V') {
    return `${oi}\n\nConfirmamos o pagamento ${plural ? 'dos números' : 'do número'} ${lista} (${valor}). ${plural ? 'Eles já estão' : 'Ele já está'} concorrendo ao drone e ao kit de pedras ornamentais.${data ? `\n\nO sorteio será em ${data}.` : ''} Boa sorte!`;
  }
  return `${oi}\n\n${plural ? 'Os números' : 'O número'} ${lista} ${plural ? 'estão reservados' : 'está reservado'} para você. Valor total: ${valor}.\n\nPara confirmar, faça o PIX para a chave ${RIFA.pix} (CNPJ, ${RIFA.pixTitular}) e me envie o comprovante por aqui.${data ? `\n\nO sorteio será em ${data}.` : ''} Agradecemos!`;
}
function abrirWhats() {
  const f = S.ficha; if (!f) return;
  const nome = ($('fNome').value || '').trim();
  const tel = telefoneWhats($('fTel').value);
  if (!tel) { toast('Telefone inválido. Use DDD + número.', 'erro'); return; }
  let nums = f.nums, status = f.alvo;
  if (f.tipo === 'um') {
    // inclui os outros números do mesmo comprador com o mesmo status
    const alvoNome = normaliza(nome);
    nums = [];
    for (const [n, p] of S.points) if (p.status === status && normaliza(p.buyer) === alvoNome && statusDe(n) === status) nums.push(n);
    if (!nums.includes(f.nums[0])) nums.push(f.nums[0]);
    nums.sort((a, b) => a - b);
  }
  window.open(`https://wa.me/${tel}?text=${encodeURIComponent(mensagem(nome, nums, status))}`, '_blank', 'noopener');
}

// ============ COMPRADORES ============
$('buscaComp').addEventListener('input', renderCompradores);
function grupos() {
  const g = new Map();
  for (const [n, p] of S.points) {
    if (p.status === 'D' || statusDe(n) !== p.status || !p.buyer) continue;
    const chave = normaliza(p.buyer);
    if (!g.has(chave)) g.set(chave, { nome: p.buyer, tel: '', nums: [], vends: new Set() });
    const it = g.get(chave);
    if (!it.tel && p.phone) it.tel = p.phone;
    if (p.resp) it.vends.add(p.resp);
    it.nums.push(n);
  }
  return [...g.values()].map((x) => {
    const nums = x.nums.sort((a, b) => a - b);
    const nV = nums.filter((n) => statusDe(n) === 'V').length;
    return { ...x, nums, situacao: nV === nums.length ? 'Pago' : nV ? 'Parcial' : 'Pendente' };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
function vendedores() {
  const g = new Map();
  for (let n = 1; n <= S.pub.total; n++) {
    const p = pontoDe(n); if (!p.resp) continue;
    const chave = normaliza(p.resp);
    if (!g.has(chave)) g.set(chave, { nome: p.resp, grupo: '', nums: [] });
    const it = g.get(chave); if (!it.grupo && p.grupo) it.grupo = p.grupo; it.nums.push(n);
  }
  return [...g.values()].map((x) => {
    const V = x.nums.filter((n) => statusDe(n) === 'V'), R = x.nums.filter((n) => statusDe(n) === 'R'), D = x.nums.filter((n) => statusDe(n) === 'D');
    return { ...x, V, R, D, situacao: V.length === x.nums.length ? 'Tudo vendido' : V.length || R.length ? 'Em andamento' : 'Nada vendido' };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
let modoPessoas = 'vend', filtroComp = 'todos';
function chipsDe(opcoes, atual, aoEscolher) {
  return el('div', { class: 'chips', style: 'margin:8px 0 4px' }, ...opcoes.map(([v, t]) => el('button', { class: atual === v ? 'ativo' : '', text: t, onclick: () => aoEscolher(v) })));
}
function renderCompradores() {
  if (!S.pub) return;
  const b = normaliza($('buscaComp').value);
  const modo = chipsDe([['vend', 'Por vendedor'], ['comp', 'Por comprador']], modoPessoas, (v) => { modoPessoas = v; filtroComp = 'todos'; renderCompradores(); });
  modo.classList.add('modo-pessoas');
  const numChip = (n) => el('button', { class: statusDe(n) + (antigo(pontoDe(n)) ? ' antigo' : ''), text: P(n), 'aria-label': `${P(n)} ${ST_NOME[statusDe(n)]}`, onclick: () => abrirFicha(n) });

  if (modoPessoas === 'vend') {
    const todos = vendedores();
    const cont = { 'Nada vendido': 0, 'Em andamento': 0, 'Tudo vendido': 0 }; todos.forEach((x) => cont[x.situacao]++);
    const chips = chipsDe([['todos', `Todos (${todos.length})`], ['Nada vendido', `Nada vendido (${cont['Nada vendido']})`], ['Em andamento', `Em andamento (${cont['Em andamento']})`], ['Tudo vendido', `Tudo vendido (${cont['Tudo vendido']})`]],
      filtroComp, (v) => { filtroComp = v; renderCompradores(); });
    const lista = todos.filter((x) => (filtroComp === 'todos' || x.situacao === filtroComp) && (!b || normaliza(x.nome).includes(b)));
    if (!lista.length) { $('listaComp').replaceChildren(modo, chips, el('p', { class: 'ajuda', text: todos.length ? 'Ninguém nesse filtro.' : 'Nenhum vendedor definido ainda. Use "Faixa" na aba Pontos para definir quem vende cada série.' })); return; }
    $('listaComp').replaceChildren(modo, chips, ...lista.map((c) => {
      const corSit = c.situacao === 'Tudo vendido' ? 'V' : c.situacao === 'Em andamento' ? 'R' : '';
      const restam = [...c.R, ...c.D];
      return el('div', { class: 'comp' },
        el('h3', {}, c.nome, c.grupo ? el('span', { class: 'tag', text: c.grupo }) : null, el('span', { class: 'badge ' + corSit, style: 'margin-left:6px;font-size:11px', text: c.situacao })),
        el('div', { class: 'faixas', text: `A vender: ${listaNums(c.nums)} (${c.nums.length})` }),
        el('div', { class: 'nums' }, ...c.nums.map(numChip)),
        el('div', { class: 'valores', text: `${c.V.length} vendido${c.V.length !== 1 ? 's' : ''} (${brl(c.V.length * RIFA.preco)})` +
          (c.R.length ? ` · ${c.R.length} reservado${c.R.length > 1 ? 's' : ''}` : '') + (c.D.length ? ` · ${c.D.length} disponíve${c.D.length > 1 ? 'is' : 'l'}` : '') }),
        el('div', { class: 'acoes' },
          restam.length && !fechado() ? el('button', { class: 'btn btn-claro btn-peq', text: 'Selecionar na grade', onclick: () => verNaGrade(c.nome) }) : null,
          restam.length && !fechado() ? el('button', { class: 'btn btn-escuro btn-peq', text: restam.length === 1 ? 'Vender o restante' : `Vender os ${restam.length} restantes`, onclick: () => abrirLote(restam, 'V') }) : null));
    }));
    return;
  }

  const todos = grupos();
  const cont = { Pago: 0, Parcial: 0, Pendente: 0 }; todos.forEach((x) => cont[x.situacao]++);
  const chips = chipsDe([['todos', `Todos (${todos.length})`], ['Pendente', `Pendentes (${cont.Pendente})`], ['Parcial', `Parciais (${cont.Parcial})`], ['Pago', `Pagos (${cont.Pago})`]],
    filtroComp, (v) => { filtroComp = v; renderCompradores(); });
  const lista = todos.filter((x) => (filtroComp === 'todos' || x.situacao === filtroComp) &&
    (!b || normaliza(x.nome).includes(b) || (x.tel || '').replace(/\D/g, '').includes(b.replace(/\D/g, '') || '§')));
  if (!lista.length) { $('listaComp').replaceChildren(modo, chips, el('p', { class: 'ajuda', text: todos.length ? 'Ninguém nesse filtro.' : 'Nenhum comprador ainda.' })); return; }
  $('listaComp').replaceChildren(modo, chips, ...lista.map((c) => {
    const R = c.nums.filter((n) => statusDe(n) === 'R');
    const V = c.nums.filter((n) => statusDe(n) === 'V');
    const tel = telefoneWhats(c.tel);
    const corSit = c.situacao === 'Pago' ? 'V' : c.situacao === 'Parcial' ? 'R' : '';
    return el('div', { class: 'comp' },
      el('h3', {}, c.nome, el('span', { class: 'badge ' + corSit, style: 'margin-left:6px;font-size:11px', text: c.situacao })),
      el('div', { class: 'tel', text: c.tel || 'Sem telefone' }),
      el('div', { class: 'faixas', text: `Números: ${listaNums(c.nums)}` }),
      c.vends.size ? el('div', { class: 'finais', text: `Vendido por: ${[...c.vends].join(', ')}` }) : null,
      el('div', { class: 'nums' }, ...c.nums.map(numChip)),
      el('div', { class: 'valores', text: `${V.length} pago${V.length !== 1 ? 's' : ''} (${brl(V.length * RIFA.preco)})` + (R.length ? ` · ${R.length} reservado${R.length > 1 ? 's' : ''}, falta pagar ${brl(R.length * RIFA.preco)}` : '') }),
      el('div', { class: 'acoes' },
        R.length && !fechado() ? el('button', { class: 'btn btn-escuro btn-peq', text: `Confirmar pagamento (${R.length})`, onclick: () => abrirLote(R, 'V') }) : null,
        tel ? el('button', { class: 'btn btn-whats btn-peq', text: R.length ? 'Cobrar no WhatsApp' : 'WhatsApp', onclick: () => {
          const nums = R.length ? R : V; const st = R.length ? 'R' : 'V';
          window.open(`https://wa.me/${tel}?text=${encodeURIComponent(mensagem(c.nome, nums, st))}`, '_blank', 'noopener');
        } }) : null));
  }));
}
function verNaGrade(nome) {
  document.querySelector('#nav [data-aba="pontos"]').click();
  $('busca').value = nome; S.busca = nome;
  S.filtro = 'todos'; document.querySelectorAll('#filtros button').forEach((x) => x.classList.toggle('ativo', x.dataset.f === 'todos'));
  entrarSelecao();
  toast('Toque nos números vendidos e depois em "Vender".');
}

// ============ HISTÓRICO ============
function textoLog(l) {
  const n = l.num ? P(l.num) : '';
  if (l.type === 'status') return `${n}: ${ST_NOME[l.from]} → ${ST_NOME[l.to]}${l.buyer ? ` (${l.buyer})` : ''}`;
  if (l.type === 'edit') return `${n}: dados editados (${ST_NOME[l.to]}${l.buyer ? ', ' + l.buyer : ''})`;
  return l.detail || l.type;
}
function renderLog() {
  if (!S.pub) return;
  if (!S.log.length) { $('listaLog').replaceChildren(el('p', { class: 'ajuda', text: 'Nenhuma alteração ainda.' })); $('maisLog').classList.add('oculto'); return; }
  $('listaLog').replaceChildren(...S.log.map((l) => el('div', { class: 'log ' + (l.type === 'status' || l.type === 'edit' ? 'st-' + l.to : 'especial') },
    el('div', { class: 'q', text: `${fmtDataHora(l.at)} · ${l.byName || nomeAdmin(l.by)}` }),
    el('div', { text: textoLog(l) }))));
  $('maisLog').classList.toggle('oculto', S.log.length < S.logLimite);
}

// ============ SORTEIO ============
function concorrentes(grid) { const a = []; for (let i = 0; i < grid.length; i++) if (grid[i] === 'V') a.push(i + 1); return a; }

function renderSorteio() {
  if (!S.pub) return;
  const box = $('sorteioConteudo');
  const c = contar(S.pub.grid);
  const cands = concorrentes(S.pub.grid);
  const res = S.pub.results || {};
  const partes = [];
  if (!fechado()) {
    partes.push(el('div', { class: 'cartao passo-sorteio' },
      el('h3', { style: 'margin-top:0', text: '1. Encerrar vendas' }),
      el('p', { text: `Hoje há ${c.V} número${c.V !== 1 ? 's' : ''} vendido${c.V !== 1 ? 's' : ''} (concorrem) e ${c.R} reservado${c.R !== 1 ? 's' : ''} (não concorrem).` }),
      c.R ? el('p', { class: 'ajuda', style: 'color:var(--perigo);font-weight:700', text: `Antes de encerrar, confirme o pagamento ou libere os ${c.R} reservados. Reservados ficam fora do sorteio.` }) : null,
      el('p', { class: 'ajuda', text: 'Depois de encerrar, nenhum ponto pode ser alterado e a lista de concorrentes fica fechada. Não dá para desfazer.' }),
      el('button', { class: 'btn btn-escuro btn-bloco', disabled: c.V < 2, text: 'Encerrar vendas', onclick: encerrarVendas }),
      c.V < 2 ? el('p', { class: 'ajuda', text: 'É preciso ter pelo menos 2 números vendidos.' }) : null));
  } else {
    partes.push(el('div', { class: 'cartao passo-sorteio' },
      el('h3', { style: 'margin-top:0', text: `Vendas encerradas em ${fmtDataHora(S.pub.closedAt)}` }),
      el('p', { text: `${cands.length} números concorrentes:` }),
      el('div', { class: 'candidatos' }, ...cands.map((n) => el('span', { class: res.first && res.first.number === n ? 'fora' : '', text: P(n) })))));
    const bloco = (chave, rotulo, premio) => {
      const r = res[chave]; const d = S.draws[chave];
      if (r) return el('div', { class: 'resultado' }, el('div', { style: 'font-weight:800', text: `${rotulo}: ${premio}` }), el('b', { text: P(r.number) }),
        nomeGanhador(r.number) ? el('div', { style: 'font-weight:800;font-size:18px', text: nomeGanhador(r.number) }) : null,
        el('div', { style: 'font-size:13px', text: `Sorteado em ${fmtDataHora(r.at)}${d ? ' por ' + (d.byName || nomeAdmin(d.by)) : ''}, entre ${d?.count ?? '?'} números.` }),
        el('button', { class: 'btn btn-claro btn-peq', style: 'margin-top:8px', text: 'Mostrar em tela cheia', onclick: () => animar({ nums: [r.number], vencedor: r.number, rotulo, premio, teste: false, rapido: true, chave }) }));
      return null;
    };
    partes.push(bloco('first', '1º prêmio', RIFA.premio1) || el('button', { class: 'btn btn-verde btn-bloco btn-sortear', text: 'Sortear 1º prêmio (drone)', onclick: () => sortear('first') }));
    if (res.first) partes.push(bloco('second', '2º prêmio', RIFA.premio2) || el('button', { class: 'btn btn-verde btn-bloco btn-sortear', text: 'Sortear 2º prêmio (kit de pedras)', onclick: () => sortear('second') }));
    if (res.first && res.second) partes.push(el('p', { class: 'ajuda', text: 'Os dois prêmios foram sorteados. Os ganhadores já aparecem na página pública.' }));
    if (!res.first || !res.second) partes.push(el('p', { class: 'ajuda', text: 'Cada prêmio só pode ser sorteado uma vez. O resultado fica gravado na hora e aparece na página pública.' }));
  }
  box.replaceChildren(...partes);
  renderTeste();
}

async function encerrarVendas() {
  const c = contar(S.pub.grid);
  const ok = await confirmar('Encerrar as vendas?', `${c.V} números vendidos vão concorrer.${c.R ? ` ${c.R} reservados ficarão de fora.` : ''} Depois disso nenhum ponto poderá ser alterado. Não dá para desfazer.`, 'Sim, encerrar vendas');
  if (!ok) return;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'public', 'state');
      const s = (await tx.get(ref)).data();
      if (s.salesClosed) return;
      const agora = Date.now();
      tx.update(ref, { salesClosed: true, closedAt: agora, updatedAt: agora });
      tx.set(doc(collection(db, 'log')), { at: agora, by: S.user.uid, byName: S.admin.name, type: 'close', detail: `Vendas encerradas com ${concorrentes(s.grid).length} números concorrentes` });
    });
    toast('Vendas encerradas.');
  } catch (e) { toast(msgErro(e), 'erro'); }
}

async function sortear(chave) {
  const rotulo = chave === 'first' ? '1º prêmio' : '2º prêmio';
  const premio = chave === 'first' ? RIFA.premio1 : RIFA.premio2;
  const ok = await confirmar(`Sortear o ${rotulo}?`, `${premio}. O resultado é definitivo, fica gravado na hora e aparece na página pública.`, 'Sortear agora', false);
  if (!ok) return;
  let vencedor = null, cands = null;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'public', 'state');
      const s = (await tx.get(ref)).data();
      const res = s.results || { first: null, second: null };
      if (!s.salesClosed) throw new Erro('aberto', 'Encerre as vendas antes de sortear.');
      if (res[chave]) throw new Erro('ja', 'Este prêmio já foi sorteado.');
      if (chave === 'second' && !res.first) throw new Erro('ordem', 'Sorteie primeiro o 1º prêmio.');
      const lista = concorrentes(s.grid).filter((n) => !(chave === 'second' && n === res.first.number));
      if (!lista.length) throw new Erro('vazio', 'Não há números concorrentes.');
      // sorteia uma única vez; se a transação repetir, reaproveita o mesmo resultado
      if (!cands || cands.join() !== lista.join()) { cands = lista; vencedor = lista[randomInt(lista.length)]; }
      const agora = Date.now();
      tx.update(ref, { results: { ...res, [chave]: { number: vencedor, at: agora } }, updatedAt: agora });
      tx.set(doc(db, 'draws', chave), { number: vencedor, at: agora, by: S.user.uid, byName: S.admin.name, count: cands.length, candidates: cands });
      tx.set(doc(collection(db, 'log')), { at: agora, by: S.user.uid, byName: S.admin.name, type: 'draw', detail: `Sorteio do ${rotulo}: número ${P(vencedor)} (entre ${cands.length})` });
    });
  } catch (e) { toast(msgErro(e), 'erro'); return; }
  animar({ nums: cands, vencedor, rotulo, premio, teste: false, chave });
}

// Modo teste: não grava nada
const T = { first: null, second: null };
function renderTeste() {
  const box = $('testeConteudo'); if (!S.pub) return;
  let cands = concorrentes(S.pub.grid);
  let ficticio = false;
  if (cands.length < 2) { ficticio = true; cands = Array.from({ length: S.pub.total }, (_, i) => i + 1); }
  const partes = [el('p', { class: 'ajuda', text: ficticio ? `Ainda há menos de 2 vendidos, então o teste usa todos os ${cands.length} números.` : `O teste usa os ${cands.length} números vendidos agora.` })];
  const btn = (chave, txt) => el('button', { class: 'btn btn-amarelo btn-bloco', style: 'margin-top:8px', text: txt, onclick: () => {
    const lista = cands.filter((n) => !(chave === 'second' && T.first === n));
    const v = lista[randomInt(lista.length)]; T[chave] = v;
    animar({ nums: lista, vencedor: v, rotulo: chave === 'first' ? '1º prêmio' : '2º prêmio', premio: chave === 'first' ? RIFA.premio1 : RIFA.premio2, teste: true, chave });
    renderTeste();
  } });
  partes.push(btn('first', 'Testar sorteio do 1º prêmio'));
  if (T.first) partes.push(btn('second', 'Testar sorteio do 2º prêmio'));
  if (T.first || T.second) {
    partes.push(el('p', { style: 'font-weight:700', text: `Teste: 1º ${T.first ? P(T.first) : '-'} · 2º ${T.second ? P(T.second) : '-'} (não gravado)` }));
    partes.push(el('button', { class: 'btn btn-claro btn-peq', text: 'Limpar teste', onclick: () => { T.first = T.second = null; renderTeste(); } }));
  }
  box.replaceChildren(...partes);
}

function nomeGanhador(n) {
  const p = pontoDe(n);
  if (!p.buyer || p.status === 'D') return '';
  return p.resp && !mesmaPessoa(p.resp, p.buyer) ? `${p.buyer} (vendido por ${p.resp})` : p.buyer;
}
function animar({ nums, vencedor, rotulo, premio, teste, rapido, chave }) {
  animarSorteio({
    tela: $('sorteioTela'), nums, vencedor, largura: Math.max(3, String(S.pub?.total || 350).length), rotulo, premio, teste, rapido,
    imgPremio: chave === 'second' ? '../img/kit-pedras.webp' : '../img/drone.webp',
    nomeGanhador: nomeGanhador(vencedor),
  });
}

// ============ AJUSTES ============
function renderAjustes() {
  if (!S.pub) return;
  const grid = S.pub.grid;
  let maiorOcupado = 0;
  for (let i = grid.length - 1; i >= 0; i--) if (grid[i] !== 'D') { maiorOcupado = i + 1; break; }
  $('ajudaTotal').textContent = `Hoje: ${S.pub.total} pontos. ${maiorOcupado ? `O mínimo possível é ${maiorOcupado}, porque o ponto ${P(maiorOcupado)} está ${ST_NOME[grid[maiorOcupado - 1]].toLowerCase()}.` : 'Nenhum ponto ocupado ainda.'} Aumentar não apaga nada.`;
  if (document.activeElement !== $('inTotal')) $('inTotal').value = S.pub.total;
  if (document.activeElement !== $('inData')) $('inData').value = S.pub.drawDate || '';
  if (document.activeElement !== $('inPrazo')) $('inPrazo').value = S.pub.staleDays || RIFA.prazoReservaInicial;
  ['inTotal', 'salvarTotal'].forEach((id) => { $(id).disabled = fechado(); });

  const souDono = S.ownerUid === S.user?.uid;
  const adms = [...S.admins.entries()].sort((a, b) => (a[1].role === 'owner' ? -1 : 0) - (b[1].role === 'owner' ? -1 : 0));
  $('listaAdmins').replaceChildren(...adms.map(([uid, a]) => el('div', { class: 'adm' },
    el('div', {}, el('b', { text: (a.name || 'Sem nome') + (uid === S.user.uid ? ' (você)' : '') }),
      el('small', { text: `usuário: ${a.usuario || '?'}` + (a.role === 'owner' ? ' · responsável' : '') })),
    souDono && uid !== S.user.uid ? el('button', { class: 'btn btn-perigo btn-peq', text: 'Remover', onclick: () => removerAdmin(uid, a) }) : null)));
  const urlPub = new URL('../', location.href).href;
  $('linkPub').textContent = urlPub;
}

async function logConfig(detail, type = 'config') {
  await setDoc(doc(collection(db, 'log')), { at: Date.now(), by: S.user.uid, byName: S.admin.name, type, detail });
}

$('salvarTotal').addEventListener('click', async () => {
  const novo = Math.floor(Number($('inTotal').value));
  if (!novo || novo < 1 || novo > 5000) { toast('Informe um número entre 1 e 5000.', 'erro'); return; }
  try {
    let antes;
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'public', 'state');
      const s = (await tx.get(ref)).data();
      antes = s.total;
      if (s.salesClosed) throw new Erro('fechado', 'Vendas encerradas.');
      if (novo === s.total) return;
      let grid = s.grid;
      if (novo < s.total) {
        const corte = grid.slice(novo);
        const idx = corte.search(/[RV]/);
        if (idx >= 0) throw new Erro('ocupado', `Não dá para reduzir para ${novo}: o ponto ${pad(novo + idx + 1, s.total)} está ${ST_NOME[corte[idx]].toLowerCase()}.`);
        grid = grid.slice(0, novo);
      } else grid = grid + 'D'.repeat(novo - s.total);
      tx.update(ref, { total: novo, grid, updatedAt: Date.now() });
      tx.set(doc(collection(db, 'log')), { at: Date.now(), by: S.user.uid, byName: S.admin.name, type: 'config', detail: `Quantidade de pontos: ${s.total} → ${novo}` });
    });
    if (antes !== novo) toast(`Agora são ${novo} pontos.`);
  } catch (e) { toast(msgErro(e), 'erro'); $('inTotal').value = S.pub.total; }
});
$('salvarData').addEventListener('click', async () => {
  const d = $('inData').value; if (!d) { toast('Escolha uma data.', 'erro'); return; }
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'public', 'state'); await tx.get(ref);
      tx.update(ref, { drawDate: d, updatedAt: Date.now() });
      tx.set(doc(collection(db, 'log')), { at: Date.now(), by: S.user.uid, byName: S.admin.name, type: 'config', detail: `Data do sorteio: ${fmtData(d)}` });
    });
    toast('Data do sorteio salva.');
  } catch (e) { toast(msgErro(e), 'erro'); }
});
$('salvarPrazo').addEventListener('click', async () => {
  const v = Math.floor(Number($('inPrazo').value));
  if (!v || v < 1 || v > 60) { toast('Informe de 1 a 60 dias.', 'erro'); return; }
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'public', 'state'); await tx.get(ref);
      tx.update(ref, { staleDays: v, updatedAt: Date.now() });
      tx.set(doc(collection(db, 'log')), { at: Date.now(), by: S.user.uid, byName: S.admin.name, type: 'config', detail: `Prazo de reserva antiga: ${v} dias` });
    });
    toast('Prazo salvo.');
  } catch (e) { toast(msgErro(e), 'erro'); }
});

// Cria o login de uma organizadora sem deslogar quem está criando (instância separada, só em memória).
let authCriador = null;
function getAuthCriador() {
  if (!authCriador) authCriador = initializeAuth(initializeApp(firebaseConfig, 'criador-de-logins'), { persistence: inMemoryPersistence });
  return authCriador;
}
$('formNovoLogin').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = $('nlNome').value.trim().replace(/\s+/g, ' '), u = $('nlUsuario').value, senha = $('nlSenha').value;
  const erro = (m) => { $('nlErro').textContent = m; };
  if (!nome) return erro('Informe o nome.');
  if (!usuarioValido(u)) return erro('Usuário: de 2 a 30 letras ou números, sem espaços nem acentos.');
  if (senha.length < 6) return erro('A senha precisa ter pelo menos 6 caracteres.');
  erro('');
  const b = $('btnNovoLogin'); b.disabled = true; b.textContent = 'Criando…';
  const ac = getAuthCriador();
  try {
    const cred = await createUserWithEmailAndPassword(ac, emailDe(u), senha);
    const uid = cred.user.uid;
    await signOut(ac);
    const lote = writeBatch(db);
    lote.set(doc(db, 'admins', uid), { name: nome, usuario: limpaUsuario(u), role: 'admin', at: Date.now(), createdBy: S.user.uid });
    lote.set(doc(collection(db, 'log')), { at: Date.now(), by: S.user.uid, byName: S.admin.name, type: 'admin', detail: `Login criado: ${nome} (usuário ${limpaUsuario(u)})` });
    await lote.commit();
    $('formNovoLogin').reset();
    toast(`Login criado! Usuário: ${limpaUsuario(u)}`);
  } catch (err) {
    erro(msgErro(err));
    try { await signOut(ac); } catch {}
  } finally { b.disabled = false; b.textContent = 'Criar login'; }
});

$('formSenha').addEventListener('submit', async (e) => {
  e.preventDefault();
  const atual = $('msAtual').value, n1 = $('msNova').value, n2 = $('msNova2').value;
  const erro = (m) => { $('msErro').textContent = m; };
  if (n1.length < 6) return erro('A nova senha precisa ter pelo menos 6 caracteres.');
  if (n1 !== n2) return erro('As duas senhas novas não são iguais.');
  erro('');
  const b = $('btnSenha'); b.disabled = true; b.textContent = 'Salvando…';
  try {
    const u = auth.currentUser;
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, atual));
    await updatePassword(u, n1);
    $('formSenha').reset();
    toast('Senha trocada!');
  } catch (err) {
    erro(err?.code === 'auth/invalid-credential' || err?.code === 'auth/wrong-password' ? 'A senha atual está errada.' : msgErro(err));
  } finally { b.disabled = false; b.textContent = 'Salvar nova senha'; }
});

async function removerAdmin(uid, a) {
  const ok = await confirmar('Remover acesso?', `${a.name || a.usuario} não poderá mais usar o painel. Os registros feitos por ela continuam no histórico.`, 'Remover acesso');
  if (!ok) return;
  try { await deleteDoc(doc(db, 'admins', uid)); await logConfig(`Acesso removido: ${a.name || a.usuario}`, 'admin'); } catch (e) { toast(msgErro(e), 'erro'); }
}

$('copiarLinkPub').addEventListener('click', async () => { const ok = await copiar($('linkPub').textContent); toast(ok ? 'Link copiado!' : 'Copie manualmente.', ok ? '' : 'erro'); });

// ============ BACKUP CSV ============
function csv(linhas) {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '﻿' + linhas.map((l) => l.map(esc).join(';')).join('\r\n');
}
function baixar(nome, conteudo) {
  const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8' });
  const a = el('a', { href: URL.createObjectURL(blob), download: nome });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const carimbo = () => { const d = new Date(); return `${hojeISO()}_${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`; };
$('csvPontos').addEventListener('click', () => {
  const L = [['Número', 'Status', 'A ser vendido por', 'Grupo', 'Comprador', 'Telefone', 'Registrado por', 'Forma de pagamento', 'Data do pagamento', 'Reservado em', 'Venda registrada em', 'Observações', 'Última alteração', 'Alterado por']];
  for (let n = 1; n <= S.pub.total; n++) {
    const s = statusDe(n); const p = pontoDe(n); const ocupado = s !== 'D';
    L.push([P(n), ST_NOME[s], p.resp || '', p.grupo || '', ocupado ? p.buyer : '', ocupado ? p.phone : '', ocupado && p.seller ? nomeAdmin(p.seller, p.sellerName) : '',
      s === 'V' ? (p.payMethod === 'dinheiro' ? 'Dinheiro' : 'PIX') : '', s === 'V' ? fmtData(p.payDate) : '',
      s === 'R' ? fmtDataHora(p.reservedAt) : '', s === 'V' ? fmtDataHora(p.soldAt) : '', ocupado ? p.obs : '',
      fmtDataHora(p.updatedAt), p.updatedBy ? nomeAdmin(p.updatedBy, p.updatedByName) : '']);
  }
  const c = contar(S.pub.grid);
  L.push([]); L.push(['Resumo', `Total ${c.total}`, `Disponíveis ${c.D}`, `Reservados ${c.R}`, `Vendidos ${c.V}`, `Arrecadado ${brl(c.V * RIFA.preco)}`, `Pendente ${brl(c.R * RIFA.preco)}`]);
  baixar(`rifa-pontos_${carimbo()}.csv`, csv(L));
});
$('csvLog').addEventListener('click', async () => {
  try {
    const qs = await getDocs(query(collection(db, 'log'), orderBy('at', 'desc')));
    const L = [['Data e hora', 'Quem', 'Número', 'Status anterior', 'Status novo', 'Comprador', 'Descrição']];
    qs.forEach((d) => { const l = d.data(); L.push([fmtDataHora(l.at), l.byName || nomeAdmin(l.by), l.num ? P(l.num) : '', l.from ? ST_NOME[l.from] : '', l.to ? ST_NOME[l.to] : '', l.buyer || '', textoLog(l)]); });
    baixar(`rifa-historico_${carimbo()}.csv`, csv(L));
  } catch (e) { toast(msgErro(e), 'erro'); }
});

// atualiza destaques de reserva antiga de hora em hora
setInterval(() => { if (S.pub) { renderResumo(); renderGrade(); } }, 3600000);

// ============ IMPORTAÇÃO DA DISTRIBUIÇÃO (planilha) ============
// Usada pelo responsável. Os nomes chegam como parâmetro e vão direto para o banco protegido.
// Define "a ser vendido por" sem mudar o status (os pontos continuam disponíveis).
window.rifaImportarDistribuicao = async (lista) => {
  if (!S.admin || S.admin.role !== 'owner') throw new Error('Só o responsável pode importar.');
  if (fechado()) throw new Error('Vendas encerradas.');
  const maxN = Math.max(...lista.map((x) => x.ate));
  if (maxN > S.pub.total) throw new Error(`A rifa tem ${S.pub.total} pontos, a planilha vai até ${maxN}.`);
  const uid = S.user.uid, byName = S.admin.name || '';
  const lotes = []; let atual = [], qtd = 0;
  for (const x of lista) { const q = x.ate - x.de + 1; if (qtd + q > 100 && atual.length) { lotes.push(atual); atual = []; qtd = 0; } atual.push(x); qtd += q; }
  if (atual.length) lotes.push(atual);
  let feitos = 0;
  for (const lote of lotes) {
    await runTransaction(db, async (tx) => {
      const st = (await tx.get(doc(db, 'public', 'state'))).data();
      if (st.salesClosed) throw new Error('Vendas encerradas.');
      const nums = []; lote.forEach((x) => { for (let n = x.de; n <= x.ate; n++) nums.push([n, x]); });
      const snaps = await Promise.all(nums.map(([n]) => tx.get(doc(db, 'points', k(n)))));
      const agora = Date.now();
      nums.forEach(([n, x], i) => {
        const cur = snaps[i].exists() ? snaps[i].data() : { status: 'D', v: 0 };
        tx.set(doc(db, 'points', k(n)), { ...cur, status: cur.status || 'D', resp: x.nome, grupo: x.grau || '',
          v: (cur.v || 0) + 1, updatedAt: agora, updatedBy: uid, updatedByName: byName });
      });
      tx.set(doc(collection(db, 'log')), { at: agora, by: uid, byName, type: 'resp',
        detail: `Vendedores da planilha definidos para ${listaNums(nums.map(([n]) => n))} (${lote.length} pessoas)` });
    });
    feitos += lote.length;
  }
  return `${feitos} pessoas definidas como vendedoras`;
};

// Converte reservas feitas pela importação antiga (status "reservado" em pacote) em
// pontos disponíveis com "a ser vendido por".
window.rifaConverterDistribuicao = async () => {
  if (!S.admin || S.admin.role !== 'owner') throw new Error('Só o responsável pode converter.');
  if (fechado()) throw new Error('Vendas encerradas.');
  const alvos = [...S.points.entries()].filter(([n, p]) => p.status === 'R' && p.pacote && statusDe(n) === 'R').map(([n]) => n).sort((a, b) => a - b);
  if (!alvos.length) return 'Nada para converter';
  const uid = S.user.uid, byName = S.admin.name || '';
  for (let i = 0; i < alvos.length; i += 100) {
    const parte = alvos.slice(i, i + 100);
    await runTransaction(db, async (tx) => {
      const sRef = doc(db, 'public', 'state');
      const st = (await tx.get(sRef)).data();
      if (st.salesClosed) throw new Error('Vendas encerradas.');
      const snaps = await Promise.all(parte.map((n) => tx.get(doc(db, 'points', k(n)))));
      const grid = st.grid.split(''); const agora = Date.now(); const feitos = [];
      parte.forEach((n, j) => {
        const cur = snaps[j].data();
        if (!cur || cur.status !== 'R' || !cur.pacote) return;
        tx.set(doc(db, 'points', k(n)), { status: 'D', resp: cur.buyer || '', grupo: cur.grupo || '',
          v: (cur.v || 0) + 1, updatedAt: agora, updatedBy: uid, updatedByName: byName });
        grid[n - 1] = 'D'; feitos.push(n);
      });
      tx.update(sRef, { grid: grid.join(''), updatedAt: agora });
      tx.set(doc(collection(db, 'log')), { at: agora, by: uid, byName, type: 'resp',
        detail: `${listaNums(feitos)} voltaram a disponível, mantendo quem vai vender cada um` });
    });
  }
  return `${alvos.length} pontos convertidos`;
};
