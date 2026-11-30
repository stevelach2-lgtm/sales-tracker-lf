import * as logic from './logic.mjs';

const SUPABASE_URL = 'https://gktnrjtmuxhnxggqgpny.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdrdG5yanRtdXhobnhnZ3FncG55Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ5MTM3NjUsImV4cCI6MjA5MDQ4OTc2NX0.oTH6Gd1O2fRH5eaJsVSk2hSTVZmXCApf2_SNPQ5Qb-o';
const GOAL_KEY = 'flip-monthly-goal';

const SEASONS = [
  { category: 'Walk-behind blower', season: 'Fall' },
  { category: 'Snow blower', season: 'Winter' },
  { category: 'Push mower', season: 'Spring' },
  { category: 'Zero-turn mower', season: 'Late winter/Spring' },
  { category: 'Commercial walk-behind mower', season: 'Late winter/Spring' }
];

const state = {
  demo: false,
  sb: null,
  session: null,
  screen: 'home',
  home: null,
  deals: null,
  item: null,
  busy: false,
  error: '',
  toast: '',
  pull: '',
  query: '',
  status: 'All',
  add: blankAdd(),
  sold: { price: '', fees: '', result: null },
  repair: { cost: '', note: '' },
  label: null,
  scan: null,
  notify: { dealsEnabled: true, listByEnabled: true, ready: false, on: false }
};

function blankAdd() {
  return {
    item: '', category: '', paid: '', usedValue: '', storage: '',
    asking: '', offer: '', dealRow: null, photo: '', photoType: '', preview: ''
  };
}

function demoDeals() {
  const settings = { targetRoi: 0.3, expectedFees: null };
  const rows = [
    { row: 20, item: 'Scag 36" walk-behind', listingUrl: 'https://example.com/scag-36', location: 'Howell', asking: 300, usedValue: 575, suggestedOffer: 240, estProfit: 335, verdict: 'Strong if it runs.', status: 'Watching' },
    { row: 21, item: 'Scag 32" walk-behind', listingUrl: 'https://example.com/scag-32', location: 'Stratford', asking: 450, usedValue: 600, suggestedOffer: 360, estProfit: 240, verdict: 'Close. Check the deck.', status: 'Watching' },
    { row: 22, item: 'Ariens 1128 snow blower', listingUrl: 'https://example.com/ariens', location: 'Vineland', asking: 400, usedValue: 500, suggestedOffer: 320, estProfit: 180, verdict: 'Asking is a bit high.', status: 'Watching' }
  ];
  return logic.rankDeals(rows).map((deal) => logic.presentDeal(deal, settings, SEASONS));
}

function demoItems() {
  return [
    {
      sku: 'FLP-0102', item: 'Scag 36" walk-behind', category: 'Commercial walk-behind mower',
      status: 'In storage', paid: 240, repairs: 40, storage: 'Barn', peak: 'Feb, Mar, Apr, May',
      listBy: '2027-02-20', boughtDate: '2026-11-12', estIfUnsold: 335, roi: 0.48, daysHeld: 18,
      usedValue: 575, asking: 300, photoUrl: photoArt('Scag'), shown: null
    },
    {
      sku: 'FLP-0104', item: 'Ariens 1128 snow blower', category: 'Snow blower',
      status: 'Bought', paid: 320, repairs: 0, storage: 'Shed', peak: 'Oct, Nov, Dec, Jan',
      listBy: '2026-12-01', boughtDate: '2026-11-20', estIfUnsold: 180, daysHeld: 10,
      usedValue: 500, photoUrl: photoArt('Ariens'), shown: null
    },
    {
      sku: 'FLP-0090', item: 'Stihl backpack blower', category: 'Backpack blower',
      status: 'Sold', paid: 180, repairs: 20, fees: 15, soldPrice: 420, soldDate: '2026-11-18',
      netProfit: 205, profitPct: 0.95, storage: 'Garage', daysHeld: 21, shown: null
    }
  ].map((item) => Object.assign(item, { shown: logic.displayMoney(item), url: logic.itemUrl(item.sku) }));
}

function photoArt(label) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="100%" height="100%" fill="#C2410C"/><text x="50%" y="54%" fill="white" font-size="64" text-anchor="middle" font-family="sans-serif">' + label + '</text></svg>';
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

function demoHome() {
  const items = demoItems();
  return {
    today: '2026-11-30',
    settings: { targetRoi: 0.3, monthlyGoal: null, expectedFees: null },
    summary: {
      realizedProfit: 1840,
      tiedUp: 2150,
      averageRoi: 0.38,
      targetRoi: 0.3,
      monthProfit: 1240,
      goal: goalNumber(null),
      goalFromSheet: false,
      listSoon: items.filter((item) => item.sku !== 'FLP-0090')
    },
    items,
    categories: ['Commercial walk-behind mower', 'Snow blower', 'Push mower', 'Zero-turn mower'],
    locations: ['Barn', 'Shed', 'Garage']
  };
}

