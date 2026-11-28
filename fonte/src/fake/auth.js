// Login simulado (somente testes). Cada aba guarda seu usuário no sessionStorage,
// então duas abas podem ser duas pessoas diferentes. ?as=ana define a pessoa.
const K = 'fakeuser';
const listeners = new Set();
function current() { try { return JSON.parse(sessionStorage.getItem(K) || 'null'); } catch { return null; } }
const auth = { get currentUser() { return current(); } };
export function getAuth() { return auth; }
export class GoogleAuthProvider { setCustomParameters() {} }
export function onAuthStateChanged(_a, cb) { listeners.add(cb); setTimeout(() => cb(current()), 50); return () => listeners.delete(cb); }
export async function signInWithPopup() {
  const who = new URLSearchParams(location.search).get('as') || prompt('uid de teste') || 'teste';
  const names = { joao: 'João Pedro (teste)', ana: 'Ana Teste', bia: 'Bia Teste', intrusa: 'Pessoa Sem Acesso' };
  const u = { uid: 'uid_' + who, displayName: names[who] || who, email: who + '@teste.local' };
  sessionStorage.setItem(K, JSON.stringify(u));
  listeners.forEach((cb) => cb(u));
  return { user: u };
}
export async function signInWithRedirect() { return signInWithPopup(); }
export async function getRedirectResult() { return null; }
export async function signOut() { sessionStorage.removeItem(K); listeners.forEach((cb) => cb(null)); }
