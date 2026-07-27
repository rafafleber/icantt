const app = document.querySelector('#app');
const toastEl = document.querySelector('#toast');
const state = {
  data: null,
  products: [],
  cart: readLocal('icant_cart_v2', {}),
  favorites: readLocal('icant_favorites_v1', []),
  lastFetch: 0,
  currentProduct: null,
  currentVariant: null
};

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const qs = new URLSearchParams(location.search);

function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function writeLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be blocked */ }
}
function esc(value = '') {
  return String(value).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
}
function safeUrl(value, fallback = '') {
  const v = String(value || '').trim();
  if (!v) return fallback;
  if (v.startsWith('/')) return v;
  try {
    const u = new URL(v, location.origin);
    return ['http:', 'https:', 'data:'].includes(u.protocol) ? u.href : fallback;
  } catch { return fallback; }
}
function imageOf(product) {
  const raw = product?.images?.[0] || product?.image || product?.cover || '';
  return safeUrl(raw, '/assets/img/bag.svg');
}
function slug(value = '') {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
function isPublished(product) {
  return product && product.active !== false && !product.archived && !['draft', 'hidden', 'archived'].includes(product.status);
}
function isNew(product) {
  const tags = Array.isArray(product.tags) ? product.tags.map(x => String(x).toLowerCase()) : [];
  return product.isNew === true || product.new === true || /new|novo|lançamento/i.test(product.badge || '') || tags.some(x => /new|novo|lançamento/.test(x));
}
function isBestSeller(product) {
  const tags = Array.isArray(product.tags) ? product.tags.map(x => String(x).toLowerCase()) : [];
  return product.bestSeller === true || product.bestseller === true || Number(product.sold || product.sales || 0) > 0 || tags.some(x => /best|mais vendido/.test(x));
}
function priceOf(product, variant = null) {
  return Number(variant?.price ?? product?.price ?? 0) || 0;
}
function stockOf(product, variant = null) {
  return Number(variant?.stock ?? product?.stock ?? 0) || 0;
}
function notify(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => toastEl.classList.remove('show'), 2300);
}
function icon(name) {
  const icons = {
    menu:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg>',
    user:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="8" r="4"/><path d="M5 21c.7-4.6 3.2-7 7-7s6.3 2.4 7 7"/></svg>',
    bag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></svg>',
    home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m3 11 9-8 9 8v10h-6v-6H9v6H3Z"/></svg>',
    heart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/></svg>',
    outfit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M8 4 4 7l2 4 2-1v10h8V10l2 1 2-4-4-3c-1 2-7 2-8 0Z"/></svg>'
  };
  return icons[name] || '';
}