function $(tag, attrs, kids) {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([key, value]) => {
    if (value == null || value === false) return;
    if (key === 'class') node.className = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value);
  });
  [].concat(kids || []).forEach((kid) => {
    if (kid == null || kid === false) return;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  });
  return node;
}

function money(value) {
  const text = logic.formatMoney(value);
  return text || '—';
}

function goalNumber(fromSheet) {
  if (fromSheet != null) return fromSheet;
  const saved = moneyNumber(localStorage.getItem(GOAL_KEY));
  return saved == null ? logic.DEFAULT_MONTHLY_GOAL : saved;
}

function moneyNumber(value) {
  return logic.money(value);
}

function route() {
  const params = new URLSearchParams(location.search);
  const path = location.pathname;
  let screen = params.get('screen') || 'home';
  if (!params.get('screen')) {
    if (path.endsWith('/deals')) screen = 'deals';
    else if (path.endsWith('/settings')) screen = 'settings';
    else if (path.endsWith('/item')) screen = 'item';
  }
  return { screen, sku: params.get('sku') || '', demo: params.get('demo') === '1' };
}

function show(screen, sku) {
  state.screen = screen;
  state.error = '';
  const url = new URL(location.href);
  url.searchParams.delete('screen');
  if (state.demo) url.searchParams.set('demo', '1');
  if (screen === 'item' && sku) {
    url.pathname = '/flip/item';
    url.searchParams.set('sku', sku);
  } else if (screen === 'deals') {
    url.pathname = '/flip/deals';
    url.searchParams.delete('sku');
  } else if (screen === 'settings') {
    url.pathname = '/flip/settings';
    url.searchParams.delete('sku');
  } else if (screen === 'home' || screen === 'items') {
    url.pathname = '/flip/';
    url.searchParams.delete('sku');
    if (screen === 'items') url.searchParams.set('screen', 'items');
  } else {
    url.searchParams.set('screen', screen);
    if (sku) url.searchParams.set('sku', sku);
  }
  history.pushState({}, '', url);
  openScreen();
}

async function openScreen() {
  try {
    if (state.screen === 'deals') await loadDeals();
    else if (state.screen === 'item') await loadItem(new URLSearchParams(location.search).get('sku'));
    else if (state.screen === 'home' || state.screen === 'items' || state.screen === 'add') await loadHome();
    if (state.screen === 'add' && state.demo && state.seedAdd && !state.add.item) {
      state.seedAdd = false;
      Object.assign(state.add, {
        item: 'Scag 36" walk-behind', category: 'Commercial walk-behind mower',
        paid: '240', usedValue: '575', asking: '300', offer: '240', storage: 'Barn'
      });
    }
    if (state.screen === 'sold' && state.demo && state.seedSold && !state.sold.result) {
      state.seedSold = false;
      const item = state.item || demoItems()[0];
      state.item = item;
      state.sold = {
        price: '520',
        fees: '25',
        result: logic.instantProfit({ soldPrice: 520, fees: 25, paid: item.paid, repairs: item.repairs })
      };
    }
  } catch (error) {
    state.error = error.message || 'Try again.';
  }
  render();
}

async function boot() {
  const here = route();
  state.demo = here.demo;
  state.screen = here.screen;
  state.seedAdd = here.screen === 'add';
  state.seedSold = here.screen === 'sold';
  if (state.demo) {
    state.home = demoHome();
    state.deals = { deals: demoDeals(), settings: state.home.settings };
    if (here.sku) state.item = demoItems().find((item) => item.sku === here.sku) || demoItems()[0];
    else state.item = demoItems()[0];
    await openScreen();
    return;
  }
  state.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const { data } = await state.sb.auth.getSession();
  state.session = data.session;
  if (!state.session) {
    state.screen = 'login';
    render();
    return;
  }
  await openScreen();
  loadNotify();
}

async function api(path, options) {
  const headers = Object.assign({
    Authorization: 'Bearer ' + state.session.access_token
  }, (options && options.headers) || {});
  if (options && options.body) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, {
    method: (options && options.method) || 'GET',
    headers,
    body: options && options.body,
    cache: 'no-store'
  });
  const body = await response.json().catch(() => ({}));
  if (response.status === 401) {
    state.session = null;
    state.screen = 'login';
    render();
    throw new Error('Sign in again.');
  }
  if (!response.ok) throw new Error(body.error || 'Try again.');
  return body;
}

async function loadHome() {
  if (state.demo) {
    state.home = demoHome();
    return;
  }
  state.home = await api('/api/flip?view=home');
}

async function loadDeals() {
  state.pull = 'Checking for new deals...';
  render();
  if (state.demo) {
    state.deals = { deals: demoDeals(), settings: demoHome().settings };
    state.pull = '';
    return;
  }
  state.deals = await api('/api/flip?view=deals');
  state.pull = '';
}

