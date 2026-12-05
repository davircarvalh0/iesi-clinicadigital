import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { configurarSessao } from '../api/cliente';
import { acesso, cadastro } from '../api/servicos';
import type { Usuario, UsuarioSessao } from '../api/tipos';

interface Sessao {
  usuario: UsuarioSessao | null;
  /** Motivo do último encerramento automático, mostrado na tela de entrada. */
  aviso: string | null;
  entrar: (email: string, senha: string) => Promise<void>;
  sair: (aviso?: string) => void;
  /** Reflete na sessão local um dado da própria conta já salvo no Cadastro (ex.: nome, após editar "Minha conta"). */
  atualizarUsuario: (dados: Partial<Pick<Usuario, 'nome'>>) => void;
}

const Contexto = createContext<Sessao | null>(null);
const CHAVE = 'clinica.sessao';
/** Releitura periódica das permissões: um ajuste individual vale na sessão aberta, sem novo login. */
export const RELER_PERMISSOES_MS = 60_000;
/** Intervalo mínimo entre duas releituras disparadas por foco ou por recusa (403). */
const RELER_NO_MINIMO_MS = 5_000;

const mesmas = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** O token expira em 30 min; o prazo vem dentro dele (parte antes do ponto, em base64url). */
function expiraEm(token: string): number {
  try {
    const dados = JSON.parse(atob(token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof dados.exp === 'number' ? dados.exp : 0;
  } catch {
    return 0;
  }
}

function sessaoGuardada(): { usuario: UsuarioSessao; token: string } | null {
  try {
    const salvo = JSON.parse(sessionStorage.getItem(CHAVE) ?? 'null');
    // Sessão guardada antes da matriz de acesso não tem `permissoes`: pede login de novo.
    if (salvo?.token && salvo?.usuario && 'permissoes' in salvo.usuario && expiraEm(salvo.token) > Date.now()) return salvo;
  } catch { /* armazenamento indisponível: começa sem sessão */ }
  return null;
}

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const cliente = useQueryClient();
  const [estado, setEstado] = useState(() => {
    const salvo = sessaoGuardada();
    configurarSessao(salvo?.token ?? null);
    return { usuario: salvo?.usuario ?? null, token: salvo?.token ?? null, aviso: null as string | null };
  });

  const sair = useCallback((aviso?: string) => {
    // Encerra a sessão no Cadastro antes de descartar o token local (senão a chamada não leva
    // o Authorization). Melhor esforço: sem rede ou com o token já expirado, o logout local
    // acontece de qualquer forma — a pessoa não pode ficar presa por causa disso.
    if (estado.token) void acesso.sair().catch(() => {});
    configurarSessao(null);
    try { sessionStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ }
    cliente.clear();
    setEstado({ usuario: null, token: null, aviso: aviso ?? null });
  }, [cliente, estado.token]);

  // As permissões individuais podem mudar com a sessão aberta (o servidor já as aplica a cada pedido).
  // A tela se atualiza ao voltar o foco, a cada minuto e logo depois de uma recusa (403).
  const ultimaLeitura = useRef(0);
  const releitura = useRef<AbortController | null>(null);
  const relerPermissoes = useCallback((forcar = false) => {
    if (!estado.token || estado.usuario?.perfil === 'paciente') return;
    const agora = Date.now();
    if (!forcar && agora - ultimaLeitura.current < RELER_NO_MINIMO_MS) return;
    ultimaLeitura.current = agora;
    releitura.current?.abort();
    const controle = new AbortController();
    releitura.current = controle;
    const token = estado.token;
    cadastro.minhasPermissoes(controle.signal).then(({ permissoes }) => {
      setEstado((atual) => {
        if (atual.token !== token || !atual.usuario || mesmas(atual.usuario.permissoes, permissoes)) return atual;
        const usuario = { ...atual.usuario, permissoes };
        try { sessionStorage.setItem(CHAVE, JSON.stringify({ usuario, token })); } catch { /* sem armazenamento */ }
        return { ...atual, usuario };
      });
    }).catch(() => { /* sem rede: mantém as atuais; o servidor continua decidindo */ });
  }, [estado.token, estado.usuario?.perfil]);

  useEffect(() => {
    if (!estado.token) return;
    const aoVoltar = () => { if (document.visibilityState === 'visible') relerPermissoes(); };
    const timer = setInterval(() => relerPermissoes(true), RELER_PERMISSOES_MS);
    window.addEventListener('focus', aoVoltar);
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', aoVoltar);
      document.removeEventListener('visibilitychange', aoVoltar);
      releitura.current?.abort();
    };
  }, [estado.token, relerPermissoes]);

  useEffect(() => {
    configurarSessao(estado.token, () => sair('Sua sessão expirou. Entre de novo para continuar.'), () => relerPermissoes());
    if (!estado.token) return;
    const restante = expiraEm(estado.token) - Date.now();
    const timer = setTimeout(() => sair('Sua sessão expirou. Entre de novo para continuar.'), Math.max(0, restante));
    return () => clearTimeout(timer);
  }, [estado.token, sair, relerPermissoes]);

  const entrar = useCallback(async (email: string, senha: string) => {
    const { usuario, token } = await acesso.entrar(email, senha);
    configurarSessao(token);
    try { sessionStorage.setItem(CHAVE, JSON.stringify({ usuario, token })); } catch { /* sem armazenamento */ }
    setEstado({ usuario, token, aviso: null });
  }, []);

  const atualizarUsuario = useCallback((dados: Partial<Pick<Usuario, 'nome'>>) => {
    setEstado((atual) => {
      if (!atual.token || !atual.usuario) return atual;
      // Perfil e vínculo não mudam aqui: mudá-los encerra a sessão no Cadastro. As permissões individuais
      // chegam por `relerPermissoes`.
      const usuario = { ...atual.usuario, ...dados };
      try { sessionStorage.setItem(CHAVE, JSON.stringify({ usuario, token: atual.token })); } catch { /* sem armazenamento */ }
      return { ...atual, usuario };
    });
  }, []);

  const valor = useMemo(
    () => ({ usuario: estado.usuario, aviso: estado.aviso, entrar, sair, atualizarUsuario }),
    [estado.usuario, estado.aviso, entrar, sair, atualizarUsuario],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSessao(): Sessao {
  const sessao = useContext(Contexto);
  if (!sessao) throw new Error('useSessao fora do ProvedorSessao');
  return sessao;
}

/** Usuário logado; só para telas que já estão atrás da proteção de rota. */
export function useUsuario(): UsuarioSessao {
  const { usuario } = useSessao();
  if (!usuario) throw new Error('Tela protegida sem usuário');
  return usuario;
}
