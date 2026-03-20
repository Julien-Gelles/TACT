/** Lettres Unicode, chiffres ASCII, et uniquement ! @ # $ % ^ & * */
export const PASSWORD_CHARSET_REGEX = /^[\p{L}0-9!@#$%^&*]+$/u;

export function isAllowedPasswordString(s) {
  return typeof s === "string" && PASSWORD_CHARSET_REGEX.test(s);
}

export const PASSWORD_CHARSET_ERROR =
  "Mot de passe : uniquement des lettres, des chiffres et les signes ! @ # $ % ^ & * (pas d’espace).";
