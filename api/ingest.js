/**
 * Vercel Serverless Function: POST /api/ingest
 * 
 * Receives the structured weekly diary JSON payload from Google Apps Script,
 * validates the Bearer token against INGEST_SECRET,
 * and writes the entry into the Turso SQLite database.
 */

const { saveWeeklyDiary, saveGalleryEntry, initDatabase, getAllSubscribers } = require('../lib/turso');
const { lookupScripture } = require('../lib/scriptures');
const { autoSaveToGitHub } = require('../lib/github-vault');

module.exports = async function handler(req, res) {
  // Allow CORS preflight if needed
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    return res.status(405).json({ error: `Method ${req.method} Not Allowed` });
  }

  // 1. Secret auth is mandatory (esv-fix-1).
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const configuredSecret = (process.env.INGEST_SECRET || '').trim();

  if (!configuredSecret) {
    return res.status(503).json({ error: 'Server misconfigured: INGEST_SECRET is not set' });
  }

  if (token !== configuredSecret) {
    console.warn('Unauthorized /api/ingest attempt with invalid token.');
    return res.status(401).json({
      error: 'Unauthorized: Invalid or missing Authorization Bearer token'
    });
  }

  try {
    // Parse body if received as raw string or stream
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (parseErr) {
        return res.status(400).json({ error: 'Invalid JSON payload in request body' });
      }
    }

    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'Empty or invalid JSON body' });
    }

    const {
      slug,
      title,
      publishedAt = new Date().toISOString(),
      rawSubject,
      sender,
      entries,
      totalEntries,
      imageCount,
      verse,
      isGallery = false,
      is_gallery = false
    } = body;

    const isGalleryUpload = Boolean(isGallery || is_gallery);

    if (rawSubject && /^(re|fwd|fw)\s*[:\-—]/i.test(rawSubject.trim())) {
      return res.status(400).json({ error: 'Skipping reply/forward message (subject starts with Re: or Fwd:)' });
    }

    if (!title) {
      return res.status(400).json({ error: 'Missing required field: `title`' });
    }

    if (!entries || !Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ error: 'Missing or empty required field: `entries` array' });
    }

    // Auto-generate slug if not provided
    // Slug is used in repo file paths and URLs, so allow safe characters only
    const safeSlug = String(slug || '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').substring(0, 80);
    const cleanSlug = safeSlug || generateSlug(String(title), new Date(publishedAt));

    const finalTotal = typeof totalEntries === 'number' ? totalEntries : entries.length;
    const finalImages = typeof imageCount === 'number' ? imageCount : entries.filter(e => !!e.image).length;

    // Automatic Scripture Lookup via bcbooks/scriptures-json (only for weekly diary, not raw gallery)
    let resolvedVerse = null;
    if (verse && !isGalleryUpload) {
      if (typeof verse === 'string') {
        const found = await lookupScripture(verse);
        resolvedVerse = found || { reference: verse, text: '' };
      } else if (typeof verse === 'object') {
        if (verse.reference && (!verse.text || verse.text.trim() === '')) {
          const found = await lookupScripture(verse.reference);
          resolvedVerse = found || verse;
        } else {
          resolvedVerse = verse;
        }
      }
    }

    // 2. Auto-save everything to GitHub Repository & jsDelivr Edge CDN
    let githubResult = null;
    try {
      githubResult = await autoSaveToGitHub({
        slug: cleanSlug,
        title,
        publishedAt,
        rawSubject: rawSubject || null,
        sender: sender || null,
        entries,
        totalEntries: finalTotal,
        imageCount: finalImages,
        verse: resolvedVerse,
        isGallery: isGalleryUpload
      });
    } catch (ghErr) {
      console.warn('GitHub auto-save notice (proceeding with Turso storage):', ghErr.message);
    }

    // Ensure database tables exist
    await initDatabase();

    // Persist into Turso SQLite (Separate tables for journal_weeks and gallery)
    if (isGalleryUpload) {
      await saveGalleryEntry({
        slug: cleanSlug,
        title,
        publishedAt,
        rawSubject: rawSubject || null,
        sender: sender || null,
        category: body.category || 'Mission',
        bodyText: body.bodyText || null,
        entries,
        totalEntries: finalTotal,
        imageCount: finalImages
      });
    } else {
      await saveWeeklyDiary({
        slug: cleanSlug,
        title,
        publishedAt,
        rawSubject: rawSubject || null,
        sender: sender || null,
        entries,
        totalEntries: finalTotal,
        imageCount: finalImages,
        verse: resolvedVerse
      });
    }

    console.log(`Successfully ingested ${isGalleryUpload ? 'gallery photos' : 'weekly diary'}: "${title}" (slug: ${cleanSlug})`);

    const subscribers = await getAllSubscribers();

    return res.status(200).json({
      success: true,
      isGallery: isGalleryUpload,
      message: isGalleryUpload
        ? 'Gallery photos ingested, archived to Turso SQLite, and added to Polaroid Gallery successfully'
        : 'Weekly diary ingested, archived to Turso SQLite, and auto-saved to jsDelivr CDN successfully',
      slug: cleanSlug,
      title,
      publishedAt,
      entriesCount: entries.length,
      imageCount: finalImages,
      viewUrl: isGalleryUpload ? '/gallery' : `/week/${cleanSlug}`,
      subscribers: subscribers || [],
      jsdelivr: githubResult && githubResult.jsdelivr ? githubResult.jsdelivr : null
    });
  } catch (error) {
    console.error('Error processing /api/ingest:', error);
    return res.status(500).json({
      error: 'Internal Server Error during ingestion',
      details: error.message
    });
  }
};

function generateSlug(title, date) {
  const d = date instanceof Date && !isNaN(date) ? date : new Date();
  const dateStr = d.toISOString().split('T')[0];
  const cleanTitle = title.toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${dateStr}-${cleanTitle}`.substring(0, 64);
}
