// Shared Logo Placement & Collision Detection Engine
// Used identically across server PDF/PNG generation, API routes, live preview, and Admin Calibrator.

export const OFFICIAL_LOGOS = {
  g20: {
    id: 'g20',
    label: 'G20 India',
    fullName: 'G20 Logo — One Earth • One Family • One Future',
    width: 1277,
    height: 603,
    aspectRatio: 1277 / 603,
    assetUrl: '/assets/official-logos/g20.png',
    filename: 'g20.png'
  },
  niti: {
    id: 'niti',
    label: 'NITI / Ashoka Emblem',
    fullName: 'Regd. by National Institute For Transforming India',
    width: 1103,
    height: 901,
    aspectRatio: 1103 / 901,
    assetUrl: '/assets/official-logos/niti.png',
    filename: 'niti.png'
  },
  mca: {
    id: 'mca',
    label: 'MCA',
    fullName: 'Ministry of Corporate Affairs, Government of India',
    width: 1010,
    height: 449,
    aspectRatio: 1010 / 449,
    assetUrl: '/assets/official-logos/mca.png',
    filename: 'mca.png'
  },
  msme: {
    id: 'msme',
    label: 'MSME',
    fullName: 'Micro, Small & Medium Enterprises, Government of India',
    width: 1253,
    height: 453,
    aspectRatio: 1253 / 453,
    assetUrl: '/assets/official-logos/msme.png',
    filename: 'msme.png'
  }
};

export const ALL_OFFICIAL_LOGO_IDS = ['g20', 'niti', 'mca', 'msme'];

const makeLogoBox = (logoId, x, y, height, extra = {}) => {
  const meta = OFFICIAL_LOGOS[logoId];
  const h = Number(height);
  const w = Number((h * meta.aspectRatio).toFixed(2));
  return {
    x: Number(x),
    y: Number(y),
    width: w,
    height: h,
    visible: true,
    ...extra
  };
};

