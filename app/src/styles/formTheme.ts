import { css } from "styled-components";

/** Style de base commun à tous les champs (texte, mot de passe, date, select, textarea). */
export const formControlBase = css`
  padding: 0.5rem;
  border-radius: 6px;
  border: 1px solid #444;
  background: #141414;
  color: rgba(255, 255, 255, 0.87);
  font-family: inherit;
  font-size: 1em;
  box-sizing: border-box;

  &::placeholder {
    color: rgba(255, 255, 255, 0.35);
  }

  &:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }
`;
