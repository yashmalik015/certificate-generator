import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  PDFDocument,
  rgb,
  StandardFonts,
  pushGraphicsState,
  popGraphicsState,
  clipEvenOdd,
  endPath,
  moveTo,
  lineTo,
  appendBezierCurve,
  closePath,
  setLineWidth,
  setStrokingRgbColor,
  stroke
} from 'pdf-lib';
import QRCode from 'qrcode';
import {
  OFFICIAL_LOGOS,
  canonicalizeTemplateId,
  resolveEffectiveLogoPlacements,
  buildLogoAuditReport
} from '../../shared/logoPlacementEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isVercel = Boolean(process.env.VERCEL || process.env.NOW_REGION);

// Resolve templates directory reliably across local dev and Vercel serverless environments
const possibleTemplatesDirs = [
  path.resolve(__dirname, '../../src/assets/certificate-templates'),
  path.join(process.cwd(), 'src/assets/certificate-templates'),
  path.join(process.cwd(), 'CertificateWeb/src/assets/certificate-templates'),
  path.resolve(__dirname, '../../src/assets'),
  path.join(process.cwd(), 'src/assets'),
  path.join(process.cwd(), 'CertificateWeb/src/assets'),
  path.resolve(__dirname, '../../public/assets/certificate-templates'),
  path.join(process.cwd(), 'public/assets/certificate-templates')
];

export const getTemplatesDir = () => {
  const found = possibleTemplatesDirs.find((d) => fs.existsSync(d) && fs.readdirSync(d).length > 0);
  return found || possibleTemplatesDirs[0];
};

const templatesDir = getTemplatesDir();

// ── Reusable Official Logo Placement Helpers ───────────────────────────────
const officialLogosDirs = [
  path.resolve(__dirname, '../../src/assets/official-logos'),
  path.resolve(__dirname, '../../public/assets/official-logos'),
  path.join(process.cwd(), 'src/assets/official-logos'),
  path.join(process.cwd(), 'public/assets/official-logos'),
  path.join(process.cwd(), 'CertificateWeb/src/assets/official-logos'),
  path.join(process.cwd(), 'CertificateWeb/public/assets/official-logos')
];

const configSearchDirs = [
  path.join(templatesDir, 'config'),
  path.resolve(__dirname, '../../src/assets/certificate-templates/config'),
  path.resolve(__dirname, '../../public/assets/certificate-templates/config'),
  path.join(process.cwd(), 'src/assets/certificate-templates/config'),
  path.join(process.cwd(), 'CertificateWeb/src/assets/certificate-templates/config')
];

export const readTemplateConfigJson = (templateId) => {
  const canonical = canonicalizeTemplateId(templateId);
  const candidates = [templateId, canonical].filter(Boolean);
  for (const dir of configSearchDirs) {
    if (!fs.existsSync(dir)) continue;
    for (const id of candidates) {
      const p = path.join(dir, `${id}.json`);
      if (fs.existsSync(p)) {
        try {
          return JSON.parse(fs.readFileSync(p, 'utf8'));
        } catch {}
      }
    }
  }
  return null;
};

const getOfficialLogoBuffer = (logoId) => {
  const meta = OFFICIAL_LOGOS[logoId];
  const file = meta?.filename || `${logoId}.png`;
  for (const dir of officialLogosDirs) {
    const p = path.join(dir, file);
    if (fs.existsSync(p)) {
      try {
        return fs.readFileSync(p);
      } catch {}
    }
  }
  return null;
};

const renderOfficialLogosOnPdfPage = async (baseDoc, page, templateId) => {
  const cfg = readTemplateConfigJson(templateId);
  const resolved = resolveEffectiveLogoPlacements(templateId, cfg);
  if (!resolved.placements.length) return resolved;

  const { width: pW, height: pH } = page.getSize();
  const basePage = resolved.profile?.page || { width: pW, height: pH };
  const scaleX = pW / basePage.width;
  const scaleY = pH / basePage.height;

  for (const pl of resolved.placements) {
    const buf = getOfficialLogoBuffer(pl.logoId);
    if (!buf) continue;
    const embedded = await baseDoc.embedPng(buf);
    page.drawImage(embedded, {
      x: pl.x * scaleX,
      y: pl.y * scaleY,
      width: pl.width * scaleX,
      height: pl.height * scaleY
    });
  }
  return resolved;
};

const renderOfficialLogosOnCanvas = async (ctx, loadImageFn, templateId, canvasW, canvasH) => {
  const cfg = readTemplateConfigJson(templateId);
  const resolved = resolveEffectiveLogoPlacements(templateId, cfg);
  if (!resolved.placements.length) return resolved;

  const basePage = resolved.profile?.page || { width: 595.28, height: 841.89 };
  const scaleX = canvasW / basePage.width;
  const scaleY = canvasH / basePage.height;

  for (const pl of resolved.placements) {
    const buf = getOfficialLogoBuffer(pl.logoId);
    if (!buf) continue;
    const logoImg = await loadImageFn(buf);
    ctx.drawImage(
      logoImg,
      pl.x * scaleX,
      (basePage.height - pl.y - pl.height) * scaleY,
      pl.width * scaleX,
      pl.height * scaleY
    );
  }
  return resolved;
};

export const getLogoAuditReport = () => {
  const configs = {};
  for (const dir of configSearchDirs) {
    if (!fs.existsSync(dir)) continue;
    try {
      for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith('.json')) continue;
        const id = path.parse(file).name;
        if (!configs[id]) {
          configs[id] = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
        }
      }
    } catch {}
  }
  return buildLogoAuditReport(configs);
};
const uploadsDir = isVercel
  ? path.join('/tmp', 'uploads', 'certificates')
  : path.resolve(__dirname, '../uploads/certificates');

try {
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
} catch (e) {
  console.warn('Certificates dir setup:', e.message);
}

// ── Colour helpers ──────────────────────────────────────────────────────────
const hexToRgb = (hex) => {
  const r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(String(hex || '#000000'));
  return r ? rgb(parseInt(r[1], 16) / 255, parseInt(r[2], 16) / 255, parseInt(r[3], 16) / 255) : rgb(0, 0, 0);
};

// ── Resolve live app base domain ───────────────────────────────────────────
export const resolveAppDomain = (customDomain) => {
  if (customDomain && typeof customDomain === 'string' && !customDomain.includes('localhost:5050')) {
    return customDomain.replace(/\/+$/, '');
  }
  if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/+$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`.replace(/\/+$/, '');
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`.replace(/\/+$/, '');
  return 'https://certificate-generator-yashmalik015-6612s-projects.vercel.app';
};

// ── Friendly Award Titles & Categories ──────────────────────────────────────
export const getAwardTitle = (templateId) => {
  const lower = String(templateId || '').toLowerCase();
  if (lower.includes('appreciation')) return 'Certificate of Appreciation';
  if (lower.includes('women') && lower.includes('icon')) return 'International Women Icon Award';
  if (lower.includes('scientist')) return 'Indian Scientist Award';
  if (lower.includes('international') || (lower.includes('business') && lower.includes('excellence'))) return 'International Business Excellence Award';
  if (lower.includes('rashtriya') && (lower.includes('gaurav') || lower.includes('ratan'))) return 'Rashtriya Gaurav Ratan Samman';
  if (lower.includes('gaurav') || lower.includes('ratan')) return 'Bhartiya Gaurav Ratan Samman';
  if (lower.includes('shree') || (lower.includes('rashtriya') && lower.includes('padma'))) return 'Rashtriya Padma Shree Samman';
  if (lower.includes('bhushan') && (lower.includes('-new') || lower.includes('updated'))) return 'BHARTIYA PADMA BHUSHAN SAMMAN';
  if (lower.includes('padma')) return 'Bhartiya Padma Bhushan Samman';
  if (lower.includes('arya') || lower.includes('samaj')) return 'Arya Bhushan Samaj Seva Award';
  if (lower.includes('selection letter') || (lower.includes('doctorate') && lower.includes('letter'))) return 'IHREO Honorary Doctorate Selection Letter 2027';
  if (lower.includes('doctorate')) return 'Honorary Doctorate Award';
  if (lower.includes('membership')) return 'Certificate of Lifetime Membership';
  if (lower.includes('id-card') || lower.includes('id card')) return 'Universal ID Card';
  return templateId.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

export const getAwardCategory = (templateId) => {
  const lower = String(templateId || '').toLowerCase();
  if (lower.includes('appreciation')) return 'Appreciation';
  if (lower.includes('women') && lower.includes('icon')) return 'Honorary Awards';
  if (lower.includes('scientist')) return 'Honorary Awards';
  if (lower.includes('international') || (lower.includes('business') && lower.includes('excellence'))) return 'Honorary Awards';
  if (lower.includes('gaurav') || lower.includes('ratan') || lower.includes('shree') || (lower.includes('rashtriya') && lower.includes('padma')) || lower.includes('padma') || lower.includes('arya') || lower.includes('samaj')) return 'Honorary Awards';
  if (lower.includes('doctorate')) return 'Academic & Honorary';
  if (lower.includes('membership')) return 'Membership';
  if (lower.includes('id-card') || lower.includes('id card')) return 'Identity Card';
  return 'Official Documents';
};

// ── Curated Authentic Template List ──
export const getAvailableTemplates = () => {
  return [
    {
      id: 'Certificate of Appreciation',
      filename: 'Certificate of Appreciation.pdf',
      label: 'Certificate of Appreciation',
      category: 'Appreciation',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/Certificate%20of%20Appreciation.png'
    },
    {
      id: 'INDIAN SCIENTIST AWARD',
      filename: 'INDIAN SCIENTIST AWARD.pdf',
      label: 'Indian Scientist Award',
      category: 'Honorary Awards',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/INDIAN%20SCIENTIST%20AWARD.png'
    },
    {
      id: 'INTERNATIONAL BUSINESS EXCELLENCE AWARD',
      filename: 'INTERNATIONAL BUSINESS EXCELLENCE AWARD.pdf',
      label: 'International Business Excellence Award',
      category: 'Honorary Awards',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/INTERNATIONAL%20BUSINESS%20EXCELLENCE%20AWARD.png'
    },
    {
      id: 'INTERNATIONAL WOMEN ICON AWARD',
      filename: 'INTERNATIONAL WOMEN ICON AWARD.pdf',
      label: 'International Women Icon Award',
      category: 'Honorary Awards',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/INTERNATIONAL%20WOMEN%20ICON%20AWARD.png'
    },
    {
      id: 'BHARTIYA GAURAV RATAN SAMMAN',
      filename: 'BHARTIYA GAURAV RATAN SAMMAN.pdf',
      label: 'Bhartiya Gaurav Ratan Samman',
      category: 'Honorary Awards',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/BHARTIYA%20GAURAV%20RATAN%20SAMMAN.png'
    },
    {
      id: 'RASHTRIYA GAURAV RATAN SAMMAN',
      filename: 'RASHTRIYA GAURAV RATAN SAMMAN.pdf',
      label: 'Rashtriya Gaurav Ratan Samman',
      category: 'Honorary Awards',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/RASHTRIYA%20GAURAV%20RATAN%20SAMMAN.png'
    },
    {
      id: 'RASHTRIYA PADMA SHREE SAMMAN',
      filename: 'RASHTRIYA PADMA SHREE SAMMAN.pdf',
      label: 'Rashtriya Padma Shree Samman',
      category: 'Honorary Awards',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/RASHTRIYA%20PADMA%20SHREE%20SAMMAN.png'
    },
    {
      id: 'Bhartiya Padma Bhushan Samman',
      filename: 'Bhartiya Padma Bhushan Samman.pdf',
      label: 'Bhartiya Padma Bhushan Samman',
      category: 'Honorary Awards',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/Bhartiya%20Padma%20Bhushan%20Samman.png'
    },
    {
      id: 'bhartiya-padma-bhushan-samman-new',
      filename: 'bhartiya-padma-bhushan-samman-new.pdf',
      label: 'BHARTIYA PADMA BHUSHAN SAMMAN',
      category: 'Honorary Awards',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/bhartiya-padma-bhushan-samman-new.png'
    },
    {
      id: 'ARYA BHUSHAN SAMAJ SEVA AWARD',
      filename: 'ARYA BHUSHAN SAMAJ SEVA AWARD.pdf',
      label: 'Arya Bhushan Samaj Seva Award',
      category: 'Honorary Awards',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/ARYA%20BHUSHAN%20SAMAJ%20SEVA%20AWARD.png'
    },
    {
      id: 'Doctorate IHREO',
      filename: 'Doctorate IHREO.pdf',
      label: 'Honorary Doctorate Award',
      category: 'Academic & Honorary',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/Doctorate%20IHREO.png'
    },
    {
      id: 'IHREO Honorary Doctorate Selection Letter 2027',
      filename: 'IHREO Honorary Doctorate Selection Letter 2027.pdf',
      label: 'IHREO Honorary Doctorate Selection Letter 2027',
      category: 'Academic & Honorary',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/IHREO%20Honorary%20Doctorate%20Selection%20Letter%202027.png'
    },
    {
      id: 'universal-membership-certificate',
      filename: 'universal-membership-certificate.pdf',
      label: 'Certificate of Lifetime Membership',
      category: 'Membership',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/universal-membership-certificate.png'
    },
    {
      id: 'universal-id-card',
      filename: 'universal-id-card.pdf',
      label: 'Universal ID Card',
      category: 'Identity Card',
      hasConfig: true,
      previewUrl: '/assets/certificate-templates/universal-id-card.png'
    }
  ];
};

// ── Robust Photo Fetcher Helper ───────────────────────────────────────────────
const getPhotoBuffer = async (photoUrl) => {
  if (!photoUrl || typeof photoUrl !== 'string') return null;
  const trimmed = photoUrl.trim();

  // 1. Data URI / Base64 format
  if (trimmed.startsWith('data:')) {
    try {
      const commaIdx = trimmed.indexOf(',');
      let b64 = commaIdx !== -1 ? trimmed.slice(commaIdx + 1) : trimmed;
      if (b64.includes('%')) {
        try {
          b64 = decodeURIComponent(b64);
        } catch {}
      }
      const cleanB64 = b64.replace(/\s+/g, '').replace(/ /g, '+');
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf && buf.length > 0) return buf;
    } catch (e) {
      console.warn('Base64 parse warning:', e.message);
    }
  }

  // 2. Raw Base64 string
  if (/^[A-Za-z0-9+/=]{100,}$/.test(trimmed.slice(0, 200))) {
    try {
      let b64 = trimmed;
      if (b64.includes('%')) {
        try {
          b64 = decodeURIComponent(b64);
        } catch {}
      }
      const cleanB64 = b64.replace(/\s+/g, '').replace(/ /g, '+');
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf && buf.length > 0) return buf;
    } catch {}
  }

  // 3. HTTP / HTTPS Remote URL
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const axios = (await import('axios')).default;
      const res = await axios.get(trimmed, { responseType: 'arraybuffer', timeout: 8000 });
      if (res.data) return Buffer.from(res.data);
    } catch (netErr) {
      console.warn('Remote photo fetch warning:', netErr.message);
    }
  }

  // 4. Local filesystem paths
  const relPath = trimmed.replace(/^\//, '');
  const candidatePaths = [
    trimmed,
    path.join('/tmp', relPath),
    path.resolve(__dirname, '..', relPath),
    path.resolve(__dirname, '../uploads/photos', path.basename(trimmed)),
    path.join(process.cwd(), relPath),
    path.join(process.cwd(), 'server', relPath),
    path.join(process.cwd(), 'CertificateWeb', relPath),
    path.join(process.cwd(), 'CertificateWeb/server', relPath)
  ];

  for (const p of candidatePaths) {
    try {
      if (fs.existsSync(p)) {
        const stats = fs.statSync(p);
        if (stats.isFile() && stats.size > 0) {
          return fs.readFileSync(p);
        }
      }
    } catch {}
  }

  return null;
};

// ── Safe Pure PDF-Lib Image Embedder (Zero native dependencies) ─────────────
const embedImageBuffer = async (pdfDoc, buf) => {
  if (!buf || !buf.length) return null;
  // If buffer matches JPEG signature (0xFF 0xD8)
  if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xD8) {
    try {
      return await pdfDoc.embedJpg(buf);
    } catch (e1) {
      try {
        return await pdfDoc.embedPng(buf);
      } catch (e2) {
        return null;
      }
    }
  }
  // If buffer matches PNG signature (0x89 0x50 0x4E 0x47)
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
    try {
      return await pdfDoc.embedPng(buf);
    } catch (e1) {
      try {
        return await pdfDoc.embedJpg(buf);
      } catch (e2) {
        return null;
      }
    }
  }
  // Otherwise try JPG then PNG
  try {
    return await pdfDoc.embedJpg(buf);
  } catch {
    try {
      return await pdfDoc.embedPng(buf);
    } catch {
      return null;
    }
  }
};

