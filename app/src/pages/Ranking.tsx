import { useEffect, useState } from "react";
import styled from "styled-components";
import {
  getActivities,
  getActivityVoters,
  getRanking,
  type Activity,
  type ActivityVoters,
  type RankingEntry,
} from "../api";
import { VotersCollapse } from "../components/VotersCollapse";
import { formatActivityPeopleLabelDetail } from "../utils/activityPeople";

const Table = styled.ol`
  list-style: none;
  padding: 0;
  margin: 0;
  counter-reset: rank;
`;

const cardBg = ($medal: "gold" | "silver" | "bronze" | "none") => {
  if ($medal === "gold") return "rgba(212, 175, 55, 0.16)";
  if ($medal === "silver") return "rgba(192, 192, 192, 0.14)";
  if ($medal === "bronze") return "rgba(205, 127, 50, 0.16)";
  return "#1a1a1a";
};

const RowCard = styled.li`
  display: flex;
  flex-direction: column;
  margin-bottom: 0.5rem;
  border-radius: 8px;
  border: 1px solid #333;
  overflow: hidden;
  counter-increment: rank;
  background: #141414;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
`;

const RowHeader = styled.button<{
  $medal: "gold" | "silver" | "bronze" | "none";
  $image?: string;
  $expanded: boolean;
}>`
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 1rem;
  width: 100%;
  padding: 0.75rem 1rem;
  margin: 0;
  border: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  z-index: 1;
  background: ${({ $medal }) => cardBg($medal)};
  border-radius: ${(p) => (p.$expanded ? "8px 8px 0 0" : "8px")};
  &::after {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    bottom: 0;
    width: 100%;
    pointer-events: none;
    background-image: ${({ $image }) => ($image ? `url(${$image})` : "none")};
    background-size: cover;
    background-position: right center;
    opacity: ${({ $image }) => ($image ? 0.3 : 0)};
  }
  &:hover {
    filter: brightness(1.06);
  }
  &:focus-visible {
    outline: 2px solid #646cff;
    outline-offset: 2px;
  }
`;

const rankColor = ($medal: "gold" | "silver" | "bronze" | "none") => {
  if ($medal === "gold") return "#d4af37";
  if ($medal === "silver") return "#c0c0c0";
  if ($medal === "bronze") return "#cd7f32";
  return "#646cff";
};

const RankStyled = styled.span<{ $medal: "gold" | "silver" | "bronze" | "none" }>`
  font-weight: bold;
  min-width: 2rem;
  flex-shrink: 0;
  color: ${({ $medal }) => rankColor($medal)};
`;

const TitleBlock = styled.span`
  flex: 1;
  position: relative;
  z-index: 1;
  min-width: 0;
  display: inline-flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.35rem 0.5rem;
`;
const Title = styled.span`
  min-width: 0;
`;

const Points = styled.span`
  position: relative;
  z-index: 1;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.9);
  flex-shrink: 0;
`;

const Chevron = styled.span<{ $open: boolean }>`
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  font-size: 0.75rem;
  opacity: 0.75;
  transform: rotate(${(p) => (p.$open ? "180deg" : "0deg")});
  transition: transform 0.2s ease;
`;

const RowDetails = styled.div`
  position: relative;
  z-index: 1;
  padding: 0 1rem 0.85rem 1rem;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  background: #141414;
  border-radius: 0 0 8px 8px;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
`;

const DetailPeopleLine = styled.p`
  margin: 0.65rem 0 0.5rem;
  font-size: 0.88rem;
  line-height: 1.45;
  color: rgba(255, 255, 255, 0.82);
`;

const DetailDesc = styled.p`
  margin: 0.65rem 0 0.5rem;
  font-size: 0.88rem;
  line-height: 1.45;
  color: rgba(255, 255, 255, 0.82);
  white-space: pre-wrap;
`;

const DetailLink = styled.a`
  font-size: 0.88rem;
  color: #8b9dff;
  word-break: break-word;
  &:hover {
    color: #b4c0ff;
  }
`;

const DetailLinkLine = styled.p`
  margin: 0.5rem 0 0;
`;

const DetailMuted = styled.p`
  margin: 0.5rem 0 0;
  font-size: 0.82rem;
  color: rgba(255, 255, 255, 0.45);
  font-style: italic;
`;

