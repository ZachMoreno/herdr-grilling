// Grill: an agent's /grilling round (also /wayfinder's) as one readable question at a
// time, beside that agent. Answer with a click, a key or a note, and read it aloud.
// bin/hook.py saves each round and opens this pane; parse.js turns it into questions.
// The reply is typed into the agent's terminal.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, TextView, Textarea, TextareaState } from "gpui-base";
import { agents, panes, focused, exec, hc, theme, appHome, home, readTextFile, shared, setShared, props, nextCommand, window } from "herdr";
import { parseRound, script, reply, answered } from "./parse.js";

const STATE = () => `${home()}/.local/state/herdr-grill`;
const say = (args, options) => exec("python3", [`${appHome()}/mods/grill/bin/say.py`, ...args], options);
const mac = () => window()?.platform === "macos";
// Prose reads better proportional, whatever the window's own font is. Not Geist
// or Adwaita Sans: variable fonts get no bold in mods, and these texts lean on bold.
const FONT = () => (mac() ? "Helvetica Neue" : "Noto Sans"), SIZES = [14, 15, 16, 17, 18, 20, 22], COLUMN = 700;

export default class Grill extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.note = TextareaState.new({ placeholder: "Add a note, or answer in your own words…", rows: 2 });
    this.note.set_auto_grow(2, 8);
    this.note.on("change", (_e, cx) => { this.edit({ note: this.note.value() }); cx.notify(); });
    this.note.on("focus", () => { this.typing = true; });
    this.note.on("blur", () => { this.typing = false; });
    this.reset();
    cx.timer.every(300, (cx) => this.look(cx));
    cx.spawn(async (cx) => { for (;;) { this.command(await nextCommand(), cx); cx.notify(); } });
    cx.spawn(async (cx) => { this.models = JSON.parse(await readTextFile(`${appHome()}/mods/grill/voices.json`)); cx.notify(); });
    this.look(cx);
  }

  async close() {
    if (this.speaking) await say(["--stop"]);
  }

  reset() {
    this.round = null; this.answers = {}; this.at = 0; this.index = 0;
    this.state = "open"; // open → sending → sent, or moved (answered somewhere else)
    this.error = null; this.sawIdle = false; this.showIntro = false;
  }

  // ---- which round ----

  // Whoever opens the panel says which tab it is in: a pane mod isn't told, and the
  // focused tab is often another one.
  myTab() { return props()?.tab ?? panes().find((p) => p.mod === "grill" && p.tab === focused()?.tab)?.tab; }

  // The round to show: the one an agent in this tab asked last, else the tab's agent's latest.
  look(cx) {
    const tab = this.myTab(), ask = shared("grill.focus")?.[tab];
    if (ask && ask.at !== this.askAt) { this.askAt = ask.at; this.load(ask.terminal, cx); }
    else if (!ask && !this.askAt) {
      const mine = agents().filter((a) => a.tab === tab), agent = mine.find((a) => a.focused) ?? mine[0];
      if (agent) { this.askAt = -1; this.load(agent.address, cx); }
    }
    // A round is over once its agent works again: it was answered in the terminal.
    if (this.round && this.state === "open") {
      const status = agents().find((a) => a.address === this.terminal)?.status;
      if (status && status !== "working") this.sawIdle = true;
      else if (status === "working" && this.sawIdle) { this.state = "moved"; this.hush(cx); cx.notify(); }
    }
  }

  load(terminal, cx) {
    cx.spawn(async (cx) => {
      try {
        const raw = await readTextFile(`${STATE()}/${terminal.replace(/[^\w.-]/g, "_")}.json`);
        const saved = raw && JSON.parse(raw);
        if (!saved?.message || saved.at === this.at) return;
        const round = parseRound(saved.message);
        if (!round?.questions.length) return;
        this.hush(cx); this.reset();
        Object.assign(this, { round, terminal, at: saved.at });
        this.go(0, cx, false);
        if (shared("grill.sent")?.[terminal] === saved.at) { this.state = "sent"; cx.notify(); return; }
        if (Date.now() - saved.at < 60000 && this.reading()) this.say(cx);
      } catch (e) { this.error = String(e.message ?? e); }
      cx.notify();
    });
  }

  // ---- answering ----

  get q() { return this.round?.questions[this.index]; }
  get done() { return this.round.questions.filter((q) => answered(this.answers[q.key])).length; }

  edit(change) { if (this.q) this.answers[this.q.key] = { ...this.answers[this.q.key], ...change }; }

  go(index, cx, read = true) {
    if (!this.round || index < 0 || index >= this.round.questions.length) return;
    this.index = index;
    this.note.set_value(this.answers[this.q.key]?.note ?? "");
    this.scroll.scroll_to_item(0);
    this.hush(cx);
    if (read && this.reading() && this.state === "open") this.say(cx);
    cx.notify();
  }

  choose(id, cx) {
    if (this.state !== "open") return;
    const again = this.answers[this.q.key]?.option === id;
    this.edit({ option: again ? null : id, agree: false });
    if (!again) this.advance(cx);
    cx.notify();
  }

  agree(cx) {
    if (this.state !== "open" || !this.q?.recommendation) return;
    const again = this.answers[this.q.key]?.agree;
    this.edit({ agree: !again, option: null });
    if (!again) this.advance(cx);
    cx.notify();
  }

  // On to the next open question, after a moment to see the choice land.
  advance(cx) {
    const from = this.index, at = this.at, list = this.round.questions;
    this.hush(cx);
    cx.spawn(async (cx) => {
      await cx.sleep(350);
      if (this.index !== from || this.at !== at) return;
      const next = [...list.keys()].map((i) => (from + 1 + i) % list.length).find((i) => !answered(this.answers[list[i].key]));
      if (next !== undefined) this.go(next, cx);
    });
  }

  agreeToRest(cx) {
    for (const q of this.round.questions)
      if (q.recommendation && !answered(this.answers[q.key])) this.answers[q.key] = { agree: true };
    cx.notify();
  }

  send(cx) {
    if (this.state !== "open" || !this.round || !this.done) return;
    this.state = "sending"; this.error = null; this.hush(cx);
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["send", this.terminal, reply(this.round, this.answers)]);
        if (r.code !== 0) throw new Error(r.stderr?.trim() || "could not type into the agent's terminal");
        this.state = "sent";
        // Remembered, so a reloaded panel doesn't offer the same round again.
        setShared("grill.sent", { ...shared("grill.sent"), [this.terminal]: this.at });
      } catch (e) { this.state = "open"; this.error = `Not sent: ${e.message ?? e}`; }
      cx.notify();
    });
    cx.notify();
  }

  // ---- reading aloud ----

  reading() { return shared("grill.read") === true; }

  toggleReading(cx) {
    const on = !this.reading();
    setShared("grill.read", on);
    if (on) this.say(cx); else this.hush(cx);
  }

  // The picked model, and the voice last picked for it.
  get model() { return this.models?.find((m) => m.id === shared("grill.model")) ?? this.models?.[0]; }
  get voice() { const m = this.model, id = shared("grill.voices")?.[m?.id] ?? m?.voice; return m?.voices.find((v) => v.id === id); }

  // Picking lets you hear it: the question when reading is on, else a short line.
  pick(model, voice, cx) {
    setShared("grill.model", model.id);
    if (voice) setShared("grill.voices", { ...shared("grill.voices"), [model.id]: voice.id });
    const v = voice ?? model.voices.find((v) => v.id === (shared("grill.voices")?.[model.id] ?? model.voice));
    this.say(cx, this.reading() ? undefined : `This is ${v.name}. I can read each question to you, or only the ones you pick.`, model, v);
  }

  say(cx, line, model = this.model, voice = this.voice) {
    if (!this.round || !voice) return;
    this.error = null;
    const turn = this.speaking = {}, text = line ?? script(this.round, this.index);
    cx.spawn(async (cx) => {
      const r = await say([text, model.id, String(voice.id)], { timeout: 600000 }).catch((e) => ({ code: -1, stderr: String(e.message ?? e) }));
      if (this.speaking !== turn) return;
      this.speaking = null;
      if (r.code === 7) this.error = "Can't read aloud: this voice isn't installed yet. Run ~/.config/herdr-app/mods/grill/bin/install-voices.sh";
      else if (r.code > 0 && r.code < 128) this.error = `Can't read aloud: ${r.stderr?.trim().slice(0, 200) || `exit ${r.code}`}`;
      cx.notify();
    });
    cx.notify();
  }

  hush(cx) {
    if (!this.speaking) return;
    this.speaking = null;
    cx.spawn(async () => { await say(["--stop"]).catch(() => {}); });
    cx.notify();
  }

  // ---- keys (while the panel has the keyboard, and not its note) ----

  // keys.json can bind any of these: "grill.read", "grill.agree", "grill.next", …

  command(c, cx) {
    if (c === "focus") this.handle.focus();
    else if (c === "read") this.toggleReading(cx);
    else if (c === "voice") this.picking = !this.picking;
    else if (c === "send") this.send(cx);
    else if (c === "agree") this.agree(cx);
    else if (c === "next") this.go(this.index + 1, cx);
    else if (c === "back") this.go(this.index - 1, cx);
    else if (c === "say") { if (this.speaking) this.hush(cx); else this.say(cx); }
  }

  key(e, cx) {
    const k = e.key, m = e.modifiers;
    if (k === "enter" && (m.control || m.platform)) { this.send(cx); cx.stop_propagation(); return; }
    if (m.control || m.alt || m.platform || !this.round) return;
    if (k === "escape") this.handle.focus();
    else if (this.typing) return;
    else if (k === "left" || k === "k") this.go(this.index - 1, cx);
    else if (k === "right" || k === "j") this.go(this.index + 1, cx);
    else if (k === "enter") this.agree(cx);
    else if (k === "space") { if (this.speaking) this.hush(cx); else this.say(cx); }
    else if (k === "n") this.note.focus();
    else {
      const option = this.q.options[k.length === 1 ? k.charCodeAt(0) - 97 : -1];
      if (!option) return;
      this.choose(option.id, cx);
    }
    cx.stop_propagation();
  }

  // ---- drawing ----

  get size() { return shared("grill.size") ?? 17; }
  resize(step) { setShared("grill.size", SIZES[Math.max(0, Math.min(SIZES.length - 1, SIZES.indexOf(this.size) + step))]); }

  prose(id, text, t, size = this.size) {
    return div().w_full().min_w(0).text_size(size).line_height(1.6).text_color(t.foreground)
      .child(TextView.markdown(`${id}-${this.at}`, text).selectable());
  }

  button(id, label, t, onClick, { primary, enabled = true, hint } = {}) {
    return h_flex().id(id).h(34).px(14).gap(8).flex_none().items_center().rounded(8).text_size(14).border_1()
      .border_color(primary && enabled ? t.solid : t.border).bg(primary && enabled ? t.solid : t.raised)
      .text_color(!enabled ? t.dim : primary ? t.solid_foreground : t.foreground)
      .when(enabled, (e) => e.cursor_pointer().hover((s) => s.opacity(0.85)).on_click((_e, cx) => onClick(cx)))
      .child(label).when(!!hint, (e) => e.child(div().text_size(11).opacity(0.6).child(hint)));
  }

  chip(q, i, t) {
    const here = i === this.index, ok = answered(this.answers[q.key]);
    return div().id(`chip-${i}`).size(28).flex().flex_none().items_center().justify_center().rounded_full().text_size(13)
      .border_1().border_color(here ? t.accent : ok ? t.done : t.border).bg(here ? t.selected : t.background)
      .text_color(here ? t.foreground : ok ? t.done : t.muted).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.go(i, cx)).child(ok ? "✓" : String(i + 1));
  }

  header(t) {
    const on = this.reading();
    const small = (id, label, click) => div().id(id).h(28).px(9).flex().flex_none().items_center().rounded(6).text_size(13)
      .text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => { click(cx); cx.notify(); }).child(label);
    // Play reads this question and each one after it; stop ends that.
    const play = small("read", svg(`mods/grill/${on ? "stop" : "play"}.svg`).size(16), (cx) => this.toggleReading(cx))
      .text_color(on ? t.accent : t.foreground);
    return h_flex().flex_none().w_full().px(20).py(10).gap(6).items_center().border_b_1().border_color(t.border)
      .child(h_flex().flex_1().min_w(0).gap(6).flex_wrap().children((this.round?.questions ?? []).map((q, i) => this.chip(q, i, t))))
      .child(small("smaller", svg("mods/grill/minus.svg").size(16), () => this.resize(-1))).child(small("bigger", svg("mods/grill/plus.svg").size(16), () => this.resize(1)))
      .when(!!this.voice, (e) => e.child(small("voice", `${this.voice.name} ${this.picking ? "▴" : "▾"}`, () => { this.picking = !this.picking; }).tooltip("Model and voice"))).child(play);
  }

  picker(t) {
    const model = this.model, voice = this.voice;
    const pill = (id, label, on, click) => div().id(id).h(28).px(11).flex().flex_none().items_center().rounded(7).text_size(13).border_1()
      .border_color(on ? t.accent : t.border).bg(on ? t.selected : t.surface).text_color(on ? t.foreground : t.muted)
      .cursor_pointer().hover((s) => s.border_color(t.accent)).on_click((_e, cx) => { click(cx); cx.notify(); }).child(label);
    const row = (label, pills) => h_flex().w_full().gap(12).items_start()
      .child(div().w(112).pt(5).flex_none().text_size(13).text_color(t.muted).child(label))
      .child(h_flex().flex_1().min_w(0).gap(6).flex_wrap().children(pills));
    const groups = [...new Set(model.voices.map((v) => v.group))];
    return v_flex().id("picker").flex_none().w_full().max_h(320).overflow_y_scroll().px(20).py(14).gap(10).border_b_1().border_color(t.border)
      .child(row("Model", this.models.map((m) => pill(`model-${m.id}`, `${m.name} · ${m.note}`, m === model, (cx) => this.pick(m, null, cx)))))
      .children(groups.map((g) => row(g, model.voices.filter((v) => v.group === g)
        .map((v) => pill(`voice-${model.id}-${v.id}`, v.name, v === voice, (cx) => this.pick(model, v, cx))))));
  }

  option(o, q, t) {
    const chosen = this.answers[q.key]?.option === o.id, pick = q.pick === o.id;
    return h_flex().id(`opt-${q.key}-${o.id}`).w_full().items_start().gap(14).p(14).rounded(10).border_1()
      .border_color(chosen ? t.accent : t.border).bg(chosen ? t.selected : t.surface)
      .cursor_pointer().hover((s) => s.border_color(t.accent)).on_click((_e, cx) => this.choose(o.id, cx))
      .child(div().size(26).mt(1).flex().flex_none().items_center().justify_center().rounded(6).text_size(14).font_semibold()
        .bg(chosen ? t.accent : t.raised).text_color(chosen ? t.accent_foreground : t.muted).child(String.fromCharCode(65 + q.options.indexOf(o))))
      .child(v_flex().flex_1().min_w(0).gap(4).child(this.prose(`opt-${q.key}-${o.id}`, o.text, t))
        .when(pick, (e) => e.child(div().text_size(13).text_color(t.accent).child("Recommended"))));
  }

  recommendation(q, t) {
    const on = !!this.answers[q.key]?.agree;
    return v_flex().w_full().gap(12).p(16).rounded(10).border_1().border_color(on ? t.accent : t.border).bg(on ? t.selected : t.surface)
      .child(div().text_size(13).font_semibold().text_color(t.accent).child("Recommendation"))
      .child(this.prose(`rec-${q.key}`, q.recommendation, t))
      .child(h_flex().child(this.button("agree", on ? "✓ Agreed" : "Agree", t, (cx) => this.agree(cx), { primary: !on, enabled: this.state === "open", hint: "Enter" })));
  }

  status(t) {
    const line = this.error ? [this.error, t.blocked] : this.state === "sent" ? ["Sent. The agent has your answers.", t.done]
      : this.state === "moved" ? ["This round is over: it was answered somewhere else, or the agent moved on.", t.muted] : null;
    return line && div().w_full().px(20).py(8).text_size(13).line_height(1.45).text_color(line[1]).border_t_1().border_color(t.border).child(line[0]);
  }

  footer(t) {
    const n = this.round.questions.length, open = this.state === "open", rest = n - this.done;
    return h_flex().flex_none().w_full().px(20).py(12).gap(8).items_end().border_t_1().border_color(t.border)
      .child(this.button("back", svg("mods/grill/chevron-left.svg").size(18), t, (cx) => this.go(this.index - 1, cx), { enabled: this.index > 0 }).w(34).px(0).justify_center())
      .child(this.button("next", svg("mods/grill/chevron-right.svg").size(18), t, (cx) => this.go(this.index + 1, cx), { enabled: this.index < n - 1 }).w(34).px(0).justify_center())
      .child(h_flex().flex_1().min_w(0).gap(8).flex_wrap().justify_end()
        .when(open && rest > 0, (e) => e.child(this.button("rest", this.done ? "Agree to the rest" : "Agree to all", t, (cx) => this.agreeToRest(cx))))
        .child(this.button("send", this.state === "sending" ? "Sending…" : rest ? `Send ${this.done} of ${n}` : "Send answers", t,
          (cx) => this.send(cx), { primary: !rest, enabled: open && this.done > 0, hint: mac() ? "⌘ Enter" : "Ctrl Enter" })));
  }

  render(cx) {
    const t = theme(), q = this.q;
    const root = v_flex().id("grill").size_full().bg(t.background).font_family(FONT()).text_color(t.foreground)
      .track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx));
    if (!q) return root.items_center().justify_center().p(32).gap(6)
      .child(div().text_size(16).child("No questions yet"))
      .child(div().text_size(14).text_color(t.muted).child("When an agent here asks a grilling round, it shows up in this panel."))
      .when(!!this.error, (e) => e.child(div().text_size(13).text_color(t.blocked).child(this.error)));
    // A long preamble folds, so the question is what you see first.
    const long = this.round.intro.length > 280, shown = !long || this.showIntro;
    const fold = () => div().id("fold").text_size(13).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => { this.showIntro = !this.showIntro; cx.notify(); }).child(shown ? "▾ What the agent said first" : "▸ What the agent said first");
    const aside = (id, text) => div().w_full().pl(14).border_l_2().border_color(t.border).child(this.prose(id, text, t, this.size - 2).text_color(t.muted));
    const last = this.index === this.round.questions.length - 1;
    const column = v_flex().w_full().max_w(COLUMN).gap(18)
      .when(this.index === 0 && !!this.round.intro, (e) => e
        .when(long, (e) => e.child(fold())).when(shown, (e) => e.child(aside("intro", this.round.intro))))
      .child(v_flex().w_full().gap(6)
        .child(div().text_size(13).text_color(t.muted).child(`Question ${this.index + 1} of ${this.round.questions.length}${this.round.label ? ` · ${this.round.label}` : ""}`))
        .child(div().w_full().text_size(Math.round(this.size * 1.45)).line_height(1.3).font_semibold().child(q.title.replace(/[`*]/g, ""))))
      .when(!!q.body, (e) => e.child(this.prose(`body-${q.key}`, q.body, t)))
      .when(q.options.length > 0, (e) => e.child(v_flex().w_full().gap(10).children(q.options.map((o) => this.option(o, q, t)))))
      .when(!!q.after, (e) => e.child(this.prose(`after-${q.key}`, q.after, t)))
      .when(!!q.recommendation, (e) => e.child(this.recommendation(q, t)))
      .child(div().id("note").w_full().p(12).rounded(10).border_1().border_color(t.border).bg(t.surface).text_size(this.size - 1).line_height(1.5)
        .child(Textarea.new(this.note).w_full()))
      .when(last && !!this.round.outro, (e) => e.child(aside("outro", this.round.outro)));
    return root.child(this.header(t)).when(!!this.picking && !!this.voice, (e) => e.child(this.picker(t)))
      .child(div().id("scroll").flex_1().min_h(0).w_full().overflow_y_scrollbar().track_scroll(this.scroll)
        .child(v_flex().w_full().items_center().px(28).py(26).child(column)))
      .children([this.status(t)].filter(Boolean))
      .child(this.footer(t));
  }
}
