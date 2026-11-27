/* OneCart — front-end app
 *
 * HOW PRICES WORK (important):
 *  - A browser page can NOT read live prices from Amazon / Flipkart / Meesho / brand sites
 *    (no public API, and their sites block cross-origin requests; scraping also breaks their terms).
 *  - So each product has REFERENCE prices (estimates you can edit in PRODUCTS below), and every
 *    store row has an "Open" button that goes to that store's REAL search page for the live price.
 *  - To show truly live prices you need a backend using official APIs (e.g. Amazon Creators/PA-API,
 *    Flipkart Affiliate API) or a licensed price-data provider. Plug it into `getPrice()`.
 *
 * HOW LOGIN WORKS:
 *  - Mobile + Gmail sign-in below is a DEMO: the 6-digit code is made in the browser and shown on screen.
 *  - For real SMS / email codes use a backend, e.g. Firebase Auth (Phone + Google sign-in), and replace
 *    `sendCode()` / `verifyCode()`.
 */
(function () {
  'use strict';

  /* ---------- helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inr = n => '₹' + Number(n).toLocaleString('en-IN');
  const load = (k, d) => { try { const v = localStorage.getItem('onecart.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem('onecart.' + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } };
  const enc = encodeURIComponent;

  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  /* ---------- stores (real search URLs) ---------- */
  const STORES = [
    { id: 'amazon',    name: 'Amazon',          c: '#ff9900', mins: 2880, eta: '1–3 days',      url: q => 'https://www.amazon.in/s?k=' + enc(q) },
    { id: 'flipkart',  name: 'Flipkart',        c: '#2874f0', mins: 2880, eta: '2–4 days',      url: q => 'https://www.flipkart.com/search?q=' + enc(q) },
    { id: 'meesho',    name: 'Meesho',          c: '#9f2089', mins: 5760, eta: '4–7 days',      url: q => 'https://www.meesho.com/search?q=' + enc(q) },
    { id: 'myntra',    name: 'Myntra',          c: '#ff3f6c', mins: 3600, eta: '2–5 days',      url: q => 'https://www.myntra.com/' + enc(q.trim().replace(/\s+/g, '-')) },
    { id: 'blinkit',   name: 'Blinkit',         c: '#f8cb46', mins: 10,   eta: '10 min',        url: q => 'https://blinkit.com/s/?q=' + enc(q) },
    { id: 'zepto',     name: 'Zepto',           c: '#7b2cbf', mins: 10,   eta: '10 min',        url: q => 'https://www.zeptonow.com/search?query=' + enc(q) },
    { id: 'instamart', name: 'Swiggy Instamart',c: '#fc8019', mins: 15,   eta: '15 min',        url: q => 'https://www.swiggy.com/instamart/search?custom_back=true&query=' + enc(q) },
    { id: 'bigbasket', name: 'BigBasket',       c: '#84c225', mins: 120,  eta: 'Same day',      url: q => 'https://www.bigbasket.com/ps/?q=' + enc(q) },
    { id: 'nykaa',     name: 'Nykaa',           c: '#fc2779', mins: 2880, eta: '2–4 days',      url: q => 'https://www.nykaa.com/search/result/?q=' + enc(q) },
    { id: 'croma',     name: 'Croma',           c: '#00e9bf', mins: 2880, eta: '2–5 days',      url: q => 'https://www.croma.com/searchB?q=' + enc(q) + '%3Arelevance&text=' + enc(q) },
    { id: 'tatacliq',  name: 'Tata CLiQ',       c: '#d3115c', mins: 4320, eta: '3–6 days',      url: q => 'https://www.tatacliq.com/search/?searchCategory=all&text=' + enc(q) },
    { id: 'jiomart',   name: 'JioMart',         c: '#0078ad', mins: 2880, eta: '1–3 days',      url: q => 'https://www.jiomart.com/search/' + enc(q) }
  ];
  const SBY = Object.fromEntries(STORES.map(s => [s.id, s]));
  const BRAND_ETA = { mins: 5760, eta: '3–7 days' };

  /* ---------- catalog: reference prices in INR (edit freely) ---------- */
  // P(name, brand, brandDomain, category, emoji, tint, keywords, {storeId: price, brand: price})
  const P = (name, brand, domain, cat, emoji, tint, kw, prices) => ({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, brand, domain, cat, emoji, tint, kw, prices });
  const PRODUCTS = [
    P('boAt Airdopes 141 Earbuds', 'boAt', 'boat-lifestyle.com', 'Electronics', '🎧', '#d8ecf7', 'earphones earbuds bluetooth tws wireless', { amazon: 1299, flipkart: 1349, meesho: 1199, croma: 1499, brand: 1499 }),
    P('Sony WH-CH520 Headphones', 'Sony', 'sony.co.in', 'Electronics', '🎧', '#e2dcf5', 'headphones headset wireless bluetooth', { amazon: 3989, flipkart: 4190, croma: 4490, tatacliq: 4290, brand: 5490 }),
    P('Apple AirPods Pro (2nd gen)', 'Apple', 'apple.com', 'Electronics', '🎵', '#e9e9ee', 'airpods earbuds earphones anc', { amazon: 22990, flipkart: 23490, croma: 24900, tatacliq: 24500, brand: 24900 }),
    P('Samsung Galaxy M35 5G', 'Samsung', 'samsung.com', 'Electronics', '📱', '#d9e4f5', 'phone mobile smartphone 5g android', { amazon: 16999, flipkart: 17499, croma: 18999, tatacliq: 18499, brand: 19999 }),
    P('Mi Power Bank 20000mAh', 'Xiaomi', 'mi.com', 'Electronics', '🔋', '#fde7c9', 'powerbank power bank charger battery', { amazon: 1999, flipkart: 2099, meesho: 1899, croma: 2199, brand: 2299 }),
    P('Noise ColorFit Smartwatch', 'Noise', 'gonoise.com', 'Electronics', '⌚', '#dff2e4', 'smartwatch watch fitness band', { amazon: 1799, flipkart: 1699, meesho: 1599, croma: 1999, brand: 1999 }),
    P('Logitech M221 Wireless Mouse', 'Logitech', 'logitech.com', 'Electronics', '🖱️', '#e6e6e6', 'mouse computer laptop accessory', { amazon: 699, flipkart: 749, croma: 799, brand: 995 }),
    P('Nike Revolution Running Shoes', 'Nike', 'nike.com', 'Fashion', '👟', '#fbe0d6', 'shoes sneakers running footwear', { amazon: 3495, flipkart: 3295, myntra: 3495, tatacliq: 3595, brand: 3695 }),
    P("Levi's 511 Slim Fit Jeans", "Levi's", 'levi.in', 'Fashion', '👖', '#d6e1f2', 'jeans denim pants trousers', { amazon: 2399, flipkart: 2299, myntra: 2499, tatacliq: 2599, brand: 3299 }),
    P('Puma Logo T-Shirt', 'Puma', 'in.puma.com', 'Fashion', '👕', '#ffe3e3', 'tshirt t-shirt tee shirt', { amazon: 699, flipkart: 749, myntra: 799, brand: 999 }),
    P('Cotton Printed T-Shirt (Pack of 2)', 'Unbranded', null, 'Fashion', '👚', '#fff1c9', 'tshirt t-shirt tee shirt cotton', { meesho: 299, flipkart: 399, amazon: 449, myntra: 499 }),
    P("Women's Cotton Kurti", 'Unbranded', null, 'Fashion', '👗', '#f9d9ec', 'kurti kurta ethnic women dress', { meesho: 349, flipkart: 499, amazon: 599, myntra: 699 }),
    P('Adidas Classic Backpack', 'Adidas', 'adidas.co.in', 'Fashion', '🎒', '#dcefe5', 'bag backpack school laptop', { amazon: 1299, flipkart: 1399, myntra: 1499, brand: 1699 }),
    P('Nescafé Classic Coffee 100 g', 'Nescafé', 'nescafe.com', 'Grocery', '☕', '#efdcc8', 'coffee instant', { amazon: 345, flipkart: 349, blinkit: 355, zepto: 349, instamart: 352, bigbasket: 340, jiomart: 338 }),
    P('Amul Gold Milk 1 L', 'Amul', 'amul.com', 'Grocery', '🥛', '#e3f1fb', 'milk dairy', { blinkit: 72, zepto: 72, instamart: 72, bigbasket: 72, jiomart: 71 }),
    P('Aashirvaad Whole Wheat Atta 5 kg', 'Aashirvaad', 'aashirvaad.com', 'Grocery', '🌾', '#f6e8c3', 'atta flour wheat', { amazon: 289, blinkit: 299, zepto: 295, instamart: 299, bigbasket: 285, jiomart: 279 }),
    P('Maggi 2-Minute Noodles (12 pack)', 'Maggi', 'maggi.in', 'Grocery', '🍜', '#fde5b8', 'noodles maggi instant snack', { amazon: 165, blinkit: 168, zepto: 165, instamart: 170, bigbasket: 160, jiomart: 158 }),
    P('Tata Tea Gold 500 g', 'Tata Tea', 'tatatea.com', 'Grocery', '🍵', '#e8dcc6', 'tea chai leaves', { amazon: 285, blinkit: 295, zepto: 289, instamart: 292, bigbasket: 279, jiomart: 275 }),
    P('Fortune Sunflower Oil 1 L', 'Fortune', 'adaniwilmar.com', 'Grocery', '🌻', '#fff0b3', 'oil cooking sunflower', { amazon: 139, blinkit: 145, zepto: 142, instamart: 144, bigbasket: 136, jiomart: 134 }),
    P('Maybelline Fit Me Foundation', 'Maybelline', 'maybelline.in', 'Beauty', '💄', '#fbdce3', 'makeup foundation face cosmetics', { nykaa: 599, amazon: 575, flipkart: 599, myntra: 599, brand: 649 }),
    P('Mamaearth Vitamin C Face Wash', 'Mamaearth', 'mamaearth.in', 'Beauty', '🧴', '#ffe9c7', 'face wash facewash skincare cleanser', { nykaa: 299, amazon: 285, flipkart: 299, blinkit: 299, zepto: 299, brand: 349 }),
    P('Philips BT3211 Beard Trimmer', 'Philips', 'philips.co.in', 'Beauty', '🪒', '#d8e8f3', 'trimmer shaver grooming beard', { amazon: 1499, flipkart: 1549, croma: 1695, brand: 1795 }),
    P('Prestige Induction Cooktop', 'Prestige', 'ttkprestige.com', 'Home', '🍳', '#f3dcd0', 'induction cooktop stove kitchen', { amazon: 1999, flipkart: 2099, croma: 2499, jiomart: 2199, brand: 2499 }),
    P('Milton Steel Water Bottle 1 L', 'Milton', 'milton.in', 'Home', '🍶', '#d9efe9', 'bottle water flask steel', { meesho: 349, amazon: 399, jiomart: 399, flipkart: 429, blinkit: 449 }),
    P('Cotton Double Bedsheet Set', 'Unbranded', null, 'Home', '🛏️', '#e3dcf5', 'bedsheet bed sheet linen pillow', { meesho: 399, flipkart: 549, amazon: 599, myntra: 699 }),
    P('HP 15s Laptop (Ryzen 5, 16 GB)', 'HP', 'hp.com', 'Electronics', '💻', '#dfe6f1', 'laptop computer notebook pc', { amazon: 48990, flipkart: 49990, croma: 52990, tatacliq: 51990, brand: 54999 }),
    P('Redmi Smart TV 43" 4K', 'Xiaomi', 'mi.com', 'Electronics', '📺', '#e0e8f4', 'tv television smart led 4k', { amazon: 24999, flipkart: 24499, croma: 26999, tatacliq: 26499, brand: 27999 }),
    P('JBL Go 3 Bluetooth Speaker', 'JBL', 'jbl.com', 'Electronics', '🔊', '#fbe3d0', 'speaker bluetooth portable music', { amazon: 2299, flipkart: 2199, meesho: 1999, croma: 2499, brand: 2999 }),
    P('SanDisk 128 GB Pen Drive', 'SanDisk', 'sandisk.com', 'Electronics', '💾', '#e4e4ea', 'pendrive pen drive usb storage flash', { amazon: 749, flipkart: 799, meesho: 699, croma: 899, brand: 999 }),
    P('Realme Narzo 70 5G', 'Realme', 'realme.com', 'Electronics', '📱', '#e8f1d8', 'phone mobile smartphone 5g android', { amazon: 14499, flipkart: 14999, croma: 15999, brand: 16999 }),
    P('Wildcraft Casual Sneakers', 'Wildcraft', 'wildcraft.com', 'Fashion', '👟', '#e2ecdc', 'shoes sneakers casual footwear', { amazon: 1999, flipkart: 1799, myntra: 2199, meesho: 1499, brand: 2499 }),
    P('Fastrack Analog Watch', 'Fastrack', 'fastrack.in', 'Fashion', '⌚', '#e1ebf4', 'watch analog wristwatch men', { amazon: 1295, flipkart: 1195, myntra: 1395, meesho: 899, brand: 1695 }),
    P('Ray-Ban Aviator Sunglasses', 'Ray-Ban', 'ray-ban.com', 'Fashion', '🕶️', '#f5ecd6', 'sunglasses goggles shades aviator', { amazon: 7490, flipkart: 7990, myntra: 8190, tatacliq: 8490, brand: 9490 }),
    P('Basmati Rice 5 kg (India Gate)', 'India Gate', 'indiagatefoods.com', 'Grocery', '🍚', '#f3ecd6', 'rice basmati grain', { amazon: 699, blinkit: 729, zepto: 715, instamart: 725, bigbasket: 689, jiomart: 679 }),
    P('Cadbury Dairy Milk Silk 150 g', 'Cadbury', 'cadbury.com', 'Grocery', '🍫', '#eadbe8', 'chocolate cadbury silk sweet', { amazon: 175, blinkit: 180, zepto: 178, instamart: 180, bigbasket: 172, jiomart: 170 }),
    P('Surf Excel Easy Wash 3 kg', 'Surf Excel', 'surfexcel.in', 'Grocery', '🧺', '#dbeaf6', 'detergent washing powder laundry', { amazon: 429, blinkit: 445, zepto: 439, instamart: 445, bigbasket: 420, jiomart: 415 }),
    P('Lakmé Absolute Lipstick', 'Lakmé', 'lakmeindia.com', 'Beauty', '💋', '#fbd9df', 'lipstick lip makeup cosmetics', { nykaa: 475, amazon: 449, flipkart: 475, myntra: 475, brand: 525 }),
    P('Dove Daily Shine Shampoo 650 ml', 'Dove', 'dove.com', 'Beauty', '🧴', '#e5eef7', 'shampoo hair care', { amazon: 449, flipkart: 459, nykaa: 499, blinkit: 485, zepto: 479, bigbasket: 440 }),
    P('Havells Ceiling Fan 1200 mm', 'Havells', 'havells.com', 'Home', '🌀', '#dcecf0', 'fan ceiling cooling', { amazon: 2699, flipkart: 2799, croma: 2999, jiomart: 2899, brand: 3199 }),
    P('Pigeon Non-stick Cookware Set', 'Pigeon', 'pigeonappliances.com', 'Home', '🥘', '#f3e2d4', 'cookware pan kadai tawa kitchen nonstick', { amazon: 1299, flipkart: 1199, meesho: 999, jiomart: 1349, brand: 1499 }),
    P('Wakefit Orthopedic Mattress (Queen)', 'Wakefit', 'wakefit.co', 'Home', '🛌', '#e5e0f3', 'mattress bed sleep orthopedic', { amazon: 11999, flipkart: 12499, brand: 12999 })
  ];
  const CATEGORIES = ['All', 'Electronics', 'Fashion', 'Grocery', 'Beauty', 'Home'];
  const POPULAR = ['coffee', 'headphones', 'sneakers', 'atta', 'face wash', 'smartwatch', 'milk', 'kurti'];

  /* ---------- price access (swap this for a real API call later) ---------- */
  function offersFor(p) {
    const list = Object.entries(p.prices).map(([id, price]) => {
      if (id === 'brand') return { id, price, brand: true, name: p.brand + ' official site', c: '#1b1a17', mins: BRAND_ETA.mins, eta: BRAND_ETA.eta, url: 'https://www.google.com/search?q=' + enc('site:' + p.domain + ' ' + p.name) };
      const s = SBY[id];
      return { id, price, name: s.name, c: s.c, mins: s.mins, eta: s.eta, url: s.url(p.name) };
    });
    return list.sort((a, b) => a.price - b.price);
  }
  const bestOf = p => offersFor(p)[0];

  /* ---------- state ---------- */
  const state = { q: '', cat: 'All', store: null, sort: 'recommended', max: 30000, fast: false, brandOnly: false };
  let wish = load('wish', []);
  let recents = load('recent', []);
  let basket = load('basket', []);   // [{id, qty}]
  let user = load('user', null);

  /* ---------- search ---------- */
  function tokens(q) { return q.toLowerCase().split(/[^a-z0-9₹]+/).filter(Boolean); }
  const hay = p => (p.name + ' ' + p.brand + ' ' + p.cat + ' ' + p.kw).toLowerCase();
  const tokenHit = (h, t) => h.includes(t) || (t.length > 3 && t.endsWith('s') && h.includes(t.slice(0, -1)));

  function searchProducts() {
    let list = PRODUCTS.filter(p => state.cat === 'All' || p.cat === state.cat);
    let partial = false;
    const toks = tokens(state.q);
    if (toks.length) {
      const strict = list.filter(p => toks.every(t => tokenHit(hay(p), t)));
      if (strict.length) list = strict;
      else {
        const loose = list.filter(p => toks.some(t => tokenHit(hay(p), t)));
        list = loose; partial = loose.length > 0;
      }
    }
    if (state.store) list = list.filter(p => p.prices[state.store] != null);
    if (state.max < 30000) list = list.filter(p => bestOf(p).price <= state.max);
    if (state.fast) list = list.filter(p => offersFor(p).some(o => o.mins <= 15));
    if (state.brandOnly) list = list.filter(p => p.prices.brand != null);
    const key = p => state.store ? p.prices[state.store] : bestOf(p).price;
    if (state.sort === 'price') list = [...list].sort((a, b) => key(a) - key(b));
    else if (state.sort === 'fastest') list = [...list].sort((a, b) => Math.min(...offersFor(a).map(o => o.mins)) - Math.min(...offersFor(b).map(o => o.mins)) || key(a) - key(b));
    return { list, partial };
  }

  /* ---------- render ---------- */
  function renderStores() {
    $('#storeLogos').innerHTML = STORES.map(s => `<span class="store-pill"><i class="dot" style="--c:${s.c}"></i>${esc(s.name)}</span>`).join('');
    $('#storesGrid').innerHTML = STORES.map(s => `<a href="${esc(s.url(state.q || ''))}" target="_blank" rel="noopener noreferrer"><i class="dot" style="--c:${s.c}"></i><span>${esc(s.name)}<small>${esc(s.eta)}</small></span></a>`).join('');
  }
  function renderCategories() {
    $('#categoryRow').innerHTML = CATEGORIES.map(c => `<button type="button" class="chip${state.cat === c ? ' is-active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  }
  function renderStoreFilters() {
    $('#storeFilters').innerHTML = STORES.map(s => `<button type="button" class="chip${state.store === s.id ? ' is-active' : ''}" data-store="${s.id}" aria-pressed="${state.store === s.id}">${esc(s.name)}</button>`).join('');
  }

  const PRIORITY = ['amazon', 'flipkart', 'meesho', 'brand'];
  function miniPrices(offers, best) {
    const first = PRIORITY.map(id => offers.find(o => o.id === id)).filter(Boolean);
    const rest = offers.filter(o => !first.includes(o));
    const pick = [...first, ...rest].slice(0, 4);
    const extra = offers.length - pick.length;
    return `<div class="mini-prices">${pick.map(o => `<span class="mp${o === best ? ' best' : ''}"><i class="dot" style="--c:${o.c}"></i>${o.brand ? 'Brand site' : esc(o.name)}<b>${inr(o.price)}</b></span>`).join('')}${extra > 0 ? `<span class="mp more">+${extra} more</span>` : ''}</div>`;
  }
  function cardHTML(p, i) {
    const offers = offersFor(p), best = offers[0], worst = offers[offers.length - 1];
    const save = Math.round((1 - best.price / worst.price) * 100);
    const shown = state.store ? offers.find(o => o.id === state.store) : best;
    const fastest = [...offers].sort((a, b) => a.mins - b.mins)[0];
    return `<article class="product-card" style="animation-delay:${Math.min(i, 12) * 30}ms">
      <div class="product-art" style="--tint:${p.tint}"><button type="button" class="heart${wish.includes(p.id) ? ' on' : ''}" data-wish="${p.id}" aria-label="Save ${esc(p.name)}" aria-pressed="${wish.includes(p.id)}">${wish.includes(p.id) ? '♥' : '♡'}</button><span aria-hidden="true">${p.emoji}</span>${save >= 5 ? `<span class="tag">Save up to ${save}%</span>` : ''}</div>
      <div class="product-body">
        <div class="product-brand">${esc(p.brand)}</div>
        <h3 class="product-name">${esc(p.name)}</h3>
        <div class="price-row"><span class="price">${inr(shown.price)}</span><span class="price-from">${state.store ? 'on ' + esc(shown.name) : 'lowest of ' + offers.length + ' stores'}</span></div>
        ${miniPrices(offers, best)}
        <div class="best-at"><i class="dot" style="--c:${shown.c}"></i>${state.store ? 'Selected store' : 'Best at ' + esc(best.name)}</div>
        <div class="eta">⚡ Fastest: ${esc(fastest.eta)} · ${esc(fastest.name)}</div>
        <div class="card-actions">
          <button type="button" class="btn" data-compare="${p.id}">Compare prices</button>
          <button type="button" class="btn primary" data-add="${p.id}">Add</button>
        </div>
      </div></article>`;
  }

  function fallbackHTML(q) {
    return `<article class="fallback-card"><div class="fallback-icon">🔎</div><div><h3>No sample prices for “${esc(q)}” — but you can still check every store</h3>
      <p>Our reference catalog doesn’t include this item, so we won’t guess a price. Open any store below to see its live price, or loosen the filters above.</p>
      <div class="fallback-links">${STORES.map(s => `<a href="${esc(s.url(q))}" target="_blank" rel="noopener noreferrer"><i class="dot" style="--c:${s.c}"></i>${esc(s.name)} ↗</a>`).join('')}<a href="${esc('https://www.google.com/search?q=' + enc(q + ' official site buy'))}" target="_blank" rel="noopener noreferrer">🏷️ Brand official site ↗</a></div></div></article>`;
  }
  function updateWishCount() { const b = $('#wishCount'); b.textContent = wish.length; b.hidden = !wish.length; }
  function render() {
    renderCategories(); renderStoreFilters();
    const { list, partial } = searchProducts();
    const q = state.q.trim();
    $('#sectionTitle').textContent = q ? `Results for “${q}”` : 'What are you shopping for?';
    $('#productGrid').innerHTML = list.length ? list.map(cardHTML).join('') : (q ? fallbackHTML(q) : '');
    $('#emptyState').hidden = list.length > 0 || !!q;
    $('#resultCount').textContent = list.length ? `Showing ${list.length} ${list.length === 1 ? 'product' : 'products'}${partial ? ' · closest matches' : ''}` : q ? 'No sample prices — use the store links below' : 'No products found';
    $('#resultSummary').textContent = q ? 'Compared across ' + STORES.length + ' stores + brand sites' : 'Popular right now';
    const mv = $('#maxPriceVal'); if (mv) mv.textContent = state.max >= 30000 ? 'Any' : 'up to ' + inr(state.max);
    const live = $('#liveLinks');
    if (q) {
      live.hidden = false;
      live.innerHTML = `<h3>Search “${esc(q)}” live on each store</h3><div class="links">${STORES.map(s => `<a href="${esc(s.url(q))}" target="_blank" rel="noopener noreferrer"><i class="dot" style="--c:${s.c}"></i>${esc(s.name)} ↗</a>`).join('')}<a href="${esc('https://www.google.com/search?q=' + enc(q + ' official site buy'))}" target="_blank" rel="noopener noreferrer">🔎 Brand official site ↗</a></div>`;
    } else live.hidden = true;
    $('#searchClear').hidden = !$('#searchInput').value;
  }

  function runSearch(q, opts = {}) {
    state.q = (q || '').trim().slice(0, 80);
    if (state.q) { recents = [state.q, ...recents.filter(r => r.toLowerCase() !== state.q.toLowerCase())].slice(0, 5); save('recent', recents); }
    if (!opts.keepCat) state.cat = 'All';
    $('#searchInput').value = state.q;
    hideSuggestions();
    try { const u = new URL(location.href); state.q ? u.searchParams.set('q', state.q) : u.searchParams.delete('q'); history.replaceState(null, '', u); } catch (e) { /* ignore */ }
    render();
    if (state.q && !opts.noScroll) $('.shopping-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- suggestions ---------- */
  const SUGG_POOL = [...new Set(PRODUCTS.flatMap(p => [p.name, p.brand].concat(p.kw.split(' '))).filter(s => s && s !== 'Unbranded'))];
  let suggIndex = -1;
  function showSuggestions() {
    const v = $('#searchInput').value.trim().toLowerCase();
    let items;
    if (!v) items = [...recents.map(t => ({ t, tag: 'Recent' })), ...POPULAR.filter(t => !recents.includes(t)).map(t => ({ t, tag: 'Popular' }))].slice(0, 8);
    else {
      const names = PRODUCTS.filter(p => hay(p).includes(v)).slice(0, 4).map(p => ({ t: p.name, tag: bestOf(p).price ? 'from ' + inr(bestOf(p).price) : '' }));
      const words = SUGG_POOL.filter(s => s.toLowerCase().startsWith(v) && !names.some(n => n.t === s)).slice(0, 4).map(t => ({ t, tag: 'Search' }));
      items = [...words, ...names].slice(0, 7);
    }
    const box = $('#searchSuggestions');
    if (!items.length) return hideSuggestions();
    suggIndex = -1;
    box.innerHTML = items.map((it, i) => {
      const label = esc(it.t), re = v ? it.t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) : label;
      const idx = v ? it.t.toLowerCase().indexOf(v) : -1;
      const html = idx >= 0 ? esc(it.t.slice(0, idx)) + '<mark>' + esc(it.t.slice(idx, idx + v.length)) + '</mark>' + esc(it.t.slice(idx + v.length)) : label;
      return `<button type="button" role="option" class="suggestion" data-s="${label}" id="sg${i}">🔍 <span>${html}</span><small>${esc(it.tag)}</small></button>`;
    }).join('');
    box.hidden = false; $('#searchInput').setAttribute('aria-expanded', 'true');
  }
  function hideSuggestions() { $('#searchSuggestions').hidden = true; $('#searchInput').setAttribute('aria-expanded', 'false'); suggIndex = -1; }

  /* ---------- dialogs ---------- */
  function openDialog(id) { const d = document.getElementById(id); if (!d.open) d.showModal(); return d; }
  $$('dialog').forEach(d => d.addEventListener('click', e => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  }));
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-close-dialog]'); if (c) document.getElementById(c.dataset.closeDialog).close();
  });

  /* ---------- compare ---------- */
  function openCompare(id) {
    const p = PRODUCTS.find(x => x.id === id); if (!p) return;
    const offers = offersFor(p), best = offers[0];
    $('#compareBody').innerHTML = `
      <div class="compare-head"><div class="compare-emoji" style="background:${p.tint}">${p.emoji}</div><div><h2>${esc(p.name)}</h2><p>${esc(p.brand)} · ${esc(p.cat)}</p></div></div>
      <div class="offer-list">${offers.map(o => `
        <div class="offer${o === best ? ' is-best' : ''}${o.brand ? ' brand-offer' : ''}">
          <div class="offer-bar" style="width:${Math.round(o.price / offers[offers.length - 1].price * 100)}%;--c:${o.c}"></div>
          <div class="offer-store"><i class="dot" style="--c:${o.c}"></i><span>${esc(o.name)}<small>${o.brand ? 'Brand official page' : 'Delivery ' + esc(o.eta)}</small></span></div>
          <div class="offer-price">${inr(o.price)}${o === best ? '<small>Lowest</small>' : '<small style="color:var(--muted)">+' + inr(o.price - best.price) + '</small>'}</div>
          <a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a>
        </div>`).join('')}</div>
      <div class="card-actions"><button type="button" class="btn primary" data-add="${p.id}" data-close-dialog="compareDialog">Add to basket at ${inr(best.price)}</button></div>
      <p class="compare-note">Prices are reference estimates. “Open” takes you to the store’s own search page where the live price, coupons and stock are shown.${p.domain ? '' : ' This is a generic item, so there is no single brand page.'}</p>`;
    openDialog('compareDialog');
  }

  /* ---------- basket ---------- */
  function saveBasket() { save('basket', basket); updateCartCount(); }
  function updateCartCount() { $('#cartCount').textContent = basket.reduce((n, i) => n + i.qty, 0); }
  function addToBasket(id) {
    const it = basket.find(i => i.id === id);
    it ? it.qty++ : basket.push({ id, qty: 1 });
    saveBasket(); toast('Added to basket ✓');
  }
  function renderBasket() {
    const rows = basket.map(i => ({ ...i, p: PRODUCTS.find(p => p.id === i.id) })).filter(r => r.p);
    if (!rows.length) { $('#basketBody').innerHTML = `<h2>Your basket</h2><p>It’s empty. Search for something and tap “Add”.</p>`; return; }
    const total = rows.reduce((s, r) => s + bestOf(r.p).price * r.qty, 0);
    const groups = {};
    rows.forEach(r => { const b = bestOf(r.p); (groups[b.name] = groups[b.name] || { c: b.c, items: [], sum: 0 }); groups[b.name].items.push({ r, b }); groups[b.name].sum += b.price * r.qty; });
    $('#basketBody').innerHTML = `<h2>Your basket</h2><p>Each item is grouped under the store with its lowest reference price. Open the store to see the live price and pay there.</p>
      ${Object.entries(groups).map(([name, g]) => `<div class="basket-group"><div class="basket-group-head"><span><i class="dot" style="--c:${g.c}"></i>${esc(name)}</span><b>${inr(g.sum)}</b></div>
      ${g.items.map(({ r, b }) => `<div class="basket-item"><div class="compare-emoji" style="background:${r.p.tint}">${r.p.emoji}</div>
        <div class="info"><b>${esc(r.p.name)}</b><small>${inr(b.price)} each</small></div>
        <div class="qty"><button type="button" data-dec="${r.id}" aria-label="Decrease">−</button><span>${r.qty}</span><button type="button" data-inc="${r.id}" aria-label="Increase">+</button></div>
        <a class="btn buy-btn" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">Buy ↗</a></div>`).join('')}</div>`).join('')}
      <div class="basket-total"><span>Estimated total</span><span>${inr(total)}</span></div>
      <button type="button" class="signout-button" id="clearBasket">Clear basket</button>`;
  }

  /* ---------- wishlist ---------- */
  function toggleWish(id) {
    wish = wish.includes(id) ? wish.filter(x => x !== id) : [...wish, id];
    save('wish', wish); updateWishCount(); render();
    toast(wish.includes(id) ? 'Saved ♥' : 'Removed from saved');
  }
  function renderWish() {
    const items = wish.map(id => PRODUCTS.find(p => p.id === id)).filter(Boolean);
    $('#wishBody').innerHTML = `<h2>Saved items</h2>` + (items.length ? `<p>Tap an item to compare its prices.</p>` + items.map(p => { const b = bestOf(p); return `<div class="basket-item"><div class="compare-emoji" style="background:${p.tint}">${p.emoji}</div>
      <div class="info"><b>${esc(p.name)}</b><small>from ${inr(b.price)} at ${esc(b.name)}</small></div>
      <button type="button" class="btn buy-btn" data-wcompare="${p.id}">Compare</button><button type="button" class="qty-x" data-wremove="${p.id}" aria-label="Remove">×</button></div>`; }).join('') : `<p>Nothing saved yet. Tap the ♡ on any product to keep it here.</p>`);
  }

  /* ---------- theme ---------- */
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    $('#themeIcon').textContent = t === 'dark' ? '☀' : '☾';
    $('#themeButton').setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    const m = $('meta[name="theme-color"]'); if (m) m.content = t === 'dark' ? '#0e1311' : '#f7f6f1';
  }

  /* ---------- location ---------- */
  function setLocation(v) { $('#locationLabel').textContent = v; save('location', v); }
  function validLocation(v) { v = v.trim(); if (/^\d+$/.test(v)) return /^[1-9]\d{5}$/.test(v) ? v : null; return /^[A-Za-z][A-Za-z .,'-]{2,60}$/.test(v) ? v : null; }

  /* ---------- account (DEMO auth) ---------- */
  let pending = null; // {method,target,name,code,exp,tries}
  const NAME_OK = n => /^[\p{L}][\p{L} .'-]{1,39}$/u.test(n.trim());
  const maskPhone = p => '+91 ' + p.slice(0, 2) + '••••••' + p.slice(-2);
  const maskMail = e => { const [u, d] = e.split('@'); return u[0] + '•••' + (u.length > 1 ? u.slice(-1) : '') + '@' + d; };

  function renderAccount() {
    $('#accountLabel').textContent = user ? user.name.split(' ')[0] : 'Sign in';
    $('#signInPanel').hidden = !!user; $('#accountPanel').hidden = !user;
    if (user) { $('#welcomeName').textContent = 'Hello, ' + user.name + '!'; $('#accountMeta').textContent = 'Signed in with ' + (user.method === 'phone' ? 'mobile ' : 'Gmail ') + user.masked + '. Saved in this browser only (demo).'; }
  }
  function sendCode(form) {
    const method = form.dataset.method, err = $('.field-error', form);
    const name = $(method === 'phone' ? '#phoneName' : '#gmailName').value;
    const target = $(method === 'phone' ? '#phoneNumber' : '#gmailAddress').value.trim();
    err.textContent = '';
    if (!NAME_OK(name)) return err.textContent = 'Please enter your name (2+ letters).';
    if (method === 'phone' && !/^[6-9]\d{9}$/.test(target)) return err.textContent = 'Enter a valid 10-digit Indian mobile number.';
    if (method === 'gmail' && !/^[a-z0-9._%+-]+@gmail\.com$/i.test(target)) return err.textContent = 'Enter a valid Gmail address (ends with @gmail.com).';
    const buf = new Uint32Array(1); crypto.getRandomValues(buf);
    const code = String(100000 + (buf[0] % 900000));
    pending = { method, target: target.toLowerCase(), name: name.trim(), code, exp: Date.now() + 5 * 60e3, tries: 0 };
    $('.step-1', form).hidden = true; $('.step-2', form).hidden = false;
    $('.otp-hint', form).textContent = 'Demo code (would be sent by ' + (method === 'phone' ? 'SMS to ' + maskPhone(target) : 'email to ' + maskMail(target)) + '): ' + code;
    $('.otp-input', form).value = ''; $('.otp-input', form).focus();
  }
  function verifyCode(form) {
    const err = $('.field-error', form), val = $('.otp-input', form).value.trim();
    err.textContent = '';
    if (!pending) return err.textContent = 'Please request a new code.';
    if (Date.now() > pending.exp) { pending = null; return err.textContent = 'Code expired. Go back and request a new one.'; }
    if (++pending.tries > 5) { pending = null; return err.textContent = 'Too many attempts. Request a new code.'; }
    if (val !== pending.code) return err.textContent = 'That code is not right. Please try again.';
    user = { name: pending.name, method: pending.method, masked: pending.method === 'phone' ? maskPhone(pending.target) : maskMail(pending.target) };
    save('user', user); pending = null;
    $$('.auth-form').forEach(resetForm);
    renderAccount(); $('#accountDialog').close(); toast('Welcome, ' + user.name.split(' ')[0] + '! 🎉');
  }
  function resetForm(f) { $('.step-1', f).hidden = false; $('.step-2', f).hidden = true; $('.field-error', f).textContent = ''; f.reset(); }

  /* ---------- events ---------- */
  const input = $('#searchInput');
  input.addEventListener('input', () => { $('#searchClear').hidden = !input.value; showSuggestions(); });
  input.addEventListener('focus', showSuggestions);
  input.addEventListener('keydown', e => {
    const items = $$('.suggestion');
    if (e.key === 'Escape') return hideSuggestions();
    if (!items.length || $('#searchSuggestions').hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      suggIndex = (suggIndex + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((el, i) => el.classList.toggle('is-active', i === suggIndex));
    } else if (e.key === 'Enter' && suggIndex >= 0) { e.preventDefault(); runSearch(items[suggIndex].dataset.s); }
  });
  $('#searchSuggestions').addEventListener('mousedown', e => { const b = e.target.closest('.suggestion'); if (b) { e.preventDefault(); runSearch(b.dataset.s); } });
  document.addEventListener('click', e => { if (!e.target.closest('.search-field-wrap')) hideSuggestions(); });
  $('#searchClear').addEventListener('click', () => { runSearch('', { noScroll: true }); input.focus(); });
  $('#searchForm').addEventListener('submit', e => { e.preventDefault(); runSearch(input.value); });

  $('#categoryRow').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) { state.cat = b.dataset.cat; render(); } });
  $('#storeFilters').addEventListener('click', e => { const b = e.target.closest('[data-store]'); if (b) { state.store = state.store === b.dataset.store ? null : b.dataset.store; render(); } });
  $('#sortSelect').addEventListener('change', e => { state.sort = e.target.value; render(); });
  $('#clearFilters').addEventListener('click', () => { state.store = null; state.cat = 'All'; state.sort = 'recommended'; state.max = 30000; state.fast = false; state.brandOnly = false; $('#sortSelect').value = 'recommended'; $('#maxPrice').value = 30000; $('#fastOnly').checked = false; $('#brandOnly').checked = false; runSearch('', { noScroll: true }); });

  $('#productGrid').addEventListener('click', e => {
    const w = e.target.closest('[data-wish]'); if (w) return toggleWish(w.dataset.wish);
    const c = e.target.closest('[data-compare]'); if (c) return openCompare(c.dataset.compare);
    const a = e.target.closest('[data-add]'); if (a) addToBasket(a.dataset.add);
  });
  $('#compareDialog').addEventListener('click', e => { const a = e.target.closest('[data-add]'); if (a) addToBasket(a.dataset.add); });

  $('#maxPrice').addEventListener('input', e => { state.max = +e.target.value; render(); });
  $('#fastOnly').addEventListener('change', e => { state.fast = e.target.checked; render(); });
  $('#brandOnly').addEventListener('change', e => { state.brandOnly = e.target.checked; render(); });
  $('#wishButton').addEventListener('click', () => { renderWish(); openDialog('wishDialog'); });
  $('#wishDialog').addEventListener('click', e => {
    const c = e.target.closest('[data-wcompare]'), r = e.target.closest('[data-wremove]');
    if (c) { $('#wishDialog').close(); openCompare(c.dataset.wcompare); }
    else if (r) { wish = wish.filter(x => x !== r.dataset.wremove); save('wish', wish); updateWishCount(); renderWish(); render(); }
  });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
  });
  $('#cartButton').addEventListener('click', () => { renderBasket(); openDialog('basketDialog'); });
  $('#basketDialog').addEventListener('click', e => {
    const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]');
    if (inc) { basket.find(i => i.id === inc.dataset.inc).qty++; }
    else if (dec) { const it = basket.find(i => i.id === dec.dataset.dec); if (--it.qty <= 0) basket = basket.filter(i => i !== it); }
    else if (e.target.id === 'clearBasket') basket = [];
    else return;
    saveBasket(); renderBasket();
  });

  $('#themeButton').addEventListener('click', () => {
    const t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(t); try { localStorage.setItem('onecart.theme', t); } catch (e) { /* ignore */ }
  });

  $('#locationButton').addEventListener('click', () => { $('#locationInput').value = ''; $('#locationError').textContent = ''; openDialog('locationDialog'); });
  $$('[data-location]').forEach(b => b.addEventListener('click', () => { setLocation(b.dataset.location); $('#locationDialog').close(); toast('Delivering to ' + b.dataset.location); }));
  $('#locationForm').addEventListener('submit', e => {
    e.preventDefault();
    const v = validLocation($('#locationInput').value);
    if (!v) return $('#locationError').textContent = 'Enter a valid 6-digit PIN code or a locality name.';
    setLocation(/^\d+$/.test(v) ? 'PIN ' + v : v); $('#locationDialog').close(); toast('Location saved');
  });
  $('#allStoresButton').addEventListener('click', () => { renderStores(); openDialog('storesDialog'); });

  $('#accountButton').addEventListener('click', () => { renderAccount(); openDialog('accountDialog'); });
  $$('.tab').forEach(t => t.addEventListener('click', () => {
    $$('.tab').forEach(x => x.classList.toggle('is-active', x === t));
    $('#phoneForm').hidden = t.dataset.tab !== 'phone'; $('#gmailForm').hidden = t.dataset.tab !== 'gmail';
    pending = null; $$('.auth-form').forEach(resetForm);
  }));
  $$('.auth-form').forEach(f => {
    f.addEventListener('submit', e => { e.preventDefault(); $('.step-2', f).hidden ? sendCode(f) : verifyCode(f); });
    $('[data-back]', f).addEventListener('click', () => { pending = null; resetForm(f); });
  });
  $('#phoneNumber').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10); });
  $$('.otp-input').forEach(i => i.addEventListener('input', () => { i.value = i.value.replace(/\D/g, '').slice(0, 6); }));
  $('#signOutButton').addEventListener('click', () => { user = null; save('user', null); renderAccount(); $('#accountDialog').close(); toast('Signed out'); });

  try {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => { if (!localStorage.getItem('onecart.theme')) applyTheme(e.matches ? 'dark' : 'light'); });
  } catch (e) { /* ignore */ }

  /* ---------- init ---------- */
  applyTheme(document.documentElement.getAttribute('data-theme') || 'light');
  setLocation(load('location', 'Indiranagar, Bengaluru'));
  renderStores(); updateCartCount(); updateWishCount(); renderAccount();
  const q0 = new URLSearchParams(location.search).get('q');
  if (q0) { state.q = q0.slice(0, 80); input.value = state.q; }
  render();
})();
