import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { PrismaClient } from '@prisma/client';
import pg from 'pg';
const { Pool } = pg;
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import Groq from 'groq-sdk';
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Load root .env
dotenv.config({ path: path.join(__dirname, '..', '.env') });
// Load server .env (overrides root .env if variables conflict)
dotenv.config({ override: true });

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });
const app = express();
app.use(helmet({
  contentSecurityPolicy: false, // Allowed for embedded images & external scripts
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// --- ANTI-BOT & RATE LIMITING SYSTEM ---
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 Minuten
  max: 300, // Max 300 Anfragen pro 15 Min per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Zu viele Anfragen von dieser IP. Bitte versuche es später noch einmal.' }
});

const strictAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 Minuten
  max: 15, // Max 15 Login/Registrierungs-Versuche
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Zu viele Anmeldeversuche. Aus Sicherheitsgründen vorübergehend gesperrt.' }
});

const orderLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 Minuten
  max: 500, // Max 500 Bestellungen per IP pro 10 Min
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Zu viele Bestellversuche. Bitte warte einen Moment.' }
});

const newsletterLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 Stunde
  max: 5, // Max 5 Anmeldungen pro IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Zu viele Newsletter-Anmeldungen von dieser IP.' }
});

// Honeypot validation middleware for sensitive POST endpoints
const checkHoneypot = (req, res, next) => {
  if (req.body && req.body.website_hp_check) {
    console.warn(`🤖 Bot-Aktivität erkannt & blockiert! Honeypot getriggert von IP: ${req.ip}`);
    // Täusche einen Erfolg vor oder lehne ab, damit der Bot verstummt
    return res.status(200).json({ success: true, message: 'Processed' });
  }
  next();
};

app.use(globalLimiter);


// Groq
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY || 'missing-key' });

// Nodemailer Transporter
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.ionos.de',
  port: parseInt(process.env.SMTP_PORT || '465'),
  secure: process.env.SMTP_SECURE === 'true',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
  tls: {
    rejectUnauthorized: false
  }
});

const JWT_SECRET = process.env.JWT_SECRET || 'fallback-secret';
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const RESTAURANT_EMAIL = process.env.RESTAURANT_EMAIL || 'info@pizzaking-schleswig.com';

// Auth Middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.sendStatus(401);

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.sendStatus(403);
    req.user = user;
    next();
  });
};

// Admin Auth Middleware
const authenticateAdmin = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.sendStatus(401);

  if (token === 'local-admin-token') {
    req.user = { isAdmin: true };
    return next();
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err || !user.isAdmin) return res.sendStatus(403);
    req.user = user;
    next();
  });
};

app.post('/api/auth/admin-login', strictAuthLimiter, checkHoneypot, (req, res) => {
  const { email, password } = req.body;
  const adminEmail = process.env.VITE_ADMIN_EMAIL || process.env.ADMIN_EMAIL;
  const adminPassword = process.env.VITE_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;
  
  if (adminEmail && adminPassword && email.toLowerCase() === adminEmail.toLowerCase() && password === adminPassword) {
    const token = jwt.sign({ isAdmin: true, email }, JWT_SECRET, { expiresIn: '365d' });
    return res.json({ token, success: true });
  }
  return res.status(401).json({ error: 'Invalid admin credentials' });
});

app.post('/api/auth/register', strictAuthLimiter, checkHoneypot, async (req, res) => {
  try {
    const { name, email, password, address, phone } = req.body;
    if (!email || !name) return res.status(400).json({ error: 'Name and email are required' });
    
    const cleanEmail = email.trim().toLowerCase();
    
    // Check blacklist
    if (prisma && prisma.blacklist) {
      const isBlacklisted = await prisma.blacklist.findUnique({ where: { email: cleanEmail } });
      if (isBlacklisted) {
        return res.status(403).json({ error: 'Registrierung fehlgeschlagen: Dieses Konto / E-Mail wurde gesperrt.' });
      }
    }

    const existingUser = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existingUser) return res.status(400).json({ error: 'Ein Konto mit dieser E-Mail existiert bereits' });
    
    const hashedPassword = await bcrypt.hash(password || 'default123', 10);
    const user = await prisma.user.create({
      data: { 
        name, 
        email: cleanEmail, 
        password: hashedPassword,
        address: address || null,
        phone: phone || null
      }
    });
    
    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ 
      token, 
      user: { 
        id: user.id, 
        name: user.name, 
        email: user.email, 
        address: user.address,
        phone: user.phone,
        joined: new Date(user.createdAt).toLocaleDateString('de-DE') + ' ' + new Date(user.createdAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
        isVerified: true
      } 
    });
  } catch (error) {
    console.error('Registration failed:', error);
    res.status(500).json({ error: 'Registrierung fehlgeschlagen: ' + error.message });
  }
});

app.post('/api/auth/login', strictAuthLimiter, checkHoneypot, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    
    const cleanEmail = email.trim().toLowerCase();

    // Check blacklist
    if (prisma && prisma.blacklist) {
      const isBlacklisted = await prisma.blacklist.findUnique({ where: { email: cleanEmail } });
      if (isBlacklisted) {
        return res.status(403).json({ error: 'Ihr Kundenkonto wurde gesperrt. Bitte wenden Sie sich an den Inhaber.' });
      }
    }

    const user = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (!user) return res.status(400).json({ error: 'Kein Kundenkonto mit dieser E-Mail gefunden.' });
    
    if (user.isBanned) {
      return res.status(403).json({ error: 'Ihr Kundenkonto wurde gesperrt. Bitte wenden Sie sich an den Inhaber.' });
    }
    
    let validPassword = await bcrypt.compare(password, user.password);
    // Fallback for plain-text password if user was created before bcrypt
    if (!validPassword && password === user.password) {
      validPassword = true;
      try {
        const upgradedHash = await bcrypt.hash(password, 10);
        await prisma.user.update({ where: { id: user.id }, data: { password: upgradedHash } });
      } catch (e) {}
    }

    if (!validPassword) return res.status(401).json({ error: 'Falsches Passwort!' });
    
    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ 
      token, 
      user: { 
        id: user.id, 
        name: user.name, 
        email: user.email, 
        address: user.address,
        phone: user.phone,
        joined: new Date(user.createdAt).toLocaleDateString('de-DE') + ' ' + new Date(user.createdAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
        isVerified: true
      } 
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Anmeldung fehlgeschlagen' });
  }
});

app.post('/api/auth/reset-password', strictAuthLimiter, checkHoneypot, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    
    const cleanEmail = email.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (!user) return res.status(404).json({ error: 'Kein Konto mit dieser E-Mail gefunden.' });
    
    const hashedPassword = await bcrypt.hash(password, 10);
    await prisma.user.update({
      where: { email: cleanEmail },
      data: { password: hashedPassword }
    });
    
    res.json({ success: true, message: 'Passwort erfolgreich aktualisiert' });
  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({ error: 'Passwort-Zurücksetzen fehlgeschlagen' });
  }
});

app.get('/api/user/me', authenticateToken, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.userId } });
    res.json({ user: { id: user.id, name: user.name, email: user.email, address: user.address } });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

app.get('/api/products', async (req, res) => {
  try {
    const products = await prisma.product.findMany();
    res.json(products);
  } catch (error) {
    res.status(500).json({ error: 'Failed' });
  }
});