async function loadItem(sku) {
  if (state.demo) {
    state.item = demoItems().find((item) => item.sku === sku) || demoItems()[0];
    return;
  }
  const body = await api('/api/flip?view=item&sku=' + encodeURIComponent(sku || ''));
  state.item = body.item;
  if (!state.home) state.home = { settings: body.settings };
  else state.home.settings = body.settings;
}

async function loadNotify() {
  try {
    const meta = await api('/api/flip?view=meta');
    state.notify.ready = !!meta.vapidPublicKey;
    state.notify.dealsEnabled = meta.notify.dealsEnabled !== false;
    state.notify.listByEnabled = meta.notify.listByEnabled !== false;
    state.notify.on = typeof Notification !== 'undefined' && Notification.permission === 'granted';
    render();
  } catch (error) {
    state.notify.ready = false;
  }
}

function render() {
  const root = document.getElementById('app');
  root.replaceChildren();
  if (state.error) root.append($('div', { class: 'banner', role: 'alert' }, state.error));
  if (state.screen === 'login') root.append(loginView());
  else if (state.screen === 'deals') root.append(dealsView());
  else if (state.screen === 'item') root.append(itemView());
  else if (state.screen === 'add') root.append(addView());
  else if (state.screen === 'sold') root.append(soldView());
  else if (state.screen === 'repair') root.append(repairView());
  else if (state.screen === 'label') root.append(labelView());
  else if (state.screen === 'items') root.append(itemsView());
  else if (state.screen === 'settings') root.append(settingsView());
  else root.append(homeView());
  if (state.screen !== 'login' && state.screen !== 'label') root.append(nav());
  if (state.toast) root.append($('div', { class: 'toast' }, state.toast));
  if (state.scan) root.append(state.scan);
}

function loginView() {
  const email = $('input', { type: 'email', placeholder: 'Email', autocomplete: 'username' });
  const pass = $('input', { type: 'password', placeholder: 'Password', autocomplete: 'current-password' });
  const button = $('button', { class: 'btn', type: 'button', onclick: async () => {
    button.disabled = true;
    try {
      const { data, error } = await state.sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      if (error) throw error;
      state.session = data.session;
      state.screen = route().screen === 'login' ? 'home' : route().screen;
      await openScreen();
    } catch (error) {
      state.error = error.message || 'Check the email and password.';
      render();
    }
  } }, 'Sign in');
  return $('div', {}, [
    $('header', { class: 'top' }, [$('h1', {}, 'Flip'), $('p', {}, 'Same sign-in as your sales tracker')]),
    $('div', { class: 'wrap' }, [
      $('div', { class: 'card' }, [
        $('p', {}, 'Use the email and password you already use for the sales tracker.'),
        email, pass, button
      ])
    ])
  ]);
}

function homeView() {
  const home = state.home || { summary: {}, settings: {} };
  const summary = home.summary || {};
  const goal = summary.goalFromSheet ? summary.goal : goalNumber(null);
  const month = summary.monthProfit || 0;
  const width = goal > 0 ? Math.min(100, Math.round((month / goal) * 100)) : 0;
  const avg = summary.averageRoi;
  const target = summary.targetRoi == null ? 0.3 : summary.targetRoi;
  const above = avg != null && avg >= target;
  return $('div', {}, [
    $('header', { class: 'top' }, [$('h1', {}, 'Flip'), $('p', {}, 'Buys and profit')]),
    $('div', { class: 'wrap' }, [
      $('div', { class: 'card' }, [
        $('div', { class: 'kicker' }, 'Profit so far'),
        $('div', { class: 'big' }, money(summary.realizedProfit || 0))
      ]),
      $('div', { class: 'row' }, [
        $('div', { class: 'card' }, [
          $('div', { class: 'kicker' }, 'Tied up'),
          $('div', { class: 'big', style: 'font-size:28px' }, money(summary.tiedUp || 0))
        ]),
        $('div', { class: 'card' }, [
          $('div', { class: 'kicker' }, 'Average return'),
          $('div', { class: 'big ' + (above ? 'good' : ''), style: 'font-size:28px' }, avg == null ? '—' : logic.formatPercent(avg)),
          $('p', { class: 'sub' }, 'Goal ' + logic.formatPercent(target))
        ])
      ]),
      $('div', { class: 'card' }, [
        $('div', { class: 'kicker' }, 'This month'),
        $('div', { class: 'bar' }, $('div', { style: 'width:' + width + '%' })),
        $('p', { class: 'sub' }, money(month) + ' of ' + money(goal))
      ]),
      $('div', { class: 'card' }, [
        $('div', { class: 'kicker' }, 'List soon'),
        ...((summary.listSoon || []).length ? summary.listSoon.map(soonRow) : [$('p', { class: 'sub' }, 'Nothing coming up.')])
      ]),
      $('button', { class: 'btn', type: 'button', onclick: () => { state.add = blankAdd(); show('add'); } }, 'Add a buy'),
      $('button', { class: 'btn-ghost', type: 'button', onclick: () => startScan() }, 'Scan a code')
    ])
  ]);
}

