import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft, Upload, Check, AlertCircle, Eye, Search, Sparkles, X, CheckSquare, Square } from 'lucide-react';
import QRCode from 'qrcode';
import api from '../api/axiosClient';
import { resolveEffectiveLogoPlacements } from '../../shared/logoPlacementEngine';

const DEFAULT_CERTIFICATE_TEMPLATES = [
  { id: 'Certificate of Appreciation', label: 'Certificate of Appreciation', category: 'Appreciation', previewUrl: '/assets/certificate-templates/Certificate%20of%20Appreciation.png' },
  { id: 'INDIAN SCIENTIST AWARD', label: 'Indian Scientist Award', category: 'Honorary Awards', previewUrl: '/assets/certificate-templates/INDIAN%20SCIENTIST%20AWARD.png' },
  { id: 'INTERNATIONAL BUSINESS EXCELLENCE AWARD', label: 'International Business Excellence Award', category: 'Honorary Awards', previewUrl: '/assets/certificate-templates/INTERNATIONAL%20BUSINESS%20EXCELLENCE%20AWARD.png' },
  { id: 'INTERNATIONAL WOMEN ICON AWARD', label: 'International Women Icon Award', category: 'Honorary Awards', previewUrl: '/assets/certificate-templates/INTERNATIONAL%20WOMEN%20ICON%20AWARD.png' },
  { id: 'BHARTIYA GAURAV RATAN SAMMAN', label: 'Bhartiya Gaurav Ratan Samman', category: 'Honorary Awards', previewUrl: '/assets/certificate-templates/BHARTIYA%20GAURAV%20RATAN%20SAMMAN.png' },
  { id: 'RASHTRIYA GAURAV RATAN SAMMAN', label: 'Rashtriya Gaurav Ratan Samman', category: 'Honorary Awards', previewUrl: '/assets/certificate-templates/RASHTRIYA%20GAURAV%20RATAN%20SAMMAN.png' },
  { id: 'RASHTRIYA PADMA SHREE SAMMAN', label: 'Rashtriya Padma Shree Samman', category: 'Honorary Awards', previewUrl: '/assets/certificate-templates/RASHTRIYA%20PADMA%20SHREE%20SAMMAN.png' },
  { id: 'Bhartiya Padma Bhushan Samman', label: 'Bhartiya Padma Bhushan Samman', category: 'Honorary Awards', previewUrl: '/assets/certificate-templates/Bhartiya%20Padma%20Bhushan%20Samman.png' },
  { id: 'bhartiya-padma-bhushan-samman-new', label: 'BHARTIYA PADMA BHUSHAN SAMMAN', category: 'Honorary Awards', previewUrl: '/assets/certificate-templates/bhartiya-padma-bhushan-samman-new.png' },
  { id: 'ARYA BHUSHAN SAMAJ SEVA AWARD', label: 'Arya Bhushan Samaj Seva Award', category: 'Honorary Awards', previewUrl: '/assets/certificate-templates/ARYA%20BHUSHAN%20SAMAJ%20SEVA%20AWARD.png' },
  { id: 'Doctorate IHREO', label: 'Honorary Doctorate Award', category: 'Academic & Honorary', previewUrl: '/assets/certificate-templates/Doctorate%20IHREO.png' },
  { id: 'IHREO Honorary Doctorate Selection Letter 2027', label: 'IHREO Honorary Doctorate Selection Letter 2027', category: 'Academic & Honorary', previewUrl: '/assets/certificate-templates/IHREO%20Honorary%20Doctorate%20Selection%20Letter%202027.png' },
  { id: 'universal-membership-certificate', label: 'Certificate of Lifetime Membership', category: 'Membership', previewUrl: '/assets/certificate-templates/universal-membership-certificate.png' },
  { id: 'universal-id-card', label: 'Universal ID Card', category: 'Identity Card', previewUrl: '/assets/certificate-templates/universal-id-card.png' }
];

const templateRequiresPhoto = (tid) => {
  const lower = String(tid || '').toLowerCase();
  if (lower.includes('appreciation')) return false;
  if (lower.includes('selection letter') || (lower.includes('doctorate') && lower.includes('letter'))) return false;
  return true;
};

