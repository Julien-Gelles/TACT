import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import styled from "styled-components";
import { getActivities, getVotesMe, postVotes, type Activity } from "../api";

const Sidebar = styled.aside`
  border: 1px solid #444;
  border-radius: 12px;
  background: #151515;
  padding: 0.9rem;
  position: sticky;
  top: 1rem;
  height: calc(100vh - 2rem);
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;
const SidebarHeader = styled.div`
  flex-shrink: 0;
  margin-bottom: 0.75rem;
  padding-bottom: 0.6rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
`;
const SidebarTitle = styled.h2`
  margin: 0;
  font-size: 1rem;
`;
const ClearBtn = styled.button`
  padding: 0.32rem 0.55rem;
  font-size: 0.8rem;
  border: 1px solid #e57373;
  color: #ffb3b3;
  background: transparent;
  &:hover:not(:disabled) {
    background: #4a1f1f;
    border-color: #ff7f7f;
  }
`;
const ScrollArea = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
`;
const SidebarList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
`;
const ChosenCard = styled.article`
  border: 1px solid #444;
  border-radius: 10px;
  overflow: hidden;
  background: #1a1a1a;
`;
const ChosenImageWrap = styled.div`
  position: relative;
`;
const ChosenImage = styled.div<{ $src?: string }>`
  height: 92px;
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
const ChosenBody = styled.div`
  padding: 0.6rem 0.7rem 0.75rem;
`;
const ChosenHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem;
`;
const ChosenTitle = styled.h3`
  margin: 0.35rem 0 0;
  font-size: 0.92rem;
`;
const ChosenDesc = styled.p`
  margin: 0.35rem 0 0;
  font-size: 0.82rem;
  color: rgba(255, 255, 255, 0.78);
`;
const ChosenLink = styled.a`
  margin-top: 0.35rem;
  white-space: nowrap;
  font-size: 0.82rem;
`;
const ChosenActions = styled.div`
  margin-top: 0.55rem;
  display: flex;
  justify-content: flex-end;
  gap: 0.4rem;
`;
const IconBtn = styled.button<{ $danger?: boolean; $accent?: boolean }>`
  width: 1.9rem;
  height: 1.9rem;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  line-height: 1;
  ${(p) => p.$accent && "border: 1px solid #535bf2; color: #b0b0ff; background: transparent;"}
  ${(p) => p.$danger && "border: 1px solid #e57373; color: #ff9a9a; background: transparent;"}
  ${(p) => p.$accent && "&:hover:not(:disabled) { background: #2a2a4a; color: #d0d0ff; }"}
  ${(p) => p.$danger && "&:hover:not(:disabled) { background: #4a1f1f; color: #ffc1c1; border-color: #ff7f7f; }"}
`;
const EmptyText = styled.p`
  margin: 0;
  font-size: 0.9rem;
  color: rgba(255, 255, 255, 0.72);
