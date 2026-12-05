/**
 * Marca da Clínica Digital: cruz de saúde com o braço direito trocado por um ponto coral
 * (o cuidado da clínica + o compromisso marcado). Grade 64 × 64, conforme o guia de identidade.
 * O ponto é sempre Coral 500, em qualquer versão exceto a monocromática.
 */
type Versao = 'principal' | 'negativa' | 'monocromatica';

const COR_CRUZ: Record<Versao, string> = { principal: '#134E43', negativa: '#FFFFFF', monocromatica: '#17201E' };
const COR_PONTO: Record<Versao, string> = { principal: '#EE6A4A', negativa: '#EE6A4A', monocromatica: '#17201E' };

export function SimboloMarca({ versao = 'principal', tamanho = 28, className }: { versao?: Versao; tamanho?: number; className?: string }) {
  return (
    <svg className={className} width={tamanho} height={tamanho} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect x="24" y="6" width="16" height="52" rx="8" fill={COR_CRUZ[versao]} />
      <rect x="6" y="24" width="30" height="16" rx="8" fill={COR_CRUZ[versao]} />
      <circle cx="51.5" cy="32" r="7.5" fill={COR_PONTO[versao]} />
    </svg>
  );
}

/**
 * Marca + palavra. A palavra tem altura das maiúsculas ≈ 55% da marca e fica a 25% da altura da marca.
 * `apoio` é uma linha opcional abaixo da palavra (ex.: "Recepção e agenda").
 */
export function Marca({ versao = 'principal', tamanho = 32, apoio, className = '' }: { versao?: Versao; tamanho?: number; apoio?: string; className?: string }) {
  // Versão principal sem linha de apoio: o arquivo oficial do logo (palavra desenhada em curvas).
  if (versao === 'principal' && !apoio) {
    return (
      <span className={`marca marca--${versao} ${className}`}>
        <img className="marca__logo" src="/logo-horizontal.svg" alt="Clínica Digital" height={tamanho} width={Math.round((tamanho * 417.4) / 64)} />
      </span>
    );
  }
  return (
    <span className={`marca marca--${versao} ${className}`} style={{ '--marca-altura': `${tamanho}px` } as React.CSSProperties}>
      <SimboloMarca versao={versao} tamanho={tamanho} className="marca__simbolo" />
      <span className="marca__texto">
        <strong>Clínica Digital</strong>
        {apoio && <span>{apoio}</span>}
      </span>
    </span>
  );
}
