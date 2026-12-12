// Booking page decisions that need no browser. Loaded by book.js and by the tests.
(function (root) {
  const DESIGNS = ['classic', 'studio', 'express'];
  // Dates are the salon's own 'YYYY-MM-DD'; all arithmetic is UTC so no phone's timezone can shift a day.
  const utc = (date) => new Date(date + 'T00:00:00Z');
  const part = (d, opts) => d.toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });
  const time = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const openHours = (date, hours, closures) =>
    ((closures || []).some((c) => c.start <= date && date <= c.end) ? null : hours[utc(date).getUTCDay()] || null);

  function stripDays(today, hours, closures, count = 14) {
    return Array.from({ length: count }, (_, i) => {
      const d = utc(today);
      d.setUTCDate(d.getUTCDate() + i);
      const date = d.toISOString().slice(0, 10);
      return { date, dow: part(d, { weekday: 'short' }), day: d.getUTCDate(), month: part(d, { month: 'long' }), closed: !openHours(date, hours, closures) };
    });
  }
  function todayLine(today, hours, closures) {
    const h = openHours(today, hours, closures);
    return h ? `Open today ${time(h[0])} to ${time(h[1])}` : 'Closed today';
  }
  function pickDesign(saved, search) {
    const asked = new URLSearchParams(search).get('design');
    if (DESIGNS.includes(asked)) return { design: asked, preview: true };
    return { design: DESIGNS.includes(saved) ? saved : 'classic', preview: false };
  }
  const startView = (search) => (new URLSearchParams(search).get('code') ? 'status' : 'flow');

  // The furthest screen that has what it needs: history can outlive the choices (reload, discarded tab).
  const reachableStep = (target, sel) => (!sel.service ? 1 : !sel.time ? Math.min(target, 2) : target);

  const api = { stripDays, todayLine, pickDesign, startView, reachableStep };
  if (typeof module !== 'undefined') module.exports = api;
  else root.BookingLogic = api;
})(this);
