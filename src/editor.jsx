import { LanguagePicker, LanguageProvider, useLanguage } from "./i18n/Language.jsx";
import { SaveFormatError } from "./i18n/index.js";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../public/editor.css";
import { Workspace } from "./components/Workspace.jsx";
import { Save } from "./save.js";

function revealWarning(element) {
  element?.scrollIntoView({ block: "nearest" });
}

function Welcome({ onOpen, onFile }) {
  const { t } = useLanguage();
  const [over, setOver] = useState(false);
  return <section id="welcome">
    <h1>{t("app.heading")}</h1><p>{t("app.intro")}</p>
    <div id="drop" className={over ? "over" : undefined}
      onDragOver={event => { event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={event => { event.preventDefault(); setOver(false); onFile(event.dataTransfer.files[0]); }}>
      <span className="folder" aria-hidden="true" /><h2>{t("app.drop")}</h2>
      <p>{t("app.fileHint")}<br />
        {t("app.privacy")}</p>
      <button id="open" className="primary" onClick={onOpen}>{t("app.open")}</button>
    </div>
  </section>;
}

function Editor() {
  const { t } = useLanguage();
  const fileInput = useRef(null);
  const revision = useRef(0);
  const [session, setSession] = useState(null);
  const [filesMode, setFilesMode] = useState(false);
  const [message, setMessage] = useState(null);
  const chooseFile = () => fileInput.current.click();
  async function openFile(file) {
    if (!file) return;
    const id = ++revision.current;
    try {
      const save = new Save(new Uint8Array(await file.arrayBuffer()));
      if (id !== revision.current) return;
      if (!save.records.length) setFilesMode(true);
      setSession({ id, save, filename: file.name });
      setMessage(null);
    } catch (error) {
      if (id === revision.current) setMessage({ key: "app.openError", error });
    }
  }
  function download() {
    try {
      const bytes = session.save.build();
      new Save(bytes);
      const url = URL.createObjectURL(new Blob([bytes], {type: "application/octet-stream"}));
      const link = document.createElement("a");
      link.href = url;
      link.download = session.filename.replace(/\.save$/i, "") + "_edited.save";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMessage(null);
    } catch (error) {
      setMessage({ key: "app.saveError", error });
    }
  }
  return <>
    <header><div className="bar">
      <span className="brand"><i aria-hidden="true" />{t("app.title")}</span>
      <LanguagePicker />
      <a className="repository-link" href="https://github.com/great-majority/crc3d3-saveeditor"
        target="_blank" rel="noopener noreferrer">{t("app.repository")}</a>
    </div></header>
    <main>
      <input id="file" ref={fileInput} type="file" accept=".save" hidden onChange={event => {
        openFile(event.target.files[0]);
        event.target.value = "";
      }} />
      {message && <p id="message" role="status">{t(message.key, { reason: message.error instanceof SaveFormatError ? t(message.error.key) : message.error.message })}</p>}
      {session?.save.isNewerFormat && <p key={"warning-" + session.id} className="format-warning" role="alert" ref={revealWarning}>
        {t("app.newerFormat", { version: String(session.save.version) })}
      </p>}
      {session ? <Workspace key={session.id} save={session.save} filename={session.filename} filesMode={filesMode}
        setFilesMode={setFilesMode} onOpen={chooseFile} onDownload={download} /> :
        <Welcome onOpen={chooseFile} onFile={openFile} />}
    </main>
  </>;
}

createRoot(document.getElementById("editor")).render(<LanguageProvider><Editor /></LanguageProvider>);
