/**
 * Verificação em duas etapas obrigatória? Padrão: sim.
 * No piloto com dados fictícios pode ser desligada com MFA_REQUIRED=false;
 * quem já ativou o app autenticador continua sendo verificado.
 */
export function mfaRequired() {
  return process.env.MFA_REQUIRED !== "false";
}
