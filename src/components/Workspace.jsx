import { useLanguage } from "../i18n/Language.jsx";
import { useMemo, useState, useSyncExternalStore } from "react";
import { levelRows } from "../levels.js";
import { Alignment, alignments, Mood, PlayerStats, Relationships } from "./CharacterStats.jsx";
import { LevelGroup } from "./LevelGroup.jsx";
import { FilePreview, FileTree } from "./FileBrowser.jsx";

const heroineSectionOrder = new Map(
  ["romanceStats", "sensitivity", "cast", "romanceSkill", "mood", "base"].map((title, index) => [title, index])
);

function groupLevels(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.group)) groups.set(row.group, []);
    groups.get(row.group).push(row);
  }
  return groups;
}

// The same ordered sections supply the category navigation and the editor panels.
function characterSections(editor, groups, revealed, onReveal) {
  const { save, record } = editor;
  const levels = [...groups].map(([title, rows]) =>
    [title, <LevelGroup {...editor} title={title} rows={rows} revealed={revealed} onReveal={onReveal} />]);
  if (["maid", "field_cast_npc"].includes(record.type)) {
    if (save.main && record.guid) levels.push(["mood", <Mood {...editor} />]);
    return levels.sort(([a], [b]) =>
      (heroineSectionOrder.get(a) ?? heroineSectionOrder.size) - (heroineSectionOrder.get(b) ?? heroineSectionOrder.size));
  }
  if (record.type !== "player") return levels;
  const heroines = save.records.filter(r => r.type === "maid" && Object.hasOwn(r.data[17] ?? {}, "__isMainCharacter"));
  return [
    ["player", <PlayerStats {...editor} />],
    ...levels.filter(([title]) => title === "bond"),
    ...(heroines.length ? [["relationships", <Relationships {...editor} heroines={heroines} />]] : []),
    ...Object.keys(alignments).map(title => [title, <Alignment {...editor} title={title} />]),
    ...levels.filter(([title]) => title !== "bond"),
  ];
}

export function Workspace({ save, filename, filesMode, setFilesMode, onOpen, onDownload }) {
  const { t } = useLanguage();
  const [record, setRecord] = useState(save.main ?? save.records[0]);
  const [entry, setEntry] = useState({ archive: save, path: "metadata.dat", fullPath: "metadata.dat" });
  const [revealed, setRevealed] = useState({});
  useSyncExternalStore(save.subscribe, save.getRevision);
  const names = useMemo(() => new Map(save.records.map(r => [r.guid, r.name])), [save]);
  const groups = useMemo(() => groupLevels(record ? levelRows(record, names, t) : []), [record, names, t]);
  const count = save.changeCount;
  function revealSkill(key) {
    setRevealed(previous => ({ ...previous, [record.path]: [...(previous[record.path] ?? []), key] }));
  }
  const sections = filesMode ? [] : characterSections({ save, record }, groups, revealed[record.path] ?? [], revealSkill);

  return <div id="workspace">
    <aside>
      <div className="sideblock"><span className="caption">{t("workspace.file")}</span><strong id="filename">{filename}</strong>
        <button id="replace" className="quiet" onClick={onOpen}>{t("workspace.replace")}</button>
      </div>
      <fieldset id="mode"><legend>{t("workspace.mode")}</legend>
        <label><input type="radio" name="mode" value="edit" disabled={!record} checked={!filesMode} onChange={() => setFilesMode(false)} />{t("workspace.edit")}</label>
        <label><input type="radio" name="mode" id="files-mode" value="files" checked={filesMode} onChange={() => setFilesMode(true)} />{t("workspace.tree")}</label>
      </fieldset>
      <div className="sideblock" id="character-picker" hidden={filesMode}>
        <label className="caption" htmlFor="character">{t("workspace.character")}</label>
        <select id="character" value={record?.path ?? ""} onChange={event => setRecord(save.records[event.target.selectedIndex])}>
          {save.records.map(r => <option key={r.path} value={r.path}>{r.name} · {t("role." + r.type)} [{r.index}]</option>)}
        </select>
      </div>
      <div id="files" className="sideblock" hidden={!filesMode}>
        <span className="caption">{t("workspace.files")}</span>
        <FileTree save={save} selected={entry.fullPath} onSelect={setEntry} />
      </div>
      <nav id="nav" aria-label={t("workspace.nav")}>{sections.map(([title]) =>
        <a href={"#section-" + title} key={title}>{t("group." + title)}</a>)}</nav>
    </aside>
    <article>
      <div className="toolbar">
        <div>{!filesMode && <small id="role">{t("role." + record.type)} [{record.index}]</small>}
          <h1 id="name">{filesMode ? t("workspace.tree") : record.name}</h1>
        </div>
        <button id="download" className="primary" disabled={!count} form={filesMode ? undefined : "edit-form"}
          type={filesMode ? "button" : "submit"} onClick={filesMode ? onDownload : undefined}>{t("workspace.download")}</button>
      </div>
      <p id="dirty" aria-live="polite" hidden={!count && filesMode}>
        {count ? t("workspace.dirty", { count }) : t("workspace.clean")}
      </p>
      <div id="panels">{filesMode ? <FilePreview save={save} entry={entry} /> :
        <form key={record.path} id="edit-form" onSubmit={event => { event.preventDefault(); if (count) onDownload(); }}>
          {sections.map(([title, content]) => <section className="panel" key={title} id={"section-" + title}>
            <h2>{t("group." + title)}</h2>{content}
          </section>)}
        </form>}
      </div>
    </article>
  </div>;
}