function soonRow(item) {
  return $('button', { class: 'list-btn', type: 'button', onclick: () => show('item', item.sku) }, [
    $('strong', {}, item.item || item.sku),
    $('span', {}, (item.listBy ? 'List by ' + item.listBy : item.peak || '') + (item.storage ? ' · ' + item.storage : ''))
  ]);
}

function dealsView() {
  const deals = (state.deals && state.deals.deals) || [];
  const settings = (state.deals && state.deals.settings) || { targetRoi: 0.3 };
  const scroller = $('div', { class: 'wrap', id: 'deals' }, [
    state.pull ? $('p', { class: 'note' }, state.pull) : $('p', { class: 'note' }, 'Pull down to check for new deals.'),
    ...deals.map((deal) => dealCard(deal, settings))
  ]);
  let startY = 0;
  scroller.addEventListener('touchstart', (event) => { startY = event.touches[0].clientY; }, { passive: true });
  scroller.addEventListener('touchend', (event) => {
    if (window.scrollY > 8) return;
    if (event.changedTouches[0].clientY - startY > 70) loadDeals().then(render).catch((error) => { state.error = error.message; render(); });
  });
  return $('div', {}, [
    $('header', { class: 'top' }, [$('h1', {}, 'Deals'), $('p', {}, 'Best profit first')]),
    deals.length ? scroller : $('div', { class: 'wrap' }, $('p', {}, 'No deals yet.'))
  ]);
}

function dealCard(deal, settings) {
  const target = logic.formatPercent(settings.targetRoi == null ? 0.3 : settings.targetRoi);
  const tone = deal.askingVsMax === 'under' ? 'good' : deal.askingVsMax === 'over' ? 'bad' : '';
  return $('article', { class: 'card deal' }, [
    deal.seasonLabel ? $('span', { class: 'pill' }, deal.seasonLabel) : null,
    deal.meetsTarget ? $('span', { class: 'pill flag' }, 'Meets ' + target) : (deal.askingVsMax === 'over' ? $('span', { class: 'pill flag no' }, 'Below ' + target) : null),
    $('h2', {}, deal.item),
    $('p', { class: 'meta' }, deal.location || ''),
    $('div', { class: 'pair' }, [$('span', {}, 'Asking'), $('b', { class: tone }, money(deal.asking))]),
    $('div', { class: 'pair' }, [$('span', {}, 'Max I should pay'), $('b', { class: tone }, deal.maxBuy == null ? '—' : money(deal.maxBuy))]),
    $('div', { class: 'pair' }, [$('span', {}, 'Suggested offer'), $('b', {}, money(deal.suggestedOffer))]),
    $('div', { class: 'pair' }, [$('span', {}, 'Est. profit'), $('b', {}, money(logic.looseMoney(deal.estProfit)))]),
    deal.feesAssumedZero ? $('p', { class: 'note' }, 'Fees counted as $0.') : null,
    deal.verdict ? $('p', { class: 'note' }, deal.verdict) : null,
    deal.listingUrl ? $('a', { href: deal.listingUrl, target: '_blank', rel: 'noopener' }, 'Open listing') : null,
    $('button', { class: 'btn', type: 'button', onclick: () => startBuyFromDeal(deal) }, 'Bought it')
  ]);
}

function startBuyFromDeal(deal) {
  state.add = Object.assign(blankAdd(), {
    item: deal.item,
    paid: deal.suggestedOffer == null ? '' : String(logic.money(deal.suggestedOffer) ?? ''),
    usedValue: deal.usedValue == null ? '' : String(logic.money(deal.usedValue) ?? ''),
    asking: deal.asking == null ? '' : String(logic.money(deal.asking) ?? ''),
    offer: deal.suggestedOffer == null ? '' : String(logic.money(deal.suggestedOffer) ?? ''),
    category: deal.seasonCategory || '',
    dealRow: deal.row,
    listingUrl: deal.listingUrl,
    location: deal.location
  });
  show('add');
}

