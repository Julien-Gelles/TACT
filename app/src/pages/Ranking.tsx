import { useEffect, useState } from "react";
import styled from "styled-components";
import { getActivities, getRanking, type Activity, type RankingEntry } from "../api";

const Table = styled.ol`
  list-style: none;
  padding: 0;
  margin: 0;
  counter-reset: rank;
`;
const Row = styled.li<{ $medal: "gold" | "silver" | "bronze" | "none"; $image?: string }>`
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.75rem 1rem;
  margin-bottom: 0.5rem;
  border-radius: 8px;
  background: ${({ $medal }) =>
    $medal === "gold"
      ? "rgba(212, 175, 55, 0.16)"
      : $medal === "silver"
        ? "rgba(192, 192, 192, 0.14)"
        : $medal === "bronze"
          ? "rgba(205, 127, 50, 0.16)"
          : "#1a1a1a"};
  border: 1px solid
    ${({ $medal }) =>
      $medal === "gold"
        ? "rgba(212, 175, 55, 0.65)"
        : $medal === "silver"
          ? "rgba(192, 192, 192, 0.62)"
          : $medal === "bronze"
            ? "rgba(205, 127, 50, 0.65)"
            : "#333"};
  counter-increment: rank;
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
  &::before {
    content: attr(data-rank);
    position: relative;
    z-index: 1;
    font-weight: bold;
    min-width: 2rem;
    color: ${({ $medal }) =>
      $medal === "gold"
        ? "#d4af37"
        : $medal === "silver"
          ? "#c0c0c0"
          : $medal === "bronze"
            ? "#cd7f32"
            : "#646cff"};
  }
`;
const Title = styled.span`
  flex: 1;
  position: relative;
  z-index: 1;
`;
const Points = styled.span`
  position: relative;
  z-index: 1;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.9);
`;

export const Ranking = () => {
  const [ranking, setRanking] = useState<RankingEntry[]>([]);
  const [activitiesById, setActivitiesById] = useState<Record<string, Activity>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([getRanking(), getActivities()])
      .then(([r, activities]) => {
        if (cancelled) return;
        setRanking(r);
        setActivitiesById(Object.fromEntries(activities.map((a) => [a.id, a])));
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Erreur");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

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
      <Table>
        {rows.map((r) => (
          <Row
            key={r.activityId}
            $medal={r.medal}
            $image={activitiesById[r.activityId]?.image}
            data-rank={r.rank}
          >
            <Title>{r.title}</Title>
            <Points>{r.points} pt{r.points !== 1 ? "s" : ""}</Points>
          </Row>
        ))}
      </Table>
      {ranking.length === 0 && <p>Aucun vote pour l’instant.</p>}
    </>
  );
};
