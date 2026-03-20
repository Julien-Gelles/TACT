/**
 * Lettres (Unicode), chiffres ASCII, et uniquement les caractères spéciaux : ! @ # $ % ^ & *
 */
export const PASSWORD_SAFE_PATTERN = /^[\p{L}0-9!@#$%^&*]+$/u;

/** Retire les caractères non autorisés (saisie nouveau mot de passe uniquement). */
export function filterNewPasswordInput(value: string): string {
  return value.replace(/[^\p{L}0-9!@#$%^&*]/gu, "");
}

export function isNewPasswordCharsetValid(value: string): boolean {
  if (value.length === 0) return true;
  return PASSWORD_SAFE_PATTERN.test(value);
}

/** Aligné sur le message d’erreur API (`PASSWORD_CHARSET_ERROR` côté serveur). */
export const PASSWORD_CHARSET_ERROR_MESSAGE =
  "Mot de passe : uniquement des lettres, des chiffres et les signes ! @ # $ % ^ & *";

/** Affiché au-dessus des champs de création / changement de mot de passe */
export const PASSWORD_RULES_HINT =
  "Tu peux utiliser des lettres, des chiffres et seulement ces caractères spéciaux : ! @ # $ % ^ & *";

/** Placeholder / infobulle pour les nouveaux mots de passe */
export const NEW_PASSWORD_PLACEHOLDER = "Lettres, chiffres, ! @ # $ % ^ & *";
export const NEW_PASSWORD_TITLE = PASSWORD_CHARSET_ERROR_MESSAGE;