function itemView() {
  const item = state.item;
  if (!item) return $('div', { class: 'wrap' }, 'That item is not on the sheet.');
  const shown = item.shown || logic.displayMoney(item);
  return $('div', {}, [
    $('header', { class: 'top' }, [$('h1', {}, item.item || 'Item'), $('p', {}, item.sku || '')]),
    $('div', { class: 'wrap' }, [
      item.photoUrl ? $('img', { class: 'photo', alt: '', src: item.photoUrl }) : $('div', { class: 'photo' }),
      $('div', { class: 'card' }, [
        $('span', { class: 'pill' }, item.status || 'No status'),
        $('div', { class: 'pair' }, [$('span', {}, 'Paid'), $('b', {}, money(item.paid))]),
        $('div', { class: 'pair' }, [$('span', {}, 'Repairs'), $('b', {}, money(item.repairs))]),
        $('div', { class: 'pair' }, [$('span', {}, 'Storage'), $('b', {}, item.storage || '—')]),
        $('div', { class: 'pair' }, [$('span', {}, 'List by'), $('b', {}, item.listBy || '—')]),
        shown.daysHeld != null ? $('div', { class: 'pair' }, [$('span', {}, 'Days held'), $('b', {}, String(shown.daysHeld))]) : null
      ]),
      $('div', { class: 'card' }, [
        $('div', { class: 'kicker' }, shown.source === 'sheet' ? 'Profit' : 'Profit estimate'),
        $('div', { class: 'big ' + ((shown.profit || 0) < 0 ? 'bad' : 'good') }, money(shown.profit)),
        $('p', { class: 'sub' }, shown.roi == null ? '' : logic.formatPercent(shown.roi) + ' return')
      ]),
      $('button', { class: 'btn', type: 'button', onclick: () => { state.repair = { cost: '', note: '' }; show('repair', item.sku); } }, 'Log a repair'),
      $('button', { class: 'btn-ghost', type: 'button', onclick: () => markListed(item) }, 'Mark listed'),
      $('button', { class: 'btn', type: 'button', onclick: () => { state.sold = { price: '', fees: '', result: null }; show('sold', item.sku); } }, 'Mark sold')
    ])
  ]);
}

function addView() {
  const home = state.home || { settings: { targetRoi: 0.3 }, categories: [], locations: [] };
  const settings = home.settings || { targetRoi: 0.3 };
  const quote = logic.maxBuy({
    resale: state.add.usedValue,
    fees: settings.expectedFees,
    repairs: 0,
    target: settings.targetRoi == null ? 0.3 : settings.targetRoi
  });
  const paid = logic.money(state.add.paid);
  const asking = logic.money(state.add.asking);
  const compare = asking != null ? asking : paid;
  const tone = quote.price == null || compare == null ? '' : (compare <= quote.price ? 'good' : 'bad');
  const name = $('input', { value: state.add.item, oninput: (event) => { state.add.item = event.target.value; } });
  const paidInput = $('input', { inputmode: 'decimal', value: state.add.paid, oninput: (event) => { state.add.paid = event.target.value; paintQuote(); } });
  const resale = $('input', { inputmode: 'decimal', value: state.add.usedValue, oninput: (event) => { state.add.usedValue = event.target.value; paintQuote(); } });
  const storage = $('input', { value: state.add.storage, placeholder: 'Or type a spot', oninput: (event) => { state.add.storage = event.target.value; } });
  const file = $('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none', onchange: (event) => readPhoto(event.target.files[0]) });
  return $('div', {}, [
    $('header', { class: 'top' }, [$('h1', {}, 'Add a buy'), $('p', {}, 'Photo, price, and where it sits')]),
    $('div', { class: 'wrap' }, [
      state.add.preview ? $('img', { class: 'photo', alt: '', src: state.add.preview }) : null,
      $('button', { class: 'btn-ghost photo-btn', type: 'button', onclick: () => file.click() }, 'Take a photo'),
      file,
      $('label', {}, 'What is it?'), name,
      $('label', {}, 'Category'),
      $('div', { class: 'chips' }, (home.categories || []).slice(0, 8).map((category) => $('button', {
        type: 'button',
        class: 'chip' + (state.add.category === category ? ' on' : ''),
        onclick: () => { state.add.category = category; render(); }
      }, category))),
      $('label', {}, 'Paid'), paidInput,
      $('label', {}, 'What could it sell for?'), resale,
      $('div', { class: 'card' }, [
        state.add.asking ? $('div', { class: 'pair' }, [$('span', {}, 'Asking'), $('b', { id: 'ask-tone', class: tone }, money(state.add.asking))]) : null,
        state.add.offer ? $('div', { class: 'pair' }, [$('span', {}, 'Suggested offer'), $('b', {}, money(state.add.offer))]) : null,
        $('div', { class: 'pair' }, [$('span', {}, 'Max I should pay'), $('b', { id: 'max-buy', class: tone }, quote.price == null ? '—' : money(quote.price))]),
        quote.feesAssumedZero && quote.price != null ? $('p', { class: 'note' }, 'Fees counted as $0.') : null
      ]),
      $('label', {}, 'Storage spot'),
      $('div', { class: 'chips' }, (home.locations || []).map((spot) => $('button', {
        type: 'button',
        class: 'chip' + (state.add.storage === spot ? ' on' : ''),
        onclick: () => { state.add.storage = spot; storage.value = spot; render(); }
      }, spot))),
      storage,
      $('button', { class: 'btn', type: 'button', disabled: state.busy, onclick: () => saveBuy() }, state.busy ? 'Saving...' : 'Save buy')
    ])
  ]);
}

