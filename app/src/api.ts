/** Sans VITE_API_URL (dev Vite), on garde /api pour le proxy local. */
const API_BASE = (() => {
  const base = import.meta.env.VITE_API_URL;
  if (base && String(base).trim()) {
    return `${String(base).replace(/\/$/, "")}/api`;
  }
  return "/api";
})();

const ADMIN_STORAGE_KEY = "tact_is_admin";

function getAuthHeader(): HeadersInit {
  const token = localStorage.getItem("tact_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function login(name: string, password: string) {
  const res = await fetch(`${API_BASE}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, password }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Échec de connexion");
  }
  return res.json() as Promise<{ token: string; name: string; isAdmin?: boolean }>;
}

export async function register(name: string, inviteToken: string, password?: string) {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      inviteToken,
      ...(password ? { password } : {}),
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Échec de l’inscription");
  }
  return res.json() as Promise<{ token: string; name: string; isAdmin?: boolean }>;
}

export async function getActivities() {
  const res = await fetch(`${API_BASE}/activities`, { headers: getAuthHeader() });
  if (!res.ok) throw new Error("Erreur chargement activités");
  return res.json() as Promise<Activity[]>;
}

export type ActivityVoters = {
  primary: string[];
  secondary: string[];
};

export async function getActivityVoters() {
  const res = await fetch(`${API_BASE}/activities/voters`, { headers: getAuthHeader() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur chargement votants");
  }
  return res.json() as Promise<{ byActivity: Record<string, ActivityVoters> }>;
}

export interface Activity {
  id: string;
  title: string;
  description: string;
  image?: string;
  link?: string;
  /** Effectif prévu : minimum (toujours défini côté serveur pour les nouvelles fiches). */
  minPeople?: number;
  /** Si défini et différent de minPeople, plage min–max. */
  maxPeople?: number | null;
}

export type ActivityRequest = {
  id: number;
  title: string;
  description: string;
  link: string;
  image: string;
  minPeople: number;
  maxPeople: number | null;
  createdAt: string;
};

export async function getVotesMe() {
  const res = await fetch(`${API_BASE}/votes/me`, { headers: getAuthHeader() });
  if (!res.ok) throw new Error("Erreur chargement votes");
  return res.json() as Promise<{
    primaryActivityId: string | null;
    secondaryActivityIds: string[];
    availability: AvailabilityEntry[];
  }>;
}

export async function getMyActivityRequests() {
  const res = await fetch(`${API_BASE}/activity-requests/me`, { headers: getAuthHeader() });
  if (!res.ok) throw new Error("Erreur chargement demandes d'activité");
  return res.json() as Promise<{ requests: ActivityRequest[] }>;
}

export async function postMyActivityRequest(payload: {
  title: string;
  description: string;
  link?: string;
  image?: string;
  /** Si omis ou vide côté serveur : 1 (affichage masqué dans l’UI). */
  minPeople?: number;
  maxPeople?: number | null;
}) {
  const res = await fetch(`${API_BASE}/activity-requests`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur création demande d'activité");
  }
  return res.json() as Promise<{ ok: true; request: ActivityRequest }>;
}

export async function deleteMyActivityRequest(requestId: number) {
  const res = await fetch(`${API_BASE}/activity-requests/${requestId}`, {
    method: "DELETE",
    headers: getAuthHeader(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur suppression demande d'activité");
  }
  return res.json() as Promise<{ ok: true }>;
}

export async function postVotes(primaryActivityId: string | null, secondaryActivityIds: string[]) {
  const res = await fetch(`${API_BASE}/votes`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: JSON.stringify({ primaryActivityId, secondaryActivityIds }),
  });
  if (!res.ok) throw new Error("Erreur enregistrement votes");
  return res.json();
}

export async function getRanking() {
  const res = await fetch(`${API_BASE}/ranking`, { headers: getAuthHeader() });
  if (!res.ok) throw new Error("Erreur classement");
  return res.json() as Promise<RankingEntry[]>;
}

export interface RankingEntry {
  activityId: string;
  title: string;
  points: number;
}

export type SlotKey = "morning" | "afternoon" | "evening";
export type SlotLevel = "available" | "preferred" | "unavailable" | "unset";

export const AVAILABILITY_SLOT_KEYS: SlotKey[] = ["morning", "afternoon", "evening"];

export interface AvailabilityEntry {
  date: string;
  /** État par créneau (matin / après-midi / soir). */
  slots: Record<SlotKey, SlotLevel>;
  /** Conservé pour compat. API / base ; dérivé de `slots` à l’enregistrement. */
  preference?: SlotLevel;
}

function isSlotLevel(v: unknown): v is SlotLevel {
  return v === "available" || v === "preferred" || v === "unavailable" || v === "unset";
}

/** Normalise une entrée renvoyée par l’API (anciens booléens + preference jour). */
export function normalizeAvailabilityEntry(raw: {
  date: string;
  slots?: Record<string, unknown>;
  preference?: string;
}): AvailabilityEntry {
  const dayPref = isSlotLevel(raw.preference) ? raw.preference : "available";
  const s = raw.slots && typeof raw.slots === "object" ? raw.slots : {};
  const slots = {} as Record<SlotKey, SlotLevel>;
  for (const key of AVAILABILITY_SLOT_KEYS) {
    const v = s[key];
    if (isSlotLevel(v)) slots[key] = v;
    else if (typeof v === "boolean") slots[key] = v === false ? "unavailable" : dayPref;
    else slots[key] = dayPref;
  }
  return { date: raw.date, slots };
}

/** Valeur `preference` en base (colonne NOT NULL) : identique si les 3 créneaux sont pareils (hors tout « unset »). */
export function derivePreferenceForDb(slots: Record<SlotKey, SlotLevel>): Exclude<SlotLevel, "unset"> {
  const { morning: m, afternoon: a, evening: e } = slots;
  if (m === "unset" && a === "unset" && e === "unset") return "available";
  if (m === a && a === e && m !== "unset") return m;
  return "available";
}

export async function putAvailability(availability: AvailabilityEntry[]) {
  const cleaned = availability.filter(
    (e) => !AVAILABILITY_SLOT_KEYS.every((k) => e.slots[k] === "unset"),
  );
  const payload = cleaned.map((e) => ({
    date: e.date,
    slots: e.slots,
    preference: derivePreferenceForDb(e.slots),
  }));
  const res = await fetch(`${API_BASE}/availability`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: JSON.stringify({ availability: payload }),
  });
  if (!res.ok) throw new Error("Erreur enregistrement disponibilités");
  return res.json();
}

export type GlobalAvailabilityUser = {
  id: number;
  name: string;
  availability: AvailabilityEntry[];
};

export async function getAvailabilityGlobal() {
  const res = await fetch(`${API_BASE}/availability/global`, { headers: getAuthHeader() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur chargement des disponibilités");
  }
  return res.json() as Promise<{ users: GlobalAvailabilityUser[] }>;
}

export async function putAccount(name: string, password: string) {
  const res = await fetch(`${API_BASE}/account`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: JSON.stringify({ name, password }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur mise à jour compte");
  }
  return res.json() as Promise<{ ok: true; token: string; name: string; isAdmin?: boolean }>;
}

export function setAdminFlag(isAdmin: boolean) {
  localStorage.setItem(ADMIN_STORAGE_KEY, isAdmin ? "1" : "0");
}

export function isAdminUser(): boolean {
  return localStorage.getItem(ADMIN_STORAGE_KEY) === "1";
}

export type AdminUserVoteActivity = { id: string; title: string };

export type AdminUserVotes = {
  primary: AdminUserVoteActivity | null;
  secondaries: AdminUserVoteActivity[];
};

export type AdminActivityRequest = {
  id: number;
  userId: number;
  userName: string;
  title: string;
  description: string;
  link: string;
  image: string;
  minPeople: number;
  maxPeople: number | null;
  createdAt: string;
};

export type AdminUserAvailability = {
  date: string;
  slots: Record<string, unknown>;
  preference: string;
};

export type AdminUserRow = {
  id: number;
  name: string;
  isAdmin: boolean;
  votes: AdminUserVotes | null;
  availability: AdminUserAvailability[];
};

export async function getAdminUsers() {
  const res = await fetch(`${API_BASE}/admin/users`, { headers: getAuthHeader() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur chargement utilisateurs");
  }
  return res.json() as Promise<{ users: AdminUserRow[] }>;
}

export async function getAdminActivityRequests() {
  const res = await fetch(`${API_BASE}/admin/activity-requests`, { headers: getAuthHeader() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur chargement demandes d'activité");
  }
  return res.json() as Promise<{ requests: AdminActivityRequest[] }>;
}

export async function adminAcceptActivityRequest(requestId: number) {
  const res = await fetch(`${API_BASE}/admin/activity-requests/${requestId}/accept`, {
    method: "POST",
    headers: getAuthHeader(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur acceptation demande");
  }
  return res.json() as Promise<{ ok: true }>;
}

export async function adminDeleteActivityRequest(requestId: number) {
  const res = await fetch(`${API_BASE}/admin/activity-requests/${requestId}`, {
    method: "DELETE",
    headers: getAuthHeader(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur suppression demande");
  }
  return res.json() as Promise<{ ok: true }>;
}

export async function getAdminActivities() {
  const res = await fetch(`${API_BASE}/admin/activities`, { headers: getAuthHeader() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur chargement activités");
  }
  return res.json() as Promise<{ activities: Activity[] }>;
}

export async function adminPutActivities(activities: Activity[]) {
  const res = await fetch(`${API_BASE}/admin/activities`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: JSON.stringify({ activities }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur mise à jour activités");
  }
}

export async function adminDeleteUser(userId: number) {
  const res = await fetch(`${API_BASE}/admin/users/${userId}`, {
    method: "DELETE",
    headers: getAuthHeader(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur");
  }
}

export async function adminDeleteUserVotes(userId: number) {
  const res = await fetch(`${API_BASE}/admin/users/${userId}/votes`, {
    method: "DELETE",
    headers: getAuthHeader(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur");
  }
}

export async function adminPutUserVotes(
  userId: number,
  payload: { primaryActivityId: string | null; secondaryActivityIds: string[] },
) {
  const res = await fetch(`${API_BASE}/admin/users/${userId}/votes`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: JSON.stringify({
      primaryActivityId: payload.primaryActivityId,
      secondaryActivityIds: payload.secondaryActivityIds,
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur");
  }
}

export async function adminDeleteUserPrimaryVote(userId: number) {
  const res = await fetch(`${API_BASE}/admin/users/${userId}/votes/primary`, {
    method: "DELETE",
    headers: getAuthHeader(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur");
  }
}

export async function adminDeleteUserSecondaryVote(userId: number, activityId: string) {
  const res = await fetch(
    `${API_BASE}/admin/users/${userId}/votes/secondary/${encodeURIComponent(activityId)}`,
    {
      method: "DELETE",
      headers: getAuthHeader(),
    },
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur");
  }
}

export async function adminDeleteUserAvailability(userId: number) {
  const res = await fetch(`${API_BASE}/admin/users/${userId}/availability`, {
    method: "DELETE",
    headers: getAuthHeader(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur");
  }
}

export async function adminDeleteUserAvailabilityDate(userId: number, date: string) {
  const res = await fetch(
    `${API_BASE}/admin/users/${userId}/availability/${encodeURIComponent(date)}`,
    {
      method: "DELETE",
      headers: getAuthHeader(),
    },
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur");
  }
}

export async function deleteAccount() {
  const res = await fetch(`${API_BASE}/account`, {
    method: "DELETE",
    headers: getAuthHeader(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Erreur suppression du compte");
  }
  return res.json() as Promise<{ ok: true }>;
}

export function isAuthenticated(): boolean {
  return !!localStorage.getItem("tact_token");
}

export async function logout(): Promise<void> {
  const token = localStorage.getItem("tact_token");
  if (token) {
    await fetch(`${API_BASE}/auth/logout`, {
      method: "POST",
      headers: { ...getAuthHeader() },
    }).catch(() => {
      // Ignore network/server logout errors and clear local state anyway.
    });
  }
  localStorage.removeItem("tact_token");
  localStorage.removeItem("tact_name");
  localStorage.removeItem("tact_password");
  localStorage.removeItem(ADMIN_STORAGE_KEY);
}