`;

type VoteState = {
  primaryActivityId: string | null;
  secondaryActivityIds: string[];
};

type ChoicesSidebarProps = {
  className?: string;
};

export const ChoicesSidebar = ({ className }: ChoicesSidebarProps) => {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [clearing, setClearing] = useState(false);
  const [votes, setVotes] = useState<VoteState>({
    primaryActivityId: null,
    secondaryActivityIds: [],
  });

  const refresh = useCallback(async () => {
    try {
      const [list, votesData] = await Promise.all([getActivities(), getVotesMe()]);
      setActivities(list);
      setVotes({
        primaryActivityId: votesData.primaryActivityId,
        secondaryActivityIds: votesData.secondaryActivityIds,
      });
    } catch {
      // Keep sidebar resilient even if an endpoint fails temporarily.
    }
  }, []);

  useEffect(() => {
    void refresh();
    const handler = () => {
      void refresh();
    };
    window.addEventListener("votes:updated", handler);
    return () => window.removeEventListener("votes:updated", handler);
  }, [refresh]);

  const activityById = new Map(activities.map((a) => [a.id, a]));
  const chosenActivities: Array<{ type: "primary" | "secondary"; activity: Activity }> = [];
  if (votes.primaryActivityId) {
    const primary = activityById.get(votes.primaryActivityId);
    if (primary) chosenActivities.push({ type: "primary", activity: primary });
  }
  for (const id of votes.secondaryActivityIds) {
    const secondary = activityById.get(id);
    if (secondary) chosenActivities.push({ type: "secondary", activity: secondary });
  }

  const handleClearAll = async () => {
    if (clearing || chosenActivities.length === 0) return;
    setClearing(true);
    try {
      await postVotes(null, []);
      setVotes({ primaryActivityId: null, secondaryActivityIds: [] });
      window.dispatchEvent(new Event("votes:updated"));
      toast.success("Tous les votes ont été supprimés.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Impossible de tout retirer");
    } finally {
      setClearing(false);
    }
  };

  const handleRemove = async (id: string) => {
    if (clearing) return;
    let nextPrimaryId = votes.primaryActivityId;
    let nextSecondaryIds = votes.secondaryActivityIds;

    if (votes.primaryActivityId === id) {
      if (votes.secondaryActivityIds.length > 0) {
        nextPrimaryId = votes.secondaryActivityIds[0];
        nextSecondaryIds = votes.secondaryActivityIds.slice(1);
      } else {
        nextPrimaryId = null;
      }
    } else if (votes.secondaryActivityIds.includes(id)) {
      nextSecondaryIds = votes.secondaryActivityIds.filter((x) => x !== id);
    } else {
      return;
    }

    try {
      await postVotes(nextPrimaryId, nextSecondaryIds);
      setVotes({ primaryActivityId: nextPrimaryId, secondaryActivityIds: nextSecondaryIds });
      window.dispatchEvent(new Event("votes:updated"));
      toast.success("Vote retiré.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Impossible de retirer le vote");
    }
  };

  const handlePromote = async (id: string) => {
    if (clearing) return;
    if (!votes.secondaryActivityIds.includes(id)) return;
    const nextPrimaryId = id;
    const nextSecondaryIds = [
      ...votes.secondaryActivityIds.filter((x) => x !== id),
      ...(votes.primaryActivityId ? [votes.primaryActivityId] : []),
    ].slice(0, 3);
    try {
      await postVotes(nextPrimaryId, nextSecondaryIds);
      setVotes({ primaryActivityId: nextPrimaryId, secondaryActivityIds: nextSecondaryIds });
      window.dispatchEvent(new Event("votes:updated"));
      toast.success("Activité passée en primaire.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Impossible de modifier le vote");
    }
  };

  return (
    <Sidebar className={className}>
      <SidebarHeader>
        <SidebarTitle>Mes choix</SidebarTitle>
        <ClearBtn type="button" onClick={() => void handleClearAll()} disabled={clearing || chosenActivities.length === 0}>
          Tout retirer
        </ClearBtn>
      </SidebarHeader>
      <ScrollArea>
        {chosenActivities.length === 0 && <EmptyText>Aucun vote pour le moment.</EmptyText>}
        {chosenActivities.length > 0 && (
          <SidebarList>
            {chosenActivities.map(({ type, activity }) => (
              <ChosenCard key={`chosen-${activity.id}`}>
                <ChosenImageWrap>
                  <ChosenImage $src={activity.image || undefined} />
                  {type === "primary" && <VoteBadge $primary>★ Primaire</VoteBadge>}
                  {type === "secondary" && <VoteBadge $secondary>✓ Secondaire</VoteBadge>}
                </ChosenImageWrap>
                <ChosenBody>
                  <ChosenHeader>
                    <ChosenTitle>{activity.title}</ChosenTitle>
                    {activity.link && (
                      <ChosenLink href={activity.link} target="_blank" rel="noopener noreferrer">
                        Lien
                      </ChosenLink>
                    )}
                  </ChosenHeader>
                  <ChosenDesc>{activity.description}</ChosenDesc>
                  <ChosenActions>
                    {type === "secondary" && (
                      <IconBtn
                        type="button"
                        $accent
                        onClick={() => void handlePromote(activity.id)}
                        title="Passer primaire"
                        aria-label="Passer primaire"
                      >
                        ★
                      </IconBtn>
                    )}
                    <IconBtn
                      type="button"
                      $danger
                      onClick={() => void handleRemove(activity.id)}
                      title="Retirer"
                      aria-label="Retirer"
                    >
                      ✕
                    </IconBtn>
                  </ChosenActions>
                </ChosenBody>
              </ChosenCard>
            ))}
          </SidebarList>
        )}
      </ScrollArea>
    </Sidebar>
  );
};
