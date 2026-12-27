import { storeData } from '../data/storeData';

/**
 * Checks if a string looks like random keyboard mashing or gibberish.
 */
export function isGibberish(text) {
  if (!text || typeof text !== 'string') return true;
  const cleaned = text.trim().toLowerCase();
  
  if (cleaned.length < 2) return true;

  // 1. Common junk words
  const junkWords = [
    'test', 'asdf', 'qwer', 'pups', 'hausen', 'blabla', 'xxx', 'abc', '123',
    'üplk', 'fsdaf', 'sdsf', 'lskd', 'skdl', 'jkjk', 'dfgh', 'ghjk', 'yxcv'
  ];
  if (junkWords.some(j => cleaned.includes(j))) {
    return true;
  }

  // 2. Too many consecutive consonants without a vowel (except common German clusters sch, str, pf, st, br, gr, tr, kr, fr, dr, pr)
  // Strip common German valid consonant clusters first
  const normalized = cleaned
    .replace(/sch/g, 's')
    .replace(/str/g, 's')
    .replace(/ck/g, 'k')
    .replace(/tz/g, 'z')
    .replace(/pf/g, 'p')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/ng/g, 'g')
    .replace(/nk/g, 'k');

  // Check for 4 or more consecutive consonants
  if (/[bcdfghjklmnpqrstvwxyz]{4,}/i.test(normalized)) {
    return true;
  }

  // 3. Repeating single character 3+ times (e.g., 'aaaa', 'ssss')
  if (/(.)\1{2,}/i.test(cleaned)) {
    return true;
  }

  // 4. Check vowel to consonant ratio for words > 4 chars (German words have at least 1 vowel/umlaut per 4-5 chars)
  const words = cleaned.split(/\s+/);
  for (const word of words) {
    if (word.length >= 5) {
      const vowelCount = (word.match(/[aeiouäöüy]/gi) || []).length;
      if (vowelCount === 0) return true; // No vowels in 5+ char word -> gibberish
    }
  }

  return false;
}

export function validateCustomerName(name) {
  if (!name || !name.trim()) {
    return 'Bitte geben Sie Ihren vollständigen Namen ein.';
  }
  const trimmed = name.trim();
  if (trimmed.length < 3) {
    return 'Der Name muss mindestens 3 Zeichen lang sein.';
  }
  if (isGibberish(trimmed)) {
    return 'Bitte geben Sie einen gültigen Vor- und Nachnamen ein.';
  }
  return null;
}

export function validateEmail(email) {
  if (!email || !email.trim()) {
    return 'Bitte geben Sie Ihre E-Mail-Adresse ein.';
  }
  const cleanEmail = email.trim().toLowerCase();
  
  // Standard RFC email regex with TLD check
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,10}$/;
  if (!emailRegex.test(cleanEmail)) {
    return 'Bitte geben Sie eine gültige E-Mail-Adresse ein (z. B. max@beispiel.de).';
  }

  const [localPart, domain] = cleanEmail.split('@');

  // Block fake / disposable / trash email domains
  const disposableDomains = [
    'mailinator.com', 'trashmail.com', 'guerrillamail.com', '10minutemail.com',
    'tempmail.com', 'yopmail.com', 'sharklasers.com', 'getairmail.com',
    'dispostable.com', 'throwawaymail.com', 'test.com', 'test.de', 'example.com',
    'example.de', 'fake.com', 'fake.de', 'asdf.com', 'asdf.de', 'pups.com', 'pups.de',
    'gmx.de1', 'web.de1', 'gmail.com1', 'outlook.de1'
  ];

  if (disposableDomains.includes(domain)) {
    return 'Wegwerf- oder ungültige E-Mail-Adressen werden nicht akzeptiert. Bitte nutzen Sie eine echte E-Mail-Adresse.';
  }

  // Common valid email providers check or valid TLD check
  const validTlds = ['de', 'com', 'net', 'org', 'eu', 'ch', 'at', 'info', 'me', 'io', 'shop', 'online', 'store'];
  const domainParts = domain.split('.');
  const tld = domainParts[domainParts.length - 1];

  if (!validTlds.includes(tld)) {
    return `Die E-Mail-Endung ".${tld}" wird nicht unterstützt. Bitte verwenden Sie eine gültige E-Mail-Adresse.`;
  }

  // Reject local parts that are gibberish or test
  const junkLocalParts = ['test', 'asdf', 'pups', 'qwer', 'blabla', '123456', 'xxxx'];
  if (junkLocalParts.includes(localPart) || localPart.length < 2) {
    return 'Bitte geben Sie eine reale E-Mail-Adresse an.';
  }

  return null;
}

