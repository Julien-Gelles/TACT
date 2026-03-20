import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import styled from "styled-components";
import { login, register, setAdminFlag } from "../api";
import { formControlBase } from "../styles/formTheme";
import {
  filterNewPasswordInput,
  isNewPasswordCharsetValid,
  NEW_PASSWORD_PLACEHOLDER,
  NEW_PASSWORD_TITLE,
  PASSWORD_CHARSET_ERROR_MESSAGE,
  PASSWORD_RULES_HINT,
} from "../utils/passwordCharset";

const Page = styled.div`
  min-height: calc(100vh - 2rem);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 1rem;
  box-sizing: border-box;
`;

const Brand = styled.h1`
  margin: 0 0 0.35rem;
  font-size: 1.75rem;
  letter-spacing: 0.12em;
  text-align: center;
`;

const Card = styled.div`
  width: 100%;
  max-width: 360px;
  border: 1px solid #444;
  border-radius: 12px;
  padding: 1.25rem 1.35rem 1.5rem;
  background: #1a1a1a;
`;

const SwitchRow = styled.div`
  display: flex;
  margin-bottom: 1.25rem;
  border-radius: 10px;
  padding: 3px;
  background: #252525;
  border: 1px solid #444;
`;

const SwitchBtn = styled.button<{ $active: boolean }>`
  flex: 1;
  padding: 0.5rem 0.65rem;
  font-size: 0.88rem;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
  ${(p) =>
    p.$active
      ? `
    background: #535bf2;
    color: #fff;
  `
      : `
    background: transparent;
    color: rgba(255, 255, 255, 0.65);
    &:hover {
      color: rgba(255, 255, 255, 0.9);
    }
  `}
`;

const FormTitle = styled.h2`
  margin: 0 0 1rem;
  font-size: 1.1rem;
  font-weight: 600;
  text-align: center;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 1rem;
`;

const Label = styled.label`
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.9rem;
`;

const Input = styled.input`
  ${formControlBase}
`;

const InputCounterWrap = styled.div`
  position: relative;
`;

const CharsLeft = styled.span`
  position: absolute;
  right: 0.55rem;
  top: 50%;
  transform: translateY(-50%);
  font-size: 0.72rem;
  color: rgba(255, 255, 255, 0.6);
  pointer-events: none;
`;

/* Aligné sur le panneau Compte (Layout) */
const PasswordFieldWrap = styled.div`
  position: relative;
`;
const FieldInput = styled.input`
  ${formControlBase}
  padding: 0.5rem 2.35rem 0.5rem 0.5rem;
  width: 100%;
`;
const EyeBtn = styled.button`
  position: absolute;
  right: 0.45rem;
  top: 50%;
  transform: translateY(-50%);
  width: 1.55rem;
  height: 1.55rem;
  padding: 0;
  border: 1px solid #444;
  background: #141414;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  color: inherit;
`;
const EyeIcon = styled.span`
  width: 0.85rem;
  height: 0.85rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  svg {
    width: 0.85rem;
    height: 0.85rem;
    display: block;
  }
`;

