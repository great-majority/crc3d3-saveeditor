import { useLanguage } from "../i18n/Language.jsx";
import { Help, NumberField, Select, Slider } from "./controls.jsx";

export function PlayerStats({ save, record }) {
  const { t } = useLanguage();
  const path = record.path;
  const ip = save.point(path, "__influencePoint");
  const looks = save.point(path, "__appearanceLevel");
  const options = [[-1, t("player.lookLow")], [0, t("player.lookNormal")], [1, t("player.lookHigh")]];
  if (!options.some(([n]) => n === looks)) options.push([looks, t("player.undefined", { value: looks })]);
  return <>
    <div className="grid">
      <NumberField label="IP" value={ip} max={99999999} onChange={n => save.setPoint(path, "__influencePoint", n)} />
      {save.global && save.original(save.global, [2]) != null &&
        <NumberField label={t("player.ec")} value={save.get(save.global, [2])} max={99999999999} onChange={n => save.set(save.global, [2], n)} />}
      <Select label={t("player.appearance")} value={looks} options={options} onChange={n => save.setPoint(path, "__appearanceLevel", n)} />
    </div>
    <Help title={t("player.ipHelpTitle")}>{t("player.ipHelp", { multiplier: Math.min(100, 1 + Math.floor(ip / 500)) })}</Help>
  </>;
}

export function Relationships({ save, record, heroines }) {
  const { t } = useLanguage();
  return <>
    <p className="hint">{t("player.relationshipHint")}</p>
    <div className="checks">{heroines.map(heroine => {
      const address = [17, "__dating_flag|" + heroine.guid];
      return <label key={heroine.path}>
        <input type="checkbox" checked={save.get(record.path, address) !== undefined}
          onChange={({ target }) => save.set(record.path, address, target.checked ? save.original(record.path, address) ?? 1 : undefined)} />
        {" "}{heroine.name}
      </label>;
    })}</div>
  </>;
}

export const alignments = {
  "alignment": ["Good", "Neutral", "Evil"],
  "dateAlignment": ["Lawful", "Chaostic"],
};

export function Alignment({ title, save, record }) {
  const { t } = useLanguage();
  const path = record.path;
  const labels = alignments[title];
  const key = label => label === "Chaostic" ? "__chaotic" : "__" + label.toLowerCase();
  const winner = labels.reduce((a, b) => save.point(path, key(a)) >= save.point(path, key(b)) ? a : b);
  return <>
    <p className="hint">{t("player.inGame", { value: winner })}</p>
    <div className="grid">{labels.map(label => <Slider key={label} label={label}
      value={save.point(path, key(label))} max={100} onChange={n => save.setPoint(path, key(label), n)} />)}</div>
    <Help title={t("player.alignmentTitle", { group: t("group." + title) })}>{t("player.alignmentHelp", { order: labels.join(" → ") })}</Help>
  </>;
}

export function Mood({ save, record }) {
  const { t } = useLanguage();
  const path = save.main.path;
  return <>
    <p className="hint">{t("mood.hint")}</p>
    <div className="grid">{["Hot", "Relax", "Romantic", "Erotic"].map(label => {
      const key = "__" + label.toLowerCase() + "|" + record.guid;
      return <Slider key={key} label={label} value={save.point(path, key)} max={9999} onChange={n => save.setPoint(path, key, n, { removeZero: true })} />;
    })}</div>
  </>;
}
