// Express: services first, a bar with the choice and Next, then time and details on one screen.
window.Designs.express = {
  visible: (step) => (step === 1 ? ['step-service'] : ['step-time', 'step-details']),
  advanceOnSelect: false,

  setup(ctx) {
    ctx.actionBar('<span class="bar-note" role="status"></span><button type="button" id="next-btn">Next</button>', () => {});
  },
  onSelect({ sel, esc, money }) {
    document.querySelector('#action-bar .bar-note').innerHTML = `<b>${esc(sel.service.name)}</b><small>${money(sel.service.price)} · ${sel.service.duration_min} min</small>`;
  },
  // The details form is on screen before a time is picked, so booking waits for one.
  onStep(step, { sel, preview }) {
    document.getElementById('book-btn').disabled = preview || !sel.time;
    if (!sel.time) document.getElementById('summary').textContent = 'Choose a time above.';
  },
};
