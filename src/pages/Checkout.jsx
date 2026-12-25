import React, { useState } from 'react';
import { ArrowRight, ArrowLeft, CheckCircle, Trash2, Plus, Minus, Loader2 } from 'lucide-react';
import { PayPalScriptProvider, PayPalButtons } from '@paypal/react-paypal-js';
import { useCart } from '../context/CartContext';
import { useAdmin } from '../context/AdminContext';
import { storeData } from '../data/storeData';
import { sendOrderConfirmationEmail } from '../services/emailService';
import { validateCheckoutForm, validateRealAddressWithOSM, verifyRealEmailDomain } from '../utils/addressValidation';
import DeliveryDateTimePicker from '../components/DeliveryDateTimePicker';
import Captcha from '../components/Captcha';
import './Checkout.css';

const PAYPAL_CLIENT_ID = import.meta.env.VITE_PAYPAL_CLIENT_ID || "AZchW2TIdgYmSrQoGdahiDqBOYOOWIQ9jdF_yh-oxltBfyuHnU2ticuLx7_txffYGoZhp_K9hgFzj-Va";

export default function Checkout() {
  const { cartItems, cartTotal, clearCart, removeFromCart, updateQuantity } = useCart();
  const { addOrder, isEmailBlacklisted, isStoreOpen } = useAdmin();
  const [step, setStep] = useState(1);
  const [orderType, setOrderType] = useState('delivery'); // delivery or pickup
  const [payment, setPayment] = useState('paypal');
  const [deliveryTime, setDeliveryTime] = useState({ type: 'ASAP', label: 'Schnellstmöglich (ca. 30–45 Min.)' });

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [street, setStreet] = useState('');
  const [plz, setPlz] = useState('24837');
  const [city, setCity] = useState('Schleswig');
  const [formErrors, setFormErrors] = useState({});
  const [isValidatingAddress, setIsValidatingAddress] = useState(false);
  const [isCaptchaVerified, setIsCaptchaVerified] = useState(false);

  const [discountCode, setDiscountCode] = useState('');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [discountError, setDiscountError] = useState('');
  
  const finalTotal = cartTotal * (1 - discountAmount / 100);

  const applyDiscount = async () => {
    setDiscountError('');
    if (!discountCode) return;
    const cleanCode = discountCode.trim().toUpperCase();

    if (!cleanCode) return;

    try {
      const { API_URL } = await import('../api');
      const res = await fetch(`${API_URL}/discount/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanCode })
      });
      const data = await res.json();
      if (data.success) {
        setDiscountAmount(data.discount);
      } else {
        setDiscountError(data.error || 'Ungültiger Code');
        setDiscountAmount(0);
      }
    } catch (err) {
      if (cleanCode.startsWith('KING-')) {
        setDiscountAmount(10);
      } else {
        setDiscountError('Fehler bei der Überprüfung');
      }
    }
  };

  // Helper to check minimum order requirements
  const checkMinOrderRequirements = () => {
    const now = new Date();
    if (now.getMonth() === 11 && (now.getDate() === 24 || now.getDate() === 31)) {
      return {
        isValid: false,
        message: `Am ${now.getDate()}.12. sind ausschließlich Pizzen und nur telefonisch unter 04621 / 999 460 bestellbar.`
      };
    }

    // 1. Overall minimum order total (10.00 € minimum for any order)
    if (finalTotal < 10.00) {
      return {
        isValid: false,
        message: `Der Mindestbestellwert beträgt 10,00 € (aktuell: ${finalTotal.toFixed(2).replace('.', ',')} €). Bitte fügen Sie noch Artikel für mindestens ${(10.00 - finalTotal).toFixed(2).replace('.', ',')} € hinzu.`
      };
    }

    // 2. Check delivery zone minimum order value if orderType is delivery
    if (orderType === 'delivery' && city) {
      const zone = storeData.deliveryZones.find(z => z.city === city || z.zip === plz);
      const minOrderForZone = zone ? zone.minOrder : 10.00;
      if (finalTotal < minOrderForZone) {
        return {
          isValid: false,
          message: `Der Mindestbestellwert für ${city || 'dieses Liefergebiet'} beträgt ${minOrderForZone.toFixed(2).replace('.', ',')} €. (Fehlender Betrag: ${(minOrderForZone - finalTotal).toFixed(2).replace('.', ',')} €)`
        };
      }
    }

    // 3. Main meal requirement: Must contain at least 1 food/meal item (not only sauces, dips, drinks, or cigarettes)
    const hasMainMeal = cartItems.some(item => {
      const fullName = (item.name || '').toLowerCase();
      const baseName = fullName.split('|')[0].split('+')[0].trim();
      // If it's an Aktion, Pizza, or has dish modifiers, it's definitely a main meal
      if (baseName.includes('aktion') || baseName.includes('pizza') || fullName.includes('beilagen:') || fullName.includes('saucen:') || fullName.includes('+') || fullName.includes('cm)')) {
        return true;
      }
      // Exclude standalone sauces, dips, drinks, cigarettes
      const isSauceOrDip = baseName.includes('ketchup') || baseName.includes('mayo') || baseName.includes('sauce') || baseName.includes('dip') || baseName.includes('tzatziki') || baseName.includes('remoulade');
      const isDrink = baseName.includes('cola') || baseName.includes('sprite') || baseName.includes('fanta') || baseName.includes('mezzo') || baseName.includes('red bull') || baseName.includes('pilsener') || baseName.includes('radler') || baseName.includes('bier') || baseName.includes('wodka') || baseName.includes('whiskey') || baseName.includes('chivas') || baseName.includes('jameson') || baseName.includes('jack daniel') || baseName.includes('oldesloer') || baseName.includes('limo');
      const isCigarette = baseName.includes('stück') && (baseName.includes('lucky') || baseName.includes('camel') || baseName.includes('west') || baseName.includes('gauloises') || baseName.includes('marlboro') || baseName.includes('john player') || baseName.includes('pall mall') || baseName.includes('l&m') || baseName.includes('winston'));
      
      return !(isSauceOrDip || isDrink || isCigarette);
    });

    if (!hasMainMeal) {
      return {
        isValid: false,
        message: 'Eine Bestellung nur aus Saucen, Dips, Getränken oder Zigaretten ist leider nicht möglich. Bitte bestellen Sie mindestens ein Hauptgericht (z. B. Pizza, Burger, Döner, Snacks oder Auflauf) mit.'
      };
    }

    return { isValid: true };
  };

  const handleNext = () => {
    if (cartItems.length === 0) return;
    const minCheck = checkMinOrderRequirements();
    if (!minCheck.isValid) {
      alert(minCheck.message);
      return;
    }
    setStep(s => s + 1);
  };

  const handlePrev = () => setStep(s => s - 1);

  const handleCheckoutComplete = (extraData = {}) => {
    if (cartItems.length === 0) return;
    const minCheck = checkMinOrderRequirements();
    if (!minCheck.isValid) {
      alert(minCheck.message);
      return;
    }
    if (isEmailBlacklisted(customerEmail)) {
      alert('Ihre E-Mail-Adresse wurde vom Inhaber gesperrt. Bestellungen sind leider nicht möglich.');
      return;
    }
    const paymentLabel = storeData.paymentMethods.find(p => p.id === payment)?.label || payment;
    const addressStr = orderType === 'delivery' ? `${street}, ${plz} ${city}` : 'Abholung im Restaurant (Domziegelhof 12-14)';
    
    const newOrder = addOrder({
      customer: customerName || 'Gast',
      customerEmail: customerEmail,
      phone: phone || 'Keine Angabe',
      address: addressStr,
      deliveryTime: deliveryTime?.label || 'Schnellstmöglich',
      items: cartItems.map(i => ({ id: i.id, name: i.name, price: i.price, quantity: i.quantity, image: i.image })),
      total: finalTotal,
      payment: paymentLabel,
      discount: discountAmount > 0 ? discountCode : null,
      ...extraData
    });

    sendOrderConfirmationEmail(newOrder.customerEmail || '', newOrder);

    setStep(4);
    clearCart();
  };

  if (cartItems.length === 0 && step !== 4) {
    if (!isStoreOpen) {
    return (
      <div className="container" style={{ padding: '120px 20px', textAlign: 'center', minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ background: 'rgba(231, 76, 60, 0.12)', border: '1px solid #e74c3c', borderRadius: '16px', padding: '40px 30px', maxWidth: '520px', color: '#fff' }}>
          <h2 style={{ color: '#ff8a80', fontFamily: 'Cinzel, serif', marginBottom: '14px' }}>Restaurant geschlossen</h2>
          <p style={{ color: '#ddd', fontSize: '1.05rem', lineHeight: 1.6, margin: 0 }}>
            Unser Restaurant hat gerade geschlossen. Leider können Sie aktuell nichts mehr bestellen (ab morgen 11:00 Uhr wieder geöffnet).
          </p>
        </div>
      </div>
    );
  }

  return (
      <div className="page-container container animate-fade-in" style={{ padding: '140px 20px 60px', textAlign: 'center' }}>
        <div className="glass-panel" style={{ maxWidth: '600px', margin: '0 auto', padding: '50px 30px' }}>
          <h1 className="text-gradient" style={{ marginBottom: '15px', fontSize: '2rem' }}>Ihr Warenkorb ist leer</h1>
          <p style={{ color: 'var(--color-text-muted)', marginBottom: '30px' }}>
            Sie haben noch keine leckeren Gerichte zu Ihrer Bestellung hinzugefügt.
          </p>
          <a href="/menu" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}>
            Zur Speisekarte <ArrowRight size={20} />
          </a>
        </div>
      </div>
    );
  }

  if (!isStoreOpen) {
    return (
      <div className="container" style={{ padding: '120px 20px', textAlign: 'center', minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ background: 'rgba(231, 76, 60, 0.12)', border: '1px solid #e74c3c', borderRadius: '16px', padding: '40px 30px', maxWidth: '520px', color: '#fff' }}>
          <h2 style={{ color: '#ff8a80', fontFamily: 'Cinzel, serif', marginBottom: '14px' }}>Restaurant geschlossen</h2>
          <p style={{ color: '#ddd', fontSize: '1.05rem', lineHeight: 1.6, margin: 0 }}>
            Unser Restaurant hat gerade geschlossen. Leider können Sie aktuell nichts mehr bestellen (ab morgen 11:00 Uhr wieder geöffnet).
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container container animate-fade-in" style={{ padding: '120px 20px 40px' }}>
      <h1 className="text-gradient text-center" style={{ marginBottom: '10px' }}>Kasse</h1>
      <p style={{ textAlign: 'center', color: 'var(--color-primary)', marginBottom: '40px', fontSize: '0.9rem' }}>
        Unsere Lieferzeiten sind von 11-22 Uhr. Bitte Lieferzeiten beachten, wenn Sie vorbestellen möchten.
      </p>
      
      <div className="checkout-layout">
        <div className="checkout-steps glass-panel">
          
          {/* Step 1: Order Type */}
          {step === 1 && (
            <div className="step-content animate-fade-in">
              <h2>1. Lieferart wählen</h2>
              <div className="options-grid">
                <button 
                  className={`option-card ${orderType === 'delivery' ? 'active' : ''}`}
                  onClick={() => setOrderType('delivery')}
                >
                  <h3>Lieferung</h3>
                  <p>Bequem nach Hause</p>
                </button>
                <button 
                  className={`option-card ${orderType === 'pickup' ? 'active' : ''}`}
                  onClick={() => setOrderType('pickup')}
                >
                  <h3>Abholung</h3>
                  <p>Domziegelhof 12-14, Schleswig</p>
                </button>
              </div>
              <div className="step-actions">
                <button className="btn btn-primary" onClick={handleNext}>Weiter <ArrowRight size={20} className="ml-2"/></button>
              </div>
            </div>
          )}

          {/* Step 2: Address */}
          {step === 2 && (
            <div className="step-content animate-fade-in">
              <h2>2. {orderType === 'delivery' ? 'Lieferadresse' : 'Kontaktdaten'}</h2>
              <form className="checkout-form" onSubmit={async (e) => {
                e.preventDefault();
                if (isEmailBlacklisted(customerEmail)) {
                  setFormErrors({ customerEmail: 'Diese E-Mail-Adresse / dieses Konto wurde gesperrt. Bestellungen sind nicht möglich.' });
                  return;
                }
                const validation = validateCheckoutForm(orderType, { customerName, customerEmail, phone, street, plz, city });
                if (!validation.isValid) {
                  setFormErrors(validation.errors);
                  return;
                }

                setIsValidatingAddress(true);

                // 1. Verify real DNS MX records for email domain
                const emailCheck = await verifyRealEmailDomain(customerEmail);
                if (!emailCheck.isValid) {
                  setIsValidatingAddress(false);
                  setFormErrors({ customerEmail: emailCheck.error });
                  return;
                }

                // 2. If delivery, validate real street & house number exist in selected PLZ / city using OSM API
                if (orderType === 'delivery') {
                  const osmResult = await validateRealAddressWithOSM(street, plz, city);
                  if (!osmResult.isValid) {
                    setIsValidatingAddress(false);
                    setFormErrors({ street: osmResult.error });
                    return;
                  }
                }

                setIsValidatingAddress(false);
                setFormErrors({});
                handleNext();
              }}>
                <div className="form-group">
                  <label>Name *</label>
                  <input type="text" required value={customerName} onChange={e => { setCustomerName(e.target.value); setFormErrors(prev => ({ ...prev, customerName: null })); }} className="form-input" placeholder="Max Mustermann" />
                  {formErrors.customerName && <div style={{ color: '#ef4444', fontSize: '0.8rem', marginTop: '4px' }}>{formErrors.customerName}</div>}
                </div>
                <div className="form-group">
                  <label>E-Mail *</label>
                  <input type="email" required value={customerEmail} onChange={e => { setCustomerEmail(e.target.value); setFormErrors(prev => ({ ...prev, customerEmail: null })); }} className="form-input" placeholder="deine@email.de" />
                  {formErrors.customerEmail && <div style={{ color: '#ef4444', fontSize: '0.8rem', marginTop: '4px' }}>{formErrors.customerEmail}</div>}
                </div>
                <div className="form-group">
                  <label>Telefon *</label>
                  <input type="tel" required value={phone} onChange={e => { setPhone(e.target.value); setFormErrors(prev => ({ ...prev, phone: null })); }} className="form-input" placeholder="Für Rückfragen (z.B. 0170 1234567)" />
                  {formErrors.phone && <div style={{ color: '#ef4444', fontSize: '0.8rem', marginTop: '4px' }}>{formErrors.phone}</div>}
                </div>
                {orderType === 'delivery' && (
                  <>
                    <div className="form-group">
                      <label>Straße & Hausnummer *</label>
                      <input type="text" required value={street} onChange={e => { setStreet(e.target.value); setFormErrors(prev => ({ ...prev, street: null })); }} className="form-input" placeholder="z. B. Mühlenstraße 12" />
                      {formErrors.street && <div style={{ color: '#ef4444', fontSize: '0.8rem', marginTop: '4px' }}>{formErrors.street}</div>}
                    </div>
                    <div className="form-row">
                      <div className="form-group">
                        <label>Ort (Liefergebiet) *</label>
                        <select 
                          required 
                          value={city} 
                          onChange={e => {
                            const newCity = e.target.value;
                            setCity(newCity);
                            setFormErrors(prev => ({ ...prev, plz: null }));
                            const matchingZone = storeData.deliveryZones.find(z => z.city === newCity);
                            if (matchingZone && matchingZone.zip !== '—') {
                              setPlz(matchingZone.zip);
                            }
                          }} 
                          className="form-input"
                          style={{ appearance: 'auto', background: '#1a1b1a', color: '#fff' }}
                        >
                          <option value="" disabled>Ort auswählen...</option>
                          {storeData.deliveryZones.filter(z => z.zip !== '—').map((zone, idx) => (
                            <option key={idx} value={zone.city}>
                              {zone.city} ({zone.zip})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="form-group">
                        <label>PLZ *</label>
                        <input 
                          type="text" 
                          required 
                          value={plz} 
                          onChange={e => { setPlz(e.target.value); setFormErrors(prev => ({ ...prev, plz: null })); }} 
                          className="form-input" 
                          placeholder="24837" 
                          maxLength={5} 
                        />
                      </div>
                    </div>
                    {formErrors.plz && <div style={{ color: '#ef4444', fontSize: '0.8rem', marginTop: '4px' }}>{formErrors.plz}</div>}
                  </>
                )}

                <DeliveryDateTimePicker 
                  selectedDeliveryTime={deliveryTime}
                  onChangeDeliveryTime={setDeliveryTime}
                />

                <div className="step-actions split">
                  <button type="button" className="btn btn-outline" onClick={handlePrev} disabled={isValidatingAddress}><ArrowLeft size={20} className="mr-2"/> Zurück</button>
                  {!isStoreOpen ? (
                    <div style={{ background: 'rgba(231, 76, 60, 0.15)', border: '1px solid #e74c3c', borderRadius: '10px', padding: '16px', color: '#ff8a80', textAlign: 'center', fontWeight: 'bold' }}>
                      Unser Restaurant hat gerade geschlossen. Leider können Sie aktuell nichts mehr bestellen (ab morgen 11:00 Uhr wieder geöffnet).
                    </div>
                  ) : (
                    <button type="submit" className="btn btn-primary" disabled={isValidatingAddress}>
                      {isValidatingAddress ? 'Adresse wird geprüft...' : 'Weiter zur Zahlung'}
                    </button>
                  )}
                    {isValidatingAddress ? (
                      <>Adresse wird geprüft... <Loader2 size={18} className="ml-2 animate-spin" /></>
                    ) : (
                      <>Weiter <ArrowRight size={20} className="ml-2"/></>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Step 3: Payment */}
          {step === 3 && (
            <div className="step-content animate-fade-in">
              <h2>3. Zahlart</h2>
              <div className="options-list">
                {storeData.paymentMethods.map(method => (
                  <label key={method.id} className={`payment-option ${payment === method.id ? 'active' : ''}`}>
                    <input type="radio" name="payment" value={method.id} checked={payment === method.id} onChange={() => setPayment(method.id)} />
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontWeight: '600' }}>{method.label}</span>
                      {method.id === 'ec' && (
                        <small style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.8rem', marginTop: '2px' }}>
                          Die Zahlung erfolgt unkompliziert per mobilem Kartengerät direkt beim Lieferanten oder an der Kasse.
                        </small>
                      )}
                    </div>
                  </label>
                ))}
              </div>

              <div style={{ marginTop: '20px' }}>
                <Captcha onVerify={(verified) => setIsCaptchaVerified(verified)} />
              </div>

              {payment === 'paypal' ? (
                <div style={{ marginTop: '25px', opacity: isCaptchaVerified ? 1 : 0.5, pointerEvents: isCaptchaVerified ? 'auto' : 'none' }}>
                  <p style={{ fontSize: '0.9rem', color: 'var(--color-text-muted)', marginBottom: '15px' }}>
                    Klicken Sie auf den PayPal-Button, um die Zahlung im Live-Modus abzuschließen:
                  </p>
                  <PayPalScriptProvider options={{ "client-id": PAYPAL_CLIENT_ID, currency: "EUR" }}>
                    <PayPalButtons 
                      style={{ layout: "vertical", color: "gold", shape: "rect", label: "pay" }}
                      createOrder={(data, actions) => {
                        return actions.order.create({
                          purchase_units: [{
                            description: `Bestellung Pizza King Schleswig (${orderType === 'delivery' ? 'Lieferung' : 'Abholung'})`,
                            amount: {
                              currency_code: "EUR",
                              value: finalTotal.toFixed(2)
                            }
                          }]
                        });
                      }}
                      onApprove={(data, actions) => {
                        return actions.order.capture().then((details) => {
                          handleCheckoutComplete({
                            paypalOrderId: data?.orderID || details?.id,
                            paypalStatus: details?.status || 'COMPLETED'
                          });
                        });
                      }}
                      onError={(err) => {
                        console.error("PayPal Error:", err);
                        alert("Bei der PayPal-Zahlung ist ein Fehler aufgetreten. Bitte versuchen Sie es erneut oder wählen Sie eine andere Zahlungsart.");
                      }}
                    />
                  </PayPalScriptProvider>
                  <div className="step-actions" style={{ marginTop: '15px' }}>
                    <button className="btn btn-outline" onClick={handlePrev}><ArrowLeft size={20} className="mr-2"/> Zurück</button>
                  </div>
                </div>
              ) : (
                <div className="step-actions split">
                  <button className="btn btn-outline" onClick={handlePrev}><ArrowLeft size={20} className="mr-2"/> Zurück</button>
                  <button 
                    className="btn btn-primary" 
                    disabled={!isCaptchaVerified} 
                    onClick={() => {
                      if (!isCaptchaVerified) {
                        alert('Bitte löse zuerst die Captcha-Sicherheitsabfrage.');
                        return;
                      }
                      handleCheckoutComplete();
                    }}
                  >
                    Zahlungspflichtig bestellen <CheckCircle size={20} className="ml-2"/>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Step 4: Success */}
          {step === 4 && (
            <div className="step-content animate-fade-in text-center success-step">
              <CheckCircle size={60} color="var(--color-brand-secondary)" style={{ margin: '0 auto 20px' }} />
              <h2>Vielen Dank für Ihre Bestellung!</h2>
              <p>Ihre Bestellung wurde erfolgreich aufgenommen.</p>
              <div style={{ marginTop: '15px', padding: '15px', background: 'rgba(207, 166, 112, 0.15)', borderRadius: '10px', border: '1px solid #cfa670', display: 'inline-block' }}>
                <span style={{ color: '#cfa670', fontWeight: 'bold' }}>🕒 Gewünschte Liefer-/Abholzeit:</span>
                <div style={{ fontSize: '1.1rem', color: '#fff', marginTop: '4px', fontWeight: '600' }}>
                  {deliveryTime?.label || 'Schnellstmöglich'}
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Order Summary Sidebar */}
        <aside className="order-summary glass-panel">
          <h3>Bestellübersicht</h3>
          <div className="summary-items">
            {cartItems.map(item => (
              <div key={item.id} className="summary-item">
                <div className="summary-item-info">
                  <div className="summary-item-controls">
                    <button 
                      className="qty-btn" 
                      onClick={() => updateQuantity(item.id, item.quantity - 1)}
                      title="Menge verringern"
                    >
                      <Minus size={12} />
                    </button>
                    <span className="summary-item-qty">{item.quantity}x</span>
                    <button 
                      className="qty-btn" 
                      onClick={() => updateQuantity(item.id, item.quantity + 1)}
                      title="Menge erhöhen"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  <span className="summary-item-name">{item.name}</span>
                </div>
                <div className="summary-item-right">
                  <span className="summary-item-price">{(item.price * item.quantity).toFixed(2).replace('.', ',')} €</span>
                  <button 
                    className="remove-item-btn" 
                    onClick={() => removeFromCart(item.id)}
                    title="Artikel entfernen"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
            {cartItems.length === 0 && (
              <div className="summary-item">
                <span className="summary-item-name" style={{ color: 'rgba(255,255,255,0.5)' }}>Ihr Warenkorb ist leer.</span>
              </div>
            )}
          </div>
          <div style={{ marginTop: '20px', marginBottom: '20px', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '20px' }}>
            <div style={{ display: 'flex', gap: '10px' }}>
              <input 
                placeholder="Newsletter-Code" 
                value={discountCode} 
                onChange={e => setDiscountCode(e.target.value)} 
                style={{ flex: 1, padding: '10px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', outline: 'none' }} 
              />
              <button onClick={applyDiscount} className="bestseller-btn" style={{ padding: '10px 16px', fontSize: '0.8rem' }}>Einlösen</button>
            </div>
            {discountError && <div style={{ color: '#ef4444', fontSize: '0.8rem', marginTop: '8px' }}>{discountError}</div>}
            {discountAmount > 0 && <div style={{ color: '#22c55e', fontSize: '0.8rem', marginTop: '8px' }}>Gutschein aktiv: -{discountAmount}%!</div>}
          </div>
          <div className="summary-total" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Gesamt</span>
              <span className="total-price">{finalTotal.toFixed(2).replace('.', ',')} €</span>
            </div>
            <span style={{ fontSize: '0.75rem', color: 'rgba(255, 255, 255, 0.5)', textAlign: 'right', marginTop: '4px' }}>
              * Inkl. MwSt. & Pfand bei Flaschen
            </span>
          </div>

          <div style={{ marginTop: '15px', padding: '12px', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', fontSize: '0.8rem', color: '#fbbf24', lineHeight: '1.4' }}>
            💡 <strong>Bestell-Hinweis:</strong><br />
            - Mindestbestellwert: <strong>10,00 €</strong><br />
            - Es muss mindestens <strong>1 Hauptgericht</strong> (Pizza, Döner, Burger, Snacks, Auflauf etc.) mitbestellt werden. Nur Saucen, Dips, Getränke oder Zigaretten reichen nicht aus.
          </div>
        </aside>
      </div>
    </div>
  );
}
