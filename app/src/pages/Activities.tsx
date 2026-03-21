import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import styled from "styled-components";
import {
  deleteMyActivityRequest,
  getActivities,
  getActivityVoters,
  getMyActivityRequests,
  getVotesMe,
  postVotes,
  type Activity,
  type ActivityVoters,
  type ActivityRequest,
} from "../api";
import { VotersCollapse } from "../components/VotersCollapse";
import { formatActivityPeopleLabel } from "../utils/activityPeople";

const MAX_ACTIVITY_REQUESTS = 5;

/** Largeur fixe des cartes (px) : pas de `1fr` pour que le contenu ne dilate pas les colonnes. */
const CARD_WIDTH_PX = 320;

/** Contient titre + grille : borne la largeur pour éviter tout débordement horizontal. */
const PageShell = styled.div`
  min-width: 0;
  max-width: 100%;
  width: 100%;
  overflow-x: hidden;
  box-sizing: border-box;
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(
    auto-fill,
    minmax(min(100%, ${CARD_WIDTH_PX}px), ${CARD_WIDTH_PX}px)
  );
  gap: 1.5rem;
  min-width: 0;
  width: 100%;
  max-width: 100%;
  justify-content: start;
`;
const Card = styled.article`
  border: 1px solid #444;
  border-radius: 12px;
  overflow: hidden;
  background: #1a1a1a;
  display: flex;
  flex-direction: column;
  min-width: 0;
  width: 100%;
  max-width: ${CARD_WIDTH_PX}px;
  box-sizing: border-box;
`;
const RequestPlaceholderCard = styled.button`
  border: 1px dashed rgba(150, 150, 150, 0.45);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.015);
  color: rgba(255, 255, 255, 0.58);
  min-height: 300px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  cursor: pointer;
  &:hover {
    border-color: rgba(175, 175, 175, 0.6);
    background: rgba(255, 255, 255, 0.03);
    color: rgba(255, 255, 255, 0.72);
  }
`;
const Plus = styled.span`
  font-size: 2rem;
  line-height: 1;
  color: rgba(255, 255, 255, 0.48);
`;
const PendingRequestCard = styled(Card)`
  opacity: 0.68;
  filter: grayscale(0.5);
  border-style: dashed;
`;
const PendingBadge = styled.span`
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
  display: inline-flex;
  align-items: center;
  font-size: 0.75rem;
  padding: 0.2rem 0.5rem;
  border-radius: 999px;
  border: 1px solid #777;
  color: rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.08);
`;
const CardImageWrap = styled.div`
  position: relative;
`;
const CardImage = styled.div<{ $src?: string }>`
  height: 160px;
  background: #333;
  background-image: ${(p) => (p.$src ? `url(${p.$src})` : "none")};
  background-size: cover;
  background-position: center;
`;
const VoteBadge = styled.span<{ $primary?: boolean; $secondary?: boolean }>`
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
  font-size: 0.75rem;
  padding: 0.25rem 0.5rem;
  border-radius: 999px;
  border: 1px solid #535bf2;
  ${(p) => p.$primary && "background: #535bf2; color: white;"}
  ${(p) => p.$secondary && "background: #2a2a4a; color: #b0b0ff;"}
`;
const CardBody = styled.div`
  padding: 1rem;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0;
  min-height: 0;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
`;
/** Titre + description + votants regroupés en haut ; les boutons restent en bas (margin-top: auto). */
const CardMainBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
  width: 100%;
  max-width: 100%;
  overflow-x: hidden;
`;
const CardHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
  min-width: 0;
  width: 100%;
  max-width: 100%;
`;
const CardTitle = styled.h3`
  margin: 0;
  font-size: 1.1rem;
  min-width: 0;
  overflow-wrap: anywhere;
`;
const TitleRow = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.35rem 0.6rem;
  flex: 1;
  min-width: 0;
`;
const PeopleHint = styled.span`
  font-size: 0.78rem;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.55);
  white-space: nowrap;
`;
const CardDesc = styled.p`
  margin: 0;
  font-size: 0.9rem;
  color: rgba(255, 255, 255, 0.8);
  min-width: 0;
  overflow-wrap: anywhere;
`;
const CardLink = styled.a`
  font-size: 0.9rem;
  white-space: nowrap;