// Complete inventory across all 14 certificate templates
// Coordinates use bottom-left origin in native PDF points matching page dimensions.
export const DEFAULT_TEMPLATE_LOGO_PROFILES = {
  'INDIAN SCIENTIST AWARD': {
    templateName: 'Indian Scientist Award',
    page: { width: 595.28, height: 856.13, orientation: 'portrait' },
    presentLogos: ['g20', 'niti', 'mca', 'msme'],
    missingLogos: [],
    approvedLogos: [],
    requiresManualReview: false,
    reviewReason: 'All four official marks are already incorporated in the master artwork.',
    logoPlacements: {},
    protectedZones: [
      { label: 'borders', x: 0, y: 0, width: 595.28, height: 856.13, isMarginFrame: true, margin: 40 },
      { label: 'ids', x: 70, y: 755, width: 170, height: 55 },
      { label: 'qr', x: 465, y: 742, width: 68, height: 68 }
    ]
  },

  'INTERNATIONAL BUSINESS EXCELLENCE AWARD': {
    templateName: 'International Business Excellence Award',
    page: { width: 595.28, height: 841.89, orientation: 'portrait' },
    presentLogos: ['g20', 'niti', 'mca', 'msme'],
    missingLogos: [],
    approvedLogos: [],
    requiresManualReview: false,
    reviewReason: 'All four official marks are already incorporated in the master artwork.',
    logoPlacements: {},
    protectedZones: [
      { label: 'ids', x: 78, y: 710, width: 165, height: 48 },
      { label: 'qr', x: 460, y: 702, width: 60, height: 60 }
    ]
  },

  'RASHTRIYA GAURAV RATAN SAMMAN': {
    templateName: 'Rashtriya Gaurav Ratan Samman',
    page: { width: 595.28, height: 841.89, orientation: 'portrait' },
    presentLogos: ['g20', 'niti', 'mca', 'msme'],
    missingLogos: [],
    approvedLogos: [],
    requiresManualReview: false,
    reviewReason: 'All four official marks are already incorporated in the master artwork.',
    logoPlacements: {},
    protectedZones: [
      { label: 'ids', x: 68, y: 718, width: 170, height: 55 },
      { label: 'qr', x: 462, y: 710, width: 64, height: 64 }
    ]
  },

  'ARYA BHUSHAN SAMAJ SEVA AWARD': {
    templateName: 'Arya Bhushan Samaj Seva Award',
    page: { width: 597.28, height: 843.89, orientation: 'portrait' },
    presentLogos: ['g20', 'niti', 'mca', 'msme'],
    missingLogos: [],
    approvedLogos: [],
    requiresManualReview: false,
    reviewReason: 'All four official marks are already incorporated in the master artwork.',
    logoPlacements: {},
    protectedZones: [
      { label: 'ids', x: 84, y: 740, width: 165, height: 48 },
      { label: 'qr', x: 462, y: 736, width: 48, height: 48 }
    ]
  },

  'Doctorate IHREO': {
    templateName: 'Honorary Doctorate Award',
    page: { width: 595.28, height: 841.89, orientation: 'portrait' },
    presentLogos: ['g20', 'niti', 'mca', 'msme'],
    missingLogos: [],
    approvedLogos: [],
    requiresManualReview: false,
    reviewReason: 'All four official marks are already incorporated in the master artwork.',
    logoPlacements: {},
    protectedZones: [
      { label: 'ids', x: 60, y: 740, width: 160, height: 48 },
      { label: 'qr', x: 446, y: 712, width: 78, height: 78 }
    ]
  },

  'universal-membership-certificate': {
    templateName: 'Certificate of Lifetime Membership',
    page: { width: 597.28, height: 843.89, orientation: 'portrait' },
    presentLogos: ['g20', 'mca', 'msme'],
    missingLogos: ['niti'],
    approvedLogos: ['niti'],
    requiresManualReview: false,
    reviewReason: 'NITI mark placed symmetrically alongside existing G20 mark in the open upper-header gap.',
    logoPlacements: {
      niti: makeLogoBox('niti', 255.0, 706.0, 52.0, { zone: 'header-center-left' })
    },
    protectedZones: [
      { label: 'ids', x: 90, y: 702, width: 140, height: 50 },
      { label: 'g20', x: 354, y: 702, width: 72, height: 60 },
      { label: 'qr', x: 440, y: 684, width: 62, height: 62 },
      { label: 'orgHeading', x: 140, y: 635, width: 320, height: 55 },
      { label: 'signatures', x: 90, y: 55, width: 415, height: 85 }
    ]
  },

  'Certificate of Appreciation': {
    templateName: 'Certificate of Appreciation',
    page: { width: 841.89, height: 595.28, orientation: 'landscape' },
    presentLogos: ['g20', 'mca', 'msme'],
    missingLogos: ['niti'],
    approvedLogos: ['niti'],
    requiresManualReview: false,
    reviewReason: 'NITI mark placed in the open lower-right footer symmetrically balancing G20 on the lower-left.',
    logoPlacements: {
      niti: makeLogoBox('niti', 640.0, 60.0, 56.0, { zone: 'footer-right' })
    },
    protectedZones: [
      { label: 'cornerLeafTopLeft', x: 0, y: 465, width: 200, height: 130 },
      { label: 'ihreoHeaderLeft', x: 60, y: 440, width: 165, height: 110 },
      { label: 'title', x: 235, y: 470, width: 465, height: 85 },
      { label: 'mcaTopRight', x: 695, y: 455, width: 95, height: 95 },
      { label: 'recipientName', x: 200, y: 315, width: 460, height: 65 },
      { label: 'body', x: 165, y: 205, width: 520, height: 95 },
      { label: 'goldMedal', x: 705, y: 300, width: 85, height: 100 },
      { label: 'g20BottomLeft', x: 58, y: 50, width: 140, height: 85 },
      { label: 'signaturesAndMsme', x: 235, y: 50, width: 375, height: 95 },
      { label: 'cornerLeafBottomRight', x: 745, y: 0, width: 97, height: 70 }
    ]
  },

  'BHARTIYA GAURAV RATAN SAMMAN': {
    templateName: 'Bhartiya Gaurav Ratan Samman',
    page: { width: 595.28, height: 841.89, orientation: 'portrait' },
    presentLogos: ['g20', 'niti'],
    missingLogos: ['mca', 'msme'],
    approvedLogos: ['mca', 'msme'],
    requiresManualReview: false,
    reviewReason: 'MCA and MSME marks centered symmetrically on a shared baseline between left and right Director seals.',
    logoPlacements: {
      mca: makeLogoBox('mca', 205.0, 85.0, 33.0, { zone: 'footer-center-left' }),
      msme: makeLogoBox('msme', 299.0, 85.0, 33.0, { zone: 'footer-center-right' })
    },
    protectedZones: [
      { label: 'ids', x: 82, y: 718, width: 175, height: 48 },
      { label: 'qr', x: 448, y: 700, width: 64, height: 64 },
      { label: 'nitiTop', x: 262, y: 685, width: 70, height: 115 },
      { label: 'g20Top', x: 336, y: 720, width: 85, height: 65 },
      { label: 'dateOfIssue', x: 195, y: 126, width: 195, height: 22 },
      { label: 'sigLeft', x: 72, y: 60, width: 92, height: 72 },
      { label: 'sigRight', x: 430, y: 60, width: 92, height: 72 },
      { label: 'recipientName', x: 120, y: 215, width: 355, height: 38 }
    ]
  },

  'INTERNATIONAL WOMEN ICON AWARD': {
    templateName: 'International Women Icon Award',
    page: { width: 595.28, height: 841.89, orientation: 'portrait' },
    presentLogos: [],
    missingLogos: ['g20', 'niti', 'mca', 'msme'],
    approvedLogos: ['g20', 'niti', 'mca', 'msme'],
    requiresManualReview: false,
    reviewReason: 'NITI and G20 flank the top IHREO emblem cleanly; MCA and MSME align symmetrically between Director lines in the footer.',
    logoPlacements: {
      niti: makeLogoBox('niti', 205.5, 724.0, 39.0, { zone: 'header-center-left' }),
      g20: makeLogoBox('g20', 365.0, 727.0, 35.0, { zone: 'header-center-right' }),
      mca: makeLogoBox('mca', 216.0, 66.0, 28.0, { zone: 'footer-center-left' }),
      msme: makeLogoBox('msme', 291.0, 66.0, 28.0, { zone: 'footer-center-right' })
    },
    protectedZones: [
      { label: 'ids', x: 64, y: 730, width: 138, height: 50 },
      { label: 'ihreoLogo', x: 256, y: 706, width: 84, height: 84 },
      { label: 'qr', x: 465, y: 713, width: 62, height: 62 },
      { label: 'dateAndCertNo', x: 105, y: 120, width: 385, height: 22 },
      { label: 'sigLeft', x: 100, y: 48, width: 108, height: 68 },
      { label: 'sigRight', x: 372, y: 48, width: 108, height: 68 }
    ]
  },

  'RASHTRIYA PADMA SHREE SAMMAN': {
    templateName: 'Rashtriya Padma Shree Samman',
    page: { width: 595.28, height: 841.89, orientation: 'portrait' },
    presentLogos: ['g20', 'niti'],
    missingLogos: ['mca', 'msme'],
    approvedLogos: ['mca', 'msme'],
    requiresManualReview: false,
    reviewReason: 'MCA and MSME flank the central gold lotus cleanly between Director seals on a common baseline.',
    logoPlacements: {
      mca: makeLogoBox('mca', 158.0, 92.0, 29.0, { zone: 'footer-center-left' }),
      msme: makeLogoBox('msme', 364.0, 92.0, 28.0, { zone: 'footer-center-right' })
    },
    protectedZones: [
      { label: 'ids', x: 44, y: 738, width: 185, height: 55 },
      { label: 'qr', x: 505, y: 656, width: 62, height: 62 },
      { label: 'dateOfIssue', x: 180, y: 144, width: 235, height: 24 },
      { label: 'sigLeft', x: 64, y: 50, width: 88, height: 74 },
      { label: 'footerOrgText', x: 205, y: 54, width: 185, height: 34 },
      { label: 'footerLotus', x: 268, y: 90, width: 60, height: 30 },
      { label: 'sigRight', x: 445, y: 50, width: 88, height: 74 }
    ]
  },

  'bhartiya-padma-bhushan-samman-new': {
    templateName: 'BHARTIYA PADMA BHUSHAN SAMMAN',
    page: { width: 595.28, height: 841.89, orientation: 'portrait' },
    presentLogos: [],
    missingLogos: ['g20', 'niti', 'mca', 'msme'],
    approvedLogos: ['g20', 'niti', 'mca', 'msme'],
    requiresManualReview: false,
    reviewReason: 'NITI and G20 sit cleanly in open top-header spans; MCA and MSME flank the central IHREO medallion between Director signatures.',
    logoPlacements: {
      niti: makeLogoBox('niti', 199.0, 722.0, 38.0, { zone: 'header-center-left' }),
      g20: makeLogoBox('g20', 370.0, 726.0, 34.0, { zone: 'header-center-right' }),
      mca: makeLogoBox('mca', 207.0, 93.0, 23.0, { zone: 'footer-center-left' }),
      msme: makeLogoBox('msme', 335.0, 93.0, 23.0, { zone: 'footer-center-right' })
    },
    protectedZones: [
      { label: 'leftSwirl', x: 0, y: 0, width: 72, height: 841.89 },
      { label: 'rightSwirl', x: 523, y: 0, width: 72.28, height: 841.89 },
      { label: 'ids', x: 72, y: 735, width: 120, height: 50 },
      { label: 'ihreoLogo', x: 250, y: 702, width: 96, height: 78 },
      { label: 'qr', x: 465, y: 716, width: 60, height: 60 },
      { label: 'orgHeading', x: 145, y: 635, width: 310, height: 52 },
      { label: 'dateAndCertNo', x: 120, y: 126, width: 355, height: 22 },
      { label: 'sigLeft', x: 100, y: 50, width: 102, height: 74 },
      { label: 'ihreoMedallion', x: 263, y: 50, width: 69, height: 70 },
      { label: 'sigRight', x: 403, y: 50, width: 102, height: 74 }
    ]
  },

  'Bhartiya Padma Bhushan Samman': {
    templateName: 'Bhartiya Padma Bhushan Samman',
    page: { width: 597.20, height: 843.92, orientation: 'portrait' },
    presentLogos: ['g20', 'niti', 'msme'],
    missingLogos: ['mca'],
    approvedLogos: ['mca'],
    requiresManualReview: false,
    reviewReason: 'MCA mark placed cleanly beside existing MSME mark on the footer baseline between the two Director seals.',
    logoPlacements: {
      mca: makeLogoBox('mca', 363.0, 75.0, 34.0, { zone: 'footer-center-right' })
    },
    protectedZones: [
      { label: 'ids', x: 64, y: 726, width: 175, height: 55 },
      { label: 'qr', x: 476, y: 716, width: 66, height: 66 },
      { label: 'dateOfIssue', x: 240, y: 124, width: 120, height: 20 },
      { label: 'sigLeft', x: 60, y: 52, width: 112, height: 74 },
      { label: 'msmeFooter', x: 232, y: 60, width: 122, height: 64 },
      { label: 'sigRight', x: 447, y: 52, width: 100, height: 74 }
    ]
  },

  'IHREO Honorary Doctorate Selection Letter 2027': {
    templateName: 'IHREO Honorary Doctorate Selection Letter 2027',
    page: { width: 595.28, height: 841.89, orientation: 'portrait' },
    presentLogos: [],
    missingLogos: ['g20', 'niti', 'mca', 'msme'],
    approvedLogos: ['g20', 'niti', 'mca', 'msme'],
    requiresManualReview: false,
    reviewReason: 'All four official marks aligned evenly along the open lower-left footer band opposite the Authorised Signatory seal, clearing the body copy and bottom rule.',
    logoPlacements: {
      g20: makeLogoBox('g20', 42.0, 96.0, 33.0, { zone: 'footer-left-1' }),
      niti: makeLogoBox('niti', 128.0, 93.0, 39.0, { zone: 'footer-left-2' }),
      mca: makeLogoBox('mca', 192.0, 97.0, 31.0, { zone: 'footer-left-3' }),
      msme: makeLogoBox('msme', 278.0, 97.0, 31.0, { zone: 'footer-left-4' })
    },
    protectedZones: [
      { label: 'letterheadTop', x: 0, y: 705, width: 595.28, height: 137 },
      { label: 'letterBody', x: 38, y: 175, width: 520, height: 525 },
      { label: 'letterSignatureRight', x: 395, y: 72, width: 165, height: 155 },
      { label: 'letterFooter', x: 0, y: 0, width: 595.28, height: 74 }
    ]
  },

  'universal-id-card': {
    templateName: 'Universal ID Card',
    page: { width: 270.0, height: 144.0, orientation: 'landscape' },
    presentLogos: ['niti', 'mca', 'msme'],
    missingLogos: ['g20'],
    approvedLogos: [],
    requiresManualReview: true,
    reviewReason: 'Compact 270×144pt ID card with full header banner, photo/QR, personal fields, and footer strip; insufficient unobstructed whitespace for G20.',
    logoPlacements: {},
    protectedZones: [
      { label: 'cardAll', x: 0, y: 0, width: 270, height: 144 }
    ]
  }
};