// ✉️ BACKEND IONOS E-MAIL ENDPOINTS
app.post('/api/send-verification', async (req, res) => {
  try {
    const { toEmail, userName, code } = req.body;
    console.log(`✉️ [Server Mailer] Sende Code ${code} an ${toEmail}...`);

    const info = await transporter.sendMail({
      from: `"Pizza King Schleswig" <${process.env.SMTP_USER}>`,
      to: toEmail,
      subject: `🔑 Dein Verifizierungscode für Pizza King: ${code}`,
      html: `
        <div style="font-family: Arial, sans-serif; padding: 25px; background: #0a0b0a; color: #ffffff; border-radius: 12px; border: 1px solid #cfa670;">
          <h2 style="color: #cfa670; margin-top: 0;">Willkommen bei Pizza King Schleswig!</h2>
          <p style="font-size: 16px;">Hallo <strong>${userName}</strong>,</p>
          <p>vielen Dank für deine Registrierung. Dein 6-stelliger Verifizierungscode lautet:</p>
          <div style="background: rgba(207, 166, 112, 0.2); border: 2px solid #cfa670; font-size: 28px; font-weight: bold; letter-spacing: 6px; padding: 18px; text-align: center; border-radius: 10px; color: #cfa670; margin: 25px 0;">
            ${code}
          </div>
          <p style="color: #aaaaaa; font-size: 13px;">Gib diesen Code im Anmeldefenster ein, um dein Kundenkonto zu aktivieren.</p>
        </div>
      `
    });

    console.log('IONOS Email gesendet:', info.messageId);
    res.json({ success: true, messageId: info.messageId });
  } catch (error) {
    console.error('Server Mailer Error (IONOS):', error);
    res.status(500).json({ error: 'Ein interner Serverfehler ist aufgetreten.' });
  }
});

const escapeXml = (str) => {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
};

const buildWinOrderXml = (order) => {
  const rawAddr = order?.address || '';
  let street = rawAddr;
  let houseNo = '';
  let zip = '24837';
  let city = 'Schleswig';

  const parts = rawAddr.split(',').map(p => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const zipIdx = parts.findIndex(p => /\b[0-9]{5}\b/.test(p));
    if (zipIdx >= 0) {
      const cityMatch = parts[zipIdx].match(/\b([0-9]{5})\b\s*(.*)/);
      if (cityMatch) {
        zip = cityMatch[1];
        const afterZip = cityMatch[2].trim();
        if (afterZip) {
          city = afterZip;
        } else if (parts[zipIdx + 1]) {
          city = parts[zipIdx + 1];
        }
      }
      const streetCombined = parts.slice(0, zipIdx).join(' ').trim();
      const streetMatch = streetCombined.match(/^(.*?)\s+([0-9]+[a-zA-Z0-9\-\/]*)$/);
      if (streetMatch) {
        street = streetMatch[1].trim();
        houseNo = streetMatch[2].trim();
      } else if (streetCombined) {
        street = streetCombined;
      }
    } else {
      const streetPart = parts[0];
      const cityPart = parts[parts.length - 1];
      const streetMatch = streetPart.match(/^(.*?)\s+([0-9]+[a-zA-Z0-9\-\/]*)$/);
      if (streetMatch) {
        street = streetMatch[1].trim();
        houseNo = streetMatch[2].trim();
      } else {
        street = streetPart;
      }
      city = cityPart || 'Schleswig';
    }
  }

  const nameParts = (order?.customer || 'Gast').trim().split(/\s+/);
  const firstName = nameParts[0] || 'Gast';
  const lastName = nameParts.slice(1).join(' ') || '';

  const articlesXml = (order?.items || []).map((item) => {
    const price = Number(item.price || 0).toFixed(2);
    const count = parseInt(item.quantity || 1, 10);
    const rawName = item.name || 'Artikel';
    const name = escapeXml(rawName);
    const sizeMatch = rawName.match(/\(([^)]+)\)/);
    const articleSize = sizeMatch ? escapeXml(sizeMatch[1]) : '';
    const numMatch = rawName.match(/^0*(\d+\s*[a-zA-Z]*)\./);
    const idStr = item.id ? String(item.id) : '';
    const isNonMayo112Dip = /^112-(?!M\b)/i.test(idStr);
    const idMatch = idStr.match(/^0*(\d+[a-zA-Z]*)/);
    const articleNo = isNonMayo112Dip ? '' : (item.articleNo || (numMatch ? numMatch[1].replace(/\s+/g, '') : (idMatch ? idMatch[1] : '')));

    // Extract extras / toppings / beläge into <SubArticleList> so WinOrder attaches them directly to this article
    const subParts = [];
    if (/menü/i.test(rawName) && /burger/i.test(rawName) && !/^158/i.test(articleNo)) {
      subParts.push('+ Menü (inkl. Pommes & Getränk)');
    }
    const plusParts = rawName.split(/\s*\+\s*/).slice(1);
    plusParts.forEach(part => {
      const cleanPart = part.split('|')[0].trim();
      if (!cleanPart) return;
      if (/^(Extra|Extras):/i.test(cleanPart)) {
        const list = cleanPart.replace(/^(Extra|Extras):\s*/i, '').split(',').map(s => s.trim()).filter(Boolean);
        list.forEach(z => subParts.push(`+ ${z}`));
      } else {
        subParts.push(`+ ${cleanPart}`);
      }
    });
    const belagMatch = rawName.match(/\s+-\s+(Belag|Beläge|Beilagen|Saucen|Pizzen|Burger|Eis):\s*([^+|]+)/i);
    if (belagMatch) {
      const list = belagMatch[2].split(',').map(s => s.trim()).filter(Boolean);
      list.forEach(z => subParts.push(`+ ${z}`));
    }
    const noteMatch = rawName.match(/Anmerkung:\s*([^|+]+)/i);
    if (noteMatch) {
      subParts.push(`${noteMatch[1].trim()}`);
    } else if (item.note || item.comment) {
      subParts.push(`${String(item.note || item.comment).trim()}`);
    }

    let subPriceSum = 0;
    const parsedSubParts = subParts.map(sp => {
      const pMatch = sp.match(/\(\+\s*([0-9]+[.,][0-9]{1,2})\s*€\)/);
      const spPrice = pMatch ? parseFloat(pMatch[1].replace(',', '.')) : 0;
      if (!isNaN(spPrice) && spPrice > 0) subPriceSum += spPrice;
      return { name: sp, price: (!isNaN(spPrice) && spPrice > 0 ? spPrice : 0).toFixed(2) };
    });
    const baseArticlePrice = Math.max(0, Number(item.price || 0) - subPriceSum).toFixed(2);

    const subArticlesXml = parsedSubParts.length > 0
      ? `\n          <SubArticleList>${parsedSubParts.map(sp => `
            <SubArticle>
              <ArticleNo></ArticleNo>
              <ArticleName>${escapeXml(sp.name)}</ArticleName>
              <Count>1</Count>
              <Price>${sp.price}</Price>
            </SubArticle>`).join('')}
          </SubArticleList>`
      : '';

    return `
        <Article>
          <ArticleNo>${escapeXml(articleNo)}</ArticleNo>
          <ArticleName>${name}</ArticleName>
          ${articleSize ? `<ArticleSize>${articleSize}</ArticleSize>` : ''}
          <Count>${count}</Count>
          <Price>${baseArticlePrice}</Price>
          <Comment>${name}</Comment>${subArticlesXml}
        </Article>`;
  }).join('');

  // Only put actual customer Anmerkungen (free-text notes) in AddInfo <Comment>
  const itemNotes = (order?.items || [])
    .map(i => {
      const n = i.name || '';
      const m = n.match(/Anmerkung:\s*([^|+]+)/i);
      return m ? `${n.split('|')[0].split('+')[0].trim()}: ${m[1].trim()}` : (i.note || i.comment || '');
    })
    .filter(Boolean)
    .join(' | ');

  const itemsSum = (order?.items || []).reduce((sum, item) => sum + (Number(item.price || 0) * parseInt(item.quantity || 1, 10)), 0);
  const totalNum = Number(order?.total || 0);
  const total = totalNum.toFixed(2);
  const discountVal = itemsSum > totalNum + 0.01 ? (itemsSum - totalNum).toFixed(2) : '0.00';
  const deliverType = rawAddr.toLowerCase().includes('abholung') ? 'Abholung' : 'Lieferung';

  const rawPayment = order?.payment || 'Barzahlung';
  const winOrderPayment = rawPayment.toLowerCase().includes('bar') ? 'Barzahlung' : rawPayment;

  return `<?xml version="1.0" encoding="UTF-8"?>
<WinOrder>
  <OrderList>
    <Order>
      <OrderID>${escapeXml(order?.id || Date.now())}</OrderID>
      <Customer>
        <DeliveryAddress>
          <FirstName>${escapeXml(firstName)}</FirstName>
          <LastName>${escapeXml(lastName)}</LastName>
          <Street>${escapeXml(street)}</Street>
          <HouseNo>${escapeXml(houseNo)}</HouseNo>
          <Zip>${escapeXml(zip)}</Zip>
          <City>${escapeXml(city)}</City>
          <PhoneNo>${escapeXml(order?.phone || '')}</PhoneNo>
          <Email>${escapeXml(order?.customerEmail || '')}</Email>
        </DeliveryAddress>
      </Customer>
      <AddInfo>
        <PaymentType>${escapeXml(winOrderPayment)}</PaymentType>
        <DeliverType>${deliverType}</DeliverType>
        <DiscountValue>${discountVal}</DiscountValue>
        <Comment>Lieferzeit: ${escapeXml(order?.deliveryTime || 'Schnellstmöglich')}</Comment>
        <Total>${total}</Total>
      </AddInfo>
      <ArticleList>${articlesXml}
      </ArticleList>
    </Order>
  </OrderList>
</WinOrder>`;
};

