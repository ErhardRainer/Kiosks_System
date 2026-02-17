// Externalized JS — lädt Produkt-/Kategorie-Daten aus data.json
let data = null;
let currentCat = "all";
let cart = [];
let activeProduct = null;
let activeQuantity = 1;
let selectedIngs = new Set();
let itemToDeleteIdx = null;
let searchTerm = '';

function setSearch(q) {
    searchTerm = (q || '').trim().toLowerCase();
    const clearBtn = document.getElementById('search-clear');
    if (clearBtn) clearBtn.classList.toggle('hidden', !searchTerm);
    renderProducts();
}

function clearSearch() {
    const input = document.getElementById('search-input');
    if (input) input.value = '';
    setSearch('');
} 

const STORAGE_KEY = 'kiosk_state_v1';

function saveState() {
    try {
        const state = { cart, currentCat };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) { console.warn('Speichern fehlgeschlagen', e); }
}

function loadState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed.currentCat) currentCat = parsed.currentCat;
        if (Array.isArray(parsed.cart)) cart = parsed.cart;
    } catch (e) { console.warn('Laden fehlgeschlagen', e); }
}

function renderCats() {
    document.getElementById('category-bar').innerHTML = data.categories.map(c => `
        <button onclick="setCat('${c.id}')" class="cat-item flex-none px-6 py-3 rounded-2xl border-2 border-gray-100 text-sm font-bold transition-all ${currentCat === c.id ? 'active' : 'bg-white'}">
            ${c.icon} ${c.name}
        </button>
    `).join('');
}

function setCat(id) {
    currentCat = id;
    renderCats();
    renderProducts();
    saveState();
}

function renderProducts() {
    const grid = document.getElementById('product-grid');
    const filtered = data.products.filter(p => {
        const inCat = currentCat === "all" || p.cats.includes(currentCat);
        const matchesName = searchTerm === '' || p.name.toLowerCase().includes(searchTerm);
        const matchesKeywords = Array.isArray(p.keywords) && p.keywords.some(k => k.toLowerCase().includes(searchTerm));
        const matches = searchTerm === '' || matchesName || matchesKeywords;
        return inCat && matches;
    });
    grid.innerHTML = filtered.map(p => `
        <div onclick="openDetail(${p.id})" class="bg-white rounded-[2rem] p-5 shadow-sm active:scale-95 transition-transform border border-gray-100 flex flex-col items-center text-center">
            <div class="w-24 h-24 bg-gray-50 rounded-3xl flex items-center justify-center text-5xl mb-4">${p.icon}</div>
            <h3 class="font-bold text-sm mb-1 line-clamp-1">${p.name}</h3>
            <p class="text-red-600 font-black text-sm">${p.price.toFixed(2)} €</p>
        </div>
    `).join('');
}

function openDetail(id) {
    activeProduct = data.products.find(p => p.id === id);
    selectedIngs = new Set(activeProduct.ings.filter(i => i.std).map(i => i.id));
    activeQuantity = 1;
    renderDetail();
    document.getElementById('detail-view').classList.add('open');
}

function changeActiveQty(delta) {
    activeQuantity = Math.max(1, activeQuantity + delta);
    renderDetail();
}

/**
 * Logik zum Hinzufügen von Items in den Warenkorb mit Gruppierung
 */
function addItemToCart(productId, quantity, mods = [], unitPrice, name) {
    // Wir suchen ein Item, das das gleiche Produkt UND die gleichen Modifikationen (sortiert) hat
    const modsKey = mods.slice().sort().join('|');
    
    const existingItem = cart.find(item => 
        item.productId === productId && 
        item.mods.slice().sort().join('|') === modsKey
    );

    if (existingItem) {
        existingItem.quantity += quantity;
    } else {
        cart.push({ 
            id: Date.now() + Math.random(), 
            productId,
            name, 
            unitPrice, 
            quantity, 
            mods 
        });
    }
    updateUI();
    saveState();
}

function quickAddRelated(id, btn) {
    const p = data.products.find(x => x.id === id);
    addItemToCart(p.id, 1, [], p.price, p.name);
    
    // UI Feedback
    if(btn) {
        btn.innerText = "✓ Hinzugefügt";
        btn.classList.add('added-feedback');
        setTimeout(() => {
            btn.innerText = "Hinzufügen";
            btn.classList.remove('added-feedback');
        }, 800);
    }
}

