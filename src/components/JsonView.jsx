import { useLanguage } from "../i18n/Language.jsx";
import { useState } from "react";
import { children, prettyJson, scalar } from "../structure.js";

const pageSize = 100;

function JsonLabel({ name }) {
  if (name === null) return null;
  if (typeof name === "number") return <span className="json-index">[{name}]</span>;
  return <><span className="json-key">{JSON.stringify(name)}</span>{": "}</>;
}

function JsonNode({ name, value, type, comma = "" }) {
  const { t } = useLanguage();
  const root = name === null;
  const [limit, setLimit] = useState(root ? pageSize : 0);
  const text = scalar(value);
  const group = text === undefined ? children(value, type) : null;
  const [start, end] = group?.list ? ["[", "]"] : ["{", "}"];
  if (!group?.entries.length) {
    const kind = value === null ? "null" : typeof value;
    return <div className="json-line"><JsonLabel name={name} />
      {group ? start + end : <span className={"json-" + kind}>{text}</span>}{comma}
    </div>;
  }
  const remaining = group.entries.length - limit;
  return <details open={root || undefined} onToggle={e => {
    if (e.target === e.currentTarget && e.currentTarget.open && !limit) setLimit(pageSize);
  }}>
    <summary><JsonLabel name={name} />{start}<span className="json-folded">…{end}{comma}</span>
      <span className="json-count">{t(group.list ? "tree.elements" : "tree.fields", { count: group.entries.length })}</span>
    </summary>
    {limit > 0 && <>
      <div className="json-branch">
        {group.entries.slice(0, limit).map(([key, child, childType], i) =>
          <JsonNode key={i} name={key} value={child} type={childType} comma={i + 1 < group.entries.length ? "," : ""} />)}
        {remaining > 0 && <button className="json-more" type="button" onClick={() => setLimit(limit + pageSize)}>
          {t("tree.more", { size: Math.min(pageSize, remaining), remaining })}
        </button>}
      </div>
      <div className="json-end">{end}{comma}</div>
    </>}
  </details>;
}

export function JsonView({ value, type }) {
  const { t } = useLanguage();
  const [full, setFull] = useState(false);
  return <>
    <button className="quiet json-toggle" onClick={() => setFull(!full)}>
      {t(full ? "tree.fold" : "tree.full")}
    </button>
    <div className="json-view" hidden={full}><JsonNode name={null} value={value} type={type} /></div>
    {full && <pre>{prettyJson(value, type)}</pre>}
  </>;
}