const StudentForm = () => {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    refno: '',
    cin_no: 'U85499DL2025NPL459383',
    licence_no: '176566',
    reg_no: '459383',
    serial_no: '',
    fullName: '',
    fathersHusbandName: '',
    address: '',
    email: '',
    phoneNumber: '',
    dateOfBirth: '',
    letterIssuedAt: new Date().toISOString().split('T')[0],
    certificateNumber: '',
    category: '',
    bloodGroup: 'O+',
    nationality: 'Indian',
    designation: '',
    eventId: '',
    subjectId: '',
    certificateTemplateIds: [],
    photoUrl: '',
    status: 'Active'
  });

  const [events, setEvents] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [templates, setTemplates] = useState(DEFAULT_CERTIFICATE_TEMPLATES);
  const [designations, setDesignations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Template Picker State
  const [selectedCategoryTab, setSelectedCategoryTab] = useState('All');
  const [templateSearch, setTemplateSearch] = useState('');
  const [previewingTemplate, setPreviewingTemplate] = useState(null);
  const previewCanvasRef = useRef(null);

  const bloodGroupOptions = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  const commonCountries = ['Indian', 'American', 'British', 'Canadian', 'Australian', 'German', 'French', 'Emirati', 'Nepalese', 'Bangladeshi'];

  const categoryTabs = ['All', 'Academic & Honorary', 'Membership', 'Identity Card'];

  useEffect(() => {
    loadOptions();
    if (isEdit) {
      loadStudent();
    } else {
      loadAutoNumbers();
    }
  }, [id]);

  const loadOptions = async () => {
    try {
      const [eventsRes, subjectsRes, templatesRes, designationsRes] = await Promise.allSettled([
        api.get('/events'),
        api.get('/subjects'),
        api.get('/certificate-templates'),
        api.get('/designations')
      ]);

      const eventsData = eventsRes.status === 'fulfilled' && Array.isArray(eventsRes.value?.data) ? eventsRes.value.data : [];
      const subjectsData = subjectsRes.status === 'fulfilled' && Array.isArray(subjectsRes.value?.data) ? subjectsRes.value.data : [];
      const templatesData = templatesRes.status === 'fulfilled' && Array.isArray(templatesRes.value?.data) && templatesRes.value.data.length > 0
        ? templatesRes.value.data
        : DEFAULT_CERTIFICATE_TEMPLATES;
      const designationsData = designationsRes.status === 'fulfilled' && Array.isArray(designationsRes.value?.data) ? designationsRes.value.data : [];

      setEvents(eventsData);
      setSubjects(subjectsData);
      setTemplates(templatesData);
      setDesignations(designationsData);

      // Default select first event, subject, and all templates if new
      if (!isEdit) {
        setFormData((prev) => ({
          ...prev,
          eventId: prev.eventId || (eventsData[0]?._id || ''),
          subjectId: prev.subjectId || (subjectsData[0]?._id || ''),
          certificateTemplateIds: (Array.isArray(prev.certificateTemplateIds) && prev.certificateTemplateIds.length > 0)
            ? prev.certificateTemplateIds
            : (templatesData.length > 0 ? templatesData.map((t) => t.id) : ['Doctorate IHREO'])
        }));
      }
    } catch (err) {
      console.error('Failed to load form options:', err);
    }
  };

  const loadAutoNumbers = async () => {
    try {
      const res = await api.get('/students/auto-numbers');
      if (res.data?.refno && res.data?.certificateNumber) {
        setFormData((prev) => ({
          ...prev,
          refno: prev.refno || res.data.refno,
          certificateNumber: prev.certificateNumber || res.data.certificateNumber
        }));
      }
    } catch (err) {
      console.error('Failed to auto-generate numbers:', err);
    }
  };

  const loadStudent = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/students/${id}`);
      const data = res.data;
      if (data) {
        setFormData({
          ...data,
          cin_no: data.cin_no || 'U85499DL2025NPL459383',
          licence_no: data.licence_no || '176566',
          reg_no: data.reg_no || '459383',
          serial_no: data.serial_no || '',
          dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth).toISOString().split('T')[0] : '',
          letterIssuedAt: data.letterIssuedAt ? new Date(data.letterIssuedAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
          eventId: typeof data.eventId === 'object' && data.eventId ? data.eventId._id : data.eventId,
          subjectId: typeof data.subjectId === 'object' && data.subjectId ? data.subjectId._id : data.subjectId,
          certificateTemplateIds: Array.isArray(data.certificateTemplateIds) ? data.certificateTemplateIds : []
        });
      }
    } catch (err) {
      setError('Failed to load student details.');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleTemplateToggle = (templateId) => {
    setFormData((prev) => {
      const current = Array.isArray(prev.certificateTemplateIds) ? prev.certificateTemplateIds : [];
      const isAdding = !current.includes(templateId);
      const updated = isAdding
        ? [...current, templateId]
        : current.filter((t) => t !== templateId);
      const lowerTid = String(templateId || '').toLowerCase();
      const isPadmaShree = lowerTid.includes('shree') || (lowerTid.includes('rashtriya') && lowerTid.includes('padma'));
      const nextCategory = (isAdding && isPadmaShree && !String(prev.category || '').trim())
        ? 'Excellence in Consciousness & Human Transformation'
        : prev.category;
      return { ...prev, certificateTemplateIds: updated, category: nextCategory };
    });
  };

  const handleSelectAllTemplates = () => {
    const allIds = Array.isArray(templates) ? templates.map((t) => t?.id).filter(Boolean) : [];
    setFormData((prev) => ({ ...prev, certificateTemplateIds: allIds }));
  };

  const handleClearTemplates = () => {
    setFormData((prev) => ({ ...prev, certificateTemplateIds: [] }));
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      setError('Photo size exceeds 15MB limit.');
      return;
    }

    setUploadingPhoto(true);
    setError('');

    const reader = new FileReader();
    reader.onload = () => {
      const rawBase64 = reader.result;
      // Preserve high resolution for crisp print-quality output (downscale only if exceeding 2400px)
      const img = new Image();
      img.onload = () => {
        const maxDim = 2400;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const optimizedBase64 = canvas.toDataURL('image/jpeg', 0.95);
          setFormData((prev) => ({ ...prev, photoUrl: optimizedBase64 }));
        } else {
          setFormData((prev) => ({ ...prev, photoUrl: rawBase64 }));
        }
        setUploadingPhoto(false);
      };
      img.onerror = () => {
        setFormData((prev) => ({ ...prev, photoUrl: rawBase64 }));
        setUploadingPhoto(false);
      };
      img.src = rawBase64;
    };
    reader.onerror = () => {
      setError('Failed to read selected photo file.');
      setUploadingPhoto(false);
    };
    reader.readAsDataURL(file);
  };

  const [previewLoading, setPreviewLoading] = useState(false);

  // Live Canvas Rendering inside Preview Modal
  useEffect(() => {
    if (!previewingTemplate || !previewCanvasRef.current) return;
    let isCancelled = false;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    setPreviewLoading(true);

    const candidateUrls = [
      `/assets/certificate-templates/${encodeURIComponent(previewingTemplate.id)}.png`,
      `/certificate-templates/${encodeURIComponent(previewingTemplate.id)}.png`,
      `/assets/certificate-templates/Doctorate IHREO.png`,
      `/certificate-templates/Doctorate IHREO.png`,
      `/api/certificate-templates/${encodeURIComponent(previewingTemplate.id)}/preview`,
      previewingTemplate.previewUrl
    ].filter(Boolean);

    let urlIdx = 0;
    const bgImg = new Image();

    // Helper to draw rounded rectangle cross-environment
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
      ctx.lineTo(x + r, y);
      ctx.arcTo(x, y, x + r, y, r);
      ctx.closePath();
    };

    const PHOTO_CONFIGS = {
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

    const renderPhotoOnCanvas = (ctx, photo, cfg, scaleX, scaleY, pageHeight, focalPoint) => {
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

    const drawCertificate = (img) => {
      canvas.width = img.width || 700;
      canvas.height = img.height || 1000;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const pW = canvas.width;
      const pH = canvas.height;
      const name = (formData.fullName || 'Recipient Full Name').toUpperCase();
      const category = formData.category || 'For Outstanding Distinction & Excellence';
      const dateFormatted = (() => {
        const raw = formData.letterIssuedAt ? String(formData.letterIssuedAt).trim().split('T')[0] : '';
        if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw.split('-').reverse().join('-');
        if (/^\d{2}-\d{2}-\d{4}$/.test(raw)) return raw;
        return new Date().toISOString().split('T')[0].split('-').reverse().join('-');
      })();

      const lowerId = String(previewingTemplate.id || '').toLowerCase();

      if (lowerId.includes('appreciation')) {
        const scaleX = pW / 841.8898;
        const scaleY = pH / 595.2756;

        const rawName = String(formData.fullName || 'Recipient Full Name').trim();
        ctx.textAlign = 'center';
        let namePx = Math.round(40.5 * scaleX);
        ctx.font = `${namePx}px "Times New Roman", Times, serif`;
        while (namePx > Math.round(18.0 * scaleX) && ctx.measureText(rawName).width > 440 * scaleX) {
          namePx -= 1;
          ctx.font = `${namePx}px "Times New Roman", Times, serif`;
        }
        ctx.fillStyle = '#111827';
        ctx.fillText(rawName, 430.42 * scaleX, (595.2756 - 327.13) * scaleY);
      } else if (lowerId.includes('scientist')) {
        const scaleX = pW / 595.28;
        const scaleY = pH / 856.13;

        const cinNo = formData.cin_no || 'U85499DL2025NPL459383';
        const licenceNo = formData.licence_no || '176566';
        const slNo = formData.serial_no || (formData.refno ? (formData.refno.includes('459383') ? formData.refno : `459383/${formData.refno.replace(/^IHREO\/?/, 'IHREO')}`) : '459383/IHREO027');
        const regNo = formData.reg_no || '459383';

        // 1. Top Left 4 Lines
        ctx.fillStyle = '#111827';
        const idPx = Math.round(10.0 * scaleX);
        ctx.font = `${idPx}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(`CIN NO:- ${cinNo}`, 74.41 * scaleX, (856.13 - 799.28) * scaleY);
        ctx.fillText(`Licence No:- ${licenceNo}`, 74.41 * scaleX, (856.13 - 786.74) * scaleY);
        ctx.fillText(`Sl. No. ${slNo}`, 74.41 * scaleX, (856.13 - 774.20) * scaleY);
        ctx.fillText(`Reg No. ${regNo}`, 74.41 * scaleX, (856.13 - 761.65) * scaleY);

        // 2. Top-Right QR Code
        const cleanCertNo = String(formData.certificateNumber || slNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0027').replace(/WCAEO/gi, 'IHREO');
        const verifyUrl = `${window.location.origin}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
        QRCode.toDataURL(verifyUrl, { margin: 1, width: Math.max(120, Math.round(61.03 * scaleX)), errorCorrectionLevel: 'M' })
          .then((qrDataUrl) => {
            const qImg = new Image();
            qImg.onload = () => {
              ctx.drawImage(qImg, 468.20 * scaleX, (856.13 - 744.93 - 61.03) * scaleY, 61.03 * scaleX, 61.03 * scaleY);
            };
            qImg.src = qrDataUrl;
          })
          .catch(() => {});

        // 3. Recipient Photo inside original rounded gold frame
        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['indian-scientist-award'], scaleX, scaleY, 856.13, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }

        // 4. Recipient Full Name
        const rawName = String(formData.fullName || 'Recipient Full Name').trim();
        ctx.textAlign = 'center';
        let namePx = Math.round(17.5 * scaleX);
        ctx.font = `bold ${namePx}px "Times New Roman", serif`;
        while (namePx > Math.round(10.0 * scaleX) && ctx.measureText(rawName).width > 248 * scaleX) {
          namePx -= 1;
          ctx.font = `bold ${namePx}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#171723';
        ctx.fillText(rawName, pW / 2, (856.13 - 329.83) * scaleY);

        // 5. Dynamic Award Category (red bold italic)
        let rawCat = formData.category || formData.awardSubject || formData.subject || 'Science & Research';
        let cleanCat = String(rawCat).trim();
        if (!cleanCat) cleanCat = 'Science & Research';
        let catPx = Math.round(13.5 * scaleX);
        ctx.font = `italic bold ${catPx}px "Times New Roman", serif`;
        while (catPx > Math.round(8.5 * scaleX) && ctx.measureText(cleanCat).width > 340 * scaleX) {
          catPx -= 1;
          ctx.font = `italic bold ${catPx}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#e11926';
        ctx.fillText(cleanCat, pW / 2, (856.13 - 175.94) * scaleY);

        // 6. Date of Issue
        ctx.font = `${Math.round(10.0 * scaleX)}px Arial, Helvetica, sans-serif`;
        ctx.fillStyle = '#171723';
        ctx.fillText(`Date of Issue : ${dateFormatted}`, pW / 2, (856.13 - 129.59) * scaleY);
      } else if (lowerId.includes('women') && lowerId.includes('icon')) {
        const scaleX = pW / 595.28;
        const scaleY = pH / 841.89;

        const cinNo = formData.cin_no || 'U85499DL2025NPL459383';
        const licenceNo = formData.licence_no || '176566';
        const slNo = formData.serial_no || (formData.refno ? (formData.refno.includes('459383') ? formData.refno : `459383/${formData.refno.replace(/^IHREO\/?/, 'IHREO')}`) : '459383/IHREO0218');
        const regNo = formData.reg_no || '459383';
        const cleanCertNo = String(formData.certificateNumber || slNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0218').replace(/WCAEO/gi, 'IHREO');

        ctx.fillStyle = '#141414';
        ctx.font = `${8.8 * scaleX}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(`CIN NO:- ${cinNo}`, 68.0 * scaleX, (841.89 - 767.0) * scaleY);
        ctx.fillText(`Licence No:- ${licenceNo}`, 68.0 * scaleX, (841.89 - 756.0) * scaleY);
        ctx.fillText(`Sl. No. ${slNo}`, 68.0 * scaleX, (841.89 - 745.0) * scaleY);
        ctx.fillText(`Reg No. ${regNo}`, 68.0 * scaleX, (841.89 - 734.0) * scaleY);

        const verifyUrl = `${window.location.origin}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
        QRCode.toDataURL(verifyUrl, { margin: 1, width: Math.max(120, Math.round(56.0 * scaleX)), errorCorrectionLevel: 'M' })
          .then((qrDataUrl) => {
            const qImg = new Image();
            qImg.onload = () => {
              ctx.drawImage(qImg, 468.0 * scaleX, (841.89 - 716.0 - 56.0) * scaleY, 56.0 * scaleX, 56.0 * scaleY);
            };
            qImg.src = qrDataUrl;
          })
          .catch(() => {});

        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['international-women-icon-award'], scaleX, scaleY, 841.89, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }

        const rawName = String(formData.fullName || 'Recipient Full Name').trim();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        let nameSize = 27.0;
        ctx.font = `italic bold ${nameSize * scaleX}px "Times New Roman", serif`;
        while (nameSize > 12.0 && ctx.measureText(rawName).width > 280 * scaleX) {
          nameSize -= 0.5;
          ctx.font = `italic bold ${nameSize * scaleX}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#5A1426';
        ctx.fillText(rawName, pW / 2, (841.89 - 371.1) * scaleY);

        const rawCat = String(formData.category || formData.awardSubject || formData.subject || 'Women Leadership').trim() || 'Women Leadership';

        const catHeadline = `Award Category: ${rawCat}`;
        let chSize = 13.5;
        ctx.font = `bold ${chSize * scaleX}px "Times New Roman", serif`;
        while (chSize > 8.5 && ctx.measureText(catHeadline).width > 430 * scaleX) {
          chSize -= 0.25;
          ctx.font = `bold ${chSize * scaleX}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#9A7420';
        ctx.fillText(catHeadline, pW / 2, (841.89 - 336.6) * scaleY);

        const fieldLine = `in the field of ${rawCat}.`;
        let flSize = 12.37;
        ctx.font = `${flSize * scaleX}px "Times New Roman", serif`;
        while (flSize > 8.5 && ctx.measureText(fieldLine).width > 430 * scaleX) {
          flSize -= 0.25;
          ctx.font = `${flSize * scaleX}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#2B2320';
        ctx.fillText(fieldLine, pW / 2, (841.89 - 282.63) * scaleY);

        const footerMeta = `Date of Issue: ${dateFormatted} | Certificate No.: ${cleanCertNo}`;
        let metaSize = 10.5;
        ctx.font = `${metaSize * scaleX}px "Times New Roman", serif`;
        while (metaSize > 7.5 && ctx.measureText(footerMeta).width > 430 * scaleX) {
          metaSize -= 0.25;
          ctx.font = `${metaSize * scaleX}px "Times New Roman", serif`;
        }
        ctx.fillText(footerMeta, pW / 2, (841.89 - 140.0) * scaleY);
      } else if (lowerId.includes('international') || (lowerId.includes('business') && lowerId.includes('excellence'))) {
        const scaleX = pW / 595.28;
        const scaleY = pH / 841.89;

        const cinNo = formData.cin_no || 'U85499DL2025NPL459383';
        const licenceNo = formData.licence_no || '176566';
        const slNo = formData.serial_no || (formData.refno ? (formData.refno.includes('459383') ? formData.refno : `459383/${formData.refno.replace(/^IHREO\/?/, 'IHREO')}`) : '459383/IHREO028');
        const regNo = formData.reg_no || '459383';

        // 1. Top Left 4 Lines
        ctx.fillStyle = '#111827';
        const fontSizePx = Math.round(8.25 * scaleX);
        ctx.font = `${fontSizePx}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(`CIN NO:- ${cinNo}`, 82.00 * scaleX, (841.89 - 747.00) * scaleY);
        ctx.fillText(`Licence No:- ${licenceNo}`, 82.00 * scaleX, (841.89 - 737.00) * scaleY);
        ctx.fillText(`Sl. No. ${slNo}`, 82.00 * scaleX, (841.89 - 727.00) * scaleY);
        ctx.fillText(`Reg No. ${regNo}`, 82.00 * scaleX, (841.89 - 717.00) * scaleY);

        // 2. Photo inside original rounded frame
        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['international-business-excellence-award'], scaleX, scaleY, 841.89, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }

        // 3. Recipient Name: Italic serif, dark brown (#4d220e)
        const rawName = formData.fullName || 'Recipient Full Name';
        let namePx = Math.round(23.0 * scaleX);
        ctx.font = `italic bold ${namePx}px "Times New Roman", serif`;
        const maxNamePx = 260 * scaleX;
        while (namePx > Math.round(10 * scaleX) && ctx.measureText(rawName).width > maxNamePx) {
          namePx -= 1;
          ctx.font = `italic bold ${namePx}px "Times New Roman", serif`;
        }
        const nameW = ctx.measureText(rawName).width;
        let nameLeftPx = (297.64 * scaleX) - (nameW / 2);
        if (nameLeftPx < 185 * scaleX) {
          nameLeftPx = 185 * scaleX;
        }
        if (nameLeftPx + nameW > 485 * scaleX) {
          nameLeftPx = (485 * scaleX) - nameW;
        }
        ctx.textAlign = 'left';
        ctx.fillStyle = '#4d220e';
        ctx.fillText(rawName, nameLeftPx, (841.89 - 388.50) * scaleY);

        // 4. Dynamic Category / Award Subject
        let rawCat = formData.category || formData.awardSubject || formData.subject || 'International Business & Entrepreneurship';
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
        ctx.fillText(catDisplay, pW / 2, (841.89 - 251.50) * scaleY);

        // 5. Date of Issue: "Date of Issue : DD/MM/YY"
        const rawDate = formData.letterIssuedAt || formData.issue_date || new Date();
        const dateFormattedInt = typeof rawDate === 'string' && rawDate.includes('-')
          ? rawDate.split('-').reverse().map((p, idx) => idx === 2 ? p.slice(-2) : p).join('/')
          : new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' });
        ctx.font = `bold ${Math.round(9.5 * scaleX)}px "Times New Roman", serif`;
        ctx.fillText(`Date of Issue : ${dateFormattedInt}`, pW / 2, (841.89 - 125.00) * scaleY);
      } else if (lowerId.includes('rashtriya') && (lowerId.includes('gaurav') || lowerId.includes('ratan'))) {
        const scaleX = pW / 595.28;
        const scaleY = pH / 841.89;

        const cinNo = formData.cin_no || 'U85499DL2025NPL459383';
        const licNo = formData.licence_no || '176566';
        const slNo = formData.serial_no || (formData.refno ? (formData.refno.includes('459383') ? formData.refno : `459383/${formData.refno.replace(/^IHREO\/?/, 'IHREO')}`) : '459383/IHREO0223');
        const regNo = formData.reg_no || '459383';

        ctx.fillStyle = '#111827';
        const fontSizePx = Math.round(9.0 * scaleX);
        ctx.font = `${fontSizePx}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(`CIN No. - ${cinNo}`, 72.34 * scaleX, (841.89 - 761.23) * scaleY);
        ctx.fillText(`License No. - ${licNo}`, 72.34 * scaleX, (841.89 - 748.63) * scaleY);
        ctx.font = `bold ${fontSizePx}px Arial, Helvetica, sans-serif`;
        ctx.fillText(`Sl. No. - ${slNo}`, 72.34 * scaleX, (841.89 - 736.02) * scaleY);
        ctx.fillText(`Reg No. ${regNo}`, 72.34 * scaleX, (841.89 - 723.42) * scaleY);

        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['rashtriya-gaurav-ratan-samman'], scaleX, scaleY, 841.89, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }

        const rawName = formData.fullName || 'Recipient Full Name';
        ctx.textAlign = 'center';
        let namePx = Math.round(20.0 * scaleX);
        ctx.font = `bold ${namePx}px "Times New Roman", serif`;
        while (namePx > Math.round(10 * scaleX) && ctx.measureText(rawName).width > 300 * scaleX) {
          namePx -= 1;
          ctx.font = `bold ${namePx}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillText(rawName, pW / 2, (841.89 - 390.70) * scaleY);

        // Dynamic Category / Award Subject
        let rawCat = formData.category || formData.awardSubject || formData.subject || 'Social Work';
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
        ctx.fillText(catStr, pW / 2, (841.89 - 265.60) * scaleY);

        // Date of Issue
        ctx.textAlign = 'center';
        ctx.font = `bold ${Math.round(12.0 * scaleX)}px "Times New Roman", serif`;
        ctx.fillStyle = '#181d32';
        ctx.fillText(`Date of Issue : ${dateFormatted}`, pW / 2, (841.89 - 181.50) * scaleY);
      } else if (lowerId.includes('gaurav') || lowerId.includes('ratan')) {
        const scaleX = pW / 597.224;
        const scaleY = pH / 843.920;

        const cinNo = formData.cin_no || 'U85499DL2025NPL459383';
        const licNo = formData.licence_no || '176566';
        const slNo = formData.serial_no || (formData.refno ? (formData.refno.includes('459383') ? formData.refno : `459383/${formData.refno.replace(/^IHREO\/?/, 'IHREO')}`) : '459383/IHREO0223');
        const regNo = formData.reg_no || '459383';

        ctx.fillStyle = '#111827';
        const fontSizePx = Math.round(9.0 * scaleX);
        ctx.font = `${fontSizePx}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(`CIN NO:- ${cinNo}`, 86.40 * scaleX, (843.920 - 753.00) * scaleY);
        ctx.fillText(`Licence No:- ${licNo}`, 86.40 * scaleX, (843.920 - 743.00) * scaleY);
        ctx.font = `bold ${fontSizePx}px Arial, Helvetica, sans-serif`;
        ctx.fillText(`Sl. No. ${slNo}`, 86.40 * scaleX, (843.920 - 733.00) * scaleY);
        ctx.fillText(`Reg No. ${regNo}`, 86.40 * scaleX, (843.920 - 723.00) * scaleY);

        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['bhartiya-gaurav-ratan-samman'], scaleX, scaleY, 843.920, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }

        const rawName = formData.fullName || 'Recipient Full Name';
        ctx.textAlign = 'center';
        let namePx = Math.round(21.0 * scaleX);
        ctx.font = `bold ${namePx}px "Times New Roman", serif`;
        while (namePx > Math.round(10 * scaleX) && ctx.measureText(rawName).width > 280 * scaleX) {
          namePx -= 1;
          ctx.font = `bold ${namePx}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#000000';
        ctx.fillText(rawName, pW / 2, (843.920 - 224.50) * scaleY);

        // Date of Issue
        ctx.textAlign = 'center';
        ctx.font = `${Math.round(10.75 * scaleX)}px Arial, Helvetica, sans-serif`;
        ctx.fillStyle = '#111827';
        ctx.fillText(`Date of Issue : ${dateFormatted}`, 286.36 * scaleX, (843.920 - 130.00) * scaleY);
      } else if (lowerId.includes('shree') || (lowerId.includes('rashtriya') && lowerId.includes('padma'))) {
        const scaleX = pW / 595.28;
        const scaleY = pH / 841.89;

        const cinNo = formData.cin_no || 'U85499DL2025NPL459383';
        const licNo = formData.licence_no || '176566';
        const slNo = formData.serial_no || (formData.refno ? (formData.refno.includes('459383') ? formData.refno : `459383/${formData.refno.replace(/^IHREO\/?/, 'IHREO')}`) : '459383/IHREO0218');
        const regNo = formData.reg_no || '459383';

        ctx.fillStyle = '#111827';
        ctx.font = `${Math.round(10.86 * scaleX)}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(`CIN NO:- ${cinNo}`, 46.51 * scaleX, (841.89 - 779.08) * scaleY);
        ctx.fillText(`Licence No:- ${licNo}`, 46.51 * scaleX, (841.89 - 766.92) * scaleY);
        ctx.fillText(`Sl. No. ${slNo}`, 46.51 * scaleX, (841.89 - 754.76) * scaleY);
        ctx.fillText(`Reg No. ${regNo}`, 46.51 * scaleX, (841.89 - 742.60) * scaleY);

        const cleanCertNo = String(formData.certificateNumber || slNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0218').replace(/WCAEO/gi, 'IHREO');
        const verifyUrl = `${window.location.origin}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
        QRCode.toDataURL(verifyUrl, { margin: 1, width: Math.max(120, Math.round(55.0 * scaleX)), errorCorrectionLevel: 'M' })
          .then((qrDataUrl) => {
            const qImg = new Image();
            qImg.onload = () => {
              ctx.drawImage(qImg, 508.0 * scaleX, (841.89 - 660.0 - 55.0) * scaleY, 55.0 * scaleX, 55.0 * scaleY);
            };
            qImg.src = qrDataUrl;
          })
          .catch(() => {});

        ctx.fillStyle = '#135784';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.font = `${9.0 * scaleX}px "Times New Roman", serif`;
        ctx.fillText('Presented By', pW / 2, (841.89 - 536.0) * scaleY);
        ctx.font = `bold ${12.0 * scaleX}px "Times New Roman", serif`;
        ctx.fillText('The Iconic Human Rights Educational Organisation', pW / 2, (841.89 - 523.0) * scaleY);
        ctx.font = `${8.8 * scaleX}px "Times New Roman", serif`;
        ctx.fillText('Registered by Ministry of Corporate Affairs, Government of India', pW / 2, (841.89 - 512.0) * scaleY);

        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['rashtriya-padma-shree-samman'], scaleX, scaleY, 841.89, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }

        const rawCategory = String(formData.category || formData.awardSubject || 'Excellence in Consciousness & Human Transformation')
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
        ctx.fillText(taglineText, pW / 2, (841.89 - 374.5) * scaleY);

        const rawName = formData.fullName || 'Recipient Full Name';
        let nameSize = 30.5;
        ctx.font = `bold ${nameSize * scaleX}px "Times New Roman", serif`;
        while (nameSize > 13.0 && ctx.measureText(rawName).width > 430 * scaleX) {
          nameSize -= 0.5;
          ctx.font = `bold ${nameSize * scaleX}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#771003';
        ctx.fillText(rawName, pW / 2, (841.89 - 344.0) * scaleY);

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
          ctx.fillText(line, pW / 2, (841.89 - (recStartY - idx * recStep)) * scaleY);
        });

        const congratsBaseY = Math.min(209.0, (recStartY - (recLines.length - 1) * recStep) - 24.5);
        ctx.fillStyle = '#135784';
        ctx.font = `bold ${14.0 * scaleX}px "Times New Roman", serif`;
        ctx.fillText('Congratulations on receiving the', pW / 2, (841.89 - congratsBaseY) * scaleY);
        ctx.fillStyle = '#5C0902';
        ctx.font = `bold ${16.2 * scaleX}px "Times New Roman", serif`;
        ctx.fillText('Rashtriya Padma Shree Samman', pW / 2, (841.89 - (congratsBaseY - 20.0)) * scaleY);
        ctx.fillStyle = '#135784';
        const congratsLine = `for ${rawCategory}.`;
        let congratsSize = 14.0;
        ctx.font = `bold ${congratsSize * scaleX}px "Times New Roman", serif`;
        while (congratsSize > 9.0 && ctx.measureText(congratsLine).width > 460 * scaleX) {
          congratsSize -= 0.25;
          ctx.font = `bold ${congratsSize * scaleX}px "Times New Roman", serif`;
        }
        ctx.fillText(congratsLine, pW / 2, (841.89 - (congratsBaseY - 39.0)) * scaleY);

        ctx.font = `bold ${14.0 * scaleX}px "Times New Roman", serif`;
        ctx.fillStyle = '#2B2111';
        ctx.fillText(`Date of Issue: ${dateFormatted}`, pW / 2, (841.89 - 148.5) * scaleY);
      } else if (lowerId.includes('padma-bhushan-samman-new') || (lowerId.includes('bhushan') && (lowerId.includes('-new') || lowerId.includes('updated')))) {
        const scaleX = pW / 595.28;
        const scaleY = pH / 841.89;

        const cinNo = formData.cin_no || 'U85499DL2025NPL459383';
        const licNo = formData.licence_no || '176566';
        const slNo = formData.serial_no || (formData.refno ? (formData.refno.includes('459383') ? formData.refno : `459383/${formData.refno.replace(/^IHREO\/?/, 'IHREO')}`) : '459383/IHREO0218');
        const regNo = formData.reg_no || '459383';
        const cleanCertNo = String(formData.certificateNumber || slNo.replace('IHREO/', 'IHREO/CERT/') || 'IHREO/CERT/2026/0218').replace(/WCAEO/gi, 'IHREO');

        ctx.fillStyle = '#141414';
        ctx.font = `${8.8 * scaleX}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(`CIN NO:- ${cinNo}`, 74.0 * scaleX, (841.89 - 772.0) * scaleY);
        ctx.fillText(`Licence No:- ${licNo}`, 74.0 * scaleX, (841.89 - 761.0) * scaleY);
        ctx.fillText(`Sl. No. ${slNo}`, 74.0 * scaleX, (841.89 - 750.0) * scaleY);
        ctx.fillText(`Reg No. ${regNo}`, 74.0 * scaleX, (841.89 - 739.0) * scaleY);

        const verifyUrl = `${window.location.origin}/verify?cert=${encodeURIComponent(cleanCertNo)}`;
        QRCode.toDataURL(verifyUrl, { margin: 1, width: Math.max(120, Math.round(54.0 * scaleX)), errorCorrectionLevel: 'M' })
          .then((qrDataUrl) => {
            const qImg = new Image();
            qImg.onload = () => {
              ctx.drawImage(qImg, 468.0 * scaleX, (841.89 - 720.0 - 54.0) * scaleY, 54.0 * scaleX, 54.0 * scaleY);
            };
            qImg.src = qrDataUrl;
          })
          .catch(() => {});

        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['bhartiya-padma-bhushan-samman-new'], scaleX, scaleY, 841.89, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }

        const rawName = String(formData.fullName || 'Recipient Full Name').trim();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        let nameSize = 27.0;
        ctx.font = `italic bold ${nameSize * scaleX}px "Times New Roman", serif`;
        while (nameSize > 12.0 && ctx.measureText(rawName).width > 280 * scaleX) {
          nameSize -= 0.5;
          ctx.font = `italic bold ${nameSize * scaleX}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#6D1630';
        ctx.fillText(rawName, pW / 2, (841.89 - 371.1) * scaleY);

        const rawCat = String(formData.category || formData.awardSubject || formData.subject || 'Social Service & Leadership').trim() || 'Social Service & Leadership';

        const catHeadline = `Award Category: ${rawCat}`;
        let chSize = 13.5;
        ctx.font = `bold ${chSize * scaleX}px "Times New Roman", serif`;
        while (chSize > 8.5 && ctx.measureText(catHeadline).width > 420 * scaleX) {
          chSize -= 0.25;
          ctx.font = `bold ${chSize * scaleX}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#8F6A17';
        ctx.fillText(catHeadline, pW / 2, (841.89 - 338.1) * scaleY);

        const fieldLine = `nation in the field of ${rawCat}.`;
        let flSize = 13.12;
        ctx.font = `${flSize * scaleX}px "Times New Roman", serif`;
        while (flSize > 8.5 && ctx.measureText(fieldLine).width > 420 * scaleX) {
          flSize -= 0.25;
          ctx.font = `${flSize * scaleX}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#262626';
        ctx.fillText(fieldLine, pW / 2, (841.89 - 281.13) * scaleY);

        const footerMeta = `Date of Issue: ${dateFormatted} | Certificate No.: ${cleanCertNo}`;
        let metaSize = 10.5;
        ctx.font = `${metaSize * scaleX}px "Times New Roman", serif`;
        while (metaSize > 7.5 && ctx.measureText(footerMeta).width > 420 * scaleX) {
          metaSize -= 0.25;
          ctx.font = `${metaSize * scaleX}px "Times New Roman", serif`;
        }
        ctx.fillText(footerMeta, pW / 2, (841.89 - 131.19) * scaleY);
      } else if (lowerId.includes('padma')) {
        const scaleX = pW / 597.20;
        const scaleY = pH / 843.92;

        const cinNo = formData.cin_no || 'U85499DL2025NPL459383';
        const licNo = formData.licence_no || '176566';
        const slNo = formData.serial_no || (formData.refno ? (formData.refno.includes('459383') ? formData.refno : `459383/${formData.refno.replace(/^IHREO\/?/, 'IHREO')}`) : '459383/IHREO0216');
        const regNo = formData.reg_no || '459383';

        ctx.fillStyle = '#111827';
        ctx.font = `${Math.round(10.86 * scaleX)}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(`CIN NO:- ${cinNo}`, 66.0 * scaleX, (843.92 - 768.12) * scaleY);
        ctx.fillText(`Licence No:- ${licNo}`, 66.0 * scaleX, (843.92 - 755.83) * scaleY);
        ctx.fillText(`Sl. No. ${slNo}`, 66.0 * scaleX, (843.92 - 743.43) * scaleY);
        ctx.fillText(`Reg No. ${regNo}`, 66.0 * scaleX, (843.92 - 730.71) * scaleY);

        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['bhartiya-padma-bhushan-samman'], scaleX, scaleY, 843.92, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }

        const rawName = formData.fullName || 'Recipient Full Name';
        ctx.textAlign = 'center';
        let namePx = Math.round(20.5 * scaleX);
        ctx.font = `bold ${namePx}px "Times New Roman", serif`;
        while (namePx > Math.round(9 * scaleX) && ctx.measureText(rawName).width > 380 * scaleX) {
          namePx -= 1;
          ctx.font = `bold ${namePx}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#111827';
        ctx.fillText(rawName, pW / 2, (843.92 - 228.00) * scaleY);

        ctx.textAlign = 'left';
        ctx.font = `${Math.round(10.5 * scaleX)}px Arial, Helvetica, sans-serif`;
        ctx.fillStyle = '#1f2937';
        ctx.fillText(dateFormatted, 295.5 * scaleX, (843.92 - 129.5) * scaleY);
      } else if (lowerId.includes('arya') || lowerId.includes('samaj')) {
        const scaleX = pW / 597.28;
        const scaleY = pH / 843.89;

        const cinNo = formData.cin_no || 'U85499DL2025NPL459383';
        const licNo = formData.licence_no || '176566';
        const slNo = formData.serial_no || (formData.refno ? (formData.refno.includes('459383') ? formData.refno : `459383/${formData.refno.replace(/^IHREO\/?/, 'IHREO')}`) : '459383/IHREO2026/154');
        const regNo = formData.reg_no || '459383';

        // Top Left 4 Lines
        ctx.fillStyle = '#111827';
        ctx.textAlign = 'left';
        ctx.font = `${Math.round(8.08 * scaleX)}px Arial, Helvetica, sans-serif`;
        ctx.fillText(`CIN NO.:- ${cinNo}`, 88.50 * scaleX, (843.89 - 776.17) * scaleY);
        ctx.font = `${Math.round(9.26 * scaleX)}px Arial, Helvetica, sans-serif`;
        ctx.fillText(`Licence No.:- ${licNo}`, 88.50 * scaleX, (843.89 - 765.22) * scaleY);
        ctx.font = `${Math.round(8.37 * scaleX)}px Arial, Helvetica, sans-serif`;
        ctx.fillText(`Sl. No. ${slNo}`, 88.50 * scaleX, (843.89 - 755.36) * scaleY);
        ctx.fillText(`Reg No. ${regNo}`, 88.50 * scaleX, (843.89 - 746.09) * scaleY);

        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['arya-bhushan-samaj-seva-award'], scaleX, scaleY, 843.89, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }

        // Recipient Name (Italic red over underline at center 337.46, y: 386.51)
        const rawName = formData.fullName || 'Recipient Full Name';
        ctx.textAlign = 'center';
        let namePx = Math.round(24.39 * scaleX);
        ctx.font = `italic bold ${namePx}px "Times New Roman", serif`;
        const maxNamePx = 310 * scaleX;
        while (namePx > Math.round(11 * scaleX) && ctx.measureText(rawName).width > maxNamePx) {
          namePx -= 1;
          ctx.font = `italic bold ${namePx}px "Times New Roman", serif`;
        }
        ctx.fillStyle = '#a41212';
        ctx.fillText(rawName, 337.46 * scaleX, (843.89 - 386.51) * scaleY);

        // Award Subject: e.g. Social Worker
        const subjectStr = formData.subject || formData.award_subject || formData.designation || formData.category || 'Social Worker';
        let subjectPx = Math.round(18.0 * scaleX);
        ctx.font = `bold ${subjectPx}px "Times New Roman", serif`;
        while (subjectPx > Math.round(10 * scaleX) && ctx.measureText(subjectStr).width > 400 * scaleX) {
          subjectPx -= 1;
          ctx.font = `bold ${subjectPx}px "Times New Roman", serif`;
        }
        ctx.fillText(subjectStr, pW / 2, (843.89 - 247.79) * scaleY);

        // Issue Date: Date of Issue : DD/MM/YYYY
        const rawDate = formData.letterIssuedAt || formData.issue_date || new Date();
        const dateFormattedArya = typeof rawDate === 'string' && rawDate.includes('-')
          ? rawDate.split('-').reverse().join('/')
          : new Date().toLocaleDateString('en-GB');
        ctx.font = `bold ${Math.round(10.0 * scaleX)}px "Times New Roman", serif`;
        ctx.fillText(`Date of Issue : ${dateFormattedArya}`, pW / 2, (843.89 - 122.50) * scaleY);
      } else if (lowerId.includes('selection letter') || (lowerId.includes('doctorate') && lowerId.includes('letter'))) {
        const refW = 595.28, refH = 841.89;
        const scaleX = pW / refW;
        const scaleY = pH / refH;
        const leftX = 41.75;
        const rightX = refW - 41.75;
        const maxW = rightX - leftX;
        let curY = refH - 147.60;
        const toCanvasY = (pdfY) => (refH - pdfY) * scaleY;

        const wrapLines = (text, maxPx) => {
          const words = String(text || '').trim().split(/\s+/).filter(Boolean);
          const lines = [];
          let current = [];
          for (const word of words) {
            const candidate = [...current, word].join(' ');
            if (current.length > 0 && ctx.measureText(candidate).width > maxPx) {
              lines.push(current);
              current = [word];
            } else {
              current.push(word);
            }
          }
          if (current.length > 0) lines.push(current);
          return lines;
        };

        const refSerialNo = String(formData.refno || formData.serial_no || '').trim();
        const fullNameStr = String(formData.fullName || '').trim();
        const addressStr = String(formData.address || '').trim();
        const categoryStr = String(formData.category || formData.awardSubject || formData.subject || '').trim() || 'your respective field';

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
        ctx.fillText(fullNameStr, leftX * scaleX, toCanvasY(curY));
        curY -= 13.5;

        if (addressStr) {
          ctx.font = `${10.0 * scaleX}px "Times New Roman", serif`;
          for (const ap of addressStr.split(/\r?\n/)) {
            for (const words of wrapLines(ap, maxW * scaleX)) {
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
        ctx.fillText(subjectText, pW / 2, toCanvasY(curY));
        ctx.strokeStyle = '#9B0000';
        ctx.lineWidth = 0.9 * scaleX;
        ctx.beginPath();
        ctx.moveTo((pW - subjW) / 2, toCanvasY(curY - 2.0));
        ctx.lineTo((pW + subjW) / 2, toCanvasY(curY - 2.0));
        ctx.stroke();
        curY -= 20;

        ctx.textAlign = 'left';
        ctx.fillStyle = '#000000';
        ctx.font = `bold ${11.0 * scaleX}px "Times New Roman", serif`;
        ctx.fillText(`Dear ${fullNameStr},`, leftX * scaleX, toCanvasY(curY));
        curY -= 15.5;
        ctx.fillText('Greetings from Iconic Human Rights & Educational Organization (IHREO)!', leftX * scaleX, toCanvasY(curY));
        curY -= 16;

        const bodySize = 10.85;
        ctx.font = `${bodySize * scaleX}px "Times New Roman", serif`;
        const spacePx = ctx.measureText(' ').width;
        const drawJustifiedPara = (para) => {
          ctx.font = `${bodySize * scaleX}px "Times New Roman", serif`;
          const lines = wrapLines(para, maxW * scaleX);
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
        drawJustifiedPara(`This recognition acknowledges your dedication, professional excellence and significant contributions in the field of ${categoryStr}.`);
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
        const sigTopY = curY + 8;
        const targetH = Math.max(36, Math.min(72, sigTopY - 114));
        const sigBottomY = sigTopY - targetH;

        const sigImg = new Image();
        sigImg.onload = () => {
          const targetW = (sigImg.width / sigImg.height) * targetH;
          ctx.drawImage(sigImg, (sigCenterX - targetW / 2) * scaleX, toCanvasY(sigBottomY + targetH), targetW * scaleX, targetH * scaleY);
        };
        sigImg.src = '/assets/certificate-templates/authorised-signatory.png';

        let sigY = sigBottomY - 6;
        ctx.fillStyle = '#000000';
        ctx.font = `${Math.round(8.5 * scaleX)}px "Times New Roman", serif`;
        ctx.fillText(underlineTxt, rightX * scaleX, toCanvasY(sigY));
        sigY -= 12;
        ctx.font = `bold ${Math.round(8.5 * scaleX)}px "Times New Roman", serif`;
        ctx.fillText('Authorised Signatory', rightX * scaleX, toCanvasY(sigY));
        sigY -= 11;
        ctx.font = `${Math.round(8.0 * scaleX)}px "Times New Roman", serif`;
        ctx.fillText('IHREO', rightX * scaleX, toCanvasY(sigY));
      } else if (lowerId.includes('doctorate')) {
        const scaleX = pW / 595.28;
        const scaleY = pH / 841.89;

        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['doctorate-ihreo'], scaleX, scaleY, 841.89, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }
        ctx.textAlign = 'center';
        ctx.font = 'bold 17px "Times New Roman", serif';
        ctx.fillStyle = '#111827';
        ctx.fillText(name, pW / 2, 280);

        ctx.font = 'bold 13.5px "Times New Roman", serif';
        ctx.fillStyle = '#dc2626';
        ctx.fillText(category, pW / 2, 202);

        const dateStr = formData.letterIssuedAt ? `Date of Issue : ${formData.letterIssuedAt}` : `Date of Issue : ${new Date().toISOString().split('T')[0]}`;
        ctx.font = '9.5px Helvetica, Arial, sans-serif';
        ctx.fillStyle = '#1f2937';
        ctx.fillText(dateStr, pW / 2, 138);
      } else if (lowerId.includes('membership')) {
        const scaleX = pW / 597.2754;
        const scaleY = pH / 843.8899;

        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['universal-membership-certificate'], scaleX, scaleY, 843.8899, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }

        ctx.textAlign = 'center';
        ctx.font = `bold ${Math.round(16.5 * scaleX)}px "Times New Roman", serif`;
        ctx.fillStyle = '#111827';
        ctx.fillText(name, pW / 2, (843.8899 - 266.5) * scaleY);

        const dateStr = `Date of Issue : ${dateFormatted}`;
        ctx.font = `${Math.round(9.5 * scaleX)}px Helvetica, Arial, sans-serif`;
        ctx.fillStyle = '#1f2937';
        ctx.fillText(dateStr, pW / 2, (843.8899 - 181.0) * scaleY);
      } else if (lowerId.includes('id-card') || lowerId.includes('id card')) {
        const scaleX = pW / 270;
        const scaleY = pH / 144;

        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            renderPhotoOnCanvas(ctx, pImg, PHOTO_CONFIGS['universal-id-card'], scaleX, scaleY, 144, formData.focalPoint);
          };
          pImg.src = formData.photoUrl;
        }

        ctx.textAlign = 'left';
        ctx.font = `bold ${Math.round(7.5 * scaleX)}px Helvetica, Arial, sans-serif`;
        ctx.fillStyle = '#111827';
        ctx.fillText(`: ${formData.fullName || 'Member Name'}`, 114 * scaleX, (144 - 70) * scaleY);
        ctx.fillText(`: ${formData.designation || 'National Member'}`, 114 * scaleX, (144 - 58) * scaleY);
        ctx.fillText(`: ${formData.nationality || 'Indian'}`, 114 * scaleX, (144 - 46) * scaleY);
        ctx.fillText(`: ${dateFormatted}`, 114 * scaleX, (144 - 35) * scaleY);
      }

      // Reusable approved official logos overlay (synced with template config & collision engine)
      api.get(`/certificate-templates/${encodeURIComponent(previewingTemplate.id)}/config`)
        .then((res) => (res.data?.exists ? res.data.config : null))
        .catch(() => null)
        .then((savedCfg) => {
          if (isCancelled) return;
          const resolved = resolveEffectiveLogoPlacements(previewingTemplate.id, savedCfg);
          if (!resolved.placements.length) return;
          const basePage = resolved.profile?.page || { width: 595.28, height: 841.89 };
          const lScaleX = pW / basePage.width;
          const lScaleY = pH / basePage.height;
          resolved.placements.forEach((pl) => {
            const lImg = new Image();
            lImg.onload = () => {
              if (isCancelled) return;
              ctx.drawImage(
                lImg,
                pl.x * lScaleX,
                (basePage.height - pl.y - pl.height) * lScaleY,
                pl.width * lScaleX,
                pl.height * lScaleY
              );
            };
            lImg.src = pl.meta?.assetUrl || `/assets/official-logos/${pl.logoId}.png`;
          });
        });

      setPreviewLoading(false);
    };

    const tryNextUrl = () => {
      if (urlIdx < candidateUrls.length) {
        bgImg.src = candidateUrls[urlIdx++];
      } else {
        // Fallback: draw rich vector template preview
        canvas.width = 680;
        canvas.height = 960;
        ctx.fillStyle = '#fdfbf7';
        ctx.fillRect(0, 0, 680, 960);
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 10;
        ctx.strokeRect(20, 20, 640, 920);
        ctx.lineWidth = 2;
        ctx.strokeRect(32, 32, 616, 896);

        ctx.textAlign = 'center';
        ctx.font = 'bold 24px "Playfair Display", Georgia, serif';
        ctx.fillStyle = '#0f172a';
        ctx.fillText('Iconic Human Rights & Educational Organisation', 340, 120);

        ctx.font = '13px "Inter", sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.fillText('Approved by Ministry of Corporate Affairs, Government of India', 340, 150);

        ctx.font = 'bold 24px "Playfair Display", Georgia, serif';
        ctx.fillStyle = '#1e3a8a';
        ctx.fillText(previewingTemplate.label, 340, 240);

        // Photo slot
        if (formData.photoUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            ctx.drawImage(pImg, 280, 310, 120, 140);
          };
          pImg.src = formData.photoUrl;
        } else {
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(280, 310, 120, 140);
          ctx.strokeStyle = '#94a3b8';
          ctx.strokeRect(280, 310, 120, 140);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '14px sans-serif';
          ctx.fillText('Photo', 340, 385);
        }

        ctx.font = 'bold 22px "Playfair Display", Georgia, serif';
        ctx.fillStyle = '#0f172a';
        ctx.fillText(formData.fullName || 'Recipient Full Name', 340, 520);

        ctx.font = 'bold 15px "Inter", sans-serif';
        ctx.fillStyle = '#dc2626';
        ctx.fillText(formData.category || 'For Outstanding Distinction & Excellence', 340, 580);

        ctx.font = '13px "Inter", sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.fillText(`Date of Issue : ${formData.letterIssuedAt || new Date().toISOString().split('T')[0]}`, 340, 720);

        setPreviewLoading(false);
      }
    };

    bgImg.onload = () => drawCertificate(bgImg);
    bgImg.onerror = tryNextUrl;
    tryNextUrl();

    return () => {
      isCancelled = true;
    };
  }, [previewingTemplate, formData]);

  const saveStudent = async (createAnother = false) => {
    setError('');
    setSuccess('');

    const requiresPhoto = (formData.certificateTemplateIds || []).some(templateRequiresPhoto);
    const isPadmaShreeOnly = formData.certificateTemplateIds && formData.certificateTemplateIds.length > 0 && formData.certificateTemplateIds.every(tid => {
      const l = String(tid).toLowerCase();
      return l.includes('shree') || (l.includes('rashtriya') && l.includes('padma'));
    });

    if (!formData.fullName?.trim()) return setError('Full Name is required.');
    const resolvedCategory = formData.category?.trim() || (isPadmaShreeOnly ? 'Excellence in Consciousness & Human Transformation' : '');
    if (!resolvedCategory) return setError('Category is required.');
    if (!formData.photoUrl && requiresPhoto) return setError('Recipient photo upload is required.');
    if (!formData.eventId) return setError('Event selection is required.');
    if (!formData.subjectId) return setError('Subject selection is required.');
    if (!formData.certificateTemplateIds || formData.certificateTemplateIds.length === 0) {
      return setError('At least one Certificate Template must be selected.');
    }

    const payloadToSave = { ...formData, category: resolvedCategory };

    setLoading(true);
    try {
      if (isEdit) {
        await api.put(`/students/${id}`, payloadToSave);
        setSuccess('Student record updated and certificates regenerated successfully!');
        setTimeout(() => navigate('/superpanel/students'), 1200);
      } else {
        await api.post('/students', payloadToSave);
        setSuccess('Student record created and certificates generated successfully!');

        if (createAnother) {
          await loadAutoNumbers();
          setFormData((prev) => ({
            ...prev,
            fullName: '',
            fathersHusbandName: '',
            address: '',
            email: '',
            phoneNumber: '',
            dateOfBirth: '',
            category: '',
            photoUrl: ''
          }));
        } else {
          setTimeout(() => navigate('/superpanel/students'), 1200);
        }
      }
    } catch (err) {
      const errMsg = err.response?.data?.error || err.response?.data?.message || err.message || 'Failed to save student record.';
      setError(String(errMsg));
    } finally {
      setLoading(false);
    }
  };

  // Filter templates based on category tab & search query safely
  const filteredTemplates = Array.isArray(templates) ? templates.filter((tpl) => {
    if (!tpl) return false;
    const matchesCategory =
      selectedCategoryTab === 'All' ||
      tpl.category === selectedCategoryTab ||
      (selectedCategoryTab === 'Academic & Honorary' && (tpl.category === 'Honorary Awards' || tpl.category === 'Academic & Honorary'));
    const label = String(tpl.label || tpl.id || '').toLowerCase();
    const tid = String(tpl.id || '').toLowerCase();
    const q = String(templateSearch || '').toLowerCase();
    const matchesSearch = !q || label.includes(q) || tid.includes(q);
    return matchesCategory && matchesSearch;
  }) : [];

  const getBadgeClass = (category) => {
    switch (category) {
      case 'National Honors': return 'badge-national';
      case 'Business & Excellence': return 'badge-business';
      case 'Academic & Honorary': return 'badge-academic';
      case 'Literary & Cultural': return 'badge-literary';
      default: return 'badge-general';
    }
  };

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: '24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <Link
            to="/superpanel/students"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-muted)', fontSize: '13px', marginBottom: '6px' }}
          >
            <ArrowLeft size={16} /> Back to recipients list
          </Link>
          <h1 style={{ fontSize: '24px', fontWeight: 700 }}>
            {isEdit ? `Edit Recipient: ${formData.fullName || formData.refno}` : 'Create New Recipient Record'}
          </h1>
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div style={{
          padding: '14px 18px',
          borderRadius: '8px',
          marginBottom: '24px',
          fontSize: '14px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          background: 'rgba(239, 68, 68, 0.15)',
          color: 'var(--danger)',
          border: '1px solid rgba(239, 68, 68, 0.3)'
        }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div style={{
          padding: '14px 18px',
          borderRadius: '8px',
          marginBottom: '24px',
          fontSize: '14px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          background: 'rgba(16, 185, 129, 0.15)',
          color: 'var(--success)',
          border: '1px solid rgba(16, 185, 129, 0.3)'
        }}>
          <Check size={18} />
          <span>{success}</span>
        </div>
      )}

      {/* Form Card */}
      <div className="card" style={{ padding: '28px' }}>
        <div className="form-grid">
          {/* Refno */}
          <div className="form-group">
            <label className="form-label">Ref. Serial No. <span className="required">*</span></label>
            <input
              type="text"
              name="refno"
              className="form-control"
              placeholder="e.g. IHREO/2026/002"
              value={formData.refno}
              onChange={handleChange}
              required
            />
          </div>

          {/* Certificate Number */}
          <div className="form-group">
            <label className="form-label">Certificate Unique Number <span className="required">*</span></label>
            <input
              type="text"
              name="certificateNumber"
              className="form-control"
              placeholder="e.g. IHREO/CERT/2026/0002"
              value={formData.certificateNumber}
              onChange={handleChange}
              required
            />
          </div>

          {/* CIN Number */}
          <div className="form-group">
            <label className="form-label">CIN Number</label>
            <input
              type="text"
              name="cin_no"
              className="form-control"
              placeholder="e.g. U85499DL2025NPL459383"
              value={formData.cin_no}
              onChange={handleChange}
            />
          </div>

          {/* Licence Number */}
          <div className="form-group">
            <label className="form-label">Licence Number</label>
            <input
              type="text"
              name="licence_no"
              className="form-control"
              placeholder="e.g. 176566"
              value={formData.licence_no}
              onChange={handleChange}
            />
          </div>

          {/* Registration Number */}
          <div className="form-group">
            <label className="form-label">Registration Number</label>
            <input
              type="text"
              name="reg_no"
              className="form-control"
              placeholder="e.g. 459383"
              value={formData.reg_no}
              onChange={handleChange}
            />
          </div>

          {/* Full Name */}
          <div className="form-group">
            <label className="form-label">Recipient Full Name <span className="required">*</span></label>
            <input
              type="text"
              name="fullName"
              className="form-control"
              placeholder="e.g. Dr. Jojo Koruth James"
              value={formData.fullName}
              onChange={handleChange}
              required
            />
          </div>

          {/* Father / Husband Name */}
          <div className="form-group">
            <label className="form-label">Father / Husband Name</label>
            <input
              type="text"
              name="fathersHusbandName"
              className="form-control"
              placeholder="Enter father or husband name"
              value={formData.fathersHusbandName}
              onChange={handleChange}
            />
          </div>

          {/* Email */}
          <div className="form-group">
            <label className="form-label">Email Address</label>
            <input
              type="email"
              name="email"
              className="form-control"
              placeholder="recipient@example.com"
              value={formData.email}
              onChange={handleChange}
            />
          </div>

          {/* Phone Number */}
          <div className="form-group">
            <label className="form-label">Phone Number</label>
            <input
              type="text"
              name="phoneNumber"
              className="form-control"
              placeholder="+91 9876543210"
              value={formData.phoneNumber}
              onChange={handleChange}
            />
          </div>

          {/* Category / Award Subject */}
          <div className="form-group">
            <label className="form-label">Category / Award Subject <span className="required">*</span></label>
            <input
              type="text"
              name="category"
              className="form-control"
              placeholder="e.g. Social Work, Wild Life Expert, Business Leadership"
              value={formData.category}
              onChange={handleChange}
              required
            />
          </div>

          {/* Date of Birth */}
          <div className="form-group">
            <label className="form-label">Date of Birth</label>
            <input
              type="date"
              name="dateOfBirth"
              className="form-control"
              value={formData.dateOfBirth}
              onChange={handleChange}
            />
          </div>

          {/* Letter Issued At */}
          <div className="form-group">
            <label className="form-label">Letter / Certificate Issue Date <span className="required">*</span></label>
            <input
              type="date"
              name="letterIssuedAt"
              className="form-control"
              value={formData.letterIssuedAt}
              onChange={handleChange}
              required
            />
          </div>

          {/* Blood Group */}
          <div className="form-group">
            <label className="form-label">Blood Group <span className="required">*</span></label>
            <select
              name="bloodGroup"
              className="form-control"
              value={formData.bloodGroup}
              onChange={handleChange}
              required
            >
              {bloodGroupOptions.map((bg) => (
                <option key={bg} value={bg}>{bg}</option>
              ))}
            </select>
          </div>

          {/* Nationality */}
          <div className="form-group">
            <label className="form-label">Nationality <span className="required">*</span></label>
            <select
              name="nationality"
              className="form-control"
              value={formData.nationality}
              onChange={handleChange}
              required
            >
              {commonCountries.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* Designation */}
          <div className="form-group">
            <label className="form-label">Designation</label>
            <select
              name="designation"
              className="form-control"
              value={formData.designation}
              onChange={handleChange}
            >
              <option value="">-- Select Designation (for ID Card) --</option>
              {designations.map((d) => (
                <option key={d._id} value={d.name}>{d.name}</option>
              ))}
            </select>
          </div>

          {/* Select Event */}
          <div className="form-group">
            <label className="form-label">Select Event <span className="required">*</span></label>
            <select
              name="eventId"
              className="form-control"
              value={formData.eventId}
              onChange={handleChange}
              required
            >
              <option value="">-- Select Event --</option>
              {events.map((ev) => (
                <option key={ev._id} value={ev._id}>{ev.name}</option>
              ))}
            </select>
          </div>

          {/* Subject */}
          <div className="form-group">
            <label className="form-label">Subject <span className="required">*</span></label>
            <select
              name="subjectId"
              className="form-control"
              value={formData.subjectId}
              onChange={handleChange}
              required
            >
              <option value="">-- Select Subject --</option>
              {subjects.map((sub) => (
                <option key={sub._id} value={sub._id}>{sub.name}</option>
              ))}
            </select>
          </div>

          {/* Status */}
          <div className="form-group">
            <label className="form-label">Status</label>
            <select
              name="status"
              className="form-control"
              value={formData.status}
              onChange={handleChange}
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          {/* Address */}
          <div className="form-group full-width">
            <label className="form-label">Address</label>
            <textarea
              name="address"
              className="form-control"
              placeholder="Enter recipient full address details..."
              value={formData.address}
              onChange={handleChange}
            />
          </div>

          {/* Photo Upload */}
          <div className="form-group full-width">
            <label className="form-label">
              Recipient Photo{' '}
              {(formData.certificateTemplateIds || []).some(templateRequiresPhoto)
                ? <span className="required">*</span>
                : <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 400 }}>(Optional for selected template)</span>}
            </label>
            <div className="photo-upload-box" onClick={() => document.getElementById('photo-file-input').click()}>
              <Upload size={24} style={{ color: 'var(--primary-accent)', marginBottom: '8px' }} />
              <p style={{ fontSize: '14px', fontWeight: 600 }}>Click or Drag photo here to upload</p>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Supports JPG, PNG up to 10MB</p>
              <input
                id="photo-file-input"
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handlePhotoUpload}
              />
              {uploadingPhoto && <p style={{ fontSize: '13px', color: 'var(--primary-accent)', marginTop: '8px' }}>Uploading photo...</p>}
              {formData.photoUrl && (
                <div>
                  <img src={formData.photoUrl} alt="Recipient Preview" className="photo-preview" />
                  <div style={{ fontSize: '12px', color: 'var(--success)', marginTop: '4px' }}>✓ Photo Uploaded & Ready for Embedding</div>
                </div>
              )}
            </div>
          </div>

          {/* Dynamic Certificate Template Picker Checkbox Grid (As requested in Image 1) */}
          <div className="form-group full-width">
            <div className="template-picker-container">
              {/* Header & Quick Action Toolbar */}
              <div className="template-picker-header-row">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Sparkles size={18} style={{ color: 'var(--primary-accent)' }} />
                    <label className="form-label" style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                      Certificates (Templates dynamically scanned from template folder) <span className="required">*</span>
                    </label>
                  </div>
                  <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '3px' }}>
                    {formData.certificateTemplateIds.length} of {templates.length} certificate designs selected for this recipient.
                  </p>
                </div>

                <div className="template-quick-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={handleSelectAllTemplates}>
                    Select All
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={handleClearTemplates}>
                    Clear
                  </button>
                </div>
              </div>

              {/* Filter Tabs & Search */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div className="template-filter-tabs">
                  {categoryTabs.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`template-tab-btn ${selectedCategoryTab === cat ? 'active' : ''}`}
                      onClick={() => setSelectedCategoryTab(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="search-box" style={{ maxWidth: '240px' }}>
                  <Search size={14} />
                  <input
                    type="text"
                    placeholder="Filter certificates..."
                    value={templateSearch}
                    onChange={(e) => setTemplateSearch(e.target.value)}
                    style={{ padding: '6px 10px 6px 32px', fontSize: '12.5px' }}
                  />
                </div>
              </div>

              {/* 4-Column Checkbox Grid (Exact Layout from Image 1) */}
              <div className="cert-checkbox-grid">
                {filteredTemplates.map((tpl) => {
                  const isChecked = formData.certificateTemplateIds?.includes(tpl.id);
                  return (
                    <div
                      key={tpl.id}
                      className={`cert-checkbox-tile ${isChecked ? 'checked' : ''}`}
                      onClick={() => handleTemplateToggle(tpl.id)}
                    >
                      <div className="cert-checkbox-left">
                        <input
                          type="checkbox"
                          className="cert-checkbox-input"
                          checked={isChecked}
                          onChange={() => {}} // Handled by parent div onClick
                        />
                        <span className="cert-checkbox-label" title={tpl.label}>
                          {tpl.label}
                        </span>
                      </div>

                      <button
                        type="button"
                        className="cert-tile-preview-btn"
                        title="Live Certificate Preview"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewingTemplate(tpl);
                        }}
                      >
                        <Eye size={12} /> Preview
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ marginTop: '32px', display: 'flex', gap: '12px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/superpanel/students')}
            disabled={loading}
          >
            Cancel
          </button>

          {!isEdit && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => saveStudent(true)}
              disabled={loading}
            >
              {loading ? 'Processing...' : 'Create & create another'}
            </button>
          )}

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => saveStudent(false)}
            disabled={loading}
          >
            {loading ? 'Processing...' : (isEdit ? 'Save Changes & Regenerate' : 'Create & Generate Certificates')}
          </button>
        </div>
      </div>

      {/* Live Certificate Preview Modal */}
      {previewingTemplate && (
        <div className="cert-preview-modal-overlay" onClick={() => setPreviewingTemplate(null)}>
          <div className="cert-preview-modal-container" onClick={(e) => e.stopPropagation()}>
            <div className="cert-preview-modal-header">
              <div>
                <h3 style={{ fontSize: '17px', fontWeight: 700, margin: 0 }}>
                  Certificate Preview: {previewingTemplate.label}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
                  Live simulation showing recipient data mapped to this template
                </p>
              </div>
              <button
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                onClick={() => setPreviewingTemplate(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="cert-preview-modal-body" style={{ position: 'relative', minHeight: '360px' }}>
              {previewLoading && (
                <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(15, 23, 42, 0.7)', zIndex: 10 }}>
                  <div style={{ width: '36px', height: '36px', border: '3px solid #cbd5e1', borderTopColor: '#f59e0b', borderRadius: '50%', animation: 'spin 1s linear infinite', marginBottom: '10px' }} />
                  <span style={{ fontSize: '13px', color: '#e2e8f0', fontWeight: 600 }}>Rendering live certificate simulation...</span>
                </div>
              )}
              <canvas ref={previewCanvasRef} className="cert-preview-canvas" />
            </div>

            <div style={{ padding: '14px 20px', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                type="button"
                className={`btn ${formData.certificateTemplateIds.includes(previewingTemplate.id) ? 'btn-secondary' : 'btn-primary'}`}
                onClick={() => {
                  handleTemplateToggle(previewingTemplate.id);
                  setPreviewingTemplate(null);
                }}
              >
                {formData.certificateTemplateIds.includes(previewingTemplate.id)
                  ? 'Remove from selected templates'
                  : '✓ Add to selected templates'}
              </button>

              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setPreviewingTemplate(null)}
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentForm;
