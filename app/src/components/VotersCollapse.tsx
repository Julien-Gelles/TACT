import { useState } from "react";
import styled from "styled-components";

const Root = styled.div<{ $spacing: "none" | "ranking" }>`
  margin: ${(p) => (p.$spacing === "ranking" ? "0.65rem 0 0" : "0")};
  padding: 0;
  border: none;
  background: transparent;
  /* Ne participe pas au min-content horizontal du flex parent */
  flex: 0 1 auto;
  align-self: stretch;
  min-width: 0;
  max-width: 100%;
  width: 100%;
  box-sizing: border-box;
  overflow-x: hidden;
`;

const Toggle = styled.button`
  display: block;
  width: 100%;
  max-width: 100%;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  font: inherit;
  text-align: left;
  color: rgba(255, 255, 255, 0.9);
  font-weight: 600;
  font-size: 0.83rem;
  min-width: 0;
  overflow-wrap: anywhere;
  &:focus-visible {
    outline: 2px solid #646cff;
    outline-offset: 2px;
    border-radius: 4px;
  }
`;

const Panel = styled.div`
  min-width: 0;
  max-width: 100%;
  overflow-x: hidden;
  box-sizing: border-box;
`;

const List = styled.ul`
  margin: 0.45rem 0 0;
  padding: 0 0 0 1rem;
  display: grid;
  gap: 0.2rem;
  min-width: 0;
  max-width: 100%;
  list-style: none;
  box-sizing: border-box;
  overflow-x: hidden;
`;

const Item = styled.li`
  font-size: 0.82rem;
  color: rgba(255, 255, 255, 0.82);
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  word-break: break-word;
  hyphens: auto;
`;

export type VotersCollapseProps = {
  primaryNames: string[];
  secondaryNames: string[];
  /** Préfixe stable pour les clés React (ex. id d’activité) */
  reactKeyPrefix: string;
  /** Marge supérieure sur la page Classement */
  spacing?: "none" | "ranking";
};

export function VotersCollapse({
  primaryNames,
  secondaryNames,
  reactKeyPrefix,
  spacing = "none",
}: VotersCollapseProps) {
  const [open, setOpen] = useState(false);
  const count = primaryNames.length + secondaryNames.length;
  if (count === 0) return null;

  return (
    <Root $spacing={spacing}>
      <Toggle type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        Votants ({count})
      </Toggle>
      {open && (
        <Panel>
          <List>
            {primaryNames.map((name) => (
              <Item key={`${reactKeyPrefix}-p-${name}`}>★ {name}</Item>
            ))}
            {secondaryNames.map((name) => (
              <Item key={`${reactKeyPrefix}-s-${name}`}>✓ {name}</Item>
            ))}
          </List>
        </Panel>
      )}
    </Root>
  );
}
