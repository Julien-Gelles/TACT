import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import styled from "styled-components";
import {
  adminAcceptActivityRequest,
  adminDeleteActivityRequest,
  adminDeleteUser,
  adminDeleteUserAvailability,
  adminDeleteUserAvailabilityDate,
  adminDeleteUserVotes,
  adminPutActivities,
  adminPutUserVotes,
  getAdminActivities,
  getAdminActivityRequests,
  getAdminUsers,
  type Activity,
  type AdminActivityRequest,
  type AdminUserRow,
} from "../api";
import { formatActivityPeopleLabel } from "../utils/activityPeople";

/** Limite par fichier image (alignée avec le serveur). */
const MAX_ACTIVITY_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_ACTIVITY_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

const PREF_LABELS: Record<string, string> = {
  available: "Disponible",
  preferred: "Préféré",
  unavailable: "Pas dispo",
};

const SLOT_LABELS: Record<string, string> = {
  morning: "Matin",
  afternoon: "Après-midi",
  evening: "Soir",
};

function formatSlots(slots: Record<string, unknown> | undefined) {
  if (!slots) return "—";
  const keys = ["morning", "afternoon", "evening"] as const;
  const parts: string[] = [];
  for (const k of keys) {
    const v = slots[k];
    if (v === "available" || v === "preferred" || v === "unavailable") {
      parts.push(`${SLOT_LABELS[k]}: ${PREF_LABELS[v] ?? v}`);
    } else if (v === "unset") {
      parts.push(`${SLOT_LABELS[k]}: sans info`);
    } else if (typeof v === "boolean" && v !== false) {
      parts.push(SLOT_LABELS[k]);
    }
  }
  return parts.length ? parts.join(" · ") : "—";
}

function cloneAdminUsers(list: AdminUserRow[]): AdminUserRow[] {
  return JSON.parse(JSON.stringify(list)) as AdminUserRow[];
}

function cloneActivities(list: Activity[]): Activity[] {
  return JSON.parse(JSON.stringify(list)) as Activity[];
}

function voteSnapshot(u: AdminUserRow): string {
  if (!u.votes) return "none";
  return JSON.stringify({
    p: u.votes.primary?.id ?? null,
    s: u.votes.secondaries.map((x) => x.id),
  });
}

