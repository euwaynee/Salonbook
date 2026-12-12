// Studio: a photo-led opening screen with a Book Appointment button, then one screen per step.
window.Designs.studio = {
  visible: (step) => [['step-service', 'step-time', 'step-details'][step - 1]],
  advanceOnSelect: false,

  setup(ctx) {
    const { salon, esc } = ctx;
    const { cover, gallery } = salon.photos;
    const logo = salon.logo ? `<img class="hero-logo" src="${esc(salon.logo)}" alt="">` : '';
    const tel = salon.phone.replace(/[^\d+]/g, '');
    const hero = document.createElement('section');
    hero.id = 'studio-hero';
    hero.innerHTML = `
      <div class="hero-cover">${cover ? `<img src="${esc(cover.url)}" alt="${esc(salon.name)}">` : logo}</div>
      ${gallery.length ? `<div class="hero-gallery">${gallery.map((p) => `<img src="${esc(p.url)}" alt="Photo from ${esc(salon.name)}" loading="lazy">`).join('')}</div>` : ''}
      <h1>${esc(salon.name)}</h1>
      ${salon.address ? `<p class="muted">${esc(salon.address)}</p>` : ''}
      <p class="hero-today">${esc(BookingLogic.todayLine(ctx.today, salon.hours, ctx.closures))}</p>
      <div class="hero-actions">
        ${tel ? `<a class="btn ghost small" href="tel:${esc(tel)}">Call</a>` : ''}
        ${salon.address ? `<a class="btn ghost small" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(salon.address)}">Directions</a>` : ''}
        <button type="button" class="ghost small" id="share-btn">Share</button>
      </div>`;
    document.getElementById('flow').prepend(hero);

    const share = document.getElementById('share-btn');
    share.onclick = async () => {
      const url = location.origin + location.pathname;
      if (navigator.share) return navigator.share({ title: salon.name, url }).catch(() => {});
      try { await navigator.clipboard.writeText(url); share.textContent = 'Link copied'; }
      catch { prompt('Copy this link', url); }
    };

    // Tabs: Services is the normal first step; Hours and Policy stand in for it.
    const services = document.getElementById('step-service');
    const fmtDay = (h) => (h ? `${ctx.fmtTime(h[0])} to ${ctx.fmtTime(h[1])}` : 'Closed');
    const panels = [['services', 'Services', services]];
    const panel = (id, label, html) => {
      const el = document.createElement('section');
      el.id = `studio-${id}`; el.className = 'step hide'; el.innerHTML = html;
      services.after(el); panels.push([id, label, el]);
    };
    if (salon.policy) panel('policy', 'Policy', `<p>${esc(salon.policy)}</p>`);
    panel('hours', 'Hours', `<dl class="hours-list">${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
      .map((d, i) => `<div><dt>${d}</dt><dd>${fmtDay(salon.hours[i])}</dd></div>`).join('')}</dl>`);
    panels.sort((a, b) => ['services', 'hours', 'policy'].indexOf(a[0]) - ['services', 'hours', 'policy'].indexOf(b[0]));
    const tabs = document.createElement('div');
    tabs.id = 'studio-tabs'; tabs.className = 'tabs';
    tabs.innerHTML = panels.map(([id, label]) => `<button type="button" data-tab="${id}">${label}</button>`).join('');
    services.before(tabs);
    this.tab = (name) => {
      panels.forEach(([id, , el]) => el.classList.toggle('hide', id !== name));
      tabs.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.tab === name); b.setAttribute('aria-pressed', b.dataset.tab === name); });
    };
    tabs.onclick = (e) => { const b = e.target.closest('button'); if (b) this.tab(b.dataset.tab); };

    ctx.actionBar('<span class="bar-note" role="status"></span><button type="button" id="next-btn">Book Appointment</button>', () => this.tab('services'));
  },

  onStep(step) {
    const first = step === 1;
    ['studio-hero', 'studio-tabs'].forEach((id) => document.getElementById(id).classList.toggle('hide', !first));
    document.querySelectorAll('#studio-hours, #studio-policy').forEach((el) => el.classList.add('hide'));
    if (first) this.tab('services');
  },
  onSelect() { document.querySelector('#action-bar .bar-note').textContent = ''; },
};