function soldView() {
  const item = state.item || {};
  const price = $('input', { inputmode: 'decimal', value: state.sold.price, oninput: (event) => { state.sold.price = event.target.value; } });
  const fees = $('input', { inputmode: 'decimal', value: state.sold.fees, placeholder: '0', oninput: (event) => { state.sold.fees = event.target.value; } });
  const result = state.sold.result;
  return $('div', {}, [
    $('header', { class: 'top' }, [$('h1', {}, 'Mark sold'), $('p', {}, item.item || '')]),
    $('div', { class: 'wrap' }, [
      $('label', {}, 'Sold price'), price,
      $('label', {}, 'Selling fees'), fees,
      $('button', { class: 'btn', type: 'button', disabled: state.busy, onclick: () => saveSold() }, state.busy ? 'Saving...' : 'Save sale'),
      result ? $('div', { class: 'card' }, [
        $('div', { class: 'kicker' }, 'You made'),
        $('div', { class: 'big ' + (result.profit < 0 ? 'bad' : 'good') }, money(result.profit)),
        $('p', { class: 'sub' }, result.roi == null ? 'No return yet' : logic.formatPercent(result.roi) + ' return')
      ]) : null
    ])
  ]);
}

function repairView() {
  const cost = $('input', { inputmode: 'decimal', value: state.repair.cost, oninput: (event) => { state.repair.cost = event.target.value; } });
  const note = $('textarea', { placeholder: 'What did you fix?', oninput: (event) => { state.repair.note = event.target.value; } }, state.repair.note);
  return $('div', {}, [
    $('header', { class: 'top' }, [$('h1', {}, 'Log a repair'), $('p', {}, (state.item && state.item.item) || '')]),
    $('div', { class: 'wrap' }, [
      $('label', {}, 'Cost'), cost,
      $('label', {}, 'Note'), note,
      $('button', { class: 'btn', type: 'button', disabled: state.busy, onclick: () => saveRepair() }, state.busy ? 'Saving...' : 'Add repair')
    ])
  ]);
}

function itemsView() {
  const items = ((state.home && state.home.items) || []).filter((item) => {
    const status = state.status === 'All' || logic.normalizeHeader(item.status) === logic.normalizeHeader(state.status);
    const hay = (item.item + ' ' + item.sku).toLowerCase();
    return status && (!state.query || hay.includes(state.query.toLowerCase()));
  });
  const filters = ['All', 'Bought', 'In storage', 'Listed', 'Sold', 'Watching'];
  return $('div', {}, [
    $('header', { class: 'top' }, [$('h1', {}, 'Items'), $('p', {}, 'Search by name or code')]),
    $('div', { class: 'wrap' }, [
      $('input', { id: 'item-search', placeholder: 'Search', value: state.query, oninput: (event) => {
        state.query = event.target.value;
        const pos = event.target.selectionStart;
        render();
        const again = document.getElementById('item-search');
        if (again) { again.focus(); again.setSelectionRange(pos, pos); }
      } }),
      $('div', { class: 'chips' }, filters.map((name) => $('button', {
        type: 'button',
        class: 'chip' + (state.status === name ? ' on' : ''),
        onclick: () => { state.status = name; render(); }
      }, name))),
      ...items.map((item) => $('button', { class: 'list-btn', type: 'button', onclick: () => show('item', item.sku) }, [
        $('strong', {}, item.item || item.sku),
        $('span', {}, [item.sku, item.status, item.storage].filter(Boolean).join(' · '))
      ]))
    ])
  ]);
}

function settingsView() {
  const fromSheet = state.home && state.home.summary && state.home.summary.goalFromSheet;
  const goal = $('input', { inputmode: 'decimal', value: String(goalNumber(fromSheet ? state.home.summary.goal : null)) });
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  return $('div', {}, [
    $('header', { class: 'top' }, [$('h1', {}, 'Settings'), $('p', {}, 'Alerts and the monthly goal')]),
    $('div', { class: 'wrap' }, [
      $('div', { class: 'card' }, [
        $('div', { class: 'kicker' }, 'Notifications'),
        standalone || state.demo ? null : $('p', {}, 'Add Flip to your home screen and open it from the icon. Then you can allow alerts.'),
        $('button', { class: 'btn', type: 'button', onclick: () => allowNotifications() }, 'Allow notifications'),
        toggle('Strong deals', state.notify.dealsEnabled, (on) => saveToggle('dealsEnabled', on)),
        toggle('Time to list', state.notify.listByEnabled, (on) => saveToggle('listByEnabled', on)),
        $('p', { class: 'note' }, 'Alerts stay quiet from 9 PM to 8 AM.')
      ]),
      $('div', { class: 'card' }, [
        $('label', {}, 'Monthly profit goal'),
        fromSheet ? $('p', {}, 'The sheet already has this goal.') : goal,
        fromSheet ? null : $('button', { class: 'btn', type: 'button', onclick: () => {
          localStorage.setItem(GOAL_KEY, goal.value);
          state.toast = 'Goal saved on this phone.';
          show('home');
        } }, 'Save goal')
      ]),
      state.demo ? null : $('button', { class: 'btn-ghost', type: 'button', onclick: async () => { await state.sb.auth.signOut(); state.session = null; state.screen = 'login'; render(); } }, 'Sign out')
    ])
  ]);
}

