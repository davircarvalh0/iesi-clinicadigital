/**
 * WhatsApp do "Falar com a gente" da página inicial. Só dígitos, com país e DDD (ex.: 5581999998888).
 * Vazio: o botão leva para a tela de entrada.
 */
export const WHATSAPP_CONTATO = '';

const MENSAGEM = 'Olá! Quero conhecer a Clínica Digital para a agenda da minha clínica.';

export const linkWhatsapp = (): string | null =>
  WHATSAPP_CONTATO ? `https://wa.me/${WHATSAPP_CONTATO}?${new URLSearchParams({ text: MENSAGEM })}` : null;