export const canonicalizeTemplateId = (templateId) => {
  const raw = String(templateId || '').trim();
  if (DEFAULT_TEMPLATE_LOGO_PROFILES[raw]) return raw;
  const lower = raw.toLowerCase();
  if (lower.includes('appreciation')) return 'Certificate of Appreciation';
  if (lower.includes('selection letter') || (lower.includes('doctorate') && lower.includes('letter'))) return 'IHREO Honorary Doctorate Selection Letter 2027';
  if (lower.includes('women') && lower.includes('icon')) return 'INTERNATIONAL WOMEN ICON AWARD';
  if (lower.includes('scientist')) return 'INDIAN SCIENTIST AWARD';
  if (lower.includes('international') || (lower.includes('business') && lower.includes('excellence'))) return 'INTERNATIONAL BUSINESS EXCELLENCE AWARD';
  if (lower.includes('rashtriya') && (lower.includes('gaurav') || lower.includes('ratan'))) return 'RASHTRIYA GAURAV RATAN SAMMAN';
  if (lower.includes('gaurav') || lower.includes('ratan')) return 'BHARTIYA GAURAV RATAN SAMMAN';
  if (lower.includes('shree') || (lower.includes('rashtriya') && lower.includes('padma'))) return 'RASHTRIYA PADMA SHREE SAMMAN';
  if (lower.includes('padma-bhushan-samman-new') || (lower.includes('bhushan') && (lower.includes('-new') || lower.includes('updated')))) return 'bhartiya-padma-bhushan-samman-new';
  if (lower.includes('padma')) return 'Bhartiya Padma Bhushan Samman';
  if (lower.includes('arya') || lower.includes('samaj')) return 'ARYA BHUSHAN SAMAJ SEVA AWARD';
  if (lower.includes('membership')) return 'universal-membership-certificate';
  if (lower.includes('id-card') || lower === 'id card') return 'universal-id-card';
  if (lower.includes('doctorate')) return 'Doctorate IHREO';
  return raw;
};