/**
 * Checks via DNS-over-HTTPS (Cloudflare DoH API) if the email's domain actually exists 
 * and has valid MX (Mail Exchange) or A records to receive real emails.
 */
export async function verifyRealEmailDomain(email) {
  try {
    if (!email || !email.includes('@')) return { isValid: false, error: 'Ungültiges E-Mail-Format.' };
    const domain = email.trim().toLowerCase().split('@')[1];

    // Check MX (Mail Exchange) records using Cloudflare DNS-over-HTTPS
    const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`, {
      headers: { 'Accept': 'application/dns-json' }
    });

    if (!response.ok) {
      return { isValid: true }; // On DNS network failure, gracefully allow
    }

    const data = await response.json();

    // Status 0 means NOERROR in DNS
    if (data.Status === 0 && data.Answer && data.Answer.length > 0) {
      return { isValid: true };
    }

    // Fallback: Check A record if domain has fallback mail server
    const aResponse = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=A`, {
      headers: { 'Accept': 'application/dns-json' }
    });
    const aData = await aResponse.json();

    if (aData.Status === 0 && aData.Answer && aData.Answer.length > 0) {
      return { isValid: true };
    }

    return {
      isValid: false,
      error: `Die E-Mail-Domain "@${domain}" existiert nicht oder kann keine E-Mails empfangen. Bitte prüfen Sie Ihre E-Mail-Adresse.`
    };
  } catch (err) {
    console.warn('Real Email Domain verification failed:', err);
    return { isValid: true }; // Graceful fallback on network error
  }
}

export function validatePhone(phone) {
  if (!phone || !phone.trim()) {
    return 'Bitte geben Sie Ihre Telefonnummer für Rückfragen ein.';
  }
  
  const cleanPhone = phone.trim().replace(/[\s\-\/\(\)]/g, '');

  // German / EU phone pattern: must start with 0 or + or 00
  if (!/^(0|\+49|\+45|\+43|\+41|0049|0045)/.test(cleanPhone)) {
    return 'Bitte geben Sie eine gültige deutsche/europäische Telefonnummer an (z. B. 04621 123456 oder 0170 1234567).';
  }

  // Must contain only digits (and optional leading +)
  if (!/^\+?\d{7,15}$/.test(cleanPhone)) {
    return 'Bitte geben Sie eine gültige Telefonnummer ein (7 bis 15 Ziffern, z. B. 0171 12345678).';
  }

  return null;
}

export function validateStreet(street) {
  if (!street || !street.trim()) {
    return 'Bitte geben Sie Ihre Straße und Hausnummer ein.';
  }
  const trimmed = street.trim();
  
  if (trimmed.length < 4) {
    return 'Bitte geben Sie eine vollständige Straße mit Hausnummer ein.';
  }

  // Check if house number is present (digits)
  const match = trimmed.match(/^(.*?)\s+([0-9]+\s*[a-zA-Z\/]*)$/);
  if (!match) {
    if (!/\d+/.test(trimmed)) {
      return 'Bitte geben Sie auch eine Hausnummer an (z. B. Mühlenstraße 12).';
    }
  }

  // Extract street name part
  const streetName = trimmed.replace(/[0-9]+/g, '').trim();
  if (streetName.length < 3 || isGibberish(streetName)) {
    return 'Ungültiger Straßenname. Bitte geben Sie einen realen Straßennamen ein (z. B. Mühlenstraße 12).';
  }

  return null;
}