// ── Helper to draw rounded rectangle path cross-environment ─────────────────
const drawRoundedRect = (ctx, x, y, width, height, radius) => {
  const r = Math.min(Math.max(0, radius), width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.arcTo(x + width, y, x + width, y + r, r);
  ctx.lineTo(x + width, y + height - r);
  ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
  ctx.lineTo(x + r, y + height);
  ctx.arcTo(x, y + height, x, y + height - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
};

// ── Unified Photo Configurations for All Templates ─────────────────────────
// Measured from original reference PDF vector streams (centerline & inner aperture)
export const PHOTO_CONFIGS = {
  'international-women-icon-award': {
    innerX: 255.66,
    innerY: 435.56,
    innerWidth: 83.97,
    innerHeight: 83.97,
    cornerRadius: 41.985,
    frameX: 255.66,
    frameY: 435.56,
    frameWidth: 83.97,
    frameHeight: 83.97,
    frameRadius: 41.985,
    borderWidth: 0.75,
    borderColor: '#9A7420'
  },
  'indian-scientist-award': {
    innerX: 251.24,
    innerY: 351.56,
    innerWidth: 92.80,
    innerHeight: 107.85,
    cornerRadius: 6.27,
    frameX: 251.24,
    frameY: 351.56,
    frameWidth: 92.80,
    frameHeight: 107.85,
    frameRadius: 6.27,
    borderWidth: 0,
    borderColor: null
  },
  'international-business-excellence-award': {
    innerX: 254.91,
    innerY: 438.94,
    innerWidth: 85.45,
    innerHeight: 96.72,
    cornerRadius: 6.0,
    frameX: 254.91,
    frameY: 438.94,
    frameWidth: 85.45,
    frameHeight: 96.72,
    frameRadius: 6.0,
    borderWidth: 0,
    borderColor: null
  },
  'rashtriya-gaurav-ratan-samman': {
    innerX: 244.20,
    innerY: 415.89,
    innerWidth: 106.86,
    innerHeight: 110.50,
    cornerRadius: 10.84,
    frameX: 244.20,
    frameY: 415.89,
    frameWidth: 106.86,
    frameHeight: 110.50,
    frameRadius: 10.84,
    borderWidth: 0,
    borderColor: null
  },
  'bhartiya-gaurav-ratan-samman': {
    innerX: 244.4287,
    innerY: 253.0951,
    innerWidth: 106.8559,
    innerHeight: 113.6576,
    cornerRadius: 10.8388,
    frameX: 243.4286,
    frameY: 252.0950,
    frameWidth: 108.8561,
    frameHeight: 115.6578,
    frameRadius: 11.8389,
    borderWidth: 2.0001,
    borderColor: '#754805'
  },
  'rashtriya-padma-shree-samman': {
    innerX: 246.04,
    innerY: 394.50,
    innerWidth: 103.20,
    innerHeight: 110.00,
    cornerRadius: 9.5,
    frameX: 245.04,
    frameY: 393.50,
    frameWidth: 105.20,
    frameHeight: 112.00,
    frameRadius: 10.5,
    borderWidth: 2.0,
    borderColor: '#754805'
  },
  'bhartiya-padma-bhushan-samman-new': {
    innerX: 250.04,
    innerY: 428.44,
    innerWidth: 95.21,
    innerHeight: 113.95,
    cornerRadius: 6.38,
    frameX: 248.91,
    frameY: 427.32,
    frameWidth: 97.46,
    frameHeight: 116.20,
    frameRadius: 7.50,
    borderWidth: 2.25,
    borderColor: '#8F6A17'
  },
  'bhartiya-padma-bhushan-samman': {
    innerX: 244.4287,
    innerY: 253.0951,
    innerWidth: 106.8559,
    innerHeight: 113.6576,
    cornerRadius: 10.8388,
    frameX: 243.4286,
    frameY: 252.0950,
    frameWidth: 108.8561,
    frameHeight: 115.6578,
    frameRadius: 11.8389,
    borderWidth: 2.0001,
    borderColor: '#754805'
  },
  'arya-bhushan-samaj-seva-award': {
    innerX: 254.88,
    innerY: 441.48,
    innerWidth: 85.30,
    innerHeight: 97.23,
    cornerRadius: 6.59,
    frameX: 254.59,
    frameY: 441.20,
    frameWidth: 85.87,
    frameHeight: 97.80,
    frameRadius: 6.87,
    borderWidth: 0.5669,
    borderColor: '#000000'
  },
  'doctorate-ihreo': {
    innerX: 254.41,
    innerY: 378.53,
    innerWidth: 86.51,
    innerHeight: 93.55,
    cornerRadius: 8.81,
    frameX: 253.66,
    frameY: 377.78,
    frameWidth: 88.01,
    frameHeight: 95.05,
    frameRadius: 9.56,
    borderWidth: 1.5,
    borderColor: '#222222'
  },
  'universal-id-card': {
    innerX: 14.91,
    innerY: 38.62,
    innerWidth: 36.71,
    innerHeight: 40.59,
    cornerRadius: 3.56,
    frameX: 14.41,
    frameY: 38.12,
    frameWidth: 37.71,
    frameHeight: 41.59,
    frameRadius: 4.06,
    borderWidth: 1.0,
    borderColor: '#333333'
  },
  'universal-membership-certificate': {
    innerX: 255.38,
    innerY: 360.84,
    innerWidth: 86.56,
    innerHeight: 98.08,
    cornerRadius: 8.81,
    frameX: 254.63,
    frameY: 360.09,
    frameWidth: 88.06,
    frameHeight: 99.58,
    frameRadius: 9.56,
    borderWidth: 1.5,
    borderColor: '#333333'
  }
};

// ── Native PDF Vector Clipping Photo Renderer ──────────────────────────────
export const renderPhotoWithNativeClip = async (baseDoc, page, studentData, config) => {
  if (!config) return false;
  const photoUrl = studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image;
  if (!photoUrl) return false;

  const rawBuf = await getPhotoBuffer(photoUrl);
  if (!rawBuf || !rawBuf.length) {
    console.warn('renderPhotoWithNativeClip: photo buffer not available');
    return false;
  }

  const embeddedImg = await embedImageBuffer(baseDoc, rawBuf);
  if (!embeddedImg) {
    console.warn('renderPhotoWithNativeClip: embedImageBuffer failed');
    return false;
  }

  const {
    innerX,
    innerY,
    innerWidth,
    innerHeight,
    cornerRadius,
    frameX,
    frameY,
    frameWidth,
    frameHeight,
    frameRadius,
    borderWidth = 0,
    borderColor
  } = config;

  // Proportional object-fit: cover scaling
  const frameAspect = innerWidth / innerHeight;
  const imgAspect = embeddedImg.width / embeddedImg.height;
  let drawW, drawH, drawX, drawY;
  const fx = typeof studentData.focalPoint?.x === 'number' ? studentData.focalPoint.x : 0.5;
  const fy = typeof studentData.focalPoint?.y === 'number' ? studentData.focalPoint.y : 0.5;

  if (imgAspect > frameAspect) {
    drawH = innerHeight;
    drawW = innerHeight * imgAspect;
    const excessW = drawW - innerWidth;
    drawX = innerX - excessW * fx;
    drawY = innerY;
  } else {
    drawW = innerWidth;
    drawH = innerWidth / imgAspect;
    const excessH = drawH - innerHeight;
    drawX = innerX;
    drawY = innerY - excessH * (1 - fy);
  }

  // 1. Vector clipping path for inner aperture
  const r = Math.min(cornerRadius, innerWidth / 2, innerHeight / 2);
  const k = 0.55228475 * r;

  page.pushOperators(
    pushGraphicsState(),
    moveTo(innerX + r, innerY),
    lineTo(innerX + innerWidth - r, innerY),
    appendBezierCurve(innerX + innerWidth - r + k, innerY, innerX + innerWidth, innerY + r - k, innerX + innerWidth, innerY + r),
    lineTo(innerX + innerWidth, innerY + innerHeight - r),
    appendBezierCurve(innerX + innerWidth, innerY + innerHeight - r + k, innerX + innerWidth - r + k, innerY + innerHeight, innerX + innerWidth - r, innerY + innerHeight),
    lineTo(innerX + r, innerY + innerHeight),
    appendBezierCurve(innerX + r - k, innerY + innerHeight, innerX, innerY + innerHeight - r + k, innerX, innerY + innerHeight - r),
    lineTo(innerX, innerY + r),
    appendBezierCurve(innerX, innerY + r - k, innerX + r - k, innerY, innerX + r, innerY),
    closePath(),
    clipEvenOdd(),
    endPath()
  );

  // 2. Draw image with object-fit: cover inside active clip
  page.drawImage(embeddedImg, {
    x: drawX,
    y: drawY,
    width: drawW,
    height: drawH
  });

  // 3. Restore graphics state (removes clipping mask)
  page.pushOperators(popGraphicsState());

  // 4. Stroke frame border on top to guarantee frame visibility without clipping
  if (borderWidth > 0 && borderColor) {
    const cleanHex = borderColor.replace('#', '');
    const num = parseInt(cleanHex, 16);
    const cr = ((num >> 16) & 255) / 255;
    const cg = ((num >> 8) & 255) / 255;
    const cb = (num & 255) / 255;

    const fr = Math.min(frameRadius, frameWidth / 2, frameHeight / 2);
    const fk = 0.55228475 * fr;

    page.pushOperators(
      pushGraphicsState(),
      setLineWidth(borderWidth),
      setStrokingRgbColor(cr, cg, cb),
      moveTo(frameX + fr, frameY),
      lineTo(frameX + frameWidth - fr, frameY),
      appendBezierCurve(frameX + frameWidth - fr + fk, frameY, frameX + frameWidth, frameY + fr - fk, frameX + frameWidth, frameY + fr),
      lineTo(frameX + frameWidth, frameY + frameHeight - fr),
      appendBezierCurve(frameX + frameWidth, frameY + frameHeight - fr + fk, frameX + frameWidth - fr + fk, frameY + frameHeight, frameX + frameWidth - fr, frameY + frameHeight),
      lineTo(frameX + fr, frameY + frameHeight),
      appendBezierCurve(frameX + fr - fk, frameY + frameHeight, frameX, frameY + frameHeight - fr + fk, frameX, frameY + frameHeight - fr),
      lineTo(frameX, frameY + fr),
      appendBezierCurve(frameX, frameY + fr - fk, frameX + fr - fk, frameY, frameX + fr, frameY),
      closePath(),
      stroke(),
      popGraphicsState()
    );
  }

  return true;
};

// ── Shared Canvas 2D Photo Renderer (for web preview / PNG generation) ─────────
export const renderPhotoOnCanvas = (ctx, photo, cfg, scaleX, scaleY, pageHeight, focalPoint) => {
  if (!photo || !cfg) return;
  const innerCanvasX = cfg.innerX * scaleX;
  const innerCanvasY = (pageHeight - cfg.innerY - cfg.innerHeight) * scaleY;
  const innerCanvasW = cfg.innerWidth * scaleX;
  const innerCanvasH = cfg.innerHeight * scaleY;
  const innerRadius = cfg.cornerRadius * scaleX;

  const frameCanvasX = cfg.frameX * scaleX;
  const frameCanvasY = (pageHeight - cfg.frameY - cfg.frameHeight) * scaleY;
  const frameCanvasW = cfg.frameWidth * scaleX;
  const frameCanvasH = cfg.frameHeight * scaleY;
  const frameRadius = cfg.frameRadius * scaleX;
  const frameBw = cfg.borderWidth * scaleX;

  const fx = typeof focalPoint?.x === 'number' ? focalPoint.x : 0.5;
  const fy = typeof focalPoint?.y === 'number' ? focalPoint.y : 0.5;

  const imgW = photo.naturalWidth || photo.width || 400;
  const imgH = photo.naturalHeight || photo.height || 400;
  const imgAspect = imgW / imgH;
  const frameAspect = innerCanvasW / innerCanvasH;

  let dW, dH, dX, dY;
  if (imgAspect > frameAspect) {
    dH = innerCanvasH;
    dW = dH * imgAspect;
    const excessW = dW - innerCanvasW;
    dX = innerCanvasX - excessW * fx;
    dY = innerCanvasY;
  } else {
    dW = innerCanvasW;
    dH = dW / imgAspect;
    const excessH = dH - innerCanvasH;
    dX = innerCanvasX;
    dY = innerCanvasY - excessH * fy;
  }

  // 1. Clip to inner aperture
  ctx.save();
  drawRoundedRect(ctx, innerCanvasX, innerCanvasY, innerCanvasW, innerCanvasH, innerRadius);
  ctx.clip();
  ctx.drawImage(photo, dX, dY, dW, dH);
  ctx.restore();

  // 2. Stroke frame overlay
  if (frameBw > 0 && cfg.borderColor) {
    ctx.save();
    drawRoundedRect(ctx, frameCanvasX, frameCanvasY, frameCanvasW, frameCanvasH, frameRadius);
    ctx.lineWidth = frameBw;
    ctx.strokeStyle = cfg.borderColor;
    ctx.stroke();
    ctx.restore();
  }
};

// ── Embed photo helper for backward compatibility ──
const embedPhotoWithShape = async (
  pdfDoc,
  studentData,
  shape = 'rect',
  borderColor = '#754805',
  borderWidthPt = 2.0,
  targetWidthPt = 109.52,
  targetHeightPt = 116.01,
  cornerRadiusPt = 11.84,
  focalPoint = null
) => {
  const photoUrl = studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image;
  if (!photoUrl) return null;
  try {
    const rawBuf = await getPhotoBuffer(photoUrl);
    if (!rawBuf || !rawBuf.length) return null;
    return await embedImageBuffer(pdfDoc, rawBuf);
  } catch (e) {
    return null;
  }
};

// ── Find Template File Helper ────────────────────────────────────────────────
const findTemplateFile = (baseName, extensions = ['.pdf', '.png', '.jpg']) => {
  if (!baseName) return null;
  const tDir = getTemplatesDir();
  const searchDirs = [
    tDir,
    path.resolve(__dirname, '../../src/assets/certificate-templates'),
    path.resolve(__dirname, '../../public/assets/certificate-templates'),
    path.resolve(__dirname, '../../src/assets'),
    path.join(process.cwd(), 'src/assets/certificate-templates'),
    path.join(process.cwd(), 'public/assets/certificate-templates')
  ];

  // 1. Exact match check
  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    for (const ext of extensions) {
      const p = path.join(dir, `${baseName}${ext}`);
      if (fs.existsSync(p)) return p;
    }
  }

  // 2. Case-insensitive / punctuation-tolerant directory scan
  const cleanTarget = String(baseName).toLowerCase().replace(/[-_\s]+/g, '');
  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    try {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        const ext = path.extname(file).toLowerCase();
        if (!extensions.includes(ext)) continue;
        const nameWithoutExt = path.parse(file).name;
        const cleanFile = nameWithoutExt.toLowerCase().replace(/[-_\s]+/g, '');
        if (cleanFile === cleanTarget) {
          return path.join(dir, file);
        }
      }
    } catch (e) {}
  }

  return null;
};