function EyeToggleGraphics({ visible }: { visible: boolean }) {
  return visible ? (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M3 3L21 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M10.58 10.58C10.21 10.95 10 11.46 10 12C10 13.1 10.9 14 12 14C12.54 14 13.05 13.79 13.42 13.42"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M9.88 5.09C10.56 4.86 11.27 4.75 12 4.75C16.39 4.75 20.03 8.01 21 12C20.66 13.4 19.95 14.67 18.95 15.67"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M14.12 18.91C13.44 19.14 12.73 19.25 12 19.25C7.61 19.25 3.97 15.99 3 12C3.34 10.6 4.05 9.33 5.05 8.33"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M2 12C3.73 7.61 7.53 4.75 12 4.75C16.47 4.75 20.27 7.61 22 12C20.27 16.39 16.47 19.25 12 19.25C7.53 19.25 3.73 16.39 2 12Z"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

type PasswordFieldProps = {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  visible: boolean;
  onToggleVisible: () => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange">;

function ProfilePasswordField({ value, onChange, visible, onToggleVisible, ...rest }: PasswordFieldProps) {
  return (
    <PasswordFieldWrap>
      <FieldInput type={visible ? "text" : "password"} value={value} onChange={onChange} {...rest} />
      {typeof rest.maxLength === "number" &&
        rest.maxLength > 0 &&
        rest.maxLength - value.length <= Math.ceil(rest.maxLength * 0.2) && (
          <CharsLeft style={{ right: "2.45rem" }}>{rest.maxLength - value.length}</CharsLeft>
        )}
      <EyeBtn
        type="button"
        onClick={onToggleVisible}
        aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
        title={visible ? "Masquer" : "Afficher"}
      >
        <EyeIcon aria-hidden>
          <EyeToggleGraphics visible={visible} />
        </EyeIcon>
      </EyeBtn>
    </PasswordFieldWrap>
  );
}

const CheckRow = styled.label`
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  font-size: 0.88rem;
  color: rgba(255, 255, 255, 0.85);
  cursor: pointer;
  line-height: 1.35;
`;

const CheckInput = styled.input`
  margin-top: 0.2rem;
  flex-shrink: 0;
`;

const TokenNote = styled.p`
  margin: 0;
  font-size: 0.82rem;
  color: rgba(255, 255, 255, 0.6);
  line-height: 1.4;
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
`;

const PasswordRulesNote = styled.p`
  margin: 0;
  font-size: 0.82rem;
  color: rgba(255, 255, 255, 0.72);
  line-height: 1.45;
  padding: 0.55rem 0.7rem;
  border-radius: 8px;
  background: rgba(83, 91, 242, 0.12);
  border: 1px solid rgba(83, 91, 242, 0.28);
`;

const SubmitBtn = styled.button`
  margin-top: 0.25rem;
  box-sizing: border-box;
  border: 1px solid #535bf2;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
  &:hover:not(:disabled),
  &:focus-visible {
    background: #2a2a4a;
    border-color: #646cff;
    color: #d0d0ff;
  }
`;

type Mode = "login" | "register";

const AUTH_ERROR_TOAST_ID = "auth-form-error";
const CRED_MAX = 25;

function notifyAuthError(message: string) {
  toast.error(message, { id: AUTH_ERROR_TOAST_ID, duration: 4500 });
}

export const Login = () => {
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [secretToken, setSecretToken] = useState("");
  const [useCustomPassword, setUseCustomPassword] = useState(false);
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegisterToken, setShowRegisterToken] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [showRegisterConfirm, setShowRegisterConfirm] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: { pathname: string } })?.from?.pathname || "/";

  const resetFields = () => {
    setPassword("");
    setPasswordConfirm("");
    setSecretToken("");
    setUseCustomPassword(false);
    setShowLoginPassword(false);
    setShowRegisterToken(false);
    setShowRegisterPassword(false);
    setShowRegisterConfirm(false);
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    resetFields();
  };

  const finishAuth = (
    token: string,
    userName: string,
    pwd: string,
    isAdmin: boolean,
    successToast: string,
  ) => {
    localStorage.setItem("tact_token", token);
    localStorage.setItem("tact_name", userName);
    localStorage.setItem("tact_password", pwd);
    setAdminFlag(isAdmin);
    toast.success(successToast);
    navigate(from, { replace: true });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      notifyAuthError("Le pseudo est requis.");
      return;
    }
    if (!password) {
      notifyAuthError("Le mot de passe est requis.");
      return;
    }
    try {
      const { token, name: userName, isAdmin } = await login(trimmedName, password);
      finishAuth(token, userName, password, Boolean(isAdmin), "Connexion réussie.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? (err as Error).message : "Erreur de connexion";
      notifyAuthError(msg);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      notifyAuthError("Le pseudo est requis.");
      return;
    }
    const trimmedToken = secretToken.trim();
    if (!trimmedToken) {
      notifyAuthError("Le token d’inscription est requis.");
      return;
    }
    let pwdForStorage: string;
    if (useCustomPassword) {
      if (!password) {
        notifyAuthError("Le mot de passe est requis.");
        return;
      }
      if (!passwordConfirm) {
        notifyAuthError("Merci de confirmer le mot de passe.");
        return;
      }
      if (password !== passwordConfirm) {
        notifyAuthError("Les mots de passe ne correspondent pas.");
        return;
      }
      if (!isNewPasswordCharsetValid(password)) {
        notifyAuthError(PASSWORD_CHARSET_ERROR_MESSAGE);
        return;
      }
      pwdForStorage = password;
    } else {
      pwdForStorage = trimmedToken;
    }
    try {
      const { token, name: userName, isAdmin } = await register(
        trimmedName,
        trimmedToken,
        useCustomPassword ? password : undefined,
      );
      finishAuth(token, userName, pwdForStorage, Boolean(isAdmin), "Compte créé, bienvenue !");
    } catch (err: unknown) {
      const msg = err instanceof Error ? (err as Error).message : "Erreur d’inscription";
      notifyAuthError(msg);
    }
  };

  return (
    <Page>
      <Brand>TACT</Brand>
      <Card>
        <SwitchRow role="tablist" aria-label="Mode de connexion">
          <SwitchBtn
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            $active={mode === "login"}
            onClick={() => switchMode("login")}
          >
            Connexion
          </SwitchBtn>
          <SwitchBtn
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            $active={mode === "register"}
            onClick={() => switchMode("register")}
          >
            Créer un compte
          </SwitchBtn>
        </SwitchRow>

        {mode === "login" ? (
          <Form onSubmit={handleLogin} noValidate>
            <FormTitle>Connexion</FormTitle>
            <Label>
              Pseudo
              <InputCounterWrap>
                <Input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoComplete="username"
                  placeholder="Pseudo"
                  maxLength={CRED_MAX}
                />
                {CRED_MAX - name.length <= Math.ceil(CRED_MAX * 0.2) && <CharsLeft>{CRED_MAX - name.length}</CharsLeft>}
              </InputCounterWrap>
            </Label>
            <Label>
              Mot de passe
              <ProfilePasswordField
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                visible={showLoginPassword}
                onToggleVisible={() => setShowLoginPassword((v) => !v)}
                required
                autoComplete="current-password"
                placeholder="••••••••"
                maxLength={CRED_MAX}
              />
            </Label>
            <SubmitBtn type="submit">Se connecter</SubmitBtn>
          </Form>
        ) : (
          <Form onSubmit={handleRegister} noValidate>
            <FormTitle>Créer un compte</FormTitle>
            <Label>
              Pseudo
              <InputCounterWrap>
                <Input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoComplete="username"
                  placeholder="Pseudo"
                  maxLength={CRED_MAX}
                />
                {CRED_MAX - name.length <= Math.ceil(CRED_MAX * 0.2) && <CharsLeft>{CRED_MAX - name.length}</CharsLeft>}
              </InputCounterWrap>
            </Label>
            <Label>
              Token d’inscription
              <ProfilePasswordField
                value={secretToken}
                onChange={(e) => setSecretToken(e.target.value)}
                visible={showRegisterToken}
                onToggleVisible={() => setShowRegisterToken((v) => !v)}
                required
                autoComplete="off"
                placeholder="Token d'inscription (fournis par l'admin)"
                maxLength={CRED_MAX}
              />
            </Label>
            <CheckRow>
              <CheckInput
                type="checkbox"
                checked={useCustomPassword}
                onChange={(e) => {
                  setUseCustomPassword(e.target.checked);
                  setPassword("");
                  setPasswordConfirm("");
                  setShowRegisterPassword(false);
                  setShowRegisterConfirm(false);
                }}
              />
              <span>Créer un mot de passe</span>
            </CheckRow>
            {useCustomPassword ? (
              <>
                <PasswordRulesNote>{PASSWORD_RULES_HINT}</PasswordRulesNote>
                <Label>
                  Mot de passe
                  <ProfilePasswordField
                    value={password}
                    onChange={(e) => setPassword(filterNewPasswordInput(e.target.value))}
                    visible={showRegisterPassword}
                    onToggleVisible={() => setShowRegisterPassword((v) => !v)}
                    required
                    autoComplete="new-password"
                    placeholder={NEW_PASSWORD_PLACEHOLDER}
                    title={NEW_PASSWORD_TITLE}
                    maxLength={CRED_MAX}
                  />
                </Label>
                <Label>
                  Confirmer le mot de passe
                  <ProfilePasswordField
                    value={passwordConfirm}
                    onChange={(e) => setPasswordConfirm(filterNewPasswordInput(e.target.value))}
                    visible={showRegisterConfirm}
                    onToggleVisible={() => setShowRegisterConfirm((v) => !v)}
                    required
                    autoComplete="new-password"
                    placeholder="Confirmer le mot de passe"
                    title={NEW_PASSWORD_TITLE}
                    maxLength={CRED_MAX}
                  />
                </Label>
              </>
            ) : (
              <TokenNote>
                Ton mot de passe de connexion sera le même que le token fournis.
              </TokenNote>
            )}
            <SubmitBtn type="submit">Créer mon compte</SubmitBtn>
          </Form>
        )}
      </Card>
    </Page>
  );
};