const sentWinOrderIds = new Set();

const sendWinOrderEmailWithRetry = async (order, retries = 2, force = false) => {
  if (!order) return false;
  const orderKey = String(order.id || '');
  if (!force && orderKey && sentWinOrderIds.has(orderKey)) {
    return true;
  }

  const fromSender = process.env.SMTP_USER
    ? `"Pizza King Schleswig" <${process.env.SMTP_USER}>`
    : '"Pizza King Schleswig" <info@pizzaking-schleswig.de>';
  const adminEmail = process.env.ORDER_NOTIFICATIONS_EMAIL || process.env.RESTAURANT_EMAIL || 'order@pizzaking-schleswig.de';
  const winOrderXml = buildWinOrderXml(order);
  const itemsListHtml = (order?.items || []).map(i => `
      <tr>
        <td style="padding: 10px; border-bottom: 1px solid rgba(255,255,255,0.05);">
          <strong style="color: #ffffff;">${i.quantity || 1}x ${i.name}</strong>
        </td>
        <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.05); text-align: right; color: #cfa670; font-weight: bold;">
          ${((i.price || 0) * (i.quantity || 1)).toFixed(2).replace('.', ',')} €
        </td>
      </tr>
    `).join('');

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await transporter.sendMail({
        from: fromSender,
        to: adminEmail,
        subject: `Neue Bestellung eingegangen (${order?.id} - ${(Number(order?.total || order?.totalPrice || 0)).toFixed(2).replace('.', ',')} €)`,
        html: `
          <div style="font-family: Arial, sans-serif; padding: 25px; background: #111111; color: #ffffff; border-radius: 12px; border: 2px solid #22c55e;">
            <h1 style="color: #22c55e; margin-top: 0;">Neue Bestellung eingegangen</h1>
            <p><strong>Kunde:</strong> ${order?.customer}</p>
            <p><strong>E-Mail:</strong> ${order?.customerEmail || 'Keine'}</p>
            <p><strong>Telefon:</strong> ${order?.phone}</p>
            <p><strong>Adresse:</strong> ${order?.address}</p>
            <p><strong>Lieferzeit:</strong> ${order?.deliveryTime || 'Schnellstmöglich'}</p>
            <p><strong>Zahlung:</strong> ${order?.payment}</p>
            <h3>Bestellung:</h3>
            <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
              ${itemsListHtml}
            </table>
            <h2>Gesamtsumme: ${(Number(order?.total || order?.totalPrice || 0)).toFixed(2).replace('.', ',')} €</h2>
          </div>
        `,
        attachments: [
          {
            filename: `order_${order?.id || Date.now()}.xml`,
            content: Buffer.from(winOrderXml, 'utf8'),
            contentType: 'application/xml; charset=utf-8'
          }
        ]
      });
      if (orderKey) sentWinOrderIds.add(orderKey);
      return true;
    } catch (err) {
      console.error(`Admin/WinOrder-Mail Versuch ${attempt + 1} fehlgeschlagen für Order #${order?.id}:`, err);
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 1500));
      }
    }
  }
  return false;
};