function toggle(label, on, change) {
  return $('button', { class: 'btn-ghost', type: 'button', onclick: () => change(!on) }, label + ': ' + (on ? 'On' : 'Off'));
}

function labelView() {
  const label = state.label || {};
  const box = $('div', { class: 'label-sheet card' }, [
    $('h2', {}, label.item || ''),
    $('p', {}, label.sku || ''),
    $('div', { html: qrSvg(label.url || '') }),
    $('p', { class: 'note' }, label.url || '')
  ]);
  return $('div', {}, [
    $('header', { class: 'top no-print' }, [$('h1', {}, 'Label'), $('p', {}, 'Print and stick it on')]),
    $('div', { class: 'wrap' }, [
      box,
      $('button', { class: 'btn no-print', type: 'button', onclick: () => window.print() }, 'Print label'),
      $('button', { class: 'btn-ghost no-print', type: 'button', onclick: () => show('item', label.sku) }, 'Open the item')
    ])
  ]);
}

function paintQuote() {
  const settings = (state.home && state.home.settings) || { targetRoi: 0.3 };
  const quote = logic.maxBuy({
    resale: state.add.usedValue,
    fees: settings.expectedFees,
    repairs: 0,
    target: settings.targetRoi == null ? 0.3 : settings.targetRoi
  });
  const asking = logic.money(state.add.asking);
  const paid = logic.money(state.add.paid);
  const compare = asking != null ? asking : paid;
  const tone = quote.price == null || compare == null ? '' : (compare <= quote.price ? 'good' : 'bad');
  const maxEl = document.getElementById('max-buy');
  const askEl = document.getElementById('ask-tone');
  if (maxEl) {
    maxEl.textContent = quote.price == null ? '—' : money(quote.price);
    maxEl.className = tone;
  }
  if (askEl) askEl.className = tone;
}

function qrSvg(url) {
  if (!url || !window.qrcode) return '';
  const qr = window.qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  return qr.createSvgTag(6, 0);
}

function nav() {
  const items = [
    ['home', 'Home'],
    ['deals', 'Deals'],
    ['add', 'Add'],
    ['items', 'Items'],
    ['scan', 'Scan']
  ];
  return $('nav', { class: 'nav' }, items.map(([screen, label]) => $('button', {
    type: 'button',
    class: state.screen === screen ? 'on' : '',
    onclick: () => {
      if (screen === 'scan') startScan();
      else if (screen === 'add') { state.add = blankAdd(); show('add'); }
      else show(screen);
    }
  }, label)));
}

async function readPhoto(file) {
  if (!file) return;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  state.add.preview = canvas.toDataURL('image/jpeg', 0.72);
  state.add.photoType = 'image/jpeg';
  state.add.photo = state.add.preview.split(',')[1] || '';
  render();
}

async function saveBuy() {
  if (state.demo) {
    const sku = 'FLP-0199';
    state.label = { item: state.add.item || 'New buy', sku, url: logic.itemUrl(sku) };
    state.screen = 'label';
    render();
    return;
  }
  state.busy = true;
  render();
  try {
    const saved = await api('/api/flip', {
      method: 'POST',
      body: JSON.stringify({
        action: state.add.dealRow ? 'buy-deal' : 'buy',
        item: state.add.item,
        category: state.add.category,
        paid: state.add.paid,
        usedValue: state.add.usedValue,
        storage: state.add.storage,
        asking: state.add.asking,
        listingUrl: state.add.listingUrl,
        location: state.add.location,
        dealRow: state.add.dealRow,
        photoBase64: state.add.photo,
        photoType: state.add.photoType
      })
    });
    state.label = { item: state.add.item, sku: saved.sku, url: saved.url };
    state.toast = saved.warning || '';
    state.screen = 'label';
    history.pushState({}, '', '/flip/?screen=label');
  } catch (error) {
    state.error = error.message;
  }
  state.busy = false;
  render();
}

