// Opens the Grill panel beside the agent that asked a round, and points it at that round.
// grill/bin/hook.py writes the request, then runs `herdr-app do mod.open --name grill-open`.
// It never draws anything and closes itself at once.
import { View, div } from "gpui-kit";
import { panes, focused, run, closeOverlay, props, readTextFile, shared, setShared, home } from "herdr";

export default class GrillOpen extends View {
  init(_props, cx) {
    const overlay = props()?.overlay;
    if (!overlay) return; // herdr-app check, or shown outside mod.open
    cx.spawn(async (cx) => {
      try {
        const req = JSON.parse(await readTextFile(`${home()}/.local/state/herdr-grill/request.json`));
        const agent = panes().find((p) => p.terminal === req.terminal);
        if (!agent || Date.now() - req.at > 60000) return;
        // Tabs that are gone drop out, so this stays small.
        const tabs = new Set(panes().map((p) => p.tab)), old = shared("grill.focus") ?? {};
        setShared("grill.focus", { ...Object.fromEntries(Object.entries(old).filter(([tab]) => tabs.has(tab))), [agent.tab]: { terminal: req.terminal, at: req.at } });
        if (panes().some((p) => p.tab === agent.tab && p.mod === "grill")) return;
        // Splitting focuses the new pane, a moment later: give the keyboard back to whoever had it.
        const had = focused()?.pane;
        run("pane.split", { pane: agent.pane, direction: "right", mod: "grill", props: { tab: agent.tab } });
        for (let i = 0; had && i < 10; i++) {
          await cx.sleep(100);
          if (focused()?.pane !== had) run("pane.focus", { pane: had });
        }
      } catch {
        // No request, or a stale one: nothing to open.
      } finally {
        closeOverlay(overlay);
      }
    });
  }
  render() { return div(); }
}
