// Toggles the Grill panel as a right pane of the shown tab, then closes itself.
// Bound to a key with "mod.open:grill-toggle"; it never draws anything.
import { View, div } from "gpui-kit";
import { panes, focused, run, closeOverlay, props } from "herdr";
export default class GrillToggle extends View {
  init() {
    const overlay = props()?.overlay;
    if (!overlay) return; // herdr-app check, or shown outside mod.open
    const tab = focused()?.tab, open = panes().find((p) => p.tab === tab && p.mod === "grill");
    if (open) run("pane.close", { pane: open.pane });
    else run("pane.split", { direction: "right", mod: "grill", props: { tab } });
    closeOverlay(overlay);
  }
  render() { return div(); }
}