async function saveSold() {
  const item = state.item || {};
  const result = logic.instantProfit({
    soldPrice: state.sold.price,
    fees: state.sold.fees || 0,
    paid: item.paid,
    repairs: item.repairs
  });
  state.sold.result = result;
  render();
  if (state.demo) return;
  state.busy = true;
  try {
    const saved = await api('/api/flip', {
      method: 'POST',
      body: JSON.stringify({ action: 'sold', sku: item.sku, soldPrice: state.sold.price, fees: state.sold.fees || 0 })
    });
    if (saved.item && saved.item.shown && saved.item.shown.source === 'sheet') state.sold.result = saved.item.shown;
    state.item = saved.item || item;
  } catch (error) {
    state.error = error.message;
  }
  state.busy = false;
  render();
}

async function saveRepair() {
  if (state.demo) {
    state.toast = 'Repair saved.';
    show('item', state.item.sku);
    return;
  }
  state.busy = true;
  render();
  try {
    const saved = await api('/api/flip', {
      method: 'POST',
      body: JSON.stringify({ action: 'repair', sku: state.item.sku, cost: state.repair.cost, note: state.repair.note })
    });
    state.item = saved.item || state.item;
    state.toast = 'Repair added.';
    show('item', state.item.sku);
  } catch (error) {
    state.error = error.message;
    state.busy = false;
    render();
  }
  state.busy = false;
}

async function markListed(item) {
  if (state.demo) {
    item.status = 'Listed';
    state.toast = 'Marked listed.';
    render();
    return;
  }
  try {
    const saved = await api('/api/flip', { method: 'POST', body: JSON.stringify({ action: 'listed', sku: item.sku }) });
    state.item = saved.item || item;
    state.toast = 'Marked listed.';
  } catch (error) {
    state.error = error.message;
  }
  render();
}

function startScan() {
  const video = $('video', { playsinline: 'true', autoplay: 'true', muted: 'true' });
  const typed = $('input', { placeholder: 'Or type the code' });
  const box = $('div', { class: 'scan' }, [
    video,
    $('div', { class: 'wrap' }, [
      typed,
      $('button', { class: 'btn', type: 'button', onclick: () => finishScan(typed.value) }, 'Open code'),
      $('button', { class: 'btn-ghost', type: 'button', onclick: () => stopScan() }, 'Close')
    ])
  ]);
  state.scan = box;
  state.screen = 'scan';
  render();
  const live = document.querySelector('.scan video');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
  navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).then((stream) => {
    live.srcObject = stream;
    const timer = setInterval(() => readFrame(live, timer), 350);
    live.dataset.timer = String(timer);
  }).catch(() => {
    state.toast = 'Camera is blocked. Type the code instead.';
    render();
  });
}

async function readFrame(video, timer) {
  if (!video.videoWidth) return;
  let text = '';
  if (window.BarcodeDetector) {
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const codes = await detector.detect(video);
      if (codes[0]) text = codes[0].rawValue;
    } catch (error) { text = ''; }
  }
  if (!text && window.jsQR) {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = window.jsQR(image.data, canvas.width, canvas.height);
    if (code) text = code.data;
  }
  if (text) {
    clearInterval(timer);
    finishScan(text);
  }
}

function finishScan(text) {
  const sku = logic.skuFromScan(text);
  stopScan();
  if (!sku) {
    state.error = 'That code is not an item.';
    state.screen = 'home';
    render();
    return;
  }
  show('item', sku);
}

function stopScan() {
  document.querySelectorAll('.scan video').forEach((video) => {
    const stream = video.srcObject;
    if (stream) stream.getTracks().forEach((track) => track.stop());
  });
  state.scan = null;
}

async function allowNotifications() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (!standalone && !state.demo) {
    state.error = 'Add Flip to your home screen and open it from the icon, then tap Allow.';
    render();
    return;
  }
  if (state.demo) {
    state.toast = 'Alerts turn on from the home-screen icon.';
    render();
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    state.error = 'Notifications are blocked in iPhone Settings.';
    render();
    return;
  }
  const meta = await api('/api/flip?view=meta');
  if (!meta.vapidPublicKey) {
    state.error = 'Alerts are not set up yet.';
    render();
    return;
  }
  const registration = await navigator.serviceWorker.register('/flip/sw.js', { scope: '/flip/' });
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: vapidKey(meta.vapidPublicKey)
  });
  await api('/api/flip', {
    method: 'POST',
    body: JSON.stringify({
      action: 'subscribe',
      subscription: subscription.toJSON(),
      dealsEnabled: state.notify.dealsEnabled,
      listByEnabled: state.notify.listByEnabled
    })
  });
  state.notify.on = true;
  state.toast = 'Alerts are on.';
  render();
}

async function saveToggle(key, on) {
  state.notify[key] = on;
  render();
  if (state.demo || !state.notify.on) return;
  try {
    await api('/api/flip', {
      method: 'POST',
      body: JSON.stringify({
        action: 'notify-settings',
        dealsEnabled: state.notify.dealsEnabled,
        listByEnabled: state.notify.listByEnabled
      })
    });
  } catch (error) {
    state.error = error.message;
    render();
  }
}

function vapidKey(value) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

window.addEventListener('popstate', () => boot());
boot();
