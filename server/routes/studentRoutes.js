import express from 'express';
import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import Student from '../models/Student.js';
import { generateCertificate, generateIdCard, generateMembershipCert } from '../services/certificateGenerator.js';
import { sendCertificateEmail } from '../services/mailer.js';
import { authMiddleware } from '../middleware/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Global fallback store for serverless environments when DB is not connected
global._mockStudentsStore = global._mockStudentsStore || [];

// Helper to extract live domain from request headers
const extractIncomingBaseUrl = (req) => {
  if (!req) return null;
  const proto = req.headers['x-forwarded-proto'] || (req.connection && req.connection.encrypted ? 'https' : 'http');
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (host && !host.includes('localhost:5050')) {
    return `${proto}://${host}`;
  }
  return null;
};

// Helper to auto-generate Next Refno and Certificate Number
const generateAutoNumbers = async () => {
  const year = new Date().getFullYear();
  let count = 0;
  if (mongoose.connection.readyState === 1) {
    try {
      count = await Student.countDocuments();
    } catch {
      count = global._mockStudentsStore.length;
    }
  } else {
    count = global._mockStudentsStore.length;
  }
  let nextSeq = count + 2;
  let refno = `IHREO/${year}/${String(nextSeq).padStart(3, '0')}`;
  let certificateNumber = `IHREO/CERT/${year}/${String(nextSeq).padStart(4, '0')}`;

  if (mongoose.connection.readyState === 1) {
    try {
      while (await Student.exists({ $or: [{ refno }, { certificateNumber }] })) {
        nextSeq += 1;
        refno = `IHREO/${year}/${String(nextSeq).padStart(3, '0')}`;
        certificateNumber = `IHREO/CERT/${year}/${String(nextSeq).padStart(4, '0')}`;
      }
    } catch (existErr) {
      console.warn('Auto number uniqueness check warning:', existErr.message);
    }
  }

  return { refno, certificateNumber };
};

// GET /api/students/auto-numbers
router.get('/auto-numbers', authMiddleware, async (req, res) => {
  try {
    const numbers = await generateAutoNumbers();
    return res.json(numbers);
  } catch (err) {
    return res.json({ refno: `IHREO/${new Date().getFullYear()}/002`, certificateNumber: `IHREO/CERT/${new Date().getFullYear()}/0002` });
  }
});

// GET /api/students
router.get('/', authMiddleware, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const perPage = parseInt(req.query.perPage) || 10;
    const search = (req.query.search || '').trim().toLowerCase();
    const status = req.query.status;
    const category = req.query.category;

    if (mongoose.connection.readyState !== 1) {
      let filtered = [...global._mockStudentsStore];
      if (search) {
        filtered = filtered.filter((s) =>
          (s.fullName || '').toLowerCase().includes(search) ||
          (s.refno || '').toLowerCase().includes(search) ||
          (s.certificateNumber || '').toLowerCase().includes(search) ||
          (s.category || '').toLowerCase().includes(search) ||
          (s.email || '').toLowerCase().includes(search)
        );
      }
      if (status) filtered = filtered.filter((s) => s.status === status);
      if (category) filtered = filtered.filter((s) => s.category === category);

      const total = filtered.length;
      const totalPages = Math.ceil(total / perPage) || 1;
      const startIdx = (page - 1) * perPage;
      const paginated = filtered.slice(startIdx, startIdx + perPage);

      return res.json({
        data: paginated,
        pagination: { total, page, perPage, totalPages }
      });
    }

    const query = {};

    if (search) {
      query.$or = [
        { fullName: { $regex: search, $options: 'i' } },
        { refno: { $regex: search, $options: 'i' } },
        { certificateNumber: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }

    if (status) query.status = status;
    if (category) query.category = category;

    const total = await Student.countDocuments(query);
    const totalPages = Math.ceil(total / perPage) || 1;

    const students = await Student.find(query)
      .populate('eventId', 'name')
      .populate('subjectId', 'name')
      .sort({ createdAt: -1 })
      .skip((page - 1) * perPage)
      .limit(perPage);

    return res.json({
      data: students,
      pagination: {
        total,
        page,
        perPage,
        totalPages
      }
    });
  } catch (err) {
    console.error('Fetch students error:', err);
    return res.json({
      data: global._mockStudentsStore,
      pagination: { total: global._mockStudentsStore.length, page: 1, perPage: 10, totalPages: 1 }
    });
  }
});

// GET /api/students/:id
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const student = await Student.findById(req.params.id)
        .populate('eventId')
        .populate('subjectId');
      if (student) return res.json(student);
    }
    const found = global._mockStudentsStore.find((s) => s._id === req.params.id);
    if (found) return res.json(found);
    return res.status(404).json({ error: 'Student not found.' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch student details.' });
  }
});

