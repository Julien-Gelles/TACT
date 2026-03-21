import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import styled from "styled-components";
import {
  deleteAccount,
  getAdminActivityRequests,
  isAdminUser,
  isAuthenticated,
  logout,
  putAccount,
  setAdminFlag,
} from "./api";
import { formControlBase } from "./styles/formTheme";
import { ChoicesSidebar } from "./components/ChoicesSidebar";
import { useIsPortrait } from "./hooks/useIsPortrait";
import {
  filterNewPasswordInput,
  isNewPasswordCharsetValid,
  NEW_PASSWORD_PLACEHOLDER,
  NEW_PASSWORD_TITLE,
  PASSWORD_CHARSET_ERROR_MESSAGE,
  PASSWORD_RULES_HINT,
} from "./utils/passwordCharset";

const Header = styled.header`
  margin-bottom: 1.5rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
`;
const TopBar = styled.div<{ $drawerMode: boolean }>`
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 0.8rem;
  position: relative;
  justify-content: ${(p) => (p.$drawerMode ? "space-between" : "flex-start")};
`;
const Brand = styled.h1<{ $drawerMode: boolean }>`
  margin: 0;
  font-size: 1.15rem;
  letter-spacing: 0.04em;
  ${(p) =>
    p.$drawerMode &&
    `
      position: absolute;
      left: 50%;
      transform: translateX(-50%);
      text-align: center;
      width: max-content;
      pointer-events: none;
    `}
`;
const Nav = styled.nav<{ $drawerMode: boolean }>`
  display: flex;
  gap: 1rem;
  align-items: center;
  flex-wrap: wrap;
  justify-content: ${(p) => (p.$drawerMode ? "center" : "flex-start")};
`;
const MenuToggleBtn = styled.button`
  padding: 0.45rem 0.7rem;
  line-height: 1;
`;
const StyledNavLink = styled(NavLink)`
  color: #646cff;
  text-decoration: none;
  padding: 0.25rem 0.55rem;
  border-radius: 8px;
  border: 1px solid transparent;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  &:hover {
    color: #535bf2;
    border-color: rgba(100, 108, 255, 0.35);
  }
  &.active {
    color: #ffffff;
    background: rgba(83, 91, 242, 0.28);
    border-color: rgba(100, 108, 255, 0.65);
  }
`;
const NavBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.15rem;
  height: 1.15rem;
  padding: 0 0.35rem;
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1;
  border-radius: 999px;
  border: 1px solid #e57373;
  background: rgba(229, 115, 115, 0.18);
  color: #ffc1c1;
`;
const UserBtn = styled.button`
  width: 2.1rem;
  height: 2.1rem;
  border-radius: 999px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.95rem;
  font-weight: 700;
  text-transform: uppercase;
  color: #ffffff;
  border: 1px solid #535bf2;
  background: linear-gradient(135deg, #535bf2, #646cff);
`;
const RightActions = styled.div`
  margin-left: auto;
  display: flex;
  align-items: center;
`;
const LeftSlot = styled.div`
  min-width: 44px;
`;
const BodyLayout = styled.div<{ $portrait: boolean }>`
  display: grid;
  grid-template-columns: ${(p) =>
    p.$portrait ? "minmax(0, 1fr)" : "minmax(260px, 320px) minmax(0, 1fr)"};
  gap: 1.25rem;
  align-items: start;
  height: calc(100vh - 2rem);
  min-width: 0;
  width: 100%;
  max-width: 100%;
`;
const DesktopSidebar = styled(ChoicesSidebar)``;
const DrawerBackdrop = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  z-index: 20;
`;
const DrawerPanel = styled.aside`
  position: fixed;
  top: 0;
  left: 0;
  width: min(86vw, 340px);
  height: 100vh;
  padding: 1rem;
  background: #101010;
  border-right: 1px solid #444;
  z-index: 21;
  overflow: hidden;
  display: flex;
  flex-direction: column;
`;
const DrawerCloseRow = styled.div`
  display: flex;
  justify-content: flex-end;
  margin-bottom: 0.6rem;
`;
const DrawerCloseBtn = styled.button`
  padding: 0.35rem 0.6rem;
  line-height: 1;
`;
const DrawerSidebar = styled(ChoicesSidebar)`
  position: static;
  top: auto;
  height: 100%;
  overflow-y: auto;
`;
const AccountBackdrop = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.3);
  z-index: 22;
