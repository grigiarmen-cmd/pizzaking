import React, { useState, useEffect, useRef } from 'react';
import { API_URL } from '../api';
import { 
  LayoutDashboard, 
  ShoppingBag, 
  UtensilsCrossed, 
  Settings, 
  TrendingUp, 
  Clock, 
  Printer, 
  Search, 
  Power, 
  Lock, 
  Mail, 
  Eye, 
  EyeOff, 
  Plus, 
  Trash2, 
  Tag, 
  CheckCircle,
  Euro,
  User,
  MapPin,
  Phone,
  LogOut,
  X
} from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import { sendVerificationEmail } from '../services/emailService';
import './Admin.css';

const getArtNo = (it) => {
  if (!it || typeof it === 'string') return '';
  if (it.articleNo) return String(it.articleNo);
  const numMatch = (it.name || '').match(/^0*(\d+\s*[a-zA-Z]?)\./);
  if (numMatch) return numMatch[1].replace(/\s+/g, '');
  const idMatch = it.id ? String(it.id).match(/^0*(\d+[a-zA-Z]?)/) : null;
  return idMatch ? idMatch[1] : '';
};

const safeText = (val, fallback = '') => {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return String(val);
  if (typeof val === 'object') {
    return val.de || val.en || val.ru || val.description || val.title || val.name || fallback;
  }
  return String(val);
};

