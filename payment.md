# Zahlungssystem-Integration für Kiosk

Kurz: Empfehlung — **Stripe (Payment Intents + Stripe Terminal)** für Kiosk mit physischem Kartenleser; als schneller Fallback **Stripe Checkout**. Diese Datei fasst Optionen, empfohlene Architektur, Endpunkte, Security‑Hinweise und Test‑Checklist zusammen.

---

## 1. Kurzüberblick & Empfehlung
- Empfohlen: **Stripe**
  - Unterstützt: In‑Person (Terminal + Reader), on‑screen Karten, Apple/Google Pay, Webhooks, Tokenization.
  - Gute Sandbox / Test‑Tools.
- Alternative Anbieter: Adyen, PayPal/Braintree, Square, Mollie — je nach Regions-/Enterprise‑Bedarf.

## 2. Integrationsarten (Pros/Cons)
- Hosted Checkout (Stripe Checkout)
  - + Schnell; reduziert PCI‑Scope
  - - Weniger UI‑Kontrolle
- Client+Server (Payment Intents)
  - + Volle Kontrolle; Apple/Google Pay möglich
  - - Benötigt Backend + Webhooks
- In‑Person (Terminal + Reader)
  - + EMV/NFC, ideale UX für Kiosk
  - - Hardware + Connector/SDK + mehr Setup

## 3. Empfohlener Flow (Kiosk mit Reader + Web‑Fallback)
1. Kiosk verbindet Reader (Stripe Terminal) via Backend (connection token).
2. Kunde bestellt → Frontend fordert Backend: create PaymentIntent (amount).
3. Reader verarbeitet Zahlung; Backend/Webhook empfängt `payment_intent.succeeded` → Bestellung als bezahlt markieren.
4. Fallback: bei Reader‑Ausfall → Stripe Checkout oder Payment Request API (Apple/Google Pay).

## 4. Wichtige Backend‑Endpoints (Beispiel)
- POST /create-connection-token
  - Zweck: Stripe Terminal connection token (Reader verbinden)
  - Antwort: { secret: "<connection_token>" }

- POST /create-payment-intent
  - Eingabe: { amount, currency }
  - Aktion: stripe.paymentIntents.create(...)
  - Antwort: { clientSecret }

- POST /webhook
  - Empfang von Stripe Webhooks (z. B. payment_intent.succeeded)
  - Wichtig: Signaturprüfung

- Optional: POST /create-checkout-session (Hosted Checkout fallback)

### Beispiel (Node/Express - stark verkürzt)
```js
// create-payment-intent
app.post('/create-payment-intent', async (req,res)=>{
  const { amount } = req.body;
  const pi = await stripe.paymentIntents.create({
    amount, currency: 'eur', automatic_payment_methods: { enabled: true }
  });
  res.json({ clientSecret: pi.client_secret });
});

// create-connection-token
app.post('/create-connection-token', async (req,res)=>{
  const token = await stripe.terminal.connectionTokens.create();
  res.json({ secret: token.secret });
});

// webhook (verify signature)
app.post('/webhook', express.raw({type:'application/json'}), (req,res)=>{
  const event = stripe.webhooks.constructEvent(req.body, sig, endpointSecret);
  if (event.type === 'payment_intent.succeeded') { /* mark order paid */ }
  res.sendStatus(200);
});
```

## 5. Frontend‑Flow (Kiosk)
- Reader verbinden (connection token vom Backend).
- Bei Checkout: request Backend → Backend erstellt PaymentIntent → Frontend/Terminal verarbeitet Zahlvorgang.
- UI: warte‑zustand → Erfolg/Misserfolg anzeigen → Backend/Webhook finalisiert Bestellung.

## 6. Security & Compliance (Must‑do)
- HTTPS überall (Kiosk ↔ Backend, Backend ↔ Stripe).
- Webhook‑Signatur verifizieren (Kein Blind‑Trust).
- Karte niemals selbst speichern; Tokenization durch PSP nutzen.
- Idempotency‑Keys für serverseitige Calls (vermeidet doppelte Abbuchungen).
- Minimieren PCI‑Scope (Checkout / Payment Request API helfen).

## 7. Hardware & Betrieb
- Prüfe kompatible Reader (z. B. Verifone P400, BBPOS WisePOS, Stripe Reader M2) — Provider‑Docs prüfen.
- Stabile Netzwerkverbindung, Power‑/Watchdog für Kiosk.
- Belegdruck / E‑Receipt (E‑Mail) einplanen.
- Geräte‑Registrierung & OTA‑Updates für Reader berücksichtigen.

## 8. Test‑/Go‑Live‑Checklist
- Testmodus: alle Test‑Karten (approve/decline/3DS etc.).
- Webhook‑Retries & Fehlerfälle testen.
- Refunds / Partial captures testen.
- Reconciliation mit PSP‑Dashboard prüfen.

## 9. Aufwandsschätzung (grob)
- Stripe Checkout only: niedrig (1–2 Tage).  
- Payment Intents (on‑screen card + Apple/Google Pay): mittel (2–5 Tage).  
- Stripe Terminal + Reader: mittel‑hoch (3–10 Tage inkl. Hardwaretests).

## 10. Nächste Schritte (Vorschlag)
- Wenn du willst: Erstelle Beispiel‑Implementation (Backend + Frontend) für **Stripe Terminal (Testmodus)** — ich kann: 
  - a) komplettes Demo‑Backend (Node/Express) + WebUI → Reader flow simulieren
  - b) nur Stripe Checkout Integration (schneller)

---

## Konfiguration (config.json)
Die Demo‑UI liest `HTML/config.json` für API‑Keys (PayPal client‑id, Stripe publishable key), Währung und Adress‑Optionen.

Folgende zusätzliche Flags steuern die Anzeige/Validierung von Adressfeldern im Checkout:
- `requireShippingAddress` (boolean) — wenn true, wird die Lieferadresse abgefragt und validiert.
- `requireBillingAddress` (boolean) — wenn true, wird die Rechnungsadresse abgefragt und validiert.

Beispiel `config.json` (nur Publishable / Client IDs hier; geheime Server‑Keys gehören auf dein Backend):

```json
{
  "paypalClientId": "YOUR_PAYPAL_CLIENT_ID",
  "stripePublishableKey": "YOUR_STRIPE_PUBLISHABLE_KEY",
  "currency": "EUR",
  "requireShippingAddress": false,
  "requireBillingAddress": false
}
```

---

### Ressourcen
- Stripe Terminal docs: https://stripe.com/docs/terminal
- Stripe PaymentIntents: https://stripe.com/docs/payments/payment-intents
- PCI‑Basics: https://stripe.com/docs/security

---

Wenn du eine Beispiel‑Implementierung möchtest, sag mir: **Terminal** (Reader) oder **Checkout** (kein Reader) — ich lege den Code an.