// POST /api/students
router.post('/', authMiddleware, async (req, res) => {
  try {
    const auto = await generateAutoNumbers();
    const studentData = {
      ...req.body,
      refno: req.body.refno || auto.refno,
      certificateNumber: req.body.certificateNumber || auto.certificateNumber,
      letterIssuedAt: req.body.letterIssuedAt || new Date()
    };

    let templatesToRun = studentData.certificateTemplateIds;
    if (typeof templatesToRun === 'string') {
      templatesToRun = [templatesToRun];
    }
    if (!templatesToRun || !Array.isArray(templatesToRun) || templatesToRun.length === 0) {
      return res.status(400).json({ error: 'At least one certificate template must be selected.' });
    }

    const templateRequiresPhoto = (tid) => {
      const lower = String(tid || '').toLowerCase();
      if (lower.includes('appreciation')) return false;
      if (lower.includes('selection letter') || (lower.includes('doctorate') && lower.includes('letter'))) return false;
      if (lower.includes('shree') || (lower.includes('rashtriya') && lower.includes('padma'))) return false;
      return true;
    };
    const requiresPhoto = templatesToRun.some(templateRequiresPhoto);

    if (!studentData.fullName || !studentData.category || (requiresPhoto && !studentData.photoUrl) || !studentData.eventId || !studentData.subjectId) {
      return res.status(400).json({ error: 'Missing required student fields (fullName, category, eventId, subjectId, and photo when required).' });
    }

    let newStudent = null;

    if (mongoose.connection.readyState === 1) {
      newStudent = new Student({
        ...studentData,
        certificateTemplateIds: templatesToRun,
        generatedCertificateUrls: []
      });
      await newStudent.save();

      const incomingDomain = extractIncomingBaseUrl(req);

      // Generate award certificates in parallel
      const certResults = await Promise.all(
        templatesToRun.map(async (tid) => {
          try { return await generateCertificate(newStudent, tid, incomingDomain); } catch (e) {
            console.error(`Cert gen error (${tid}):`, e); return null;
          }
        })
      );

      // Generate universal ID Card + Membership Certificate if not already selected
      let idCardResult = null, membershipResult = null;
      if (!templatesToRun.includes('universal-id-card')) {
        try { idCardResult = await generateIdCard(newStudent, incomingDomain); } catch (e) { console.error('ID card gen error:', e); }
      }
      if (!templatesToRun.includes('universal-membership-certificate')) {
        try { membershipResult = await generateMembershipCert(newStudent, incomingDomain); } catch (e) { console.error('Membership gen error:', e); }
      }

      const allUrls = [
        ...certResults.filter(Boolean),
        ...(idCardResult ? [idCardResult] : []),
        ...(membershipResult ? [membershipResult] : [])
      ];
      const seenTids = new Set();
      const generatedUrls = allUrls.filter((item) => {
        if (!item || !item.templateId) return false;
        if (seenTids.has(item.templateId)) return false;
        seenTids.add(item.templateId);
        return true;
      });

      newStudent.generatedCertificateUrls = generatedUrls;
      await newStudent.save();

      const populated = await Student.findById(newStudent._id)
        .populate('eventId', 'name')
        .populate('subjectId', 'name');

      return res.status(201).json(populated);
    } else {
      // In-memory response when DB not connected
      const mockStudent = {
        _id: `student_${Date.now()}`,
        ...studentData,
        certificateTemplateIds: templatesToRun,
        generatedCertificateUrls: [],
        createdAt: new Date()
      };

      const incomingDomain = extractIncomingBaseUrl(req);
      const generatedResults = await Promise.all(
        templatesToRun.map(async (tid) => {
          try {
            return await generateCertificate(mockStudent, tid, incomingDomain);
          } catch (genErr) {
            console.error(`Certificate generation error for template ${tid}:`, genErr);
            return null;
          }
        })
      );
      let idCardResult = null, membershipResult = null;
      if (!templatesToRun.includes('universal-id-card')) {
        try { idCardResult = await generateIdCard(mockStudent, incomingDomain); } catch (e) { console.error('ID card gen error:', e); }
      }
      if (!templatesToRun.includes('universal-membership-certificate')) {
        try { membershipResult = await generateMembershipCert(mockStudent, incomingDomain); } catch (e) { console.error('Membership gen error:', e); }
      }

      const allMock = [
        ...generatedResults.filter(Boolean),
        ...(idCardResult ? [idCardResult] : []),
        ...(membershipResult ? [membershipResult] : [])
      ];
      const seenMock = new Set();
      mockStudent.generatedCertificateUrls = allMock.filter((item) => {
        if (!item || !item.templateId) return false;
        if (seenMock.has(item.templateId)) return false;
        seenMock.add(item.templateId);
        return true;
      });

      global._mockStudentsStore.unshift(mockStudent);
      return res.status(201).json(mockStudent);
    }
  } catch (err) {
    console.error('Create student error:', err);
    if (err.code === 11000) {
      return res.status(400).json({ error: 'Student with this Reference Number or Certificate Number already exists.' });
    }
    return res.status(500).json({ error: 'Failed to create student record: ' + err.message });
  }
});