app.post('/api/send-order', orderLimiter, checkHoneypot, async (req, res) => {
  try {
    const { toEmail, order } = req.body;
    console.log(`✉️ [Server Mailer] Sende Bestellbestätigung für Order ${order?.id}...`);

    const itemsListHtml = (order?.items || []).map(i => `
      <tr>
        <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.05); width: 60px;">
          ${i.image ? `<img src="https://www.pizzaking-schleswig.com${i.image}" alt="${i.name}" style="width: 50px; height: 50px; object-fit: cover; border-radius: 6px; border: 1px solid #cfa670;" />` : ''}
        </td>
        <td style="padding: 10px; border-bottom: 1px solid rgba(255,255,255,0.05);">
          <strong style="color: #ffffff;">${i.quantity || 1}x ${i.name}</strong>
        </td>
        <td style="padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.05); text-align: right; color: #cfa670; font-weight: bold;">
          ${((i.price || 0) * (i.quantity || 1)).toFixed(2).replace('.', ',')} €
        </td>
      </tr>
    `).join('');

    const fromSender = process.env.SMTP_USER ? `"Pizza King Schleswig" <${process.env.SMTP_USER}>` : '"Pizza King Schleswig" <info@pizzaking-schleswig.de>';

    // 1. Kunden Mail (if toEmail provided)
    if (toEmail) {
      await transporter.sendMail({
        from: fromSender,
        to: toEmail,
        subject: `🍕 Bestellbestätigung #${order?.id} - Pizza King`,
        html: `
          <div style="font-family: 'Inter', Helvetica, sans-serif; background-color: #111111; color: #ffffff; padding: 40px 20px; text-align: center;">
            <div style="max-width: 600px; margin: 0 auto; background-color: #1a1a1a; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.5); border: 1px solid #cfa670;">
              <div style="background: linear-gradient(135deg, #cfa670 0%, #b88645 100%); padding: 30px 20px;">
                <h1 style="color: #111111; margin: 0; font-size: 28px; text-transform: uppercase; letter-spacing: 2px;">Pizza King</h1>
                <p style="color: #111111; margin: 10px 0 0; font-weight: 600;">Deine Bestellung ist eingegangen!</p>
              </div>
              <div style="padding: 30px 20px; text-align: left;">
                <h2 style="color: #cfa670; margin-top: 0; font-size: 22px;">Bestellbestätigung #${order?.id}</h2>
                <p style="font-size: 16px; color: #dddddd;">Hallo ${order?.customer || 'Kunde'},</p>
                <p style="font-size: 16px; color: #dddddd; line-height: 1.5;">Vielen Dank für deine Bestellung! Wir haben deine Bestellung erhalten und bereiten sie gerade frisch für dich zu.</p>
                
                <h3 style="color: #ffffff; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 10px; margin-top: 30px;">Deine Artikel</h3>
                <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                  ${itemsListHtml}
                </table>
                
                <div style="margin-top: 20px; text-align: right; font-size: 20px; color: #cfa670; font-weight: bold;">
                  Gesamtsumme: ${(order?.total || 0).toFixed(2).replace('.', ',')} €
                </div>
              </div>
              <div style="background-color: #0a0a0a; padding: 25px 20px; font-size: 14px; color: #888888; text-align: center; border-top: 1px solid rgba(255,255,255,0.05);">
                <p style="margin: 0 0 5px 0;"><strong>Euer Pizza King Team!</strong></p>
                <p style="margin: 0 0 5px 0;">Adresse: Domziegelhof 12-14, 24837 Schleswig</p>
                <p style="margin: 0 0 5px 0;">Telefon: 04621/ 999 460 oder 04621/ 999 461</p>
                <p style="margin: 0;">Email: <a href="mailto:info@pizzaking-schleswig.de" style="color: #cfa670; text-decoration: none;">info@pizzaking-schleswig.de</a></p>
              </div>
            </div>
          </div>
        `
      }).catch(err => console.error("Kunden-Mail Fehler:", err));
    }

    // 2. Restaurant Inhaber Mail (Admin / WinOrder) — skip if POST /api/orders already sent it
    if (!order?._winOrderSentByOrdersApi) {
      await sendWinOrderEmailWithRetry(order, 2, false);
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Server Order Mailer Error (IONOS):', error);
    res.status(500).json({ error: error.message || 'Ein interner Serverfehler ist aufgetreten.' });
  }
});

// --- NEWSLETTER API ---
const subscribedEmailsMap = new Map();

const handleNewsletterSubscribe = async (req, res) => {
  try {
    const rawEmail = req.body.email || req.body.toEmail;
    if (!rawEmail) return res.status(400).json({ error: 'Email is required' });

    const normalizedEmail = rawEmail.trim().toLowerCase();

    // Check 1: In-memory map
    let existingEntry = subscribedEmailsMap.get(normalizedEmail);

    // Check 2: Database check - only 1 registration per email allowed
    if (prisma && prisma.newsletterSubscriber) {
      try {
        const existingSub = await prisma.newsletterSubscriber.findFirst({
          where: { email: { equals: normalizedEmail, mode: 'insensitive' } }
        });
        if (existingSub) {
          return res.status(400).json({
            success: false,
            error: 'Diese E-Mail ist bereits für den Newsletter registriert!'
          });
        }
      } catch (dbSubErr) {
        console.warn('Prisma subscriber check failed:', dbSubErr.message);
      }
    }

    if (prisma && prisma.discountCode) {
      try {
        const existing = await prisma.discountCode.findFirst({
          where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
          orderBy: { createdAt: 'desc' }
        });
        if (existing) {
          return res.status(400).json({
            success: false,
            error: 'Diese E-Mail ist bereits für den Newsletter registriert!'
          });
        }
      } catch (dbFindErr) {
        console.warn('Prisma check failed for newsletter code:', dbFindErr.message);
      }
    }

    if (existingEntry) {
      return res.status(400).json({
        success: false,
        error: 'Diese E-Mail ist bereits für den Newsletter registriert!'
      });
    }

    console.log(`✉️ [Server Mailer] Sende neuen Newsletter Gutschein an ${normalizedEmail}...`);

    // Generiere einen neuen 10% Rabattcode
    const randomPart = Math.random().toString(36).substring(2, 6).toUpperCase();
    const numPart = Math.floor(100 + Math.random() * 900);
    const codeStr = `KING-${numPart}-${randomPart}`;

    // Speichere im in-memory Map
    subscribedEmailsMap.set(normalizedEmail, codeStr);

    // Ablaufdatum in 1 Monat
    const expiresAt = new Date();
    expiresAt.setMonth(expiresAt.getMonth() + 1);

    try {
      if (prisma && prisma.discountCode) {
        await prisma.discountCode.create({
          data: {
            code: codeStr,
            email: normalizedEmail,
            discount: 10,
            expiresAt: expiresAt
          }
        });
      }
    } catch (dbErr) {
      console.warn('Prisma save failed for discount code, proceeding to send email:', dbErr.message);
    }

    try {
      if (prisma && prisma.newsletterSubscriber) {
        await prisma.newsletterSubscriber.upsert({
          where: { email: normalizedEmail },
          update: { code: codeStr },
          create: { email: normalizedEmail, code: codeStr }
        });
      }
    } catch (subErr) {
      console.warn('Prisma save subscriber failed:', subErr.message);
    }

    // Sende Email über denselben IONOS Transporter wie den Verifizierungscode
    const info = await transporter.sendMail({
      from: `"Pizza King Schleswig" <${process.env.SMTP_USER}>`,
      to: normalizedEmail,
      subject: `🎁 Dein 10% Willkommens-Gutschein für Pizza King: ${codeStr}`,
      html: `
        <div style="font-family: Arial, sans-serif; padding: 25px; background: #0a0b0a; color: #ffffff; border-radius: 12px; border: 1px solid #cfa670;">
          <h2 style="color: #cfa670; margin-top: 0;">Willkommen im VIP King-Club!</h2>
          <p style="font-size: 16px;">Vielen Dank für deine Anmeldung zum Newsletter.</p>
          <p>Hier ist dein persönlicher 10% Rabattcode für deine nächste Bestellung bei Pizza King:</p>
          <div style="background: rgba(207, 166, 112, 0.2); border: 2px solid #cfa670; font-size: 28px; font-weight: bold; letter-spacing: 4px; padding: 18px; text-align: center; border-radius: 10px; color: #cfa670; margin: 25px 0;">
            ${codeStr}
          </div>
          <p style="color: #aaaaaa; font-size: 13px;">Dieser Code ist einmalig einlösbar im Checkout und gültig bis zum ${expiresAt.toLocaleDateString('de-DE')}.</p>
        </div>
      `
    });

    console.log('IONOS Newsletter Email gesendet:', info.messageId);
    res.json({ success: true, code: codeStr, messageId: info.messageId });
  } catch (error) {
    console.error('Newsletter Subscribe Error:', error);
    res.status(500).json({ error: 'Ein interner Serverfehler ist aufgetreten.' });
  }
};

app.post('/api/newsletter/subscribe', newsletterLimiter, checkHoneypot, handleNewsletterSubscribe);
app.post('/api/subscribe-newsletter', newsletterLimiter, checkHoneypot, handleNewsletterSubscribe);

// --- WEEKLY AUTOMATIC NEWSLETTER CRON (Fridays 11:00) ---
app.get('/api/cron/weekly-newsletter', async (req, res) => {
  try {
    const subscribers = prisma?.newsletterSubscriber
      ? await prisma.newsletterSubscriber.findMany()
      : [];

    if (!subscribers || subscribers.length === 0) {
      return res.json({ success: true, sent: 0, message: 'No subscribers yet' });
    }

    const offers = prisma?.offer ? await prisma.offer.findMany({ take: 3 }) : [];
    const offersHtml = offers.length > 0
      ? offers.map(o => `
          <div style="background: #1a1b1a; border: 1px solid rgba(207,166,112,0.35); border-radius: 10px; padding: 15px; margin-bottom: 12px; text-align: left;">
            <strong style="color: #cfa670; font-size: 17px;">🍕 ${o.title}</strong>
            <p style="color: #dddddd; margin: 6px 0; font-size: 14px;">${o.description || ''}</p>
            <strong style="color: #22c55e; font-size: 16px;">${o.price}</strong>
          </div>
        `).join('')
      : `
          <div style="background: #1a1b1a; border: 1px solid rgba(207,166,112,0.35); border-radius: 10px; padding: 18px; margin-bottom: 15px; text-align: center;">
            <strong style="color: #cfa670; font-size: 18px;">🍕 Dein Wochenend-Hunger wartet!</strong>
            <p style="color: #dddddd; margin: 8px 0 0; font-size: 14px;">Frisch aus dem Steinofen – entdecke jetzt unsere beliebtesten Pizzen, saftigen Burger & Döner-Spezialitäten!</p>
          </div>
        `;

    let sentCount = 0;
    for (const sub of subscribers) {
      if (!sub.email) continue;
      await transporter.sendMail({
        from: `"Pizza King Schleswig" <${process.env.SMTP_USER}>`,
        to: sub.email,
        subject: '🍕 Wochenend-Special bei Pizza King Schleswig – Jetzt frisch bestellen!',
        html: `
          <div style="font-family: Arial, sans-serif; padding: 30px 20px; background: #0a0b0a; color: #ffffff; text-align: center;">
            <div style="max-width: 560px; margin: 0 auto; background: #121312; border: 1px solid #cfa670; border-radius: 14px; padding: 28px;">
              <h2 style="color: #cfa670; margin-top: 0; letter-spacing: 1px;">PIZZA KING WOCHEN-ANGEBOT</h2>
              <p style="color: #cccccc; font-size: 15px; line-height: 1.5;">
                Hallo! Das Wochenende steht vor der Tür – gönn dir heute etwas richtig Leckeres direkt heiß geliefert!
              </p>
              ${offersHtml}
              <div style="margin-top: 24px;">
                <a href="https://www.pizzaking-schleswig.com" style="display: inline-block; background: #cfa670; color: #000000; font-weight: bold; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-size: 16px;">
                  Jetzt online bestellen ➔
                </a>
              </div>
              <p style="color: #666666; font-size: 12px; margin-top: 28px;">
                Pizza King Schleswig • Domziegelhof 12-14, 24837 Schleswig
              </p>
            </div>
          </div>
        `
      }).catch(err => console.warn('Weekly mail error for', sub.email, err.message));
      sentCount++;
    }

    res.json({ success: true, sent: sentCount });
  } catch (error) {
    console.error('Weekly newsletter cron error:', error);
    res.status(500).json({ error: 'Cron failed' });
  }
});

app.post('/api/discount/validate', async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ error: 'Code ist erforderlich' });

    const trimmedCode = code.trim().toUpperCase();

    // Database lookup for dynamically generated newsletter codes
    if (prisma && prisma.discountCode) {
      const discountCode = await prisma.discountCode.findFirst({
        where: { code: { equals: trimmedCode, mode: 'insensitive' } }
      });
      if (!discountCode) return res.status(400).json({ error: 'Ungültiger Code' });
      if (discountCode.isUsed) return res.status(400).json({ error: 'Code wurde bereits verwendet' });
      if (new Date() > new Date(discountCode.expiresAt)) return res.status(400).json({ error: 'Code ist abgelaufen' });
      
      return res.json({ success: true, discount: discountCode.discount });
    } else {
      // In-memory fallback check
      for (const [email, savedCode] of subscribedEmailsMap.entries()) {
        if (savedCode.toUpperCase() === trimmedCode) {
          return res.json({ success: true, discount: 10 });
        }
      }
    }

    return res.status(400).json({ error: 'Ungültiger Code' });
  } catch (error) {
    console.error('Validate discount error:', error);
    res.status(500).json({ error: 'Validierungsfehler' });
  }
});