export const checkRectOverlap = (a, b, minGap = 1.5) => {
  if (!a || !b) return false;
  if (b.isMarginFrame) {
    const m = b.margin || 24;
    return a.x < m || a.y < m || (a.x + a.width) > (b.width - m) || (a.y + a.height) > (b.height - m);
  }
  return !(
    (a.x + a.width + minGap) <= b.x ||
    (b.x + b.width + minGap) <= a.x ||
    (a.y + a.height + minGap) <= b.y ||
    (b.y + b.height + minGap) <= a.y
  );
};

// Enforce exact original aspect ratio via object-fit: contain inside target rect
export const containLogoRect = (logoId, rawRect) => {
  const meta = OFFICIAL_LOGOS[logoId];
  if (!meta || !rawRect) return null;
  const maxW = Number(rawRect.width) || (Number(rawRect.height || 30) * meta.aspectRatio);
  const maxH = Number(rawRect.height) || (maxW / meta.aspectRatio);
  let drawW = maxW;
  let drawH = drawW / meta.aspectRatio;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH * meta.aspectRatio;
  }
  const offsetX = (maxW - drawW) / 2;
  const offsetY = (maxH - drawH) / 2;
  return {
    x: Number((Number(rawRect.x) + offsetX).toFixed(2)),
    y: Number((Number(rawRect.y) + offsetY).toFixed(2)),
    width: Number(drawW.toFixed(2)),
    height: Number(drawH.toFixed(2))
  };
};