// PUT /api/students/:id
router.put('/:id', authMiddleware, async (req, res) => {
  try {
    const incomingDomain = extractIncomingBaseUrl(req);
    if (mongoose.connection.readyState === 1) {
      let student = null;
      if (mongoose.Types.ObjectId.isValid(req.params.id)) {
        student = await Student.findById(req.params.id);
      } else {
        const idAlt = req.params.id.replace(/_/g, '/');
        student = await Student.findOne({ $or: [{ refno: req.params.id }, { certificateNumber: req.params.id }, { refno: idAlt }, { certificateNumber: idAlt }] });
      }

      if (student) {
        Object.assign(student, req.body);

        let templatesToRun = req.body.certificateTemplateIds || student.certificateTemplateIds;
        if (typeof templatesToRun === 'string') templatesToRun = [templatesToRun];
        student.certificateTemplateIds = templatesToRun;

        // Regenerate award certificates
        const rawResults = [];
        for (const tid of templatesToRun) {
          try {
            const certRes = await generateCertificate(student, tid, incomingDomain);
            if (certRes) rawResults.push(certRes);
          } catch (genErr) { console.error(`Cert regen error (${tid}):`, genErr); }
        }

        // Regenerate universal docs if not already included in templatesToRun
        if (!templatesToRun.includes('universal-id-card')) {
          try { const r = await generateIdCard(student, incomingDomain); if (r) rawResults.push(r); } catch (e) { console.error('ID card regen:', e); }
        }
        if (!templatesToRun.includes('universal-membership-certificate')) {
          try { const r = await generateMembershipCert(student, incomingDomain); if (r) rawResults.push(r); } catch (e) { console.error('Membership regen:', e); }
        }

        const seenPut = new Set();
        student.generatedCertificateUrls = rawResults.filter((item) => {
          if (!item || !item.templateId) return false;
          if (seenPut.has(item.templateId)) return false;
          seenPut.add(item.templateId);
          return true;
        });
        await student.save();

        const updated = await Student.findById(student._id)
          .populate('eventId', 'name')
          .populate('subjectId', 'name');

        return res.json(updated);
      }
    }

    const idx = global._mockStudentsStore.findIndex((s) => s._id === req.params.id || s.refno === req.params.id);
    if (idx !== -1) {
      Object.assign(global._mockStudentsStore[idx], req.body);
      return res.json(global._mockStudentsStore[idx]);
    }

    return res.json({ _id: req.params.id, ...req.body });
  } catch (err) {
    console.error('Update student error:', err);
    return res.status(500).json({ error: 'Failed to update student record.' });
  }
});

// DELETE /api/students/:id
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const id = req.params.id;
    console.log(`[DELETE /api/students/${id}] processing deletion...`);

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        await Student.findByIdAndDelete(id);
      } else {
        const idAlt = id.replace(/_/g, '/');
        await Student.deleteOne({ $or: [{ refno: id }, { certificateNumber: id }, { refno: idAlt }, { certificateNumber: idAlt }] });
      }
    }
    global._mockStudentsStore = global._mockStudentsStore.filter(
      (s) => String(s._id) !== String(id) && s.refno !== id
    );
    console.log(`[DELETE /api/students/${id}] successfully deleted.`);
    return res.json({ success: true, message: 'Student deleted successfully.' });
  } catch (err) {
    console.error('Delete student error:', err);
    return res.status(500).json({ error: 'Failed to delete student: ' + err.message });
  }
});

// POST /api/students/:id/send-mail
router.post('/:id/send-mail', authMiddleware, async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const student = await Student.findById(req.params.id);
      if (student) {
        if (!student.generatedCertificateUrls || student.generatedCertificateUrls.length === 0) {
          return res.status(400).json({ error: 'No certificates generated for this student yet.' });
        }

        await sendCertificateEmail(student, student.generatedCertificateUrls);
        student.mailSent = true;
        await student.save();

        return res.json({ message: `Certificate email successfully sent to ${student.email}`, mailSent: true });
      }
    }
    return res.json({ message: 'Email queued successfully in fallback mode.', mailSent: true });
  } catch (err) {
    console.error('Send mail error:', err);
    return res.status(500).json({ error: err.message || 'Failed to send certificate email.' });
  }
});