export const Ranking = () => {
  const [ranking, setRanking] = useState<RankingEntry[]>([]);
  const [activitiesById, setActivitiesById] = useState<Record<string, Activity>>({});
  const [votersByActivity, setVotersByActivity] = useState<Record<string, ActivityVoters>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let cancelled = false;
    Promise.all([getRanking(), getActivities()])
      .then(async ([r, activities]) => {
        if (cancelled) return;
        setRanking(r);
        setActivitiesById(Object.fromEntries(activities.map((a) => [a.id, a])));
        const voters = await getActivityVoters().catch(() => ({
          byActivity: {} as Record<string, ActivityVoters>,
        }));
        if (!cancelled) setVotersByActivity(voters.byActivity ?? {});
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Erreur");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleRow = (activityId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(activityId)) next.delete(activityId);
      else next.add(activityId);
      return next;
    });
  };

  if (loading) return <p>Chargement…</p>;
  if (error) return <p>{error}</p>;

  let lastRank = 0;
  let lastPoints: number | null = null;
  const rows = ranking.map((r, index) => {
    const rank = lastPoints != null && r.points === lastPoints ? lastRank : index + 1;
    lastRank = rank;
    lastPoints = r.points;
    const medal: "gold" | "silver" | "bronze" | "none" =
      rank === 1 ? "gold" : rank === 2 ? "silver" : rank === 3 ? "bronze" : "none";
    return { ...r, rank, medal };
  });

  return (
    <>
      <h1>Classement des activités</h1>
      <p style={{ marginTop: "0.35rem", fontSize: "0.9rem", color: "rgba(255,255,255,0.65)" }}>
        Clique sur une ligne pour afficher ou masquer la description, le lien et les votants.
      </p>
      <Table>
        {rows.map((r) => {
          const activity = activitiesById[r.activityId];
          const open = expandedIds.has(r.activityId);
          const peopleDetailLabel =
            activity &&
            formatActivityPeopleLabelDetail(
              activity.minPeople ?? 1,
              activity.maxPeople ?? null,
            );
          return (
            <RowCard key={r.activityId}>
              <RowHeader
                type="button"
                $medal={r.medal}
                $image={activity?.image}
                $expanded={open}
                onClick={() => toggleRow(r.activityId)}
                aria-expanded={open}
                aria-label={
                  open
                    ? `Réduire les détails pour ${r.title}`
                    : `Voir plus d’informations sur ${r.title}`
                }
              >
                <RankStyled $medal={r.medal}>{r.rank}</RankStyled>
                <TitleBlock>
                  <Title>{r.title}</Title>
                </TitleBlock>
                <Points>
                  {r.points} pt{r.points !== 1 ? "s" : ""}
                </Points>
                <Chevron $open={open} aria-hidden>
                  ▼
                </Chevron>
              </RowHeader>
              {open && (
                <RowDetails>
                  {!activity ? (
                    <DetailMuted>Informations détaillées indisponibles pour cette activité.</DetailMuted>
                  ) : (
                    <>
                      {peopleDetailLabel && (
                        <DetailPeopleLine>
                          <strong>Effectif</strong> : {peopleDetailLabel}
                        </DetailPeopleLine>
                      )}
                      {activity.description?.trim() ? (
                        <DetailDesc>{activity.description}</DetailDesc>
                      ) : (
                        <DetailMuted>Aucune description.</DetailMuted>
                      )}
                      {activity.link?.trim() ? (
                        <DetailLinkLine>
                          <DetailLink href={activity.link} target="_blank" rel="noopener noreferrer">
                            {activity.link}
                          </DetailLink>
                        </DetailLinkLine>
                      ) : null}
                      <VotersCollapse
                        primaryNames={votersByActivity[r.activityId]?.primary ?? []}
                        secondaryNames={votersByActivity[r.activityId]?.secondary ?? []}
                        reactKeyPrefix={r.activityId}
                        spacing="ranking"
                      />
                    </>
                  )}
                </RowDetails>
              )}
            </RowCard>
          );
        })}
      </Table>
      {ranking.length === 0 && <p>Aucun vote pour l’instant.</p>}
    </>
  );
};
