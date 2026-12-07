const output = document.getElementById("trip");
const id = location.pathname.startsWith("/trip/")
  ? location.pathname.split("/")[2]
  : localStorage.getItem("ts:last");
const snap = JSON.parse(localStorage.getItem("ts:snapshot:" + id) || "null");
function line(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  output.append(el);
}
if (!snap) {
  line("p", "Open a trip while online to save a copy on this device.");
} else {
  line("h2", snap.trip.name);
  line("p", snap.trip.start_date + " — " + snap.trip.end_date);
  line("h3", "Route");
  for (const s of snap.stops)
    line("p", s.name + (s.mode_to_next ? " · " + s.mode_to_next : ""));
  line("h3", "Expenses");
  const places = new Intl.NumberFormat("en", {
    style: "currency",
    currency: snap.trip.base_currency,
  }).resolvedOptions().maximumFractionDigits;
  for (const e of snap.expenses.filter((e) => !e.deleted_at)) {
    const n = e.amount_minor.padStart(places + 1, "0");
    line(
      "p",
      e.title +
        " · " +
        snap.trip.base_currency +
        " " +
        (places ? n.slice(0, -places) + "." + n.slice(-places) : n),
    );
  }
}
