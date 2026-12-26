import { type ReactNode, useLayoutEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { tabFromHash, tabHash } from "../../hooks/useHashTab";
import { EDITOR_SECTIONS, type EditorSection } from "./editorSections";

export function SectionLink({ to, children }: { to: EditorSection; children: ReactNode }) {
  const { search } = useLocation();
  return <Link className="mn-section-link" to={{ search, hash: tabHash(to) }}>{children}</Link>;
}

export function EditorJump({ club }: { club: boolean }) {
  const { search, hash, key } = useLocation();
  const navigate = useNavigate();
  useLayoutEffect(() => {
    const section = tabFromHash(hash, EDITOR_SECTIONS);
    if (section) document.getElementById(tabHash(section))?.scrollIntoView({ block: "start" });
  }, [hash, key]);
  return (
    <select aria-label="Go to section" className="hud-field mn-jump" value="" onChange={(event) => {
      void navigate({ search, hash: tabHash(event.target.value) });
    }}>
      <option value="" disabled>Go to</option>
      {EDITOR_SECTIONS.filter((name) => name !== "Squads" || club).map((name) => (
        <option key={name}>{name}</option>
      ))}
    </select>
  );
}
