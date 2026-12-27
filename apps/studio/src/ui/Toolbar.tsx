import { Icon, Logo } from "@opening-studio/chess-ui";
import {
  editDetails,
  exportStudy,
  importPgnFiles,
  newStudy,
  openFiles,
  requestClose,
  save,
  saveAs,
  setUpPosition,
} from "../actions";
import { activateTab, isDirty, redo, tabTitle, undo, useActiveTab, useApp } from "../state";
import { attempt, Menu } from "./dialogs";

export function TabStrip() {
  const tabs = useApp((s) => s.tabs);
  const activeId = useApp((s) => s.activeId);
  return (
    <div className="tab-strip">
      <span className="brand">
        <Logo size={22} /> Opening Studio
      </span>
      <div className="tabs" role="tablist" aria-label="Open studies">
        {tabs.map((tab) => {
          const dirty = isDirty(tab);
          const place = tab.location?.path ?? "Not saved yet";
          return (
            <div key={tab.id} className="tab" data-active={tab.id === activeId || undefined}>
              <button
                type="button"
                role="tab"
                aria-selected={tab.id === activeId}
                title={place}
                onClick={() => activateTab(tab.id)}
                onAuxClick={(event) => event.button === 1 && attempt(() => requestClose(tab.id))}
              >
                <span className="dirty" title={dirty ? "Unsaved changes" : undefined}>
                  {dirty && "*"}
                  {dirty && <span className="visually-hidden"> unsaved changes</span>}
                </span>
                {tabTitle(tab)}
              </button>
              <button
                type="button"
                className="tab-close"
                aria-label={`Close ${tabTitle(tab)}`}
                onClick={() => attempt(() => requestClose(tab.id))}
              >
                <Icon name="close" size={13} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Toolbar({ onReel }: { onReel: () => void }) {
  const tab = useActiveTab();
  return (
    <div className="toolbar" role="toolbar" aria-label="Study">
      <button type="button" className="btn btn-quiet" onClick={() => attempt(() => newStudy())}>
        <Icon name="plus" /> New
      </button>
      <button type="button" className="btn btn-quiet" onClick={() => attempt(openFiles)} title="Open (Ctrl+O)">
        <Icon name="folder" /> Open
      </button>
      <button
        type="button"
        className="btn btn-quiet"
        disabled={!tab || (!isDirty(tab) && !!tab.location)}
        onClick={() => attempt(() => save())}
        title="Save (Ctrl+S)"
      >
        <Icon name="save" /> Save
      </button>
      <button type="button" className="btn btn-quiet" disabled={!tab} onClick={() => attempt(() => saveAs())} title="Save as (Ctrl+Shift+S)">
        Save as
      </button>
      <i className="divider" />
      <button type="button" className="btn btn-quiet btn-icon" disabled={!tab?.past.length} onClick={undo} aria-label="Undo" title="Undo (Ctrl+Z)">
        <Icon name="undo" />
      </button>
      <button type="button" className="btn btn-quiet btn-icon" disabled={!tab?.future.length} onClick={redo} aria-label="Redo" title="Redo (Ctrl+Y)">
        <Icon name="redo" />
      </button>
      <i className="divider" />
      <button type="button" className="btn btn-quiet" onClick={() => attempt(importPgnFiles)}>
        Import PGN
      </button>
      {tab && (
        <Menu
          label="Export"
          items={[
            { label: "Full study (.copen)", onSelect: () => attempt(() => exportStudy("copen")) },
            {
              label: `Preview, ${tab.file.meta.previewPlies} half-moves (.copen)`,
              onSelect: () => attempt(() => exportStudy("preview")),
            },
            { label: "PGN with variations", onSelect: () => attempt(() => exportStudy("pgn")) },
          ]}
        >
          Export <span aria-hidden="true">▾</span>
        </Menu>
      )}
      <button type="button" className="btn btn-quiet" onClick={() => attempt(setUpPosition)}>
        Set up position
      </button>
      {tab && (
        <button type="button" className="btn btn-quiet" onClick={() => attempt(editDetails)}>
          Details
        </button>
      )}
      <button type="button" className="btn btn-primary toolbar-reel" disabled={!tab} onClick={onReel}>
        <Icon name="phone" /> Reel mode
      </button>
    </div>
  );
}
