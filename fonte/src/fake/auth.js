// Login simulado (somente testes locais): usuários e senhas guardados no localStorage,
// sessão de cada aba no sessionStorage (duas abas podem ser duas pessoas diferentes).
const USERS = 'fakeusers_v1';
const users = () => { try { return JSON.parse(localStorage.getItem(USERS) || '{}'); } catch { return {}; } };
const saveUsers = (u) => localStorage.setItem(USERS, JSON.stringify(u));
const erro = (code) => Object.assign(new Error(code), { code });

function criarAuth(chave, memoria) {
  const listeners = new Set();
  let mem = null;
  const ler = () => (memoria ? mem : JSON.parse(sessionStorage.getItem(chave) || 'null'));
  const gravar = (u) => { if (memoria) mem = u; else if (u) sessionStorage.setItem(chave, JSON.stringify(u)); else sessionStorage.removeItem(chave); listeners.forEach((cb) => cb(u)); };
  return { get currentUser() { return ler(); }, _gravar: gravar, _listeners: listeners };
}
const principal = criarAuth('fakeuser', false);
export function getAuth() { return principal; }
export function initializeAuth() { return criarAuth('mem', true); }
export const inMemoryPersistence = { type: 'NONE' };
export function onAuthStateChanged(a, cb) { a._listeners.add(cb); setTimeout(() => cb(a.currentUser), 50); return () => a._listeners.delete(cb); }
const espera = () => new Promise((r) => setTimeout(r, 150));

export async function createUserWithEmailAndPassword(a, email, senha) {
  await espera();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw erro('auth/invalid-email');
  if (senha.length < 6) throw erro('auth/weak-password');
  const u = users();
  if (u[email]) throw erro('auth/email-already-in-use');
  const uid = 'uid_' + email.split('@')[0];
  u[email] = { uid, senha }; saveUsers(u);
  const user = { uid, email, displayName: null };
  a._gravar(user);
  return { user };
}
export async function signInWithEmailAndPassword(a, email, senha) {
  await espera();
  const r = users()[email];
  if (!r || r.senha !== senha) throw erro('auth/invalid-credential');
  const user = { uid: r.uid, email, displayName: null };
  a._gravar(user);
  return { user };
}
export async function signOut(a) { a._gravar(null); }
export const EmailAuthProvider = { credential: (email, senha) => ({ email, senha }) };
export async function reauthenticateWithCredential(user, cred) {
  await espera();
  const r = users()[cred.email];
  if (!r || r.senha !== cred.senha) throw erro('auth/invalid-credential');
}
export async function updatePassword(user, nova) {
  await espera();
  if (nova.length < 6) throw erro('auth/weak-password');
  const u = users(); u[user.email].senha = nova; saveUsers(u);
}
