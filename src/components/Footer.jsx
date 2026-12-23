import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Send } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import { getTranslation } from '../data/translations';
import { sendNewsletterEmail } from '../services/emailService';
import './Footer.css';

export default function Footer() {
  const { addNewsletterSubscriber, language } = useAdmin();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState(''); // '', 'loading', 'success', 'error'
  const t = getTranslation(language);

  const handleSubscribe = async (e) => {
    e.preventDefault();
    if (!email) return;
    
    setStatus('loading');
    
    // Save to Admin Dashboard
    if (addNewsletterSubscriber) addNewsletterSubscriber(email);

    // Send Welcome Email
    try {
      const res = await sendNewsletterEmail(email);
      if (res.success || res.code) {
        if (res.code) {
          localStorage.setItem('pk_newsletter_code', res.code);
          localStorage.setItem('pk_newsletter_subscribed', 'true');
        }
        setStatus('success');
        setEmail('');
        setTimeout(() => setStatus(''), 4000);
      } else {
        setStatus('error');
      }
    } catch (err) {
      console.error(err);
      setStatus('error');
    }
  };
  return (
    <footer className="footer">
      <div className="container footer-content">
        <div className="footer-brand">
          <h2 style={{ fontFamily: 'var(--font-heading)', color: 'var(--color-text)', fontSize: '2rem', marginBottom: '1rem' }}>
            PIZZA KING
          </h2>
          <p style={{ color: 'var(--color-text-muted)', maxWidth: '300px', lineHeight: '1.6' }}>
            {t.traditionDesc2}
          </p>
        </div>

        <div className="footer-links">
          <h3>{t.navigation}</h3>
          <Link to="/">{t.home || 'Startseite'}</Link>
          <Link to="/menu">{t.menu}</Link>
          <Link to="/about">{t.about}</Link>
          <Link to="/contact">{t.contact}</Link>
          <Link to="/impressum">{t.impressum}</Link>
        </div>

        <div className="footer-links">
          <h3>{t.contact}</h3>
          <p>Domziegelhof 12-14</p>
          <p>24837 Schleswig</p>
          <p style={{ color: 'var(--color-primary)', fontWeight: 'bold', marginTop: '6px' }}>Tel: 04621 / 999 460<br/>Tel: 04621 / 999 461</p>
          <p style={{ color: 'var(--color-primary)', fontWeight: 'bold' }}>Email: kontakt@pizzaking-schleswig.de</p>
        </div>

        <div className="footer-social">
          <h3>{t.followUs}</h3>
          <div className="social-icons">
            <a href="https://www.facebook.com/PizzaKingSL" target="_blank" rel="noopener noreferrer" aria-label="Facebook">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>
              </svg>
            </a>
            <a href="https://www.instagram.com/pizza.king.schleswig/" target="_blank" rel="noopener noreferrer" aria-label="Instagram">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
                <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/>
                <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>
              </svg>
            </a>
          </div>
        </div>
        <div className="footer-newsletter" style={{ flex: '1', minWidth: '280px' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', color: 'var(--color-primary)', fontSize: '1.2rem', marginBottom: '1rem' }}>{t.newsletter}</h3>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', marginBottom: '15px' }}>{t.newsletterFooterDesc}</p>
          
          <form onSubmit={handleSubscribe} style={{ display: 'flex', gap: '8px', position: 'relative' }}>
            {/* Honeypot Anti-Bot Field */}
            <input
              type="text"
              name="website_hp_check"
              tabIndex="-1"
              autoComplete="off"
              style={{ display: 'none', position: 'absolute', left: '-9999px' }}
              onChange={(e) => {
                // Bots filled this field
                window._hp_val = e.target.value;
              }}
            />
            <input 
              type="email" 
              placeholder={t.emailPlaceholder} 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              style={{ flex: '1', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', padding: '12px 15px', borderRadius: '8px', color: '#fff', outline: 'none' }}
            />
            <button 
              type="submit" 
              disabled={status === 'loading'}
              style={{ background: 'var(--color-primary)', color: '#000', border: 'none', borderRadius: '8px', padding: '0 20px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              {status === 'loading' ? '...' : <Send size={18} />}
            </button>
          </form>
          {status === 'success' && <p style={{ color: '#22c55e', fontSize: '0.85rem', marginTop: '8px' }}>Willkommen! Check dein Postfach.</p>}
          {status === 'error' && <p style={{ color: '#ef4444', fontSize: '0.85rem', marginTop: '8px' }}>Ein Fehler ist aufgetreten.</p>}
        </div>

      </div>
      <div className="footer-bottom">
        <div className="container" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flexDirection: 'column' }}>
          <p>&copy; {new Date().getFullYear()} Pizza King Schleswig. {t.rights}</p>
          <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: '5px' }}>Änderungen und Irrtümer vorbehalten.</p>
          <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '4px', opacity: 0.8 }}>* Hinweis: Produktabbildungen von Gerichten sind KI-generiert und dienen als Serviervorschlag.</p>
          <a
            href="https://astrodesign.vercel.app/#/"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '10px',
              marginTop: '14px',
              fontSize: '0.98rem',
              color: 'var(--color-text-muted)',
              textDecoration: 'none',
              padding: '6px 14px',
              borderRadius: '999px',
              border: '1px solid rgba(207, 166, 112, 0.2)',
              background: 'rgba(207, 166, 112, 0.05)',
              transition: 'all 0.2s ease'
            }}
          >
            <img src="/images/astrodesign-icon.png" alt="Astrodesign" style={{ width: '32px', height: '32px', borderRadius: '50%', objectFit: 'cover', border: '1px solid rgba(207, 166, 112, 0.5)' }} />
            <span>Designed by <strong style={{ color: '#cfa670' }}>Astrodesign</strong></span>
          </a>
        </div>
      </div>
    </footer>
  );
}