export const validateLogoPlacement = (logoId, rect, profile, otherRects = []) => {
  const collisions = [];
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return { valid: false, collisions: ['invalid-dimensions'] };
  }
  const page = profile?.page || { width: 595.28, height: 841.89 };
  const margin = Math.min(24, page.width * 0.04);
  if (rect.x < margin || rect.y < margin || (rect.x + rect.width) > (page.width - margin) || (rect.y + rect.height) > (page.height - margin)) {
    collisions.push('page-border-margin');
  }
  for (const zone of (profile?.protectedZones || [])) {
    if (checkRectOverlap(rect, zone, 1.5)) {
      collisions.push(zone.label || 'protected-zone');
    }
  }
  for (const other of otherRects) {
    if (other.logoId !== logoId && checkRectOverlap(rect, other.rect, 4.0)) {
      collisions.push(`logo:${other.logoId}`);
    }
  }
  return {
    valid: collisions.length === 0,
    collisions
  };
};

export const resolveEffectiveLogoPlacements = (templateId, configJson = null) => {
  const canonicalId = canonicalizeTemplateId(templateId);
  const profile = DEFAULT_TEMPLATE_LOGO_PROFILES[canonicalId];
  if (!profile) {
    return {
      canonicalId,
      profile: null,
      presentLogos: [],
      missingLogos: [],
      approvedLogos: [],
      placements: [],
      rejected: [],
      passedOverlapCheck: true
    };
  }

  const presentLogos = Array.isArray(configJson?.presentLogos) ? configJson.presentLogos : profile.presentLogos;
  const missingLogos = Array.isArray(configJson?.missingLogos) ? configJson.missingLogos : profile.missingLogos;
  const approvedLogos = Array.isArray(configJson?.approvedLogos) ? configJson.approvedLogos : profile.approvedLogos;
  const placementMap = {
    ...(profile.logoPlacements || {}),
    ...((configJson && typeof configJson.logoPlacements === 'object' && configJson.logoPlacements) ? configJson.logoPlacements : {})
  };

  const placements = [];
  const rejected = [];
  const acceptedRects = [];

  for (const logoId of approvedLogos) {
    if (!OFFICIAL_LOGOS[logoId]) continue;
    // Never duplicate a logo already statically present on the template
    if (presentLogos.includes(logoId) && !configJson?.allowDuplicateOverride) {
      rejected.push({ logoId, reason: 'already-present-in-template' });
      continue;
    }
    const raw = placementMap[logoId];
    if (!raw || raw.visible === false) {
      rejected.push({ logoId, reason: raw?.visible === false ? 'hidden-by-config' : 'no-placement-coordinates' });
      continue;
    }
    const contained = containLogoRect(logoId, raw);
    const check = validateLogoPlacement(logoId, contained, profile, acceptedRects);
    if (!check.valid) {
      rejected.push({ logoId, rect: contained, reason: 'collision-detected', collisions: check.collisions });
      continue;
    }
    acceptedRects.push({ logoId, rect: contained });
    placements.push({
      logoId,
      ...contained,
      zone: raw.zone || 'custom',
      meta: OFFICIAL_LOGOS[logoId]
    });
  }

  return {
    canonicalId,
    profile,
    presentLogos,
    missingLogos,
    approvedLogos,
    placements,
    rejected,
    passedOverlapCheck: rejected.filter((r) => r.reason === 'collision-detected').length === 0
  };
};

export const buildLogoAuditReport = (configsByTemplate = {}) => {
  return Object.keys(DEFAULT_TEMPLATE_LOGO_PROFILES).map((templateId) => {
    const cfg = configsByTemplate[templateId] || null;
    const resolved = resolveEffectiveLogoPlacements(templateId, cfg);
    const p = resolved.profile;
    return {
      templateId,
      templateName: p.templateName,
      page: p.page,
      presentLogos: resolved.presentLogos,
      missingLogos: resolved.missingLogos,
      approvedLogos: resolved.approvedLogos,
      logosAdded: resolved.placements.map((pl) => ({
        logoId: pl.logoId,
        x: pl.x,
        y: pl.y,
        width: pl.width,
        height: pl.height,
        zone: pl.zone
      })),
      rejected: resolved.rejected,
      passedOverlapCheck: resolved.passedOverlapCheck,
      requiresManualReview: Boolean(cfg?.requiresManualReview ?? p.requiresManualReview),
      reviewReason: p.reviewReason
    };
  });
};