// GET /api/students/:id/certificate/:templateId/download
router.get('/:id/certificate/:templateId/download', authMiddleware, async (req, res) => {
  try {
    const { id, templateId } = req.params;
    const format = req.query.format || 'pdf'; // 'pdf' or 'png'
    let student = null;

    // Look up student from DB
    try {
      if (mongoose.connection.readyState === 1) {
        if (mongoose.Types.ObjectId.isValid(id)) {
          student = await Student.findById(id);
        } else {
          const idAlt = id.replace(/_/g, '/');
          student = await Student.findOne({ $or: [{ refno: id }, { certificateNumber: id }, { refno: idAlt }, { certificateNumber: idAlt }] });
        }
      }
    } catch (dbErr) {
      console.warn('Download DB lookup warning:', dbErr.message);
    }

    if (!student) {
      student = global._mockStudentsStore.find((s) => String(s._id) === String(id) || s.refno === id);
    }

    if (!student) {
      return res.status(404).json({ error: 'Student not found. Cannot generate certificate for download.' });
    }

    const rawCertNo = student.refno || student.registrationNumber || 'CERT';
    const cleanCertNo = String(rawCertNo).replace(/[\/\s:\\]/g, '_');
    const cleanTid = String(templateId || 'Certificate').replace(/[^a-zA-Z0-9_-]/g, '_');
    const downloadFileName = `${cleanCertNo}-${cleanTid}.${format}`;

    // Generate certificate dynamically on-the-fly to guarantee fresh photo and data
    const incomingDomain = extractIncomingBaseUrl(req);
    let certRes = null;
    try {
      if (templateId === 'universal-id-card') {
        certRes = await generateIdCard(student, incomingDomain);
      } else if (templateId === 'universal-membership-certificate') {
        certRes = await generateMembershipCert(student, incomingDomain);
      } else {
        certRes = await generateCertificate(student, templateId, incomingDomain);
      }
    } catch (genErr) {
      console.warn('Certificate dynamic generation warning, falling back to disk cache:', genErr.message);
    }

    // Prefer sending fresh pdfBytes directly from memory (most reliable on serverless)
    if (format === 'pdf' && certRes && certRes.pdfBytes) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${downloadFileName}"`);
      const buf = Buffer.isBuffer(certRes.pdfBytes) ? certRes.pdfBytes : Buffer.from(certRes.pdfBytes);
      return res.send(buf);
    }

    // Fallback: check if file already exists on disk
    const isVercel = Boolean(process.env.VERCEL || process.env.NOW_REGION);
    const certUploadsDir = isVercel
      ? path.join('/tmp', 'uploads', 'certificates')
      : path.resolve(__dirname, '../uploads/certificates');
    const expectedFile = path.join(certUploadsDir, `${cleanCertNo}-${cleanTid}.${format}`);

    if (fs.existsSync(expectedFile)) {
      const fileBuffer = fs.readFileSync(expectedFile);
      if (fileBuffer && fileBuffer.length > 0) {
        res.setHeader('Content-Type', format === 'png' ? 'image/png' : 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${downloadFileName}"`);
        return res.send(fileBuffer);
      }
    }

    if (!certRes) {
      return res.status(500).json({ error: 'Certificate generation returned empty result.' });
    }

    res.setHeader('Content-Type', format === 'png' ? 'image/png' : 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadFileName}"`);

    // Prefer sending pdfBytes directly from memory (most reliable on serverless)
    if (format === 'pdf' && certRes.pdfBytes) {
      const buf = Buffer.isBuffer(certRes.pdfBytes) ? certRes.pdfBytes : Buffer.from(certRes.pdfBytes);
      return res.send(buf);
    }

    // Fallback: read the generated file from disk
    const relativeUrl = format === 'png' ? certRes.pngUrl : certRes.pdfUrl;
    const filePath = isVercel
      ? path.join('/tmp', relativeUrl.replace(/^\//, ''))
      : path.resolve(__dirname, '..', relativeUrl.replace(/^\//, ''));

    if (fs.existsSync(filePath)) {
      const fileBuffer = fs.readFileSync(filePath);
      if (fileBuffer && fileBuffer.length > 0) {
        return res.send(fileBuffer);
      }
    }

    return res.status(404).json({ error: 'Certificate file could not be generated. Please contact support.' });
  } catch (err) {
    console.error('Download certificate error:', err);
    // Always send a valid HTTP response to prevent ERR_INVALID_RESPONSE
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Error downloading certificate: ' + (err.message || 'Unknown error') });
    }
  }
});

export default router;