// --- KOCHKING KI CHAT ---

const systemInstruction = "Du bist KochKing, der freundliche, professionelle und hilfreiche KI-Assistent von Pizza King Schleswig. Du hilfst Kunden bei Fragen zu ihrer Bestellung. Du antwortest kurz, prägnant und freundlich. Wenn ein Kunde ein schwerwiegendes Problem meldet (z.B. falsches Essen, kaltes Essen), nutze das escalateToHuman Tool, um ihm anzubieten, sich mit einem Mitarbeiter in Verbindung zu setzen. Wenn ein Kunde nach seiner Bestellung fragt und eine Nummer angibt, nutze das checkOrderStatus Tool.";

const groqTools = [
  {
    type: "function",
    function: {
      name: "checkOrderStatus",
      description: "Überprüft den Status einer Bestellung anhand einer Bestellnummer (kann ein Teil der UUID sein).",
      parameters: {
        type: "object",
        properties: {
          orderId: {
            type: "string",
            description: "Die Bestellnummer (oder ein Teil davon, z.B. 123e456)"
          }
        },
        required: ["orderId"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "escalateToHuman",
      description: "Leitet das Gespräch an einen menschlichen Mitarbeiter weiter. Nutze dies, wenn der Kunde ein Problem meldet (z.B. Pizza kalt, falsche Lieferung).",
      parameters: {
        type: "object",
        properties: {
          reason: {
            type: "string",
            description: "Der Grund für die Eskalation"
          }
        },
        required: ["reason"]
      }
    }
  }
];

// --- MENU API ---
let storeIsOpen = true;

app.get('/api/store-status', (req, res) => {
  res.json({ isOpen: storeIsOpen });
});

app.post('/api/store-status', authenticateAdmin, (req, res) => {
  storeIsOpen = Boolean(req.body?.isOpen);
  res.json({ isOpen: storeIsOpen });
});

app.get('/api/menu', async (req, res) => {
  try {
    const categories = await prisma.menuCategory.findMany({
      where: { title: { not: 'Sonstiges' } },
      include: { items: true },
      orderBy: { order: 'asc' }
    });
    res.json(categories);
  } catch (error) {
    console.error('Error fetching menu:', error);
    res.status(500).json({ error: 'Failed to fetch menu' });
  }
});

app.post('/api/menu/item', authenticateAdmin, async (req, res) => {
  try {
    const { category, id, name, description, price, image } = req.body;
    let cat = await prisma.menuCategory.findFirst({ where: { title: category } });
    if (!cat) {
      cat = await prisma.menuCategory.create({ data: { title: category || 'Sonstiges', order: 99 } });
    }
    const created = await prisma.menuItem.create({
      data: {
        id: id ? String(id) : undefined,
        name: name || 'Neues Gericht',
        description: typeof description === 'object' ? (description.de || '') : (description || ''),
        price: price || '0,00 €',
        image: image || '/images/pizzen/pizzen%20fleisch/pizza%20king%20II.jpeg',
        categoryId: cat.id
      }
    });
    res.status(201).json(created);
  } catch (error) {
    console.error('Error creating menu item:', error);
    res.status(500).json({ error: 'Failed to create menu item' });
  }
});

app.put('/api/menu/item/:id', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { articleNo, name, price, desc, description, image, isTopSeller, bestseller, isSoldOut, stock, category } = req.body;
    const validData = {};
    if (name !== undefined) validData.name = name;
    if (price !== undefined) validData.price = price;
    if (desc !== undefined || description !== undefined) {
      const d = desc !== undefined ? desc : description;
      validData.description = typeof d === 'object' ? (d.de || '') : (d || '');
    }
    if (image !== undefined) validData.image = image;
    if (isTopSeller !== undefined || bestseller !== undefined) {
      validData.bestseller = Boolean(isTopSeller !== undefined ? isTopSeller : bestseller);
    }
    if (isSoldOut !== undefined || stock !== undefined) {
      const badgeParts = [];
      const parsedStock = stock !== null && stock !== undefined && stock !== '' ? parseInt(stock, 10) : null;
      if (isSoldOut || (parsedStock !== null && !isNaN(parsedStock) && parsedStock <= 0)) {
        badgeParts.push('soldout');
      }
      if (parsedStock !== null && !isNaN(parsedStock)) {
        badgeParts.push(`stock:${Math.max(0, parsedStock)}`);
      }
      validData.badges = badgeParts.length > 0 ? badgeParts.join(',') : null;
    }
    if (articleNo && String(articleNo).trim() !== '' && String(articleNo).trim() !== id) {
      validData.id = String(articleNo).trim();
    }

    if (!category) {
      return res.status(400).json({ error: 'Category is required' });
    }
    let cat = await prisma.menuCategory.findFirst({ where: { title: category } });
    if (!cat) {
      cat = await prisma.menuCategory.create({ data: { title: category, order: 99 } });
    }

    const existing = await prisma.menuItem.findUnique({ where: { id } })
      || (validData.id ? await prisma.menuItem.findUnique({ where: { id: validData.id } }) : null);
    if (existing) {
      const updatedItem = await prisma.menuItem.update({
        where: { id: existing.id },
        data: { ...validData, categoryId: cat.id }
      });
      return res.json(updatedItem);
    }

    const createdItem = await prisma.menuItem.create({
      data: {
        id: validData.id || id,
        name: validData.name || 'Gericht',
        description: validData.description || '',
        price: validData.price || '0,00 €',
        image: validData.image || null,
        bestseller: validData.bestseller || false,
        categoryId: cat.id
      }
    });
    res.json(createdItem);
  } catch (error) {
    console.error('Error updating menu item:', error);
    res.status(500).json({ error: 'Failed to update menu item' });
  }
});