function renderDetail() {
    const p = activeProduct;
    let unitPrice = p.price;
    p.ings.forEach(i => {
        if (i.std && !selectedIngs.has(i.id)) unitPrice += i.p;
        if (!i.std && selectedIngs.has(i.id)) unitPrice += i.p;
    });
    const totalPrice = unitPrice * activeQuantity;

    const related = (p.relatedIds || []).map(rid => data.products.find(x => x.id === rid)).filter(Boolean);

    document.getElementById('detail-view').innerHTML = `
        <div class="p-4 border-b flex items-center gap-4 bg-white sticky top-0 z-20">
            <button onclick="closeDetail()" class="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center"><i class="fas fa-arrow-left"></i></button>
            <h2 class="font-black text-xl">${p.name}</h2>
        </div>
        <div class="flex-1 overflow-y-auto pb-10">
            <div class="p-6 flex flex-col">
                <div class="w-48 h-48 bg-gray-50 rounded-[3rem] flex items-center justify-center text-8xl mx-auto mb-8 shadow-inner">${p.icon}</div>
                
                <div class="flex flex-col items-center mb-8">
                    <span class="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-3">Menge</span>
                    <div class="flex items-center gap-6 bg-gray-100 p-2 rounded-2xl">
                        <button onclick="changeActiveQty(-1)" class="quantity-btn bg-white shadow-sm text-red-600 font-bold"><i class="fas fa-minus"></i></button>
                        <span class="text-2xl font-black w-8 text-center">${activeQuantity}</span>
                        <button onclick="changeActiveQty(1)" class="quantity-btn bg-white shadow-sm text-green-600 font-bold"><i class="fas fa-plus"></i></button>
                    </div>
                </div>

                <div class="space-y-3 mb-10">
                    <h4 class="font-bold text-gray-500 text-xs uppercase ml-1">Anpassen</h4>
                    ${p.ings.map(i => `
                        <div onclick="toggleIng('${i.id}')" class="p-5 border-2 rounded-2xl flex justify-between items-center transition-all ${selectedIngs.has(i.id) ? 'border-amber-400 bg-amber-50' : 'border-gray-100 bg-white'}">
                            <div class="flex items-center gap-3">
                                <i class="fas ${selectedIngs.has(i.id) ? 'fa-check-circle text-amber-500' : 'fa-circle text-gray-100'} text-xl"></i>
                                <span class="font-bold">${i.n}</span>
                            </div>
                            <span class="font-black text-sm">${i.p > 0 ? '+' : ''}${i.p.toFixed(2)} €</span>
                        </div>
                    `).join('')}
                </div>

                ${related.length > 0 ? `
                    <div class="mt-4">
                        <h4 class="font-bold text-gray-900 text-sm mb-4">Das passt dazu:</h4>
                        <div class="flex gap-4 overflow-x-auto no-scrollbar pb-4 -mx-2 px-2 snap-x">
                            ${related.map(rp => `
                                <div class="upsell-card bg-gray-50 border border-gray-100 rounded-3xl p-4 flex flex-col items-center text-center snap-start">
                                    <div class="text-3xl mb-2">${rp.icon}</div>
                                    <span class="text-[10px] font-bold mb-1 line-clamp-1">${rp.name}</span>
                                    <span class="text-xs font-black text-red-600 mb-3">${rp.price.toFixed(2)} €</span>
                                    <button onclick="quickAddRelated(${rp.id}, this)" class="bg-white border border-gray-200 px-4 py-1 rounded-full text-[10px] font-bold shadow-sm active:bg-gray-100 transition-colors">Hinzufügen</button>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                ` : ''}
            </div>
        </div>
        <div class="p-6 border-t bg-white flex justify-between items-center safe-bottom shadow-[0_-10px_30px_rgba(0,0,0,0.05)]">
            <div class="flex flex-col">
                <span class="text-[10px] font-bold text-gray-400 uppercase">Gesamt</span>
                <span class="text-sm text-gray-500 mb-1">${unitPrice.toFixed(2).replace('.', ',')} € Stückpreis × ${activeQuantity} Stück =</span>
                <span class="text-3xl font-black text-red-600">${totalPrice.toFixed(2).replace('.', ',')} €</span>
            </div>
            <button onclick="addToCart()" class="bg-red-600 text-white px-10 py-5 rounded-3xl font-black text-lg shadow-xl shadow-red-200 active:scale-95 transition-all">HINZUFÜGEN</button>
        </div>
    `;
}

function toggleIng(id) {
    if (selectedIngs.has(id)) selectedIngs.delete(id);
    else selectedIngs.add(id);
    renderDetail();
}

function closeDetail() {
    document.getElementById('detail-view').classList.remove('open');
}

function addToCart() {
    let unitPrice = activeProduct.price;
    const mods = [];
    activeProduct.ings.forEach(i => {
        if (i.std && !selectedIngs.has(i.id)) { mods.push("-" + i.n); unitPrice += i.p; }
        if (!i.std && selectedIngs.has(i.id)) { mods.push("+" + i.n); unitPrice += i.p; }
    });
    
    addItemToCart(activeProduct.id, activeQuantity, mods, unitPrice, activeProduct.name);
    closeDetail();
}

function goToPayment() {
    // ensure latest state is saved and open payment page
    saveState();
    window.location.href = 'payment.html';
}

function toggleCart(show) {
    const overlay = document.getElementById('cart-overlay');
    if (show) {
        overlay.classList.add('open');
        renderCart();
    } else {
        overlay.classList.remove('open');
    }
}

function updateItemQty(idx, delta) {
    const item = cart[idx];
    if (item.quantity + delta <= 0) {
        itemToDeleteIdx = idx;
        // ensure modal shows correct text for single-item delete
        document.getElementById('confirm-modal-title').innerText = 'Produkt entfernen?';
        document.getElementById('confirm-modal-text').innerText = 'Möchtest du diesen Artikel wirklich löschen?';
        document.getElementById('confirm-modal').classList.remove('hidden');
        document.getElementById('confirm-delete-btn').onclick = () => {
            cart.splice(itemToDeleteIdx, 1);
            closeConfirm();
            updateUI();
            renderCart();
            saveState();
        };
    } else {
        item.quantity += delta;
        updateUI();
        renderCart();
        saveState();
    }
}

function closeConfirm() {
    document.getElementById('confirm-modal').classList.add('hidden');
    itemToDeleteIdx = null;
}

function clearCart() {
    if (!cart.length) return;
    // open custom confirm modal
    const modal = document.getElementById('confirm-modal');
    document.getElementById('confirm-modal-title').innerText = 'Warenkorb leeren?';
    document.getElementById('confirm-modal-text').innerText = 'Möchtest du den kompletten Warenkorb wirklich löschen?';
    document.getElementById('confirm-delete-btn').onclick = () => {
        cart = [];
        closeConfirm();
        updateUI();
        renderCart();
        saveState();
    };
    modal.classList.remove('hidden');
}

function renderCart() {
    const container = document.getElementById('cart-content');
    if (cart.length === 0) {
        container.innerHTML = `<div class="flex flex-col items-center justify-center py-32 text-gray-300">
            <i class="fas fa-shopping-basket text-6xl mb-4 opacity-20"></i>
            <p class="font-bold">Dein Warenkorb ist leer.</p>
        </div>`;
        return;
    }
    container.innerHTML = cart.map((item, idx) => `
        <div class="bg-white p-5 rounded-3xl shadow-sm border border-gray-100 flex flex-col gap-4">
            <div class="flex justify-between items-start">
                <div class="flex-1">
                    <h3 class="font-black text-lg">${item.name} ${item.quantity > 1 ? `<span class="text-gray-400 text-sm font-normal">x ${item.quantity}</span>` : ''}</h3>
                    <p class="text-[10px] text-gray-400 font-black uppercase tracking-wider">${item.mods.join(' ')}</p>
                            <p class="text-sm text-gray-500 mt-1">Stückpreis: ${item.unitPrice.toFixed(2).replace('.', ',')} €</p>
            
            <div class="flex justify-between items-center bg-gray-50 rounded-2xl p-2">
                <span class="text-xs font-bold text-gray-400 ml-2">Menge:</span>
                <div class="flex items-center gap-4 bg-white rounded-xl p-1 shadow-sm">
                    <button onclick="updateItemQty(${idx}, -1)" class="w-10 h-10 flex items-center justify-center text-red-600"><i class="fas fa-minus"></i></button>
                    <span class="font-black w-6 text-center">${item.quantity}</span>
                    <button onclick="updateItemQty(${idx}, 1)" class="w-10 h-10 flex items-center justify-center text-green-600"><i class="fas fa-plus"></i></button>
                </div>
            </div>
        </div>
    `).join('');
}

function updateUI() {
    const total = cart.reduce((s, i) => s + (i.unitPrice * i.quantity), 0);
    const count = cart.reduce((s, i) => s + i.quantity, 0);
    
    document.getElementById('footer-price').innerText = total.toFixed(2).replace('.', ',') + " €";
    document.getElementById('cart-total-price').innerText = total.toFixed(2).replace('.', ',') + " €";
    document.getElementById('footer-count').innerText = count;
}

// Load data.json and initialize the UI
fetch('./data.json')
    .then(res => res.json())
    .then(d => {
        data = d;
        loadState();
        renderCats();
        renderProducts();
        updateUI();
    })
    .catch(err => console.error('Fehler beim Laden von data.json', err));