`;
const AccountPanel = styled.aside`
  position: fixed;
  top: 0;
  right: 0;
  width: min(84vw, 320px);
  height: 100vh;
  padding: 1rem;
  background: #101010;
  border-left: 1px solid #444;
  z-index: 23;
  display: flex;
  flex-direction: column;
  gap: 0;
  overflow: hidden;
`;
const AccountPanelBody = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  overscroll-behavior: contain;
`;
const AccountLogoutFooter = styled.div`
  flex-shrink: 0;
  padding-top: 1rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
`;
const AccountHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 0.6rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
`;
const AccountTitle = styled.h2`
  margin: 0;
  font-size: 1rem;
`;
const AccountForm = styled.form`
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
`;
const FieldLabel = styled.label`
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.82);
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
const PasswordFieldWrap = styled.div`
  position: relative;
`;
const FieldInput = styled.input`
  ${formControlBase}
  width: 100%;
`;
const PasswordFieldInput = styled(FieldInput)`
  padding-right: 2.35rem;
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
const PasswordRulesNote = styled.p`
  margin: 0;
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.72);
  line-height: 1.45;
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  background: rgba(83, 91, 242, 0.12);
  border: 1px solid rgba(83, 91, 242, 0.28);
`;
const SaveBtn = styled.button<{ $enabled: boolean }>`
  align-self: flex-start;
  background: ${(p) => (p.$enabled ? "#535bf2" : "#2a2a2a")};
  border-color: ${(p) => (p.$enabled ? "#535bf2" : "#444")};
  color: ${(p) => (p.$enabled ? "#fff" : "rgba(255,255,255,0.6)")};
  cursor: ${(p) => (p.$enabled ? "pointer" : "not-allowed")};
  &:hover,
  &:focus-visible {
    background: ${(p) => (p.$enabled ? "#535bf2" : "#2a2a2a")};
    border-color: ${(p) => (p.$enabled ? "#535bf2" : "#444")};
    color: ${(p) => (p.$enabled ? "#fff" : "rgba(255,255,255,0.6)")};
  }
  &:disabled {
    cursor: not-allowed;
  }
`;
const AccountLogoutBtn = styled.button``;
const DeleteAccountBtn = styled.button`
  font-size: 0.85rem;
  padding: 0.45rem 0.75rem;
  border: 1px solid #e57373;
  color: #ffb3b3;
  background: transparent;
  &:hover:not(:disabled),
  &:focus-visible {
    background: #4a1f1f;
    border-color: #ff7f7f;
    color: #ffc1c1;
  }
  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`;
const DeleteConfirmBox = styled.div`
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 0.25rem 0 0.5rem;
`;
const DeleteConfirmTitle = styled.h3`
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
  color: #ffb3b3;
`;
const DeleteConfirmText = styled.p`
  margin: 0;
  font-size: 0.86rem;
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.82);
`;
const DeleteConfirmActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  align-items: center;
`;
const DeleteConfirmBackBtn = styled.button`
  font-size: 0.88rem;
  padding: 0.5rem 0.9rem;
`;
const DeleteConfirmSubmitBtn = styled.button`
  font-size: 0.88rem;
  padding: 0.5rem 0.9rem;
  border: 1px solid #e57373;
  color: #fff;
  background: #7a2a2a;
  &:hover:not(:disabled),
  &:focus-visible {
    background: #9a3535;
    border-color: #ff8a8a;
  }
  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`;
const Content = styled.main`
  min-width: 0;
  height: calc(100vh - 2rem);
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;
const PageScroll = styled.div`
  flex: 1;
  min-height: 0;
  /* Évite que le min-content (ex. liste de votants) élargisse la colonne principale */
  min-width: 0;
  width: 100%;
  max-width: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