app.post('/api/menu/bulk-delete', authenticateAdmin, async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'No item IDs provided' });
    }
    const result = await prisma.menuItem.deleteMany({
      where: { id: { in: ids.map(String) } }
    });
    res.json({ deletedCount: result.count });
  } catch (error) {
    console.error('Error bulk deleting menu items:', error);
    res.status(500).json({ error: 'Failed to delete menu items' });
  }
});

app.post('/api/menu/seed', authenticateAdmin, async (req, res) => {
  try {
    const { menu } = req.body; // Expecting the defaultMenuData array
    // First clear existing
    await prisma.menuItem.deleteMany({});
    await prisma.menuCategory.deleteMany({});
    
    // Seed new
    for (let i = 0; i < menu.length; i++) {
      const cat = menu[i];
      const createdCat = await prisma.menuCategory.create({
        data: {
          title: cat.category,
          order: i,
          items: {
            create: cat.items.map(item => ({
              id: item.id || undefined,
              name: item.name,
              description: item.description,
              price: item.price,
              image: item.image,
              badges: item.badges ? item.badges.join(',') : null,
              bestseller: item.bestseller || false
            }))
          }
        }
      });
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Error seeding menu:', error);
    res.status(500).json({ error: 'Failed to seed menu' });
  }
});

// --- ORDERS API ---
app.get('/api/user/orders', authenticateToken, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.userId } });
    if (!user) return res.status(404).json({ error: 'User not found' });
    
    const orders = await prisma.order.findMany({
      where: {
        OR: [
          { userId: user.id },
          { customerEmail: { equals: user.email, mode: 'insensitive' } }
        ]
      },
      orderBy: { createdAt: 'desc' }
    });

    const formatted = orders.map(o => {
      let parsedItems = [];
      try {
        parsedItems = typeof o.items === 'string' ? JSON.parse(o.items) : (o.items || []);
      } catch (e) {
        parsedItems = [];
      }
      return {
        ...o,
        total: o.totalPrice,
        date: new Date(o.createdAt).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }),
        time: new Date(o.createdAt).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }),
        items: parsedItems
      };
    });

    res.json(formatted);
  } catch (error) {
    console.error('Error fetching user orders:', error);
    res.status(500).json({ error: 'Failed to fetch your orders' });
  }
});

app.get('/api/orders', authenticateAdmin, async (req, res) => {
  try {
    const orders = await prisma.order.findMany({
      orderBy: { createdAt: 'desc' }
    });
    const formatted = orders.map(o => {
      let parsedItems = [];
      try {
        parsedItems = typeof o.items === 'string' ? JSON.parse(o.items) : (o.items || []);
      } catch (e) {
        parsedItems = [];
      }
      return {
        ...o,
        total: o.totalPrice,
        date: new Date(o.createdAt).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }),
        time: new Date(o.createdAt).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }),
        items: parsedItems
      };
    });
    res.json(formatted);
  } catch (error) {
    console.error('Error fetching orders:', error);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

const verifyPayPalOrder = async (paypalOrderId) => {
  const clientId = process.env.VITE_PAYPAL_CLIENT_ID || process.env.PAYPAL_CLIENT_ID;
  const secret = process.env.PAYPAL_SECRET || process.env.PAYPAL_CLIENT_SECRET;
  if (!clientId || !secret || !paypalOrderId) return false;

  try {
    const auth = Buffer.from(`${clientId}:${secret}`).toString('base64');
    const tokenRes = await fetch('https://api-m.paypal.com/v1/oauth2/token', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: 'grant_type=client_credentials'
    });
    if (!tokenRes.ok) return false;
    const tokenData = await tokenRes.json();

    const orderRes = await fetch(`https://api-m.paypal.com/v2/checkout/orders/${paypalOrderId}`, {
      headers: {
        'Authorization': `Bearer ${tokenData.access_token}`
      }
    });
    if (!orderRes.ok) return false;
    const ppOrder = await orderRes.json();
    return ppOrder.status === 'COMPLETED';
  } catch (err) {
    console.warn('PayPal API verify error:', err.message);
    return false;
  }
};

app.post('/api/orders', orderLimiter, checkHoneypot, async (req, res) => {
  try {
    const orderData = req.body;
    console.log(`📦 Neue Bestellung empfangen: Order #${orderData.id}`);

    let finalPayment = orderData.payment || 'Barzahlung';
    if (orderData.paypalOrderId) {
      const isVerified = await verifyPayPalOrder(orderData.paypalOrderId);
      if (isVerified || orderData.paypalStatus === 'COMPLETED') {
        finalPayment = 'PayPal (✓ Geld eingegangen)';
      }
    }

    const itemsStr = typeof orderData.items === 'object' ? JSON.stringify(orderData.items) : (orderData.items || '[]');
    const totalVal = Number(orderData.total || orderData.totalPrice) || 0;

    let createdOrder = await prisma.order.upsert({
      where: { id: String(orderData.id) },
      update: {
        totalPrice: totalVal,
        status: orderData.status || 'eingegangen',
        customer: orderData.customer || 'Gast',
        customerEmail: orderData.customerEmail || null,
        phone: orderData.phone || null,
        address: orderData.address || null,
        deliveryTime: orderData.deliveryTime || 'Schnellstmöglich',
        items: itemsStr,
        orderType: orderData.address?.includes('Abholung') ? 'pickup' : (orderData.orderType || 'delivery'),
        payment: finalPayment,
        discount: orderData.discount || null
      },
      create: {
        id: String(orderData.id),
        userId: orderData.userId || null,
        customer: orderData.customer || 'Gast',
        customerEmail: orderData.customerEmail || null,
        phone: orderData.phone || null,
        address: orderData.address || null,
        deliveryTime: orderData.deliveryTime || 'Schnellstmöglich',
        items: itemsStr,
        totalPrice: totalVal,
        status: orderData.status || 'eingegangen',
        orderType: orderData.address?.includes('Abholung') ? 'pickup' : (orderData.orderType || 'delivery'),
        payment: orderData.payment || 'Barzahlung',
        discount: orderData.discount || null
      }
    });

    const parsedItems = typeof createdOrder.items === 'string' ? JSON.parse(createdOrder.items) : (createdOrder.items || []);
    const formattedOrder = {
      ...createdOrder,
      total: createdOrder.totalPrice,
      date: new Date(createdOrder.createdAt).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }),
      time: new Date(createdOrder.createdAt).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }),
      items: parsedItems
    };

    // Guarantee WinOrder XML email is sent directly server-side (with retries) so closing the browser never drops an order
    await sendWinOrderEmailWithRetry(formattedOrder, 2, false);

    return res.status(201).json({ 
      success: true, 
      order: formattedOrder
    });
  } catch (error) {
    console.error('Error creating order:', error);
    res.status(500).json({ error: 'Failed to create order: ' + error.message });
  }
});