function makeActivityId() {
  return `activity-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function usersDraftSnapshot(users: AdminUserRow[]): string {
  const normalized = [...users]
    .map((u) => ({
      id: u.id,
      name: u.name,
      isAdmin: u.isAdmin,
      votes: u.votes
        ? {
            primary: u.votes.primary?.id ?? null,
            secondaries: u.votes.secondaries.map((s) => s.id),
          }
        : null,
      availability: [...u.availability]
        .map((a) => ({
          date: a.date,
          preference: a.preference,
          slots: a.slots,
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .sort((a, b) => a.id - b.id);
  return JSON.stringify(normalized);
}

function activitiesDraftSnapshot(list: Activity[]): string {
  const normalized = [...list]
    .map((a) => ({
      id: a.id,
      image: a.image ?? "",
      title: a.title ?? "",
      description: a.description ?? "",
      link: a.link ?? "",
      minPeople: a.minPeople ?? 1,
      maxPeople: a.maxPeople ?? null,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify(normalized);
}

function singleActivitySnapshot(a: Activity): string {
  return JSON.stringify({
    id: a.id,
    image: a.image ?? "",
    title: a.title ?? "",
    description: a.description ?? "",
    link: a.link ?? "",
    minPeople: a.minPeople ?? 1,
    maxPeople: a.maxPeople ?? null,
  });
}

async function syncUsersDraftToServer(baseline: AdminUserRow[], draft: AdminUserRow[]) {
  const draftById = new Map(draft.map((u) => [u.id, u]));
  for (const b of baseline) {
    if (!draftById.has(b.id)) await adminDeleteUser(b.id);
  }
  for (const b of baseline) {
    const d = draftById.get(b.id);
    if (!d) continue;
    if (voteSnapshot(b) !== voteSnapshot(d)) {
      if (!d.votes) {
        await adminDeleteUserVotes(b.id);
      } else {
        await adminPutUserVotes(d.id, {
          primaryActivityId: d.votes.primary?.id ?? null,
          secondaryActivityIds: d.votes.secondaries.map((s) => s.id),
        });
      }
    }
    const dDates = new Set(d.availability.map((a) => a.date));
    if (b.availability.length > 0 && d.availability.length === 0) {
      await adminDeleteUserAvailability(b.id);
    } else {
      for (const dt of b.availability) {
        if (!dDates.has(dt.date)) await adminDeleteUserAvailabilityDate(b.id, dt.date);
      }
    }
  }
}

const Wrap = styled.div`
  max-width: 100%;
`;
const SectionTitleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 0.35rem;
`;
const SectionTitle = styled.h2`
  margin: 0;
`;
const TitleActions = styled.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;
`;
const ActionBarBtn = styled.button`
  font-size: 0.85rem;
  padding: 0.45rem 0.85rem;
  border-radius: 8px;
  border: 1px solid #666;
  background: #333;
  color: rgba(255, 255, 255, 0.92);
  cursor: pointer;
  &:hover:not(:disabled) {
    background: #404040;
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;
const ValidateBtn = styled(ActionBarBtn)`
  border-color: #2e7d32;
  background: rgba(46, 125, 50, 0.25);
  color: #c8e6c9;
  &:hover:not(:disabled) {
    background: rgba(46, 125, 50, 0.45);
  }
`;
const ScrollTable = styled.div`
  overflow-x: auto;
  margin-top: 1rem;
  border: 1px solid #444;
  border-radius: 10px;
`;
const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
  min-width: 880px;
`;
const Th = styled.th`
  text-align: left;
  padding: 0.65rem 0.75rem;
  border-bottom: 1px solid #444;
  background: #252525;
  color: rgba(255, 255, 255, 0.9);
  vertical-align: top;
`;
const Td = styled.td`
  padding: 0.65rem 0.75rem;
  border-bottom: 1px solid #333;
  vertical-align: top;
  color: rgba(255, 255, 255, 0.88);
`;
const UserNameRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 0.2rem;
`;
const UserName = styled.strong`
  line-height: 1.3;
`;
const AdminBadge = styled.span`
  flex-shrink: 0;
  font-size: 0.7rem;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  background: rgba(83, 91, 242, 0.35);
  border: 1px solid #535bf2;
  color: #d0d0ff;
`;
const YouBadge = styled.span`
  flex-shrink: 0;
  font-size: 0.7rem;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  background: rgba(46, 125, 50, 0.3);
  border: 1px solid #2e7d32;
  color: #c8e6c9;
`;
const Muted = styled.span`
  color: rgba(255, 255, 255, 0.45);
  font-size: 0.82rem;
`;
const VoteLine = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 0.5rem;
  margin-bottom: 0.4rem;
  &:last-of-type {
    margin-bottom: 0;
  }
`;
const SmallBtn = styled.button`
  font-size: 0.72rem;
  padding: 0.2rem 0.45rem;
  border: 1px solid #e57373;
  color: #ffbdbd;
  background: transparent;
  border-radius: 6px;
  line-height: 1.2;
  &:hover:not(:disabled) {
    background: #4a1f1f;
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;
const BulkBtn = styled.button`
  font-size: 0.75rem;
  padding: 0.35rem 0.55rem;
  margin-top: 0.5rem;
  border: 1px solid #c62828;
  color: #ffcdd2;
  background: rgba(198, 40, 40, 0.2);
  border-radius: 6px;
  &:hover:not(:disabled) {
    background: rgba(198, 40, 40, 0.45);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;
const RestoreBtn = styled(SmallBtn)`
  border-color: #4caf50;
  color: #c8e6c9;
  &:hover:not(:disabled) {
    background: rgba(46, 125, 50, 0.35);
  }
`;
const NeutralBtn = styled(SmallBtn)`
  border-color: #666;
  color: rgba(255, 255, 255, 0.9);
  &:hover:not(:disabled) {
    background: #3a3a3a;
  }
`;
const DispoRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 0.5rem;
  margin-bottom: 0.35rem;
  &:last-of-type {
    margin-bottom: 0;
  }
`;
const UserActions = styled.div`
  margin-top: 0.5rem;
`;
const PendingRow = styled.tr`
  opacity: 0.5;
  filter: grayscale(1);
`;
const PendingText = styled.span`
  color: rgba(255, 255, 255, 0.62);
`;
const TabRow = styled.div`
  display: flex;
  margin: 1rem 0 1.25rem;
  border-radius: 10px;
  padding: 3px;
  background: #252525;
  border: 1px solid #444;
`;

const TabBtn = styled.button<{ $active: boolean }>`
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.55rem 0.75rem;
  font-size: 0.9rem;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  transition:
    background 0.15s,
    color 0.15s;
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

const TabBadge = styled.span`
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
const ImagePicker = styled.label`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 90px;
  height: 60px;
  border: 1px dashed #777;
  border-radius: 8px;
  overflow: hidden;
  cursor: pointer;
  background: #232323;
`;
const ImageThumb = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
`;
const HiddenInput = styled.input`
  display: none;
`;
const TextInput = styled.input`
  width: 100%;
  background: #1f1f1f;
  color: rgba(255, 255, 255, 0.92);
  border: 1px solid #555;
  border-radius: 6px;
  padding: 0.4rem 0.5rem;
`;
const InputCounterWrap = styled.div`
  position: relative;
`;
const TextArea = styled.textarea`
  width: 100%;
  min-height: 56px;
  resize: vertical;
  background: #1f1f1f;
  color: rgba(255, 255, 255, 0.92);
  border: 1px solid #555;
  border-radius: 6px;
  padding: 0.4rem 0.5rem;
`;
const TextAreaCounterWrap = styled.div`
  position: relative;
`;
const CharsLeft = styled.span`
  position: absolute;
  right: 0.5rem;
  top: 50%;
  transform: translateY(-50%);
  font-size: 0.72rem;
  color: rgba(255, 255, 255, 0.6);
  pointer-events: none;
`;
const TextareaCharsLeft = styled(CharsLeft)`
  top: auto;
  bottom: 0.4rem;
  transform: none;
`;
const AddRowCell = styled.td`
  padding: 0.4rem 0.6rem;
  border-bottom: 1px solid #333;
`;
const AddRowBtn = styled.button`
  width: 100%;
  min-height: 2.25rem;
  border-radius: 8px;
  border: 1px solid #666;
  background: #2f2f2f;
  color: rgba(255, 255, 255, 0.9);
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1.2;
  cursor: pointer;
  &:hover:not(:disabled) {
    background: #3a3a3a;
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const AdminPeopleCell = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  align-items: flex-start;
  max-width: 12rem;
`;
const AdminPeopleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
`;
const AdminNumInput = styled(TextInput)`
  width: 3.5rem;
  padding: 0.3rem 0.35rem;
  font-size: 0.82rem;
`;
const AdminCheckLabel = styled.label`
  display: flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.78rem;
  color: rgba(255, 255, 255, 0.75);
  cursor: pointer;
  user-select: none;
`;

const ACTIVITY_TITLE_MAX = 50;
const ACTIVITY_DESCRIPTION_MAX = 300;
const ACTIVITY_LINK_MAX = 100;

type AdminTabId = "users" | "activities" | "requests";

export const Admin = () => {
  const [tab, setTab] = useState<AdminTabId>("users");
  const [baselineUsers, setBaselineUsers] = useState<AdminUserRow[]>([]);
  const [draftUsers, setDraftUsers] = useState<AdminUserRow[]>([]);
  const [baselineActivities, setBaselineActivities] = useState<Activity[]>([]);
  const [draftActivities, setDraftActivities] = useState<Activity[]>([]);
  const [activityRequests, setActivityRequests] = useState<AdminActivityRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [usersBusy, setUsersBusy] = useState(false);
  const [usersDirty, setUsersDirty] = useState(false);
  const [activitiesBusy, setActivitiesBusy] = useState(false);
  const [activitiesDirty, setActivitiesDirty] = useState(false);
  const [requestsBusy, setRequestsBusy] = useState(false);
  const [activityAddedTick, setActivityAddedTick] = useState(0);
  const currentUserName = localStorage.getItem("tact_name");

  const loadAll = useCallback(async () => {
    const [{ users }, { activities }, { requests }] = await Promise.all([
      getAdminUsers(),
      getAdminActivities(),
      getAdminActivityRequests(),
    ]);
    const uc = cloneAdminUsers(users);
    const ac = cloneActivities(activities);
    setBaselineUsers(uc);
    setDraftUsers(cloneAdminUsers(uc));
    setUsersDirty(false);
    setBaselineActivities(ac);
    setDraftActivities(cloneActivities(ac));
    setActivitiesDirty(false);
    setActivityRequests(requests);
    window.dispatchEvent(new Event("admin:pending-requests-updated"));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await loadAll();
      } catch (e) {
        if (!cancelled) toast.error(e instanceof Error ? e.message : "Erreur");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

  useEffect(() => {
    setUsersDirty(usersDraftSnapshot(draftUsers) !== usersDraftSnapshot(baselineUsers));
  }, [baselineUsers, draftUsers]);

  useEffect(() => {
    setActivitiesDirty(
      activitiesDraftSnapshot(draftActivities) !== activitiesDraftSnapshot(baselineActivities),
    );
  }, [baselineActivities, draftActivities]);

  useEffect(() => {
    if (activityAddedTick === 0) return;
    const node = document.getElementById("activities-add-row-btn");
    if (node) {
      node.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activityAddedTick]);

  const cancelUsersDraft = () => {
    setDraftUsers(cloneAdminUsers(baselineUsers));
    setUsersDirty(false);
  };

  const validateUsersDraft = async () => {
    setUsersBusy(true);
    try {
      await syncUsersDraftToServer(baselineUsers, draftUsers);
      toast.success("Utilisateurs enregistrés.");
      window.dispatchEvent(new Event("votes:updated"));
      const { users } = await getAdminUsers();
      const uc = cloneAdminUsers(users);
      setBaselineUsers(uc);
      setDraftUsers(cloneAdminUsers(uc));
      setUsersDirty(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur");
      const { users } = await getAdminUsers();
      const uc = cloneAdminUsers(users);
      setBaselineUsers(uc);
      setDraftUsers(cloneAdminUsers(uc));
      setUsersDirty(false);
    } finally {
      setUsersBusy(false);
    }
  };

  const cancelActivitiesDraft = () => {
    setDraftActivities(cloneActivities(baselineActivities));
    setActivitiesDirty(false);
  };

  const validateActivitiesDraft = async () => {
    setActivitiesBusy(true);
    try {
      await adminPutActivities(draftActivities);
      toast.success("Activités enregistrées.");
      window.dispatchEvent(new Event("votes:updated"));
      const { activities } = await getAdminActivities();
      const ac = cloneActivities(activities);
      setBaselineActivities(ac);
      setDraftActivities(cloneActivities(ac));
      setActivitiesDirty(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur");
      const { activities } = await getAdminActivities();
      const ac = cloneActivities(activities);
      setBaselineActivities(ac);
      setDraftActivities(cloneActivities(ac));
      setActivitiesDirty(false);
    } finally {
      setActivitiesBusy(false);
    }
  };

  const updateUserDraft = (userId: number, fn: (u: AdminUserRow) => AdminUserRow) => {
    setDraftUsers((prev) => prev.map((u) => (u.id === userId ? fn(cloneAdminUsers([u])[0]) : u)));
    setUsersDirty(true);
  };
  const removeUserFromDraft = (userId: number) => {
    setDraftUsers((prev) => prev.filter((u) => u.id !== userId));
    setUsersDirty(true);
  };
  const restoreUserInDraft = (userId: number) => {
    const base = baselineUsers.find((u) => u.id === userId);
    if (!base) return;
    setDraftUsers((prev) => {
      if (prev.some((u) => u.id === userId)) return prev;
      const baselineIndex = baselineUsers.findIndex((u) => u.id === userId);
      const copy = cloneAdminUsers([base])[0];
      if (baselineIndex < 0) return [...prev, copy];
      // Repositionne à l'index d'origine parmi les lignes présentes.
      let insertAt = prev.length;
      for (let i = 0; i < prev.length; i += 1) {
        const candidateBaseIndex = baselineUsers.findIndex((u) => u.id === prev[i].id);
        if (candidateBaseIndex > baselineIndex) {
          insertAt = i;
          break;
        }
      }
      return [...prev.slice(0, insertAt), copy, ...prev.slice(insertAt)];
    });
    setUsersDirty(true);
  };

  const updateActivityDraft = (activityId: string, patch: Partial<Activity>) => {
    setDraftActivities((prev) => prev.map((a) => (a.id === activityId ? { ...a, ...patch } : a)));
    setActivitiesDirty(true);
  };
  const removeActivityFromDraft = (activityId: string) => {
    setDraftActivities((prev) => prev.filter((a) => a.id !== activityId));
    setActivitiesDirty(true);
  };
  const restoreActivityInDraft = (activityId: string) => {
    const base = baselineActivities.find((a) => a.id === activityId);
    if (!base) return;
    setDraftActivities((prev) => {
      if (prev.some((a) => a.id === activityId)) return prev;
      const baselineIndex = baselineActivities.findIndex((a) => a.id === activityId);
      const copy = cloneActivities([base])[0];
      if (baselineIndex < 0) return [...prev, copy];
      // Repositionne à l'index d'origine parmi les lignes présentes.
      let insertAt = prev.length;
      for (let i = 0; i < prev.length; i += 1) {
        const candidateBaseIndex = baselineActivities.findIndex((a) => a.id === prev[i].id);
        if (candidateBaseIndex > baselineIndex) {
          insertAt = i;
          break;
        }
      }
      return [...prev.slice(0, insertAt), copy, ...prev.slice(insertAt)];
    });
    setActivitiesDirty(true);
  };
  const revertActivityRowDraft = (activityId: string) => {
    const base = baselineActivities.find((a) => a.id === activityId);
    if (!base) {
      setDraftActivities((prev) => prev.filter((a) => a.id !== activityId));
      setActivitiesDirty(true);
      return;
    }
    setDraftActivities((prev) =>
      prev.map((a) => (a.id === activityId ? cloneActivities([base])[0] : a)),
    );
    setActivitiesDirty(true);
  };
  const addActivityDraft = () => {
    setDraftActivities((prev) => [
      ...prev,
      { id: makeActivityId(), image: "", title: "", description: "", link: "", minPeople: 1 },
    ]);
    setActivityAddedTick((x) => x + 1);
    setActivitiesDirty(true);
  };
  const onSelectActivityImage = (
    activityId: string,
    file: File | null,
    fileInput: HTMLInputElement | null,
  ) => {
    if (!file) return;
    if (!ALLOWED_ACTIVITY_IMAGE_TYPES.has(file.type)) {
      toast.error("Format d’image non pris en charge. Utilisez JPEG, PNG, GIF ou WebP.");
      if (fileInput) fileInput.value = "";
      return;
    }
    if (file.size > MAX_ACTIVITY_IMAGE_BYTES) {
      toast.error("Image trop volumineuse (maximum 2 Mo).");
      if (fileInput) fileInput.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const data = typeof reader.result === "string" ? reader.result : "";
      updateActivityDraft(activityId, { image: data });
    };
    reader.onerror = () => {
      toast.error("Impossible de lire ce fichier image.");
      if (fileInput) fileInput.value = "";
    };
    reader.readAsDataURL(file);
  };

  const acceptActivityRequest = async (requestId: number) => {
    setRequestsBusy(true);
    try {
      await adminAcceptActivityRequest(requestId);
      toast.success("Demande acceptée : activité ajoutée.");
      window.dispatchEvent(new Event("votes:updated"));
      await loadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur");
    } finally {
      setRequestsBusy(false);
    }
  };

  const deleteActivityRequest = async (requestId: number) => {
    setRequestsBusy(true);
    try {
      await adminDeleteActivityRequest(requestId);
      toast.success("Demande supprimée.");
      await loadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur");
    } finally {
      setRequestsBusy(false);
    }
  };

  if (loading) return <p>Chargement…</p>;

  const usersById = new Map(draftUsers.map((u) => [u.id, u]));
  const usersToRender = [
    ...draftUsers.map((u) => ({ user: u, pendingDelete: false })),
    ...baselineUsers.filter((u) => !usersById.has(u.id)).map((u) => ({ user: u, pendingDelete: true })),
  ];
  const activitiesById = new Map(draftActivities.map((a) => [a.id, a]));
  const activitiesToRender = [
    ...draftActivities.map((a) => ({ activity: a, pendingDelete: false })),
    ...baselineActivities
      .filter((a) => !activitiesById.has(a.id))
      .map((a) => ({ activity: a, pendingDelete: true })),
  ];

  const pendingRequestsCount = activityRequests.length;

  return (
    <Wrap>
      <h1 style={{ margin: 0 }}>Administration</h1>

      <TabRow role="tablist" aria-label="Sections administration">
        <TabBtn
          type="button"
          role="tab"
          aria-selected={tab === "users"}
          $active={tab === "users"}
          onClick={() => setTab("users")}
        >
          Utilisateurs
        </TabBtn>
        <TabBtn
          type="button"
          role="tab"
          aria-selected={tab === "activities"}
          $active={tab === "activities"}
          onClick={() => setTab("activities")}
        >
          Activités
        </TabBtn>
        <TabBtn
          type="button"
          role="tab"
          aria-selected={tab === "requests"}
          $active={tab === "requests"}
          onClick={() => setTab("requests")}
        >
          Demandes
          {pendingRequestsCount > 0 && (
            <TabBadge aria-hidden>{pendingRequestsCount}</TabBadge>
          )}
        </TabBtn>
      </TabRow>

      {tab === "users" && (
        <>
      <SectionTitleRow>
        <SectionTitle>Utilisateurs</SectionTitle>
        {usersDirty && (
          <TitleActions>
            <ActionBarBtn type="button" disabled={usersBusy} onClick={cancelUsersDraft}>
              Annuler
            </ActionBarBtn>
            <ValidateBtn type="button" disabled={usersBusy} onClick={() => void validateUsersDraft()}>
              Valider
            </ValidateBtn>
          </TitleActions>
        )}
      </SectionTitleRow>
      <p>
        Les actions dans le tableau modifient un <strong>brouillon</strong> : utilisez <strong>Valider</strong> pour
        les appliquer, ou <strong>Annuler</strong> pour les abandonner.
      </p>
      <ScrollTable>
        <Table>
          <thead>
            <tr>
              <Th>Utilisateur</Th>
              <Th>Votes</Th>
              <Th>Disponibilités</Th>
            </tr>
          </thead>
          <tbody>
            {usersToRender.map(({ user: u, pendingDelete }) => {
              const Row = pendingDelete ? PendingRow : "tr";
              const base = baselineUsers.find((x) => x.id === u.id);
              const isCurrentUser = currentUserName != null && u.name === currentUserName;
              const hasVoteContent = u.votes && (u.votes.primary || u.votes.secondaries.length > 0);
              const currentVoteIds = new Set<string>([
                ...(u.votes?.primary ? [u.votes.primary.id] : []),
                ...(u.votes?.secondaries.map((s) => s.id) ?? []),
              ]);
              const removedPrimary =
                !pendingDelete && base?.votes?.primary && !currentVoteIds.has(base.votes.primary.id) ? base.votes.primary : null;
              const removedSecondaries =
                !pendingDelete && base?.votes ? base.votes.secondaries.filter((s) => !currentVoteIds.has(s.id)) : [];
              const currentDispoDates = new Set(u.availability.map((a) => a.date));
              const removedDispos =
                !pendingDelete && base ? base.availability.filter((a) => !currentDispoDates.has(a.date)) : [];
              return (
                <Row key={u.id}>
                  <Td>
                    <UserNameRow>
                      <UserName>{u.name}</UserName>
                      {isCurrentUser && <YouBadge>vous</YouBadge>}
                      {u.isAdmin && <AdminBadge>admin</AdminBadge>}
                    </UserNameRow>
                    {pendingDelete ? (
                      <UserActions>
                        <PendingText>Suppression utilisateur en attente</PendingText>{" "}
                        <RestoreBtn type="button" disabled={usersBusy} onClick={() => restoreUserInDraft(u.id)}>
                          Rétablir
                        </RestoreBtn>
                      </UserActions>
                    ) : (
                      <UserActions>
                        {!isCurrentUser && (
                          <SmallBtn type="button" disabled={usersBusy} onClick={() => removeUserFromDraft(u.id)}>
                            Supprimer l&apos;utilisateur
                          </SmallBtn>
                        )}
                      </UserActions>
                    )}
                  </Td>
                  <Td>
                    {!u.votes && <Muted>Aucun vote</Muted>}
                    {u.votes && !hasVoteContent && <Muted>Aucun vote</Muted>}
                    {u.votes && hasVoteContent && (
                      <>
                        {u.votes.primary && (
                          <VoteLine>
                            <span>
                              ★ Primaire : <strong>{u.votes.primary.title}</strong>
                            </span>
                            {!pendingDelete && (
                              <SmallBtn
                                type="button"
                                disabled={usersBusy}
                                onClick={() =>
                                  updateUserDraft(u.id, (row) => {
                                    if (!row.votes?.primary) return row;
                                    const [firstSec, ...restSec] = row.votes.secondaries;
                                    return {
                                      ...row,
                                      votes: firstSec
                                        ? { primary: firstSec, secondaries: restSec }
                                        : { ...row.votes, primary: null },
                                    };
                                  })
                                }
                              >
                                Retirer
                              </SmallBtn>
                            )}
                          </VoteLine>
                        )}
                        {u.votes.secondaries.map((s) => (
                          <VoteLine key={s.id}>
                            <span>
                              ✓ Secondaire : <strong>{s.title}</strong>
                            </span>
                            {!pendingDelete && (
                              <SmallBtn
                                type="button"
                                disabled={usersBusy}
                                onClick={() =>
                                  updateUserDraft(u.id, (row) =>
                                    !row.votes
                                      ? row
                                      : {
                                          ...row,
                                          votes: {
                                            ...row.votes,
                                            secondaries: row.votes.secondaries.filter((x) => x.id !== s.id),
                                          },
                                        },
                                  )
                                }
                              >
                                Retirer
                              </SmallBtn>
                            )}
                          </VoteLine>
                        ))}
                      </>
                    )}
                    {u.votes && hasVoteContent && !pendingDelete && (
                      <BulkBtn type="button" disabled={usersBusy} onClick={() => updateUserDraft(u.id, (row) => ({ ...row, votes: null }))}>
                        Tout retirer (votes)
                      </BulkBtn>
                    )}
                    {removedPrimary && (
                      <VoteLine>
                        <PendingText>
                          ★ Primaire : <strong>{removedPrimary.title}</strong> (supprimé en attente)
                        </PendingText>
                        <RestoreBtn
                          type="button"
                          disabled={usersBusy}
                          onClick={() =>
                            updateUserDraft(u.id, (row) => {
                              if (!base?.votes?.primary) return row;
                              const currentPrimary = row.votes?.primary ?? null;
                              const currentSecondaries = row.votes?.secondaries ?? [];
                              const mergedSecondaries = currentPrimary
                                ? [currentPrimary, ...currentSecondaries]
                                : currentSecondaries;
                              const dedupSecondaries = mergedSecondaries.filter(
                                (s, i, arr) =>
                                  s.id !== base.votes!.primary!.id &&
                                  arr.findIndex((x) => x.id === s.id) === i,
                              );
                              return {
                                ...row,
                                votes: {
                                  primary: base.votes.primary,
                                  secondaries: dedupSecondaries,
                                },
                              };
                            })
                          }
                        >
                          Rétablir
                        </RestoreBtn>
                      </VoteLine>
                    )}
                    {removedSecondaries.map((s) => (
                      <VoteLine key={`removed-sec-${u.id}-${s.id}`}>
                        <PendingText>
                          ✓ Secondaire : <strong>{s.title}</strong> (supprimé en attente)
                        </PendingText>
                        <RestoreBtn
                          type="button"
                          disabled={usersBusy}
                          onClick={() =>
                            updateUserDraft(u.id, (row) => {
                              if (!row.votes || !base?.votes) return row;
                              const currentIds = new Set(row.votes.secondaries.map((x) => x.id));
                              const orderedSecondaries = base.votes.secondaries
                                .filter((x) => x.id === s.id || currentIds.has(x.id))
                                .filter((x, i, arr) => arr.findIndex((y) => y.id === x.id) === i);
                              return {
                                ...row,
                                votes: {
                                  ...row.votes,
                                  secondaries: orderedSecondaries,
                                },
                              };
                            })
                          }
                        >
                          Rétablir
                        </RestoreBtn>
                      </VoteLine>
                    ))}
                  </Td>
                  <Td>
                    {u.availability.length === 0 && <Muted>Aucune dispo</Muted>}
                    {u.availability.map((a) => (
                      <DispoRow key={a.date}>
                        <span>
                          <strong>{a.date}</strong> — {PREF_LABELS[a.preference] ?? a.preference} — {formatSlots(a.slots)}
                        </span>
                        {!pendingDelete && (
                          <SmallBtn
                            type="button"
                            disabled={usersBusy}
                            onClick={() =>
                              updateUserDraft(u.id, (row) => ({
                                ...row,
                                availability: row.availability.filter((x) => x.date !== a.date),
                              }))
                            }
                          >
                            Retirer
                          </SmallBtn>
                        )}
                      </DispoRow>
                    ))}
                    {u.availability.length > 0 && !pendingDelete && (
                      <BulkBtn type="button" disabled={usersBusy} onClick={() => updateUserDraft(u.id, (row) => ({ ...row, availability: [] }))}>
                        Tout retirer (dispos)
                      </BulkBtn>
                    )}
                    {removedDispos.map((a) => (
                      <DispoRow key={`removed-dispo-${u.id}-${a.date}`}>
                        <PendingText>
                          <strong>{a.date}</strong> — {PREF_LABELS[a.preference] ?? a.preference} — {formatSlots(a.slots)} (supprimé en
                          attente)
                        </PendingText>
                        <RestoreBtn
                          type="button"
                          disabled={usersBusy}
                          onClick={() =>
                            updateUserDraft(u.id, (row) => {
                              const next = [...row.availability, a];
                              next.sort((x, y) => x.date.localeCompare(y.date));
                              return { ...row, availability: next };
                            })
                          }
                        >
                          Rétablir
                        </RestoreBtn>
                      </DispoRow>
                    ))}
                  </Td>
                </Row>
              );
            })}
          </tbody>
        </Table>
      </ScrollTable>
        </>
      )}

      {tab === "activities" && (
        <>
      <SectionTitleRow>
        <SectionTitle>Activités</SectionTitle>
        <TitleActions>
          {activitiesDirty && (
            <>
              <ActionBarBtn type="button" disabled={activitiesBusy} onClick={cancelActivitiesDraft}>
                Annuler
              </ActionBarBtn>
              <ValidateBtn type="button" disabled={activitiesBusy} onClick={() => void validateActivitiesDraft()}>
                Valider
              </ValidateBtn>
            </>
          )}
        </TitleActions>
      </SectionTitleRow>
      <p>
        Modification locale des activités (photo, titre, description, lien, effectif), puis validation groupée. Formats
        image: JPEG/PNG/GIF/WebP, taille max 2 Mo.
      </p>
      <ScrollTable>
        <Table>
          <thead>
            <tr>
              <Th>Photo</Th>
              <Th>Titre</Th>
              <Th>Description</Th>
              <Th>Personnes</Th>
              <Th>Lien</Th>
              <Th>Action</Th>
            </tr>
          </thead>
          <tbody>
            {activitiesToRender.map(({ activity: a, pendingDelete }) => {
              const Row = pendingDelete ? PendingRow : "tr";
              const baseActivity = baselineActivities.find((x) => x.id === a.id);
              const isActivityRowChanged = !pendingDelete
                ? !baseActivity || singleActivitySnapshot(baseActivity) !== singleActivitySnapshot(a)
                : false;
              const minP = a.minPeople ?? 1;
              const hasPeopleRange = a.maxPeople != null && a.maxPeople > minP;
              return (
                <Row key={a.id} id={`activity-row-${a.id}`}>
                  <Td>
                    {pendingDelete ? (
                      <PendingText>Photo supprimée en attente</PendingText>
                    ) : (
                      <>
                        <ImagePicker
                          htmlFor={`activity-image-${a.id}`}
                          title="Formats: JPEG, PNG, GIF, WebP. Taille max: 2 Mo."
                        >
                          {a.image ? <ImageThumb src={a.image} alt={a.title || "Photo activité"} /> : <Muted>Choisir</Muted>}
                        </ImagePicker>
                        <HiddenInput
                          id={`activity-image-${a.id}`}
                          type="file"
                          accept="image/jpeg,image/png,image/gif,image/webp"
                          disabled={activitiesBusy}
                          onChange={(e) =>
                            onSelectActivityImage(a.id, e.currentTarget.files?.[0] ?? null, e.currentTarget)
                          }
                        />
                      </>
                    )}
                  </Td>
                  <Td>
                    {pendingDelete ? (
                      <PendingText>{a.title || "Sans titre"} (supprimé en attente)</PendingText>
                    ) : (
                      <InputCounterWrap>
                        <TextInput
                          value={a.title ?? ""}
                          disabled={activitiesBusy}
                          onChange={(e) => updateActivityDraft(a.id, { title: e.currentTarget.value })}
                          placeholder="Titre"
                          maxLength={ACTIVITY_TITLE_MAX}
                        />
                        {ACTIVITY_TITLE_MAX - (a.title?.length ?? 0) <= Math.ceil(ACTIVITY_TITLE_MAX * 0.2) && (
                          <CharsLeft>{ACTIVITY_TITLE_MAX - (a.title?.length ?? 0)}</CharsLeft>
                        )}
                      </InputCounterWrap>
                    )}
                  </Td>
                  <Td>
                    {pendingDelete ? (
                      <PendingText>{a.description || "—"} (supprimé en attente)</PendingText>
                    ) : (
                      <TextAreaCounterWrap>
                        <TextArea
                          value={a.description ?? ""}
                          disabled={activitiesBusy}
                          onChange={(e) => updateActivityDraft(a.id, { description: e.currentTarget.value })}
                          placeholder="Description"
                          maxLength={ACTIVITY_DESCRIPTION_MAX}
                        />
                        {ACTIVITY_DESCRIPTION_MAX - (a.description?.length ?? 0) <= Math.ceil(ACTIVITY_DESCRIPTION_MAX * 0.2) && (
                          <TextareaCharsLeft>{ACTIVITY_DESCRIPTION_MAX - (a.description?.length ?? 0)}</TextareaCharsLeft>
                        )}
                      </TextAreaCounterWrap>
                    )}
                  </Td>
                  <Td>
                    {pendingDelete ? (
                      <PendingText>
                        {formatActivityPeopleLabel(a.minPeople ?? 1, a.maxPeople ?? null) ?? "—"}
                      </PendingText>
                    ) : (
                      <AdminPeopleCell>
                        <AdminPeopleRow>
                          <AdminNumInput
                            type="number"
                            min={1}
                            max={500}
                            value={minP}
                            onChange={(e) => {
                              const v = parseInt(e.currentTarget.value, 10);
                              const nextMin = Number.isInteger(v) ? Math.min(500, Math.max(1, v)) : 1;
                              const patch: Partial<Activity> = { minPeople: nextMin };
                              if (a.maxPeople != null && a.maxPeople < nextMin) patch.maxPeople = nextMin;
                              updateActivityDraft(a.id, patch);
                            }}
                            aria-label="Effectif min."
                          />
                          <AdminCheckLabel>
                            <input
                              type="checkbox"
                              checked={hasPeopleRange}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  updateActivityDraft(a.id, {
                                    maxPeople: Math.max(minP + 1, a.maxPeople ?? minP + 1),
                                  });
                                } else {
                                  updateActivityDraft(a.id, { maxPeople: undefined });
                                }
                              }}
                            />
                            Plage
                          </AdminCheckLabel>
                        </AdminPeopleRow>
                        {hasPeopleRange && (
                          <AdminPeopleRow>
                            <span style={{ fontSize: "0.78rem", color: "rgba(255,255,255,0.55)" }}>à</span>
                            <AdminNumInput
                              type="number"
                              min={1}
                              max={500}
                              value={a.maxPeople ?? minP + 1}
                              onChange={(e) => {
                                const v = parseInt(e.currentTarget.value, 10);
                                const nextMax = Number.isInteger(v) ? Math.min(500, Math.max(1, v)) : minP + 1;
                                updateActivityDraft(a.id, { maxPeople: Math.max(minP, nextMax) });
                              }}
                              aria-label="Effectif max."
                            />
                          </AdminPeopleRow>
                        )}
                      </AdminPeopleCell>
                    )}
                  </Td>
                  <Td>
                    {pendingDelete ? (
                      <PendingText>{a.link || "—"} (supprimé en attente)</PendingText>
                    ) : (
                      <InputCounterWrap>
                        <TextInput
                          value={a.link ?? ""}
                          disabled={activitiesBusy}
                          onChange={(e) => updateActivityDraft(a.id, { link: e.currentTarget.value })}
                          placeholder="https://..."
                          maxLength={ACTIVITY_LINK_MAX}
                        />
                        {ACTIVITY_LINK_MAX - (a.link?.length ?? 0) <= Math.ceil(ACTIVITY_LINK_MAX * 0.2) && (
                          <CharsLeft>{ACTIVITY_LINK_MAX - (a.link?.length ?? 0)}</CharsLeft>
                        )}
                      </InputCounterWrap>
                    )}
                  </Td>
                  <Td>
                    {!pendingDelete && (
                      <>
                        <SmallBtn
                          type="button"
                          disabled={activitiesBusy}
                          onClick={() => removeActivityFromDraft(a.id)}
                        >
                          Supprimer
                        </SmallBtn>
                        {isActivityRowChanged && (
                          <div style={{ marginTop: "0.35rem" }}>
                            <RestoreBtn
                              as={NeutralBtn}
                              type="button"
                              disabled={activitiesBusy}
                              onClick={() => revertActivityRowDraft(a.id)}
                            >
                              Rétablir
                            </RestoreBtn>
                          </div>
                        )}
                      </>
                    )}
                    {pendingDelete && (
                      <RestoreBtn type="button" disabled={activitiesBusy} onClick={() => restoreActivityInDraft(a.id)}>
                        Rétablir
                      </RestoreBtn>
                    )}
                  </Td>
                </Row>
              );
            })}
            <tr>
              <AddRowCell colSpan={6}>
                <AddRowBtn
                  id="activities-add-row-btn"
                  type="button"
                  disabled={activitiesBusy}
                  onClick={addActivityDraft}
                  title="Ajouter une activité"
                  aria-label="Ajouter une activité"
                >
                  Ajouter une activité
                </AddRowBtn>
              </AddRowCell>
            </tr>
          </tbody>
        </Table>
      </ScrollTable>
        </>
      )}

      {tab === "requests" && (
        <>
      <SectionTitleRow>
        <SectionTitle>Demandes d&apos;ajout d&apos;activité</SectionTitle>
      </SectionTitleRow>
      <p>Demandes soumises par les utilisateurs, en attente d'acceptation ou de suppression.</p>
      <ScrollTable>
        <Table>
          <thead>
            <tr>
              <Th>Demandeur</Th>
              <Th>Titre</Th>
              <Th>Description</Th>
              <Th>Personnes</Th>
              <Th>Lien</Th>
              <Th>Date</Th>
              <Th>Action</Th>
            </tr>
          </thead>
          <tbody>
            {activityRequests.length === 0 ? (
              <tr>
                <Td colSpan={7}>
                  <Muted>Aucune demande en attente.</Muted>
                </Td>
              </tr>
            ) : (
              activityRequests.map((r) => (
                <tr key={`request-${r.id}`}>
                  <Td>
                    <strong>{r.userName}</strong>
                  </Td>
                  <Td>{r.title}</Td>
                  <Td>{r.description}</Td>
                  <Td>{formatActivityPeopleLabel(r.minPeople, r.maxPeople) ?? "—"}</Td>
                  <Td>
                    {r.link ? (
                      <a href={r.link} target="_blank" rel="noopener noreferrer">
                        {r.link}
                      </a>
                    ) : (
                      <Muted>—</Muted>
                    )}
                  </Td>
                  <Td>{new Date(r.createdAt).toLocaleString("fr-FR")}</Td>
                  <Td>
                    <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                      <RestoreBtn
                        type="button"
                        disabled={requestsBusy}
                        onClick={() => void acceptActivityRequest(r.id)}
                      >
                        Accepter
                      </RestoreBtn>
                      <SmallBtn
                        type="button"
                        disabled={requestsBusy}
                        onClick={() => void deleteActivityRequest(r.id)}
                      >
                        Supprimer
                      </SmallBtn>
                    </div>
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </ScrollTable>
        </>
      )}
    </Wrap>
  );
};