// ── Format Date Helper ───────────────────────────────────────────────────────
const formatIssueDate = (dateVal, format = 'DD-MM-YYYY') => {
  let d = new Date();
  if (dateVal) {
    const str = String(dateVal).trim();
    const dmy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(str);
    if (dmy) {
      d = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    } else {
      const parsed = new Date(str);
      if (!isNaN(parsed.getTime())) d = parsed;
    }
  }
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  if (format === 'DD/MM/YY') {
    return `${day}/${month}/${String(year).slice(-2)}`;
  }
  if (format === 'DD-MMM-YYYY') {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${day}-${months[d.getMonth()]}-${year}`;
  }
  return `${day}-${month}-${year}`;
};

// ── 1. Render Honorary Doctorate Award (Doctorate IHREO) ─────────────────────
const renderDoctorateAward = async (baseDoc, page, studentData, customDomain) => {
  const { width: cW } = page.getSize();
  const fontTimes = await baseDoc.embedFont(StandardFonts.TimesRoman);
  const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);

  const cleanRefno = String(studentData.refno || 'IHREO/2026/040').replace(/WCAEO/gi, 'IHREO');
  const cleanCertNo = String(studentData.certificateNumber || cleanRefno.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0040').replace(/WCAEO/gi, 'IHREO');

  // Top Left CIN, Licence & Sl. No., Reg No.
  const refText = `CIN NO:- U85499DL2025NPL459383\nLicence No:- 176566\nSl. No. ${cleanRefno}\nReg No. 459383`;
  page.drawText(refText, {
    x: 65,
    y: 775,
    size: 7.5,
    font: fontHelv,
    color: rgb(0.12, 0.12, 0.12),
    lineHeight: 10
  });

  // Top Right QR Code
  try {
    const domain = resolveAppDomain(customDomain);
    const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 150 });
    const qrImg = await baseDoc.embedPng(qrBuf);
    page.drawImage(qrImg, {
      x: 450,
      y: 715,
      width: 72,
      height: 72
    });
  } catch (qrErr) {}

  // Award Title inside Top Capsule
  const titleStr = 'Honorary Doctorate Award';
  const tw = fontTimes.widthOfTextAtSize(titleStr, 23.5);
  page.drawText(titleStr, {
    x: (cW - tw) / 2,
    y: 504,
    size: 23.5,
    font: fontTimes,
    color: rgb(0.1, 0.1, 0.1)
  });

  // Recipient Photo inside Center Slot between Graduation Caps
  await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['doctorate-ihreo']);

  // Recipient Name inside Bottom Capsule
  const nameStr = studentData.fullName || 'Recipient Name';
  let nameSize = 16.5;
  while (nameSize > 9 && fontTimes.widthOfTextAtSize(nameStr, nameSize) > 310) {
    nameSize -= 0.5;
  }
  const nw = fontTimes.widthOfTextAtSize(nameStr, nameSize);
  page.drawText(nameStr, {
    x: (cW - nw) / 2,
    y: 280,
    size: nameSize,
    font: fontTimes,
    color: rgb(0.1, 0.1, 0.1)
  });

  // Award Category
  const catStr = studentData.category || 'For Outstanding Distinction & Excellence';
  const words = catStr.split(' ');
  let l1 = '', l2 = '';
  for (const w of words) {
    if (fontTimesBold.widthOfTextAtSize(l1 + ' ' + w, 13.5) < cW - 120 && !l2) {
      l1 = l1 ? l1 + ' ' + w : w;
    } else {
      l2 = l2 ? l2 + ' ' + w : w;
    }
  }
  const l1w = fontTimesBold.widthOfTextAtSize(l1, 13.5);
  page.drawText(l1, {
    x: (cW - l1w) / 2,
    y: l2 ? 202 : 196,
    size: 13.5,
    font: fontTimesBold,
    color: rgb(0.8, 0.15, 0.15)
  });
  if (l2) {
    const l2w = fontTimesBold.widthOfTextAtSize(l2, 13.5);
    page.drawText(l2, {
      x: (cW - l2w) / 2,
      y: 186,
      size: 13.5,
      font: fontTimesBold,
      color: rgb(0.8, 0.15, 0.15)
    });
  }

  // Honoris causa
  const honorisText = 'Honoris causa with all rights and privileges there into pertaining';
  const hw = fontTimes.widthOfTextAtSize(honorisText, 10.5);
  page.drawText(honorisText, {
    x: (cW - hw) / 2,
    y: 176,
    size: 10.5,
    font: fontTimes,
    color: rgb(0.15, 0.15, 0.15)
  });

  // Date of Issue
  const dateFormatted = formatIssueDate(studentData.letterIssuedAt, 'DD-MM-YYYY');
  const dateStr = `Date of Issue : ${dateFormatted}`;
  const dw = fontHelv.widthOfTextAtSize(dateStr, 9.5);
  page.drawText(dateStr, {
    x: (cW - dw) / 2,
    y: 138,
    size: 9.5,
    font: fontHelv,
    color: rgb(0.12, 0.12, 0.12)
  });
};










// ── 2. Render Bhartiya Padma Bhushan Samman ────────────────────────────────
const renderPadmaBhushan = async (baseDoc, page, studentData, customDomain) => {
  const { width: pW } = page.getSize();
  const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);
  const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);

  const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
  const licenceNo = studentData.licence_no || '176566';
  const regNo = studentData.reg_no || '459383';

  // Format serial number
  let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0216';
  let formattedSlNo = String(rawSlNo).trim();
  if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
    formattedSlNo = `459383/${formattedSlNo}`;
  }

  // Certificate number for QR code verification
  const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0040').replace(/WCAEO/gi, 'IHREO');

  // 1. Top Left 4 Lines (exact vector coordinates from reference PDF)
  const fontSize = 10.86;
  const textColor = rgb(0.08, 0.08, 0.08);

  page.drawText(`CIN NO:- ${cinNo}`, { x: 66.0, y: 768.12, size: fontSize, font: fontHelv, color: textColor });
  page.drawText(`Licence No:- ${licenceNo}`, { x: 66.0, y: 755.83, size: fontSize, font: fontHelv, color: textColor });
  page.drawText(`Sl. No. ${formattedSlNo}`, { x: 66.0, y: 743.43, size: fontSize, font: fontHelv, color: textColor });
  page.drawText(`Reg No. ${regNo}`, { x: 66.0, y: 730.71, size: fontSize, font: fontHelv, color: textColor });

  // 2. Top Right Dynamic QR Code
  try {
    const domain = resolveAppDomain(customDomain);
    const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 250, errorCorrectionLevel: 'M' });
    const qrImg = await baseDoc.embedPng(qrBuf);
    page.drawImage(qrImg, {
      x: 478.22,
      y: 718.81,
      width: 61.94,
      height: 61.94
    });
  } catch (qrErr) {
    console.warn('QR code generation warning:', qrErr.message);
  }

  // 3. Recipient Photo inside original rounded rectangular gold frame
  await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['bhartiya-padma-bhushan-samman']);

  // 4. Recipient Name
  const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
  let nameSize = 20.5;
  while (nameSize > 10 && fontTimesBold.widthOfTextAtSize(nameStr, nameSize) > 380) {
    nameSize -= 0.5;
  }
  const nameW = fontTimesBold.widthOfTextAtSize(nameStr, nameSize);
  page.drawText(nameStr, {
    x: (pW - nameW) / 2,
    y: 228.00,
    size: nameSize,
    font: fontTimesBold,
    color: rgb(0.08, 0.08, 0.08)
  });

  // 5. Issue Date
  const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
  const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
  page.drawText(dateFormatted, {
    x: 295.5,
    y: 129.5,
    size: 10.5,
    font: fontHelv,
    color: rgb(0.1, 0.1, 0.1)
  });
};

// ── 3. Render Arya Bhushan Samaj Seva Award ────────────────────────────────
const renderAryaBhushan = async (baseDoc, page, studentData, customDomain) => {
  const { width: pW } = page.getSize();
  const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);
  const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontTimesItalic = await baseDoc.embedFont(StandardFonts.TimesRomanItalic);

  const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
  const licenceNo = studentData.licence_no || '176566';
  const regNo = studentData.reg_no || '459383';

  // Format serial number
  let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO2026/154';
  let formattedSlNo = String(rawSlNo).trim();
  if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
    formattedSlNo = `459383/${formattedSlNo}`;
  }

  // Certificate number for QR code verification
  const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0154').replace(/WCAEO/gi, 'IHREO');

  // 1. Top Left 4 Lines (exact vector coordinates from reference PDF)
  const textColor = rgb(0.08, 0.08, 0.08);
  page.drawText(`CIN NO.:- ${cinNo}`, { x: 88.50, y: 776.17, size: 8.08, font: fontHelv, color: textColor });
  page.drawText(`Licence No.:- ${licenceNo}`, { x: 88.50, y: 765.22, size: 9.26, font: fontHelv, color: textColor });
  page.drawText(`Sl. No. ${formattedSlNo}`, { x: 88.50, y: 755.36, size: 8.37, font: fontHelv, color: textColor });
  page.drawText(`Reg No. ${regNo}`, { x: 88.50, y: 746.09, size: 8.37, font: fontHelv, color: textColor });

  // 2. Top Right Dynamic QR Code (x: 464.94, y: 739.54, size: 42.52)
  try {
    const domain = resolveAppDomain(customDomain);
    const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 200, errorCorrectionLevel: 'M' });
    const qrImg = await baseDoc.embedPng(qrBuf);
    page.drawImage(qrImg, {
      x: 464.94,
      y: 739.54,
      width: 42.52,
      height: 42.52
    });
  } catch (qrErr) {
    console.warn('Arya Bhushan QR code error:', qrErr.message);
  }

  // 3. Recipient Photo inside original rounded rectangular frame
  await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['arya-bhushan-samaj-seva-award']);

  // 4. Recipient Name: Italic red name centered over gold underline (from x: 177.82 to 497.11, center: 337.46, y: 386.51)
  const redColor = rgb(0.65, 0.05, 0.05);
  const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
  let nameSize = 24.39;
  const maxNameW = 310;
  while (nameSize > 11 && fontTimesItalic.widthOfTextAtSize(nameStr, nameSize) > maxNameW) {
    nameSize -= 0.5;
  }
  const nameW = fontTimesItalic.widthOfTextAtSize(nameStr, nameSize);
  const nameX = 337.46 - (nameW / 2);
  page.drawText(nameStr, {
    x: nameX,
    y: 386.51,
    size: nameSize,
    font: fontTimesItalic,
    color: redColor
  });

  // 5. Award Subject (Dynamic): e.g. Social Worker, Educationist, Business Leader
  const subjectStr = String(studentData.subject || studentData.award_subject || studentData.designation || studentData.category || 'Social Worker').trim();
  let subjectSize = 18.0;
  while (subjectSize > 10 && fontTimesBold.widthOfTextAtSize(subjectStr, subjectSize) > 400) {
    subjectSize -= 0.5;
  }
  const subjectW = fontTimesBold.widthOfTextAtSize(subjectStr, subjectSize);
  page.drawText(subjectStr, {
    x: (pW - subjectW) / 2,
    y: 247.79,
    size: subjectSize,
    font: fontTimesBold,
    color: redColor
  });

  // 6. Issue Date: Date of Issue : DD/MM/YYYY
  const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
  const dateFormatted = formatIssueDate(rawDate, 'DD/MM/YYYY');
  const dateStr = `Date of Issue : ${dateFormatted}`;
  const dateW = fontTimesBold.widthOfTextAtSize(dateStr, 10.0);
  page.drawText(dateStr, {
    x: (pW - dateW) / 2,
    y: 122.50,
    size: 10.0,
    font: fontTimesBold,
    color: redColor
  });
};

// ── 4. Render Rashtriya Padma Shree Samman (v4 Balanced Layout: Enlarged Photo, Typography & Spacing) ──
const renderRashtriyaPadmaShree = async (baseDoc, page, studentData, customDomain) => {
  const { width: pW } = page.getSize();
  const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);
  const fontTimes = await baseDoc.embedFont(StandardFonts.TimesRoman);
  const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontTimesBoldItalic = await baseDoc.embedFont(StandardFonts.TimesRomanBoldItalic);

  const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
  const licenceNo = studentData.licence_no || '176566';
  const regNo = studentData.reg_no || '459383';

  let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0218';
  let formattedSlNo = String(rawSlNo).trim();
  if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
    formattedSlNo = `459383/${formattedSlNo}`;
  }

  const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0218').replace(/WCAEO/gi, 'IHREO');

  // 1. Top Left 4 Lines (Dr. KALAM AZAD reference positioning)
  const idFontSize = 10.86;
  const idColor = rgb(0.08, 0.08, 0.08);
  page.drawText(`CIN NO:- ${cinNo}`, { x: 46.51, y: 779.08, size: idFontSize, font: fontHelv, color: idColor });
  page.drawText(`Licence No:- ${licenceNo}`, { x: 46.51, y: 766.92, size: idFontSize, font: fontHelv, color: idColor });
  page.drawText(`Sl. No. ${formattedSlNo}`, { x: 46.51, y: 754.76, size: idFontSize, font: fontHelv, color: idColor });
  page.drawText(`Reg No. ${regNo}`, { x: 46.51, y: 742.60, size: idFontSize, font: fontHelv, color: idColor });

  // 2. Top-Right Dynamic QR Code (below "Regd. by National Institute For Transforming India")
  try {
    const domain = resolveAppDomain(customDomain);
    const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 220, errorCorrectionLevel: 'M' });
    const qrImg = await baseDoc.embedPng(qrBuf);
    page.drawImage(qrImg, {
      x: 508.0,
      y: 660.0,
      width: 55.0,
      height: 55.0
    });
  } catch (qrErr) {
    console.warn('QR code generation warning:', qrErr.message);
  }

  // 3. Static "Presented By / The Iconic Human Rights Educational Organisation / Registered by..." block
  const brandBlue = rgb(19 / 255, 87 / 255, 132 / 255); // #135784 matching template blue ink
  const maroonColor = rgb(119 / 255, 16 / 255, 3 / 255); // #771003 dark maroon burgundy
  const drawCentered = (txt, yPos, size, font, color) => {
    const tw = font.widthOfTextAtSize(txt, size);
    page.drawText(txt, { x: (pW - tw) / 2, y: yPos, size, font, color });
  };
  drawCentered('Presented By', 536.0, 9.0, fontTimes, brandBlue);
  drawCentered('The Iconic Human Rights Educational Organisation', 523.0, 12.0, fontTimesBold, brandBlue);
  drawCentered('Registered by Ministry of Corporate Affairs, Government of India', 512.0, 8.8, fontTimes, brandBlue);

  // 4. Significantly Enlarged Recipient Photo inside rounded gold frame (#754805)
  await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['rashtriya-padma-shree-samman']);

  // 5. Bold Italic Award Category Tagline directly below Photo (+20% size, #135784 dark blue)
  const rawCategory = String(studentData.category || studentData.awardSubject || 'Excellence in Consciousness & Human Transformation')
    .trim().replace(/^\(+/, '').replace(/\)+$/, '').trim() || 'Excellence in Consciousness & Human Transformation';
  const taglineText = `(${rawCategory})`;
  let tagSize = 14.8;
  while (tagSize > 9.5 && fontTimesBoldItalic.widthOfTextAtSize(taglineText, tagSize) > 460) {
    tagSize -= 0.25;
  }
  drawCentered(taglineText, 374.5, tagSize, fontTimesBoldItalic, brandBlue);

  // 6. Enlarged Prominent Dynamic Recipient Name above Gold Divider (+27% size, bold dark maroon)
  const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
  let nameSize = 30.5;
  while (nameSize > 13.0 && fontTimesBold.widthOfTextAtSize(nameStr, nameSize) > 430) {
    nameSize -= 0.5;
  }
  drawCentered(nameStr, 344.0, nameSize, fontTimesBold, maroonColor);

  // 7. Bold Readable Recognition Paragraph below Gold Fleur-de-lis Divider (+32% size, bold serif dark blue, auto word-wrap)
  const recFullText = 'In recognition of your distinguished contribution to your field, marked by exceptional excellence, professional expertise, dedicated service and a steadfast commitment to creating meaningful and lasting impact.';
  const recSize = 15.2;
  const recWords = recFullText.split(/\s+/);
  const recLines = [];
  let currentLine = '';
  for (const w of recWords) {
    const candidate = currentLine ? `${currentLine} ${w}` : w;
    if (fontTimesBold.widthOfTextAtSize(candidate, recSize) <= 450) {
      currentLine = candidate;
    } else {
      if (currentLine) recLines.push(currentLine);
      currentLine = w;
    }
  }
  if (currentLine) recLines.push(currentLine);

  const recStartY = 293.0;
  const recStep = recLines.length > 4 ? 17.5 : 19.5;
  recLines.forEach((line, idx) => {
    drawCentered(line, recStartY - idx * recStep, recSize, fontTimesBold, brandBlue);
  });

  // 8. Bold Congratulations Paragraph with darker maroon title emphasis (+28-33% size)
  const darkMaroon = rgb(92 / 255, 9 / 255, 2 / 255); // #5C0902 darker maroon for Samman emphasis
  const congratsBaseY = Math.min(209.0, (recStartY - (recLines.length - 1) * recStep) - 24.5);
  drawCentered('Congratulations on receiving the', congratsBaseY, 14.0, fontTimesBold, brandBlue);
  drawCentered('Rashtriya Padma Shree Samman', congratsBaseY - 20.0, 16.2, fontTimesBold, darkMaroon);
  const congratsLine = `for ${rawCategory}.`;
  let congratsSize = 14.0;
  while (congratsSize > 9.0 && fontTimesBold.widthOfTextAtSize(congratsLine, congratsSize) > 460) {
    congratsSize -= 0.25;
  }
  drawCentered(congratsLine, congratsBaseY - 39.0, congratsSize, fontTimesBold, brandBlue);

  // 9. Prominent Bold Dynamic Date of Issue above lower gold lotus divider (+30% size, dark readable ink)
  const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
  const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
  const dateStr = `Date of Issue: ${dateFormatted}`;
  const dateColor = rgb(43 / 255, 33 / 255, 17 / 255); // #2B2111 dark warm sepia-charcoal
  drawCentered(dateStr, 148.5, 14.0, fontTimesBold, dateColor);
};

// ── 4b. Render Rashtriya Gaurav Ratan Samman ──────────────────────────────
const renderRashtriyaGauravRatan = async (baseDoc, page, studentData, customDomain) => {
  const { width: pW } = page.getSize();
  const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);
  const fontHelvBold = await baseDoc.embedFont(StandardFonts.HelveticaBold);
  const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);

  const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
  const licenceNo = studentData.licence_no || '176566';
  const regNo = studentData.reg_no || '459383';

  // Format serial number: e.g. 459383/IHREO0223
  let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0223';
  let formattedSlNo = String(rawSlNo).trim();
  if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
    formattedSlNo = `459383/${formattedSlNo}`;
  }

  // Certificate number for QR code verification
  const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0223').replace(/WCAEO/gi, 'IHREO');

  // 1. Top Left 4 Lines (exact vector coordinates from reference PDF)
  const fontSize = 9.0;
  const textColor = rgb(0.07, 0.07, 0.07);

  page.drawText(`CIN No. - ${cinNo}`, { x: 72.34, y: 761.23, size: fontSize, font: fontHelv, color: textColor });
  page.drawText(`License No. - ${licenceNo}`, { x: 72.34, y: 748.63, size: fontSize, font: fontHelv, color: textColor });
  page.drawText(`Sl. No. - ${formattedSlNo}`, { x: 72.34, y: 736.02, size: fontSize, font: fontHelvBold, color: textColor });
  page.drawText(`Reg No. ${regNo}`, { x: 72.34, y: 723.42, size: fontSize, font: fontHelvBold, color: textColor });

  // 2. Right-side Dynamic QR Code (x: 465.71, y: 714.06, width: 57.25, height: 57.25)
  try {
    const domain = resolveAppDomain(customDomain);
    const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 220, errorCorrectionLevel: 'M' });
    const qrImg = await baseDoc.embedPng(qrBuf);
    page.drawImage(qrImg, {
      x: 465.71,
      y: 714.06,
      width: 57.25,
      height: 57.25
    });
  } catch (qrErr) {
    console.warn('QR code generation warning:', qrErr.message);
  }

  // 3. Recipient Photo inside original rounded frame (no outer border)
  await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['rashtriya-gaurav-ratan-samman']);

  // 4. Recipient Name: Centered horizontally at pW / 2 = 297.64, y: 390.70
  // Font: Times-Bold, size: 20 pt (scaled down if longer than 300 pt), color: white (#ffffff)
  const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
  let nameSize = 20.0;
  while (nameSize > 10.0 && fontTimesBold.widthOfTextAtSize(nameStr, nameSize) > 300) {
    nameSize -= 0.5;
  }
  const nameW = fontTimesBold.widthOfTextAtSize(nameStr, nameSize);
  page.drawText(nameStr, {
    x: (pW - nameW) / 2,
    y: 390.70,
    size: nameSize,
    font: fontTimesBold,
    color: rgb(1, 1, 1)
  });

  // 5. Dynamic Category / Award Subject
  // Formatted as: `(in ${cleanCategory}).`
  // Centered horizontally at pW / 2 = 297.64, baseline y: 265.60
  // Color: dark brown (#4d220e / rgb(0.30, 0.13, 0.05))
  // Font: Times-Bold, size: 13.5 pt (auto-scale down for long names)
  let rawCat = studentData.category || studentData.awardSubject || studentData.award_subject || studentData.subject || 'Social Work';
  let cleanCat = String(rawCat).trim();
  cleanCat = cleanCat.replace(/^\(+/, '').replace(/\)+$/, '').replace(/\.+$/, '').trim();
  if (cleanCat.toLowerCase().startsWith('in ')) {
    cleanCat = cleanCat.slice(3).trim();
  }
  if (!cleanCat) cleanCat = 'Social Work';
  const catStr = `(in ${cleanCat}).`;

  let catSize = 13.5;
  while (catSize > 8.0 && fontTimesBold.widthOfTextAtSize(catStr, catSize) > 320) {
    catSize -= 0.25;
  }
  const catW = fontTimesBold.widthOfTextAtSize(catStr, catSize);
  page.drawText(catStr, {
    x: (pW - catW) / 2,
    y: 265.60,
    size: catSize,
    font: fontTimesBold,
    color: rgb(0.30, 0.13, 0.05)
  });

  // 6. Date of Issue: "Date of Issue : DD-MM-YYYY"
  // Font: Times-Bold, size: 12 pt, centered horizontally at pW / 2, baseline y = 181.50
  const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
  const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
  const dateStr = `Date of Issue : ${dateFormatted}`;
  const dateW = fontTimesBold.widthOfTextAtSize(dateStr, 12.0);
  page.drawText(dateStr, {
    x: (pW - dateW) / 2,
    y: 181.50,
    size: 12.0,
    font: fontTimesBold,
    color: rgb(0.09, 0.11, 0.20)
  });
};

// ── 4c. Render Indian Scientist Award ───────────────────────────────────────
const renderIndianScientistAward = async (baseDoc, page, studentData, customDomain) => {
  const { width: pW } = page.getSize();
  const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);
  const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontTimesBoldItalic = await baseDoc.embedFont(StandardFonts.TimesRomanBoldItalic);

  const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
  const licenceNo = studentData.licence_no || '176566';
  const regNo = studentData.reg_no || '459383';

  let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO027';
  let formattedSlNo = String(rawSlNo).trim();
  if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
    formattedSlNo = `459383/${formattedSlNo}`;
  }

  const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0027').replace(/WCAEO/gi, 'IHREO');

  // 1. Top Left 4 Lines (reference page: 595.28 x 856.13 pt)
  const idFontSize = 10.0;
  const idColor = rgb(0.07, 0.09, 0.15);
  const idX = 74.41;

  page.drawText(`CIN NO:- ${cinNo}`, { x: idX, y: 799.28, size: idFontSize, font: fontHelv, color: idColor });
  page.drawText(`Licence No:- ${licenceNo}`, { x: idX, y: 786.74, size: idFontSize, font: fontHelv, color: idColor });
  page.drawText(`Sl. No. ${formattedSlNo}`, { x: idX, y: 774.20, size: idFontSize, font: fontHelv, color: idColor });
  page.drawText(`Reg No. ${regNo}`, { x: idX, y: 761.65, size: idFontSize, font: fontHelv, color: idColor });

  // 2. Top-Right Dynamic QR Code (x: 468.20, y: 744.93, size: 61.03 pt)
  try {
    const domain = resolveAppDomain(customDomain);
    const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 240, errorCorrectionLevel: 'M' });
    const qrImg = await baseDoc.embedPng(qrBuf);
    page.drawImage(qrImg, {
      x: 468.20,
      y: 744.93,
      width: 61.03,
      height: 61.03
    });
  } catch (qrErr) {
    console.warn('QR code generation warning:', qrErr.message);
  }

  // 3. Recipient Photo inside original rounded gold frame (no extra border, preserves background gold frame)
  await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['indian-scientist-award']);

  // 4. Recipient Full Name: centered directly below photo frame & above decorative gold underline
  const darkNavy = rgb(0.09, 0.09, 0.14); // #171723
  const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
  let nameSize = 17.5;
  while (nameSize > 10.0 && fontTimesBold.widthOfTextAtSize(nameStr, nameSize) > 248) {
    nameSize -= 0.5;
  }
  const nameW = fontTimesBold.widthOfTextAtSize(nameStr, nameSize);
  page.drawText(nameStr, {
    x: (pW - nameW) / 2,
    y: 329.83,
    size: nameSize,
    font: fontTimesBold,
    color: darkNavy
  });

  // 5. Dynamic Award Category (red bold italic, centered in lower-middle gap)
  let rawCat = studentData.category || studentData.awardSubject || studentData.award_subject || studentData.subject || 'Science & Research';
  let cleanCat = String(rawCat).trim();
  if (!cleanCat) cleanCat = 'Science & Research';
  let catSize = 13.5;
  while (catSize > 8.5 && fontTimesBoldItalic.widthOfTextAtSize(cleanCat, catSize) > 340) {
    catSize -= 0.25;
  }
  const catW = fontTimesBoldItalic.widthOfTextAtSize(cleanCat, catSize);
  page.drawText(cleanCat, {
    x: (pW - catW) / 2,
    y: 175.94,
    size: catSize,
    font: fontTimesBoldItalic,
    color: rgb(0.88, 0.10, 0.15) // #e11926
  });

  // 6. Date of Issue: "Date of Issue : DD-MM-YYYY" (bottom-center above MCA/MSME logos)
  const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
  const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
  const dateStr = `Date of Issue : ${dateFormatted}`;
  const dateW = fontHelv.widthOfTextAtSize(dateStr, 10.0);
  page.drawText(dateStr, {
    x: (pW - dateW) / 2,
    y: 129.59,
    size: 10.0,
    font: fontHelv,
    color: darkNavy
  });
};

// ── 5. Render International Business Excellence Award ─────────────────────────
const renderInternationalBusinessExcellence = async (baseDoc, page, studentData, customDomain) => {
  const { width: pW } = page.getSize();
  const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);
  const fontHelvBold = await baseDoc.embedFont(StandardFonts.HelveticaBold);
  const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontTimesBoldItalic = await baseDoc.embedFont(StandardFonts.TimesRomanBoldItalic);

  const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
  const licenceNo = studentData.licence_no || '176566';
  const regNo = studentData.reg_no || '459383';

  // Format serial number: e.g. 459383/IHREO028
  let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO028';
  let formattedSlNo = String(rawSlNo).trim();
  if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
    formattedSlNo = `459383/${formattedSlNo}`;
  }

  // Certificate number for QR code verification
  const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0028').replace(/WCAEO/gi, 'IHREO');

  // 1. Top Left 4 Lines (exact vector coordinates from reference PDF)
  const fontSize = 8.25;
  const textColor = rgb(0.12, 0.12, 0.12);
  const leftX = 82.00;

  page.drawText(`CIN NO:- ${cinNo}`, { x: leftX, y: 747.00, size: fontSize, font: fontHelv, color: textColor });
  page.drawText(`Licence No:- ${licenceNo}`, { x: leftX, y: 737.00, size: fontSize, font: fontHelv, color: textColor });
  page.drawText(`Sl. No. ${formattedSlNo}`, { x: leftX, y: 727.00, size: fontSize, font: fontHelv, color: textColor });
  page.drawText(`Reg No. ${regNo}`, { x: leftX, y: 717.00, size: fontSize, font: fontHelv, color: textColor });

  // 2. Right-side Dynamic QR Code (x: 462.21, y: 706.00, width: 54.00, height: 54.00)
  try {
    const domain = resolveAppDomain(customDomain);
    const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 220, errorCorrectionLevel: 'M' });
    const qrImg = await baseDoc.embedPng(qrBuf);
    page.drawImage(qrImg, {
      x: 462.21,
      y: 706.00,
      width: 54.00,
      height: 54.00
    });
  } catch (qrErr) {
    console.warn('QR code generation warning:', qrErr.message);
  }

  // 3. Recipient Photo inside original rounded frame (no outer border, clean clip)
  await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['international-business-excellence-award']);

  // 4. Recipient Name: Italic serif, dark brown (#4d220e / rgb(0.30, 0.13, 0.05))
  // Baseline y: 388.50, centered at 297.64 while clamped between x: 185 and 485 over the gold underline
  const nameColor = rgb(0.30, 0.13, 0.05);
  const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
  let nameSize = 23.0;
  const maxNameW = 260;
  while (nameSize > 10.0 && fontTimesBoldItalic.widthOfTextAtSize(nameStr, nameSize) > maxNameW) {
    nameSize -= 0.5;
  }
  const nameW = fontTimesBoldItalic.widthOfTextAtSize(nameStr, nameSize);
  let nameX = 297.64 - (nameW / 2);
  if (nameX < 185) {
    nameX = 185;
  }
  if (nameX + nameW > 485) {
    nameX = 485 - nameW;
  }
  page.drawText(nameStr, {
    x: nameX,
    y: 388.50,
    size: nameSize,
    font: fontTimesBoldItalic,
    color: nameColor
  });

  // 5. Dynamic Category / Award Subject
  // Centered horizontally at pW / 2 = 297.64, baseline y: 251.50
  // Color: dark brown (#4d220e / rgb(0.30, 0.13, 0.05)), Font: Times-Bold, size: 16.0 pt
  let rawCat = studentData.category || studentData.awardSubject || studentData.award_subject || studentData.subject || 'International Business & Entrepreneurship';
  let cleanCat = String(rawCat).trim();
  cleanCat = cleanCat.replace(/^[(\s]+/, '').replace(/[).\s]+$/, '').trim();
  if (!cleanCat) cleanCat = 'International Business & Entrepreneurship';
  const catDisplay = cleanCat.endsWith(',') ? cleanCat : `${cleanCat},`;

  let catSize = 16.0;
  while (catSize > 9.0 && fontTimesBold.widthOfTextAtSize(catDisplay, catSize) > 420) {
    catSize -= 0.5;
  }
  const catW = fontTimesBold.widthOfTextAtSize(catDisplay, catSize);
  page.drawText(catDisplay, {
    x: (pW - catW) / 2,
    y: 251.50,
    size: catSize,
    font: fontTimesBold,
    color: nameColor
  });

  // 6. Date of Issue: "Date of Issue : DD/MM/YY"
  // Centered horizontally at pW / 2 = 297.64, baseline y: 125.00
  const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
  const dateFormatted = formatIssueDate(rawDate, 'DD/MM/YY');
  const dateStr = `Date of Issue : ${dateFormatted}`;
  const dateW = fontTimesBold.widthOfTextAtSize(dateStr, 9.5);
  page.drawText(dateStr, {
    x: (pW - dateW) / 2,
    y: 125.00,
    size: 9.5,
    font: fontTimesBold,
    color: nameColor
  });
};

// ── 5. Render Bhartiya Gaurav Ratan Samman ────────────────────────────────
const renderBhartiyaGauravRatan = async (baseDoc, page, studentData, customDomain) => {
  const { width: pW } = page.getSize();
  const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);
  const fontHelvBold = await baseDoc.embedFont(StandardFonts.HelveticaBold);
  const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);

  const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
  const licenceNo = studentData.licence_no || '176566';
  const regNo = studentData.reg_no || '459383';

  // Format serial number: e.g. 459383/IHREO0223
  let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0223';
  let formattedSlNo = String(rawSlNo).trim();
  if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
    formattedSlNo = `459383/${formattedSlNo}`;
  }

  // Certificate number for QR code verification
  const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0223').replace(/WCAEO/gi, 'IHREO');

  // 1. Top Left 4 Lines (exact vector coordinates from reference PDF)
  const fontSize = 9.0;
  const textColor = rgb(0.08, 0.08, 0.08);

  page.drawText(`CIN NO:- ${cinNo}`, { x: 86.40, y: 753.00, size: fontSize, font: fontHelv, color: textColor });
  page.drawText(`Licence No:- ${licenceNo}`, { x: 86.40, y: 743.00, size: fontSize, font: fontHelv, color: textColor });
  page.drawText(`Sl. No. ${formattedSlNo}`, { x: 86.40, y: 733.00, size: fontSize, font: fontHelvBold, color: textColor });
  page.drawText(`Reg No. ${regNo}`, { x: 86.40, y: 723.00, size: fontSize, font: fontHelvBold, color: textColor });

  // 2. Right-side Dynamic QR Code (x: 451.06, y: 703.62, width: 56.64, height: 56.64)
  try {
    const domain = resolveAppDomain(customDomain);
    const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 220, errorCorrectionLevel: 'M' });
    const qrImg = await baseDoc.embedPng(qrBuf);
    page.drawImage(qrImg, {
      x: 451.06,
      y: 703.62,
      width: 56.64,
      height: 56.64
    });
  } catch (qrErr) {
    console.warn('QR code generation warning:', qrErr.message);
  }

  // 3. Recipient Photo inside original rounded rectangular frame
  await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['bhartiya-gaurav-ratan-samman']);

  // 4. Recipient Name: Centered horizontally at pW / 2 = 298.61, y: 224.50
  // Font: Times-Bold, size: 21 pt (scaled down if longer than 280 pt), color: black (#000000)
  const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
  let nameSize = 21.0;
  while (nameSize > 10.0 && fontTimesBold.widthOfTextAtSize(nameStr, nameSize) > 280) {
    nameSize -= 0.5;
  }
  const nameW = fontTimesBold.widthOfTextAtSize(nameStr, nameSize);
  page.drawText(nameStr, {
    x: (pW - nameW) / 2,
    y: 224.50,
    size: nameSize,
    font: fontTimesBold,
    color: rgb(0, 0, 0)
  });

  // 5. Date of Issue: "Date of Issue : DD-MM-YYYY"
  // Font: Helvetica regular, size: 10.75 pt, centered at x = 286.36, baseline y = 130.00
  const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
  const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
  const dateStr = `Date of Issue : ${dateFormatted}`;
  const dateW = fontHelv.widthOfTextAtSize(dateStr, 10.75);
  page.drawText(dateStr, {
    x: 286.36 - dateW / 2,
    y: 130.00,
    size: 10.75,
    font: fontHelv,
    color: rgb(0.12, 0.12, 0.12)
  });
};

// ── Word-wrap & Justification Helper for Letter Templates ───────────────────
const wrapWordsToLines = (text, maxWidth, measureFn) => {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = [];
  for (const word of words) {
    const candidate = [...current, word].join(' ');
    if (current.length > 0 && measureFn(candidate) > maxWidth) {
      lines.push(current);
      current = [word];
    } else {
      current.push(word);
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
};

// ── 6. Render IHREO Honorary Doctorate Selection Letter 2027 (A4 Portrait) ───
const renderHonoraryDoctorateSelectionLetter = async (baseDoc, page, studentData) => {
  const { width: pW, height: pH } = page.getSize();
  const fontTimes = await baseDoc.embedFont(StandardFonts.TimesRoman);
  const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontTimesItalic = await baseDoc.embedFont(StandardFonts.TimesRomanItalic);
  const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);
  const fontHelvOblique = await baseDoc.embedFont(StandardFonts.HelveticaOblique);

  const black = rgb(0, 0, 0);
  const subjectRed = rgb(155 / 255, 0, 0); // #9B0000
  const placeholderGray = rgb(120 / 255, 120 / 255, 120 / 255); // #787878

  const leftX = 41.75;
  const rightX = pW - 41.75;
  const maxW = rightX - leftX; // 511.78 pt
  let curY = pH - 147.60; // top margin 2952 twips = 147.60 pt -> 694.29 pt

  // Dynamic values from student form / database (never hardcoded)
  const refSerialNo = String(studentData.refno || studentData.serial_no || '').trim();
  const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
  const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
  const fullName = String(studentData.fullName || studentData.full_name || '').trim();
  const address = String(studentData.address || '').trim();
  const category = String(studentData.category || studentData.awardSubject || studentData.award_subject || '').trim() || 'your respective field';

  // 1. Date and Ref. No.
  page.drawText(`Date: ${dateFormatted}`, { x: leftX, y: curY, size: 10.0, font: fontTimes, color: black });
  curY -= 13.5;
  page.drawText(`Ref. No.: ${refSerialNo}`, { x: leftX, y: curY, size: 10.0, font: fontTimes, color: black });
  curY -= 17;

  // 2. To, [Recipient's Full Name] (+ optional Address if entered)
  page.drawText('To,', { x: leftX, y: curY, size: 11.0, font: fontTimes, color: black });
  curY -= 13.5;
  page.drawText(fullName, { x: leftX, y: curY, size: 11.5, font: fontTimesBold, color: black });
  curY -= 13.5;

  if (address) {
    const addrParagraphs = address.split(/\r?\n/);
    for (const ap of addrParagraphs) {
      const addrLines = wrapWordsToLines(ap, maxW, (s) => fontTimes.widthOfTextAtSize(s, 10.0));
      for (const words of addrLines) {
        page.drawText(words.join(' '), { x: leftX, y: curY, size: 10.0, font: fontTimes, color: black });
        curY -= 12;
      }
    }
    curY -= 6;
  } else {
    curY -= 6;
  }

  // 3. Subject heading: dark red, bold, underlined, centered
  const subjectText = 'SUBJECT: OFFICIAL SELECTION & INVITATION FOR HONORARY DOCTORATE AWARD \u2013 2027';
  let subjSize = 11.25;
  while (subjSize > 8.5 && fontTimesBold.widthOfTextAtSize(subjectText, subjSize) > maxW - 14) {
    subjSize -= 0.25;
  }
  const subjW = fontTimesBold.widthOfTextAtSize(subjectText, subjSize);
  const subjX = (pW - subjW) / 2;
  page.drawText(subjectText, { x: subjX, y: curY, size: subjSize, font: fontTimesBold, color: subjectRed });
  page.drawLine({
    start: { x: subjX, y: curY - 2.0 },
    end: { x: subjX + subjW, y: curY - 2.0 },
    thickness: 0.9,
    color: subjectRed
  });
  curY -= 20;

  // 4. Dear [Recipient's Name], + Greetings
  page.drawText(`Dear ${fullName},`, { x: leftX, y: curY, size: 11.0, font: fontTimesBold, color: black });
  curY -= 15.5;
  page.drawText('Greetings from Iconic Human Rights & Educational Organization (IHREO)!', {
    x: leftX, y: curY, size: 11.0, font: fontTimesBold, color: black
  });
  curY -= 16;

  // 5. Helper to draw a justified paragraph
  const bodyFontSize = 10.85;
  const bodyLineH = 13.5;
  const bodyParaGap = 6.5;
  const spaceW = fontTimes.widthOfTextAtSize(' ', bodyFontSize);

  const drawJustifiedPara = (para) => {
    const lines = wrapWordsToLines(para, maxW, (s) => fontTimes.widthOfTextAtSize(s, bodyFontSize));
    lines.forEach((words, idx) => {
      const isLastLine = idx === lines.length - 1;
      if (isLastLine || words.length <= 1) {
        page.drawText(words.join(' '), { x: leftX, y: curY, size: bodyFontSize, font: fontTimes, color: black });
      } else {
        const wordsW = words.reduce((acc, w) => acc + fontTimes.widthOfTextAtSize(w, bodyFontSize), 0);
        const gap = Math.max(spaceW, (maxW - wordsW) / (words.length - 1));
        let cx = leftX;
        for (const word of words) {
          page.drawText(word, { x: cx, y: curY, size: bodyFontSize, font: fontTimes, color: black });
          cx += fontTimes.widthOfTextAtSize(word, bodyFontSize) + gap;
        }
      }
      curY -= bodyLineH;
    });
    curY -= bodyParaGap;
  };

  drawJustifiedPara('We are pleased to officially inform you that, following a review of your professional profile, achievements, experience and valuable contributions to society, you have been selected as a distinguished recipient of the Honorary Doctorate Award \u2013 2027, presented by Iconic Human Rights & Educational Organization (IHREO).');
  drawJustifiedPara(`This recognition acknowledges your dedication, professional excellence and significant contributions in the field of ${category}.`);
  drawJustifiedPara('Your achievements reflect your commitment to excellence, leadership and positive social impact. Through this recognition, IHREO aims to appreciate and honour individuals whose work inspires others and contributes meaningfully to society.');

  // 6. AWARD CEREMONY DETAILS
  page.drawText('AWARD CEREMONY DETAILS', { x: leftX, y: curY, size: 11.0, font: fontTimesBold, color: black });
  curY -= 14.5;

  const ceremonyRows = [
    ['Award: ', 'Honorary Doctorate Award \u2013 2027'],
    ['Date: ', '21st February 2027'],
    ['Venue: ', 'New Delhi, India'],
    ['Organizing Organization: ', 'Iconic Human Rights & Educational Organization (IHREO)']
  ];
  for (const [lbl, val] of ceremonyRows) {
    const lblW = fontTimesBold.widthOfTextAtSize(lbl, bodyFontSize);
    page.drawText(lbl, { x: leftX, y: curY, size: bodyFontSize, font: fontTimesBold, color: black });
    page.drawText(val, { x: leftX + lblW, y: curY, size: bodyFontSize, font: fontTimes, color: black });
    curY -= 13.5;
  }
  curY -= 6.5;

  drawJustifiedPara('You are cordially invited to grace this prestigious occasion and receive your recognition in the presence of distinguished dignitaries and eminent personalities.');
  drawJustifiedPara('Please accept our heartfelt congratulations on your selection. We look forward to welcoming you to this special occasion and wish you continued success and excellence in all your future endeavours.');

  // 7. Closing block
  page.drawText('With warm regards,', { x: leftX, y: curY, size: 11.0, font: fontTimes, color: black });
  curY -= 14;
  page.drawText('ICONIC HUMAN RIGHTS & EDUCATIONAL ORGANIZATION (IHREO)', {
    x: leftX, y: curY, size: 11.0, font: fontTimesBold, color: black
  });
  curY -= 13.5;
  page.drawText('Recognizing Excellence, Inspiring Change.', {
    x: leftX, y: curY, size: 10.0, font: fontTimesItalic, color: black
  });
  curY -= 18;

  // 8. Lower-right Signature Block (ensure it never collides with tagline above or footer line at y = 70)
  const sigImgPath = findTemplateFile('authorised-signatory', ['.png', '.jpg']) || findTemplateFile('authority-signature', ['.png', '.jpg']);
  const drawRightText = (txt, yPos, size, font, color) => {
    const tw = font.widthOfTextAtSize(txt, size);
    page.drawText(txt, { x: rightX - tw, y: yPos, size, font, color });
  };
  const underlineTxt = '____________________________';
  const underlineW = fontTimes.widthOfTextAtSize(underlineTxt, 8.5);
  const sigCenterX = rightX - underlineW / 2;

  if (sigImgPath && fs.existsSync(sigImgPath)) {
    const sigBuf = fs.readFileSync(sigImgPath);
    const sigEmbedded = await embedImageBuffer(baseDoc, sigBuf);
    if (sigEmbedded) {
      const sigTopY = curY + 8; // 10pt below 'Recognizing Excellence, Inspiring Change.' baseline
      const targetH = Math.max(36, Math.min(72, sigTopY - 114));
      const targetW = (sigEmbedded.width / sigEmbedded.height) * targetH;
      const sigBottomY = sigTopY - targetH;
      page.drawImage(sigEmbedded, {
        x: sigCenterX - targetW / 2,
        y: sigBottomY,
        width: targetW,
        height: targetH
      });
      curY = sigBottomY - 6;
    }
  } else {
    const placeholderTopY = Math.max(curY, 120);
    drawRightText('[APPROVED AUTHORITY SIGNATURE IMAGE]', placeholderTopY, 8.0, fontHelvOblique, placeholderGray);
    curY = placeholderTopY - 12;
  }

  drawRightText(underlineTxt, curY, 8.5, fontTimes, black);
  curY -= 12;
  drawRightText('Authorised Signatory', curY, 8.5, fontTimesBold, black);
  curY -= 11;
  drawRightText('IHREO', curY, 8.0, fontTimes, black);
};

// ── 6b. Render Certificate of Appreciation (A4 Landscape, Name only) ───────
const renderCertificateOfAppreciation = async (baseDoc, page, studentData) => {
  const fontTimes = await baseDoc.embedFont(StandardFonts.TimesRoman);

  // Recipient Name: Centered horizontally over the orange line at x = 430.42, baseline y = 327.13
  // Original size: 40.5 pt, color: dark black (#111827 / rgb(0.07, 0.09, 0.15))
  const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
  let nameSize = 40.5;
  // Orange line is width 450 pt (205.47 to 655.37). Max allowable name width ~440 pt
  while (nameSize > 18.0 && fontTimes.widthOfTextAtSize(nameStr, nameSize) > 440) {
    nameSize -= 0.5;
  }
  const nameW = fontTimes.widthOfTextAtSize(nameStr, nameSize);
  page.drawText(nameStr, {
    x: 430.42 - nameW / 2,
    y: 327.13,
    size: nameSize,
    font: fontTimes,
    color: rgb(0.07, 0.09, 0.15)
  });
  // STRICT REQUIREMENT: NO PHOTO, NO QR CODE, NO DATES OR IDENTIFICATION NUMBERS
};

// ── 6c. Render International Women Icon Award (A4 Portrait) ─────────────────
const renderInternationalWomenIconAward = async (baseDoc, page, studentData, customDomain) => {
  const { width: pW } = page.getSize();
  const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);
  const fontTimes = await baseDoc.embedFont(StandardFonts.TimesRoman);
  const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontTimesBoldItalic = await baseDoc.embedFont(StandardFonts.TimesRomanBoldItalic);

  const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
  const licenceNo = studentData.licence_no || '176566';
  const regNo = studentData.reg_no || '459383';

  let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0218';
  let formattedSlNo = String(rawSlNo).trim();
  if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
    formattedSlNo = `459383/${formattedSlNo}`;
  }
  const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0218').replace(/WCAEO/gi, 'IHREO');

  // 1. Top-Left 4 Identification Lines cleanly inside top/left ornamental borders
  const idSize = 8.8;
  const idColor = rgb(0.08, 0.08, 0.08);
  page.drawText(`CIN NO:- ${cinNo}`, { x: 68.0, y: 767.0, size: idSize, font: fontHelv, color: idColor });
  page.drawText(`Licence No:- ${licenceNo}`, { x: 68.0, y: 756.0, size: idSize, font: fontHelv, color: idColor });
  page.drawText(`Sl. No. ${formattedSlNo}`, { x: 68.0, y: 745.0, size: idSize, font: fontHelv, color: idColor });
  page.drawText(`Reg No. ${regNo}`, { x: 68.0, y: 734.0, size: idSize, font: fontHelv, color: idColor });

  // 2. Top-Right Dynamic QR Code linking to existing verification URL
  try {
    const domain = resolveAppDomain(customDomain);
    const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 220, errorCorrectionLevel: 'M' });
    const qrImg = await baseDoc.embedPng(qrBuf);
    page.drawImage(qrImg, {
      x: 468.0,
      y: 716.0,
      width: 56.0,
      height: 56.0
    });
  } catch (qrErr) {
    console.warn('Women Icon QR code warning:', qrErr.message);
  }

  // 3. Recipient Photo cropped into exact inner circular gold frame
  await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['international-women-icon-award']);

  // 4. Dynamic Recipient Name (centered over gold underline at y = 371.1 pt, burgundy bold italic serif)
  const maroonColor = rgb(0.3529, 0.0784, 0.1490); // #5A1426
  const goldColor = rgb(0.6039, 0.4549, 0.1255); // #9A7420
  const bodyBrown = rgb(0.1686, 0.1373, 0.1255); // #2B2320

  const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
  let nameSize = 27.0;
  while (nameSize > 12.0 && fontTimesBoldItalic.widthOfTextAtSize(nameStr, nameSize) > 280) {
    nameSize -= 0.5;
  }
  const nameW = fontTimesBoldItalic.widthOfTextAtSize(nameStr, nameSize);
  page.drawText(nameStr, {
    x: (pW - nameW) / 2,
    y: 371.1,
    size: nameSize,
    font: fontTimesBoldItalic,
    color: maroonColor
  });

  // 5. Dynamic Award Category in BOTH places ("Award Category: ..." & "in the field of ....")
  const rawCat = String(studentData.category || studentData.awardSubject || studentData.award_subject || 'Women Leadership').trim() || 'Women Leadership';

  const catHeadline = `Award Category: ${rawCat}`;
  let catHeadlineSize = 13.5;
  while (catHeadlineSize > 8.5 && fontTimesBold.widthOfTextAtSize(catHeadline, catHeadlineSize) > 430) {
    catHeadlineSize -= 0.25;
  }
  const chW = fontTimesBold.widthOfTextAtSize(catHeadline, catHeadlineSize);
  page.drawText(catHeadline, {
    x: (pW - chW) / 2,
    y: 336.6,
    size: catHeadlineSize,
    font: fontTimesBold,
    color: goldColor
  });

  const fieldLine = `in the field of ${rawCat}.`;
  let fieldSize = 12.37;
  while (fieldSize > 8.5 && fontTimes.widthOfTextAtSize(fieldLine, fieldSize) > 430) {
    fieldSize -= 0.25;
  }
  const flW = fontTimes.widthOfTextAtSize(fieldLine, fieldSize);
  page.drawText(fieldLine, {
    x: (pW - flW) / 2,
    y: 282.63,
    size: fieldSize,
    font: fontTimes,
    color: bodyBrown
  });

  // 6. Dynamic Date of Issue & Certificate No. centered cleanly at y = 140.0 pt
  const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
  const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
  const footerMeta = `Date of Issue: ${dateFormatted} | Certificate No.: ${cleanCertNo}`;
  let metaSize = 10.5;
  while (metaSize > 7.5 && fontTimes.widthOfTextAtSize(footerMeta, metaSize) > 430) {
    metaSize -= 0.25;
  }
  const metaW = fontTimes.widthOfTextAtSize(footerMeta, metaSize);
  page.drawText(footerMeta, {
    x: (pW - metaW) / 2,
    y: 140.0,
    size: metaSize,
    font: fontTimes,
    color: bodyBrown
  });
};

// ── 6d. Render Bhartiya Padma Bhushan Samman (New A4 Portrait Design) ───────
const renderBhartiyaPadmaBhushanNew = async (baseDoc, page, studentData, customDomain) => {
  const { width: pW } = page.getSize();
  const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);
  const fontTimes = await baseDoc.embedFont(StandardFonts.TimesRoman);
  const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontTimesBoldItalic = await baseDoc.embedFont(StandardFonts.TimesRomanBoldItalic);

  const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
  const licenceNo = studentData.licence_no || '176566';
  const regNo = studentData.reg_no || '459383';

  let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0218';
  let formattedSlNo = String(rawSlNo).trim();
  if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
    formattedSlNo = `459383/${formattedSlNo}`;
  }
  const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0218').replace(/WCAEO/gi, 'IHREO');

  // 1. Top-Left 4 Identification Lines cleanly clear of corner flourishes & swirl column
  const idSize = 8.8;
  const idColor = rgb(0.08, 0.08, 0.08);
  page.drawText(`CIN NO:- ${cinNo}`, { x: 74.0, y: 772.0, size: idSize, font: fontHelv, color: idColor });
  page.drawText(`Licence No:- ${licenceNo}`, { x: 74.0, y: 761.0, size: idSize, font: fontHelv, color: idColor });
  page.drawText(`Sl. No. ${formattedSlNo}`, { x: 74.0, y: 750.0, size: idSize, font: fontHelv, color: idColor });
  page.drawText(`Reg No. ${regNo}`, { x: 74.0, y: 739.0, size: idSize, font: fontHelv, color: idColor });

  // 2. Top-Right Dynamic QR Code linking to existing verification URL
  try {
    const domain = resolveAppDomain(customDomain);
    const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
    const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 220, errorCorrectionLevel: 'M' });
    const qrImg = await baseDoc.embedPng(qrBuf);
    page.drawImage(qrImg, {
      x: 468.0,
      y: 720.0,
      width: 54.0,
      height: 54.0
    });
  } catch (qrErr) {
    console.warn('Bhushan New QR code warning:', qrErr.message);
  }

  // 3. Recipient Photo inside original rounded rectangular gold frame (#8F6A17)
  await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['bhartiya-padma-bhushan-samman-new']);

  // 4. Dynamic Recipient Name (centered above gold underline at y = 371.1 pt, burgundy script-serif)
  const maroonColor = rgb(0.4275, 0.0863, 0.1882); // #6D1630
  const goldColor = rgb(0.5608, 0.4157, 0.0902); // #8F6A17
  const bodyCharcoal = rgb(0.149, 0.149, 0.149); // #262626

  const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
  let nameSize = 27.0;
  while (nameSize > 12.0 && fontTimesBoldItalic.widthOfTextAtSize(nameStr, nameSize) > 280) {
    nameSize -= 0.5;
  }
  const nameW = fontTimesBoldItalic.widthOfTextAtSize(nameStr, nameSize);
  page.drawText(nameStr, {
    x: (pW - nameW) / 2,
    y: 371.1,
    size: nameSize,
    font: fontTimesBoldItalic,
    color: maroonColor
  });

  // 5. Dynamic Award Category in BOTH places ("Award Category: ..." & "nation in the field of ....")
  const rawCat = String(studentData.category || studentData.awardSubject || studentData.award_subject || 'Social Service & Leadership').trim() || 'Social Service & Leadership';

  const catHeadline = `Award Category: ${rawCat}`;
  let catHeadlineSize = 13.5;
  while (catHeadlineSize > 8.5 && fontTimesBold.widthOfTextAtSize(catHeadline, catHeadlineSize) > 420) {
    catHeadlineSize -= 0.25;
  }
  const chW = fontTimesBold.widthOfTextAtSize(catHeadline, catHeadlineSize);
  page.drawText(catHeadline, {
    x: (pW - chW) / 2,
    y: 338.1,
    size: catHeadlineSize,
    font: fontTimesBold,
    color: goldColor
  });

  const fieldLine = `nation in the field of ${rawCat}.`;
  let fieldSize = 13.12;
  while (fieldSize > 8.5 && fontTimes.widthOfTextAtSize(fieldLine, fieldSize) > 420) {
    fieldSize -= 0.25;
  }
  const flW = fontTimes.widthOfTextAtSize(fieldLine, fieldSize);
  page.drawText(fieldLine, {
    x: (pW - flW) / 2,
    y: 281.13,
    size: fieldSize,
    font: fontTimes,
    color: bodyCharcoal
  });

  // 6. Dynamic Date of Issue & Certificate No. centered cleanly above IHREO medallion
  const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
  const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
  const footerMeta = `Date of Issue: ${dateFormatted} | Certificate No.: ${cleanCertNo}`;
  let metaSize = 10.5;
  while (metaSize > 7.5 && fontTimes.widthOfTextAtSize(footerMeta, metaSize) > 420) {
    metaSize -= 0.25;
  }
  const metaW = fontTimes.widthOfTextAtSize(footerMeta, metaSize);
  page.drawText(footerMeta, {
    x: (pW - metaW) / 2,
    y: 131.19,
    size: metaSize,
    font: fontTimes,
    color: bodyCharcoal
  });
};

// ── Master Dispatcher: Render PDF ───────────────────────────────────────────
export const renderIhreDocPdf = async (studentData, templateId, customDomain) => {
  let pdfTemplatePath = findTemplateFile(templateId, ['.pdf', '.png']) || findTemplateFile('Doctorate IHREO', ['.pdf']);
  if (!pdfTemplatePath || !fs.existsSync(pdfTemplatePath)) {
    throw new Error(`Base PDF template not found for ${templateId}`);
  }

  const existingPdfBytes = fs.readFileSync(pdfTemplatePath);
  let baseDoc;

  if (pdfTemplatePath.endsWith('.png') || pdfTemplatePath.endsWith('.jpg')) {
    baseDoc = await PDFDocument.create();
    const imgBytes = fs.readFileSync(pdfTemplatePath);
    const embeddedImg = pdfTemplatePath.endsWith('.png') ? await baseDoc.embedPng(imgBytes) : await baseDoc.embedJpg(imgBytes);
    const page = baseDoc.addPage([embeddedImg.width, embeddedImg.height]);
    page.drawImage(embeddedImg, { x: 0, y: 0, width: embeddedImg.width, height: embeddedImg.height });
  } else {
    baseDoc = await PDFDocument.load(existingPdfBytes);
  }

  const page = baseDoc.getPage(0);
  const lower = String(templateId || '').toLowerCase();
  if (lower.includes('appreciation')) {
    await renderCertificateOfAppreciation(baseDoc, page, studentData);
  } else if (lower.includes('selection letter') || (lower.includes('doctorate') && lower.includes('letter'))) {
    await renderHonoraryDoctorateSelectionLetter(baseDoc, page, studentData);
  } else if (lower.includes('women') && lower.includes('icon')) {
    await renderInternationalWomenIconAward(baseDoc, page, studentData, customDomain);
  } else if (lower.includes('scientist')) {
    await renderIndianScientistAward(baseDoc, page, studentData, customDomain);
  } else if (lower.includes('international') || (lower.includes('business') && lower.includes('excellence'))) {
    await renderInternationalBusinessExcellence(baseDoc, page, studentData, customDomain);
  } else if (lower.includes('rashtriya') && (lower.includes('gaurav') || lower.includes('ratan'))) {
    await renderRashtriyaGauravRatan(baseDoc, page, studentData, customDomain);
  } else if (lower.includes('gaurav') || lower.includes('ratan')) {
    await renderBhartiyaGauravRatan(baseDoc, page, studentData, customDomain);
  } else if (lower.includes('shree') || (lower.includes('rashtriya') && lower.includes('padma'))) {
    await renderRashtriyaPadmaShree(baseDoc, page, studentData, customDomain);
  } else if (lower.includes('padma-bhushan-samman-new') || (lower.includes('bhushan') && (lower.includes('-new') || lower.includes('updated')))) {
    await renderBhartiyaPadmaBhushanNew(baseDoc, page, studentData, customDomain);
  } else if (lower.includes('padma')) {
    await renderPadmaBhushan(baseDoc, page, studentData, customDomain);
  } else if (lower.includes('arya') || lower.includes('samaj')) {
    await renderAryaBhushan(baseDoc, page, studentData, customDomain);
  } else {
    await renderDoctorateAward(baseDoc, page, studentData, customDomain);
  }
  await renderOfficialLogosOnPdfPage(baseDoc, page, templateId);
  return await baseDoc.save();
};

// ── Award Certificate Generator (PDF + PNG) ──────────────────────────────────
export const generateCertificate = async (studentData, templateId, customDomain) => {
  if (templateId === 'universal-id-card') {
    return await generateIdCard(studentData, customDomain);
  }
  if (templateId === 'universal-membership-certificate') {
    return await generateMembershipCert(studentData, customDomain);
  }

  if (!fs.existsSync(uploadsDir)) {
    try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch (e) {}
  }

  const rawCertNo = studentData.refno || studentData.registrationNumber || studentData.enrollmentNumber || 'CERT';
  const certNumber = String(rawCertNo).replace(/[\/\s:\\]/g, '_');
  const cleanId = String(templateId || 'Certificate').replace(/[^a-zA-Z0-9_-]/g, '_');
  const name = `${certNumber}-${cleanId}`;
  const pdfPath = path.join(uploadsDir, `${name}.pdf`);
  const pngPath = path.join(uploadsDir, `${name}.png`);
  let pdfBytes = null;

  try {
    pdfBytes = await renderIhreDocPdf(studentData, templateId, customDomain);
    fs.writeFileSync(pdfPath, pdfBytes);

    // Also generate PNG representation for instant web preview
    try {
      const isAppreciation = String(templateId || '').toLowerCase().includes('appreciation');
      const isSelectionLetter = !isAppreciation && (String(templateId || '').toLowerCase().includes('selection letter') || (String(templateId || '').toLowerCase().includes('doctorate') && String(templateId || '').toLowerCase().includes('letter')));
      const isWomenIcon = !isAppreciation && !isSelectionLetter && String(templateId || '').toLowerCase().includes('women') && String(templateId || '').toLowerCase().includes('icon');
      const isIndianScientist = !isAppreciation && !isSelectionLetter && !isWomenIcon && String(templateId || '').toLowerCase().includes('scientist');
      const isInternationalBusiness = !isAppreciation && !isSelectionLetter && !isWomenIcon && !isIndianScientist && (String(templateId || '').toLowerCase().includes('international') || (String(templateId || '').toLowerCase().includes('business') && String(templateId || '').toLowerCase().includes('excellence')));
      const isRashtriyaGaurav = !isAppreciation && !isSelectionLetter && !isWomenIcon && !isIndianScientist && !isInternationalBusiness && String(templateId || '').toLowerCase().includes('rashtriya') && (String(templateId || '').toLowerCase().includes('gaurav') || String(templateId || '').toLowerCase().includes('ratan'));
      const isGaurav = !isAppreciation && !isSelectionLetter && !isWomenIcon && !isIndianScientist && !isInternationalBusiness && !isRashtriyaGaurav && (String(templateId || '').toLowerCase().includes('gaurav') || String(templateId || '').toLowerCase().includes('ratan'));
      const isShree = !isAppreciation && !isSelectionLetter && !isWomenIcon && !isIndianScientist && !isInternationalBusiness && !isRashtriyaGaurav && !isGaurav && (String(templateId || '').toLowerCase().includes('shree') || (String(templateId || '').toLowerCase().includes('rashtriya') && String(templateId || '').toLowerCase().includes('padma')));
      const isBhushanNew = !isAppreciation && !isSelectionLetter && !isWomenIcon && !isIndianScientist && !isInternationalBusiness && !isRashtriyaGaurav && !isGaurav && !isShree && (String(templateId || '').toLowerCase().includes('padma-bhushan-samman-new') || (String(templateId || '').toLowerCase().includes('bhushan') && (String(templateId || '').toLowerCase().includes('-new') || String(templateId || '').toLowerCase().includes('updated'))));
      const isPadma = !isAppreciation && !isSelectionLetter && !isWomenIcon && !isIndianScientist && !isInternationalBusiness && !isRashtriyaGaurav && !isGaurav && !isShree && !isBhushanNew && String(templateId || '').toLowerCase().includes('padma');
      const isArya = !isAppreciation && !isSelectionLetter && !isWomenIcon && !isIndianScientist && !isInternationalBusiness && !isRashtriyaGaurav && !isGaurav && (String(templateId || '').toLowerCase().includes('arya') || String(templateId || '').toLowerCase().includes('samaj'));
      const basePngPath = findTemplateFile(templateId, ['.png']) || (isAppreciation ? findTemplateFile('Certificate of Appreciation', ['.png']) : (isSelectionLetter ? findTemplateFile('IHREO Honorary Doctorate Selection Letter 2027', ['.png']) : (isWomenIcon ? findTemplateFile('INTERNATIONAL WOMEN ICON AWARD', ['.png']) : (isIndianScientist ? findTemplateFile('INDIAN SCIENTIST AWARD', ['.png']) : (isInternationalBusiness ? findTemplateFile('INTERNATIONAL BUSINESS EXCELLENCE AWARD', ['.png']) : (isRashtriyaGaurav ? findTemplateFile('RASHTRIYA GAURAV RATAN SAMMAN', ['.png']) : (isGaurav ? findTemplateFile('BHARTIYA GAURAV RATAN SAMMAN', ['.png']) : (isShree ? findTemplateFile('RASHTRIYA PADMA SHREE SAMMAN', ['.png']) : (isBhushanNew ? findTemplateFile('bhartiya-padma-bhushan-samman-new', ['.png']) : (isPadma ? findTemplateFile('Bhartiya Padma Bhushan Samman', ['.png']) : (isArya ? findTemplateFile('ARYA BHUSHAN SAMAJ SEVA AWARD', ['.png']) : findTemplateFile('Doctorate IHREO', ['.png']))))))))))));
      if (basePngPath && fs.existsSync(basePngPath)) {
        const { createCanvas, loadImage } = await import('canvas');
        const bgImg = await loadImage(basePngPath);

        if (isAppreciation) {
          const canvas = createCanvas(bgImg.width, bgImg.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bgImg, 0, 0);

          const scaleX = bgImg.width / 841.8898;
          const scaleY = bgImg.height / 595.2756;

          const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
          ctx.textAlign = 'center';
          let namePx = Math.round(40.5 * scaleX);
          ctx.font = `${namePx}px "Times New Roman", Times, serif`;
          while (namePx > Math.round(18.0 * scaleX) && ctx.measureText(nameStr).width > 440 * scaleX) {
            namePx -= 1;
            ctx.font = `${namePx}px "Times New Roman", Times, serif`;
          }
          ctx.fillStyle = '#111827';
          ctx.fillText(nameStr, 430.42 * scaleX, (595.2756 - 327.13) * scaleY);

          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        } else if (isWomenIcon) {
          const canvas = createCanvas(bgImg.width, bgImg.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bgImg, 0, 0);

          const scaleX = bgImg.width / 595.28;
          const scaleY = bgImg.height / 841.89;

          const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
          const licNo = studentData.licence_no || '176566';
          const regNo = studentData.reg_no || '459383';
          let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0218';
          let formattedSlNo = String(rawSlNo).trim();
          if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
            formattedSlNo = `459383/${formattedSlNo}`;
          }
          const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0218').replace(/WCAEO/gi, 'IHREO');

          // 1. Top-Left 4 Identification Lines
          ctx.fillStyle = '#141414';
          ctx.font = `${8.8 * scaleX}px Arial, Helvetica, sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(`CIN NO:- ${cinNo}`, 68.0 * scaleX, (841.89 - 767.0) * scaleY);
          ctx.fillText(`Licence No:- ${licNo}`, 68.0 * scaleX, (841.89 - 756.0) * scaleY);
          ctx.fillText(`Sl. No. ${formattedSlNo}`, 68.0 * scaleX, (841.89 - 745.0) * scaleY);
          ctx.fillText(`Reg No. ${regNo}`, 68.0 * scaleX, (841.89 - 734.0) * scaleY);

          // 2. Top-Right Dynamic QR Code
          const domain = resolveAppDomain(customDomain);
          const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
          const qrBuf = await QRCode.toBuffer(verifyUrl, { margin: 1, width: Math.round(56.0 * scaleX), errorCorrectionLevel: 'M' });
          const qrImg = await loadImage(qrBuf);
          ctx.drawImage(qrImg, 468.0 * scaleX, (841.89 - 716.0 - 56.0) * scaleY, 56.0 * scaleX, 56.0 * scaleY);

          // 3. Recipient Photo inside exact circular inner aperture
          const rawBuf = await getPhotoBuffer(studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image);
          if (rawBuf) {
            const photo = await loadImage(rawBuf);
            renderPhotoOnCanvas(ctx, photo, PHOTO_CONFIGS['international-women-icon-award'], scaleX, scaleY, 841.89, studentData.focalPoint);
          }

          // 4. Dynamic Recipient Name
          const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          let nameSize = 27.0;
          ctx.font = `italic bold ${nameSize * scaleX}px "Times New Roman", serif`;
          while (nameSize > 12.0 && ctx.measureText(nameStr).width > 280 * scaleX) {
            nameSize -= 0.5;
            ctx.font = `italic bold ${nameSize * scaleX}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#5A1426';
          ctx.fillText(nameStr, bgImg.width / 2, (841.89 - 371.1) * scaleY);

          // 5. Dynamic Award Category (2 occurrences)
          const rawCat = String(studentData.category || studentData.awardSubject || studentData.award_subject || 'Women Leadership').trim() || 'Women Leadership';

          const catHeadline = `Award Category: ${rawCat}`;
          let chSize = 13.5;
          ctx.font = `bold ${chSize * scaleX}px "Times New Roman", serif`;
          while (chSize > 8.5 && ctx.measureText(catHeadline).width > 430 * scaleX) {
            chSize -= 0.25;
            ctx.font = `bold ${chSize * scaleX}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#9A7420';
          ctx.fillText(catHeadline, bgImg.width / 2, (841.89 - 336.6) * scaleY);

          const fieldLine = `in the field of ${rawCat}.`;
          let flSize = 12.37;
          ctx.font = `${flSize * scaleX}px "Times New Roman", serif`;
          while (flSize > 8.5 && ctx.measureText(fieldLine).width > 430 * scaleX) {
            flSize -= 0.25;
            ctx.font = `${flSize * scaleX}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#2B2320';
          ctx.fillText(fieldLine, bgImg.width / 2, (841.89 - 282.63) * scaleY);

          // 6. Dynamic Date of Issue & Certificate No.
          const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
          const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
          const footerMeta = `Date of Issue: ${dateFormatted} | Certificate No.: ${cleanCertNo}`;
          let metaSize = 10.5;
          ctx.font = `${metaSize * scaleX}px "Times New Roman", serif`;
          while (metaSize > 7.5 && ctx.measureText(footerMeta).width > 430 * scaleX) {
            metaSize -= 0.25;
            ctx.font = `${metaSize * scaleX}px "Times New Roman", serif`;
          }
          ctx.fillText(footerMeta, bgImg.width / 2, (841.89 - 140.0) * scaleY);

          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        } else if (isBhushanNew) {
          const canvas = createCanvas(bgImg.width, bgImg.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bgImg, 0, 0);

          const scaleX = bgImg.width / 595.28;
          const scaleY = bgImg.height / 841.89;

          const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
          const licNo = studentData.licence_no || '176566';
          const regNo = studentData.reg_no || '459383';
          let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0218';
          let formattedSlNo = String(rawSlNo).trim();
          if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
            formattedSlNo = `459383/${formattedSlNo}`;
          }
          const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0218').replace(/WCAEO/gi, 'IHREO');

          // 1. Top-Left 4 Identification Lines
          ctx.fillStyle = '#141414';
          ctx.font = `${8.8 * scaleX}px Arial, Helvetica, sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(`CIN NO:- ${cinNo}`, 74.0 * scaleX, (841.89 - 772.0) * scaleY);
          ctx.fillText(`Licence No:- ${licNo}`, 74.0 * scaleX, (841.89 - 761.0) * scaleY);
          ctx.fillText(`Sl. No. ${formattedSlNo}`, 74.0 * scaleX, (841.89 - 750.0) * scaleY);
          ctx.fillText(`Reg No. ${regNo}`, 74.0 * scaleX, (841.89 - 739.0) * scaleY);

          // 2. Top-Right QR Code
          const domain = resolveAppDomain(customDomain);
          const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
          const qrBuf = await QRCode.toBuffer(verifyUrl, { margin: 1, width: Math.round(54.0 * scaleX), errorCorrectionLevel: 'M' });
          const qrImg = await loadImage(qrBuf);
          ctx.drawImage(qrImg, 468.0 * scaleX, (841.89 - 720.0 - 54.0) * scaleY, 54.0 * scaleX, 54.0 * scaleY);

          // 3. Recipient Photo inside rounded gold frame
          const rawBuf = await getPhotoBuffer(studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image);
          if (rawBuf) {
            const photo = await loadImage(rawBuf);
            renderPhotoOnCanvas(ctx, photo, PHOTO_CONFIGS['bhartiya-padma-bhushan-samman-new'], scaleX, scaleY, 841.89, studentData.focalPoint);
          }

          // 4. Recipient Name
          const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          let nameSize = 27.0;
          ctx.font = `italic bold ${nameSize * scaleX}px "Times New Roman", serif`;
          while (nameSize > 12.0 && ctx.measureText(nameStr).width > 280 * scaleX) {
            nameSize -= 0.5;
            ctx.font = `italic bold ${nameSize * scaleX}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#6D1630';
          ctx.fillText(nameStr, bgImg.width / 2, (841.89 - 371.1) * scaleY);

          // 5. Dynamic Award Category (2 occurrences)
          const rawCat = String(studentData.category || studentData.awardSubject || studentData.award_subject || 'Social Service & Leadership').trim() || 'Social Service & Leadership';

          const catHeadline = `Award Category: ${rawCat}`;
          let chSize = 13.5;
          ctx.font = `bold ${chSize * scaleX}px "Times New Roman", serif`;
          while (chSize > 8.5 && ctx.measureText(catHeadline).width > 420 * scaleX) {
            chSize -= 0.25;
            ctx.font = `bold ${chSize * scaleX}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#8F6A17';
          ctx.fillText(catHeadline, bgImg.width / 2, (841.89 - 338.1) * scaleY);

          const fieldLine = `nation in the field of ${rawCat}.`;
          let flSize = 13.12;
          ctx.font = `${flSize * scaleX}px "Times New Roman", serif`;
          while (flSize > 8.5 && ctx.measureText(fieldLine).width > 420 * scaleX) {
            flSize -= 0.25;
            ctx.font = `${flSize * scaleX}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#262626';
          ctx.fillText(fieldLine, bgImg.width / 2, (841.89 - 281.13) * scaleY);

          // 6. Date of Issue & Certificate No.
          const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
          const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
          const footerMeta = `Date of Issue: ${dateFormatted} | Certificate No.: ${cleanCertNo}`;
          let metaSize = 10.5;
          ctx.font = `${metaSize * scaleX}px "Times New Roman", serif`;
          while (metaSize > 7.5 && ctx.measureText(footerMeta).width > 420 * scaleX) {
            metaSize -= 0.25;
            ctx.font = `${metaSize * scaleX}px "Times New Roman", serif`;
          }
          ctx.fillText(footerMeta, bgImg.width / 2, (841.89 - 131.19) * scaleY);

          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        } else if (isSelectionLetter) {
          const canvas = createCanvas(bgImg.width, bgImg.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bgImg, 0, 0);

          const pW = 595.28, pH = 841.89;
          const scaleX = bgImg.width / pW;
          const scaleY = bgImg.height / pH;
          const leftX = 41.75;
          const rightX = pW - 41.75;
          const maxW = rightX - leftX;
          let curY = pH - 147.60;
          const toCanvasY = (pdfY) => (pH - pdfY) * scaleY;

          const refSerialNo = String(studentData.refno || studentData.serial_no || '').trim();
          const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
          const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
          const fullName = String(studentData.fullName || studentData.full_name || '').trim();
          const address = String(studentData.address || '').trim();
          const category = String(studentData.category || studentData.awardSubject || studentData.award_subject || '').trim() || 'your respective field';

          ctx.fillStyle = '#000000';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.font = `${10.0 * scaleX}px "Times New Roman", serif`;
          ctx.fillText(`Date: ${dateFormatted}`, leftX * scaleX, toCanvasY(curY));
          curY -= 13.5;
          ctx.fillText(`Ref. No.: ${refSerialNo}`, leftX * scaleX, toCanvasY(curY));
          curY -= 17;

          ctx.font = `${11.0 * scaleX}px "Times New Roman", serif`;
          ctx.fillText('To,', leftX * scaleX, toCanvasY(curY));
          curY -= 13.5;
          ctx.font = `bold ${11.5 * scaleX}px "Times New Roman", serif`;
          ctx.fillText(fullName, leftX * scaleX, toCanvasY(curY));
          curY -= 13.5;

          if (address) {
            ctx.font = `${10.0 * scaleX}px "Times New Roman", serif`;
            for (const ap of address.split(/\r?\n/)) {
              const lines = wrapWordsToLines(ap, maxW * scaleX, (s) => ctx.measureText(s).width);
              for (const words of lines) {
                ctx.fillText(words.join(' '), leftX * scaleX, toCanvasY(curY));
                curY -= 12;
              }
            }
            curY -= 6;
          } else {
            curY -= 6;
          }

          const subjectText = 'SUBJECT: OFFICIAL SELECTION & INVITATION FOR HONORARY DOCTORATE AWARD \u2013 2027';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#9B0000';
          let subjSize = 11.25;
          ctx.font = `bold ${subjSize * scaleX}px "Times New Roman", serif`;
          while (subjSize > 8.5 && ctx.measureText(subjectText).width > (maxW - 14) * scaleX) {
            subjSize -= 0.25;
            ctx.font = `bold ${subjSize * scaleX}px "Times New Roman", serif`;
          }
          const subjW = ctx.measureText(subjectText).width;
          ctx.fillText(subjectText, bgImg.width / 2, toCanvasY(curY));
          ctx.strokeStyle = '#9B0000';
          ctx.lineWidth = 0.9 * scaleX;
          ctx.beginPath();
          ctx.moveTo((bgImg.width - subjW) / 2, toCanvasY(curY - 2.0));
          ctx.lineTo((bgImg.width + subjW) / 2, toCanvasY(curY - 2.0));
          ctx.stroke();
          curY -= 20;

          ctx.textAlign = 'left';
          ctx.fillStyle = '#000000';
          ctx.font = `bold ${11.0 * scaleX}px "Times New Roman", serif`;
          ctx.fillText(`Dear ${fullName},`, leftX * scaleX, toCanvasY(curY));
          curY -= 15.5;
          ctx.fillText('Greetings from Iconic Human Rights & Educational Organization (IHREO)!', leftX * scaleX, toCanvasY(curY));
          curY -= 16;

          const bodySize = 10.85;
          ctx.font = `${bodySize * scaleX}px "Times New Roman", serif`;
          const spacePx = ctx.measureText(' ').width;
          const drawJustifiedPara = (para) => {
            ctx.font = `${bodySize * scaleX}px "Times New Roman", serif`;
            const lines = wrapWordsToLines(para, maxW * scaleX, (s) => ctx.measureText(s).width);
            lines.forEach((words, idx) => {
              const isLast = idx === lines.length - 1;
              if (isLast || words.length <= 1) {
                ctx.fillText(words.join(' '), leftX * scaleX, toCanvasY(curY));
              } else {
                const wordsW = words.reduce((acc, w) => acc + ctx.measureText(w).width, 0);
                const gap = Math.max(spacePx, (maxW * scaleX - wordsW) / (words.length - 1));
                let cx = leftX * scaleX;
                for (const word of words) {
                  ctx.fillText(word, cx, toCanvasY(curY));
                  cx += ctx.measureText(word).width + gap;
                }
              }
              curY -= 13.5;
            });
            curY -= 6.5;
          };

          drawJustifiedPara('We are pleased to officially inform you that, following a review of your professional profile, achievements, experience and valuable contributions to society, you have been selected as a distinguished recipient of the Honorary Doctorate Award \u2013 2027, presented by Iconic Human Rights & Educational Organization (IHREO).');
          drawJustifiedPara(`This recognition acknowledges your dedication, professional excellence and significant contributions in the field of ${category}.`);
          drawJustifiedPara('Your achievements reflect your commitment to excellence, leadership and positive social impact. Through this recognition, IHREO aims to appreciate and honour individuals whose work inspires others and contributes meaningfully to society.');

          ctx.font = `bold ${11.0 * scaleX}px "Times New Roman", serif`;
          ctx.fillText('AWARD CEREMONY DETAILS', leftX * scaleX, toCanvasY(curY));
          curY -= 14.5;

          const ceremonyRows = [
            ['Award: ', 'Honorary Doctorate Award \u2013 2027'],
            ['Date: ', '21st February 2027'],
            ['Venue: ', 'New Delhi, India'],
            ['Organizing Organization: ', 'Iconic Human Rights & Educational Organization (IHREO)']
          ];
          for (const [lbl, val] of ceremonyRows) {
            ctx.font = `bold ${bodySize * scaleX}px "Times New Roman", serif`;
            const lblW = ctx.measureText(lbl).width;
            ctx.fillText(lbl, leftX * scaleX, toCanvasY(curY));
            ctx.font = `${bodySize * scaleX}px "Times New Roman", serif`;
            ctx.fillText(val, leftX * scaleX + lblW, toCanvasY(curY));
            curY -= 13.5;
          }
          curY -= 6.5;

          drawJustifiedPara('You are cordially invited to grace this prestigious occasion and receive your recognition in the presence of distinguished dignitaries and eminent personalities.');
          drawJustifiedPara('Please accept our heartfelt congratulations on your selection. We look forward to welcoming you to this special occasion and wish you continued success and excellence in all your future endeavours.');

          ctx.font = `${11.0 * scaleX}px "Times New Roman", serif`;
          ctx.fillText('With warm regards,', leftX * scaleX, toCanvasY(curY));
          curY -= 14;
          ctx.font = `bold ${11.0 * scaleX}px "Times New Roman", serif`;
          ctx.fillText('ICONIC HUMAN RIGHTS & EDUCATIONAL ORGANIZATION (IHREO)', leftX * scaleX, toCanvasY(curY));
          curY -= 13.5;
          ctx.font = `italic ${10.0 * scaleX}px "Times New Roman", serif`;
          ctx.fillText('Recognizing Excellence, Inspiring Change.', leftX * scaleX, toCanvasY(curY));
          curY -= 18;

          ctx.textAlign = 'right';
          ctx.font = `${Math.round(8.5 * scaleX)}px "Times New Roman", serif`;
          const underlineTxt = '____________________________';
          const underlineW = ctx.measureText(underlineTxt).width / scaleX;
          const sigCenterX = rightX - underlineW / 2;
          const sigImgPath = findTemplateFile('authorised-signatory', ['.png', '.jpg']) || findTemplateFile('authority-signature', ['.png', '.jpg']);
          if (sigImgPath && fs.existsSync(sigImgPath)) {
            const sImg = await loadImage(sigImgPath);
            const sigTopY = curY + 8;
            const targetH = Math.max(36, Math.min(72, sigTopY - 114));
            const targetW = (sImg.width / sImg.height) * targetH;
            const sigBottomY = sigTopY - targetH;
            ctx.drawImage(sImg, (sigCenterX - targetW / 2) * scaleX, toCanvasY(sigBottomY + targetH), targetW * scaleX, targetH * scaleY);
            curY = sigBottomY - 6;
          } else {
            const pTopY = Math.max(curY, 120);
            ctx.fillStyle = '#787878';
            ctx.font = `italic ${Math.round(8.0 * scaleX)}px Arial, Helvetica, sans-serif`;
            ctx.fillText('[APPROVED AUTHORITY SIGNATURE IMAGE]', rightX * scaleX, toCanvasY(pTopY));
            curY = pTopY - 12;
          }

          ctx.fillStyle = '#000000';
          ctx.font = `${Math.round(8.5 * scaleX)}px "Times New Roman", serif`;
          ctx.fillText(underlineTxt, rightX * scaleX, toCanvasY(curY));
          curY -= 12;
          ctx.font = `bold ${Math.round(8.5 * scaleX)}px "Times New Roman", serif`;
          ctx.fillText('Authorised Signatory', rightX * scaleX, toCanvasY(curY));
          curY -= 11;
          ctx.font = `${Math.round(8.0 * scaleX)}px "Times New Roman", serif`;
          ctx.fillText('IHREO', rightX * scaleX, toCanvasY(curY));

          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        } else if (isIndianScientist) {
          const canvas = createCanvas(bgImg.width, bgImg.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bgImg, 0, 0);

          const scaleX = bgImg.width / 595.28;
          const scaleY = bgImg.height / 856.13;

          const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
          const licNo = studentData.licence_no || '176566';
          const regNo = studentData.reg_no || '459383';
          let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO027';
          let formattedSlNo = String(rawSlNo).trim();
          if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
            formattedSlNo = `459383/${formattedSlNo}`;
          }

          // 1. Top Left 4 Lines
          ctx.fillStyle = '#111827';
          const idPx = Math.round(10.0 * scaleX);
          ctx.font = `${idPx}px Arial, Helvetica, sans-serif`;
          ctx.textAlign = 'left';
          ctx.fillText(`CIN NO:- ${cinNo}`, 74.41 * scaleX, (856.13 - 799.28) * scaleY);
          ctx.fillText(`Licence No:- ${licNo}`, 74.41 * scaleX, (856.13 - 786.74) * scaleY);
          ctx.fillText(`Sl. No. ${formattedSlNo}`, 74.41 * scaleX, (856.13 - 774.20) * scaleY);
          ctx.fillText(`Reg No. ${regNo}`, 74.41 * scaleX, (856.13 - 761.65) * scaleY);

          // 2. Right-side QR Code
          const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0027').replace(/WCAEO/gi, 'IHREO');
          const domain = resolveAppDomain(customDomain);
          const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
          const qrBuf = await QRCode.toBuffer(verifyUrl, { margin: 1, width: Math.round(61.03 * scaleX) });
          const qrImg = await loadImage(qrBuf);
          ctx.drawImage(qrImg, 468.20 * scaleX, (856.13 - 744.93 - 61.03) * scaleY, 61.03 * scaleX, 61.03 * scaleY);

          // 3. Recipient Photo inside original rounded gold frame
          const rawBuf = await getPhotoBuffer(studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image);
          if (rawBuf) {
            const photo = await loadImage(rawBuf);
            renderPhotoOnCanvas(ctx, photo, PHOTO_CONFIGS['indian-scientist-award'], scaleX, scaleY, 856.13, studentData.focalPoint);
          }

          // 4. Recipient Full Name
          const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
          ctx.textAlign = 'center';
          let namePx = Math.round(17.5 * scaleX);
          ctx.font = `bold ${namePx}px "Times New Roman", serif`;
          while (namePx > Math.round(10.0 * scaleX) && ctx.measureText(nameStr).width > 248 * scaleX) {
            namePx -= 1;
            ctx.font = `bold ${namePx}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#171723';
          ctx.fillText(nameStr, (595.28 / 2) * scaleX, (856.13 - 329.83) * scaleY);

          // 5. Dynamic Award Category (red bold italic)
          let rawCat = studentData.category || studentData.awardSubject || studentData.award_subject || studentData.subject || 'Science & Research';
          let cleanCat = String(rawCat).trim();
          if (!cleanCat) cleanCat = 'Science & Research';
          let catPx = Math.round(13.5 * scaleX);
          ctx.font = `italic bold ${catPx}px "Times New Roman", serif`;
          while (catPx > Math.round(8.5 * scaleX) && ctx.measureText(cleanCat).width > 340 * scaleX) {
            catPx -= 1;
            ctx.font = `italic bold ${catPx}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#e11926';
          ctx.fillText(cleanCat, (595.28 / 2) * scaleX, (856.13 - 175.94) * scaleY);

          // 6. Date of Issue
          const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
          const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
          ctx.font = `${Math.round(10.0 * scaleX)}px Arial, Helvetica, sans-serif`;
          ctx.fillStyle = '#171723';
          ctx.fillText(`Date of Issue : ${dateFormatted}`, (595.28 / 2) * scaleX, (856.13 - 129.59) * scaleY);

          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        } else if (isInternationalBusiness) {
          const canvas = createCanvas(bgImg.width, bgImg.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bgImg, 0, 0);

          const scaleX = bgImg.width / 595.28;
          const scaleY = bgImg.height / 841.89;

          const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
          const licNo = studentData.licence_no || '176566';
          const regNo = studentData.reg_no || '459383';
          let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO028';
          let formattedSlNo = String(rawSlNo).trim();
          if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
            formattedSlNo = `459383/${formattedSlNo}`;
          }

          // 1. Top Left 4 Lines
          ctx.fillStyle = '#111827';
          const fontSizePx = Math.round(8.25 * scaleX);
          ctx.font = `${fontSizePx}px Arial, Helvetica, sans-serif`;
          ctx.textAlign = 'left';
          ctx.fillText(`CIN NO:- ${cinNo}`, 82.00 * scaleX, (841.89 - 747.00) * scaleY);
          ctx.fillText(`Licence No:- ${licNo}`, 82.00 * scaleX, (841.89 - 737.00) * scaleY);
          ctx.fillText(`Sl. No. ${formattedSlNo}`, 82.00 * scaleX, (841.89 - 727.00) * scaleY);
          ctx.fillText(`Reg No. ${regNo}`, 82.00 * scaleX, (841.89 - 717.00) * scaleY);

          // 2. Right-side Dynamic QR Code
          const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0028').replace(/WCAEO/gi, 'IHREO');
          const domain = resolveAppDomain(customDomain);
          const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
          const qrBuf = await QRCode.toBuffer(verifyUrl, { margin: 1, width: Math.round(54.00 * scaleX) });
          const qrImg = await loadImage(qrBuf);
          ctx.drawImage(qrImg, 462.21 * scaleX, (841.89 - 706.00 - 54.00) * scaleY, 54.00 * scaleX, 54.00 * scaleY);

          // 3. Recipient Photo inside original rounded frame (no outer border, clean clip)
          const rawBuf = await getPhotoBuffer(studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image);
          if (rawBuf) {
            const photo = await loadImage(rawBuf);
            renderPhotoOnCanvas(ctx, photo, PHOTO_CONFIGS['international-business-excellence-award'], scaleX, scaleY, 841.89, studentData.focalPoint);
          }

          // 4. Recipient Name: Italic serif, dark brown (#4d220e)
          const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
          let namePx = Math.round(23.0 * scaleX);
          ctx.font = `italic bold ${namePx}px "Times New Roman", serif`;
          const maxNamePx = 260 * scaleX;
          while (namePx > Math.round(10 * scaleX) && ctx.measureText(nameStr).width > maxNamePx) {
            namePx -= 1;
            ctx.font = `italic bold ${namePx}px "Times New Roman", serif`;
          }
          const nameW = ctx.measureText(nameStr).width;
          let nameLeftPx = (297.64 * scaleX) - (nameW / 2);
          if (nameLeftPx < 185 * scaleX) {
            nameLeftPx = 185 * scaleX;
          }
          if (nameLeftPx + nameW > 485 * scaleX) {
            nameLeftPx = (485 * scaleX) - nameW;
          }
          ctx.textAlign = 'left';
          ctx.fillStyle = '#4d220e';
          ctx.fillText(nameStr, nameLeftPx, (841.89 - 388.50) * scaleY);

          // 5. Dynamic Category / Award Subject
          let rawCat = studentData.category || studentData.awardSubject || studentData.award_subject || studentData.subject || 'International Business & Entrepreneurship';
          let cleanCat = String(rawCat).trim();
          cleanCat = cleanCat.replace(/^[(\s]+/, '').replace(/[).\s]+$/, '').trim();
          if (!cleanCat) cleanCat = 'International Business & Entrepreneurship';
          const catDisplay = cleanCat.endsWith(',') ? cleanCat : `${cleanCat},`;

          let catPx = Math.round(16.0 * scaleX);
          ctx.font = `bold ${catPx}px "Times New Roman", serif`;
          const maxCatPx = 420 * scaleX;
          while (catPx > Math.round(9 * scaleX) && ctx.measureText(catDisplay).width > maxCatPx) {
            catPx -= 1;
            ctx.font = `bold ${catPx}px "Times New Roman", serif`;
          }
          ctx.fillText(catDisplay, bgImg.width / 2, (841.89 - 251.50) * scaleY);

          // 6. Date of Issue: "Date of Issue : DD/MM/YY"
          const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
          const dateFormatted = formatIssueDate(rawDate, 'DD/MM/YY');
          ctx.font = `bold ${Math.round(9.5 * scaleX)}px "Times New Roman", serif`;
          ctx.fillText(`Date of Issue : ${dateFormatted}`, bgImg.width / 2, (841.89 - 125.00) * scaleY);

          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        } else if (isRashtriyaGaurav) {
          const canvas = createCanvas(bgImg.width, bgImg.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bgImg, 0, 0);

          const scaleX = bgImg.width / 595.28;
          const scaleY = bgImg.height / 841.89;

          const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
          const licNo = studentData.licence_no || '176566';
          const regNo = studentData.reg_no || '459383';
          let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0223';
          let formattedSlNo = String(rawSlNo).trim();
          if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
            formattedSlNo = `459383/${formattedSlNo}`;
          }

          // Top Left 4 Lines
          ctx.fillStyle = '#111827';
          const fontSizePx = Math.round(9.0 * scaleX);
          ctx.font = `${fontSizePx}px Arial, Helvetica, sans-serif`;
          ctx.textAlign = 'left';
          ctx.fillText(`CIN No. - ${cinNo}`, 72.34 * scaleX, (841.89 - 761.23) * scaleY);
          ctx.fillText(`License No. - ${licNo}`, 72.34 * scaleX, (841.89 - 748.63) * scaleY);
          ctx.font = `bold ${fontSizePx}px Arial, Helvetica, sans-serif`;
          ctx.fillText(`Sl. No. - ${formattedSlNo}`, 72.34 * scaleX, (841.89 - 736.02) * scaleY);
          ctx.fillText(`Reg No. ${regNo}`, 72.34 * scaleX, (841.89 - 723.42) * scaleY);

          // Right-side QR Code
          const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0223').replace(/WCAEO/gi, 'IHREO');
          const domain = resolveAppDomain(customDomain);
          const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
          const qrBuf = await QRCode.toBuffer(verifyUrl, { margin: 1, width: Math.round(57.25 * scaleX) });
          const qrImg = await loadImage(qrBuf);
          ctx.drawImage(qrImg, 465.71 * scaleX, (841.89 - 714.06 - 57.25) * scaleY, 57.25 * scaleX, 57.25 * scaleY);

          // Recipient Photo inside rounded frame
          const rawBuf = await getPhotoBuffer(studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image);
          if (rawBuf) {
            const photo = await loadImage(rawBuf);
            renderPhotoOnCanvas(ctx, photo, PHOTO_CONFIGS['rashtriya-gaurav-ratan-samman'], scaleX, scaleY, 841.89, studentData.focalPoint);
          }

          // Recipient Name with controlled scaling
          const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
          ctx.textAlign = 'center';
          let namePx = Math.round(20.0 * scaleX);
          ctx.font = `bold ${namePx}px "Times New Roman", serif`;
          while (namePx > Math.round(10 * scaleX) && ctx.measureText(nameStr).width > 300 * scaleX) {
            namePx -= 1;
            ctx.font = `bold ${namePx}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillText(nameStr, (595.28 / 2) * scaleX, (841.89 - 390.70) * scaleY);

          // Dynamic Category / Award Subject
          let rawCat = studentData.category || studentData.awardSubject || studentData.award_subject || studentData.subject || 'Social Work';
          let cleanCat = String(rawCat).trim();
          cleanCat = cleanCat.replace(/^\(+/, '').replace(/\)+$/, '').replace(/\.+$/, '').trim();
          if (cleanCat.toLowerCase().startsWith('in ')) {
            cleanCat = cleanCat.slice(3).trim();
          }
          if (!cleanCat) cleanCat = 'Social Work';
          const catStr = `(in ${cleanCat}).`;

          ctx.textAlign = 'center';
          let catPx = Math.round(13.5 * scaleX);
          ctx.font = `bold ${catPx}px Georgia, "Times New Roman", serif`;
          while (catPx > Math.round(8.0 * scaleX) && ctx.measureText(catStr).width > 320 * scaleX) {
            catPx -= 1;
            ctx.font = `bold ${catPx}px Georgia, "Times New Roman", serif`;
          }
          ctx.fillStyle = '#4d220e';
          ctx.fillText(catStr, (595.28 / 2) * scaleX, (841.89 - 265.60) * scaleY);

          // Date of Issue
          const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
          const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
          ctx.textAlign = 'center';
          ctx.font = `bold ${Math.round(12.0 * scaleX)}px "Times New Roman", serif`;
          ctx.fillStyle = '#181d32';
          ctx.fillText(`Date of Issue : ${dateFormatted}`, (595.28 / 2) * scaleX, (841.89 - 181.50) * scaleY);

          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        } else if (isGaurav) {
          const canvas = createCanvas(bgImg.width, bgImg.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bgImg, 0, 0);

          const scaleX = bgImg.width / 597.224;
          const scaleY = bgImg.height / 843.920;

          const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
          const licNo = studentData.licence_no || '176566';
          const regNo = studentData.reg_no || '459383';
          let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0223';
          let formattedSlNo = String(rawSlNo).trim();
          if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
            formattedSlNo = `459383/${formattedSlNo}`;
          }

          // Top Left 4 Lines
          ctx.fillStyle = '#111827';
          const fontSizePx = Math.round(9.0 * scaleX);
          ctx.font = `${fontSizePx}px Arial, Helvetica, sans-serif`;
          ctx.textAlign = 'left';
          ctx.fillText(`CIN NO:- ${cinNo}`, 86.40 * scaleX, (843.920 - 753.00) * scaleY);
          ctx.fillText(`Licence No:- ${licNo}`, 86.40 * scaleX, (843.920 - 743.00) * scaleY);
          ctx.font = `bold ${fontSizePx}px Arial, Helvetica, sans-serif`;
          ctx.fillText(`Sl. No. ${formattedSlNo}`, 86.40 * scaleX, (843.920 - 733.00) * scaleY);
          ctx.fillText(`Reg No. ${regNo}`, 86.40 * scaleX, (843.920 - 723.00) * scaleY);

          // Right-side QR Code
          const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0223').replace(/WCAEO/gi, 'IHREO');
          const domain = resolveAppDomain(customDomain);
          const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
          const qrBuf = await QRCode.toBuffer(verifyUrl, { margin: 1, width: Math.round(56.64 * scaleX) });
          const qrImg = await loadImage(qrBuf);
          ctx.drawImage(qrImg, 451.06 * scaleX, (843.920 - 703.62 - 56.64) * scaleY, 56.64 * scaleX, 56.64 * scaleY);

          // Recipient Photo inside original rounded gold frame
          const rawBuf = await getPhotoBuffer(studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image);
          if (rawBuf) {
            const photo = await loadImage(rawBuf);
            renderPhotoOnCanvas(ctx, photo, PHOTO_CONFIGS['bhartiya-gaurav-ratan-samman'], scaleX, scaleY, 843.920, studentData.focalPoint);
          }

          // Recipient Name with controlled scaling
          const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
          ctx.textAlign = 'center';
          let namePx = Math.round(21.0 * scaleX);
          ctx.font = `bold ${namePx}px "Times New Roman", serif`;
          while (namePx > Math.round(10 * scaleX) && ctx.measureText(nameStr).width > 280 * scaleX) {
            namePx -= 1;
            ctx.font = `bold ${namePx}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#000000';
          ctx.fillText(nameStr, bgImg.width / 2, (843.920 - 224.50) * scaleY);

          // Date of Issue
          const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
          const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
          ctx.textAlign = 'center';
          ctx.font = `${Math.round(10.75 * scaleX)}px Arial, Helvetica, sans-serif`;
          ctx.fillStyle = '#111827';
          ctx.fillText(`Date of Issue : ${dateFormatted}`, 286.36 * scaleX, (843.920 - 130.00) * scaleY);

          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        } else if (isShree) {
          const canvas = createCanvas(bgImg.width, bgImg.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bgImg, 0, 0);

          const scaleX = bgImg.width / 595.28;
          const scaleY = bgImg.height / 841.89;

          const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
          const licNo = studentData.licence_no || '176566';
          const regNo = studentData.reg_no || '459383';
          let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0218';
          let formattedSlNo = String(rawSlNo).trim();
          if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
            formattedSlNo = `459383/${formattedSlNo}`;
          }

          // Top Left 4 Lines
          ctx.fillStyle = '#111827';
          ctx.font = `${Math.round(10.86 * scaleX)}px Arial, Helvetica, sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(`CIN NO:- ${cinNo}`, 46.51 * scaleX, (841.89 - 779.08) * scaleY);
          ctx.fillText(`Licence No:- ${licNo}`, 46.51 * scaleX, (841.89 - 766.92) * scaleY);
          ctx.fillText(`Sl. No. ${formattedSlNo}`, 46.51 * scaleX, (841.89 - 754.76) * scaleY);
          ctx.fillText(`Reg No. ${regNo}`, 46.51 * scaleX, (841.89 - 742.60) * scaleY);

          // Top-Right QR Code
          const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0218').replace(/WCAEO/gi, 'IHREO');
          const domain = resolveAppDomain(customDomain);
          const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
          const qrBuf = await QRCode.toBuffer(verifyUrl, { margin: 1, width: Math.round(55.0 * scaleX) });
          const qrImg = await loadImage(qrBuf);
          ctx.drawImage(qrImg, 508.0 * scaleX, (841.89 - 660.0 - 55.0) * scaleY, 55.0 * scaleX, 55.0 * scaleY);

          // Static "Presented By / The Iconic Human Rights Educational Organisation / Registered by..." block
          ctx.fillStyle = '#135784';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          ctx.font = `${9.0 * scaleX}px "Times New Roman", serif`;
          ctx.fillText('Presented By', bgImg.width / 2, (841.89 - 536.0) * scaleY);
          ctx.font = `bold ${12.0 * scaleX}px "Times New Roman", serif`;
          ctx.fillText('The Iconic Human Rights Educational Organisation', bgImg.width / 2, (841.89 - 523.0) * scaleY);
          ctx.font = `${8.8 * scaleX}px "Times New Roman", serif`;
          ctx.fillText('Registered by Ministry of Corporate Affairs, Government of India', bgImg.width / 2, (841.89 - 512.0) * scaleY);

          // Recipient Photo inside rounded gold frame (#754805)
          const rawBuf = await getPhotoBuffer(studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image);
          if (rawBuf) {
            const photo = await loadImage(rawBuf);
            renderPhotoOnCanvas(ctx, photo, PHOTO_CONFIGS['rashtriya-padma-shree-samman'], scaleX, scaleY, 841.89, studentData.focalPoint);
          }

          // Bold Italic Award Category Tagline directly below Photo (+20% size, dark blue)
          const rawCategory = String(studentData.category || studentData.awardSubject || 'Excellence in Consciousness & Human Transformation')
            .trim().replace(/^\(+/, '').replace(/\)+$/, '').trim() || 'Excellence in Consciousness & Human Transformation';
          const taglineText = `(${rawCategory})`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          ctx.fillStyle = '#135784';
          let tagSize = 14.8;
          ctx.font = `italic bold ${tagSize * scaleX}px "Times New Roman", serif`;
          while (tagSize > 9.5 && ctx.measureText(taglineText).width > 460 * scaleX) {
            tagSize -= 0.25;
            ctx.font = `italic bold ${tagSize * scaleX}px "Times New Roman", serif`;
          }
          ctx.fillText(taglineText, bgImg.width / 2, (841.89 - 374.5) * scaleY);

          // Enlarged Prominent Recipient Name (#771003 burgundy bold serif, +27% size)
          const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
          let nameSize = 30.5;
          ctx.font = `bold ${nameSize * scaleX}px "Times New Roman", serif`;
          while (nameSize > 13.0 && ctx.measureText(nameStr).width > 430 * scaleX) {
            nameSize -= 0.5;
            ctx.font = `bold ${nameSize * scaleX}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#771003';
          ctx.fillText(nameStr, bgImg.width / 2, (841.89 - 344.0) * scaleY);

          // Bold Readable Recognition Paragraph (+32% size, bold dark blue serif, auto word-wrap)
          const recFullText = 'In recognition of your distinguished contribution to your field, marked by exceptional excellence, professional expertise, dedicated service and a steadfast commitment to creating meaningful and lasting impact.';
          const recSize = 15.2;
          ctx.fillStyle = '#135784';
          ctx.font = `bold ${recSize * scaleX}px "Times New Roman", serif`;
          const recWords = recFullText.split(/\s+/);
          const recLines = [];
          let currentLine = '';
          for (const w of recWords) {
            const candidate = currentLine ? `${currentLine} ${w}` : w;
            if (ctx.measureText(candidate).width <= 450 * scaleX) {
              currentLine = candidate;
            } else {
              if (currentLine) recLines.push(currentLine);
              currentLine = w;
            }
          }
          if (currentLine) recLines.push(currentLine);

          const recStartY = 293.0;
          const recStep = recLines.length > 4 ? 17.5 : 19.5;
          recLines.forEach((line, idx) => {
            ctx.fillText(line, bgImg.width / 2, (841.89 - (recStartY - idx * recStep)) * scaleY);
          });

          // Bold Congratulations Paragraph with darker maroon emphasis (+28-33% size)
          const congratsBaseY = Math.min(209.0, (recStartY - (recLines.length - 1) * recStep) - 24.5);
          ctx.fillStyle = '#135784';
          ctx.font = `bold ${14.0 * scaleX}px "Times New Roman", serif`;
          ctx.fillText('Congratulations on receiving the', bgImg.width / 2, (841.89 - congratsBaseY) * scaleY);
          ctx.fillStyle = '#5C0902';
          ctx.font = `bold ${16.2 * scaleX}px "Times New Roman", serif`;
          ctx.fillText('Rashtriya Padma Shree Samman', bgImg.width / 2, (841.89 - (congratsBaseY - 20.0)) * scaleY);
          ctx.fillStyle = '#135784';
          const congratsLine = `for ${rawCategory}.`;
          let congratsSize = 14.0;
          ctx.font = `bold ${congratsSize * scaleX}px "Times New Roman", serif`;
          while (congratsSize > 9.0 && ctx.measureText(congratsLine).width > 460 * scaleX) {
            congratsSize -= 0.25;
            ctx.font = `bold ${congratsSize * scaleX}px "Times New Roman", serif`;
          }
          ctx.fillText(congratsLine, bgImg.width / 2, (841.89 - (congratsBaseY - 39.0)) * scaleY);

          // Prominent Bold Date of Issue above lower gold lotus divider
          const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
          const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
          ctx.font = `bold ${14.0 * scaleX}px "Times New Roman", serif`;
          ctx.fillStyle = '#2B2111';
          ctx.fillText(`Date of Issue: ${dateFormatted}`, bgImg.width / 2, (841.89 - 148.5) * scaleY);

          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        } else if (isPadma) {
          const canvas = createCanvas(bgImg.width, bgImg.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bgImg, 0, 0);

          const scaleX = bgImg.width / 597.20;
          const scaleY = bgImg.height / 843.92;

          const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
          const licNo = studentData.licence_no || '176566';
          const regNo = studentData.reg_no || '459383';
          let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO0216';
          let formattedSlNo = String(rawSlNo).trim();
          if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
            formattedSlNo = `459383/${formattedSlNo}`;
          }

          // Top Left
          ctx.fillStyle = '#111827';
          const fontSizePx = Math.round(10.86 * scaleX);
          ctx.font = `${fontSizePx}px Arial, Helvetica, sans-serif`;
          ctx.textAlign = 'left';
          ctx.fillText(`CIN NO:- ${cinNo}`, 66.0 * scaleX, (843.92 - 768.12) * scaleY);
          ctx.fillText(`Licence No:- ${licNo}`, 66.0 * scaleX, (843.92 - 755.83) * scaleY);
          ctx.fillText(`Sl. No. ${formattedSlNo}`, 66.0 * scaleX, (843.92 - 743.43) * scaleY);
          ctx.fillText(`Reg No. ${regNo}`, 66.0 * scaleX, (843.92 - 730.71) * scaleY);

          // Top Right QR
          const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0040').replace(/WCAEO/gi, 'IHREO');
          const domain = resolveAppDomain(customDomain);
          const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
          const qrBuf = await QRCode.toBuffer(verifyUrl, { margin: 1, width: Math.round(61.94 * scaleX) });
          const qrImg = await loadImage(qrBuf);
          ctx.drawImage(qrImg, 478.22 * scaleX, (843.92 - 718.81 - 61.94) * scaleY, 61.94 * scaleX, 61.94 * scaleY);

          // Recipient Photo
          const rawBuf = await getPhotoBuffer(studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image);
          if (rawBuf) {
            const photo = await loadImage(rawBuf);
            renderPhotoOnCanvas(ctx, photo, PHOTO_CONFIGS['bhartiya-padma-bhushan-samman'], scaleX, scaleY, 843.92, studentData.focalPoint);
          }

          // Recipient Name with controlled scaling
          const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
          ctx.textAlign = 'center';
          let namePx = Math.round(20.5 * scaleX);
          ctx.font = `bold ${namePx}px "Times New Roman", serif`;
          while (namePx > Math.round(9 * scaleX) && ctx.measureText(nameStr).width > 380 * scaleX) {
            namePx -= 1;
            ctx.font = `bold ${namePx}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#111827';
          ctx.fillText(nameStr, bgImg.width / 2, (843.92 - 228.00) * scaleY);

          // Issue Date
          const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
          const dateFormatted = formatIssueDate(rawDate, 'DD-MM-YYYY');
          ctx.textAlign = 'left';
          ctx.font = `${Math.round(10.5 * scaleX)}px Arial, Helvetica, sans-serif`;
          ctx.fillStyle = '#1f2937';
          ctx.fillText(dateFormatted, 295.5 * scaleX, (843.92 - 129.5) * scaleY);

          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        } else if (isArya) {
          const canvas = createCanvas(bgImg.width, bgImg.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bgImg, 0, 0);

          const scaleX = bgImg.width / 597.28;
          const scaleY = bgImg.height / 843.89;

          const cinNo = studentData.cin_no || 'U85499DL2025NPL459383';
          const licNo = studentData.licence_no || '176566';
          const regNo = studentData.reg_no || '459383';
          let rawSlNo = studentData.serial_no || studentData.refno || '459383/IHREO2026/154';
          let formattedSlNo = String(rawSlNo).trim();
          if (!formattedSlNo.includes('459383') && !formattedSlNo.includes('/')) {
            formattedSlNo = `459383/${formattedSlNo}`;
          }

          // Top Left 4 Lines
          ctx.fillStyle = '#111827';
          ctx.font = `${Math.round(8.08 * scaleX)}px Arial, Helvetica, sans-serif`;
          ctx.textAlign = 'left';
          ctx.fillText(`CIN NO.:- ${cinNo}`, 88.50 * scaleX, (843.89 - 776.17) * scaleY);
          ctx.font = `${Math.round(9.26 * scaleX)}px Arial, Helvetica, sans-serif`;
          ctx.fillText(`Licence No.:- ${licNo}`, 88.50 * scaleX, (843.89 - 765.22) * scaleY);
          ctx.font = `${Math.round(8.37 * scaleX)}px Arial, Helvetica, sans-serif`;
          ctx.fillText(`Sl. No. ${formattedSlNo}`, 88.50 * scaleX, (843.89 - 755.36) * scaleY);
          ctx.fillText(`Reg No. ${regNo}`, 88.50 * scaleX, (843.89 - 746.09) * scaleY);

          // Top Right QR
          const cleanCertNo = String(studentData.certificateNumber || formattedSlNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0154').replace(/WCAEO/gi, 'IHREO');
          const domain = resolveAppDomain(customDomain);
          const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
          const qrBuf = await QRCode.toBuffer(verifyUrl, { margin: 1, width: Math.round(42.52 * scaleX) });
          const qrImg = await loadImage(qrBuf);
          ctx.drawImage(qrImg, 464.94 * scaleX, (843.89 - 739.54 - 42.52) * scaleY, 42.52 * scaleX, 42.52 * scaleY);

          // Recipient Photo inside frame
          const rawBuf = await getPhotoBuffer(studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image);
          if (rawBuf) {
            const photo = await loadImage(rawBuf);
            renderPhotoOnCanvas(ctx, photo, PHOTO_CONFIGS['arya-bhushan-samaj-seva-award'], scaleX, scaleY, 843.89, studentData.focalPoint);
          }

          // Recipient Name (Italic red over underline at center 337.46, y: 386.51)
          const nameStr = String(studentData.fullName || studentData.full_name || 'Recipient Name').trim();
          ctx.textAlign = 'center';
          let namePx = Math.round(24.39 * scaleX);
          ctx.font = `italic bold ${namePx}px "Times New Roman", serif`;
          const maxNamePx = 310 * scaleX;
          while (namePx > Math.round(11 * scaleX) && ctx.measureText(nameStr).width > maxNamePx) {
            namePx -= 1;
            ctx.font = `italic bold ${namePx}px "Times New Roman", serif`;
          }
          ctx.fillStyle = '#a41212';
          ctx.fillText(nameStr, 337.46 * scaleX, (843.89 - 386.51) * scaleY);

          // Award Subject: e.g. Social Worker
          const subjectStr = String(studentData.subject || studentData.award_subject || studentData.designation || studentData.category || 'Social Worker').trim();
          let subjectPx = Math.round(18.0 * scaleX);
          ctx.font = `bold ${subjectPx}px "Times New Roman", serif`;
          while (subjectPx > Math.round(10 * scaleX) && ctx.measureText(subjectStr).width > 400 * scaleX) {
            subjectPx -= 1;
            ctx.font = `bold ${subjectPx}px "Times New Roman", serif`;
          }
          ctx.fillText(subjectStr, bgImg.width / 2, (843.89 - 247.79) * scaleY);

          // Issue Date: Date of Issue : DD/MM/YYYY
          const rawDate = studentData.letterIssuedAt || studentData.issue_date || new Date();
          const dateFormatted = formatIssueDate(rawDate, 'DD/MM/YYYY');
          ctx.font = `bold ${Math.round(10.0 * scaleX)}px "Times New Roman", serif`;
          ctx.fillText(`Date of Issue : ${dateFormatted}`, bgImg.width / 2, (843.89 - 122.50) * scaleY);

          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        } else {
          const scale = 2;
          const canvas = createCanvas(bgImg.width * scale, bgImg.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.scale(scale, scale);
          ctx.drawImage(bgImg, 0, 0);

          const recipientName = (studentData.fullName || 'Recipient Name').toUpperCase();
          const category = studentData.category || 'For Outstanding Distinction & Excellence';
          const dateFormatted = formatIssueDate(studentData.letterIssuedAt, 'DD-MM-YYYY');
          const cleanRefno = String(studentData.refno || 'IHREO/2026/040').replace(/WCAEO/gi, 'IHREO');
          const cleanCertNo = String(studentData.certificateNumber || cleanRefno.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0040').replace(/WCAEO/gi, 'IHREO');

          // Top Left Reference Text
          const refText = `CIN NO:- U85499DL2025NPL459383\nLicence No:- 176566\nSl. No. ${cleanRefno}\nReg No. 459383`;
          ctx.textAlign = 'left';
          ctx.font = '7.5px Arial, sans-serif';
          ctx.fillStyle = '#1f2937';
          const lines = refText.split('\n');
          lines.forEach((line, i) => {
            ctx.fillText(line, 65, 55 + (i * 10));
          });

          // Photo inside center frame
          const rawBuf = await getPhotoBuffer(studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image);
          if (rawBuf) {
            const photo = await loadImage(rawBuf);
            renderPhotoOnCanvas(ctx, photo, PHOTO_CONFIGS['doctorate-ihreo'], 1, 1, 841.89, studentData.focalPoint);
          }

          // Recipient Name inside Name Capsule
          ctx.textAlign = 'center';
          ctx.font = 'bold 16.5px "Times New Roman", serif';
          ctx.fillStyle = '#111827';
          ctx.fillText(studentData.fullName || 'Recipient Name', bgImg.width / 2, 562);

          // Category
          ctx.font = 'bold 13.5px "Times New Roman", serif';
          ctx.fillStyle = '#cc2020';
          ctx.fillText(category, bgImg.width / 2, 642);

          // Date of Issue
          ctx.font = '9.5px Arial, sans-serif';
          ctx.fillStyle = '#1f2937';
          ctx.fillText(`Date of Issue : ${dateFormatted}`, bgImg.width / 2, 704);
          await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
          fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
        }
      } else {
        if (!fs.existsSync(pngPath)) fs.writeFileSync(pngPath, Buffer.from([]));
      }
    } catch (pngErr) {
      console.warn('PNG generation warning:', pngErr.message);
      if (!fs.existsSync(pngPath)) fs.writeFileSync(pngPath, Buffer.from([]));
    }
  } catch (err) {
    console.error(`Certificate generation error (${templateId}):`, err);
  }

  return {
    templateId,
    pngUrl: `/uploads/certificates/${name}.png`,
    pdfUrl: `/uploads/certificates/${name}.pdf`,
    pdfBytes
  };
};

// ── Universal ID Card ────────────────────────────────────────────────────────
export const generateIdCard = async (studentData, customDomain) => {
  const templateId = 'universal-id-card';
  const sanitize = (s) => String(s).replace(/[\/\s:\\]/g, '_');
  const cleanRef = String(studentData.refno || 'IHREO_2026_040').replace(/WCAEO/gi, 'IHREO');
  const cleanCertNo = String(studentData.certificateNumber || cleanRef.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0040').replace(/WCAEO/gi, 'IHREO');
  const name = `${sanitize(cleanRef)}-id-card`;
  const pdfPath = path.join(uploadsDir, `${name}.pdf`);
  const pngPath = path.join(uploadsDir, `${name}.png`);
  let pdfBytes = null;
  try {
    const idTemplatePath = findTemplateFile('universal-id-card', ['.pdf']) || path.join(templatesDir, 'universal-id-card.pdf');
    const baseDoc = await PDFDocument.load(fs.readFileSync(idTemplatePath));
    const fontBold = await baseDoc.embedFont(StandardFonts.HelveticaBold);
    const page = baseDoc.getPage(0);

    // 1. Sl No in top black bar
    page.drawText(`Sl. No. ${cleanRef}`, { x: 130, y: 126.5, size: 9.5, font: fontBold, color: rgb(1, 1, 1) });

    // 2. Top Right QR Code
    try {
      const domain = resolveAppDomain(customDomain);
      const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
      const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 100 });
      const qrImg = await baseDoc.embedPng(qrBuf);
      page.drawImage(qrImg, { x: 227.72, y: 85.90, width: 28.35, height: 28.35 });
    } catch (qrErr) {
      console.warn('ID Card QR Code error:', qrErr.message);
    }

    // 3. Recipient Photo inside left frame
    await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['universal-id-card']);

    // 4. Dynamic Fields (Name, Designation, Nationality, Date)
    const dateFormatted = studentData.letterIssuedAt
      ? new Date(studentData.letterIssuedAt).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-')
      : new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-');

    page.drawText(`: ${studentData.fullName || 'Member Name'}`, { x: 114, y: 70, size: 7.5, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    page.drawText(`: ${studentData.designation || 'National Member'}`, { x: 114, y: 58, size: 7.5, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    page.drawText(`: ${studentData.nationality || 'Indian'}`, { x: 114, y: 46, size: 7.5, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
    page.drawText(`: ${dateFormatted}`, { x: 114, y: 35, size: 7.5, font: fontBold, color: rgb(0.1, 0.1, 0.1) });

    await renderOfficialLogosOnPdfPage(baseDoc, page, templateId);
    pdfBytes = await baseDoc.save();
    fs.writeFileSync(pdfPath, pdfBytes);
    if (!fs.existsSync(pngPath)) fs.writeFileSync(pngPath, Buffer.from([]));
  } catch (err) {
    console.error('ID Card generation error:', err);
  }
  return {
    templateId,
    pngUrl: `/uploads/certificates/${name}.png`,
    pdfUrl: `/uploads/certificates/${name}.pdf`,
    pdfBytes
  };
};

// ── Universal Membership Certificate ────────────────────────────────────────
export const generateMembershipCert = async (studentData, customDomain) => {
  const templateId = 'universal-membership-certificate';
  const sanitize = (s) => String(s).replace(/[\/\s:\\]/g, '_');
  const cleanRef = String(studentData.refno || 'IHREO_2026_040').replace(/WCAEO/gi, 'IHREO');
  const cleanCertNo = String(studentData.certificateNumber || cleanRef.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0040').replace(/WCAEO/gi, 'IHREO');
  const name = `${sanitize(cleanRef)}-membership`;
  const pdfPath = path.join(uploadsDir, `${name}.pdf`);
  const pngPath = path.join(uploadsDir, `${name}.png`);
  let pdfBytes = null;
  try {
    const memTemplatePath = findTemplateFile('universal-membership-certificate', ['.pdf']) || path.join(templatesDir, 'universal-membership-certificate.pdf');
    const baseDoc = await PDFDocument.load(fs.readFileSync(memTemplatePath));
    const fontTimesBold = await baseDoc.embedFont(StandardFonts.TimesRomanBold);
    const fontHelv = await baseDoc.embedFont(StandardFonts.Helvetica);
    const page = baseDoc.getPage(0);
    const { width: mW } = page.getSize();

    // 1. Top Left CIN, Licence & Sl. No., Reg No.
    const slNoStr = cleanRef.includes('459383') ? cleanRef : `459383/${cleanRef.replace(/^IHREO\/?/, 'IHREO')}`;
    const refText = `CIN NO.:- U85499DL2025NPL459383\nLicence No:- 176566\nSl. No. ${slNoStr}\nReg No. 459383`;
    page.drawText(refText, {
      x: 93.0,
      y: 740.0,
      size: 7.8,
      font: fontHelv,
      color: rgb(0.12, 0.12, 0.12),
      lineHeight: 11.9
    });

    // 2. Top Right QR Code
    try {
      const domain = resolveAppDomain(customDomain);
      const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
      const qrBuf = await QRCode.toBuffer(verifyUrl, { type: 'png', margin: 1, width: 120 });
      const qrImg = await baseDoc.embedPng(qrBuf);
      page.drawImage(qrImg, { x: 442.63, y: 686.92, width: 56.90, height: 56.90 });
    } catch (qrErr) {}

    // 3. Recipient Photo inside Center Slot
    await renderPhotoWithNativeClip(baseDoc, page, studentData, PHOTO_CONFIGS['universal-membership-certificate']);

    // 4. Recipient Name inside Bottom Capsule
    const rawName = studentData.fullName || studentData.name || 'Member Name';
    const nameStr = String(rawName).trim().toUpperCase();
    let nameSize = 16.5;
    while (nameSize > 9 && fontTimesBold.widthOfTextAtSize(nameStr, nameSize) > 310) {
      nameSize -= 0.5;
    }
    const nw = fontTimesBold.widthOfTextAtSize(nameStr, nameSize);
    page.drawText(nameStr, {
      x: (mW - nw) / 2,
      y: 266.5,
      size: nameSize,
      font: fontTimesBold,
      color: rgb(0.08, 0.08, 0.08)
    });

    // 5. Date of Issue centered above bottom logos
    const dateFormatted = studentData.letterIssuedAt
      ? new Date(studentData.letterIssuedAt).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-')
      : new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-');
    const dateStr = `Date of Issue : ${dateFormatted}`;
    const dw = fontHelv.widthOfTextAtSize(dateStr, 9.0);
    page.drawText(dateStr, {
      x: (mW - dw) / 2,
      y: 181.0,
      size: 9.0,
      font: fontHelv,
      color: rgb(0.12, 0.12, 0.12)
    });

    await renderOfficialLogosOnPdfPage(baseDoc, page, templateId);
    pdfBytes = await baseDoc.save();
    fs.writeFileSync(pdfPath, pdfBytes);

    // Also render PNG representation of membership certificate with NITI mark
    try {
      const memPngPath = findTemplateFile('universal-membership-certificate', ['.png']) || path.join(templatesDir, 'universal-membership-certificate.png');
      if (memPngPath && fs.existsSync(memPngPath)) {
        const { createCanvas, loadImage } = await import('canvas');
        const bgImg = await loadImage(memPngPath);
        const canvas = createCanvas(bgImg.width, bgImg.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bgImg, 0, 0);
        const scaleX = bgImg.width / mW;
        const scaleY = bgImg.height / page.getSize().height;
        const mH = page.getSize().height;

        ctx.fillStyle = '#1f2937';
        ctx.font = `${7.8 * scaleX}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = 'left';
        refText.split('\n').forEach((line, idx) => {
          ctx.fillText(line, 93.0 * scaleX, (mH - (740.0 - idx * 11.9)) * scaleY);
        });
        try {
          const domain = resolveAppDomain(customDomain);
          const verifyUrl = `${domain}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
          const qrBuf = await QRCode.toBuffer(verifyUrl, { margin: 1, width: Math.round(56.90 * scaleX) });
          const qrImg = await loadImage(qrBuf);
          ctx.drawImage(qrImg, 442.63 * scaleX, (mH - 686.92 - 56.90) * scaleY, 56.90 * scaleX, 56.90 * scaleY);
        } catch {}
        const rawPhotoBuf = await getPhotoBuffer(studentData.photoUrl || studentData.recipient_photo || studentData.photo || studentData.image);
        if (rawPhotoBuf) {
          const photo = await loadImage(rawPhotoBuf);
          renderPhotoOnCanvas(ctx, photo, PHOTO_CONFIGS['universal-membership-certificate'], scaleX, scaleY, mH, studentData.focalPoint);
        }
        ctx.textAlign = 'center';
        let cNameSize = 16.5;
        ctx.font = `bold ${cNameSize * scaleX}px "Times New Roman", serif`;
        while (cNameSize > 9 && ctx.measureText(nameStr).width > 310 * scaleX) {
          cNameSize -= 0.5;
          ctx.font = `bold ${cNameSize * scaleX}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#141414';
        ctx.fillText(nameStr, bgImg.width / 2, (mH - 266.5) * scaleY);
        ctx.font = `${9.0 * scaleX}px Arial, Helvetica, sans-serif`;
        ctx.fillText(dateStr, bgImg.width / 2, (mH - 181.0) * scaleY);
        await renderOfficialLogosOnCanvas(ctx, loadImage, templateId, canvas.width, canvas.height);
        const memPngBuf = canvas.toBuffer('image/png');
        fs.writeFileSync(pngPath, memPngBuf);
      }
    } catch {}
    if (!fs.existsSync(pngPath)) fs.writeFileSync(pngPath, Buffer.from([]));
  } catch (err) {
    console.error('Membership cert generation error:', err);
  }
  return {
    templateId,
    pngUrl: `/uploads/certificates/${name}.png`,
    pdfUrl: `/uploads/certificates/${name}.pdf`,
    pdfBytes
  };
};
