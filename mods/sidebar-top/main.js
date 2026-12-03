// The window's top-left: the Herdr mark, the way into the find sheet and the
// control that tucks the sidebar away, as in the app's own default. The find
// sheet is this layout's own (Alt+F), so the pill says what it finds and
// carries the key, while the mark holds the window's identity. A press stops
// here so the row still drags the window. Every colour is read from theme(),
// so this follows the Omarchy theme.

import { View, div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, run, layout, shared, setShared, settings, window } from "herdr";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Two states, as the rules say: shown at the width it remembers, or hidden.
// This row has no rail to fold to.
function hideSidebar() {
  const node = find(layout(), "sidebar");
  if (!node || node.hidden) return;
  setShared("sidebar.width", node.size?.px ?? 223);
  run("layout.hide", { id: "sidebar" });
}

export default class SidebarTop extends View {
  init() {
    this.width = 0;
  }

  render() {
    const t = theme();
    const w = window();
    const lights = w?.platform === "macos" && !w?.fullscreen;
    // The key hint gives way first, as in the app's own search: the label keeps
    // its room in a narrow sidebar, and Alt+F is still on the tooltip. Below
    // 240 px the longer label no longer fits beside the hint, so it becomes the
    // one word the pill is for rather than an ellipsis.
    // `on_size_change` reports window pixels; the widths this file reasons about
    // are the layout's own, so the zoom comes back out first.
    const px = (this.width || 223) / (settings().zoom ?? 1);
    const hint = px >= 200;
    const label = px >= 240 ? "Search anything" : "Search";
    // The app's own spelling of the binding: words on Linux, glyphs on mac.
    const shortcut = window()?.platform === "macos" ? "⌥F" : "Alt F";
    return h_flex()
      .id("sidebar-top")
      .size_full()
      .min_w(0)
      .items_center()
      .gap(4)
      .pl(lights ? 76 : 10)
      .pr(8)
      .on_size_change((size, cx) => {
        if (Math.abs(size.width - this.width) < 0.5) return;
        this.width = size.width;
        cx.notify();
      })
      .child(
        h_flex()
          .id("sidebar-search")
          .h(28)
          .flex_1()
          .min_w(0)
          .px(9)
          .gap(8)
          .items_center()
          .rounded(8)
          .bg(t.hover)
          .text_color(t.dim)
          .tooltip(`Spaces, agents, worktrees · ${shortcut}`)
          .hover((s) => s.bg(t.selected).text_color(t.foreground))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            run("mod.open", { name: "agents-list" });
          })
          .child(image("frame/welcome/herdr.png").size(16).rounded(4).flex_none())
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(label))
          // A keycap here read as a button inside the pill; the app's own
          // search shows the binding as quiet text, so this does too.
          .when(hint, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(shortcut)))
      )
      // The one control for the sidebar's two states, next to the search.
      .child(
        div()
          .id("sidebar-toggle")
          .size(28)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(8)
          .text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Hide the sidebar")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            hideSidebar();
          })
          .child(svg("mods/icons/sidebar.svg").size(15))
      );
  }
}