`;

export const Layout = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const isPortrait = useIsPortrait();
  const [windowWidth, setWindowWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1200,
  );
  const [isChoicesDrawerOpen, setIsChoicesDrawerOpen] = useState(false);
  const [isAccountPanelOpen, setIsAccountPanelOpen] = useState(false);
  const [currentName, setCurrentName] = useState(localStorage.getItem("tact_name") || "");
  const [editName, setEditName] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [editPasswordConfirm, setEditPasswordConfirm] = useState("");
  const [accountSaving, setAccountSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [accountPanelView, setAccountPanelView] = useState<"profile" | "deleteConfirm">("profile");
  const [deleteAccountPending, setDeleteAccountPending] = useState(false);
  const [showAdminNav, setShowAdminNav] = useState(() => isAdminUser());
  const [adminPendingRequestsCount, setAdminPendingRequestsCount] = useState(0);
  const nameInitial = (currentName.trim()[0] || "?").toUpperCase();
  const useDrawerSidebar = isPortrait || windowWidth < 900;
  const storedPassword = localStorage.getItem("tact_password") || "";
  const passwordChanged = editPassword !== storedPassword;
  const hasAccountChanges =
    editName.trim() !== currentName.trim() || editPassword !== storedPassword;
  const passwordsMatchWhenRequired =
    !passwordChanged || (editPasswordConfirm.length > 0 && editPasswordConfirm === editPassword);
  const canSaveAccount =
    hasAccountChanges &&
    !accountSaving &&
    editName.trim().length > 0 &&
    editPassword.length > 0 &&
    passwordsMatchWhenRequired;
  const CRED_MAX = 25;

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", handleResize);
    handleResize();
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (!useDrawerSidebar) setIsChoicesDrawerOpen(false);
  }, [useDrawerSidebar]);

  useEffect(() => {
    setIsChoicesDrawerOpen(false);
    setIsAccountPanelOpen(false);
  }, [location.pathname]);

  /** Reprend le flag admin depuis le storage (ex. après login) pour que le badge se charge sans passer par la page Admin. */
  useEffect(() => {
    setShowAdminNav(isAdminUser());
  }, [location.pathname]);

  useEffect(() => {
    if (!isAuthenticated() || !isAdminUser()) {
      setAdminPendingRequestsCount(0);
      return;
    }
    let cancelled = false;
    const refresh = () => {
      getAdminActivityRequests()
        .then((data) => {
          if (!cancelled) setAdminPendingRequestsCount(data.requests?.length ?? 0);
        })
        .catch(() => {
          if (!cancelled) setAdminPendingRequestsCount(0);
        });
    };
    refresh();
    const onUpdated = () => refresh();
    window.addEventListener("admin:pending-requests-updated", onUpdated);
    window.addEventListener("activity-requests:updated", onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("admin:pending-requests-updated", onUpdated);
      window.removeEventListener("activity-requests:updated", onUpdated);
    };
  }, [location.pathname, showAdminNav]);

  useEffect(() => {
    if (!isAccountPanelOpen) {
      setAccountPanelView("profile");
      return;
    }
    setAccountPanelView("profile");
    setEditName(currentName);
    setEditPassword(storedPassword);
    setEditPasswordConfirm("");
    setShowPassword(false);
    setShowConfirmPassword(false);
  }, [isAccountPanelOpen, currentName, storedPassword]);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const handleConfirmDeleteAccount = async () => {
    setDeleteAccountPending(true);
    try {
      await deleteAccount();
      localStorage.removeItem("tact_token");
      localStorage.removeItem("tact_name");
      localStorage.removeItem("tact_password");
      setIsAccountPanelOpen(false);
      setAccountPanelView("profile");
      toast.success("Compte supprimé.");
      window.dispatchEvent(new Event("votes:updated"));
      navigate("/login", { replace: true });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de la suppression");
    } finally {
      setDeleteAccountPending(false);
    }
  };

  return (
    <BodyLayout $portrait={useDrawerSidebar}>
      {!useDrawerSidebar && <DesktopSidebar />}
      <Content>
        <Header>
          <TopBar $drawerMode={useDrawerSidebar}>
            {useDrawerSidebar && (
              <LeftSlot>
                <MenuToggleBtn
                  type="button"
                  onClick={() => {
                    setIsAccountPanelOpen(false);
                    setIsChoicesDrawerOpen(true);
                  }}
                  aria-label="Ouvrir les choix"
                >
                  ☰
                </MenuToggleBtn>
              </LeftSlot>
            )}
            <Brand $drawerMode={useDrawerSidebar}>TACT</Brand>
            <RightActions>
              <UserBtn
                type="button"
                onClick={() => {
                  setIsChoicesDrawerOpen(false);
                  setIsAccountPanelOpen(true);
                }}
                aria-label="Ouvrir le panneau utilisateur"
              >
                {nameInitial}
              </UserBtn>
            </RightActions>
          </TopBar>
          <Nav $drawerMode={useDrawerSidebar}>
            <StyledNavLink to="/" end>
              Activités
            </StyledNavLink>
            <StyledNavLink to="/classement">Classement</StyledNavLink>
            <StyledNavLink to="/dispos">Disponibilités</StyledNavLink>
            {showAdminNav && (
              <StyledNavLink to="/admin">
                Admin
                {adminPendingRequestsCount > 0 && (
                  <NavBadge aria-hidden>{adminPendingRequestsCount}</NavBadge>
                )}
              </StyledNavLink>
            )}
          </Nav>
        </Header>
        <PageScroll>
          <Outlet />
        </PageScroll>
      </Content>
      {useDrawerSidebar && isChoicesDrawerOpen && (
        <>
          <DrawerBackdrop onClick={() => setIsChoicesDrawerOpen(false)} />
          <DrawerPanel>
            <DrawerCloseRow>
              <DrawerCloseBtn
                type="button"
                onClick={() => setIsChoicesDrawerOpen(false)}
                aria-label="Fermer les choix"
              >
                ✕
              </DrawerCloseBtn>
            </DrawerCloseRow>
            <DrawerSidebar />
          </DrawerPanel>
        </>
      )}
      {isAccountPanelOpen && (
        <>
          <AccountBackdrop onClick={() => setIsAccountPanelOpen(false)} />
          <AccountPanel>
            <AccountPanelBody>
              <AccountHeader>
                <AccountTitle>
                  {accountPanelView === "deleteConfirm" ? "Supprimer le compte" : "Profil"}
                </AccountTitle>
                <DrawerCloseBtn
                  type="button"
                  onClick={() => setIsAccountPanelOpen(false)}
                  aria-label="Fermer le panneau utilisateur"
                >
                  ✕
                </DrawerCloseBtn>
              </AccountHeader>
              {accountPanelView === "deleteConfirm" ? (
                <DeleteConfirmBox>
                  <DeleteConfirmTitle>Action définitive</DeleteConfirmTitle>
                  <DeleteConfirmText>
                    Ton compte, tes votes, tes disponibilités et toutes les données associées seront
                    supprimés. Tu seras déconnecté immédiatement. Cette opération ne peut pas être
                    annulée.
                  </DeleteConfirmText>
                  <DeleteConfirmActions>
                    <DeleteConfirmBackBtn
                      type="button"
                      disabled={deleteAccountPending}
                      onClick={() => setAccountPanelView("profile")}
                    >
                      Retour
                    </DeleteConfirmBackBtn>
                    <DeleteConfirmSubmitBtn
                      type="button"
                      disabled={deleteAccountPending}
                      onClick={() => void handleConfirmDeleteAccount()}
                    >
                      {deleteAccountPending ? "Suppression…" : "Supprimer définitivement"}
                    </DeleteConfirmSubmitBtn>
                  </DeleteConfirmActions>
                </DeleteConfirmBox>
              ) : (
              <AccountForm
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!canSaveAccount) return;
                  if (!isNewPasswordCharsetValid(editPassword)) {
                    toast.error(PASSWORD_CHARSET_ERROR_MESSAGE);
                    return;
                  }
                  if (passwordChanged && editPassword !== editPasswordConfirm) {
                    toast.error("Les mots de passe ne correspondent pas.");
                    return;
                  }
                  setAccountSaving(true);
                  void putAccount(editName.trim(), editPassword)
                    .then((data) => {
                      localStorage.setItem("tact_token", data.token);
                      localStorage.setItem("tact_name", data.name);
                      localStorage.setItem("tact_password", editPassword);
                      setAdminFlag(Boolean(data.isAdmin));
                      setShowAdminNav(Boolean(data.isAdmin));
                      setEditPasswordConfirm("");
                      setCurrentName(data.name);
                      toast.success("Profil mis à jour.");
                    })
                    .catch((err: unknown) => {
                      toast.error(err instanceof Error ? err.message : "Erreur de mise à jour");
                    })
                    .finally(() => {
                      setAccountSaving(false);
                    });
                }}
              >
                <FieldLabel>
                  Pseudo
                  <InputCounterWrap>
                    <FieldInput
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      required
                      autoComplete="username"
                      placeholder="Pseudo"
                      maxLength={CRED_MAX}
                    />
                    {CRED_MAX - editName.length <= Math.ceil(CRED_MAX * 0.2) && (
                      <CharsLeft>{CRED_MAX - editName.length}</CharsLeft>
                    )}
                  </InputCounterWrap>
                </FieldLabel>
                {passwordChanged && <PasswordRulesNote>{PASSWORD_RULES_HINT}</PasswordRulesNote>}
                <FieldLabel title={NEW_PASSWORD_TITLE}>
                  Mot de passe
                  <PasswordFieldWrap>
                    <PasswordFieldInput
                      type={showPassword ? "text" : "password"}
                      value={editPassword}
                      onChange={(e) => {
                        const next = filterNewPasswordInput(e.target.value);
                        setEditPassword(next);
                        if (next === storedPassword) {
                          setEditPasswordConfirm("");
                          setShowConfirmPassword(false);
                        }
                      }}
                      required
                      autoComplete="current-password"
                      placeholder={NEW_PASSWORD_PLACEHOLDER}
                      maxLength={CRED_MAX}
                    />
                    {CRED_MAX - editPassword.length <= Math.ceil(CRED_MAX * 0.2) && (
                      <CharsLeft style={{ right: "2.45rem" }}>{CRED_MAX - editPassword.length}</CharsLeft>
                    )}
                    <EyeBtn
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      title={showPassword ? "Masquer" : "Afficher"}
                    >
                      <EyeIcon aria-hidden>
                        {showPassword ? (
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
                        )}
                      </EyeIcon>
                    </EyeBtn>
                  </PasswordFieldWrap>
                </FieldLabel>
                {passwordChanged && (
                  <FieldLabel title={NEW_PASSWORD_TITLE}>
                    Confirmer le mot de passe
                    <PasswordFieldWrap>
                      <PasswordFieldInput
                        type={showConfirmPassword ? "text" : "password"}
                        value={editPasswordConfirm}
                        onChange={(e) => setEditPasswordConfirm(filterNewPasswordInput(e.target.value))}
                        required
                        autoComplete="new-password"
                        placeholder="Ressaisis le mot de passe"
                        maxLength={CRED_MAX}
                      />
                      {CRED_MAX - editPasswordConfirm.length <= Math.ceil(CRED_MAX * 0.2) && (
                        <CharsLeft style={{ right: "2.45rem" }}>{CRED_MAX - editPasswordConfirm.length}</CharsLeft>
                      )}
                      <EyeBtn
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={
                          showConfirmPassword ? "Masquer la confirmation" : "Afficher la confirmation"
                        }
                        title={showConfirmPassword ? "Masquer" : "Afficher"}
                      >
                        <EyeIcon aria-hidden>
                          {showConfirmPassword ? (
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
                          )}
                        </EyeIcon>
                      </EyeBtn>
                    </PasswordFieldWrap>
                  </FieldLabel>
                )}
                <SaveBtn type="submit" $enabled={canSaveAccount} disabled={!canSaveAccount}>
                  Enregistrer
                </SaveBtn>
              </AccountForm>
              )}
            </AccountPanelBody>
            {accountPanelView === "profile" && (
            <AccountLogoutFooter>
              <AccountLogoutBtn type="button" onClick={handleLogout}>
                Déconnexion
              </AccountLogoutBtn>
              <DeleteAccountBtn type="button" onClick={() => setAccountPanelView("deleteConfirm")}>
                Supprimer le compte
              </DeleteAccountBtn>
            </AccountLogoutFooter>
            )}
          </AccountPanel>
        </>
      )}
    </BodyLayout>
  );
};
