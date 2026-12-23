import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Clock } from 'lucide-react';
import './StoreClosedOverlay.css';

export default function StoreClosedOverlay({ isVisible, onClose }) {
  if (!isVisible) return null;

  const now = new Date();
  const isHolidayPhoneOnly = now.getMonth() === 11 && (now.getDate() === 24 || now.getDate() === 31);
  const holidayDateLabel = now.getDate() === 31 ? '31.12.' : '24.12.';

  return (
    <AnimatePresence>
      <div className="store-closed-overlay" onClick={onClose}>
        <motion.div 
          className="store-closed-modal"
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.3 }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="store-closed-image">
            <img src="/images/oven_closed.png" alt="Pizzaofen aus" />
            <div className="store-closed-gradient"></div>
            <button className="store-closed-close-btn" onClick={onClose}>
              <X size={24} />
            </button>
          </div>
          
          <div className="store-closed-content">
            <Clock size={32} color="#cfa670" style={{ marginBottom: '15px' }} />
            <h2 className="store-closed-title">
              {isHolidayPhoneOnly ? 'NUR TELEFONISCHE BESTELLUNG' : 'UNSERE ÖFEN RUHEN'}
            </h2>
            <div className="store-closed-divider"></div>
            <p className="store-closed-text">
              {isHolidayPhoneOnly
                ? `Am ${holidayDateLabel} sind ausschließlich Pizzen und nur telefonisch bestellbar. Bitte rufen Sie uns direkt an:`
                : 'Pizza King hat aktuell geschlossen. Die Öfen glühen morgen ab 11:00 Uhr wieder für dich, um frische Pizzen zu backen.'}
            </p>
            {isHolidayPhoneOnly && (
              <a
                href="tel:04621999460"
                style={{
                  display: 'block',
                  width: '100%',
                  padding: '12px',
                  marginBottom: '12px',
                  background: 'rgba(207, 166, 112, 0.15)',
                  border: '1px solid #cfa670',
                  borderRadius: '10px',
                  color: '#cfa670',
                  fontWeight: 'bold',
                  fontSize: '1.15rem',
                  textDecoration: 'none'
                }}
              >
                📞 04621 / 999 460
              </a>
            )}
            <button className="btn btn-primary" style={{ marginTop: '10px', width: '100%' }} onClick={onClose}>
              Verstanden
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