export default function Admin() {
  const { 
    isAuthenticated, 
    login, 
    verifyAdminLogin,
    logout, 
    orders, 
    updateOrderStatus, 
    deleteCashOrders,
    offers, 
    removeOffer, 
    menu, 
    addMenuItem,
    updateMenuItem,
    bulkDeleteMenuItems,
    isStoreOpen,
    toggleStoreOpen,
    syncStatus,
    bulkUpdatePrices,
    allUsers,
    deleteUser,
    bulkDeleteUsers,
    bulkBanUsers,
    bulkUnbanUsers,
    blacklistedEmails,
    isEmailBlacklisted,
    toggleBlacklistEmail,
    newsletterSubscribers
  } = useAdmin();

  // Multi-Select Customers & Blacklist State
  const [selectedCustomerEmails, setSelectedCustomerEmails] = useState([]);
  const [selectedBlacklistEmails, setSelectedBlacklistEmails] = useState([]);

  // Custom Blacklist Input State
  const [customBlacklistInput, setCustomBlacklistInput] = useState('');

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Dashboard Tab state
  const [activeTab, setActiveTab] = useState('orders'); // orders, offers, menu, stats, settings
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrderDetails, setSelectedOrderDetails] = useState(null);

  // Payment & Date Filter state for Orders
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState(''); // YYYY-MM-DD, empty = all days

  // Dish Multi-Select & Bulk Pricing State
  const [selectedItemIds, setSelectedItemIds] = useState([]);
  const [showBulkPriceModal, setShowBulkPriceModal] = useState(false);
  const [bulkPriceInput, setBulkPriceInput] = useState('');

  // New Offer Form State
  const [showNewOfferModal, setShowNewOfferModal] = useState(false);
  const [newOfferTitle, setNewOfferTitle] = useState('');
  const [newOfferDesc, setNewOfferDesc] = useState('');
  const [newOfferPrice, setNewOfferPrice] = useState('');
  const [newOfferBadge, setNewOfferBadge] = useState('HOT DEAL');
  const [newOfferImage, setNewOfferImage] = useState('/images/pizzen/pizzen%20fleisch/pizza%20king%20II.jpeg');

  // New Menu Item Modal State
  const [showNewMenuModal, setShowNewMenuModal] = useState(false);
  const [newMenuCategory, setNewMenuCategory] = useState('Pizza');
  const [newMenuId, setNewMenuId] = useState('');
  const [newMenuName, setNewMenuName] = useState('');
  const [newMenuDesc, setNewMenuDesc] = useState('');
  const [newMenuPrice, setNewMenuPrice] = useState('');
  const [newMenuImage, setNewMenuImage] = useState('/images/pizzen/pizzen%20fleisch/pizza%20king%20II.jpeg');

  // Edit Menu Item Modal State
  const [editingItem, setEditingItem] = useState(null);
  const [editArticleNo, setEditArticleNo] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editImage, setEditImage] = useState('');
  const [editIsSoldOut, setEditIsSoldOut] = useState(false);
  const [editIsTopSeller, setEditIsTopSeller] = useState(false);
  const [editStock, setEditStock] = useState('');

  // Store Controls (persisted & auto-closes at 21:45)
  const isWithinOpeningHours = () => {
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    return mins >= 11 * 60 && mins < 21 * 60 + 45;
  };

  const [isOpenStore, setIsOpenStore] = useState(() => {
    const saved = localStorage.getItem('pk_store_manual_open');
    if (saved !== null) return saved === 'true';
    return isWithinOpeningHours();
  });
  const [estimatedTime, setEstimatedTime] = useState('25-35 min');

  // Live Order Notification Toast
  const [newOrderToast, setNewOrderToast] = useState(null);
  const knownOrderIdsRef = useRef(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (knownOrderIdsRef.current === null) {
      knownOrderIdsRef.current = new Set(orders.map(o => String(o.id)));
      return;
    }
    const newOrders = orders.filter(o => !knownOrderIdsRef.current.has(String(o.id)));
    if (newOrders.length > 0) {
      newOrders.forEach(o => knownOrderIdsRef.current.add(String(o.id)));
      const latest = newOrders[0];
      setNewOrderToast(latest);
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
        osc.start();
        osc.stop(ctx.currentTime + 0.4);
      } catch (e) {}
      const timer = setTimeout(() => setNewOrderToast(null), 10000);
      return () => clearTimeout(timer);
    }
  }, [orders, isAuthenticated]);

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    const res = await login(loginEmail, loginPassword);
    if (!res.success) {
      setLoginError(res.message);
    }
  };

  const handleCreateOffer = (e) => {
    e.preventDefault();
    if (!newOfferTitle || !newOfferPrice) return;
    addOffer({
      title: newOfferTitle,
      description: newOfferDesc,
      price: newOfferPrice.includes('€') ? newOfferPrice : `${newOfferPrice} €`,
      badge: newOfferBadge,
      image: newOfferImage
    });
    setShowNewOfferModal(false);
    setNewOfferTitle('');
    setNewOfferDesc('');
    setNewOfferPrice('');
  };

  const handleSaveMenuItem = (e) => {
    e.preventDefault();
    if (!editingItem) return;
    updateMenuItem(editingItem.id, {
      articleNo: editArticleNo.trim(),
      category: editingItem.category,
      name: editName,
      price: editPrice.includes('€') ? editPrice : `${editPrice} €`,
      desc: editDesc,
      image: editImage,
      isSoldOut: editIsSoldOut,
      isTopSeller: editIsTopSeller,
      stock: editStock
    });
    setEditingItem(null);
  };

  // Compute Revenue
  const totalRevenue = orders.reduce((sum, o) => sum + (o.total || 0), 0);

  // IF NOT AUTHENTICATED: RENDER ADMIN LOGIN GATE
  if (!isAuthenticated) {
    return (
      <div className="admin-container" style={{ justifyContent: 'center', alignItems: 'center', minHeight: '85vh', background: 'radial-gradient(circle at center, #181918 0%, #0a0b0a 100%)' }}>
        <div style={{ background: '#121312', border: '1px solid rgba(207, 166, 112, 0.3)', borderRadius: '24px', padding: '50px 40px', width: '100%', maxWidth: '440px', boxShadow: '0 20px 60px rgba(0,0,0,0.9)' }}>
          <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'rgba(207,166,112,0.15)', border: '1px solid #cfa670', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', color: '#cfa670' }}>
            <Lock size={28} />
          </div>

          <h2 style={{ fontFamily: 'Cinzel, serif', textAlign: 'center', color: '#ffffff', fontSize: '1.8rem', letterSpacing: '1px', margin: '0 0 8px 0' }}>
            ADMIN LOGIN
          </h2>
          <p style={{ textAlign: 'center', color: '#888888', fontSize: '0.85rem', marginBottom: '30px' }}>
            Pizza King Schleswig – Geschützter Verwaltungsbereich
          </p>

          {loginError && (
            <div style={{ background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', padding: '12px 16px', borderRadius: '12px', fontSize: '0.85rem', marginBottom: '20px', textAlign: 'center' }}>
              {loginError}
            </div>
          )}

          <form onSubmit={handleLoginSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div>
              <label style={{ display: 'block', color: '#cfa670', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '8px' }}>
                Admin E-Mail Adresse
              </label>
              <div style={{ position: 'relative' }}>
                <Mail size={18} color="#666" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)' }} />
                <input 
                  type="text" 
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="admin@pizzaking.de"
                  style={{ width: '100%', padding: '14px 14px 14px 44px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff', outline: 'none', fontSize: '0.95rem', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', color: '#cfa670', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '8px' }}>
                Passwort
              </label>
              <div style={{ position: 'relative' }}>
                <Lock size={18} color="#666" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)' }} />
                <input 
                  type={showPassword ? "text" : "password"} 
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••••••"
                  style={{ width: '100%', padding: '14px 44px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff', outline: 'none', fontSize: '0.95rem', letterSpacing: showPassword ? 'normal' : '2px', boxSizing: 'border-box' }}
                />
                <button 
                  type="button" 
                  onClick={() => setShowPassword(!showPassword)}
                  style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#666', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button 
              type="submit"
              style={{ background: '#cfa670', color: '#000000', border: 'none', padding: '16px', borderRadius: '12px', fontWeight: 'bold', fontSize: '1rem', letterSpacing: '1px', cursor: 'pointer', marginTop: '10px', transition: 'all 0.2s ease' }}
            >
              ANMELDEN
            </button>
          </form>
        </div>
      </div>
    );
  }

  // IF AUTHENTICATED: RENDER FULL ADMIN DASHBOARD
  return (
    <div className="admin-container">
      <style>{`
        @media print {
          @page { size: 80mm auto; margin: 2mm; }
          html, body, #root, main, .app, .admin-container {
            min-height: 0 !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            overflow: visible !important;
          }
          header, nav, footer, .no-print { display: none !important; }
          .admin-container > *:not(#printable-receipt):not(style) {
            display: none !important;
          }
          #printable-receipt {
            display: block !important;
            position: static !important;
            width: 100% !important;
            background: #ffffff !important;
            color: #000000 !important;
            font-family: Arial, Helvetica, sans-serif !important;
            padding: 2mm 5mm 4mm 2mm !important;
            box-sizing: border-box !important;
          }
          .no-print { display: none !important; }
        }
      `}</style>
      {/* Live Order Notification Toast */}
      {newOrderToast && (
        <div
          onClick={() => {
            setSelectedOrderDetails(newOrderToast);
            setNewOrderToast(null);
          }}
          style={{
            position: 'fixed',
            top: '20px',
            right: '20px',
            zIndex: 10001,
            background: 'linear-gradient(135deg, #142619 0%, #0d1610 100%)',
            border: '2px solid #22c55e',
            borderRadius: '16px',
            padding: '16px 22px',
            boxShadow: '0 15px 40px rgba(0,0,0,0.8), 0 0 25px rgba(34,197,94,0.3)',
            color: '#fff',
            cursor: 'pointer',
            maxWidth: '380px',
            animation: 'fadeInScale 0.25s ease-out'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '6px' }}>
            <span style={{ color: '#22c55e', fontWeight: 'bold', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
              🔔 Neue Bestellung eingegangen!
            </span>
            <button
              onClick={(e) => { e.stopPropagation(); setNewOrderToast(null); }}
              style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', padding: 0 }}
            >
              <X size={16} />
            </button>
          </div>
          <div style={{ fontSize: '0.9rem', color: '#ddd' }}>
            <strong>#{newOrderToast.id}</strong> • {newOrderToast.customer} • <strong>{(newOrderToast.total || 0).toFixed(2).replace('.', ',')} €</strong>
          </div>
          {(newOrderToast.payment || '').toLowerCase().includes('paypal') && (
            <div style={{ marginTop: '6px', color: '#22c55e', fontSize: '0.82rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <CheckCircle size={14} /> PayPal: Geld ist eingegangen!
            </div>
          )}
        </div>
      )}
      {/* Top Header Bar */}
      <header className="admin-header-bar">
        <div className="admin-title-group">
          <h1>PIZZA KING DASHBOARD</h1>
          <p>Echtzeit-Verwaltung für Pizza King Schleswig (Domziegelhof 12-14)</p>
        </div>

        <div className="admin-status-pills">
          <button
            type="button"
            onClick={() => window.location.reload()}
            title="Klicken zum Neu laden"
            style={{
              background: syncStatus === 'error' ? 'rgba(239,68,68,0.18)' : 'rgba(34,197,94,0.15)',
              color: syncStatus === 'error' ? '#ef4444' : '#22c55e',
              border: syncStatus === 'error' ? '1px solid rgba(239,68,68,0.45)' : '1px solid rgba(34,197,94,0.3)',
              padding: '6px 12px',
              borderRadius: '8px',
              fontSize: '0.8rem',
              fontWeight: 'bold',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer'
            }}
          >
            <span style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: syncStatus === 'error' ? '#ef4444' : '#22c55e',
              display: 'inline-block',
              boxShadow: syncStatus === 'error' ? '0 0 8px #ef4444' : '0 0 8px #22c55e'
            }}></span>
            {syncStatus === 'error' ? 'Sync-Fehler (Klick zum Neu laden)' : 'Live-Sync (Aktiv)'}
          </button>

          <div className="flex items-center gap-2">
            <span style={{ fontSize: '0.85rem', color: '#888' }}>Lieferzeit:</span>
            <select 
              value={estimatedTime} 
              onChange={(e) => setEstimatedTime(e.target.value)}
              style={{ background: '#181918', color: '#cfa670', border: '1px solid rgba(207,166,112,0.3)', padding: '6px 12px', borderRadius: '8px', outline: 'none' }}
            >
              <option value="20-30 min">⚡ 20-30 min (Schnell)</option>
              <option value="25-35 min">🟢 25-35 min (Normal)</option>
              <option value="40-55 min">🟡 40-55 min (Hochbetrieb)</option>
              <option value="60+ min">🔴 60+ min (Überlastet)</option>
            </select>
          </div>

          <button 
            className={`admin-pill ${isStoreOpen ? 'open' : 'closed'}`}
            onClick={toggleStoreOpen}
          >
            <Power size={16} />
            {isStoreOpen ? 'RESTAURANT GEÖFFNET' : 'GESCHLOSSEN'}
          </button>

          <button className="admin-btn" onClick={logout} style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444', borderColor: 'rgba(239,68,68,0.3)' }} title="Abmelden">
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="admin-body">
        {/* Sidebar Nav */}
        <aside className="admin-sidebar">
          <button 
            className={`admin-nav-item ${activeTab === 'orders' ? 'active' : ''}`}
            onClick={() => setActiveTab('orders')}
          >
            <ShoppingBag size={18} />
            <span>Bestellungen ({orders.length})</span>
          </button>
          
          <button 
            className={`admin-nav-item ${activeTab === 'offers' ? 'active' : ''}`}
            onClick={() => setActiveTab('offers')}
          >
            <Tag size={18} />
            <span>Angebote & Banners ({offers.length})</span>
          </button>

          <button 
            className={`admin-nav-item ${activeTab === 'menu' ? 'active' : ''}`}
            onClick={() => setActiveTab('menu')}
          >
            <UtensilsCrossed size={18} />
            <span>Speisen & Bilder Editor</span>
          </button>

          <button 
            className={`admin-nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <LayoutDashboard size={18} />
            <span>Umsatz & Kennzahlen</span>
          </button>

          <button 
            className={`admin-nav-item ${activeTab === 'customers' ? 'active' : ''}`}
            onClick={() => setActiveTab('customers')}
          >
            <User size={18} />
            <span>Kunden ({allUsers.length})</span>
          </button>

          <button 
            className={`admin-nav-item ${activeTab === 'newsletter' ? 'active' : ''}`}
            onClick={() => setActiveTab('newsletter')}
          >
            <Mail size={18} />
            <span>Newsletter ({newsletterSubscribers?.length || 0})</span>
          </button>
        </aside>

        {/* Main Content Pane */}
        <main className="admin-content">

          {/* TAB 1: LIVE ORDERS */}
          {activeTab === 'orders' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px', flexWrap: 'wrap', gap: '15px' }}>
                <div>
                  <h2 style={{ fontFamily: 'Cinzel, serif', fontSize: '1.8rem', color: '#ffffff', margin: 0 }}>
                    Eingegangene Bestellungen
                  </h2>
                  <p style={{ color: '#888', fontSize: '0.85rem', margin: '4px 0 0 0' }}>
                    Gefiltert nach Status und Zahlungsart
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                  {/* Date Filter (Filter by Day) */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '0.85rem', color: '#888' }}>Datum:</span>
                    <input
                      type="date"
                      value={dateFilter}
                      onChange={(e) => setDateFilter(e.target.value)}
                      style={{ background: '#121312', color: '#cfa670', border: '1px solid rgba(207,166,112,0.3)', padding: '7px 12px', borderRadius: '10px', outline: 'none', cursor: 'pointer', colorScheme: 'dark' }}
                    />
                    {dateFilter && (
                      <button
                        type="button"
                        onClick={() => setDateFilter('')}
                        style={{ background: 'rgba(207,166,112,0.15)', color: '#cfa670', border: '1px solid rgba(207,166,112,0.3)', padding: '7px 10px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 'bold' }}
                      >
                        Alle Tage
                      </button>
                    )}
                  </div>

                  {/* Payment Filter Dropdown & Bulk Delete Barzahlung */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.85rem', color: '#888' }}>Zahlungsart:</span>
                    <select 
                      value={paymentFilter} 
                      onChange={(e) => setPaymentFilter(e.target.value)}
                      style={{ background: '#121312', color: '#cfa670', border: '1px solid rgba(207,166,112,0.3)', padding: '8px 14px', borderRadius: '10px', outline: 'none', cursor: 'pointer' }}
                    >
                      <option value="all">Alle Zahlungsarten</option>
                      <option value="bar">💵 Barzahlung</option>
                      <option value="ec">💳 EC / Kartenzahlung</option>
                      <option value="paypal">💙 PayPal</option>
                    </select>

                    {paymentFilter === 'bar' && (
                      <button 
                        type="button"
                        onClick={() => {
                          const cashCount = orders.filter(o => (o.payment || '').toLowerCase().includes('bar')).length;
                          if (cashCount === 0) {
                            alert('Keine Barzahlungen zum Löschen vorhanden.');
                            return;
                          }
                          if (window.confirm(`Möchtest du wirklich ALLE ${cashCount} Barzahlungen unwiderruflich löschen?`)) {
                            deleteCashOrders();
                          }
                        }}
                        style={{
                          background: 'rgba(239, 68, 68, 0.15)',
                          color: '#ef4444',
                          border: '1px solid rgba(239, 68, 68, 0.4)',
                          padding: '8px 14px',
                          borderRadius: '10px',
                          fontWeight: 'bold',
                          fontSize: '0.85rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          transition: 'all 0.2s'
                        }}
                        title="Alle Barzahlungen aus der Datenbank und Liste löschen"
                      >
                        <Trash2 size={15} />
                        Alle Barzahlungen löschen
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '6px' }}>
                    <span className="status-badge eingegangen">Neu: {orders.filter(o => o.status === 'eingegangen').length}</span>
                    <span className="status-badge zubereitung">In Küche: {orders.filter(o => o.status === 'zubereitung').length}</span>
                    <span className="status-badge zustellung">Unterwegs: {orders.filter(o => o.status === 'zustellung').length}</span>
                  </div>
                </div>
              </div>

              <div className="admin-table-wrapper">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ID & Uhrzeit</th>
                      <th>Kunde & Lieferadresse</th>
                      <th>Bestellte Artikel</th>
                      <th>Gesamtsumme</th>
                      <th>Zahlungsart</th>
                      <th>Status</th>
                      <th>Aktionen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders
                      .filter(order => {
                        if (dateFilter) {
                          const [y, m, d] = dateFilter.split('-');
                          const formattedFilter = `${Number(d)}.${Number(m)}.${y}`;
                          const paddedFilter = `${d}.${m}.${y}`;
                          if (order.date !== formattedFilter && order.date !== paddedFilter) return false;
                        }
                        if (paymentFilter === 'bar') return (order.payment || '').toLowerCase().includes('bar');
                        if (paymentFilter === 'ec') return (order.payment || '').toLowerCase().includes('ec') || (order.payment || '').toLowerCase().includes('kart');
                        if (paymentFilter === 'paypal') return (order.payment || '').toLowerCase().includes('paypal');
                        return true;
                      })
                      .map(order => (
                      <tr 
                        key={order.id}
                        onClick={() => setSelectedOrderDetails(order)}
                        style={{ cursor: 'pointer', transition: 'background 0.2s' }}
                        className="admin-order-row"
                        title="Klicken, um Bestelldetails & Bon anzuzeigen"
                      >
                        <td>
                          <strong style={{ color: '#cfa670', display: 'block', fontSize: '1rem', textDecoration: 'underline', textUnderlineOffset: '4px' }}>
                            #{order.id}
                          </strong>
                          <span style={{ fontSize: '0.8rem', color: '#888' }}>{order.time} Uhr ({order.date})</span>
                        </td>
                        <td>
                          <strong style={{ color: '#fff', display: 'block' }}>{order.customer}</strong>
                          <span style={{ fontSize: '0.8rem', color: '#aaa', display: 'block' }}>{order.address}</span>
                          <span style={{ fontSize: '0.8rem', color: '#cfa670' }}>Tel: {order.phone}</span>
                          {order.deliveryTime && (
                            <span style={{ fontSize: '0.8rem', color: '#fbbf24', display: 'block', marginTop: '2px', fontWeight: '600' }}>
                              🕒 Lieferzeit: {order.deliveryTime}
                            </span>
                          )}
                        </td>
                        <td>
                          <div style={{ fontSize: '0.85rem' }}>
                            {(order.items || []).map((it, idx) => {
                              const artNo = getArtNo(it);
                              return (
                                <div key={idx}>
                                  {typeof it === 'string'
                                    ? it
                                    : `${it.quantity || 1}x ${artNo ? `[${artNo}] ` : ''}${it.name} (${(it.price * (it.quantity || 1)).toFixed(2).replace('.', ',')} €)`}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        <td>
                          <strong style={{ fontSize: '1.1rem', color: '#ffffff' }}>{(order.total || 0).toFixed(2).replace('.', ',')} €</strong>
                        </td>
                        <td>
                          {(order.payment || '').toLowerCase().includes('paypal') ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                              <span style={{ fontSize: '0.85rem', color: '#38bdf8', background: 'rgba(56,189,248,0.12)', padding: '4px 8px', borderRadius: '6px', fontWeight: 'bold' }}>
                                PayPal
                              </span>
                              <span style={{ fontSize: '0.78rem', color: '#22c55e', background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.35)', padding: '3px 8px', borderRadius: '6px', fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <CheckCircle size={13} /> Geld ist eingegangen
                              </span>
                            </div>
                          ) : (
                            <span style={{ fontSize: '0.85rem', color: '#cfa670', background: 'rgba(207,166,112,0.1)', padding: '4px 8px', borderRadius: '6px' }}>
                              {order.payment}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={`status-badge ${order.status}`}>
                            {order.status === 'eingegangen' && 'Eingegangen'}
                            {order.status === 'zubereitung' && 'In Zubereitung'}
                            {order.status === 'zustellung' && 'In Zustellung'}
                            {order.status === 'erledigt' && 'Geliefert'}
                          </span>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {order.status === 'eingegangen' && (
                              <button className="admin-btn" style={{ background: '#3b82f6', color: '#fff' }} onClick={() => updateOrderStatus(order.id, 'zubereitung')}>
                                Zubereitung
                              </button>
                            )}
                            {order.status === 'zubereitung' && (
                              <button className="admin-btn" style={{ background: '#a855f7', color: '#fff' }} onClick={() => updateOrderStatus(order.id, 'zustellung')}>
                                In Zustellung
                              </button>
                            )}
                            {order.status === 'zustellung' && (
                              <button className="admin-btn" style={{ background: '#22c55e', color: '#fff' }} onClick={() => updateOrderStatus(order.id, 'erledigt')}>
                                Erledigt
                              </button>
                            )}
                            <button className="admin-btn" onClick={() => setSelectedOrderDetails(order)} title="Details & Bon">
                              <Printer size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 1.5: CUSTOMERS & BLACKLIST */}
          {activeTab === 'customers' && (() => {
            const isAllCustomersSelected = allUsers.length > 0 && selectedCustomerEmails.length === allUsers.length;
            const isAllBlacklistSelected = blacklistedEmails.length > 0 && selectedBlacklistEmails.length === blacklistedEmails.length;

            return (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px', flexWrap: 'wrap', gap: '15px' }}>
                  <div>
                    <h2 style={{ fontFamily: 'Cinzel, serif', fontSize: '1.8rem', color: '#ffffff', margin: 0 }}>
                      Kunden & Sperrliste (Blacklist)
                    </h2>
                    <p style={{ color: '#888', fontSize: '0.85rem', margin: '4px 0 0 0' }}>
                      Verwalte Kunden per Mehrfachauswahl: Wähle mehrere Kunden aus, um sie mit einem Klick zu bannen, zu entsperren oder zu löschen.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <span className="status-badge" style={{ background: 'rgba(207,166,112,0.15)', color: '#cfa670', border: '1px solid rgba(207,166,112,0.3)' }}>
                      Registrierte Kunden: {allUsers.length}
                    </span>
                    <span className="status-badge" style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)' }}>
                      Gesperrt: {blacklistedEmails.length}
                    </span>
                  </div>
                </div>

                {/* Manual Email Blacklist Form */}
                <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '16px', padding: '20px', marginBottom: '30px' }}>
                  <h3 style={{ color: '#ef4444', fontFamily: 'Cinzel, serif', fontSize: '1.1rem', margin: '0 0 10px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    🚫 E-Mail-Adresse Manuell Sperren / Bannen
                  </h3>
                  <p style={{ color: '#aaa', fontSize: '0.85rem', margin: '0 0 15px 0' }}>
                    Gesperrte E-Mail-Adressen können **keine Bestellungen mehr aufgeben** und sich **nicht mehr anmelden/registrieren**.
                  </p>
                  <form onSubmit={(e) => {
                    e.preventDefault();
                    if (!customBlacklistInput || !customBlacklistInput.includes('@')) return;
                    toggleBlacklistEmail(customBlacklistInput);
                    setCustomBlacklistInput('');
                  }} style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                    <input 
                      type="email" 
                      required 
                      value={customBlacklistInput} 
                      onChange={e => setCustomBlacklistInput(e.target.value)} 
                      placeholder="E-Mail-Adresse eingeben (z. B. spamer@mail.de)..." 
                      style={{ flex: 1, minWidth: '250px', padding: '12px 16px', background: '#121312', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '10px', color: '#fff', outline: 'none' }} 
                    />
                    <button type="submit" style={{ background: '#ef4444', color: '#fff', border: 'none', padding: '12px 24px', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer' }}>
                      🚫 SOFORT SPPEREN / BANNEN
                    </button>
                  </form>
                </div>

                {/* Bulk Actions Banner for Registered Customers */}
                {selectedCustomerEmails.length > 0 && (
                  <div style={{ background: 'rgba(207,166,112,0.15)', border: '1px solid rgba(207,166,112,0.4)', borderRadius: '12px', padding: '14px 20px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '15px' }}>
                    <span style={{ color: '#cfa670', fontWeight: 'bold', fontSize: '0.95rem' }}>
                      ✓ {selectedCustomerEmails.length} Kunden ausgewählt
                    </span>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <button 
                        className="admin-btn"
                        style={{ background: '#ef4444', color: '#fff', fontWeight: 'bold' }}
                        onClick={() => {
                          bulkBanUsers(selectedCustomerEmails);
                          setSelectedCustomerEmails([]);
                        }}
                      >
                        🚫 Alle {selectedCustomerEmails.length} Bannen
                      </button>

                      <button 
                        className="admin-btn"
                        style={{ background: '#22c55e', color: '#fff', fontWeight: 'bold' }}
                        onClick={() => {
                          bulkUnbanUsers(selectedCustomerEmails);
                          setSelectedCustomerEmails([]);
                        }}
                      >
                        ✅ Alle {selectedCustomerEmails.length} Entsperren
                      </button>

                      <button 
                        className="admin-btn"
                        style={{ background: 'rgba(239,68,68,0.2)', color: '#ef4444', borderColor: 'rgba(239,68,68,0.4)' }}
                        onClick={() => {
                          if (window.confirm(`Möchten Sie ${selectedCustomerEmails.length} Kunden wirklich dauerhaft löschen?`)) {
                            bulkDeleteUsers(selectedCustomerEmails);
                            setSelectedCustomerEmails([]);
                          }
                        }}
                      >
                        <Trash2 size={16} /> Alle {selectedCustomerEmails.length} Löschen
                      </button>

                      <button 
                        className="admin-btn"
                        style={{ background: 'rgba(255,255,255,0.1)', color: '#aaa' }}
                        onClick={() => setSelectedCustomerEmails([])}
                      >
                        Auswahl Aufheben
                      </button>
                    </div>
                  </div>
                )}

                <h3 style={{ color: '#cfa670', fontFamily: 'Cinzel, serif', fontSize: '1.2rem', marginBottom: '15px' }}>Registrierte Kundenliste</h3>
                <div className="admin-table-wrapper" style={{ marginBottom: '40px' }}>
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th style={{ width: '40px', textAlign: 'center' }}>
                          <input 
                            type="checkbox" 
                            checked={isAllCustomersSelected}
                            onChange={() => {
                              if (isAllCustomersSelected) setSelectedCustomerEmails([]);
                              else setSelectedCustomerEmails(allUsers.map(u => u.email));
                            }}
                            style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#cfa670' }}
                          />
                        </th>
                        <th>Name</th>
                        <th>E-Mail Adresse</th>
                        <th>Registrierungsdatum</th>
                        <th>Status / Sperre</th>
                        <th>Aktionen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allUsers.length === 0 ? (
                        <tr>
                          <td colSpan="6" style={{ textAlign: 'center', color: '#888', padding: '30px' }}>
                            Noch keine Kunden registriert.
                          </td>
                        </tr>
                      ) : (
                        allUsers.map((user, idx) => {
                          const blocked = isEmailBlacklisted(user.email);
                          const isSelected = selectedCustomerEmails.includes(user.email);
                          return (
                            <tr key={idx} style={{ background: isSelected ? 'rgba(207,166,112,0.12)' : (blocked ? 'rgba(239,68,68,0.1)' : 'transparent') }}>
                              <td style={{ textAlign: 'center' }}>
                                <input 
                                  type="checkbox" 
                                  checked={isSelected}
                                  onChange={() => {
                                    setSelectedCustomerEmails(prev => 
                                      prev.includes(user.email) ? prev.filter(e => e !== user.email) : [...prev, user.email]
                                    );
                                  }}
                                  style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#cfa670' }}
                                />
                              </td>
                              <td>
                                <strong style={{ color: '#fff', display: 'block', fontSize: '1rem' }}>{user.name}</strong>
                              </td>
                              <td>
                                <span style={{ color: '#aaa' }}>{user.email}</span>
                              </td>
                              <td>
                                <span style={{ color: '#cfa670' }}>{user.joined}</span>
                              </td>
                              <td>
                                {blocked ? (
                                  <span style={{ color: '#ef4444', fontWeight: 'bold', fontSize: '0.85rem' }}>🚫 GESPERRT</span>
                                ) : (
                                  <span style={{ color: '#22c55e', fontSize: '0.85rem' }}>🟢 Aktiv</span>
                                )}
                              </td>
                              <td>
                                <div style={{ display: 'flex', gap: '8px' }}>
                                  <button 
                                    className="admin-btn"
                                    onClick={() => toggleBlacklistEmail(user.email)}
                                    style={{ 
                                      background: blocked ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.2)', 
                                      color: blocked ? '#22c55e' : '#ef4444',
                                      borderColor: blocked ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'
                                    }}
                                  >
                                    {blocked ? '✅ Entsperren' : '🚫 Bannen'}
                                  </button>
                                  <button 
                                    className="admin-btn"
                                    onClick={() => {
                                      if (window.confirm(`Möchten Sie ${user.name} (${user.email}) löschen?`)) {
                                        deleteUser(user.email);
                                        setSelectedCustomerEmails(prev => prev.filter(e => e !== user.email));
                                      }
                                    }}
                                    style={{ background: 'rgba(255,255,255,0.05)', color: '#888' }}
                                    title="Kunde löschen"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Bulk Actions Banner for Blacklisted Emails */}
                {selectedBlacklistEmails.length > 0 && (
                  <div style={{ background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.4)', borderRadius: '12px', padding: '14px 20px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '15px' }}>
                    <span style={{ color: '#ef4444', fontWeight: 'bold', fontSize: '0.95rem' }}>
                      ✓ {selectedBlacklistEmails.length} gesperrte E-Mails ausgewählt
                    </span>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <button 
                        className="admin-btn"
                        style={{ background: '#22c55e', color: '#fff', fontWeight: 'bold' }}
                        onClick={() => {
                          bulkUnbanUsers(selectedBlacklistEmails);
                          setSelectedBlacklistEmails([]);
                        }}
                      >
                        ✅ Alle {selectedBlacklistEmails.length} Entsperren
                      </button>
                      <button 
                        className="admin-btn"
                        style={{ background: 'rgba(255,255,255,0.1)', color: '#aaa' }}
                        onClick={() => setSelectedBlacklistEmails([])}
                      >
                        Auswahl Aufheben
                      </button>
                    </div>
                  </div>
                )}

                {/* Blacklisted Emails Table */}
                <h3 style={{ color: '#ef4444', fontFamily: 'Cinzel, serif', fontSize: '1.2rem', marginBottom: '15px' }}>
                  Gesperrte E-Mail-Adressen ({blacklistedEmails.length})
                </h3>
                <div className="admin-table-wrapper">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th style={{ width: '40px', textAlign: 'center' }}>
                          <input 
                            type="checkbox" 
                            checked={isAllBlacklistSelected}
                            onChange={() => {
                              if (isAllBlacklistSelected) setSelectedBlacklistEmails([]);
                              else setSelectedBlacklistEmails([...blacklistedEmails]);
                            }}
                            style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#ef4444' }}
                          />
                        </th>
                        <th>Gesperrte E-Mail</th>
                        <th>Status</th>
                        <th>Aktion</th>
                      </tr>
                    </thead>
                    <tbody>
                      {blacklistedEmails.length === 0 ? (
                        <tr>
                          <td colSpan="4" style={{ textAlign: 'center', color: '#888', padding: '30px' }}>
                            Keine E-Mail-Adressen gesperrt.
                          </td>
                        </tr>
                      ) : (
                        blacklistedEmails.map((email, idx) => {
                          const isSelected = selectedBlacklistEmails.includes(email);
                          return (
                            <tr key={idx} style={{ background: isSelected ? 'rgba(239,68,68,0.2)' : 'transparent' }}>
                              <td style={{ textAlign: 'center' }}>
                                <input 
                                  type="checkbox" 
                                  checked={isSelected}
                                  onChange={() => {
                                    setSelectedBlacklistEmails(prev => 
                                      prev.includes(email) ? prev.filter(e => e !== email) : [...prev, email]
                                    );
                                  }}
                                  style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#ef4444' }}
                                />
                              </td>
                              <td>
                                <strong style={{ color: '#ef4444', fontSize: '1rem' }}>{email}</strong>
                              </td>
                              <td>
                                <span style={{ color: '#ef4444', fontSize: '0.85rem' }}>🚫 Bestellungen & Login Blockiert</span>
                              </td>
                              <td>
                                <button 
                                  className="admin-btn" 
                                  onClick={() => toggleBlacklistEmail(email)}
                                  style={{ background: 'rgba(34,197,94,0.2)', color: '#22c55e', borderColor: 'rgba(34,197,94,0.4)' }}
                                >
                                  ✅ Entsperren
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* TAB 1.7: NEWSLETTER */}
          {activeTab === 'newsletter' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px' }}>
                <div>
                  <h2 style={{ fontFamily: 'Cinzel, serif', fontSize: '1.8rem', color: '#ffffff', margin: 0 }}>
                    Newsletter-Abonnenten
                  </h2>
                  <p style={{ color: '#888', fontSize: '0.85rem', margin: '4px 0 0 0' }}>
                    Alle Kunden, die den VIP King-Club abonniert haben.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <span className="status-badge" style={{ background: 'rgba(207,166,112,0.15)', color: '#cfa670', border: '1px solid rgba(207,166,112,0.3)' }}>
                    Gesamt: {newsletterSubscribers?.length || 0}
                  </span>
                </div>
              </div>

              <div className="admin-table-wrapper">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>E-Mail Adresse</th>
                      <th>Anmeldedatum</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!newsletterSubscribers || newsletterSubscribers.length === 0 ? (
                      <tr>
                        <td colSpan="2" style={{ textAlign: 'center', color: '#888', padding: '30px' }}>
                          Noch keine Newsletter-Abonnenten.
                        </td>
                      </tr>
                    ) : (
                      newsletterSubscribers.map((sub, idx) => (
                        <tr key={idx}>
                          <td>
                            <strong style={{ color: '#fff', fontSize: '1rem' }}>{sub.email}</strong>
                          </td>
                          <td>
                            <span style={{ color: '#cfa670' }}>{sub.date}</span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: OFFERS MANAGER */}
          {activeTab === 'offers' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px' }}>
                <div>
                  <h2 style={{ fontFamily: 'Cinzel, serif', fontSize: '1.8rem', color: '#ffffff', margin: 0 }}>
                    Angebote & Banners (Live auf Startseite)
                  </h2>
                  <p style={{ color: '#888', fontSize: '0.85rem', margin: '4px 0 0 0' }}>
                    Hier erstellte Angebote erscheinen direkt oben auf der Home-Seite für alle Kunden.
                  </p>
                </div>

                <button 
                  className="admin-btn" 
                  style={{ background: '#cfa670', color: '#000', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 20px' }}
                  onClick={() => setShowNewOfferModal(true)}
                >
                  <Plus size={18} /> Neues Angebot Erstellen
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '25px' }}>
                {offers.map(offer => (
                  <div key={offer.id} style={{ background: '#121312', border: '1px solid rgba(207,166,112,0.3)', borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                    {offer.image && (
                      <div style={{ height: '160px', overflow: 'hidden', position: 'relative' }}>
                        <img src={offer.image} alt={offer.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <span style={{ position: 'absolute', top: '12px', right: '12px', background: '#cfa670', color: '#000', fontWeight: 'bold', fontSize: '0.75rem', padding: '4px 10px', borderRadius: '12px' }}>
                          {offer.badge || 'DEAL'}
                        </span>
                      </div>
                    )}
                    <div style={{ padding: '20px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                      <div>
                        <h3 style={{ fontFamily: 'Cinzel, serif', color: '#fff', fontSize: '1.3rem', margin: '0 0 8px 0' }}>{offer.title}</h3>
                        <p style={{ color: '#aaa', fontSize: '0.9rem', lineHeight: '1.5', margin: 0 }}>{offer.description}</p>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '20px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                        <span style={{ fontFamily: 'Cinzel, serif', color: '#cfa670', fontSize: '1.4rem', fontWeight: 'bold' }}>{offer.price}</span>
                        <button className="admin-btn" style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444', borderColor: 'rgba(239,68,68,0.3)' }} onClick={() => removeOffer(offer.id)}>
                          <Trash2 size={16} /> Löschen
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: MENU & IMAGE EDITOR */}
          {activeTab === 'menu' && (() => {
            const allMenuItems = Array.isArray(menu) ? menu.filter(Boolean).flatMap(cat => 
              Array.isArray(cat?.items) ? cat.items.filter(Boolean).map(item => ({ 
                ...item, 
                category: safeText(cat?.title || cat?.category || 'Unkategorisiert')
              })) : []
            ) : [];

            const filteredMenuItems = allMenuItems
              .filter(item => {
                const q = String(searchQuery || '').toLowerCase().trim();
                if (!q) return true;
                const nameMatch = safeText(item?.name).toLowerCase().includes(q);
                if (/\d/.test(q)) {
                  return nameMatch
                    || String(item?.id || '').toLowerCase().includes(q)
                    || String(item?.articleNo || '').toLowerCase().includes(q);
                }
                return nameMatch;
              })
              .sort((a, b) => {
                const q = String(searchQuery || '').toLowerCase().trim();
                if (!q) return 0;
                const aName = safeText(a?.name).toLowerCase();
                const bName = safeText(b?.name).toLowerCase();
                const aExact = aName.startsWith(q) || String(a?.id || '').toLowerCase() === q ? 0 : (aName.split(/\s+/).some(w => w.startsWith(q)) ? 1 : 2);
                const bExact = bName.startsWith(q) || String(b?.id || '').toLowerCase() === q ? 0 : (bName.split(/\s+/).some(w => w.startsWith(q)) ? 1 : 2);
                return aExact - bExact;
              })
              .slice(0, 50);

            const isAllSelected = filteredMenuItems.length > 0 && selectedItemIds.length === filteredMenuItems.length;

            return (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '15px' }}>
                  <div>
                    <h2 style={{ fontFamily: 'Cinzel, serif', fontSize: '1.8rem', color: '#ffffff', margin: 0 }}>
                      Speisen & Bilder Editor
                    </h2>
                    <p style={{ color: '#888', fontSize: '0.85rem', margin: '4px 0 0 0' }}>
                      Ändere Preise, Beschreibungen & Bildpfade aller Speisen in Echtzeit.
                    </p>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    <div style={{ position: 'relative' }}>
                      <Search size={16} color="#888" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
                      <input 
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Gericht oder Nr. suchen..."
                        style={{ padding: '10px 14px 10px 38px', background: '#121312', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '10px', color: '#fff', outline: 'none', width: '250px' }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowNewMenuModal(true)}
                      style={{ background: '#cfa670', color: '#000', border: 'none', padding: '10px 16px', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                      <Plus size={16} /> Neues Gericht
                    </button>
                  </div>
                </div>

                {/* Bulk Actions Banner */}
                {selectedItemIds.length > 0 && (
                  <div style={{ background: 'rgba(207,166,112,0.15)', border: '1px solid rgba(207,166,112,0.4)', borderRadius: '12px', padding: '14px 20px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '15px' }}>
                    <span style={{ color: '#cfa670', fontWeight: 'bold', fontSize: '0.95rem' }}>
                      ✓ {selectedItemIds.length} Gerichte ausgewählt
                    </span>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <button 
                        className="admin-btn"
                        style={{ background: '#cfa670', color: '#000', fontWeight: 'bold' }}
                        onClick={() => setShowBulkPriceModal(true)}
                      >
                        ⚡ Preis für alle {selectedItemIds.length} ändern
                      </button>
                      <button 
                        className="admin-btn"
                        style={{ background: '#e74c3c', color: '#fff', fontWeight: 'bold' }}
                        onClick={async () => {
                          if (window.confirm(`Möchtest du ${selectedItemIds.length} ausgewählte Gerichte wirklich dauerhaft löschen?`)) {
                            await bulkDeleteMenuItems(selectedItemIds);
                            setSelectedItemIds([]);
                          }
                        }}
                      >
                        🗑️ Ausgewählte löschen ({selectedItemIds.length})
                      </button>
                      <button 
                        className="admin-btn"
                        style={{ background: 'rgba(255,255,255,0.1)', color: '#aaa' }}
                        onClick={() => setSelectedItemIds([])}
                      >
                        Auswahl Aufheben
                      </button>
                    </div>
                  </div>
                )}

                <div className="admin-table-wrapper">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th style={{ width: '40px', textAlign: 'center' }}>
                          <input 
                            type="checkbox" 
                            checked={isAllSelected}
                            onChange={() => {
                              if (isAllSelected) setSelectedItemIds([]);
                              else setSelectedItemIds(filteredMenuItems.map(i => i.id));
                            }}
                            style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#cfa670' }}
                          />
                        </th>
                        <th>Bild</th>
                        <th>Gerichtsname</th>
                        <th>Kategorie</th>
                        <th>Preis</th>
                        <th>Aktionen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMenuItems.map((item, index) => {
                        const isSelected = selectedItemIds.includes(item.id);
                        return (
                          <tr key={String(item?.id || index)} style={{ background: isSelected ? 'rgba(207,166,112,0.08)' : 'transparent' }}>
                            <td style={{ textAlign: 'center' }}>
                              <input 
                                type="checkbox" 
                                checked={isSelected}
                                onChange={() => {
                                  setSelectedItemIds(prev => prev.includes(item.id) ? prev.filter(i => i !== item.id) : [...prev, item.id]);
                                }}
                                style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#cfa670' }}
                              />
                            </td>
                            <td>
                              <img src={safeText(item?.image || '')} alt={safeText(item?.name, 'Bild')} style={{ width: '50px', height: '50px', borderRadius: '8px', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.1)' }} />
                            </td>
                            <td>
                              <strong style={{ color: '#fff', fontSize: '0.95rem' }}>{safeText(item?.name, 'Unbenannt')}</strong>
                              <span style={{ display: 'block', fontSize: '0.8rem', color: '#888' }}>{safeText(item?.desc || item?.description, 'Keine Beschreibung')}</span>
                              <div style={{ display: 'flex', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                                {item?.stock !== undefined && item?.stock !== null && (
                                  <span style={{ fontSize: '0.7rem', background: Number(item.stock) > 0 ? 'rgba(59,130,246,0.2)' : 'rgba(239,68,68,0.2)', color: Number(item.stock) > 0 ? '#3b82f6' : '#ef4444', padding: '2px 6px', borderRadius: '4px' }}>
                                    📦 Lager: {item.stock} Stk.
                                  </span>
                                )}
                                {Boolean(item?.isSoldOut) && <span style={{ fontSize: '0.7rem', background: 'rgba(239,68,68,0.2)', color: '#ef4444', padding: '2px 6px', borderRadius: '4px' }}>Ausverkauft</span>}
                                {Boolean(item?.isTopSeller) && <span style={{ fontSize: '0.7rem', background: 'rgba(34,197,94,0.2)', color: '#22c55e', padding: '2px 6px', borderRadius: '4px' }}>Topseller</span>}
                              </div>
                            </td>
                            <td>
                              <span style={{ fontSize: '0.85rem', color: '#cfa670', background: 'rgba(207,166,112,0.1)', padding: '4px 8px', borderRadius: '6px' }}>{safeText(item.category)}</span>
                            </td>
                            <td>
                              <strong style={{ color: '#22c55e', fontSize: '1rem' }}>{safeText(item?.price)}</strong>
                            </td>
                            <td>
                              <button 
                                className="admin-btn"
                                onClick={() => {
                                  setEditingItem(item);
                                  setEditName(safeText(item?.name));
                                  setEditPrice(safeText(item?.price));
                                  setEditDesc(safeText(item?.desc || item?.description));
                                  setEditImage(safeText(item?.image));
                                  setEditIsSoldOut(Boolean(item?.isSoldOut));
                                  setEditIsTopSeller(Boolean(item?.isTopSeller));
                                  setEditStock(item?.stock !== undefined && item?.stock !== null ? String(item.stock) : '');
                                }}
                              >
                                Bearbeiten
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* TAB 4: REVENUE & ANALYTICS */}
          {activeTab === 'dashboard' && (
            <div>
              <h2 style={{ fontFamily: 'Cinzel, serif', fontSize: '1.8rem', color: '#ffffff', marginBottom: '25px' }}>
                Umsatz & Restaurant Kennzahlen
              </h2>

              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-card-header">
                    <span>Gesamtumsatz (Live)</span>
                    <Euro size={18} color="#cfa670" />
                  </div>
                  <h3 className="kpi-value">{totalRevenue.toFixed(2).replace('.', ',')} €</h3>
                  <span className="kpi-trend">
                    <TrendingUp size={14} /> Berechnet aus allen echten Bestellungen
                  </span>
                </div>

                <div className="kpi-card">
                  <div className="kpi-card-header">
                    <span>Gesamt-Bestellungen</span>
                    <ShoppingBag size={18} color="#3b82f6" />
                  </div>
                  <h3 className="kpi-value">{orders.length}</h3>
                  <span style={{ fontSize: '0.8rem', color: '#aaa' }}>Live in der Datenbank</span>
                </div>

                <div className="kpi-card">
                  <div className="kpi-card-header">
                    <span>Ø Bestellwert</span>
                    <TrendingUp size={18} color="#22c55e" />
                  </div>
                  <h3 className="kpi-value">
                    {orders.length > 0 ? (totalRevenue / orders.length).toFixed(2).replace('.', ',') : '0,00'} €
                  </h3>
                  <span style={{ fontSize: '0.8rem', color: '#aaa' }}>Pro Kunde</span>
                </div>
              </div>
            </div>
          )}

        </main>
      </div>

      {/* MODAL 0: BULK PRICE CHANGE */}
      {showBulkPriceModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: '#121312', border: '1px solid rgba(207,166,112,0.3)', borderRadius: '20px', padding: '35px', width: '100%', maxWidth: '460px', color: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ fontFamily: 'Cinzel, serif', margin: 0, color: '#cfa670' }}>Preis für {selectedItemIds.length} Gerichte Ändern</h3>
              <button onClick={() => setShowBulkPriceModal(false)} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer' }}><X size={20} /></button>
            </div>

            <form onSubmit={(e) => {
              e.preventDefault();
              if (!bulkPriceInput) return;
              bulkUpdatePrices(selectedItemIds, bulkPriceInput);
              setShowBulkPriceModal(false);
              setBulkPriceInput('');
              setSelectedItemIds([]);
            }} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ color: '#aaa', fontSize: '0.9rem', margin: 0 }}>
                Gib den neuen Preis ein, der für alle <strong>{selectedItemIds.length} ausgewählten Gerichte</strong> übernommen werden soll:
              </p>
              
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#cfa670', marginBottom: '6px' }}>Neuer Preis (€)</label>
                <input 
                  type="text" 
                  required 
                  value={bulkPriceInput} 
                  onChange={e => setBulkPriceInput(e.target.value)} 
                  placeholder="z.B. 12,90" 
                  style={{ width: '100%', padding: '14px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '10px', color: '#fff', fontSize: '1.1rem', boxSizing: 'border-box' }} 
                />
              </div>

              <button type="submit" style={{ background: '#cfa670', color: '#000', border: 'none', padding: '14px', borderRadius: '10px', fontWeight: 'bold', fontSize: '1rem', cursor: 'pointer', marginTop: '10px' }}>
                Preis für alle {selectedItemIds.length} Gerichte Speichern
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 1: CREATE NEW OFFER */}
      {showNewOfferModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: '#121312', border: '1px solid rgba(207,166,112,0.3)', borderRadius: '20px', padding: '35px', width: '100%', maxWidth: '500px', color: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ fontFamily: 'Cinzel, serif', margin: 0, color: '#cfa670' }}>Neues Angebot Erstellen</h3>
              <button onClick={() => setShowNewOfferModal(false)} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer' }}><X size={20} /></button>
            </div>

            <form onSubmit={handleCreateOffer} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>Titel des Angebots</label>
                <input type="text" required value={newOfferTitle} onChange={e => setNewOfferTitle(e.target.value)} placeholder="z.B. 2x Pizza Deal + Cola Gratis" style={{ width: '100%', padding: '12px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>Beschreibung</label>
                <textarea required value={newOfferDesc} onChange={e => setNewOfferDesc(e.target.value)} placeholder="Inhalt und Details des Angebots..." style={{ width: '100%', padding: '12px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', minHeight: '80px', boxSizing: 'border-box' }} />
              </div>

              <div style={{ display: 'flex', gap: '15px' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>Aktionspreis (€)</label>
                  <input type="text" required value={newOfferPrice} onChange={e => setNewOfferPrice(e.target.value)} placeholder="24,90 €" style={{ width: '100%', padding: '12px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>Badge Tag</label>
                  <input type="text" value={newOfferBadge} onChange={e => setNewOfferBadge(e.target.value)} placeholder="HOT DEAL" style={{ width: '100%', padding: '12px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>Bild URL</label>
                <input type="text" value={newOfferImage} onChange={e => setNewOfferImage(e.target.value)} style={{ width: '100%', padding: '12px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
              </div>

              <button type="submit" style={{ background: '#cfa670', color: '#000', border: 'none', padding: '14px', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer', marginTop: '10px' }}>
                Angebot Live Schalten
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD NEW MENU ITEM */}
      {showNewMenuModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: '#121312', border: '1px solid rgba(207,166,112,0.4)', borderRadius: '20px', padding: '30px', width: '100%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, color: '#cfa670', fontFamily: 'Cinzel, serif' }}>Neues Gericht hinzufügen</h3>
              <button onClick={() => setShowNewMenuModal(false)} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer' }}><X /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newMenuName || !newMenuPrice) return;
                addMenuItem(newMenuCategory, {
                  id: newMenuId.trim() || undefined,
                  name: newMenuName.trim(),
                  desc: newMenuDesc.trim(),
                  price: newMenuPrice.trim(),
                  image: newMenuImage.trim()
                });
                setShowNewMenuModal(false);
                setNewMenuId('');
                setNewMenuName('');
                setNewMenuDesc('');
                setNewMenuPrice('');
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            >
              <div>
                <label style={{ display: 'block', color: '#cfa670', fontSize: '0.8rem', marginBottom: '6px' }}>Kategorie</label>
                <select value={newMenuCategory} onChange={e => setNewMenuCategory(e.target.value)} style={{ width: '100%', padding: '10px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }}>
                  {menu.map(c => <option key={c.category} value={c.category}>{c.category}</option>)}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', color: '#cfa670', fontSize: '0.8rem', marginBottom: '6px' }}>Artikelnummer (für Kasse / WinOrder)</label>
                <input type="text" value={newMenuId} onChange={e => setNewMenuId(e.target.value)} placeholder="z. B. 201, 144A" style={{ width: '100%', padding: '10px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ display: 'block', color: '#cfa670', fontSize: '0.8rem', marginBottom: '6px' }}>Gericht Name *</label>
                <input type="text" required value={newMenuName} onChange={e => setNewMenuName(e.target.value)} placeholder="z. B. Pizza Spezial" style={{ width: '100%', padding: '10px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ display: 'block', color: '#cfa670', fontSize: '0.8rem', marginBottom: '6px' }}>Beschreibung</label>
                <textarea rows={2} value={newMenuDesc} onChange={e => setNewMenuDesc(e.target.value)} placeholder="Zutaten / Beschreibung..." style={{ width: '100%', padding: '10px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ display: 'block', color: '#cfa670', fontSize: '0.8rem', marginBottom: '6px' }}>Preis (z. B. 12,90 €) *</label>
                <input type="text" required value={newMenuPrice} onChange={e => setNewMenuPrice(e.target.value)} placeholder="12,90 €" style={{ width: '100%', padding: '10px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ display: 'block', color: '#cfa670', fontSize: '0.8rem', marginBottom: '6px' }}>Bild hochladen (wird automatisch perfekt zugeschnitten)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = (ev) => {
                      const img = new Image();
                      img.onload = () => {
                        const targetW = 600;
                        const targetH = 450;
                        const canvas = document.createElement('canvas');
                        canvas.width = targetW;
                        canvas.height = targetH;
                        const ctx = canvas.getContext('2d');
                        const scale = Math.max(targetW / img.width, targetH / img.height);
                        const drawW = img.width * scale;
                        const drawH = img.height * scale;
                        const dx = (targetW - drawW) / 2;
                        const dy = (targetH - drawH) / 2;
                        ctx.drawImage(img, dx, dy, drawW, drawH);
                        setNewMenuImage(canvas.toDataURL('image/jpeg', 0.85));
                      };
                      img.src = ev.target.result;
                    };
                    reader.readAsDataURL(file);
                  }}
                  style={{ width: '100%', padding: '8px', background: '#1a1b1a', border: '1px solid rgba(207,166,112,0.35)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box', marginBottom: '8px', cursor: 'pointer' }}
                />
                {newMenuImage && (
                  <img src={newMenuImage} alt="Vorschau" style={{ width: '100%', height: '140px', objectFit: 'cover', borderRadius: '10px', border: '1px solid rgba(207,166,112,0.3)', marginBottom: '8px' }} />
                )}
                <input type="text" value={newMenuImage} onChange={e => setNewMenuImage(e.target.value)} placeholder="Oder Bild-Pfad / URL" style={{ width: '100%', padding: '10px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box', fontSize: '0.8rem' }} />
              </div>
              <button type="submit" style={{ background: '#cfa670', color: '#000', border: 'none', padding: '14px', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer', marginTop: '6px' }}>
                Gericht hinzufügen & Live speichern
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: EDIT MENU ITEM */}
      {editingItem && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: '#121312', border: '1px solid rgba(207,166,112,0.3)', borderRadius: '20px', padding: '35px', width: '100%', maxWidth: '500px', color: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ fontFamily: 'Cinzel, serif', margin: 0, color: '#cfa670' }}>Gericht Bearbeiten ({editingItem.id})</h3>
              <button onClick={() => setEditingItem(null)} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer' }}><X size={20} /></button>
            </div>

            <form onSubmit={handleSaveMenuItem} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>Artikelnummer</label>
                <input type="text" value={editArticleNo} onChange={e => setEditArticleNo(e.target.value)} placeholder="z. B. 119A" style={{ width: '100%', padding: '12px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>Gerichtsname</label>
                <input type="text" required value={editName} onChange={e => setEditName(e.target.value)} style={{ width: '100%', padding: '12px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>Preis</label>
                <input type="text" required value={editPrice} onChange={e => setEditPrice(e.target.value)} style={{ width: '100%', padding: '12px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>Beschreibung</label>
                <textarea value={editDesc} onChange={e => setEditDesc(e.target.value)} style={{ width: '100%', padding: '12px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', minHeight: '70px', boxSizing: 'border-box' }} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#aaa', marginBottom: '6px' }}>Bild Pfad / URL oder Datei Hochladen</label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <input type="text" value={editImage} onChange={e => setEditImage(e.target.value)} placeholder="Pfad oder Bild-URL..." style={{ flex: 1, padding: '12px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} />
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', background: 'rgba(207,166,112,0.15)', color: '#cfa670', border: '1px solid rgba(207,166,112,0.3)', padding: '0 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                    📁 Datei Wählen
                    <input 
                      type="file" 
                      accept="image/*" 
                      style={{ display: 'none' }} 
                      onChange={(e) => {
                        const file = e.target.files[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onloadend = () => setEditImage(reader.result);
                          reader.readAsDataURL(file);
                        }
                      }} 
                    />
                  </label>
                </div>
                {editImage && editImage.startsWith('data:image') && (
                  <span style={{ fontSize: '0.75rem', color: '#22c55e', marginTop: '4px', display: 'block' }}>✓ Bilddatei erfolgreich ausgewählt!</span>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#cfa670', marginBottom: '6px' }}>📦 Lagerbestand / Verfügbare Stückzahl (z.B. für Eis, Getränke)</label>
                <input 
                  type="number" 
                  min="0"
                  value={editStock} 
                  onChange={e => setEditStock(e.target.value)} 
                  placeholder="z.B. 10 (Leer lassen für unbegrenzt)" 
                  style={{ width: '100%', padding: '12px', background: '#1a1b1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', boxSizing: 'border-box' }} 
                />
                <span style={{ fontSize: '0.75rem', color: '#888', marginTop: '4px', display: 'block' }}>
                  Wenn alle verkauft sind (0 Stück), wird der Artikel automatisch von der Webseite gesperrt.
                </span>
              </div>

              <div style={{ display: 'flex', gap: '20px', marginTop: '10px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fff', cursor: 'pointer' }}>
                  <input type="checkbox" checked={editIsSoldOut} onChange={e => setEditIsSoldOut(e.target.checked)} style={{ width: '18px', height: '18px', accentColor: '#ef4444' }} />
                  Ausverkauft
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fff', cursor: 'pointer' }}>
                  <input type="checkbox" checked={editIsTopSeller} onChange={e => setEditIsTopSeller(e.target.checked)} style={{ width: '18px', height: '18px', accentColor: '#22c55e' }} />
                  Topseller (Empfehlung)
                </label>
              </div>

              <button type="submit" style={{ background: '#cfa670', color: '#000', border: 'none', padding: '14px', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer', marginTop: '10px' }}>
                Speichern & Live Übernehmen
              </button>
            </form>
          </div>
        </div>
      )}

      {/* PRINT-ONLY 80MM THERMAL RECEIPT */}
      {selectedOrderDetails && (
        <div id="printable-receipt" style={{ display: 'none', boxSizing: 'border-box', width: '100%', padding: '2mm 5mm 4mm 2mm' }}>
          <div style={{ textAlign: 'center', borderBottom: '2px solid #000', paddingBottom: '8px', marginBottom: '10px' }}>
            <h2 style={{ margin: 0, fontSize: '21px', fontWeight: '900', letterSpacing: '0.5px' }}>PIZZA KING SCHLESWIG</h2>
            <p style={{ margin: '3px 0', fontSize: '12px' }}>Domziegelhof 12-14, 24837 Schleswig</p>
            <p style={{ margin: '2px 0', fontSize: '12px' }}>Tel: 04621 - 999 461</p>
          </div>

          <div style={{ fontSize: '13px', marginBottom: '10px', borderBottom: '1px dashed #000', paddingBottom: '8px', lineHeight: '1.45' }}>
            <div><strong>Bestellung:</strong> #{selectedOrderDetails.id}</div>
            <div><strong>Datum:</strong> {selectedOrderDetails.date} • {selectedOrderDetails.time} Uhr</div>
            <div><strong>Lieferzeit:</strong> {selectedOrderDetails.deliveryTime || 'Schnellstmöglich'}</div>
          </div>

          <div style={{ fontSize: '14px', marginBottom: '10px', borderBottom: '1px dashed #000', paddingBottom: '8px', lineHeight: '1.45' }}>
            <div style={{ fontSize: '15px' }}><strong>Kunde: {selectedOrderDetails.customer}</strong></div>
            <div><strong>Tel:</strong> {selectedOrderDetails.phone || '-'}</div>
            <div><strong>Adresse:</strong> {selectedOrderDetails.address}</div>
          </div>

          <div style={{ borderBottom: '2px solid #000', paddingBottom: '8px', marginBottom: '10px' }}>
            {(selectedOrderDetails.items || []).map((it, idx) => {
              const isStr = typeof it === 'string';
              const name = isStr ? it : it.name;
              const qty = isStr ? 1 : (it.quantity || 1);
              const singlePrice = isStr ? null : it.price;
              const totalPrice = singlePrice ? (singlePrice * qty).toFixed(2).replace('.', ',') + ' €' : '';
              const numMatch = (name || '').match(/^0*(\d+\s*[a-zA-Z]?)\./);
              const idMatch = !isStr && it.id ? String(it.id).match(/^0*(\d+[a-zA-Z]?)/) : null;
              const artNo = (!isStr && it.articleNo) || (numMatch ? numMatch[1].replace(/\s+/g, '') : (idMatch ? idMatch[1] : ''));
              return (
                <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', fontSize: '14px', fontWeight: 'bold', marginBottom: '7px', gap: '10px' }}>
                  <span style={{ flex: 1, wordBreak: 'break-word' }}>
                    {qty}x {artNo ? `[${artNo}] ` : ''}{String(name).replace(/\s*\|\s*Anmerkung:\s*/gi, ' - ')}
                  </span>
                  {totalPrice && <span style={{ whiteSpace: 'nowrap', flexShrink: 0, textAlign: 'right' }}>{totalPrice}</span>}
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '18px', fontWeight: '900', marginBottom: '10px' }}>
            <span>GESAMTBETRAG:</span>
            <span style={{ whiteSpace: 'nowrap' }}>{(selectedOrderDetails.total || 0).toFixed(2).replace('.', ',')} €</span>
          </div>

          {selectedOrderDetails.discount && (
            <div style={{ fontSize: '13px', fontWeight: 'bold', textAlign: 'right', marginBottom: '8px' }}>
              Inkl. Rabattcode: {selectedOrderDetails.discount}
            </div>
          )}

          <div style={{ border: '2px solid #000', padding: '8px', textAlign: 'center', fontSize: '14px', fontWeight: '900', borderRadius: '4px' }}>
            {(selectedOrderDetails.payment || '').toLowerCase().includes('paypal')
              ? '✓ BEZAHLT (PayPal - Geld eingegangen)'
              : `ZAHLUNGSART: ${selectedOrderDetails.payment}`}
          </div>
        </div>
      )}

      {/* MODAL 3: LUXURIOUS ORDER DETAILS (STORE CLOSED / ROYAL GOLD STYLE) */}
      {selectedOrderDetails && (
        <div 
          className="no-print"
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}
          onClick={() => setSelectedOrderDetails(null)}
        >
          <div 
            style={{ 
              background: '#0d0e0d', 
              border: '1px solid rgba(207, 166, 112, 0.4)', 
              borderRadius: '24px', 
              width: '95%', 
              maxWidth: '520px', 
              overflow: 'hidden', 
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.9), 0 0 40px rgba(207, 166, 112, 0.15)', 
              position: 'relative',
              animation: 'fadeInScale 0.25s ease-out'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header / Brand Banner */}
            <div style={{ background: 'linear-gradient(135deg, #181a18 0%, #0d0e0d 100%)', borderBottom: '1px solid rgba(207, 166, 112, 0.25)', padding: '24px 26px', position: 'relative' }}>
              <button 
                onClick={() => setSelectedOrderDetails(null)}
                style={{ position: 'absolute', top: '18px', right: '18px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.2s' }}
              >
                <X size={20} />
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                <span style={{ background: 'rgba(207,166,112,0.15)', color: '#cfa670', border: '1px solid rgba(207,166,112,0.3)', padding: '4px 10px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 'bold', letterSpacing: '1px' }}>
                  BESTELLUNG #{selectedOrderDetails.id}
                </span>
                <span style={{ fontSize: '0.8rem', color: '#888' }}>
                  {selectedOrderDetails.time} Uhr ({selectedOrderDetails.date})
                </span>
              </div>
              
              <h2 style={{ fontFamily: 'Cinzel, serif', color: '#cfa670', margin: '0 0 6px 0', fontSize: '1.6rem', letterSpacing: '1px' }}>
                PIZZA KING DETAILS
              </h2>
              <div style={{ width: '45px', height: '2px', background: '#cfa670', borderRadius: '2px', marginBottom: '10px' }}></div>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#aaa' }}>
                Domziegelhof 12-14, 24837 Schleswig
              </p>
            </div>

            {/* Content Body */}
            <div style={{ padding: '24px 26px', maxHeight: '65vh', overflowY: 'auto' }}>
              
              {/* Customer & Delivery Card */}
              <div style={{ background: '#141514', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '14px', padding: '16px', marginBottom: '20px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', fontSize: '0.9rem' }}>
                  <div>
                    <span style={{ color: '#888', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', display: 'block' }}>Kunde</span>
                    <strong style={{ color: '#fff', fontSize: '1.05rem' }}>{selectedOrderDetails.customer}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#888', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', display: 'block' }}>Telefon</span>
                    <strong style={{ color: '#cfa670' }}>{selectedOrderDetails.phone || 'Keine Angabe'}</strong>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <span style={{ color: '#888', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', display: 'block' }}>Adresse / Abholung</span>
                    <strong style={{ color: '#ddd' }}>{selectedOrderDetails.address}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#888', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', display: 'block' }}>Zahlungsart</span>
                    <span style={{ color: '#22c55e', fontWeight: 'bold' }}>{selectedOrderDetails.payment}</span>
                  </div>
                  <div>
                    <span style={{ color: '#888', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', display: 'block' }}>Lieferzeit</span>
                    <span style={{ color: '#fbbf24', fontWeight: 'bold' }}>{selectedOrderDetails.deliveryTime || 'Schnellstmöglich'}</span>
                  </div>
                </div>
              </div>

              {/* Items List */}
              <div style={{ marginBottom: '20px' }}>
                <h3 style={{ fontFamily: 'Cinzel, serif', color: '#cfa670', fontSize: '1.1rem', margin: '0 0 12px 0', letterSpacing: '1px' }}>
                  Bestellte Positionen
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {(selectedOrderDetails.items || []).map((it, idx) => {
                    const isStr = typeof it === 'string';
                    const name = isStr ? it : it.name;
                    const qty = isStr ? 1 : (it.quantity || 1);
                    const singlePrice = isStr ? null : it.price;
                    const totalPrice = singlePrice ? (singlePrice * qty).toFixed(2).replace('.', ',') + ' €' : '';
                    const artNo = getArtNo(it);

                    return (
                      <div 
                        key={idx} 
                        style={{ background: '#141514', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <span style={{ background: 'rgba(207,166,112,0.2)', color: '#cfa670', width: '28px', height: '28px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '0.85rem' }}>
                            {qty}x
                          </span>
                          <span style={{ color: '#ffffff', fontWeight: '600', fontSize: '0.95rem' }}>
                            {artNo ? `[${artNo}] ` : ''}{name}
                          </span>
                        </div>
                        {totalPrice && (
                          <span style={{ color: '#cfa670', fontWeight: 'bold', fontSize: '1rem' }}>
                            {totalPrice}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Total Revenue Summary */}
              {(() => {
                const itemsSum = (selectedOrderDetails.items || []).reduce((sum, it) => {
                  if (typeof it === 'object' && it.price) return sum + Number(it.price) * (it.quantity || 1);
                  return sum;
                }, 0);
                const diff = itemsSum - (selectedOrderDetails.total || 0);
                const hasDiscount = Boolean(selectedOrderDetails.discount) || diff > 0.10;
                return (
                  <div style={{ background: 'rgba(207,166,112,0.1)', border: '1px solid rgba(207,166,112,0.3)', borderRadius: '14px', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {hasDiscount && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem', color: '#22c55e', fontWeight: 'bold' }}>
                        <span>Rabatt eingelöst ({selectedOrderDetails.discount || '10% Code'}):</span>
                        <span>-{diff > 0.10 ? `${diff.toFixed(2).replace('.', ',')} €` : '10%'}</span>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontFamily: 'Cinzel, serif', color: '#cfa670', fontSize: '1.1rem', letterSpacing: '1px' }}>
                        GESAMTBETRAG
                      </span>
                      <span style={{ color: '#ffffff', fontSize: '1.4rem', fontWeight: 'bold' }}>
                        {(selectedOrderDetails.total || 0).toFixed(2).replace('.', ',')} €
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Footer Buttons */}
            <div style={{ background: '#0a0b0a', borderTop: '1px solid rgba(255,255,255,0.06)', padding: '18px 26px', display: 'flex', gap: '12px' }}>
              <button 
                onClick={() => window.print()} 
                style={{ flex: 1, padding: '14px', background: 'linear-gradient(135deg, #cfa670 0%, #b88645 100%)', color: '#000', border: 'none', borderRadius: '12px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.95rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', transition: 'all 0.2s' }}
              >
                <Printer size={18} />
                Bon Drucken
              </button>
              <button
                onClick={async () => {
                  try {
                    const token = localStorage.getItem('pk_admin_token') || 'local-admin-token';
                    const res = await fetch(`${API_URL}/orders/${selectedOrderDetails.id}/resend-winorder`, {
                      method: 'POST',
                      headers: { 'Authorization': `Bearer ${token}` }
                    });
                    if (res.ok) {
                      alert(`Bestellung #${selectedOrderDetails.id} wurde erfolgreich erneut an WinOrder gesendet!`);
                    } else {
                      alert('Fehler beim erneuten Senden an WinOrder.');
                    }
                  } catch {
                    alert('Netzwerkfehler beim Senden an WinOrder.');
                  }
                }}
                style={{ padding: '14px 18px', background: 'rgba(34,197,94,0.18)', color: '#4ade80', border: '1px solid rgba(34,197,94,0.45)', borderRadius: '12px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.9rem' }}
              >
                📤 An WinOrder senden
              </button>
              <button 
                onClick={() => setSelectedOrderDetails(null)} 
                style={{ padding: '14px 24px', background: '#1c1d1c', color: '#aaa', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                Schließen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
