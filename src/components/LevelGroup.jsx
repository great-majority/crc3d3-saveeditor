import { useLanguage } from "../i18n/Language.jsx";
import { useState } from "react";
import { levelAt, levelEdit, levelOptions, storedXP } from "../levels.js";
import { Help, Select, Slider } from "./controls.jsx";

const groupsWithHints = ["base", "romanceStats", "rank"];
const rankNames = { 1: "levels.gold", 2: "levels.black" };

function LevelControl({ save, record, row }) {
  const { t } = useLanguage();
  const file = row.file ?? record.path;
  const xp = storedXP(row, save.get(file, row.path));
  const options = levelOptions(row);
  const level = levelAt(row, xp);
  function change(next) {
    save.set(file, row.path, levelEdit(row, next, save.original(file, row.path)));
  }
  const detail = <small>
    {t(row.group === "romanceStats" ? "levels.gameValue" : "levels.total", { value: xp })}
    {t("levels.banked", { value: row.data[2] ?? 0 })}
    {row.group === "bond" && level > 0 && level < row.steps.length &&
      t("levels.next", { progress: String(BigInt(xp) - row.thresholds[level - 1]), cost: String(row.steps[level]) })}
  </small>;
  if (row.group === "rank") {
    return <Select label={row.name} value={level} onChange={change}
      options={options.filter(n => rankNames[n] || n === levelAt(row, row.data[1]))
        .map(n => [n, rankNames[n] ? t(rankNames[n]) : t("levels.rankUnknown", { level: n })])}>{detail}</Select>;
  }
  return <Slider label={row.name} value={options.indexOf(level)} max={options.length - 1}
    display={i => t("levels.level", { level: options[i] })} onChange={i => change(options[i])}>{detail}</Slider>;
}

function BondLocationTable({ caption, rows }) {
  const { t } = useLanguage();
  return <table>
    <caption>{caption}</caption>
    <thead><tr><th scope="col">{t("bond.level")}</th><th scope="col">{t("bond.locations")}</th></tr></thead>
    <tbody>{rows.map(([level, places]) => <tr key={level}>
      <th scope="row">{level}</th><td>{places}</td>
    </tr>)}</tbody>
  </table>;
}

function BondHelp() {
  const { t } = useLanguage();
  return <details className="bond-help">
    <summary>{t("bond.helpTitle")}</summary>
    <p>{t("bond.overview")}</p>
    <BondLocationTable caption={t("bond.guestRooms")}
      rows={[2, 3, 4, 5, 6].map(level => [level, t("bond.rooms." + level)])} />
    <BondLocationTable caption={t("bond.fieldLocations")}
      rows={[4, 6, 7, 8, 9, 10, 11, 12].map(level => [level, t("bond.field." + level)])} />
    <p>{t("bond.dialogue")}</p>
  </details>;
}

function SkillPicker({ rows, revealed, onReveal }) {
  const { t } = useLanguage();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const missing = rows.filter(row => row.skillKey);
  const available = missing.filter(row => !revealed.includes(row.skillKey));
  const matches = available.filter(row => row.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const choice = matches.some(row => row.skillKey === selected) ? selected : matches[0]?.skillKey ?? "";
  return <>
    <p className="hint">{t("skills.count", { known: rows.length - missing.length, missing: missing.length })}</p>
    {available.length > 0 && <div className="picker">
      <label>{t("skills.searchLabel")}<input type="search" placeholder={t("skills.placeholder")} value={search}
        onChange={e => setSearch(e.target.value)} /></label>
      <select aria-label={t("skills.candidates")} value={choice} onChange={e => setSelected(e.target.value)}>
        {matches.map(row => <option key={row.skillKey} value={row.skillKey}>{row.name}</option>)}
      </select>
      <button type="button" disabled={!choice} onClick={() => { onReveal(choice); setSearch(""); setSelected(""); }}>{t("skills.add")}</button>
    </div>}
  </>;
}

export function LevelGroup({ title, rows, revealed, onReveal, ...editor }) {
  const { t } = useLanguage();
  return <>
    {groupsWithHints.includes(title) && <p className="hint">{t(title === "rank" && !rows[0].file ? "hint.rankLegacy" : "hint." + title)}</p>}
    {title === "bond" && <BondHelp />}
    {title === "base" && <Help title={t("levels.baseHelpTitle")}>
      {t("levels.baseHelp")}
    </Help>}
    {title === "romanceSkill" && <SkillPicker rows={rows} revealed={revealed} onReveal={onReveal} />}
    <div className="grid">{rows.filter(row => !row.skillKey || revealed.includes(row.skillKey)).map(row =>
      <LevelControl key={JSON.stringify(row.path)} row={row} {...editor} />
    )}</div>
  </>;
}