`;
const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: auto;
  padding-top: 0.5rem;
  justify-content: flex-end;
`;
const Btn = styled.button<{
  $primary?: boolean;
  $secondary?: boolean;
  $danger?: boolean;
  $dangerSolid?: boolean;
  $accent?: boolean;
  $vote?: boolean;
}>`
  font-size: 0.85rem;
  padding: 0.4rem 0.8rem;
  ${(p) => p.$primary && "background: #535bf2; color: white; border-color: #535bf2;"}
  ${(p) => p.$secondary && "background: #2a2a4a; color: #b0b0ff; border-color: #535bf2;"}
  ${(p) => p.$accent && "border: 1px solid #535bf2; color: #b0b0ff; background: transparent;"}
  ${(p) => p.$vote && "border: 1px solid rgba(255, 255, 255, 0.88); color: #ffffff; background: transparent;"}
  ${(p) => p.$danger && "border: 1px solid #e57373; color: #ff9a9a; background: transparent;"}
  ${(p) => p.$dangerSolid && "border: 1px solid #ff5b5b; color: #fff0f0; background: #8a2222;"}
  ${(p) => p.$accent && "&:hover:not(:disabled) { background: #2a2a4a; color: #d0d0ff; }"}
  ${(p) => p.$vote && "&:hover:not(:disabled) { background: rgba(255, 255, 255, 0.14); color: #ffffff; border-color: #ffffff; }"}
  ${(p) => p.$danger && "&:hover:not(:disabled) { background: #4a1f1f; color: #ffc1c1; border-color: #ff7f7f; }"}
  ${(p) => p.$dangerSolid && "&:hover:not(:disabled) { background: #a42a2a; color: #fff; border-color: #ff7f7f; }"}
`;
export const Activities = () => {
  const navigate = useNavigate();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [myRequests, setMyRequests] = useState<ActivityRequest[]>([]);
  const [votersByActivity, setVotersByActivity] = useState<Record<string, ActivityVoters>>({});
  const [primaryId, setPrimaryId] = useState<string | null>(null);
  const [secondaryIds, setSecondaryIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const maxSecondaryVotes = 3;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [list, votes, requests] = await Promise.all([
          getActivities(),
          getVotesMe(),
          getMyActivityRequests(),
        ]);
        const voters = await getActivityVoters().catch(() => ({ byActivity: {} as Record<string, ActivityVoters> }));
        if (!cancelled) {
          setActivities(list);
          setPrimaryId(votes.primaryActivityId ?? null);
          setSecondaryIds(votes.secondaryActivityIds ?? []);
          setMyRequests(requests.requests);
          setVotersByActivity(voters.byActivity ?? {});
        }
      } catch (e) {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : "Erreur";
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const handler = () => {
      void Promise.all([getVotesMe(), getMyActivityRequests(), getActivities(), getActivityVoters()])
        .then(([votes, requests, list, voters]) => {
          setPrimaryId(votes.primaryActivityId ?? null);
          setSecondaryIds(votes.secondaryActivityIds ?? []);
          setMyRequests(requests.requests);
          setActivities(list);
          setVotersByActivity(voters.byActivity ?? {});
        })
        .catch(() => {
          // Keep current state on transient refresh errors.
        });
    };
    window.addEventListener("votes:updated", handler);
    window.addEventListener("activity-requests:updated", handler);
    return () => {
      window.removeEventListener("votes:updated", handler);
      window.removeEventListener("activity-requests:updated", handler);
    };
  }, []);

  const deleteRequest = async (requestId: number) => {
    if (saving) return;
    setSaving(true);
    try {
      await deleteMyActivityRequest(requestId);
      setMyRequests((prev) => prev.filter((x) => x.id !== requestId));
      toast.success("Demande supprimée.");
      window.dispatchEvent(new Event("activity-requests:updated"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Impossible de supprimer la demande");
    } finally {
      setSaving(false);
    }
  };

  const saveVotes = async (
    nextPrimaryId: string | null,
    nextSecondaryIds: string[],
    successMessage = "Votes enregistrés.",
  ) => {
    setSaving(true);
    try {
      await postVotes(nextPrimaryId, nextSecondaryIds);
      toast.success(successMessage);
      window.dispatchEvent(new Event("votes:updated"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur d’enregistrement des votes");
    } finally {
      setSaving(false);
    }
  };

  const voteForActivity = async (id: string) => {
    if (saving) return;
    if (primaryId === id || secondaryIds.includes(id)) return;

    let nextPrimaryId = primaryId;
    let nextSecondaryIds = secondaryIds;
    if (!primaryId && secondaryIds.length === 0) {
      nextPrimaryId = id;
    } else if (!primaryId) {
      nextPrimaryId = id;
    } else if (secondaryIds.length < maxSecondaryVotes) {
      nextSecondaryIds = [...secondaryIds, id];
    } else {
      return;
    }

    setPrimaryId(nextPrimaryId);
    setSecondaryIds(nextSecondaryIds);
    const addedSecondary = nextSecondaryIds.length > secondaryIds.length;
    const addedPrimary = nextPrimaryId === id && primaryId !== id;
    const msg = addedSecondary
      ? "Vote secondaire enregistré."
      : addedPrimary
        ? "Vote primaire enregistré."
        : "Votes enregistrés.";
    await saveVotes(nextPrimaryId, nextSecondaryIds, msg);
  };

  const removeVote = async (id: string) => {
    if (saving) return;
    let nextPrimaryId = primaryId;
    let nextSecondaryIds = secondaryIds;

    if (primaryId === id) {
      if (secondaryIds.length > 0) {
        nextPrimaryId = secondaryIds[0];
        nextSecondaryIds = secondaryIds.slice(1);
      } else {
        nextPrimaryId = null;
      }
    } else if (secondaryIds.includes(id)) {
      nextSecondaryIds = secondaryIds.filter((x) => x !== id);
    } else {
      return;
    }

    setPrimaryId(nextPrimaryId);
    setSecondaryIds(nextSecondaryIds);
    await saveVotes(nextPrimaryId, nextSecondaryIds, "Vote retiré.");
  };

  const promoteToPrimary = async (id: string) => {
    if (saving) return;
    if (!secondaryIds.includes(id)) return;

    const nextSecondaryIds = [
      ...secondaryIds.filter((x) => x !== id),
      ...(primaryId ? [primaryId] : []),
    ].slice(0, maxSecondaryVotes);
    const nextPrimaryId = id;

    setPrimaryId(nextPrimaryId);
    setSecondaryIds(nextSecondaryIds);
    await saveVotes(nextPrimaryId, nextSecondaryIds, "Activité passée en primaire.");
  };

  if (loading) return <p>Chargement…</p>;
  if (error && !activities.length) return <p>{error}</p>;

  return (
    <PageShell>
      <h1>Voter pour les activités</h1>
      <p>
        1er vote = <strong>primaire</strong> (2 pts), puis jusqu’à 3 votes <strong>secondaires</strong> (1 pt).
      </p>
      <Grid>
        {activities.map((a) => {
          const peopleLabel = formatActivityPeopleLabel(a.minPeople, a.maxPeople);
          return (
          <Card key={a.id}>
            <CardImageWrap>
              <CardImage $src={a.image || undefined} />
              {primaryId === a.id && <VoteBadge $primary>★ Primaire</VoteBadge>}
              {secondaryIds.includes(a.id) && <VoteBadge $secondary>✓ Secondaire</VoteBadge>}
            </CardImageWrap>
            <CardBody>
              <CardMainBlock>
                <CardHeader>
                  <TitleRow>
                    <CardTitle>{a.title}</CardTitle>
                    {peopleLabel && <PeopleHint>{peopleLabel}</PeopleHint>}
                  </TitleRow>
                  {a.link && (
                    <CardLink href={a.link} target="_blank" rel="noopener noreferrer">
                      Lien
                    </CardLink>
                  )}
                </CardHeader>
                <CardDesc>{a.description}</CardDesc>
                <VotersCollapse
                  primaryNames={votersByActivity[a.id]?.primary ?? []}
                  secondaryNames={votersByActivity[a.id]?.secondary ?? []}
                  reactKeyPrefix={a.id}
                />
              </CardMainBlock>
              <Actions>
                {primaryId === a.id && (
                  <>
                    <Btn type="button" $danger onClick={() => removeVote(a.id)} disabled={saving}>
                      Retirer
                    </Btn>
                  </>
                )}
                {secondaryIds.includes(a.id) && (
                  <>
                    <Btn type="button" $accent onClick={() => promoteToPrimary(a.id)} disabled={saving}>
                      Passer primaire
                    </Btn>
                    <Btn type="button" $danger onClick={() => removeVote(a.id)} disabled={saving}>
                      Retirer
                    </Btn>
                  </>
                )}
                {primaryId !== a.id &&
                  !secondaryIds.includes(a.id) &&
                  (primaryId === null || secondaryIds.length < maxSecondaryVotes) && (
                    <Btn type="button" $vote onClick={() => voteForActivity(a.id)} disabled={saving}>
                      Voter
                    </Btn>
                  )}
              </Actions>
            </CardBody>
          </Card>
          );
        })}
        {myRequests.map((r) => {
          const peopleLabel = formatActivityPeopleLabel(r.minPeople, r.maxPeople);
          return (
          <PendingRequestCard key={`request-${r.id}`}>
            <CardImageWrap>
              <CardImage $src={r.image || undefined} />
              <PendingBadge>En attente de vérification</PendingBadge>
            </CardImageWrap>
            <CardBody>
              <CardMainBlock>
                <CardHeader>
                  <TitleRow>
                    <CardTitle>{r.title}</CardTitle>
                    {peopleLabel && <PeopleHint>{peopleLabel}</PeopleHint>}
                  </TitleRow>
                </CardHeader>
                <CardDesc>{r.description || "—"}</CardDesc>
                {r.link && (
                  <CardLink href={r.link} target="_blank" rel="noopener noreferrer">
                    Lien
                  </CardLink>
                )}
              </CardMainBlock>
              <Actions>
                <Btn type="button" $dangerSolid onClick={() => void deleteRequest(r.id)} disabled={saving}>
                  Supprimer la demande
                </Btn>
              </Actions>
            </CardBody>
          </PendingRequestCard>
          );
        })}
        {myRequests.length < MAX_ACTIVITY_REQUESTS && (
          <RequestPlaceholderCard type="button" onClick={() => navigate("/activites/demande")}>
            <Plus>+</Plus>
            <strong>Faire une demande d'ajout d'activité</strong>
            {myRequests.length > 1 && <span>{myRequests.length}/5 demandes en attente</span>}
          </RequestPlaceholderCard>
        )}
      </Grid>
    </PageShell>
  );
};
