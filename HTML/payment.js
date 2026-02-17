// Payment page logic: reads config.json, renders cart, shows PayPal + Stripe client flows
const STORAGE_KEY = 'kiosk_state_v1';
let config = null;
let cart = [];
let stripe = null;
let cardElement = null;

function readState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { cart: [] };
    return JSON.parse(raw);
  } catch (e) { return { cart: [] }; }
}

function saveEmptyCart() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ cart: [] , currentCat: 'all'}));
  } catch (e) { console.warn(e); }
}

function renderCart() {
  const container = document.getElementById('payment-cart');
  if (!cart || !cart.length) {
    container.innerHTML = `<div class="text-gray-400 text-center py-8">Dein Warenkorb ist leer.</div>`;
    document.getElementById('payment-total').innerText = '0,00 €';
    return;
  }
  container.innerHTML = cart.map(i => `
    <div class="flex justify-between items-center">
      <div>
        <div class="font-bold">${i.name}</div>
        <div class="text-xs text-gray-400">${i.mods.join(' ')}</div>
        <div class="text-xs text-gray-500 mt-1">Stückpreis: ${i.unitPrice.toFixed(2).replace('.',',')} €</div>
      </div>
      <div class="text-right font-black">${(i.unitPrice * i.quantity).toFixed(2).replace('.',',')} €<div class="text-xs text-gray-400">x ${i.quantity}</div></div>
    </div>
  `).join('\n');

  const total = cart.reduce((s,i) => s + i.unitPrice * i.quantity, 0);
  document.getElementById('payment-total').innerText = total.toFixed(2).replace('.',',') + ' €';
}

function totalAmount() {
  return cart.reduce((s,i) => s + i.unitPrice * i.quantity, 0);
}

function showMessage(msg, isError=false) {
  const el = document.getElementById('payment-msg');
  el.innerText = msg;
  el.className = isError ? 'mt-4 text-center text-red-600' : 'mt-4 text-center text-green-600';
}

// initialize page
fetch('./config.json')
  .then(r => r.json())
  .then(cfg => {
    config = cfg;
    const state = readState();
    cart = state.cart || [];
    renderCart();

    // Address visibility according to config
    const addressSection = document.getElementById('address-section');
    if (config.requireShippingAddress || config.requireBillingAddress) {
      addressSection.classList.remove('hidden');
      document.getElementById('shipping-form').classList.toggle('hidden', !config.requireShippingAddress);
      document.getElementById('billing-form').classList.toggle('hidden', !config.requireBillingAddress);

      // billing same as shipping checkbox behavior
      const billingSame = document.getElementById('billing-same');
      if (billingSame) billingSame.addEventListener('change', (e) => {
        if (e.target.checked) copyShippingToBilling();
      });
    }

    setupMethodToggles();
    if (config.paypalClientId && config.paypalClientId !== 'YOUR_PAYPAL_CLIENT_ID') loadPayPal();
    if (config.stripePublishableKey && config.stripePublishableKey !== 'YOUR_STRIPE_PUBLISHABLE_KEY') initStripe();
  })
  .catch(err => console.error('config load', err));

function setupMethodToggles() {
  document.querySelectorAll('input[name="payment-method"]').forEach(r => r.addEventListener('change', (e)=>{
    const v = e.target.value;
    document.getElementById('paypal-area').classList.toggle('hidden', v !== 'paypal');
    document.getElementById('stripe-area').classList.toggle('hidden', v !== 'stripe');
  }));
}

// PayPal: dynamically loaded SDK required client-id in querystring; SDK auto-renders Buttons
function loadPayPal() {
  const existing = document.querySelector('script[data-paypal-sdk]');
  if (existing) return renderPayPalButtons();
  const s = document.createElement('script');
  s.setAttribute('data-paypal-sdk', '1');
  s.src = `https://www.paypal.com/sdk/js?client-id=${config.paypalClientId}&currency=${config.currency || 'EUR'}`;
  s.onload = () => renderPayPalButtons();
  s.onerror = () => console.error('PayPal SDK failed to load');
  document.head.appendChild(s);
}

function getShippingValues() {
  return {
    name: (document.getElementById('ship-name')||{}).value || '',
    email: (document.getElementById('ship-email')||{}).value || '',
    line1: (document.getElementById('ship-line1')||{}).value || '',
    city: (document.getElementById('ship-city')||{}).value || '',
    postal: (document.getElementById('ship-postal')||{}).value || '',
    country: (document.getElementById('ship-country')||{}).value || ''
  };
}