export function validatePlzAndCity(plz, city) {
  if (!plz || !plz.trim()) {
    return 'Bitte geben Sie Ihre Postleitzahl (PLZ) ein.';
  }
  if (!city || !city.trim()) {
    return 'Bitte geben Sie Ihren Ort ein.';
  }

  const cleanPlz = plz.trim();
  const cleanCity = city.trim();

  // Validate 5-digit German PLZ format
  if (!/^\d{5}$/.test(cleanPlz)) {
    return 'Die Postleitzahl muss genau 5 Ziffern enthalten (z. B. 24837).';
  }

  if (isGibberish(cleanCity)) {
    return 'Bitte geben Sie einen gültigen Ortnamen an (z. B. Schleswig).';
  }

  // Filter delivery zones for matching PLZ
  const validZonesForPlz = storeData.deliveryZones.filter(z => z.zip === cleanPlz);

  if (validZonesForPlz.length === 0) {
    const supportedPlzs = Array.from(new Set(storeData.deliveryZones.map(z => z.zip).filter(z => z !== '—'))).join(', ');
    return `Die PLZ ${cleanPlz} liegt nicht in unserem Liefergebiet. Wir beliefern unter anderem: ${supportedPlzs}.`;
  }

  // Check if city matches one of the valid cities for this PLZ
  const cityMatch = validZonesForPlz.some(z => 
    z.city.toLowerCase() === cleanCity.toLowerCase() ||
    cleanCity.toLowerCase().includes(z.city.toLowerCase()) ||
    z.city.toLowerCase().includes(cleanCity.toLowerCase())
  );

  if (!cityMatch) {
    const validCityNames = validZonesForPlz.map(z => z.city).join(', ');
    return `Der Ort "${cleanCity}" passt nicht zur PLZ ${cleanPlz}. Gültige Orte für ${cleanPlz}: ${validCityNames}.`;
  }

  return null;
}

export function validateCheckoutForm(orderType, { customerName, customerEmail, phone, street, plz, city }) {
  const errors = {};

  const nameError = validateCustomerName(customerName);
  if (nameError) errors.customerName = nameError;

  const emailError = validateEmail(customerEmail);
  if (emailError) errors.customerEmail = emailError;

  const phoneError = validatePhone(phone);
  if (phoneError) errors.phone = phoneError;

  if (orderType === 'delivery') {
    const streetError = validateStreet(street);
    if (streetError) errors.street = streetError;

    const plzCityError = validatePlzAndCity(plz, city);
    if (plzCityError) errors.plz = plzCityError;
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors
  };
}

/**
 * Validates real street & house number exist in the target PLZ/City using OpenStreetMap Nominatim API.
 */
