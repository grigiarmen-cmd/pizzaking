import nodemailer from 'nodemailer';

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

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { toEmail, order } = req.body;

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.ionos.de',
    port: parseInt(process.env.SMTP_PORT || '465'),
    secure: process.env.SMTP_SECURE !== 'false', // true for 465
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    tls: {
      rejectUnauthorized: false
    }
  });

  try {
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

    // 1. Kunden Mail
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
        `,
      }).catch(err => console.error("Kunden-Mail Fehler:", err));
    }

    // 2. Admin Mail / Bestell-Benachrichtigung (order@pizzaking-schleswig.de)
    if (!order?._winOrderSentByOrdersApi) {
      const adminEmail = process.env.ORDER_NOTIFICATIONS_EMAIL || process.env.RESTAURANT_EMAIL || 'order@pizzaking-schleswig.de';
      const winOrderXml = buildWinOrderXml(order);

      await transporter.sendMail({
      from: fromSender,
      to: adminEmail,
      subject: `Neue Bestellung eingegangen (${order?.id} - ${(order?.total || 0).toFixed(2).replace('.', ',')} €)`,
      html: `
        <div style="font-family: Arial, sans-serif; padding: 25px; background: #111111; color: #ffffff; border-radius: 12px; border: 2px solid #22c55e;">
          <h1 style="color: #22c55e; margin-top: 0;">Neue Bestellung eingegangen</h1>
          <p><strong>Kunde:</strong> ${order?.customer}</p>
          <p><strong>E-Mail:</strong> ${order?.customerEmail || toEmail || 'Keine'}</p>
          <p><strong>Telefon:</strong> ${order?.phone}</p>
          <p><strong>Adresse:</strong> ${order?.address}</p>
          <p><strong>Zahlung:</strong> ${order?.payment}</p>
          <h3>Bestellung:</h3>
          <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
            ${itemsListHtml}
          </table>
          <h2>Gesamtsumme: ${(order?.total || 0).toFixed(2).replace('.', ',')} €</h2>
        </div>
      `,
      attachments: [
        {
          filename: `order_${order?.id || Date.now()}.xml`,
          content: Buffer.from(winOrderXml, 'utf8'),
          contentType: 'application/xml; charset=utf-8'
        }
      ]
    }).catch(err => console.error("Admin-Mail Fehler:", err));
    }

    return res.status(200).json({ success: true, message: 'Order emails sent' });
  } catch (error) {
    console.error('Error sending order email via Vercel Function:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}
