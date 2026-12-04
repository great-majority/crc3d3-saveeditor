import { useLanguage } from "../i18n/Language.jsx";
import { memo, useEffect, useState } from "react";
import { Archive } from "../archive.js";
import { filePreview } from "../file-browser.js";
import { JsonView } from "./JsonView.jsx";

function FileButton({ name, entry, selected, onSelect }) {
  return <button title={entry.fullPath} aria-current={selected === entry.fullPath ? "true" : undefined}
    onClick={() => onSelect(entry)}>{name}</button>;
}

function Preset({ name, entry, selected, onSelect }) {
  const { t } = useLanguage();
  const [preset, setPreset] = useState(undefined);
  function expand(event) {
    if (event.target !== event.currentTarget || !event.currentTarget.open || preset !== undefined) return;
    try { setPreset(new Archive(entry.archive.files.get(entry.path))); }
    catch { setPreset(null); }
  }
  return <details onToggle={expand}>
    <summary title={entry.fullPath}>{name}</summary>
    {preset && <Directory node={preset.tree} archive={preset} outer={entry.fullPath + "/"} selected={selected} onSelect={onSelect} />}
    {preset === null && <>
      <p>{t("tree.presetError")}</p>
      <FileButton name={name} entry={entry} selected={selected} onSelect={onSelect} />
    </>}
  </details>;
}

function Directory({ node, archive, prefix = "", outer = "", selected, onSelect }) {
  return <>
    {Object.entries(node[1]).map(([name, child]) => <details key={"dir/" + name}>
      <summary>{name}/</summary>
      <Directory node={child} archive={archive} prefix={prefix + name + "/"} outer={outer} selected={selected} onSelect={onSelect} />
    </details>)}
    {Object.keys(node[2]).map(name => {
      const path = prefix + name;
      const entry = { archive, path, fullPath: outer + path };
      const Item = name.endsWith(".preset") ? Preset : FileButton;
      return <Item key={name} name={name} entry={entry} selected={selected} onSelect={onSelect} />;
    })}
  </>;
}

export const FileTree = memo(function FileTree({ save, selected, onSelect }) {
  return <div className="file-tree">
    <Directory node={save.tree} archive={save} selected={selected} onSelect={onSelect} />
  </div>;
});

function ImagePreview({ bytes, mime, path }) {
  const [src, setSrc] = useState();
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [bytes, mime]);
  return <img src={src} alt={path} />;
}

function PreviewContent({ save, entry }) {
  const preview = filePreview(save, entry);
  if (preview.kind === "image") return <ImagePreview bytes={preview.bytes} mime={preview.mime} path={entry.fullPath} />;
  if (preview.kind === "json") return <JsonView value={preview.value} type={preview.type} />;
  return <pre>{preview.size} bytes{preview.hex && "\n" + preview.hex}{preview.truncated && " …"}</pre>;
}

export function FilePreview({ save, entry }) {
  return <section className="panel file-preview">
    <h2>{entry.fullPath}</h2>
    <PreviewContent key={entry.fullPath} save={save} entry={entry} />
  </section>;
}
