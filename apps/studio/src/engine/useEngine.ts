import { pathTo, subtree } from "@opening-studio/copen-format";
import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { applyEngineFacts, isDirty, updateTab, useActiveTab, useApp, useSettings, writeTab, type Tab } from "../state";
import { notify } from "../ui/dialogs";
import { annotateNode, needsEngine } from "./annotate";
import { Engine } from "./engine";

const engine = new Engine(new URL("engine/stockfish-19-lite-single.js", document.baseURI).href);

export const useSweep = create<{ tabId: string; done: number; total: number } | null>()(() => null);

/** Fills in the current position first, then any gaps on the way back to the start. */
export function useEngine(): void {
  const tab = useActiveTab();
  const enabled = useSettings((s) => s.engine);
  const sweeping = useSweep((s) => s !== null);
  const recording = useApp((s) => s.recording);
  const file = tab?.file;
  const pending = useMemo(() => {
    if (!file || !enabled || sweeping || recording) return null;
    const path = pathTo(file.tree, tab.currentId).reverse();
    return path.find((node) => needsEngine(file, node.id))?.id ?? null;
  }, [file, tab?.currentId, enabled, sweeping, recording]);

  useEffect(() => {
    if (!tab || !pending) return;
    let cancelled = false;
    useApp.setState({ engineStatus: "thinking" });
    annotateNode(engine, tab.file, pending, (score, depth) => {
      if (!cancelled) useApp.setState({ live: { nodeId: pending, score, depth } });
    })
      .then((facts) => {
        if (cancelled) return;
        if (facts) applyEngineFacts(tab.id, pending, facts);
        useApp.setState({ engineStatus: "idle", live: null });
      })
      .catch(() => !cancelled && useApp.setState({ engineStatus: "failed", live: null }));
    return () => {
      cancelled = true;
      engine.cancel();
      useApp.setState({ engineStatus: "idle", live: null });
    };
  }, [tab?.id, pending]);

  // Saving while the engine is still busy would otherwise leave its results out of the file.
  const finishSave = !pending && !sweeping && !recording && tab?.followSave && tab.location && isDirty(tab) ? tab : null;
  useEffect(() => {
    if (!finishSave) return;
    writeTab(finishSave.id, finishSave.location!).catch((error: unknown) => {
      updateTab(finishSave.id, () => ({ followSave: false }));
      notify(error instanceof Error ? error.message : String(error), true);
    });
  }, [finishSave]);
}

export function stopSweep(): void {
  useSweep.setState(null, true);
  engine.cancel();
}

/** Evaluates every position in a study that has no score or badge yet. */
export async function sweepStudy({ id: tabId, file }: Tab): Promise<void> {
  const nodes = subtree(file.tree, file.tree.rootId).filter((node) => needsEngine(file, node.id));
  if (!nodes.length) return;
  useSweep.setState({ tabId, done: 0, total: nodes.length }, true);
  try {
    for (const [i, node] of nodes.entries()) {
      const latest = useApp.getState().tabs.find((t) => t.id === tabId)?.file;
      if (!latest || !useSweep.getState()) return;
      if (latest.tree.nodes[node.id] && needsEngine(latest, node.id)) {
        const facts = await annotateNode(engine, latest, node.id);
        if (!facts || !useSweep.getState()) return;
        applyEngineFacts(tabId, node.id, facts);
      }
      useSweep.setState({ tabId, done: i + 1, total: nodes.length }, true);
    }
  } finally {
    useSweep.setState(null, true);
  }
}
