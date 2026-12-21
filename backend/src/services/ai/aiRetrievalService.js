// The ONLY place the AI module reads MongoDB. It is deliberately narrow: active categories,
// publicly visible services (via the same pipeline the public API uses) and the caller's own
// last few bookings. The model never receives a database handle or a query ability.
const mongoose = require('mongoose');
const ServiceCategory = require('../../models/ServiceCategory');
const Service = require('../../models/Service');
const Booking = require('../../models/Booking');
const { publicPipeline, PUBLIC_SHAPE } = require('../serviceService');
const { AI_LIMITS, AI_ERROR_CODES } = require('../../constants/ai');
const AiError = require('./aiErrors');
const { buildMatchSource, countMatches } = require('./aiKeywords');
const { cleanText } = require('./aiSanitizer');

const retrievalFailed = () =>
  new AiError(503, AI_ERROR_CODES.RETRIEVAL_FAILED, 'The assistant could not load service information right now. Please try again shortly');

const safeQuery = async (fn) => {
  try {
    return await fn();
  } catch (error) {
    console.error(`AI retrieval failed (${error && error.name ? error.name : 'Error'})`); // no query text, no conversation
    throw retrievalFailed();
  }
};

const getActiveCategories = () =>
  safeQuery(async () => {
    const categories = await ServiceCategory.find({ isActive: true })
      .select('name slug description')
      .sort({ name: 1 })
      .limit(AI_LIMITS.CATEGORIES_MAX)
      .lean();
    return categories.map((c) => ({
      id: String(c._id),
      name: c.name,
      slug: c.slug,
      description: c.description || '',
    }));
  });

// Categories whose name/description match the customer's words (name counts triple).
const matchCategories = (categories, keywords) =>
  categories
    .map((category) => ({
      category,
      score: countMatches(category.name, keywords) * 3 + countMatches(category.description, keywords),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((entry) => entry.category);

// The verified shape that is sent to the model AND returned to the client. Built from database
// fields only; provider contact details, e-mail and phone are never part of it.
const toVerifiedService = (row) => ({
  id: String(row._id),
  title: row.title,
  description: row.description,
  category: row.category ? { id: String(row.category._id), name: row.category.name } : null,
  price: { amount: row.basePrice, type: row.priceType },
  estimatedDurationMinutes: row.estimatedDuration === undefined ? null : row.estimatedDuration,
  rating: { average: row.averageRating || 0, count: row.totalReviews || 0 },
  provider: row.provider
    ? {
        id: String(row.provider._id),
        businessName: row.provider.businessName,
        averageRating: row.provider.averageRating || 0,
        totalReviews: row.provider.totalReviews || 0,
        serviceAreas: row.provider.serviceAreas || [],
        experienceYears: row.provider.experienceYears || 0,
        isAvailable: row.provider.isAvailable === true,
      }
    : null,
});

const scoreService = (service, keywords, matchedCategoryIds) => {
  let score = countMatches(service.title, keywords) * 3;
  score += countMatches(service.description, keywords);
  if (service.category) {
    score += countMatches(service.category.name, keywords) * 2;
    if (matchedCategoryIds.has(service.category.id)) score += 2;
  }
  return score;
};

// Eligibility = exactly the public marketplace rules (active service, active category,
// verified + active provider) PLUS provider currently available, because an unavailable
// provider cannot be booked (bookingService answers 409), so recommending one would be a dead end.
const findCandidateServices = (keywords, matchedCategories) =>
  safeQuery(async () => {
    if (keywords.length === 0 && matchedCategories.length === 0) return [];

    const conditions = [];
    if (keywords.length > 0) {
      const regex = { $regex: buildMatchSource(keywords), $options: 'i' };
      conditions.push({ title: regex }, { description: regex });
    }
    if (matchedCategories.length > 0) {
      conditions.push({ category: { $in: matchedCategories.map((c) => new mongoose.Types.ObjectId(c.id)) } });
    }

    const rows = await Service.aggregate([
      ...publicPipeline({ $or: conditions }, { 'provider.isAvailable': true }),
      { $sort: { averageRating: -1, totalReviews: -1, _id: 1 } },
      { $limit: AI_LIMITS.RETRIEVAL_FETCH_LIMIT },
      PUBLIC_SHAPE,
    ]);

    const matchedIds = new Set(matchedCategories.map((c) => c.id));
    return rows
      .map(toVerifiedService)
      .map((service) => ({ service, score: scoreService(service, keywords, matchedIds) }))
      .filter((entry) => entry.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.service.rating.average - a.service.rating.average ||
          b.service.rating.count - a.service.rating.count ||
          a.service.title.localeCompare(b.service.title)
      )
      .slice(0, AI_LIMITS.CANDIDATES_MAX)
      .map((entry) => entry.service);
  });

// The caller's OWN most recent bookings (query is scoped by the authenticated user id).
// Only non-sensitive fields; never provider phone, address or notes.
const getCustomerBookings = (userId) =>
  safeQuery(async () => {
    const bookings = await Booking.find({ customer: userId })
      .sort({ createdAt: -1 })
      .limit(AI_LIMITS.BOOKINGS_CONTEXT_MAX)
      .select('serviceSnapshot.title status bookingDate preferredTime')
      .lean();
    return bookings.map((b) => ({
      id: String(b._id),
      serviceTitle: cleanText(b.serviceSnapshot && b.serviceSnapshot.title, 100),
      status: b.status,
      bookingDate: b.bookingDate,
      preferredTime: b.preferredTime,
    }));
  });

module.exports = { getActiveCategories, matchCategories, findCandidateServices, getCustomerBookings, toVerifiedService };