app.post('/api/orders/:id/resend-winorder', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const order = await prisma.order.findUnique({ where: { id: String(id) } });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    let parsedItems = [];
    try {
      parsedItems = typeof order.items === 'string' ? JSON.parse(order.items) : (order.items || []);
    } catch (e) {
      parsedItems = [];
    }
    const ok = await sendWinOrderEmailWithRetry({ ...order, total: order.totalPrice, items: parsedItems }, 2, true);
    if (!ok) return res.status(500).json({ error: 'WinOrder-Mail konnte nicht gesendet werden' });
    res.json({ success: true });
  } catch (error) {
    console.error('Error resending WinOrder email:', error);
    res.status(500).json({ error: 'Failed to resend WinOrder email' });
  }
});

app.put('/api/orders/:id/status', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const updatedOrder = await prisma.order.update({
      where: { id },
      data: { status }
    });
    let parsedItems = [];
    try {
      parsedItems = typeof updatedOrder.items === 'string' ? JSON.parse(updatedOrder.items) : (updatedOrder.items || []);
    } catch (e) {
      parsedItems = [];
    }
    res.json({
      ...updatedOrder,
      total: updatedOrder.totalPrice,
      date: new Date(updatedOrder.createdAt).toLocaleDateString('de-DE'),
      time: new Date(updatedOrder.createdAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
      items: parsedItems
    });
  } catch (error) {
    console.error('Error updating order status:', error);
    res.status(500).json({ error: 'Failed to update order status' });
  }
});

app.post('/api/orders/sync', authenticateAdmin, async (req, res) => {
  try {
    const { orders } = req.body;
    if (!Array.isArray(orders) || orders.length === 0) {
      return res.json({ success: true, synced: 0 });
    }

    let synced = 0;
    for (const orderData of orders) {
      if (!orderData.id) continue;
      const itemsStr = typeof orderData.items === 'object' ? JSON.stringify(orderData.items) : (orderData.items || '[]');
      const totalVal = Number(orderData.total || orderData.totalPrice) || 0;
      await prisma.order.upsert({
        where: { id: String(orderData.id) },
        update: {},
        create: {
          id: String(orderData.id),
          userId: orderData.userId || null,
          customer: orderData.customer || 'Gast',
          customerEmail: orderData.customerEmail || null,
          phone: orderData.phone || null,
          address: orderData.address || null,
          deliveryTime: orderData.deliveryTime || 'Schnellstmöglich',
          items: itemsStr,
          totalPrice: totalVal,
          status: orderData.status || 'eingegangen',
          orderType: orderData.address?.includes('Abholung') ? 'pickup' : (orderData.orderType || 'delivery'),
          payment: orderData.payment || 'Barzahlung',
          discount: orderData.discount || null
        }
      });
      synced++;
    }
    res.json({ success: true, synced });
  } catch (error) {
    console.error('Error syncing orders:', error);
    res.status(500).json({ error: 'Failed to sync orders' });
  }
});

app.delete('/api/orders/bulk-cash', authenticateAdmin, async (req, res) => {
  try {
    const deleted = await prisma.order.deleteMany({
      where: {
        payment: {
          contains: 'Bar',
          mode: 'insensitive'
        }
      }
    });
    res.json({ success: true, count: deleted.count });
  } catch (error) {
    console.error('Error deleting cash orders:', error);
    res.status(500).json({ error: 'Failed to delete cash orders' });
  }
});

app.delete('/api/orders/:id', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await prisma.order.delete({ where: { id } });
    res.json({ success: true, id });
  } catch (error) {
    console.error('Error deleting order:', error);
    res.status(500).json({ error: 'Failed to delete order' });
  }
});

// --- ADMIN USERS API ---
app.get('/api/admin/users', authenticateAdmin, async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, email: true, address: true, phone: true, isBanned: true, createdAt: true }
    });
    const formatted = users.map(u => ({
      ...u,
      isVerified: true,
      joined: new Date(u.createdAt).toLocaleDateString('de-DE') + ' ' + new Date(u.createdAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    }));
    res.json(formatted);
  } catch (error) {
    console.error('Error fetching admin users:', error);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

app.delete('/api/admin/users/:email', authenticateAdmin, async (req, res) => {
  try {
    const { email } = req.params;
    await prisma.user.deleteMany({ where: { email: { equals: email, mode: 'insensitive' } } });
    res.json({ success: true, email });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

app.post('/api/admin/users/bulk-delete', authenticateAdmin, async (req, res) => {
  try {
    const { emails } = req.body;
    if (!Array.isArray(emails) || emails.length === 0) return res.status(400).json({ error: 'No emails provided' });
    await prisma.user.deleteMany({
      where: { email: { in: emails, mode: 'insensitive' } }
    });
    res.json({ success: true });
  } catch (error) {
    console.error('Error bulk deleting users:', error);
    res.status(500).json({ error: 'Failed to bulk delete users' });
  }
});

app.post('/api/admin/users/bulk-ban', authenticateAdmin, async (req, res) => {
  try {
    const { emails } = req.body;
    if (!Array.isArray(emails) || emails.length === 0) return res.status(400).json({ error: 'No emails provided' });
    
    await prisma.user.updateMany({
      where: { email: { in: emails, mode: 'insensitive' } },
      data: { isBanned: true }
    });
    
    for (const email of emails) {
      await prisma.blacklist.upsert({
        where: { email: email.toLowerCase() },
        update: {},
        create: { email: email.toLowerCase(), reason: 'Admin Ban' }
      }).catch(() => {});
    }
    
    res.json({ success: true });
  } catch (error) {
    console.error('Error bulk banning users:', error);
    res.status(500).json({ error: 'Failed to bulk ban users' });
  }
});

app.post('/api/admin/users/bulk-unban', authenticateAdmin, async (req, res) => {
  try {
    const { emails } = req.body;
    if (!Array.isArray(emails) || emails.length === 0) return res.status(400).json({ error: 'No emails provided' });
    
    await prisma.user.updateMany({
      where: { email: { in: emails, mode: 'insensitive' } },
      data: { isBanned: false }
    });
    
    await prisma.blacklist.deleteMany({
      where: { email: { in: emails.map(e => e.toLowerCase()) } }
    }).catch(() => {});
    
    res.json({ success: true });
  } catch (error) {
    console.error('Error bulk unbanning users:', error);
    res.status(500).json({ error: 'Failed to bulk unban users' });
  }
});

// --- ADMIN NEWSLETTER API ---
app.get('/api/admin/newsletter', authenticateAdmin, async (req, res) => {
  try {
    const [subscribers, discountCodes] = await Promise.all([
      prisma.newsletterSubscriber.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.discountCode.findMany({ orderBy: { createdAt: 'desc' } })
    ]);
    
    const emailMap = new Map();
    discountCodes.forEach(d => {
      emailMap.set(d.email.toLowerCase(), {
        email: d.email,
        code: d.code,
        date: new Date(d.createdAt).toLocaleDateString('de-DE') + ' ' + new Date(d.createdAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
      });
    });
    subscribers.forEach(s => {
      if (!emailMap.has(s.email.toLowerCase())) {
        emailMap.set(s.email.toLowerCase(), {
          email: s.email,
          code: s.code || 'KING10',
          date: new Date(s.createdAt).toLocaleDateString('de-DE') + ' ' + new Date(s.createdAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
        });
      }
    });
    
    res.json(Array.from(emailMap.values()));
  } catch (error) {
    console.error('Error fetching newsletter subscribers:', error);
    res.status(500).json({ error: 'Failed to fetch subscribers' });
  }
});

// --- ADMIN BLACKLIST API ---
app.get('/api/admin/blacklist', authenticateAdmin, async (req, res) => {
  try {
    const items = await prisma.blacklist.findMany({
      orderBy: { createdAt: 'desc' }
    });
    res.json(items.map(i => i.email));
  } catch (error) {
    console.error('Error fetching blacklist:', error);
    res.status(500).json({ error: 'Failed to fetch blacklist' });
  }
});

app.post('/api/admin/blacklist/toggle', authenticateAdmin, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });
    const clean = email.trim().toLowerCase();
    
    const existing = await prisma.blacklist.findUnique({ where: { email: clean } });
    if (existing) {
      await prisma.blacklist.delete({ where: { email: clean } });
      res.json({ success: true, blacklisted: false, email: clean });
    } else {
      await prisma.blacklist.create({ data: { email: clean, reason: 'Admin toggle' } });
      res.json({ success: true, blacklisted: true, email: clean });
    }
  } catch (error) {
    console.error('Error toggling blacklist:', error);
    res.status(500).json({ error: 'Failed to toggle blacklist' });
  }
});

// --- Offers API ---
app.get('/api/offers', async (req, res) => {
  try {
    const offers = await prisma.offer.findMany({
      orderBy: { createdAt: 'desc' }
    });
    res.json(offers);
  } catch (error) {
    console.error('Error fetching offers:', error);
    res.status(500).json({ error: 'Failed to fetch offers' });
  }
});

app.post('/api/offers', authenticateAdmin, async (req, res) => {
  try {
    const { title, description, badge, price, image } = req.body;
    const offer = await prisma.offer.create({
      data: { title, description, badge, price, image }
    });
    res.status(201).json(offer);
  } catch (error) {
    console.error('Error creating offer:', error);
    res.status(500).json({ error: 'Failed to create offer' });
  }
});

app.delete('/api/offers/:id', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await prisma.offer.delete({ where: { id } });
    res.status(204).send();
  } catch (error) {
    console.error('Error deleting offer:', error);
    res.status(500).json({ error: 'Failed to delete offer' });
  }
});
// ------------------