function getBillingValues() {
  return {
    name: (document.getElementById('bill-name')||{}).value || '',
    email: (document.getElementById('bill-email')||{}).value || '',
    line1: (document.getElementById('bill-line1')||{}).value || '',
    city: (document.getElementById('bill-city')||{}).value || '',
    postal: (document.getElementById('bill-postal')||{}).value || '',
    country: (document.getElementById('bill-country')||{}).value || ''
  };
}

function copyShippingToBilling() {
  const s = getShippingValues();
  document.getElementById('bill-name').value = s.name;
  document.getElementById('bill-email').value = s.email;
  document.getElementById('bill-line1').value = s.line1;
  document.getElementById('bill-city').value = s.city;
  document.getElementById('bill-postal').value = s.postal;
  document.getElementById('bill-country').value = s.country;
}

function validateAddresses() {
  // Returns { ok: boolean, message: string }
  if (config.requireShippingAddress) {
    const s = getShippingValues();
    if (!s.name || !s.line1 || !s.city || !s.postal || !s.country) return { ok: false, message: 'Bitte Lieferadresse vollständig ausfüllen.' };
  }
  if (config.requireBillingAddress) {
    const b = getBillingValues();
    if (!b.name || !b.line1 || !b.city || !b.postal || !b.country) return { ok: false, message: 'Bitte Rechnungsadresse vollständig ausfüllen.' };
  }
  return { ok: true };
}

function renderPayPalButtons() {
  if (!window.paypal) return;
  const amount = totalAmount().toFixed(2);
  window.paypal.Buttons({
    createOrder: function(data, actions) {
      const valid = validateAddresses();
      if (!valid.ok) {
        showMessage(valid.message, true);
        return Promise.reject(new Error(valid.message));
      }

      const purchaseUnit = { amount: { value: amount } };
      if (config.requireShippingAddress) {
        const s = getShippingValues();
        purchaseUnit.shipping = {
          name: { full_name: s.name },
          address: {
            address_line_1: s.line1,
            admin_area_2: s.city,
            postal_code: s.postal,
            country_code: s.country
          }
        };
      }

      return actions.order.create({ purchase_units: [ purchaseUnit ] });
    },
    onApprove: function(data, actions) {
      return actions.order.capture().then(function(details) {
        // payment succeeded
        saveEmptyCart();
        showMessage('Zahlung via PayPal erfolgreich. Vielen Dank!');
        setTimeout(()=> location.href = 'index.html', 1600);
      });
    },
    onError: function(err) { showMessage('PayPal Fehler: '+err.message, true); }
  }).render('#paypal-button-container');
}

// Stripe: client-side token creation (demo). For real charges a backend is required.
function initStripe() {
  stripe = Stripe(config.stripePublishableKey);
  const elements = stripe.elements();
  cardElement = elements.create('card', { hidePostalCode: true });
  cardElement.mount('#card-element');

  const form = document.getElementById('stripe-form');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();

    // if billing same as shipping, ensure fields are copied
    const billingSameEl = document.getElementById('billing-same');
    if (billingSameEl && billingSameEl.checked) copyShippingToBilling();

    const valid = validateAddresses();
    if (!valid.ok) { showMessage(valid.message, true); return; }

    document.getElementById('stripe-pay-btn').disabled = true;

    const billing = getBillingValues();
    const tokenResult = await stripe.createToken(cardElement, {
      name: billing.name || undefined,
      address_line1: billing.line1 || undefined,
      address_city: billing.city || undefined,
      address_zip: billing.postal || undefined,
      address_country: billing.country || undefined
    });

    if (tokenResult.error) {
      document.getElementById('card-error').innerText = tokenResult.error.message || 'Fehler';
      document.getElementById('stripe-pay-btn').disabled = false;
    } else {
      // In production: send tokenResult.token.id + billing/shipping to your backend to create a charge / PaymentIntent
      console.log('STRIPE TOKEN (send to backend):', tokenResult.token);
      saveEmptyCart();
      showMessage('Stripe‑Zahlung tokenisiert (Demo). Danke!');
      setTimeout(()=> location.href = 'index.html', 1400);
    }
  });
}

// expose for debug
window._payment_debug = { renderCart, totalAmount };