export async function validateRealAddressWithOSM(street, plz, city) {
  try {
    const cleanStreet = (street || '').trim();
    const cleanPlz = (plz || '').trim();
    const cleanCity = (city || '').trim();

    if (!cleanStreet || !cleanPlz) return { isValid: true }; // Fallback if missing

    // Extract house number if present (strip commas/extra punctuation first)
    const sanitizedStreet = cleanStreet.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    const streetOnly = sanitizedStreet.replace(/\b\d+\s*[a-zA-Z]?\b/g, '').replace(/[.,]+$/g, '').trim();

    const normalizeStr = (s) => (s || '')
      .toLowerCase()
      .replace(/ß/g, 'ss')
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/straße/g, 'strasse')
      .replace(/str\./g, 'strasse')
      .replace(/[-\s.,]/g, '')
      .trim();

    const levenshtein = (a, b) => {
      if (!a || !b) return 99;
      if (Math.abs(a.length - b.length) > 3) return 99;
      const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
      for (let j = 1; j <= b.length; j++) dp[0][j] = j;
      for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
          dp[i][j] = a[i - 1] === b[j - 1]
            ? dp[i - 1][j - 1]
            : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
        }
      }
      return dp[a.length][b.length];
    };

    const fuzzyRoadMatch = (candidate, target) => {
      if (!candidate || !target) return false;
      if (candidate.includes(target) || target.includes(candidate)) return true;
      const maxDist = target.length >= 7 ? 2 : (target.length >= 4 ? 1 : 0);
      return levenshtein(candidate, target) <= maxDist;
    };

    const streetLower = normalizeStr(streetOnly || sanitizedStreet);
    const cityLower = normalizeStr(cleanCity);

    // Call OpenStreetMap Nominatim API with query string for max flexibility in German towns
    const query = `${sanitizedStreet}, ${cleanPlz} ${cleanCity}, Germany`;
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&q=${encodeURIComponent(query)}`;
    
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'PizzaKingSchleswig/1.0 (kontakt@pizzaking-schleswig.de)'
      }
    });

    if (!response.ok) {
      return { isValid: true }; // On API limit, accept
    }

    const data = await response.json();

    const matchesRoadAndZip = (list) => Array.isArray(list) && list.some(item => {
      const addr = item.address || {};
      const candidates = [
        addr.road, addr.pedestrian, addr.footway, addr.square,
        addr.neighbourhood, addr.quarter, addr.suburb, addr.residential,
        addr.hamlet, addr.locality, item.name
      ].map(normalizeStr).filter(Boolean);
      const display = normalizeStr(item.display_name || '');
      const zip = (addr.postcode || '').trim();
      const roadMatches = candidates.some(c => fuzzyRoadMatch(c, streetLower)) || (display && display.includes(streetLower));
      const areaMatches = (zip && zip === cleanPlz) || (display && (display.includes(cleanPlz) || display.includes(cityLower)));
      return roadMatches && areaMatches;
    });

    if (matchesRoadAndZip(data)) {
      return { isValid: true };
    }

    // Fallback search 1: Street without house number in target city/zip
    const streetQuery = `${streetOnly}, ${cleanPlz} ${cleanCity}, Germany`;
    const fallbackUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&q=${encodeURIComponent(streetQuery)}`;
    const fallbackRes = await fetch(fallbackUrl, {
      headers: { 'User-Agent': 'PizzaKingSchleswig/1.0 (kontakt@pizzaking-schleswig.de)' }
    });

    if (fallbackRes.ok) {
      const fallbackData = await fallbackRes.json();
      if (matchesRoadAndZip(fallbackData)) {
        return { isValid: true };
      }
    }

    // Fallback search 2: General query for streetOnly in Germany with postalcode
    const generalUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&street=${encodeURIComponent(streetOnly)}&postalcode=${encodeURIComponent(cleanPlz)}`;
    const generalRes = await fetch(generalUrl, {
      headers: { 'User-Agent': 'PizzaKingSchleswig/1.0 (kontakt@pizzaking-schleswig.de)' }
    });

    if (generalRes.ok) {
      const generalData = await generalRes.json();
      if (matchesRoadAndZip(generalData)) {
        return { isValid: true };
      }
    }

    // Fallback search 3: Photon Komoot API (handles spelling variants, Plätze & small typos)
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(`${streetOnly} ${cleanPlz} ${cleanCity}`)}&limit=8`;
    const photonRes = await fetch(photonUrl);
    if (photonRes.ok) {
      const photonData = await photonRes.json();
      const features = photonData?.features || [];
      const photonMatch = features.some(f => {
        const p = f.properties || {};
        const candidates = [p.name, p.street, p.locality, p.district].map(normalizeStr).filter(Boolean);
        const pZip = (p.postcode || '').trim();
        const pCity = normalizeStr(p.city || p.town || p.village || '');
        const roadMatches = candidates.some(c => fuzzyRoadMatch(c, streetLower));
        const zipMatches = !pZip || pZip === cleanPlz || (pCity && (pCity.includes(cityLower) || cityLower.includes(pCity)));
        return roadMatches && zipMatches;
      });
      if (photonMatch) {
        return { isValid: true };
      }
    }

    // If street was not found anywhere in that zip/town
    return {
      isValid: false,
      error: `Die Straße "${streetOnly || cleanStreet}" wurde in ${cleanCity} (${cleanPlz}) nicht gefunden. Bitte überprüfen Sie Ihre Eingabe.`
    };

  } catch (err) {
    console.warn('OSM Address Validation error:', err);
    return { isValid: true }; // Graceful fallback on network error
  }
}