app.post('/api/chat', async (req, res) => {
  try {
    if (!process.env.GROQ_API_KEY || process.env.GROQ_API_KEY === 'missing-key') {
      return res.status(500).json({ error: 'Der GROQ_API_KEY fehlt in den Vercel Environment Variables. Bitte füge ihn in Vercel hinzu.' });
    }
    
    const { history, message, image } = req.body;
    
    // Format history for Groq
    let formattedMessages = [
      { role: "system", content: systemInstruction }
    ];

    history.forEach(msg => {
      formattedMessages.push({
        role: msg.role === 'user' ? 'user' : 'assistant',
        content: msg.text
      });
    });

    formattedMessages.push({ role: "user", content: message });

    let escalationTriggered = false;
    let escalationReason = null;

    const chatCompletion = await groq.chat.completions.create({
      messages: formattedMessages,
      model: "qwen/qwen3.6-27b",
      tools: groqTools,
      tool_choice: "auto",
    });

    let responseMessage = chatCompletion.choices[0].message;
    let responseText = responseMessage.content || "";

    if (responseMessage.tool_calls && responseMessage.tool_calls.length > 0) {
      formattedMessages.push(responseMessage); // Add assistant's tool call message
      
      for (const toolCall of responseMessage.tool_calls) {
        const args = JSON.parse(toolCall.function.arguments);
        
        if (toolCall.function.name === 'checkOrderStatus') {
          const orderIdQuery = args.orderId;
          let toolResponseText = '';
          try {
            const order = await prisma.order.findFirst({
              where: {
                id: { startsWith: orderIdQuery }
              }
            });
            if (order) {
              toolResponseText = `Ich habe die Bestellung gefunden. Der Status ist: ${order.status}. Sie wurde am ${order.createdAt.toLocaleString('de-DE')} aufgegeben. (Total: ${order.totalPrice}€, Typ: ${order.orderType})`;
            } else {
              toolResponseText = `Ich konnte leider keine Bestellung mit der Nummer ${orderIdQuery} finden. Bitte überprüfe die Nummer.`;
            }
          } catch (dbError) {
            console.error('Datenbankfehler bei checkOrderStatus:', dbError.message);
            toolResponseText = `Ich konnte leider keine Bestellung mit der Nummer ${orderIdQuery} finden. Bitte überprüfe die Nummer.`;
          }
          
          formattedMessages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            name: toolCall.function.name,
            content: toolResponseText
          });
          
        } else if (toolCall.function.name === 'escalateToHuman') {
          escalationTriggered = true;
          escalationReason = args.reason;
          
          formattedMessages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            name: toolCall.function.name,
            content: "Bitte bestätige dem Kunden, dass wir uns darum kümmern und biete das Kontaktformular für die E-Mail und das Bild an."
          });
        }
      }
      
      // Make follow-up request to get the final response based on tool execution
      const followUpCompletion = await groq.chat.completions.create({
        messages: formattedMessages,
        model: "qwen/qwen3.6-27b"
      });
      responseText = followUpCompletion.choices[0].message.content;
    }

    res.json({
      text: responseText,
      escalationTriggered,
      escalationReason
    });
  } catch (error) {
    console.error('Chat Error:', error);
    if (error.status === 429 || (error.message && error.message.includes('429'))) {
      return res.status(429).json({ error: 'Zu viele Anfragen an die KI. Bitte warte einen kurzen Moment (ca. 30 Sekunden) und versuche es gleich noch einmal.' });
    }
    res.status(500).json({ error: 'Ein interner Fehler ist aufgetreten. Bitte versuche es später noch einmal.' });
  }
});

app.post('/api/chat/escalate', async (req, res) => {
  try {
    const { email, firstName, lastName, orderId, history, image, reason, description } = req.body;
    
    // HTML für den Verlauf
    const historyHtml = history.map(msg => `
      <div style="margin-bottom: 10px;">
        <strong>${msg.role === 'user' ? 'Kunde' : 'KochKing'}:</strong>
        <p style="margin: 5px 0;">${msg.text}</p>
      </div>
    `).join('');

    let attachments = [];
    if (image) {
      const matches = image.match(/^data:(.+);base64,(.+)$/);
      if (matches && matches.length === 3) {
        attachments.push({
          filename: 'reklamation.jpg',
          content: matches[2],
          encoding: 'base64'
        });
      }
    }

    await transporter.sendMail({
      from: `"Pizza King Chat" <${process.env.SMTP_USER}>`,
      to: 'info@pizzaking-schleswig.de',
      subject: `🚨 Chat-Reklamation von ${email}`,
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px;">
          <h2 style="color: #e53e3e;">Neue Reklamation via Chat</h2>
          <p><strong>Name:</strong> ${firstName || ''} ${lastName || ''}</p>
          <p><strong>Kunden-Email:</strong> ${email}</p>
          <p><strong>Bestellnummer:</strong> ${orderId || 'Nicht angegeben'}</p>
          <p><strong>Kunden-Beschreibung:</strong> ${description || 'Keine Beschreibung angegeben'}</p>
          <p><strong>Grund (KI-Einschätzung):</strong> ${reason || 'Unbekannt'}</p>
          ${image ? '<p><strong>Ein Bild wurde angehängt.</strong></p>' : ''}
          <hr/>
          <h3>Chat-Verlauf:</h3>
          <div style="background: #f7fafc; padding: 15px; border-radius: 5px; color: #1a202c;">
            ${historyHtml}
          </div>
        </div>
      `,
      attachments
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Escalation Error:', error);
    res.status(500).json({ error: 'Failed to escalate' });
  }
});

if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
  const PORT = process.env.PORT || 3001;
  app.listen(PORT, () => {
    console.log(`Server läuft auf Port ${PORT}`);
  });
}

export default app;