async function loadStore({ silent = false } = {}) {
  try {
    const response = await fetch(`/api/store?fresh=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'accept': 'application/json', 'pragma': 'no-cache' }
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.ok) throw new Error(payload?.error || 'Não foi possível carregar a loja.');
    const previousVersion = state.data?.catalogVersion;
    state.data = payload;
    state.products = (payload.products || []).filter(isPublished);
    state.lastFetch = Date.now();
    pruneCart();
    applySettings(payload.settings || {});
    if (!silent || previousVersion !== payload.catalogVersion) render();
  } catch (error) {
    if (!silent || !state.data) renderLoadError(error.message);
  }
}

function pruneCart() {
  const live = new Set(state.products.map(p => p.id));
  let changed = false;
  for (const [key,item] of Object.entries(state.cart)) {
    const productId=item?.productId || String(key).split('::')[0];
    if (!live.has(productId)) { delete state.cart[key]; changed = true; }
  }
  if (changed) writeLocal('icant_cart_v2', state.cart);
}

function applySettings(settings) {
  const colors = settings.colors || {};
  const root = document.documentElement;
  const map = {
    '--bg': colors.background,
    '--surface': colors.surface,
    '--text': colors.text,
    '--inverse': colors.inverse,
    '--muted': colors.muted,
    '--accent': colors.accent,
    '--card': colors.card,
    '--font': settings.typography?.fontFamily,
    '--base': settings.typography?.baseSize ? `${Number(settings.typography.baseSize)}px` : null,
    '--hero-height': settings.hero?.heightDesktop ? `${Number(settings.hero.heightDesktop)}px` : null,
    '--hero-mobile-height': settings.hero?.heightMobile ? `${Number(settings.hero.heightMobile)}px` : null,
    '--hero-overlay': settings.hero?.overlay != null ? Math.max(0, Math.min(1, Number(settings.hero.overlay) / 100)) : null
  };
  Object.entries(map).forEach(([k,v]) => v && root.style.setProperty(k, v));
  document.title = settings.seo?.title || `${settings.storeName || 'ICANT'} — Official Store`;
}

function renderLoadError(message) {
  app.innerHTML = `<main class="maintenance"><div><h1>ICANT</h1><p>${esc(message)}</p><button class="btn" id="retryStore">TENTAR NOVAMENTE</button></div></main>`;
  document.querySelector('#retryStore')?.addEventListener('click', () => loadStore());
}

function render() {
  const settings = state.data?.settings || {};
  if (settings.maintenance?.enabled || settings.app?.maintenance) {
    app.innerHTML = `<main class="maintenance"><div><h1>${esc(settings.storeName || 'ICANT')}</h1><p>${esc(settings.maintenance?.message || settings.app?.updateMessage || 'Loja em manutenção.')}</p></div></main>`;
    return;
  }

  const view = qs.get('view') || 'home';
  const pageSlug = qs.get('page');
  app.innerHTML = `${renderBenefits(settings)}${renderHeader(settings)}${renderPromo(settings)}<main class="page-white">${pageSlug ? renderPage(pageSlug) : renderView(view, settings)}</main>${renderFooter(settings)}${renderMobileBottom()}${renderSupport(settings)}`;
  bindGlobalEvents();
  updateCartCounter();
  if (settings.popup?.enabled && !sessionStorage.getItem('icant_popup_seen')) setTimeout(() => showPopup(settings.popup), 350);
}

function renderBenefits(settings) {
  const items = (settings.benefits || []).filter(x => x?.text).slice(0,3);
  return `<div class="benefits">${items.map(x => `<div class="benefit"><span>${esc(x.icon || '')}</span><span>${esc(x.text)}</span></div>`).join('')}</div>`;
}
function renderHeader(settings) {
  const nav = (settings.navigation || []).filter(x => x?.label && x?.url);
  const logo = safeUrl(settings.logoImage, '/assets/img/icant-logo.png');
  return `<header class="site-header">
    <button class="icon-btn mobile-menu-btn" id="openMenu" aria-label="Abrir menu">${icon('menu')}</button>
    <a class="brand" href="/" aria-label="${esc(settings.storeName || 'ICANT')}"><img src="${esc(logo)}" alt="Logo ${esc(settings.storeName || 'ICANT')}"></a>
    <nav class="main-nav">${nav.map(n => `<a href="${esc(n.url)}">${esc(n.label)}</a>`).join('')}</nav>
    <div class="header-actions">
      <button class="icon-btn search-desktop" id="openSearch" aria-label="Pesquisar">${icon('search')}</button>
      <button class="icon-btn account" id="accountInfo" aria-label="Minha conta">${icon('user')}</button>
      <button class="icon-btn" id="openCart" aria-label="Carrinho">${icon('bag')}<span class="counter" data-cart-count>0</span></button>
    </div>
  </header>`;
}
function renderPromo(settings) {
  return settings.promoBar?.enabled && settings.promoBar?.text ? `<div class="promo-bar">${esc(settings.promoBar.text)}</div>` : '';
}
function renderView(view, settings) {
  if (view === 'shop') return renderShop();
  if (view === 'drops') return renderContentCollection('DROPS', state.data?.drops || [], 'drop-grid');
  if (view === 'outfits') return renderContentCollection('OUTFITS', state.data?.outfits || [], 'outfit-grid');
  return renderHome(settings);
}
function renderHome(settings) {
  const hero = settings.hero || {};
  const heroImage = safeUrl(hero.image, '/assets/img/icant-banner-right-hd.png');
  const sections = (settings.homeSections || []).filter(s => s.enabled !== false).sort((a,b) => Number(a.order || 0) - Number(b.order || 0));
  return `${hero.enabled === false ? '' : `<section class="hero" style="background-image:url('${esc(heroImage)}')"><div class="hero-content"><h1>${esc(hero.title || 'ICANT')}</h1><p>${esc(hero.subtitle || 'CANT? MAKE IT CAN.')}</p><a class="btn" href="${esc(hero.buttonLink || '/?view=shop')}">${esc(hero.buttonText || 'SHOP NOW')}</a></div></section>`}
    ${sections.map(section => renderHomeSection(section)).join('')}`;
}
function productsForSection(section) {
  const limit = Math.max(1, Math.min(50, Number(section.limit || 5)));
  let items = [...state.products];
  if (section.source === 'new') {
    const flagged = items.filter(isNew);
    items = flagged.length ? flagged : items;
  } else if (section.source === 'bestseller') items = items.filter(isBestSeller);
  else if (section.source === 'featured') items = items.filter(p => p.featured);
  if (Array.isArray(section.productIds) && section.productIds.length) {
    const ids = new Set(section.productIds);
    items = state.products.filter(p => ids.has(p.id));
  }
  return items.slice(0, limit);
}
function renderHomeSection(section) {
  if (section.type && section.type !== 'products') return '';
  return renderProductSection(section.title || 'PRODUTOS', productsForSection(section));
}
function renderProductSection(title, products) {
  return `<section class="section"><div class="section-head"><h2>${esc(title)}</h2><a class="view-all" href="/?view=shop">VER TODOS →</a></div>${products.length ? `<div class="product-grid">${products.map(renderProductCard).join('')}</div>` : `<div class="empty">Nenhum produto nesta seção.</div>`}<div class="section-spacer"></div></section>`;
}
function renderProductCard(product) {
  const favorite = state.favorites.includes(product.id);
  const stock = stockOf(product);
  const oldPrice = Number(product.oldPrice || product.compareAtPrice || 0);
  const colors = Array.isArray(product.colors) ? product.colors : [];
  return `<article class="product-card" data-product-card="${esc(product.id)}">
    <div class="product-image">
      ${product.badge || isNew(product) ? `<span class="badge">${esc(product.badge || 'NEW')}</span>` : ''}
      <button class="heart ${favorite ? 'liked' : ''}" data-favorite="${esc(product.id)}" aria-label="Favoritar">${icon('heart')}</button>
      <button class="product-open" data-open-product="${esc(product.id)}" aria-label="Ver ${esc(product.name)}"><img loading="lazy" src="${esc(imageOf(product))}" alt="${esc(product.name || 'Produto ICANT')}"></button>
    </div>
    <div class="product-info">
      <h3 class="product-name">${esc(product.name || 'Produto')}</h3>
      <div class="price">${money.format(priceOf(product))}${oldPrice > priceOf(product) ? `<span class="old-price">${money.format(oldPrice)}</span>` : ''}</div>
      ${colors.length ? `<div class="swatches">${colors.slice(0,7).map(c => `<span class="swatch" title="${esc(c.name || c)}" style="background:${esc(c.hex || c.value || c)}"></span>`).join('')}</div>` : ''}
      <div class="card-meta">${stock > 0 ? `${stock} em estoque` : 'Esgotado'}${product.rating ? ` · ★ ${esc(product.rating)}` : ''}</div>
    </div>
  </article>`;
}
function renderShop() {
  return `<section class="section"><div class="section-head"><h2>SHOP</h2><span class="view-all">${state.products.length} PRODUTOS</span></div><div class="shop-toolbar"><div class="filters"><input id="shopSearch" type="search" placeholder="Buscar produtos"><select id="shopCategory"><option value="">Todas as categorias</option>${(state.data?.categories || []).map(c => `<option value="${esc(c.id || c.slug)}">${esc(c.name || c.title)}</option>`).join('')}</select><select id="shopSort"><option value="new">Novidades</option><option value="low">Menor preço</option><option value="high">Maior preço</option></select></div></div><div class="product-grid" id="shopGrid">${state.products.length ? state.products.map(renderProductCard).join('') : '<div class="empty full-grid">Nenhum produto cadastrado.</div>'}</div></section>`;
}
function renderContentCollection(title, items, className) {
  return `<section class="section"><div class="section-head"><h2>${esc(title)}</h2></div>${items.length ? `<div class="${className}">${items.map(item => `<article class="content-card"><img src="${esc(safeUrl(item.image || item.images?.[0], '/assets/img/hero.svg'))}" alt="${esc(item.title || item.name)}"><h3>${esc(item.title || item.name)}</h3><p>${esc(item.description || '')}</p></article>`).join('')}</div>` : `<div class="empty">Nenhum conteúdo publicado.</div>`}</section>`;
}
function renderPage(pageSlug) {
  const page = (state.data?.pages || []).find(p => p.slug === pageSlug || p.id === pageSlug);
  if (!page) return '<section class="page-content"><h1>Página não encontrada</h1><p>O conteúdo solicitado não está disponível.</p></section>';
  return `<section class="page-content"><h1>${esc(page.title)}</h1><div class="rich">${esc(page.content || '')}</div></section>`;
}
function renderFooter(settings) {
  const contact = settings.contact || {};
  return `<footer class="footer"><div class="footer-inner"><div><h3>${esc(settings.storeName || 'ICANT')}</h3><p>${esc(settings.slogan || 'CANT? MAKE IT CAN.')}</p><p>${esc(contact.address || 'Belo Horizonte - MG')}</p></div><div><h4>LOJA</h4><a href="/?view=shop">Shop</a><a href="/?view=drops">Drops</a><a href="/?view=outfits">Outfits</a></div><div><h4>AJUDA</h4><a href="/?page=faq">FAQ</a><a href="/?page=trocas">Trocas</a><button class="btn outline small" id="supportButton">ATENDIMENTO</button></div><div><h4>SOCIAL</h4>${contact.instagram ? `<a target="_blank" rel="noopener" href="https://instagram.com/${esc(String(contact.instagram).replace(/^@/,''))}">Instagram</a>` : ''}${contact.tiktok ? `<a target="_blank" rel="noopener" href="https://tiktok.com/@${esc(String(contact.tiktok).replace(/^@/,''))}">TikTok</a>` : ''}</div></div><div class="footer-bottom"><span>© ${new Date().getFullYear()} ${esc(settings.storeName || 'ICANT')}.</span><span>${esc(settings.legal?.privacy || 'Seus dados são usados apenas para processar pedidos e atendimento.')}</span></div></footer>`;
}
function renderMobileBottom() {
  return `<nav class="mobile-bottom" aria-label="Navegação móvel"><a href="/">${icon('home')}<span>Início</span></a><button id="mobileSearch">${icon('search')}<span>Buscar</span></button><a href="/?view=outfits">${icon('outfit')}<span>Outfit</span></a><button id="mobileCart">${icon('bag')}<span>Carrinho</span></button><button id="mobileFavorites">${icon('heart')}<span>Favoritos</span></button></nav>`;
}
function renderSupport() { return '<button class="support-float" id="supportFloat" aria-label="Atendimento">?</button>'; }

function bindGlobalEvents() {
  document.querySelector('#openSearch')?.addEventListener('click', openSearch);
  document.querySelector('#mobileSearch')?.addEventListener('click', openSearch);
  document.querySelector('#openCart')?.addEventListener('click', openCart);
  document.querySelector('#mobileCart')?.addEventListener('click', openCart);
  document.querySelector('#openMenu')?.addEventListener('click', openMenu);
  document.querySelector('#accountInfo')?.addEventListener('click', () => notify('Área do cliente será conectada na próxima etapa.'));
  document.querySelector('#supportButton')?.addEventListener('click', openSupport);
  document.querySelector('#supportFloat')?.addEventListener('click', openSupport);
  document.querySelector('#mobileFavorites')?.addEventListener('click', showFavorites);
  document.querySelectorAll('[data-open-product]').forEach(el => el.addEventListener('click', e => { if (!e.target.closest('[data-favorite]')) openProduct(el.dataset.openProduct); }));
  document.querySelectorAll('[data-favorite]').forEach(el => el.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); toggleFavorite(el.dataset.favorite); }));
  bindShopFilters();
}
function bindShopFilters() {
  const search = document.querySelector('#shopSearch');
  const category = document.querySelector('#shopCategory');
  const sort = document.querySelector('#shopSort');
  if (!search) return;
  const update = () => {
    const q = search.value.trim().toLowerCase();
    const cat = category.value;
    let items = state.products.filter(p => (!q || `${p.name || ''} ${p.brand || ''}`.toLowerCase().includes(q)) && (!cat || [p.categoryId,p.category,p.categorySlug].includes(cat)));
    if (sort.value === 'low') items.sort((a,b) => priceOf(a)-priceOf(b));
    if (sort.value === 'high') items.sort((a,b) => priceOf(b)-priceOf(a));
    document.querySelector('#shopGrid').innerHTML = items.length ? items.map(renderProductCard).join('') : '<div class="empty full-grid">Nenhum produto encontrado.</div>';
    document.querySelectorAll('[data-open-product]').forEach(el => el.addEventListener('click', e => { if (!e.target.closest('[data-favorite]')) openProduct(el.dataset.openProduct); }));
    document.querySelectorAll('[data-favorite]').forEach(el => el.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); toggleFavorite(el.dataset.favorite); }));
  };
  [search, category, sort].forEach(el => el.addEventListener('input', update));
}

function overlay(content, className = '') {
  const wrap = document.createElement('div');
  wrap.className = `modal-backdrop ${className}`;
  wrap.innerHTML = content;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-close]')) wrap.remove(); });
  return wrap;
}
function openMenu() {
  const nav = state.data?.settings?.navigation || [];
  overlay(`<div class="drawer mobile-menu-drawer"><div class="drawer-head"><h2>MENU</h2><button class="close" data-close>×</button></div><div class="drawer-body mobile-menu-links">${nav.map(n => `<a href="${esc(n.url)}">${esc(n.label)}</a>`).join('')}</div></div>`);
}
function openSearch() {
  const panel = document.createElement('div');
  panel.className = 'search-panel';
  panel.innerHTML = `<div class="search-top"><input id="globalSearch" type="search" placeholder="O que você procura?" autofocus><button class="close" data-search-close>×</button></div><div class="search-results"><div class="product-grid" id="globalResults">${state.products.map(renderProductCard).join('')}</div></div>`;
  document.body.appendChild(panel);
  const input = panel.querySelector('#globalSearch');
  panel.querySelector('[data-search-close]').addEventListener('click', () => panel.remove());
  input.focus();
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    const items = state.products.filter(p => `${p.name || ''} ${p.brand || ''} ${p.description || ''}`.toLowerCase().includes(q));
    panel.querySelector('#globalResults').innerHTML = items.length ? items.map(renderProductCard).join('') : '<div class="empty full-grid">Nenhum produto encontrado.</div>';
    panel.querySelectorAll('[data-open-product]').forEach(el => el.addEventListener('click', () => { panel.remove(); openProduct(el.dataset.openProduct); }));
  });
  panel.querySelectorAll('[data-open-product]').forEach(el => el.addEventListener('click', () => { panel.remove(); openProduct(el.dataset.openProduct); }));
}
function openProduct(id) {
  const product = state.products.find(p => p.id === id);
  if (!product) { notify('Este produto não está mais disponível.'); loadStore({silent:true}); return; }
  state.currentProduct = product;
  const variants = Array.isArray(product.variants) ? product.variants.filter(v => v.active !== false) : [];
  state.currentVariant = variants[0] || null;
  const sizes = Array.isArray(product.sizes) ? product.sizes : [];
  const colors = Array.isArray(product.colors) ? product.colors : [];
  const modal = overlay(`<article class="modal product-modal"><button class="close modal-close" data-close>×</button><div class="product-gallery"><img id="modalProductImage" src="${esc(imageOf(product))}" alt="${esc(product.name)}"></div><div class="product-detail"><h1>${esc(product.name)}</h1><div class="price" id="modalPrice">${money.format(priceOf(product, state.currentVariant))}</div><p class="desc">${esc(product.description || '')}</p>${sizes.length ? `<div class="selector"><label>Tamanho</label><div class="choice-row">${sizes.map((s,i) => `<button class="choice ${i===0?'selected':''}" data-size="${esc(s.name || s)}">${esc(s.name || s)}</button>`).join('')}</div></div>` : ''}${colors.length ? `<div class="selector"><label>Cor</label><div class="choice-row">${colors.map((c,i) => `<button class="choice ${i===0?'selected':''}" data-color="${esc(c.name || c)}">${esc(c.name || c)}</button>`).join('')}</div></div>` : ''}<button class="btn dark product-add" id="addCurrentProduct" ${stockOf(product,state.currentVariant)<=0?'disabled':''}>${stockOf(product,state.currentVariant)>0?'ADICIONAR AO CARRINHO':'ESGOTADO'}</button></div></article>`);
  modal.querySelectorAll('[data-size]').forEach(btn => btn.addEventListener('click', () => selectChoice(modal, '[data-size]', btn)));
  modal.querySelectorAll('[data-color]').forEach(btn => btn.addEventListener('click', () => selectChoice(modal, '[data-color]', btn)));
  modal.querySelector('#addCurrentProduct')?.addEventListener('click', () => {
    const attributes = {
      tamanho: modal.querySelector('[data-size].selected')?.dataset.size || '',
      cor: modal.querySelector('[data-color].selected')?.dataset.color || ''
    };
    addToCart(product, state.currentVariant, attributes);
    modal.remove();
    openCart();
  });
}
function selectChoice(root, selector, selected) { root.querySelectorAll(selector).forEach(x => x.classList.remove('selected')); selected.classList.add('selected'); }
function toggleFavorite(id) {
  state.favorites = state.favorites.includes(id) ? state.favorites.filter(x => x !== id) : [...state.favorites, id];
  writeLocal('icant_favorites_v1', state.favorites);
  render();
  notify(state.favorites.includes(id) ? 'Adicionado aos favoritos.' : 'Removido dos favoritos.');
}
function showFavorites() {
  const products = state.products.filter(p => state.favorites.includes(p.id));
  const modal = overlay(`<div class="modal favorites-modal"><div class="drawer-head"><h2>FAVORITOS</h2><button class="close" data-close>×</button></div><div class="drawer-body">${products.length ? `<div class="product-grid">${products.map(renderProductCard).join('')}</div>` : '<div class="empty">Nenhum favorito.</div>'}</div></div>`);
  modal.querySelectorAll('[data-open-product]').forEach(el => el.addEventListener('click', () => { modal.remove(); openProduct(el.dataset.openProduct); }));
}
function addToCart(product, variant, attributes = {}) {
  if (!state.products.some(p => p.id === product.id)) { notify('Produto indisponível.'); return; }
  const key = `${product.id}::${variant?.id || 'base'}::${JSON.stringify(attributes)}`;
  state.cart[key] = state.cart[key] || { key, productId: product.id, variantId: variant?.id || null, name: product.name, image: variant?.image || imageOf(product), price: priceOf(product, variant), attributes, qty: 0 };
  state.cart[key].qty += 1;
  writeLocal('icant_cart_v2', state.cart);
  updateCartCounter();
  notify('Produto adicionado ao carrinho.');
}
function cartLines() { return Object.values(state.cart).filter(x => x.qty > 0 && state.products.some(p => p.id === x.productId)); }
function updateCartCounter() { const count = cartLines().reduce((s,x) => s + x.qty, 0); document.querySelectorAll('[data-cart-count]').forEach(x => x.textContent = count); }
function openCart() {
  const lines = cartLines();
  const subtotal = lines.reduce((s,x) => s + x.price * x.qty, 0);
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="drawer-backdrop"></div><aside class="drawer"><div class="drawer-head"><h2>SEU CARRINHO</h2><button class="close" data-cart-close>×</button></div><div class="drawer-body" id="cartBody">${lines.length ? lines.map(line => `<div class="cart-line"><img src="${esc(safeUrl(line.image,'/assets/img/bag.svg'))}" alt="${esc(line.name)}"><div><h4>${esc(line.name)}</h4><p>${Object.entries(line.attributes || {}).filter(([,v])=>v).map(([k,v])=>`${esc(k)}: ${esc(v)}`).join(' · ')}</p><strong>${money.format(line.price)}</strong><div class="qty"><button data-cart-delta="-1" data-key="${esc(line.key)}">−</button><span>${line.qty}</span><button data-cart-delta="1" data-key="${esc(line.key)}">+</button></div></div><button class="close" data-cart-remove="${esc(line.key)}">×</button></div>`).join('') : '<div class="empty">Seu carrinho está vazio.</div>'}</div><div class="drawer-foot"><div class="totals"><div class="total-row main"><span>SUBTOTAL</span><span>${money.format(subtotal)}</span></div></div><button class="btn dark checkout-open" id="checkoutOpen" ${lines.length?'':'disabled'}>FINALIZAR PEDIDO</button></div></aside>`;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.querySelector('.drawer-backdrop').addEventListener('click', close);
  wrap.querySelector('[data-cart-close]').addEventListener('click', close);
  wrap.querySelectorAll('[data-cart-delta]').forEach(btn => btn.addEventListener('click', () => { const item = state.cart[btn.dataset.key]; if (!item) return; item.qty += Number(btn.dataset.cartDelta); if (item.qty <= 0) delete state.cart[btn.dataset.key]; writeLocal('icant_cart_v2', state.cart); close(); openCart(); }));
  wrap.querySelectorAll('[data-cart-remove]').forEach(btn => btn.addEventListener('click', () => { delete state.cart[btn.dataset.cartRemove]; writeLocal('icant_cart_v2', state.cart); close(); openCart(); }));
  wrap.querySelector('#checkoutOpen')?.addEventListener('click', () => { close(); openCheckout(); });
}
function openCheckout() {
  const lines = cartLines();
  if (!lines.length) return notify('Seu carrinho está vazio.');
  const modal = overlay(`<form class="modal checkout-modal" id="checkoutForm"><button type="button" class="close modal-close" data-close>×</button><h2>FINALIZAR PEDIDO</h2><div class="notice">O pedido será registrado e o atendimento continuará pelo WhatsApp.</div><div class="form-grid"><div class="field full"><label>Nome completo</label><input name="name" required minlength="3"></div><div class="field"><label>CPF</label><input name="cpf" inputmode="numeric" required></div><div class="field"><label>Telefone</label><input name="phone" inputmode="tel" required></div><div class="field full"><label>E-mail</label><input name="email" type="email"></div><div class="field"><label>CEP</label><input name="cep" inputmode="numeric" required></div><div class="field"><label>Estado</label><input name="state" maxlength="2" required></div><div class="field full"><label>Rua</label><input name="street" required></div><div class="field"><label>Número</label><input name="number" required></div><div class="field"><label>Bairro</label><input name="district" required></div><div class="field"><label>Cidade</label><input name="city" required></div><div class="field"><label>Complemento</label><input name="complement"></div><div class="field"><label>Cupom</label><input name="coupon"></div><div class="field full"><label>Observações</label><textarea name="notes"></textarea></div></div><div class="checkout-summary">${lines.map(x => `<div class="total-row"><span>${x.qty}× ${esc(x.name)}</span><strong>${money.format(x.price*x.qty)}</strong></div>`).join('')}</div><button class="btn dark" type="submit">CRIAR PEDIDO E ABRIR WHATSAPP</button></form>`);
  const form = modal.querySelector('#checkoutForm');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const button = form.querySelector('[type=submit]');
    button.disabled = true; button.textContent = 'PROCESSANDO...';
    const f = new FormData(form);
    const body = {
      customer: { name:f.get('name'), cpf:f.get('cpf'), phone:f.get('phone'), email:f.get('email') },
      shipping: { cep:f.get('cep'), state:f.get('state'), street:f.get('street'), number:f.get('number'), district:f.get('district'), city:f.get('city'), complement:f.get('complement') },
      coupon:f.get('coupon'), notes:f.get('notes'),
      items: lines.map(x => ({ productId:x.productId, variantId:x.variantId, qty:x.qty, attributes:x.attributes }))
    };
    try {
      const response = await fetch('/api/orders', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'Pedido não criado.');
      state.cart = {}; writeLocal('icant_cart_v2', state.cart); updateCartCounter();
      modal.remove();
      window.open(result.whatsappUrl, '_blank', 'noopener');
      notify(`Pedido ${result.order.number} criado.`);
    } catch (error) { notify(error.message); button.disabled = false; button.textContent = 'CRIAR PEDIDO E ABRIR WHATSAPP'; }
  });
}
function openSupport() {
  const modal = overlay(`<form class="modal checkout-modal" id="supportForm"><button type="button" class="close modal-close" data-close>×</button><h2>ATENDIMENTO</h2><div class="form-grid"><div class="field full"><label>Nome</label><input name="name" required></div><div class="field"><label>Telefone</label><input name="phone"></div><div class="field"><label>E-mail</label><input name="email" type="email"></div><div class="field full"><label>Assunto</label><input name="subject"></div><div class="field full"><label>Mensagem</label><textarea name="message" required></textarea></div></div><button class="btn dark" type="submit">ENVIAR</button></form>`);
  const form = modal.querySelector('#supportForm');
  form.addEventListener('submit', async e => {
    e.preventDefault(); const data = Object.fromEntries(new FormData(form)); const btn=form.querySelector('[type=submit]'); btn.disabled=true;
    try { const r=await fetch('/api/support',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}); const out=await r.json(); if(!r.ok||!out.ok)throw new Error(out.error||'Falha no atendimento.'); modal.remove(); window.open(out.whatsappUrl,'_blank','noopener'); }
    catch(error){notify(error.message);btn.disabled=false;}
  });
}
function showPopup(popup) {
  sessionStorage.setItem('icant_popup_seen', '1');
  overlay(`<div class="modal promo-modal"><button class="close modal-close" data-close>×</button><div class="product-detail"><h1>${esc(popup.title || '')}</h1><p class="desc">${esc(popup.text || '')}</p>${popup.buttonText ? `<a class="btn dark" href="${esc(popup.buttonLink || '/?view=shop')}">${esc(popup.buttonText)}</a>` : ''}</div></div>`);
}

window.addEventListener('focus', () => { if (Date.now() - state.lastFetch > 5000) loadStore({silent:true}); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - state.lastFetch > 5000) loadStore({silent:true}); });
setInterval(() => loadStore({silent:true}), 60000);
loadStore();
